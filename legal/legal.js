// Ndola Land Management System — Legal department: code shared by every Legal page.
// Application windows, interviews, demand notices, the waiting list and issuing plots.

// Sidebar links for every Legal page
const LEGAL_NAV = [
  { view:'legal', label:'Dashboard', icon:'dash', href:'legalDashboard.html' },
  { view:'legal-areas', label:'Areas', icon:'map', href:'legalAreas.html', badge: () => legalNeedsAction().length },
  { view:'legal-owners', label:'Plot owners', icon:'owners', href:'legalPlotOwners.html' },
  { view:'settings', label:'Settings', icon:'settings', href:'legalSettings.html' }
];

let showWhenReady = null;   // open a new application as soon as it arrives

let noticeFormFor = null;   // application whose demand notice form is showing

afterRender = () => {
  if(showWhenReady && state.applications.some(a => a.id === showWhenReady)){
    const id = showWhenReady; showWhenReady = null;
    openApplication(id);
  }
};

// ---------- Small helpers ----------
const ACTIVE_HOLDER = ['notice','notice_check','notice_rejected','ready','allocated'];

function plotHolder(plotId){ return state.applications.find(a => a.plotId === plotId && ACTIVE_HOLDER.includes(a.stage)); }

function roundOf(a){ return state.rounds.find(r => r.id === a.roundId); }

// An interview can only be recorded once the area's applications have closed
function canInterview(a){ return a.stage === 'interview' && !isRoundOpen(roundOf(a)); }

function needsLegal(a){
  const by = (STAGES[a.stage] || {}).by;
  if(by !== 'legal') return false;
  return a.stage !== 'interview' || canInterview(a);
}

const legalNeedsAction = () => state.applications.filter(needsLegal);

// Tabs for an area's applications
const LEGAL_TABS = {
  all:       { label:'All',               test: () => true },
  action:    { label:'Needs your action', test: needsLegal },
  finance:   { label:'With Finance',      test: a => (STAGES[a.stage] || {}).by === 'finance' },
  interview: { label:'Interviews',        test: a => a.stage === 'interview' },
  notice:    { label:'Demand notices',    test: a => ['notice','notice_check','notice_rejected','ready'].includes(a.stage) },
  waiting:   { label:'Waiting list',      test: a => a.stage === 'waiting' },
  finished:  { label:'Finished',          test: a => CLOSED_STAGES.includes(a.stage) }
};
function matchesSearch(a, q){
  if(!q) return true;
  const p = a.applicant || {};
  return [a.serialNumber, a.plotNumber, a.areaName, a.categoryName, p.fullName, p.nrc, p.phone, a.notice && a.notice.number].some(v => (v || '').toLowerCase().includes(q));
}

const withFinance = () => state.applications.filter(a => (STAGES[a.stage] || {}).by === 'finance');

function openPlotsForApplications(){
  return state.plots.filter(p => {
    if(p.status !== 'available') return false;
    const area = areaById(p.areaId);
    if(!area || !area.readyAt) return false;
    const r = roundForArea(p.areaId);
    return isRoundOpen(r) && plotApplications(p, r).length < r.limitPerPlot;
  }).sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
}


// Legal's own plot window: applicants and the waiting list (replaces the map's default)
function openPlotModal(id){
  const p = state.plots.find(x => x.id === id);
  if(!p) return;
  const r = roundForArea(p.areaId), amount = noticeAmountFor(p);
  const apps = sortedApplications(plotApplications(p, r));
  const holder = plotHolder(p.id);
  const waiting = apps.filter(a => a.stage === 'waiting');
  const canApply = p.status === 'available' && isRoundOpen(r) && apps.length < r.limitPerPlot;
  openModal(`
    <div class="modal-head">
      <div>
        <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;"><span class="code lg">${esc(p.plotNumber)}</span>${plotPill(p.status)}</div>
        <h2>${esc(p.areaName)}</h2>
        <p class="sub">${esc(p.categoryName)} · ${p.sizeSqm} sqm</p>
      </div>
      <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
    </div>
    <dl class="detail-list" style="margin-bottom:16px;">
      <dt>Applications</dt><dd>${roundStatusText(r)}${r ? ` · ${apps.length} of ${r.limitPerPlot}` : ''}</dd>
      <dt>Demand notice</dt><dd>${amount !== null ? fmtK(amount) : 'Amount not set'}</dd>
      ${holder ? `<dt>${p.status === 'allocated' ? 'Issued to' : 'Offered to'}</dt><dd>${esc(applicantName(holder))} <span class="muted-sm">${esc(holder.serialNumber)}</span></dd>` : ''}
      <dt>Waiting list</dt><dd>${waiting.length ? waiting.map(a => esc(applicantName(a))).join(', ') : 'Nobody'}</dd>
    </dl>
    ${apps.length ? `<div style="border:1px solid var(--border); border-radius:10px; padding:0 14px;">${apps.map(a => `
      <div class="list-row" style="cursor:pointer;" onclick="openApplication('${a.id}')">
        <div><div class="t">${esc(applicantName(a))}</div><div class="muted-sm">${esc(a.serialNumber)} · NRC ${esc((a.applicant || {}).nrc)}</div></div>
        ${appStagePill(a)}
      </div>`).join('')}</div>` : '<div class="empty-note">No applications for this plot in the current round.</div>'}
    ${canApply ? `<div class="btn-row"><button class="btn btn-primary" onclick="openNewApplication('${p.id}')">New application for this plot</button></div>` : ''}
  `, true);
  modalRefresher = () => openPlotModal(id);
}

