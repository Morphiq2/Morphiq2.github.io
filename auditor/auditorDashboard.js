// Ndola Land Management System — Auditor: Dashboard page.
// Sees every plot, application and action. Cannot change anything.

function verifiedTotal(){
  let total = 0;
  state.applications.forEach(a => ['appFee','notice'].forEach(f => {
    if(a[f] && a[f].status === 'verified') total += Number(a[f].amount || 0);
  }));
  return total;
}

function renderAuditor(){
  setMapView(null);
  const inProgress = state.applications.filter(a => !CLOSED_STAGES.includes(a.stage)).length;
  const issued = state.applications.filter(a => a.stage === 'allocated').length;
  shell(`
    ${topbar('Auditor Dashboard', 'Read-only view of the whole land issuing process.')}
    <div class="stats-row">
      ${statCard(state.plots.length, 'Total plots')}
      ${statCard(inProgress, 'Applications in progress', 'pending')}
      ${statCard(issued, 'Plots issued', 'sold')}
      ${statCard(fmtK(verifiedTotal()), 'Fees verified')}
    </div>
    ${mapPanelHtml('Plot map', 'Read-only · click a plot for details', true)}
    <div class="panel">
      <div class="panel-head"><h2>All applications</h2><span class="hint">Click a row to see each step</span></div>
      ${applicationsTableHtml(sortedApplications(state.applications), { empty:'No applications yet.' })}
    </div>
    ${activityLogPanel('Activity log')}
  `);
  renderPlotShapesOnMap();
  renderAreaShapes(null);
}

function openApplication(id){
  const a = state.applications.find(x => x.id === id);
  if(!a){ closeModal(); return; }
  openModal(applicationDetailsHtml(a), true);
  modalRefresher = () => openApplication(id);
}

// Sidebar links
initPage({ role:'auditor', page:'auditor', nav:AUDITOR_NAV, render:renderAuditor, needsUsers:true });
