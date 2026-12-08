// Ndola Land Management System — shared page code.
// Page protection, live data, sidebar, pop-ups, online status and the activity log.

const state = { plots: [], applications: [], activityLog: [], users: [], categories: [], areas: [], rounds: [], areaFees: [], documents: [], noticeTemplates: [], formTemplates: [], publicApplications: [] };
let currentUser = null;
let currentView = null;
let PAGE = null;
let unsubscribers = [];
let logFilterUser = 'all';
let logSearch = '';
let busy = false;

// Set by a page when a re-render must wait (e.g. while drawing on the map)
let renderBlocked = () => false;
let afterRender = () => {};

// ---------- Page start and protection ----------
// Each page file calls initPage({ role, page, nav, render, needsUsers })
//   role   - the department allowed on this page
//   page   - this page's id, matching one of the nav entries
//   nav    - the department's sidebar links
//   render - draws this page
function initPage(config){
  PAGE = config;
  // Show the page straight away from the last data this tab had, then go live
  const cached = readPageCache();
  if(cached && cached.profile.role === PAGE.role){
    currentUser = cached.profile;
    Object.assign(state, cached.state);
    currentView = PAGE.page;
    try{ PAGE.render(); afterRender(); } catch(err){ console.error(err); }
  } else {
    document.getElementById('app').innerHTML = `<div class="shell"><aside class="sidebar"></aside><main class="main"></main></div>`;
  }
  auth.onAuthStateChanged(async (fbUser) => {
    stopListeners();
    if(!fbUser){ clearPageCache(); location.replace(ROOT + 'index.html'); return; }
    try{
      const snap = await db.collection('users').doc(fbUser.uid).get();
      if(!snap.exists){ clearPageCache(); await auth.signOut(); return; }
      const profile = { id: snap.id, ...snap.data() };
      if(profile.status !== 'active'){ clearPageCache(); await auth.signOut(); return; }
      // Wrong page for this person: send them to their own department
      if(profile.role !== PAGE.role){ clearPageCache(); location.replace(ROOT + DEPT_META[profile.role].page); return; }
      currentUser = profile;
      startListeners();
      startPresence();
      currentView = PAGE.page;
      scheduleRender();
    } catch(err){
      console.error(err);
      await auth.signOut();
    }
  });
}

// ---------- Quick page switching ----------
// The latest data is kept for this browser tab only, so the next page can show
// at once while it reconnects. It is cleared when the person signs out.
const PAGE_CACHE_KEY = 'nlms_page_cache';
function readPageCache(){
  try{ const c = JSON.parse(sessionStorage.getItem(PAGE_CACHE_KEY)); return c && c.profile ? c : null; }
  catch(err){ return null; }
}
function savePageCache(){
  if(!currentUser) return;
  try{ sessionStorage.setItem(PAGE_CACHE_KEY, JSON.stringify({ profile: currentUser, state })); }
  catch(err){ /* storage full or blocked: pages simply load the normal way */ }
}
function clearPageCache(){ try{ sessionStorage.removeItem(PAGE_CACHE_KEY); } catch(err){} }
window.addEventListener('pagehide', savePageCache);

// Go to another page of this department by its id (or redraw this one)
function navigateTo(view){
  if(view === PAGE.page){ closeModal(); PAGE.render(); return; }
  const item = PAGE.nav.find(i => i.view === view || (i.also || []).includes(view));
  if(item) location.href = item.href;
}

// ---------- Live data ----------
function startListeners(){
  const onErr = err => console.error(err);
  unsubscribers.push(db.collection('plots').onSnapshot(s => {
    state.plots = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
  }, onErr));
  unsubscribers.push(db.collection('applications').onSnapshot(s => {
    state.applications = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
  }, onErr));
  ['categories','areas','rounds','areaFees','documents','noticeTemplates','formTemplates'].forEach(name => {
    unsubscribers.push(db.collection(name).onSnapshot(s => {
      state[name] = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
    }, onErr));
  });
  unsubscribers.push(db.collection('activityLog').orderBy('ts','desc').limit(500).onSnapshot(s => {
    state.activityLog = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
  }, onErr));
  // Applications sent from the public page, waiting for Legal (Legal and Auditor only)
  if(['legal','auditor'].includes(PAGE.role)){
    unsubscribers.push(db.collection('publicApplications').onSnapshot(s => {
      state.publicApplications = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
    }, onErr));
  }
  if(PAGE.needsUsers){
    unsubscribers.push(db.collection('users').onSnapshot(s => {
      state.users = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
    }, onErr));
  }
  // Sign out straight away if IT suspends or blocks this account
  unsubscribers.push(db.collection('users').doc(currentUser.id).onSnapshot(s => {
    if(s.exists && s.data().status !== 'active') auth.signOut();
  }, onErr));
}
function stopListeners(){
  stopPresence();
  unsubscribers.forEach(u => u());
  unsubscribers = [];
}