// ---------- New application ----------
// areaId limits the choice to one area's plots
function openNewApplication(plotId, areaId){
  const open = openPlotsForApplications().filter(p => !areaId || p.areaId === areaId);
  if(open.length === 0){ alert(areaId ? 'No plots in this area are taking applications. Open the area for applications first, or every plot has reached its limit.' : 'No plots are taking applications. Open an area for applications first, or every open plot has reached its limit.'); return; }
  openModal(`
    <h2>New application</h2>
    <p class="sub">Enter the details from the applicant's paper form.</p>
    <div class="form-field"><label>Plot applied for</label>
      <select id="naPlot" onchange="showApplicationFee()">
        ${open.map(p => { const r = roundForArea(p.areaId); return `<option value="${p.id}" ${p.id === plotId ? 'selected' : ''}>${esc(p.plotNumber)} · ${esc(p.areaName)} · ${esc(p.categoryName)} · ${plotApplications(p, r).length}/${r.limitPerPlot} applicants</option>`; }).join('')}
      </select>
    </div>
    <div class="form-field"><label>Applicant full name</label><input id="naName" type="text" placeholder="First and last name"></div>
    <div class="form-row-2">
      <div class="form-field"><label>NRC number</label><input id="naNrc" type="text" placeholder="e.g. 123456/78/1"></div>
      <div class="form-field"><label>Phone number</label><input id="naPhone" type="text" placeholder="e.g. 0977 123 456"></div>
    </div>
    <div class="form-field"><label>Address</label><input id="naAddress" type="text" placeholder="Physical address"></div>
    <div class="action-box">
      <div class="fee-line"><span>Application fee (non-refundable)</span><strong id="naFee"></strong></div>
      <div class="form-field" style="margin-top:12px;"><label>Bank transaction ID</label><input id="naTx" type="text" placeholder="From the bank receipt"></div>
    </div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="submitNewApplication()">Save application</button>
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    </div>
    <p class="field-hint">A form number is created automatically. Finance will then check the transaction ID.</p>
  `, true);
  showApplicationFee();
}
// The fee shown depends on the area of the plot chosen
function showApplicationFee(){
  const p = state.plots.find(x => x.id === document.getElementById('naPlot').value);
  const fee = p ? areaFee(p.areaId) : null;
  document.getElementById('naFee').textContent = fee !== null ? fmtK(fee) : 'Not set for this area';
}

function submitNewApplication(){
  const plotId = document.getElementById('naPlot').value;
  const fullName = document.getElementById('naName').value.trim();
  const nrc = document.getElementById('naNrc').value.trim();
  const phone = document.getElementById('naPhone').value.trim();
  const address = document.getElementById('naAddress').value.trim();
  const txId = document.getElementById('naTx').value.trim();
  if(!fullName || !nrc){ alert("Enter the applicant's full name and NRC number."); return; }
  if(!txId){ alert('Enter the bank transaction ID for the application fee.'); return; }
  const p = state.plots.find(x => x.id === plotId);
  const r = p && roundForArea(p.areaId);
  if(!p || !isRoundOpen(r)){ alert('Applications for this area are closed.'); return; }
  if(plotApplications(p, r).length >= r.limitPerPlot){ alert('This plot has reached its limit of applicants.'); return; }
  if(plotApplications(p, r).some(a => (a.applicant || {}).nrc === nrc)){ alert('This applicant has already applied for this plot.'); return; }
  const fee = areaFee(p.areaId);
  if(fee === null){ alert(`Set the application fee for ${p.areaName} first, under Fees and interviews on its page under Areas.`); return; }
  withBusy(async () => {
    const serialNumber = await nextNumber('applications', 'FRM-');
    const now = new Date().toISOString();
    const ref = await db.collection('applications').add({
      serialNumber, roundId: r.id, plotId: p.id, plotNumber: p.plotNumber,
      areaId: p.areaId, areaName: p.areaName, categoryId: p.categoryId, categoryName: p.categoryName, sizeSqm: p.sizeSqm,
      applicant: { fullName, nrc, phone, address },
      appFee: { amount: fee, txId, status:'pending', enteredAt: now, enteredBy: currentUser.username },
      stage: 'fee_check', submittedAt: now, submittedBy: currentUser.username, updatedAt: now
    });
    await log('Application received', `${serialNumber} · ${fullName} · ${p.plotNumber} · ${p.areaName}`);
    closeModal();
    showWhenReady = ref.id;
    scheduleRender();
  });
}

