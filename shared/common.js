// Ndola Land Management System — shared page code.
// Page protection, live data, sidebar, pop-ups, online status and the activity log.

const state = { plots: [], applications: [], activityLog: [], users: [], categories: [], areas: [], rounds: [], areaFees: [] };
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
  ['categories','areas','rounds','areaFees'].forEach(name => {
    unsubscribers.push(db.collection(name).onSnapshot(s => {
      state[name] = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
    }, onErr));
  });
  unsubscribers.push(db.collection('activityLog').orderBy('ts','desc').limit(500).onSnapshot(s => {
    state.activityLog = s.docs.map(d => ({ id:d.id, ...d.data() })); scheduleRender();
  }, onErr));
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
    const saved = {};
    document.querySelectorAll('#app input[id], #app select[id], #app textarea[id]').forEach(el => { saved[el.id] = el.value; });
    const focusedId = document.activeElement && document.activeElement.id;
    PAGE.render();
    Object.entries(saved).forEach(([id, v]) => { const el = document.getElementById(id); if(el) el.value = v; });
    afterRender();
    if(focusedId){ const f = document.getElementById(focusedId); if(f) f.focus(); }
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
    `<div class="modal-overlay" onclick="if(event.target===this) closeModal()"><div class="modal-box ${wide ? 'wide' : ''}">${html}</div></div>`;
}

