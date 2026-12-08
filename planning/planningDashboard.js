// Planning — Dashboard page: totals, and a table with two tabs: areas and recent activity.
// View only: areas are drawn and plots cut on the Map page.

function openPlanningArea(id){ location.href = 'planningAreas.html?area=' + encodeURIComponent(id); }
const plotsIn = id => state.plots.filter(p => p.areaId === id);

// What Planning still has to do, one line per area
function planningTasks(){
  return state.areas.filter(a => hasBoundary(a) && !a.readyAt).sort(byName).map(a => {
    const plots = plotsIn(a.id), missing = plots.filter(p => !p.categoryId).length;
    if(plots.length === 0) return { a, text:'Cut the plots', tone:'grey', href:'planningMap.html?area=' + a.id };
    if(missing) return { a, text:`Categorise ${missing} plot${missing === 1 ? '' : 's'}`, tone:'amber', href:'planningAreas.html?area=' + a.id };
    return { a, text:'Mark as ready for Legal', tone:'green', href:'planningAreas.html?area=' + a.id };
  });
}

function planningKpisHtml(){
  const preparing = state.areas.filter(a => areaStage(a) === 'preparing').length;
  const ready = state.areas.filter(a => areaStage(a) === 'ready').length;
  const land = state.plots.reduce((s, p) => s + (p.sizeSqm || 0), 0);
  const missing = state.plots.filter(p => !p.categoryId).length;
  return `<div class="kpi-row">
    ${kpiCard('layers', 'blue', preparing, 'Areas being prepared')}
    ${kpiCard('send', 'green', ready, 'Ready for Legal', 'Not yet opened for applications')}
    ${kpiCard('grid', 'purple', state.plots.length, 'Plots cut', land ? fmtSqm(land) + ' in total' : '')}
    ${kpiCard('tag', missing ? 'amber' : 'green', missing, 'Plots without a category')}
  </div>`;
}

function areasTableHtml(){
  const areas = state.areas.filter(hasBoundary).sort(byName);
  return `<table class="clean-table">
    <thead><tr><th>Area</th><th>Size</th><th>Plots</th><th>Categorised</th><th>Status</th></tr></thead>
    <tbody>${areas.length === 0 ? '<tr class="empty-row"><td colspan="5">No areas yet. Click <b>New area</b> to add the first one.</td></tr>' : areas.map(a => {
      const plots = plotsIn(a.id), done = plots.filter(p => p.categoryId).length;
      const pct = plots.length ? Math.round(done / plots.length * 100) : 0;
      return `<tr onclick="openPlanningArea('${a.id}')">
        <td class="strong">${esc(a.name)}</td>
        <td>${a.sizeSqm ? fmtSqm(a.sizeSqm) : '—'}</td>
        <td>${plots.length}</td>
        <td><div class="progress-cell"><div class="progress"><span style="width:${pct}%"></span></div><span class="sub-line">${plots.length ? `${done} of ${plots.length}` : '—'}</span></div></td>
        <td>${areaStagePill(a)}</td>
      </tr>`;
    }).join('')}</tbody>
  </table>`;
}

// Recent Planning activity as a table
function recentPlanningHtml(){
  const items = state.activityLog.filter(i => i.dept === DEPT_META.lands.label).slice(0, 15);
  return `<table class="clean-table">
    <thead><tr><th>Activity</th><th>Details</th><th>Done by</th><th>When</th></tr></thead>
    <tbody>${items.length === 0 ? '<tr class="empty-row"><td colspan="4">No activity yet.</td></tr>' : items.map(i => `
      <tr class="static-row">
        <td class="strong">${esc(i.action)}</td>
        <td><div class="ellipsis" style="max-width:420px;">${esc(i.detail || '')}</div></td>
        <td>${esc(i.by || '—')}</td>
        <td style="white-space:nowrap;">${fmtRelative(i.ts)}</td>
      </tr>`).join('')}</tbody>
  </table>`;
}
let dashTab = 'areas';
function setDashTab(t){ dashTab = t; scheduleRender(); }

function renderPlanning(){
  const tasks = planningTasks();
  shell(`
    <div class="topbar">
      <div><h1>Planning Dashboard</h1>
        <p class="page-sub">${tasks.length ? `${tasks.length} area${tasks.length === 1 ? ' needs' : 's need'} work before going to Legal.` : 'You are up to date.'}</p></div>
      <div class="btn-row" style="margin:0;">
        <a class="btn btn-ghost btn-sm" href="planningMap.html">View map</a>
        <a class="btn btn-primary btn-sm" href="planningMap.html">New area</a>
      </div>
    </div>
    ${planningKpisHtml()}
    <div class="panel">
      <div class="panel-head">
        <div class="tabs">
          <button class="tab ${dashTab === 'areas' ? 'active' : ''}" onclick="setDashTab('areas')">Areas<span class="n">${state.areas.filter(hasBoundary).length}</span></button>
          <button class="tab ${dashTab === 'activity' ? 'active' : ''}" onclick="setDashTab('activity')">Recent activity</button>
        </div>
      </div>
      ${dashTab === 'activity' ? recentPlanningHtml() : areasTableHtml()}
    </div>
  `);
}

initPage({ role:'lands', page:'planning', nav:PLANNING_NAV, render:renderPlanning });