// ---------- One application ----------
function openApplication(id){
  const a = state.applications.find(x => x.id === id);
  if(!a){ closeModal(); return; }
  if(noticeFormFor && noticeFormFor !== id) noticeFormFor = null;
  openModal(applicationDetailsHtml(a) + legalActionHtml(a), true);
  modalRefresher = () => openApplication(id);
}

function noticeFormHtml(a){
  const plot = state.plots.find(p => p.id === a.plotId) || a;
  const amount = noticeAmountFor(plot);
  return `
    <div class="action-box">
      <h3>Demand notice for ${esc(applicantName(a))}</h3>
      <div class="fee-line"><span>Plot</span><strong>${esc(a.plotNumber)} · ${esc(a.categoryName)}</strong></div>
      <div class="fee-line"><span>Amount to pay</span><strong>${amount !== null ? fmtK(amount) : 'Set the amount for this category on the area page first'}</strong></div>
      <div class="form-field" style="margin-top:12px;"><label>Pay on or before</label><input id="actPayBy" type="date" min="${todayStr()}" value="${addDays(30)}"></div>
      <div class="btn-row">
        <button class="btn btn-primary" onclick="issueNotice('${a.id}')" ${amount !== null ? '' : 'disabled'}>Issue demand notice</button>
        <button class="btn btn-ghost" onclick="noticeFormFor = null; openApplication('${a.id}')">Cancel</button>
      </div>
    </div>`;
}

