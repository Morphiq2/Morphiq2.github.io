// Legal — Areas page.
// Lists the areas Planning has marked ready. Opening an area (legalAreas.html?area=<id>) shows
// everything about it: its fees, applications, totals, plot owners, map section and plots.

function openedAreaId(){ return new URLSearchParams(location.search).get('area'); }
function openArea(id){ location.href = id ? 'legalAreas.html?area=' + encodeURIComponent(id) : 'legalAreas.html'; }
const readyAreas = () => state.areas.filter(a => a.readyAt).sort(byName);
// Fees can be changed until the first demand notice in the area is issued
function areaFeesLocked(areaId){ return state.applications.some(a => a.areaId === areaId && a.notice && a.notice.number); }
// Categories used by the area's plots (every plot has one before the area reaches Legal)
function areaCategories(area){ return [...new Set(state.plots.filter(p => p.areaId === area.id).map(p => p.categoryId).filter(Boolean))].map(categoryById).filter(Boolean).sort(byName); }

function renderLegalAreas(){
  const area = areaById(openedAreaId());
  if(area && area.readyAt) renderLegalArea(area); else renderLegalAreaList();
}

// ---------- All ready areas: names only ----------
function renderLegalAreaList(){
  const areas = readyAreas();
  shell(`
    ${topbar('Areas', 'Areas prepared by Planning.')}
    ${areas.length === 0 ? '<div class="empty-note">Planning has not marked any area as ready yet.</div>' : `
    <div class="area-name-grid">
      ${areas.map(a => {
        const hasPlots = state.plots.some(p => p.areaId === a.id && p.status === 'available');
        return `
        <button class="area-name-card" onclick="openArea('${a.id}')">
          <span class="pin ${hasPlots ? 'has' : 'none'}" title="${hasPlots ? 'Plots available' : 'No plots available'}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></span>
          <span class="nm">${esc(a.name)}</span>
        </button>`;
      }).join('')}
    </div>`}
  `);
}

// ---------- One area ----------
// Two tabs, Applications and Plots. Fees and interview dates are set in one pop-up,
// opened from the button next to Open for applications.
let areaSection = ['plots','online'].includes(new URLSearchParams(location.search).get('tab')) ? new URLSearchParams(location.search).get('tab') : 'applications';
function setAreaSection(k){ areaSection = k; scheduleRender(); }
let openFeesOnLoad = new URLSearchParams(location.search).get('fees') === '1';

function renderLegalArea(area){
  const plots = state.plots.filter(p => p.areaId === area.id).sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
  const count = s => plots.filter(p => p.status === s).length;
  const r = roundForArea(area.id);
  const open = isRoundOpen(r);
  const apps = state.applications.filter(a => a.areaId === area.id);
  const needsSetting = areaFee(area.id) === null || interviewsMissing(area, r);
  const sections = [
    { k:'applications', label:'Applications', n: apps.length },
    { k:'online',       label:'Online',       n: newOnlineSubmissions(area.id).length, hot: newOnlineSubmissions(area.id).length > 0 },
    { k:'plots',        label:'Plots',        n: plots.length }
  ];
  setMapView(area);
  shell(`
    <div class="breadcrumb"><button onclick="openArea(null)">Areas</button><span>/</span><span style="color:var(--ink);">${esc(area.name)}</span></div>
    <div class="topbar">
      <div><h1>${esc(area.name)}</h1>
        <p class="page-sub"><span class="status-dot ${open ? 'on' : ''}"></span>${r ? `${roundStatusText(r)} · up to ${r.limitPerPlot} applicants per plot` : 'Not opened for applications yet'}</p></div>
      <div class="btn-row" style="margin:0;">
        <button class="btn btn-ghost btn-sm" onclick="openFeesInterviews('${area.id}')">Fees and interviews${needsSetting ? '<span class="btn-dot" title="Something still needs setting"></span>' : ''}</button>
        ${open ? `<button class="btn btn-ghost btn-sm" onclick="closeRound('${r.id}')">Close applications</button>`
               : `<button class="btn btn-primary btn-sm" onclick="openRoundModal('${area.id}')" ${count('available') ? '' : 'disabled title="No available plots"'}>Open for applications</button>`}
      </div>
    </div>
    <div class="stats-row">
      ${statCard(plots.length, 'Plots')}
      ${statCard(count('available'), 'Available', 'available')}
      ${statCard(count('allocated'), 'Allocated', 'sold')}
      ${statCard(apps.length, 'Applicants')}
    </div>
    <div class="page-tabs">
      ${sections.map(t => `<button class="page-tab ${areaSection === t.k ? 'active' : ''}" onclick="setAreaSection('${t.k}')">${t.label}<span class="n ${t.hot ? 'hot' : ''}">${t.n}</span></button>`).join('')}
    </div>
    ${areaSection === 'plots' ? areaPlotsHtml(area, plots, r) : areaSection === 'online' ? onlinePanelHtml(area, r) : areaApplicationsPanelHtml(area)}
  `);
  if(areaSection === 'plots'){ renderAreaShapes(null); renderPlotShapesOnMap(); }
  if(openFeesOnLoad){ openFeesOnLoad = false; openFeesInterviews(area.id); }
}