// Re-render the current screen when data changes, keeping anything typed into forms
let renderQueued = false;
function scheduleRender(){
  if(renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if(!currentUser || !currentView) return;
    if(renderBlocked()) return;
    // Keep what the user has typed or ticked (file pickers cannot be restored)
    const saved = {}, ticked = {};
    document.querySelectorAll('#app input[id], #app select[id], #app textarea[id]').forEach(el => {
      if(el.type === 'file') return;
      if(el.type === 'checkbox' || el.type === 'radio') ticked[el.id] = el.checked; else saved[el.id] = el.value;
    });
    const act = document.activeElement, focusedId = act && act.id;
    let caret = null;
    try{ if(act && typeof act.selectionStart === 'number') caret = [act.selectionStart, act.selectionEnd]; } catch(e){}
    PAGE.render();
    Object.entries(saved).forEach(([id, v]) => { const el = document.getElementById(id); if(el) el.value = v; });
    Object.entries(ticked).forEach(([id, v]) => { const el = document.getElementById(id); if(el) el.checked = v; });
    afterRender();
    if(focusedId){
      const f = document.getElementById(focusedId);
      if(f){ f.focus(); if(caret) try{ f.setSelectionRange(caret[0], caret[1]); } catch(e){} }
    }
    if(modalRefresher){
      const kept = {};
      document.querySelectorAll('#modalRoot input[id], #modalRoot select[id], #modalRoot textarea[id]').forEach(el => { kept[el.id] = el.value; });
      modalRefresher();
      Object.entries(kept).forEach(([id, v]) => { const el = document.getElementById(id); if(el) el.value = v; });
    }
  });
}

// ---------- Online status ----------
const ONLINE_WINDOW_MS = 2.5 * 60 * 1000;   // seen within the last 2.5 minutes = online
let presenceTimer = null, refreshTimer = null;
function touchPresence(){
  if(!currentUser) return;
  db.collection('users').doc(currentUser.id).update({ lastActiveAt: new Date().toISOString() })
    .catch(err => console.error('Presence not saved', err));
}
function startPresence(){
  touchPresence();
  presenceTimer = setInterval(touchPresence, 60 * 1000);
  if(PAGE.needsUsers) refreshTimer = setInterval(scheduleRender, 30 * 1000);
}
function stopPresence(){
  clearInterval(presenceTimer); clearInterval(refreshTimer);
  presenceTimer = refreshTimer = null;
}
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') touchPresence(); });
function isOnline(u){
  if(!u || !u.lastActiveAt || u.status !== 'active') return false;
  if(u.signedOutAt && u.signedOutAt >= u.lastActiveAt) return false;
  return Date.now() - new Date(u.lastActiveAt).getTime() < ONLINE_WINDOW_MS;
}
function presenceHtml(u){
  if(isOnline(u)) return `<span class="presence online"><span class="dot"></span>Online</span>`;
  const last = [u.lastActiveAt, u.signedOutAt].filter(Boolean).sort().pop();
  if(!last) return `<span class="presence away"><span class="dot"></span>Never active</span>`;
  return `<span class="presence away" title="${fmtDate(last)}"><span class="dot"></span>Active ${fmtRelative(last).toLowerCase()}</span>`;
}
function initialsOf(u){
  return (u.fullName || u.username || '?').split(/[\s@]+/).filter(Boolean).map(w => w[0]).join('').slice(0,2).toUpperCase();
}
function avatarHtml(u){
  return `<div class="user-avatar">${esc(initialsOf(u))}${isOnline(u) ? '<span class="live"></span>' : ''}</div>`;
}