function legalActionHtml(a){
  const box = (title, body) => `<div class="action-box"><h3>${title}</h3>${body}</div>`;
  const n = a.notice || {};
  const holder = plotHolder(a.plotId);
  if(noticeFormFor === a.id && ['interview','waiting'].includes(a.stage)) return noticeFormHtml(a);
  switch(a.stage){
    case 'fee_check':
    case 'notice_check':
      return `<p class="field-hint">Waiting for Finance to check the transaction ID.</p>`;
    case 'fee_rejected':
      return box('Re-enter the application fee transaction ID', `
        <div class="form-field"><label>Bank transaction ID</label><input id="actTx" type="text" placeholder="From the bank receipt"></div>
        <div class="btn-row"><button class="btn btn-primary" onclick="resubmitFee('${a.id}','appFee','fee_check')">Send to Finance</button></div>`);
    case 'interview': {
      const r = roundOf(a);
      if(isRoundOpen(r)) return `<p class="field-hint">Interviews start after applications for ${esc(a.areaName)} close on ${fmtDay(r.deadline)}.</p>`;
      const period = interviewPeriodFor(a);
      if(!period) return box('Interview', `
        <p style="font-size:13.5px; margin-bottom:12px;">Interview dates for <b>${esc(a.categoryName)}</b> in ${esc(a.areaName)} have not been set yet.</p>
        <div class="btn-row">${typeof openFeesInterviews === 'function'
          ? `<button class="btn btn-primary" onclick="closeModal(); openFeesInterviews('${a.areaId}')">Set interview dates</button>`
          : `<a class="btn btn-primary" href="legalAreas.html?area=${a.areaId}&fees=1">Set interview dates</a>`}</div>`);
      return box('Interview', `
        <div class="fee-line"><span>Interviews for ${esc(a.categoryName)}</span><strong>${periodText(period)}</strong></div>
        <div class="btn-row">
          ${holder ? '' : `<button class="btn btn-approve" onclick="noticeFormFor='${a.id}'; openApplication('${a.id}')">Selected</button>`}
          <button class="btn btn-ghost" onclick="recordInterview('${a.id}','waiting')">Waiting list</button>
          <button class="btn btn-reject" onclick="recordInterview('${a.id}','fail')">Failed</button>
        </div>
        ${holder ? `<p class="field-hint">${esc(a.plotNumber)} has already been offered to ${esc(applicantName(holder))}, so this applicant can only go on the waiting list or fail.</p>`
          : '<p class="field-hint">Only one applicant can be selected for each plot. Selecting issues their demand notice.</p>'}`);
    }
    case 'waiting':
      if(holder) return `<p class="field-hint">On the waiting list. ${esc(a.plotNumber)} is ${holder.stage === 'allocated' ? 'issued' : 'offered'} to ${esc(applicantName(holder))}.</p>`;
      return box('Select from the waiting list', `
        <p style="font-size:13.5px; margin-bottom:12px;">${esc(a.plotNumber)} is available again. Select ${esc(applicantName(a))} and issue a demand notice.</p>
        <div class="btn-row"><button class="btn btn-primary" onclick="noticeFormFor='${a.id}'; openApplication('${a.id}')">Select and issue demand notice</button></div>`);
    case 'notice':
    case 'notice_rejected':
      return box(a.stage === 'notice' ? 'Demand notice payment' : 'Re-enter the payment transaction ID', `
        <div class="fee-line"><span>Demand notice</span><strong>${esc(n.number)}</strong></div>
        <div class="fee-line"><span>Amount to pay</span><strong>${fmtK(n.amount)}</strong></div>
        <div class="fee-line"><span>Pay on or before</span><strong>${fmtDay(n.payBy)}${todayStr() > n.payBy ? ' <span class="pill rejected">Overdue</span>' : ''}</strong></div>
        <div class="form-field" style="margin-top:12px;"><label>Bank transaction ID</label><input id="actTx" type="text" placeholder="From the bank receipt"></div>
        <div class="btn-row">
          <button class="btn btn-primary" onclick="resubmitFee('${a.id}','notice','notice_check')">Send to Finance</button>
          <button class="btn btn-ghost" onclick="printDemandNotice('${a.id}')">Print notice</button>
          <button class="btn btn-reject" style="margin-left:auto;" onclick="cancelNotice('${a.id}')">Cancel notice</button>
        </div>`);
    case 'ready':
      return box('Issue the plot', `
        <p style="font-size:13.5px; margin-bottom:12px;">The demand notice is paid and verified. Issue <strong>${esc(a.plotNumber)}</strong> to ${esc(applicantName(a))}.</p>
        <div class="btn-row"><button class="btn btn-primary" onclick="issuePlot('${a.id}')">Issue plot</button><button class="btn btn-ghost" onclick="printDemandNotice('${a.id}')">Print notice</button></div>`);
    case 'allocated':
      return `<div class="btn-row"><button class="btn btn-ghost" onclick="printDemandNotice('${a.id}')">Print demand notice</button></div>`;
    default:
      return '';
  }
}

function updateApplication(id, data){
  return db.collection('applications').doc(id).update({ ...data, updatedAt: new Date().toISOString() });
}

function resubmitFee(id, field, nextStage){
  const a = state.applications.find(x => x.id === id);
  const txId = document.getElementById('actTx').value.trim();
  if(!txId){ alert('Enter the bank transaction ID.'); return; }
  withBusy(async () => {
    const prev = a[field] || {};
    await updateApplication(id, {
      [field]: { ...prev, txId, status:'pending', enteredAt: new Date().toISOString(), enteredBy: currentUser.username, checkedAt:null, checkedBy:null, reason:null },
      stage: nextStage
    });
    await log(field === 'appFee' ? 'Application fee sent to Finance' : 'Demand notice payment sent to Finance', `${a.serialNumber} · ${applicantName(a)} · ${txId}`);
  });
}


function recordInterview(id, result){
  const a = state.applications.find(x => x.id === id);
  const msg = result === 'waiting'
    ? `Put ${applicantName(a)} on the waiting list for ${a.plotNumber}?`
    : `Record that ${applicantName(a)} FAILED the interview?`;
  if(!confirm(msg)) return;
  withBusy(async () => {
    const now = new Date().toISOString();
    await updateApplication(id, { interviewResult: result, interviewRecordedAt: now, interviewRecordedBy: currentUser.username,
      stage: result === 'waiting' ? 'waiting' : 'failed' });
    await log(result === 'waiting' ? 'Interview passed: waiting list' : 'Interview failed', `${a.serialNumber} · ${applicantName(a)} · ${a.plotNumber}`);
  });
}