// Fees and interview dates together, in one pop-up that stays up to date
function openFeesInterviews(areaId){
  const area = areaById(areaId);
  if(!area) return;
  const plots = state.plots.filter(p => p.areaId === area.id);
  const r = roundForArea(area.id);
  openModal(`
    <div class="modal-head"><h2>Fees and interviews</h2><button class="x" onclick="closeModal()" title="Close">✕</button></div>
    <p class="sub">${esc(area.name)}</p>
    <div class="modal-section">${areaFeesPanelHtml(area)}</div>
    <div class="modal-section">${areaInterviewsHtml(area, plots, r)}</div>
  `, 'xwide');
  modalRefresher = () => openFeesInterviews(areaId);
}

// ---------- Interview dates, one range per category ----------
function roundCategories(plots){
  return [...new Set(plots.map(p => p.categoryId).filter(Boolean))].map(categoryById).filter(Boolean).sort(byName);
}
// True when a category has applicants waiting for interview but no dates yet
function interviewsMissing(area, r){
  if(!r) return false;
  const dates = r.interviewDates || {};
  return state.applications.some(a => a.roundId === r.id && a.stage === 'interview' && !(dates[a.categoryId] && dates[a.categoryId].from));
}
function areaInterviewsHtml(area, plots, r){
  if(!r) return `<div class="panel"><div class="empty-note">Open the area for applications first. Interview dates are set for each round of applications.</div></div>`;
  const cats = roundCategories(plots);
  const dates = r.interviewDates || {};
  const inRound = state.applications.filter(a => a.roundId === r.id);
  return `
    <div class="panel">
      <div class="panel-head"><h2>Interview dates</h2><span class="hint">Applications ${isRoundOpen(r) ? 'close' : 'closed'} ${fmtDay(r.deadline)}</span></div>
      <table class="clean-table">
        <thead><tr><th>Category</th><th>For interview</th><th>From</th><th>To</th><th>Status</th></tr></thead>
        <tbody>${cats.length === 0 ? '<tr class="empty-row"><td colspan="5">No categorised plots in this area.</td></tr>' : cats.map(c => {
          const d = dates[c.id] || {};
          const waiting = inRound.filter(a => a.categoryId === c.id && a.stage === 'interview').length;
          return `<tr class="static-row">
            <td class="strong">${esc(c.name)}</td>
            <td>${waiting} applicant${waiting === 1 ? '' : 's'}</td>
            <td><input id="ivFrom_${c.id}" type="date" class="filter-select date-input" value="${d.from || ''}" min="${r.deadline}"></td>
            <td><input id="ivTo_${c.id}" type="date" class="filter-select date-input" value="${d.to || ''}" min="${r.deadline}"></td>
            <td>${d.from ? '<span class="soft-pill green">Set</span>' : waiting ? '<span class="soft-pill amber">Not set</span>' : '<span class="soft-pill grey">Not set</span>'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      ${cats.length ? `<div class="btn-row" style="margin-top:16px;"><button class="btn btn-primary" onclick="saveInterviewDates('${r.id}')">Save interview dates</button></div>
      <p class="field-hint">Every applicant in a category is interviewed within its dates. Dates must be after applications close. Results can be recorded once applications have closed.</p>` : ''}
    </div>`;
}
function saveInterviewDates(roundId){
  const r = state.rounds.find(x => x.id === roundId);
  const area = areaById(r.areaId);
  const cats = roundCategories(state.plots.filter(p => p.areaId === r.areaId));
  const out = {};
  const changes = [];
  for(const c of cats){
    const from = document.getElementById('ivFrom_' + c.id).value;
    const to = document.getElementById('ivTo_' + c.id).value;
    if(!from && !to) continue;
    if(!from || !to){ alert(`Enter both dates for ${c.name}.`); return; }
    if(from <= r.deadline){ alert(`Interviews for ${c.name} must start after applications close on ${fmtDay(r.deadline)}.`); return; }
    if(to < from){ alert(`For ${c.name}, the end date must be on or after the start date.`); return; }
    out[c.id] = { from, to };
    const old = (r.interviewDates || {})[c.id] || {};
    if(old.from !== from || old.to !== to) changes.push(`${c.name}: ${periodText({ from, to })}`);
  }
  if(changes.length === 0 && Object.keys(out).length === Object.keys(r.interviewDates || {}).length){ alert('Nothing has changed.'); return; }
  withBusy(async () => {
    await db.collection('rounds').doc(roundId).update({ interviewDates: out, interviewDatesUpdatedAt: new Date().toISOString(), interviewDatesUpdatedBy: currentUser.username });
    await log('Interview dates set', `${area.name} · ${changes.join(' · ') || 'dates removed'}`);
    alert('Interview dates saved.');
  });
}

// ---------- Online applications from the public page ----------
// Each one waits here until Legal accepts it (it then becomes a normal application with a
// form number, and Finance checks its transaction ID) or rejects it.
let onlineFilter = 'new';
function setOnlineFilter(f){ onlineFilter = f; scheduleRender(); }
function onlinePanelHtml(area, r){
  const all = state.publicApplications.filter(s => s.areaId === area.id).sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  const tabs = [['new', 'Waiting'], ['accepted', 'Accepted'], ['rejected', 'Rejected']];
  const list = all.filter(s => s.status === onlineFilter);
  return `
    <div class="panel">
      <div class="panel-head">
        <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${onlineFilter === k ? 'active' : ''}" onclick="setOnlineFilter('${k}')">${l}<span class="n">${all.filter(s => s.status === k).length}</span></button>`).join('')}</div>
        <span class="hint">Sent from the public application page</span>
      </div>
      <table class="clean-table">
        <thead><tr><th>Reference</th><th>Applicant</th><th>Plot</th><th>Fee transaction ID</th><th>Sent</th><th></th></tr></thead>
        <tbody>${list.length === 0 ? `<tr class="empty-row"><td colspan="6">${onlineFilter === 'new' ? 'No online applications waiting.' : 'None.'}</td></tr>` : list.map(s => {
          const p = s.applicant || {};
          return `<tr class="static-row">
            <td class="strong">${esc(s.ref)}</td>
            <td><div class="strong-line">${esc(p.fullName)}</div><div class="sub-line">NRC ${esc(p.nrc)} · ${esc(p.phone || '')}</div></td>
            <td>${esc(s.plotNumber)}</td>
            <td>${esc(s.feeTxId)}</td>
            <td>${fmtDay(s.submittedAt)}</td>
            <td style="text-align:right; white-space:nowrap;">
              <button class="btn btn-ghost btn-sm" onclick="openOnlineSubmission('${s.id}')">View</button>
              ${s.status === 'new' ? `<button class="btn btn-approve btn-sm" onclick="acceptOnline('${s.id}')">Accept</button>
                <button class="btn btn-reject btn-sm" onclick="rejectOnline('${s.id}')">Reject</button>`
                : s.status === 'accepted' && s.applicationId ? `<button class="btn btn-ghost btn-sm" onclick="openApplication('${s.applicationId}')">${esc(s.serialNumber || 'Application')}</button>`
                : `<span class="sub-line" title="${esc(s.rejectReason || '')}">Rejected</span>`}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}
function openOnlineSubmission(id){
  const s = state.publicApplications.find(x => x.id === id);
  if(!s) return;
  openModal(`
    <div class="modal-head"><div><span class="code lg">${esc(s.ref)}</span><h2 style="margin-top:8px;">${esc(s.applicant.fullName)}</h2>
      <p class="sub">NRC ${esc(s.applicant.nrc)}${s.applicant.phone ? ` · ${esc(s.applicant.phone)}` : ''}${s.applicant.address ? ` · ${esc(s.applicant.address)}` : ''}</p></div>
      <button class="x" onclick="closeModal()" title="Close">✕</button></div>
    <dl class="detail-list" style="margin:16px 0;">
      <dt>Plot</dt><dd>${esc(s.plotNumber)} · ${esc(s.areaName)}</dd>
      <dt>Sent</dt><dd>${fmtDate(s.submittedAt)}</dd>
      <dt>Fee transaction ID</dt><dd>${esc(s.feeTxId)}</dd>
      ${applicantExtraHtml(s)}
      ${s.status === 'rejected' ? `<dt>Rejected</dt><dd>${esc(s.rejectReason || '')} <span class="sub-line">${fmtDay(s.handledAt)} · ${esc(s.handledBy)}</span></dd>` : ''}
    </dl>
    ${s.status === 'new' ? `<div class="btn-row"><button class="btn btn-approve" onclick="acceptOnline('${s.id}')">Accept</button><button class="btn btn-reject" onclick="rejectOnline('${s.id}')">Reject</button></div>` : ''}
  `, true);
}
// Accepting creates a normal application, checked the same way as a paper one
function acceptOnline(id){
  const s = state.publicApplications.find(x => x.id === id);
  if(!s || s.status !== 'new') return;
  const p = state.plots.find(x => x.id === s.plotId);
  const r = state.rounds.find(x => x.id === s.roundId);
  if(!p || !r){ alert('The plot or the round of applications no longer exists. Reject this application.'); return; }
  if(p.status !== 'available'){ alert(`${p.plotNumber} is no longer available. Reject this application.`); return; }
  if((s.submittedAt || '').slice(0, 10) > r.deadline){ alert('This was sent after applications closed. Reject this application.'); return; }
  if(plotApplications(p, r).length >= r.limitPerPlot){ alert(`${p.plotNumber} has reached its limit of applicants. Reject this application.`); return; }
  if(plotApplications(p, r).some(a => (a.applicant || {}).nrc === s.applicant.nrc)){ alert('This applicant has already applied for this plot. Reject this application.'); return; }
  const fee = areaFee(p.areaId);
  if(fee === null){ alert(`Set the application fee for ${p.areaName} first, under Fees and interviews.`); return; }
  if(!confirm(`Accept ${s.ref} from ${s.applicant.fullName} for ${p.plotNumber}? It gets a form number and Finance checks the transaction ID.`)) return;
  withBusy(async () => {
    const serialNumber = await nextNumber('applications', 'FRM-');
    const now = new Date().toISOString();
    const ref = await db.collection('applications').add({
      serialNumber, roundId: r.id, plotId: p.id, plotNumber: p.plotNumber,
      areaId: p.areaId, areaName: p.areaName, categoryId: p.categoryId, categoryName: p.categoryName, sizeSqm: p.sizeSqm,
      applicant: s.applicant, ...(Array.isArray(s.formAnswers) ? { formAnswers: s.formAnswers, formVersion: s.formVersion || 0 } : { development: s.development || {} }),
      appFee: { amount: fee, txId: s.feeTxId, status:'pending', enteredAt: now, enteredBy: currentUser.username },
      stage: 'fee_check', submittedAt: s.submittedAt, submittedBy: currentUser.username, updatedAt: now,
      source: 'online', onlineRef: s.ref
    });
    await db.collection('publicApplications').doc(id).update({ status:'accepted', applicationId: ref.id, serialNumber, handledAt: now, handledBy: currentUser.username });
    await log('Online application accepted', `${s.ref} → ${serialNumber} · ${s.applicant.fullName} · ${p.plotNumber}`);
    closeModal();
  });
}
function rejectOnline(id){
  const s = state.publicApplications.find(x => x.id === id);
  if(!s || s.status !== 'new') return;
  const reason = prompt(`Why is ${s.ref} from ${s.applicant.fullName} being rejected?`);
  if(reason === null) return;
  if(!reason.trim()){ alert('Enter a reason.'); return; }
  withBusy(async () => {
    const now = new Date().toISOString();
    await db.collection('publicApplications').doc(id).update({ status:'rejected', rejectReason: reason.trim(), handledAt: now, handledBy: currentUser.username });
    await log('Online application rejected', `${s.ref} · ${s.applicant.fullName} · ${reason.trim()}`);
    closeModal();
  });
}

// The map across the full width, with the plots listed underneath
function areaPlotsHtml(area, plots, r){
  return `
    ${mapPanelHtml('Map', 'Click a plot for its applicants', true, '', 'tall')}
    <div class="panel">
      <div class="panel-head"><h2>Plots</h2></div>
      <table class="clean-table">
        <thead><tr><th>Plot no.</th><th>Name</th><th>Category</th><th>Size</th><th>Applicants</th><th>Status</th></tr></thead>
        <tbody>${plots.length === 0 ? '<tr class="empty-row"><td colspan="6">No plots in this area.</td></tr>' : plots.map(p => {
          const n = plotApplications(p, r).length;
          return `<tr onclick="openPlotModal('${p.id}')">
            <td class="strong">${esc(p.plotNumber)}</td>
            <td>${esc(p.name || '—')}</td>
            <td>${catTag(p.categoryName)}</td>
            <td>${p.sizeSqm ? fmtSqm(p.sizeSqm) : '—'}</td>
            <td>${r ? `${n} of ${r.limitPerPlot}` : '—'}</td>
            <td>${plotPill(p.status)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}

// ---------- Applications in this area ----------
// The blank form, built from the design IT published, for printing and handing to applicants
function applicationFormLinkHtml(){
  const v = publishedFormVersion();
  return `<button class="btn btn-ghost btn-sm" onclick="printPaperForm(publishedFormDesign())" title="${v ? 'Version ' + v : 'Built-in form'}">Print application form</button>`;
}
let areaAppTab = 'all';
let areaAppSearch = '';
function areaAppsList(areaId){
  const q = areaAppSearch.trim().toLowerCase();
  return sortedApplications(state.applications.filter(a => a.areaId === areaId && LEGAL_TABS[areaAppTab].test(a) && matchesSearch(a, q)));
}
function setAreaAppTab(t){ areaAppTab = t; scheduleRender(); }
function setAreaAppSearch(v){
  areaAppSearch = v;
  const el = document.getElementById('areaAppsTable');
  if(el) el.innerHTML = applicationsTableHtml(areaAppsList(openedAreaId()), { empty:'No applications match.' });
}
function areaApplicationsPanelHtml(area){
  const inArea = state.applications.filter(a => a.areaId === area.id);
  const open = isRoundOpen(roundForArea(area.id));
  return `
    <div class="panel">
      <div class="panel-head">
        <div class="tabs">
          ${Object.entries(LEGAL_TABS).map(([k,t]) => `<button class="tab ${areaAppTab === k ? 'active' : ''}" onclick="setAreaAppTab('${k}')">${t.label}<span class="n">${inArea.filter(t.test).length}</span></button>`).join('')}
        </div>
        <div class="log-filters">
          <input id="areaAppSearch" class="search-input" type="text" placeholder="Search applications" value="${esc(areaAppSearch)}" oninput="setAreaAppSearch(this.value)">
          ${applicationFormLinkHtml()}
          <button class="btn btn-primary btn-sm" onclick="openNewApplication(null, '${area.id}')" ${open ? '' : 'disabled title="Open the area for applications first"'}>New application</button>
        </div>
      </div>
      <div id="areaAppsTable">${applicationsTableHtml(areaAppsList(area.id), { empty: inArea.length ? 'No applications match.' : 'No applications in this area yet.' })}</div>
    </div>`;
}

// ---------- Fees for this area ----------
function areaFeesPanelHtml(area){
  const f = feesForArea(area.id), prices = f.categoryPrices || {};
  const cats = areaCategories(area);
  const locked = areaFeesLocked(area.id);
  if(locked){
    return `
      <div class="panel">
        <div class="panel-head"><h2>Fees</h2><span class="pill neutral">Locked</span></div>
        <div class="fee-line"><span>Application fee</span><strong>${areaFee(area.id) !== null ? fmtK(areaFee(area.id)) : 'Not set'}</strong></div>
        ${cats.map(c => `<div class="fee-line"><span>${esc(c.name)}</span><strong>${Number(prices[c.id]) > 0 ? fmtK(prices[c.id]) : 'Not set'}</strong></div>`).join('')}
        <p class="field-hint">Fees are locked because a demand notice has been issued in this area.</p>
      </div>`;
  }
  const input = (id, val, ph) => `<input id="${id}" class="filter-select" style="width:100%;" type="number" min="0" step="0.01" placeholder="${ph}" value="${val ?? ''}">`;
  return `
    <div class="panel">
      <div class="panel-head"><h2>Fees</h2>${f.updatedAt ? `<span class="hint">Changed ${fmtDay(f.updatedAt)} by ${esc(f.updatedBy)}</span>` : ''}</div>
      <div class="form-field"><label>Application fee, non-refundable (K)</label>${input('feeApp', f.applicationFee, 'e.g. 500')}</div>
      <label style="display:block; font-size:13px; font-weight:500; color:#374151; margin-bottom:6px;">Demand notice amount by category (K)</label>
      <div class="table-wrap"><table>
        <tbody>${cats.map(c => `<tr><td style="font-weight:500;">${esc(c.name)}</td><td style="width:200px;">${input('price_' + c.id, prices[c.id], 'e.g. 50000')}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="btn-row"><button class="btn btn-primary" onclick="saveAreaFees('${area.id}')">Save fees</button></div>
      <p class="field-hint">You can change these until the first demand notice in this area is issued.</p>
    </div>`;
}
function saveAreaFees(areaId){
  const area = areaById(areaId);
  if(areaFeesLocked(areaId)){ alert('Fees are locked because a demand notice has been issued in this area.'); return; }
  const applicationFee = parseFloat(document.getElementById('feeApp').value);
  if(!(applicationFee > 0)){ alert('Enter the application fee.'); return; }
  const categoryPrices = {};
  for(const c of areaCategories(area)){
    const v = parseFloat(document.getElementById('price_' + c.id).value);
    if(v > 0) categoryPrices[c.id] = v;
  }
  withBusy(async () => {
    await db.collection('areaFees').doc(areaId).set({
      areaName: area.name, applicationFee, categoryPrices,
      updatedAt: new Date().toISOString(), updatedBy: currentUser.username
    });
    const list = areaCategories(area).filter(c => categoryPrices[c.id]).map(c => `${c.name} ${fmtK(categoryPrices[c.id])}`).join(', ');
    await log('Area fees updated', `${area.name} · application fee ${fmtK(applicationFee)}${list ? ' · ' + list : ''}`);
    alert('Fees saved.');
  });
}

// ---------- Opening and closing applications ----------
function openRoundModal(areaId){
  const area = areaById(areaId);
  if(areaFee(areaId) === null){ alert(`Set the application fee for ${area.name} first.`); return; }
  const usedCats = [...new Set(state.plots.filter(p => p.areaId === areaId).map(p => p.categoryId))];
  const missing = usedCats.map(categoryById).filter(c => c && noticeAmountFor({ areaId, categoryId: c.id }) === null);
  if(missing.length){ alert(`Set the demand notice amount for: ${missing.map(c => c.name).join(', ')}.`); return; }
  const avail = state.plots.filter(p => p.areaId === areaId && p.status === 'available').length;
  openModal(`
    <h2>Open ${esc(area.name)} for applications</h2>
    <p class="sub">${avail} available plot${avail === 1 ? '' : 's'} will take applications until the deadline. Application fee: ${fmtK(areaFee(areaId))}.</p>
    <div class="form-row-2">
      <div class="form-field"><label>Deadline</label><input id="rdDeadline" type="date" min="${todayStr()}" value="${addDays(30)}"></div>
      <div class="form-field"><label>Applicants per plot</label><input id="rdLimit" type="number" min="1" step="1" value="10"></div>
    </div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="openRound('${areaId}')">Open applications</button>
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    </div>
    <p class="field-hint">Applications close at the end of the deadline day. Interviews can be recorded after that.</p>
  `);
}
function openRound(areaId){
  const area = areaById(areaId);
  const deadline = document.getElementById('rdDeadline').value;
  const limit = parseInt(document.getElementById('rdLimit').value, 10);
  if(!deadline || deadline < todayStr()){ alert('Choose a deadline from today onwards.'); return; }
  if(!(limit >= 1)){ alert('Enter how many applicants each plot can take.'); return; }
  withBusy(async () => {
    await db.collection('rounds').add({
      areaId, areaName: area.name, deadline, limitPerPlot: limit,
      openedAt: new Date().toISOString(), openedBy: currentUser.username, closedAt: null
    });
    await log('Applications opened', `${area.name} · deadline ${fmtDay(deadline)} · ${limit} per plot`);
    closeModal();
  });
}
function closeRound(id){
  const r = state.rounds.find(x => x.id === id);
  if(!confirm(`Close applications for ${r.areaName} now? No more applications can be taken, and interviews can start.`)) return;
  withBusy(async () => {
    await db.collection('rounds').doc(id).update({ closedAt: new Date().toISOString(), closedBy: currentUser.username });
    await log('Applications closed', r.areaName);
  });
}

initPage({ role:'legal', page:'legal-areas', nav:LEGAL_NAV, render:renderLegalAreas });