// ---------- Sign out and password ----------
async function logout(){
  if(currentUser){
    try{ await db.collection('users').doc(currentUser.id).update({ signedOutAt: new Date().toISOString() }); }
    catch(err){ console.error(err); }
  }
  clearPageCache();
  currentUser = null;
  await auth.signOut();
}
// Used by the Settings page form
function changePassword(){
  const cur = document.getElementById('cpCurrent').value;
  const nw = document.getElementById('cpNew').value;
  const cf = document.getElementById('cpConfirm').value;
  if(!cur){ alert('Enter your current password.'); return; }
  if(nw.length < 6){ alert('New password must be at least 6 characters.'); return; }
  if(nw !== cf){ alert('The new passwords do not match.'); return; }
  if(nw === cur){ alert('The new password must be different from the current one.'); return; }
  withBusy(async () => {
    const user = auth.currentUser;
    const cred = firebase.auth.EmailAuthProvider.credential(user.email, cur);
    try{ await user.reauthenticateWithCredential(cred); }
    catch(err){ alert('Current password is incorrect.'); return; }
    await user.updatePassword(nw);
    await log('Password changed', currentUser.username);
    ['cpCurrent','cpNew','cpConfirm'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
    alert('Password updated.');
  });
}

// ---------- Helpers for saving ----------
async function withBusy(fn){
  if(busy) return;
  busy = true;
  try{ await fn(); }
  catch(err){ console.error(err); alert(friendlyError(err)); }
  finally{ busy = false; }
}
function log(action, detail){
  return db.collection('activityLog').add({
    ts: new Date().toISOString(),
    dept: DEPT_META[currentUser.role].label,
    action, detail,
    by: currentUser.username
  }).catch(err => console.error('Log failed', err));
}

// ---------- Pop-ups ----------
// A pop-up that shows live data can set modalRefresher so it updates when data changes
let modalRefresher = null;
function closeModal(){ const r = document.getElementById('modalRoot'); if(r) r.innerHTML = ''; modalRefresher = null; }
function openModal(html, wide){
  document.getElementById('modalRoot').innerHTML =
    `<div class="modal-overlay" onclick="if(event.target===this) closeModal()"><div class="modal-box ${wide === true ? 'wide' : (wide || '')}">${html}</div></div>`;
}

// ---------- Page layout ----------
const ICONS = {
  dash: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
  dept: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/></svg>`,
  file: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/></svg>`,
  map:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/></svg>`,
  fee:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/></svg>`,
  owners:`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  areas:`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>`,
  settings:`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  check:`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg>`
};
function shell(contentHtml){
  const meta = DEPT_META[currentUser.role];
  const initials = initialsOf(currentUser);
  const nav = PAGE.nav.map(i => {
    const active = i.view === PAGE.page || (i.also || []).includes(PAGE.page);
    const badge = i.badge ? i.badge() : 0;
    return `<a class="item ${active ? 'active' : ''}" href="${i.href}">${ICONS[i.icon] || ''}${i.label}${badge ? `<span class="count">${badge}</span>` : ''}</a>`;
  }).join('');
  document.getElementById('app').innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="emblem">NLMS</div>
          <div class="name">Ndola Land<br>Management System</div>
        </div>
        <div class="section-label">${meta.label} department</div>
        <nav>${nav}</nav>
        <div class="user-card">
          <div class="user-row">
            <div class="avatar">${esc(initials)}</div>
            <div style="min-width:0;">
              <div class="u">${esc(currentUser.username)}</div>
              <div class="r">${meta.label}</div>
            </div>
          </div>
          <div class="side-actions">
            <button class="switch-btn" onclick="logout()">Log out</button>
          </div>
        </div>
      </aside>
      <main class="main">${contentHtml}</main>
    </div>`;
}
function topbar(title, sub){
  return `<div class="topbar"><div><h1>${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div><span class="timestamp">${fmtDate(new Date().toISOString())}</span></div>`;
}
function statCard(n, label, color){
  return `<div class="stat-card"><div class="n"${color ? ` style="color:var(--${color})"` : ''}>${n}</div><div class="l">${label}</div></div>`;
}

// Dashboard total cards with an icon
const DASH_ICONS = {
  open:   '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  apps:   '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  money:  '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  issued: '<path d="M20 6 9 17l-5-5"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  send:   '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  grid:   '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  tag:    '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>'
};
function kpiCard(icon, tone, n, label, sub){
  return `<div class="kpi-card">
    <div class="kpi-icon ${tone}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${DASH_ICONS[icon]}</svg></div>
    <div><div class="kpi-n">${n}</div><div class="kpi-l">${label}</div>${sub ? `<div class="kpi-s">${sub}</div>` : ''}</div>
  </div>`;
}


// ---------- Applications (shared by Legal, Finance and Auditor) ----------
function applicantName(a){ return a.applicant ? a.applicant.fullName : '—'; }

// opts.empty: message when there are none · opts.showArea: show the area column
function applicationsTableHtml(list, opts = {}){
  const cols = opts.showArea ? 7 : 6;
  return `
    <table class="clean-table">
      <thead><tr><th>Form no.</th><th>Applicant</th><th>Plot</th>${opts.showArea ? '<th>Area</th>' : ''}<th>Stage</th><th>Next step</th><th>Received</th></tr></thead>
      <tbody>
        ${list.length === 0 ? `<tr class="empty-row"><td colspan="${cols}">${opts.empty || 'No applications.'}</td></tr>` : list.map(a => {
          const s = STAGES[a.stage] || {};
          return `
          <tr onclick="openApplication('${a.id}')">
            <td>${esc(a.serialNumber)}${a.source === 'online' ? '<div class="sub-line">Online</div>' : ''}</td>
            <td><div class="strong-line">${esc(applicantName(a))}</div><div class="sub-line">${esc(a.applicant && a.applicant.nrc)}</div></td>
            <td><div class="strong-line">${esc(a.plotNumber)}</div><div class="sub-line">${esc(a.categoryName || '')}</div></td>
            ${opts.showArea ? `<td>${esc(a.areaName || '—')}</td>` : ''}
            <td>${appStagePill(a)}</td>
            <td>${s.by ? DEPT_META[s.by].label : '—'}</td>
            <td>${fmtDay(a.submittedAt)}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}
function sortedApplications(list){
  return [...list].sort((a,b) => new Date(b.updatedAt || b.submittedAt) - new Date(a.updatedAt || a.submittedAt));
}

// ---------- Areas, categories and application rounds ----------
const byName = (a,b) => (a.name || '').localeCompare(b.name || '');
function areaById(id){ return state.areas.find(a => a.id === id); }
function categoryById(id){ return state.categories.find(c => c.id === id); }
// The latest round for an area (a round = applications opened for that area)
function roundForArea(areaId){
  return state.rounds.filter(r => r.areaId === areaId).sort((a,b) => (b.openedAt || '').localeCompare(a.openedAt || ''))[0] || null;
}
function isRoundOpen(r){ return !!r && !r.closedAt && todayStr() <= r.deadline; }
function roundStatusText(r){
  if(!r) return 'Not opened';
  if(isRoundOpen(r)) return `Open until ${fmtDay(r.deadline)}`;
  return `Closed ${fmtDay(r.closedAt || r.deadline)}`;
}
// Applications for one plot in its area's current round
function plotApplications(plot, round){
  return state.applications.filter(a => a.plotId === plot.id && (!round || a.roundId === round.id));
}

// The stage tag for one application. Waiting for interview shows whether its
// category's interview dates are set, coming up, or under way (results to record).
function appStagePill(a){
  if(a.stage === 'interview'){
    const p = interviewPeriodFor(a);
    if(p && todayStr() >= p.from) return '<span class="pill pending">Record results</span>';
    if(p) return `<span class="pill neutral">Interview from ${fmtDay(p.from)}</span>`;
  }
  return stagePill(a.stage);
}

// Interview dates are set per category for each round: rounds.interviewDates[categoryId] = { from, to }
function interviewPeriodFor(a){
  const r = state.rounds.find(x => x.id === a.roundId);
  const p = r && r.interviewDates && r.interviewDates[a.categoryId];
  return p && p.from && p.to ? p : null;
}
function periodText(p){ return p.from === p.to ? fmtDay(p.from) : `${fmtDay(p.from)} to ${fmtDay(p.to)}`; }

// Progress of one application, step by step
function timelineHtml(a){
  const fee = a.appFee || {}, n = a.notice || {};
  const resultText = { selected:'Selected for the plot', waiting:'Passed: on the waiting list', fail:'Failed' };
  const st = (done, bad, current) => done ? 'done' : bad ? 'bad' : current ? 'current' : '';
  const steps = [
    { t:'Application form received', d:`Form ${esc(a.serialNumber)} · by ${esc(a.submittedBy)}`, when:a.submittedAt, st:'done' },
    { t:'Application fee', when: fee.checkedAt || fee.enteredAt,
      d: fee.txId ? `Transaction ID <span class="txid">${esc(fee.txId)}</span> · ${fmtK(fee.amount)} · ${fee.status === 'verified' ? `verified by ${esc(fee.checkedBy)}` : fee.status === 'rejected' ? `rejected by ${esc(fee.checkedBy)}${fee.reason ? ` (${esc(fee.reason)})` : ''}` : 'waiting for Finance'}` : '',
      st: st(fee.status === 'verified', fee.status === 'rejected', true) },
    { t:'Interview', when: a.interviewRecordedAt,
      d: (() => { const p = interviewPeriodFor(a); return a.interviewResult ? resultText[a.interviewResult] : p ? `Interviews for ${esc(a.categoryName)}: ${periodText(p)}` : ''; })(),
      st: st(a.interviewResult === 'selected' || (a.interviewResult === 'waiting' && n.number), a.interviewResult === 'fail', a.stage === 'interview' || a.stage === 'waiting') },
    { t:'Demand notice', when: n.issuedAt,
      d: n.number ? `${esc(n.number)} · ${fmtK(n.amount)} · pay by ${fmtDay(n.payBy)}${n.cancelledAt ? ` · cancelled by ${esc(n.cancelledBy)}` : ''}` : '',
      st: st(n.number && !n.cancelledAt && ['notice_check','ready','allocated'].includes(a.stage), !!n.cancelledAt, ['notice','notice_rejected'].includes(a.stage)) },
    { t:'Payment', when: n.checkedAt || n.enteredAt,
      d: n.txId ? `Transaction ID <span class="txid">${esc(n.txId)}</span> · ${n.status === 'verified' ? `verified by ${esc(n.checkedBy)}` : n.status === 'rejected' ? `rejected by ${esc(n.checkedBy)}${n.reason ? ` (${esc(n.reason)})` : ''}` : 'waiting for Finance'}` : '',
      st: st(n.status === 'verified', n.status === 'rejected', a.stage === 'notice_check') },
    { t:'Plot issued', when: a.allocatedAt,
      d: a.allocatedAt ? `${esc(a.plotNumber)} issued by ${esc(a.allocatedBy)}` : a.stage === 'closed' ? 'The plot was given to another applicant' : '',
      st: st(a.stage === 'allocated', a.stage === 'closed', a.stage === 'ready') }
  ];
  return `<ul class="timeline">${steps.map(s => `
    <li class="${s.st}"><span class="mk"></span><div><div class="t">${s.t}</div>${s.d ? `<div class="d">${s.d}</div>` : ''}</div><div class="when">${s.when ? fmtDay(s.when) : ''}</div></li>`).join('')}</ul>`;
}
// Details taken from the paper application form (added for applications entered from now on)
function applicantExtraHtml(a){
  if(Array.isArray(a.formAnswers)) return formAnswersRows(a.formAnswers).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const p = a.applicant || {}, d = a.development || {};
  const rows = [];
  if(p.nationality) rows.push(['Nationality', esc(p.nationality)]);
  if(p.age) rows.push(['Age', esc(String(p.age))]);
  if(p.occupation) rows.push(['Occupation', esc(p.occupation)]);
  if(d.description) rows.push(['Development', esc(d.description)]);
  if(d.estimatedCost) rows.push(['Estimated cost', fmtK(d.estimatedCost)]);
  if(d.ownerOccupied) rows.push(['Owner occupied', d.ownerOccupied === 'yes' ? 'Yes' : 'No']);
  if(d.financing) rows.push(['Financing', (d.financing === 'mortgage' ? 'Mortgage or loan' : 'Own income') + (d.financingDetail ? ` · ${esc(d.financingDetail)}` : '')]);
  return rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}
function applicationDetailsHtml(a){
  const p = a.applicant || {};
  return `
    <div class="modal-head">
      <div>
        <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;"><span class="code lg">${esc(a.serialNumber)}</span>${appStagePill(a)}</div>
        <h2>${esc(p.fullName)}</h2>
        <p class="sub">NRC ${esc(p.nrc)}${p.phone ? ` · ${esc(p.phone)}` : ''}${p.address ? ` · ${esc(p.address)}` : ''}</p>
      </div>
      <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
    </div>
    <dl class="detail-list" style="margin-bottom:18px;">
      <dt>Plot</dt><dd><span class="code">${esc(a.plotNumber)}</span> ${catTag(a.categoryName)}</dd>
      <dt>Area</dt><dd>${esc(a.areaName)}${a.sizeSqm ? ` · ${fmtSqm(a.sizeSqm)}` : ''}</dd>
      ${applicantExtraHtml(a)}
    </dl>
    ${timelineHtml(a)}`;
}

// Printable demand notice
// ---------- Demand notice design (made by IT, used by Legal) ----------
// Fill-in fields IT can put in the text; the system replaces them for each applicant.
const NOTICE_FIELDS = [
  ['applicant_name', 'Applicant name'], ['nrc', 'NRC number'], ['phone', 'Phone'], ['address', 'Address'],
  ['form_number', 'Application form number'], ['plot_number', 'Plot number'], ['area', 'Area'], ['category', 'Category'],
  ['plot_size', 'Plot size'], ['amount', 'Amount to pay'], ['pay_by', 'Pay-by date'], ['notice_number', 'Notice number'], ['issue_date', 'Date issued']
];
// The design used until IT publishes one
const DEFAULT_NOTICE_TEMPLATE = {
  councilName: 'Ndola City Council',
  departmentLine: 'Legal Department',
  address: '',
  contacts: '',
  logoUrl: '',
  title: 'Demand Notice',
  body: 'To {{applicant_name}}, NRC {{nrc}}.\n\nFollowing your successful interview for the plot below, you are required to pay the amount shown on or before the due date for the plot to be issued to you.',
  showTable: true,
  payment: 'Pay at the bank and bring the receipt with its transaction ID to the Legal Department.',
  terms: 'If payment is not made by the due date, this notice may be cancelled and the plot offered to another applicant.'
};
function noticeTemplateById(version){
  return version ? state.noticeTemplates.find(t => t.version === version) : null;
}
// The application form design Legal and the public page use (built-in one until IT publishes)
function publishedFormVersion(){
  const d = state.documents.find(x => x.id === 'legalFormDesign');
  return d && d.publishedVersion ? d.publishedVersion : 0;
}
function publishedFormDesign(){
  const v = publishedFormVersion();
  const t = v ? state.formTemplates.find(x => x.version === v) : null;
  return normaliseDesign(t || DEFAULT_FORM_DESIGN);
}
function publishedNoticeVersion(){
  const d = state.documents.find(x => x.id === 'legalDemandNotice');
  return d && d.publishedVersion ? d.publishedVersion : 0;
}
// Values for the fill-in fields of one application
function noticeValues(a){
  const n = a.notice || {}, p = a.applicant || {};
  const plot = state.plots.find(x => x.id === a.plotId) || {};
  const size = plot.sizeSqm || a.sizeSqm;
  return {
    applicant_name: p.fullName || '', nrc: p.nrc || '', phone: p.phone || '', address: p.address || '',
    form_number: a.serialNumber || '', plot_number: a.plotNumber || '', area: a.areaName || '', category: a.categoryName || '',
    plot_size: size ? `${Math.round(size).toLocaleString('en-GB')} sqm` : '', amount: n.amount ? fmtK(n.amount) : '',
    pay_by: n.payBy ? fmtDay(n.payBy) : '', notice_number: n.number || '', issue_date: n.issuedAt ? fmtDay(n.issuedAt) : ''
  };
}
function fillNoticeText(text, v){
  return esc(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => k in v ? `<b>${esc(v[k])}</b>` : m).replace(/\n/g, '<br>');
}
// The whole printable page for a design and a set of values
function noticeDocumentHtml(t, v, withPrintButton){
  t = Object.assign({}, DEFAULT_NOTICE_TEMPLATE, t || {});
  const lines = s => esc(s || '').replace(/\n/g, '<br>');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(t.title)} ${esc(v.notice_number)}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif; color:#111; margin:48px; font-size:14px; line-height:1.55;}
    .top{display:flex; justify-content:space-between; align-items:flex-start; gap:24px; border-bottom:2px solid #111; padding-bottom:16px; margin-bottom:24px;}
    .org{display:flex; gap:16px; align-items:center;} .org img{max-height:72px; max-width:120px;}
    h1{font-size:22px; margin:0 0 2px;} .dept{font-size:14px; font-weight:bold; margin:0;} .addr{font-size:12px; color:#444; margin-top:4px;}
    .ref{text-align:right; white-space:nowrap;} .title{font-size:18px; font-weight:bold; text-transform:uppercase; letter-spacing:.04em; text-align:center; margin:4px 0 20px;}
    table{border-collapse:collapse; width:100%; margin:18px 0;} td{padding:8px 10px; border:1px solid #bbb; vertical-align:top;}
    td:first-child{width:38%; background:#f4f4f4; font-weight:bold;} .amount{font-size:17px; font-weight:bold;}
    h3{font-size:14px; margin:20px 0 6px;}
    @media print{ body{margin:18mm;} .noprint{display:none;} }
  </style></head><body>
  <div class="top">
    <div class="org">${t.logoUrl ? `<img src="${esc(t.logoUrl)}" alt="">` : ''}<div><h1>${esc(t.councilName)}</h1><p class="dept">${esc(t.departmentLine)}</p>
      ${t.address || t.contacts ? `<div class="addr">${lines(t.address)}${t.address && t.contacts ? '<br>' : ''}${lines(t.contacts)}</div>` : ''}</div></div>
    <div class="ref"><b>${esc(v.notice_number)}</b><br>Issued ${esc(v.issue_date)}</div>
  </div>
  <div class="title">${esc(t.title)}</div>
  <p>${fillNoticeText(t.body, v)}</p>
  ${t.showTable ? `<table>
    <tr><td>Application form</td><td>${esc(v.form_number)}</td></tr>
    <tr><td>Plot number</td><td>${esc(v.plot_number)}</td></tr>
    <tr><td>Area</td><td>${esc(v.area)}</td></tr>
    <tr><td>Plot category</td><td>${esc(v.category)}</td></tr>
    <tr><td>Plot size</td><td>${esc(v.plot_size)}</td></tr>
    <tr><td>Amount to pay</td><td class="amount">${esc(v.amount)}</td></tr>
    <tr><td>Pay on or before</td><td><b>${esc(v.pay_by)}</b></td></tr>
  </table>` : ''}
  ${t.payment ? `<h3>Payment</h3><p>${fillNoticeText(t.payment, v)}</p>` : ''}
  ${t.terms ? `<h3>Terms and conditions</h3><p>${fillNoticeText(t.terms, v)}</p>` : ''}
  ${withPrintButton ? '<p class="noprint" style="margin-top:28px;"><button onclick="window.print()">Print</button></p>' : ''}
  </body></html>`;
}
// Legal prints with the design that was published when the notice was issued
function printDemandNotice(id){
  const a = state.applications.find(x => x.id === id);
  if(!a || !a.notice || !a.notice.number) return;
  // Version 0 or none: issued with the built-in design
  const t = noticeTemplateById(a.notice.templateVersion) || DEFAULT_NOTICE_TEMPLATE;
  const w = window.open('', '_blank');
  if(!w){ alert('Allow pop-ups for this site to print the demand notice.'); return; }
  w.document.write(noticeDocumentHtml(t, noticeValues(a), true));
  w.document.close();
}

// ---------- Activity log with name filter ----------
function logUserOptions(){
  const byName = new Map();
  state.users.forEach(u => byName.set(u.username, u.fullName || u.username));
  state.activityLog.forEach(i => { if(i.by && !byName.has(i.by)) byName.set(i.by, i.by); });
  return [...byName.entries()].sort((a,b) => a[1].localeCompare(b[1]));
}
function filteredLog(){
  const q = logSearch.trim().toLowerCase();
  return state.activityLog.filter(i => {
    if(logFilterUser !== 'all' && i.by !== logFilterUser) return false;
    if(!q) return true;
    const u = state.users.find(x => x.username === i.by);
    return [i.action, i.detail, i.dept, i.by, u && u.fullName].some(v => (v || '').toLowerCase().includes(q));
  });
}
// Each log entry gets a type from its action, shown with an icon like a statement
const LOG_TYPES = [
  { key:'rejected', label:'Rejected',  cls:'red',   words:['rejected','failed','blocked','suspended','cancelled','removed'],
    icon:'<path d="M18 6 6 18M6 6l12 12"/>' },
  { key:'approved', label:'Approved',  cls:'green', words:['verified','passed','reactivated','issued plot','plot issued'],
    icon:'<path d="M20 6 9 17l-5-5"/>' },
  { key:'sent',     label:'Sent',      cls:'amber', words:['sent to finance'],
    icon:'<path d="M12 19V5M5 12l7-7 7 7"/>' },
  { key:'received', label:'Received',  cls:'teal',  words:['received'],
    icon:'<path d="M12 5v14M19 12l-7 7-7-7"/>' },
  { key:'opened',   label:'Opened',    cls:'blue',  words:['opened','marked ready'],
    icon:'<path d="M5 12h14M12 5l7 7-7 7"/>' },
  { key:'closed',   label:'Closed',    cls:'grey',  words:['closed','undone'],
    icon:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>' },
  { key:'created',  label:'Created',   cls:'green', words:['created','added','issued'],
    icon:'<path d="M12 5v14M5 12h14"/>' },
  { key:'updated',  label:'Updated',   cls:'blue',  words:['updated','categorised','set','changed'],
    icon:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>' }
];
const LOG_OTHER = { key:'other', label:'Activity', cls:'grey', icon:'<circle cx="12" cy="12" r="3"/>' };
function logType(action){
  const a = (action || '').toLowerCase();
  return LOG_TYPES.find(t => t.words.some(w => a.includes(w))) || LOG_OTHER;
}
let logSort = { key:'date', dir:'desc' };
let logLimit = 50;
function sortLog(key){
  logSort = logSort.key === key ? { key, dir: logSort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'date' ? 'desc' : 'asc' };
  refreshLog();
}
function showMoreLog(){ logLimit += 50; refreshLog(); }
function refreshLog(){ const el = document.getElementById('logList'); if(el) el.innerHTML = logRowsHtml(); }
function logPersonName(i){ const u = state.users.find(x => x.username === i.by); return u && u.fullName ? u.fullName : (i.by || 'System'); }

function logRowsHtml(){
  if(state.activityLog.length === 0) return `<div class="empty-note">No activity recorded yet.</div>`;
  const list = filteredLog();
  if(list.length === 0) return `<div class="empty-note">No activity matches this filter.</div>`;
  const val = {
    type: i => logType(i.action).label,
    dept: i => i.dept || '',
    person: i => logPersonName(i),
    date: i => i.ts || ''
  }[logSort.key];
  const sorted = [...list].sort((a,b) => {
    const r = val(a).localeCompare(val(b));
    return logSort.dir === 'asc' ? r : -r;
  });
  const shown = sorted.slice(0, logLimit);
  const head = (key, label) => `<th class="sortable ${logSort.key === key ? 'on' : ''}" onclick="sortLog('${key}')">${label}<span class="sort-arrows">${logSort.key === key ? (logSort.dir === 'asc' ? '▲' : '▼') : '⇅'}</span></th>`;
  return `
    <div class="log-table-wrap">
      <table class="log-table">
        <thead><tr>
          ${head('type','Type')}
          <th>Activity</th>
          ${head('dept','Department')}
          ${head('person','Done by')}
          ${head('date','Date')}
        </tr></thead>
        <tbody>
          ${shown.map(i => {
            const t = logType(i.action);
            const u = state.users.find(x => x.username === i.by);
            const d = new Date(i.ts);
            return `<tr>
              <td><div class="log-type"><span class="log-icon ${t.cls}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg></span>${t.label}</div></td>
              <td><div class="log-action">${esc(i.action)}</div><div class="log-detail">${esc(i.detail || '')}</div></td>
              <td><span class="log-dept">${esc(i.dept || '—')}</span></td>
              <td>${i.by
                ? `<div class="log-person">${u ? avatarHtml(u) : `<div class="user-avatar">${esc((i.by[0] || '?').toUpperCase())}</div>`}<div><div class="nm">${esc(logPersonName(i))}</div>${u && u.fullName ? `<div class="un">${esc(i.by)}</div>` : ''}</div></div>`
                : '<span class="muted-sm">System</span>'}</td>
              <td class="log-date">${isNaN(d) ? '—' : `${d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}<div class="t">${d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</div>`}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="log-foot">
      <span>Showing ${shown.length} of ${list.length} ${list.length === 1 ? 'entry' : 'entries'}</span>
      ${list.length > shown.length ? '<button class="btn btn-ghost btn-sm" onclick="showMoreLog()">Show more</button>' : ''}
    </div>`;
}
function setLogFilter(v){ logFilterUser = v; logLimit = 50; refreshLog(); }
function setLogSearch(v){ logSearch = v; logLimit = 50; refreshLog(); }
function activityLogPanel(title){
  return `
    <div class="panel">
      <div class="panel-head">
        <h2>${title}</h2>
        <div class="log-filters">
          <select id="logUser" class="filter-select" onchange="setLogFilter(this.value)">
            <option value="all">All staff</option>
            ${logUserOptions().map(([un, nm]) => `<option value="${esc(un)}" ${logFilterUser === un ? 'selected' : ''}>${esc(nm)}${nm !== un ? ` (${esc(un)})` : ''}</option>`).join('')}
          </select>
          <input id="logSearch" class="search-input" type="text" placeholder="Search activity" value="${esc(logSearch)}" oninput="setLogSearch(this.value)">
        </div>
      </div>
      <div id="logList">${logRowsHtml()}</div>
    </div>`;
}