// Select an applicant (from the interview or the waiting list) and issue their demand notice
function issueNotice(id){
  const a = state.applications.find(x => x.id === id);
  const payBy = document.getElementById('actPayBy').value;
  const plot = state.plots.find(p => p.id === a.plotId);
  const amount = plot ? noticeAmountFor(plot) : null;
  if(!payBy || payBy < todayStr()){ alert('Choose the date the applicant must pay by.'); return; }
  if(amount === null){ alert(`Set the demand notice amount for ${a.categoryName} in ${a.areaName} first, under Fees and interviews on its page under Areas.`); return; }
  if(!confirm(`Select ${applicantName(a)} for ${a.plotNumber} and issue a demand notice for ${fmtK(amount)}?`)) return;
  withBusy(async () => {
    const number = await nextNumber('notices', 'DN-');
    const now = new Date().toISOString();
    const appRef = db.collection('applications').doc(id);
    const plotRef = db.collection('plots').doc(a.plotId);
    const fromStage = a.stage;
    await db.runTransaction(async t => {
      const ps = await t.get(plotRef), as = await t.get(appRef);
      if(!ps.exists || ps.data().status !== 'available') throw new Error('This plot has already been offered to someone else.');
      if(!as.exists || !['interview','waiting'].includes(as.data().stage)) throw new Error('This application has already moved on.');
      t.update(appRef, {
        ...(fromStage === 'interview' ? { interviewResult:'selected', interviewRecordedAt: now, interviewRecordedBy: currentUser.username } : {}),
        selectedFromWaitingList: fromStage === 'waiting',
        notice: { number, amount, payBy, issuedAt: now, issuedBy: currentUser.username, status:'unpaid', templateVersion: publishedNoticeVersion() },
        stage: 'notice', updatedAt: now
      });
      t.update(plotRef, { status:'offered' });
    });
    noticeFormFor = null;
    await log('Demand notice issued', `${number} · ${a.serialNumber} · ${applicantName(a)} · ${a.plotNumber} · ${fmtK(amount)} · pay by ${fmtDay(payBy)}${fromStage === 'waiting' ? ' · from waiting list' : ''}`);
  });
}

function cancelNotice(id){
  const a = state.applications.find(x => x.id === id);
  if(!confirm(`Cancel demand notice ${a.notice.number} for ${applicantName(a)}? ${a.plotNumber} will become available, and you can select someone from its waiting list.`)) return;
  withBusy(async () => {
    const now = new Date().toISOString();
    const appRef = db.collection('applications').doc(id);
    const plotRef = db.collection('plots').doc(a.plotId);
    await db.runTransaction(async t => {
      const s = await t.get(appRef);
      if(!s.exists || !['notice','notice_rejected'].includes(s.data().stage)) throw new Error('This demand notice can no longer be cancelled.');
      t.update(appRef, { notice: { ...s.data().notice, cancelledAt: now, cancelledBy: currentUser.username }, stage:'notice_cancelled', updatedAt: now });
      t.update(plotRef, { status:'available' });
    });
    await log('Demand notice cancelled', `${a.notice.number} · ${applicantName(a)} · ${a.plotNumber}`);
    openPlotModal(a.plotId);
  });
}

function issuePlot(id){
  const a = state.applications.find(x => x.id === id);
  if(!confirm(`Issue ${a.plotNumber} to ${applicantName(a)}?`)) return;
  // Everyone else still waiting for this plot is closed off
  const others = state.applications.filter(x => x.plotId === a.plotId && x.id !== id && ['waiting','interview'].includes(x.stage));
  withBusy(async () => {
    const now = new Date().toISOString();
    const appRef = db.collection('applications').doc(id);
    const plotRef = db.collection('plots').doc(a.plotId);
    await db.runTransaction(async t => {
      const s = await t.get(appRef);
      if(!s.exists || s.data().stage !== 'ready') throw new Error('This application is not ready to issue.');
      t.update(appRef, { stage:'allocated', allocatedAt: now, allocatedBy: currentUser.username, updatedAt: now });
      t.update(plotRef, { status:'allocated', allocatedTo: a.applicant.fullName, allocatedAt: now });
      others.forEach(o => t.update(db.collection('applications').doc(o.id), { stage:'closed', updatedAt: now }));
    });
    await log('Plot issued', `${a.plotNumber} · ${applicantName(a)} · ${a.serialNumber}`);
  });
}
