// Legal — Applications page.

let legalTab = 'all';

let legalSearch = '';

// ---------- Applications ----------
const LEGAL_TABS = {
  all:       { label:'All',               test: () => true },
  action:    { label:'Needs your action', test: needsLegal },
  finance:   { label:'With Finance',      test: a => (STAGES[a.stage] || {}).by === 'finance' },
  interview: { label:'Interviews',        test: a => a.stage === 'interview' },
  notice:    { label:'Demand notices',    test: a => ['notice','notice_check','notice_rejected','ready'].includes(a.stage) },
  waiting:   { label:'Waiting list',      test: a => a.stage === 'waiting' },
  issued:    { label:'Issued',            test: a => a.stage === 'allocated' },
  closed:    { label:'Closed',            test: a => ['failed','notice_cancelled','closed'].includes(a.stage) }
};

function legalAppsList(){
  const q = legalSearch.trim().toLowerCase();
  return sortedApplications(state.applications.filter(a => LEGAL_TABS[legalTab].test(a)).filter(a => {
    if(!q) return true;
    const p = a.applicant || {};
    return [a.serialNumber, a.plotNumber, a.areaName, p.fullName, p.nrc, p.phone, a.notice && a.notice.number].some(v => (v || '').toLowerCase().includes(q));
  }));
}

function setLegalTab(t){ legalTab = t; renderLegalApplications(); }

function setLegalSearch(v){ legalSearch = v; const el = document.getElementById('legalAppsTable'); if(el) el.innerHTML = applicationsTableHtml(legalAppsList(), { empty:'No applications match.' }); }

function renderLegalApplications(){
  shell(`
    ${topbar('Applications', 'Every land application, from form to plot issued.')}
    <div class="panel">
      <div class="panel-head">
        <div class="tabs">
          ${Object.entries(LEGAL_TABS).map(([k,t]) => `<button class="tab ${legalTab === k ? 'active' : ''}" onclick="setLegalTab('${k}')">${t.label}<span class="n">${state.applications.filter(t.test).length}</span></button>`).join('')}
        </div>
        <div class="log-filters">
          <input id="legalSearch" class="search-input" type="text" placeholder="Search applications" value="${esc(legalSearch)}" oninput="setLegalSearch(this.value)">
          <button class="btn btn-primary btn-sm" onclick="openNewApplication()">New application</button>
        </div>
      </div>
      <div id="legalAppsTable">${applicationsTableHtml(legalAppsList(), { empty:'No applications match.' })}</div>
    </div>
  `);
}

initPage({ role:'legal', page:'legal-apps', nav:LEGAL_NAV, render:renderLegalApplications });