// ---------- Page layout ----------
const ICONS = {
  dash: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
  dept: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/></svg>`,
  file: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/></svg>`,
  map:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/></svg>`,
  fee:  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/></svg>`,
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

// ---------- Applications (shared by Legal, Finance and Auditor) ----------
function applicantName(a){ return a.applicant ? a.applicant.fullName : '—'; }

function applicationsTableHtml(list, opts = {}){
  if(list.length === 0) return `<div class="empty-note">${opts.empty || 'No applications.'}</div>`;
  return `
    <div class="table-wrap"><table>
      <thead><tr><th>Form no.</th><th>Applicant</th><th>Plot</th><th>Stage</th><th>Next step</th><th>Received</th></tr></thead>
      <tbody>
        ${list.map(a => {
          const s = STAGES[a.stage] || {};
          return `
          <tr style="cursor:pointer;" onclick="openApplication('${a.id}')">
            <td><span class="code">${esc(a.serialNumber)}</span></td>
            <td><div class="nm" style="font-weight:500;">${esc(applicantName(a))}</div><div class="muted-sm">${esc(a.applicant && a.applicant.nrc)}</div></td>
            <td><span class="code">${esc(a.plotNumber)}</span><div class="muted-sm" style="margin-top:4px;">${esc(a.categoryName || '')}</div></td>
            <td>${stagePill(a.stage)}</td>
            <td class="who-acts">${s.by ? DEPT_META[s.by].label : '—'}</td>
            <td>${fmtDay(a.submittedAt)}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table></div>`;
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
      d: a.interviewResult ? `${resultText[a.interviewResult]}${a.interviewDate ? ` · held ${fmtDay(a.interviewDate)}` : ''}` : a.interviewDate ? `Set for ${fmtDay(a.interviewDate)}` : '',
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
function applicationDetailsHtml(a){
  const p = a.applicant || {};
  return `
    <div class="modal-head">
      <div>
        <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;"><span class="code lg">${esc(a.serialNumber)}</span>${stagePill(a.stage)}</div>
        <h2>${esc(p.fullName)}</h2>
        <p class="sub">NRC ${esc(p.nrc)}${p.phone ? ` · ${esc(p.phone)}` : ''}${p.address ? ` · ${esc(p.address)}` : ''}</p>
      </div>
      <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
    </div>
    <dl class="detail-list" style="margin-bottom:18px;">
      <dt>Plot</dt><dd><span class="code">${esc(a.plotNumber)}</span> ${catTag(a.categoryName)}</dd>
      <dt>Area</dt><dd>${esc(a.areaName)} · ${a.sizeSqm} sqm</dd>
    </dl>
    ${timelineHtml(a)}`;
}

// Printable demand notice
function printDemandNotice(id){
  const a = state.applications.find(x => x.id === id);
  if(!a || !a.notice || !a.notice.number) return;
  const n = a.notice, p = a.applicant || {};
  const w = window.open('', '_blank');
  if(!w){ alert('Allow pop-ups for this site to print the demand notice.'); return; }
  w.document.write(`<!DOCTYPE html><html><head><title>Demand notice ${esc(n.number)}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif; color:#111; margin:48px; font-size:14px; line-height:1.5;}
    .top{display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #111; padding-bottom:16px; margin-bottom:28px;}
    h1{font-size:22px; margin:0 0 4px;} h2{font-size:16px; margin:0;}
    table{border-collapse:collapse; width:100%; margin:18px 0;}
    td{padding:9px 10px; border:1px solid #bbb; vertical-align:top;} td:first-child{width:38%; background:#f4f4f4; font-weight:bold;}
    .amount{font-size:18px; font-weight:bold;}
    .sign{margin-top:64px; display:flex; justify-content:space-between;} .sign div{width:40%; border-top:1px solid #111; padding-top:6px;}
    @media print{ body{margin:24mm;} button{display:none;} }
  </style></head><body>
  <div class="top"><div><h1>Ndola City Council</h1><h2>Demand Notice</h2></div><div style="text-align:right;"><b>${esc(n.number)}</b><br>Issued ${fmtDay(n.issuedAt)}</div></div>
  <p>To <b>${esc(p.fullName)}</b>, NRC ${esc(p.nrc)}${p.address ? `, ${esc(p.address)}` : ''}.</p>
  <p>Following your successful interview for the plot below, you are required to pay the amount shown on or before the due date for the plot to be issued to you.</p>
  <table>
    <tr><td>Application form</td><td>${esc(a.serialNumber)}</td></tr>
    <tr><td>Plot number</td><td>${esc(a.plotNumber)}</td></tr>
    <tr><td>Area</td><td>${esc(a.areaName)}</td></tr>
    <tr><td>Plot category</td><td>${esc(a.categoryName)}</td></tr>
    <tr><td>Plot size</td><td>${a.sizeSqm} sqm</td></tr>
    <tr><td>Amount to pay</td><td class="amount">${fmtK(n.amount)}</td></tr>
    <tr><td>Pay on or before</td><td><b>${fmtDay(n.payBy)}</b></td></tr>
  </table>
  <p>Pay at the bank and bring the receipt with its transaction ID to the Legal Department. If payment is not made by the due date, this notice may be cancelled and the plot offered to another applicant.</p>
  <div class="sign"><div>Legal Department</div><div>Date</div></div>
  <p style="margin-top:32px;"><button onclick="window.print()">Print</button></p>
  </body></html>`);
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
function logRowsHtml(){
  const list = filteredLog();
  if(state.activityLog.length === 0) return `<div class="empty-note">No activity recorded yet.</div>`;
  if(list.length === 0) return `<div class="empty-note">No activity matches this filter.</div>`;
  return `<div class="log-count">Showing ${list.length} ${list.length === 1 ? 'entry' : 'entries'}</div>` + list.map(i => {
    const u = state.users.find(x => x.username === i.by);
    const who = i.by
      ? `<div class="by">${u ? avatarHtml(u) : `<div class="user-avatar">${esc((i.by[0] || '?').toUpperCase())}</div>`}<div><div>${esc(u && u.fullName ? u.fullName : i.by)}</div>${u && u.fullName ? `<div class="muted-sm">${esc(i.by)}</div>` : ''}</div></div>`
      : `<div class="by system">System</div>`;
    return `
      <div class="log-row">
        <div class="ts">${fmtLogTs(i.ts)}</div>
        <div class="what"><div class="a"><span class="dept">${esc(i.dept)}</span>${esc(i.action)}</div><div class="d">${esc(i.detail)}</div></div>
        ${who}
      </div>`;
  }).join('');
}
function setLogFilter(v){ logFilterUser = v; const el = document.getElementById('logList'); if(el) el.innerHTML = logRowsHtml(); }
function setLogSearch(v){ logSearch = v; const el = document.getElementById('logList'); if(el) el.innerHTML = logRowsHtml(); }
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
