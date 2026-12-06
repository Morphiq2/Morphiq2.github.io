// Planning — Dashboard page: totals, area progress, what to do next
// and recent activity. View only: areas and plots are cut on the Areas and categories page.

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

function tasksHtml(tasks){
  if(tasks.length === 0) return '<div class="side-empty">Nothing to do. Every area has been handed to Legal.</div>';
  return tasks.map(t => `<a class="side-row" href="${t.href}">
      <div style="min-width:0;"><div class="strong-line">${esc(t.a.name)}</div></div>
      <span class="soft-pill ${t.tone}">${t.text}</span>
    </a>`).join('');
}
function recentPlanningHtml(){
  const items = state.activityLog.filter(i => i.dept === DEPT_META.lands.label).slice(0, 5);
  if(items.length === 0) return '<div class="side-empty">No activity yet.</div>';
  return items.map(i => `<div class="side-row">
      <div style="min-width:0;"><div class="strong-line">${esc(i.action)}</div><div class="sub-line ellipsis">${esc(i.detail || '')}</div></div>
      <span class="sub-line" style="white-space:nowrap;">${fmtRelative(i.ts)}</span>
    </div>`).join('');
}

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
    <div class="dash-grid">
      <div class="panel">
        <div class="panel-head"><h2>Areas</h2></div>
        ${areasTableHtml()}
      </div>
      <div>
        <div class="panel">
          <div class="panel-head"><h2>To do</h2></div>
          ${tasksHtml(tasks)}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Recent activity</h2></div>
          ${recentPlanningHtml()}
        </div>
      </div>
    </div>
  `);
}

initPage({ role:'lands', page:'planning', nav:PLANNING_NAV, render:renderPlanning });
