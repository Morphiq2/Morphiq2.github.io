// Planning — Dashboard page: the whole map with every area and plot (view only).
// Areas and plots are cut on the Areas and categories page.

function planningStatsHtml(){
  const count = s => state.plots.filter(p => p.status === s).length;
  return statCard(state.areas.length, 'Areas')
    + statCard(state.plots.length, 'Total plots')
    + statCard(count('available'), 'Available', 'available')
    + statCard(count('allocated'), 'Allocated', 'sold');
}
function openPlanningArea(id){ location.href = 'planningAreas.html?area=' + encodeURIComponent(id); }

function areaStatusPill(a){
  if(!a.readyAt) return '<span class="pill neutral">Being prepared</span>';
  return roundForArea(a.id) ? '<span class="pill offered">With Legal</span>' : '<span class="pill available">Ready for Legal</span>';
}
function areasOverviewHtml(){
  const areas = state.areas.filter(areaRect).sort(byName);
  if(areas.length === 0) return `<div class="empty-note">No areas yet.<div style="margin-top:12px;"><button class="btn btn-primary btn-sm" onclick="navigateTo('planning-areas')">Areas and categories</button></div></div>`;
  return areas.map(a => {
    const plots = state.plots.filter(p => p.areaId === a.id);
    const missing = plots.filter(p => !p.categoryId).length;
    return `
      <div class="list-row" style="cursor:pointer;" onclick="openPlanningArea('${a.id}')">
        <div><div class="t">${esc(a.name)}</div>
          <div class="muted-sm">${plots.length} plot${plots.length === 1 ? '' : 's'}${missing ? ` · ${missing} without a category` : ''} · ${plots.filter(p => p.status === 'allocated').length} allocated</div></div>
        ${areaStatusPill(a)}
      </div>`;
  }).join('');
}

function renderPlanning(){
  setMapView(null);
  shell(`
    ${topbar('Planning Dashboard')}
    <div class="stats-row">${planningStatsHtml()}</div>
    <div class="layout-map">
      ${mapPanelHtml('Ndola map', 'Click an area to open it', true)}
      <div class="panel">
        <div class="panel-head"><h2>Areas</h2></div>
        ${areasOverviewHtml()}
      </div>
    </div>
  `);
  renderPlotShapesOnMap();
  renderAreaShapes('openPlanningArea');
}

initPage({ role:'lands', page:'planning', nav:PLANNING_NAV, render:renderPlanning });
