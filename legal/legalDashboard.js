// Legal — Dashboard page.

// ---------- Dashboard ----------
function renderLegalDashboard(){
  const openRounds = state.areas.filter(a => isRoundOpen(roundForArea(a.id))).length;
  const active = state.applications.filter(a => !CLOSED_STAGES.includes(a.stage)).length;
  const needs = sortedApplications(legalNeedsAction());
  shell(`
    ${topbar('Legal Dashboard')}
    <div class="stats-row">
      ${statCard(openRounds, 'Areas open for applications', 'available')}
      ${statCard(active, 'Applications in progress')}
      ${statCard(needs.length, 'Need your action', 'pending')}
      ${statCard(withFinance().length, 'Waiting for Finance')}
      ${statCard(state.applications.filter(a => a.stage === 'allocated').length, 'Plots issued', 'sold')}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Needs your action</h2><button class="btn btn-primary btn-sm" onclick="openNewApplication()">New application</button></div>
      ${applicationsTableHtml(needs, { empty:'Nothing waiting on Legal right now.' })}
    </div>
  `);
}

initPage({ role:'legal', page:'legal', nav:LEGAL_NAV, render:renderLegalDashboard });
