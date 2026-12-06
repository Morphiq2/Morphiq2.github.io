// Planning — Areas page: the list of areas. With ?area=<id> it opens
// one area to categorise its plots, edit it and mark it ready for Legal.
// Areas are drawn and plots are cut on the Map page.

let selectedAreaId = new URLSearchParams(location.search).get('area');
function selectedArea(){ return areaById(selectedAreaId) || null; }
function selectPlanningArea(id){
  selectedAreaId = id;
  selectedPlotIds = new Set();
  history.replaceState(null, '', id ? '?area=' + encodeURIComponent(id) : location.pathname);
  scheduleRender();
}
const plotsOf = id => state.plots.filter(p => p.areaId === id);
function progressHtml(done, total){
  const pct = total ? Math.round(done / total * 100) : 0;
  return `<div class="progress-cell"><div class="progress"><span style="width:${pct}%"></span></div><span class="sub-line">${total ? `${done} of ${total}` : '—'}</span></div>`;
}

// ---------- All areas ----------
function renderAreasOverview(){
  const areas = [...state.areas].sort(byName);
  shell(`
    <div class="topbar">
      <div><h1>Areas</h1><p class="page-sub">Open an area to categorise its plots and hand it to Legal.</p></div>
      <a class="btn btn-primary btn-sm" href="planningMap.html">New area on the map</a>
    </div>
    <div>
      <div class="panel">
        <div class="panel-head"><h2>${areas.length} area${areas.length === 1 ? '' : 's'}</h2></div>
        <table class="clean-table">
          <thead><tr><th>Area</th><th>Size</th><th>Plots</th><th>Categorised</th><th>Status</th></tr></thead>
          <tbody>${areas.length === 0 ? '<tr class="empty-row"><td colspan="5">No areas yet. Draw the first one on the Map page.</td></tr>' : areas.map(a => {
            const plots = plotsOf(a.id);
            return `<tr onclick="selectPlanningArea('${a.id}')">
              <td class="strong">${esc(a.name)}</td>
              <td>${a.sizeSqm ? fmtSqm(a.sizeSqm) : '—'}</td>
              <td>${plots.length}</td>
              <td>${progressHtml(plots.filter(p => p.categoryId).length, plots.length)}</td>
              <td>${areaStagePill(a)}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>
    </div>
  `);
}

// ---------- Editing an area: its name ----------
function openAreaModal(id){
  const a = areaById(id);
  if(!a) return;
  openModal(`
    <h2>Edit area</h2>
    <div class="form-field"><label>Area name</label><input id="areaName" type="text" value="${esc(a.name)}"></div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="saveArea('${a.id}')">Save</button>
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    </div>
  `);
}
function saveArea(id){
  const name = document.getElementById('areaName').value.trim();
  if(!name){ alert('Enter the area name.'); return; }
  if(state.areas.some(a => a.id !== id && a.name.toLowerCase() === name.toLowerCase())){ alert('An area with that name already exists.'); return; }
  const old = areaById(id).name;
  if(name === old){ closeModal(); return; }
  withBusy(async () => {
    await db.collection('areas').doc(id).update({ name, updatedAt: new Date().toISOString() });
    // Plots keep a copy of their area's name
    await Promise.all(plotsOf(id).map(p => db.collection('plots').doc(p.id).update({ areaName: name })));
    await log('Area renamed', `${old} → ${name}`);
    closeModal();
  });
}

// ---------- Categorising plots ----------
let selectedPlotIds = new Set();
function uncategorisedCount(areaId){ return plotsOf(areaId).filter(p => !p.categoryId).length; }
function togglePlotPick(id){
  if(selectedPlotIds.has(id)) selectedPlotIds.delete(id); else selectedPlotIds.add(id);
  scheduleRender();
}
function pickAllPlots(on){
  selectedPlotIds = new Set(on ? plotsOf(selectedAreaId).map(p => p.id) : []);
  scheduleRender();
}
function categoriseBarHtml(area){
  const cats = [...state.categories].sort(byName);
  if(cats.length === 0){
    return `<div class="cat-bar"><span class="count" style="white-space:normal;">No categories have been added yet. Add them on the <a href="planningSettings.html">Settings</a> page.</span></div>`;
  }
  const n = selectedPlotIds.size;
  return `<div class="cat-bar">
    <span class="count">${n} selected</span>
    <select id="applyCategory" class="filter-select"><option value="">Choose a category</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
    <button class="btn btn-primary btn-sm" onclick="applyCategory()" ${n ? '' : 'disabled'}>Apply</button>
  </div>`;
}
function applyCategory(){
  const area = selectedArea();
  if(!area || area.readyAt) return;
  const category = categoryById(document.getElementById('applyCategory').value);
  if(!category){ alert('Choose a category to apply.'); return; }
  const plots = state.plots.filter(p => selectedPlotIds.has(p.id) && p.areaId === area.id);
  if(plots.length === 0){ alert('Select at least one plot.'); return; }
  withBusy(async () => {
    await Promise.all(plots.map(p => db.collection('plots').doc(p.id).update({ categoryId: category.id, categoryName: category.name })));
    await log('Plots categorised', `${category.name} · ${area.name} · ${plots.map(p => p.plotNumber).join(', ')}`);
    selectedPlotIds = new Set();
    const sel = document.getElementById('applyCategory'); if(sel) sel.value = '';
  });
}

// ---------- Ready for Legal ----------
function markAreaReady(id, ready){
  const area = areaById(id);
  const plots = plotsOf(id).length;
  if(ready && !plots){ alert('Cut at least one plot on the Map page first.'); return; }
  if(ready && uncategorisedCount(id)){ alert('Give every plot in this area a category before marking it ready.'); return; }
  const msg = ready
    ? `Mark ${area.name} as ready for Legal? It has ${plots} plot${plots === 1 ? '' : 's'}. Plots can no longer be cut or categorised once it is ready.`
    : `Undo ready for ${area.name}? Legal will no longer see it until you mark it ready again.`;
  if(!confirm(msg)) return;
  withBusy(async () => {
    await db.collection('areas').doc(id).update(ready
      ? { readyAt: new Date().toISOString(), readyBy: currentUser.username }
      : { readyAt: null, readyBy: null });
    await log(ready ? 'Area marked ready for Legal' : 'Area ready undone', `${area.name} · ${plots} plots`);
  });
}

// ---------- One area ----------
function renderAreaDetail(area){
  const plots = plotsOf(area.id).sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
  const missing = plots.filter(p => !p.categoryId).length;
  const opened = !!roundForArea(area.id);
  const picking = !area.readyAt && plots.length > 0;
  const blockReason = !plots.length ? 'Cut at least one plot first' : missing ? `${missing} plot${missing === 1 ? ' has' : 's have'} no category yet` : '';
  const allOn = plots.length && plots.every(p => selectedPlotIds.has(p.id));
  shell(`
    <div class="breadcrumb"><button onclick="selectPlanningArea(null)">Areas</button><span>/</span><span style="color:var(--ink);">${esc(area.name)}</span></div>
    <div class="topbar">
      <div><h1>${esc(area.name)}</h1>
        <p class="page-sub">${areaStagePill(area)}<span style="margin-left:10px;">${area.sizeSqm ? fmtSqm(area.sizeSqm) + ' · ' : ''}${plots.length} plot${plots.length === 1 ? '' : 's'}${area.readyAt ? ` · marked ready ${fmtDay(area.readyAt)} by ${esc(area.readyBy)}` : ''}</span></p></div>
      <div class="btn-row" style="margin:0;">
        <a class="btn btn-ghost btn-sm" href="planningMap.html?area=${area.id}">Open on map</a>
        ${opened ? '' : `<button class="btn btn-ghost btn-sm" onclick="openAreaModal('${area.id}')">Edit area</button>`}
        ${!area.readyAt
          ? `<button class="btn btn-primary btn-sm" onclick="markAreaReady('${area.id}', true)" ${blockReason ? `disabled title="${blockReason}"` : ''}>Mark as ready for Legal</button>`
          : opened ? '' : `<button class="btn btn-ghost btn-sm" onclick="markAreaReady('${area.id}', false)">Undo ready</button>`}
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Plots</h2>${area.readyAt ? `<span class="hint">${opened ? 'Opened by Legal: no more changes' : 'Ready for Legal: undo ready to make changes'}</span>` : `<span class="hint">${missing ? `${missing} of ${plots.length} still need a category` : plots.length ? 'Every plot has a category' : ''}</span>`}</div>
      ${picking ? categoriseBarHtml(area) : ''}
      <table class="clean-table">
        <thead><tr>
          ${picking ? `<th class="pick-col"><input type="checkbox" class="pick-box" ${allOn ? 'checked' : ''} onchange="pickAllPlots(this.checked)" title="Select all"></th>` : ''}
          <th>Plot no.</th><th>Name</th><th>Size</th><th>Category</th><th>Status</th><th></th>
        </tr></thead>
        <tbody>${plots.length === 0 ? `<tr class="empty-row"><td colspan="${picking ? 7 : 6}">No plots yet. Cut them on the <a href="planningMap.html?area=${area.id}">Map</a> page.</td></tr>` : plots.map(p => `
          <tr class="${selectedPlotIds.has(p.id) ? 'picked' : ''}" onclick="${picking ? `togglePlotPick('${p.id}')` : `openPlotModal('${p.id}')`}">
            ${picking ? `<td class="pick-col"><input type="checkbox" class="pick-box" ${selectedPlotIds.has(p.id) ? 'checked' : ''} onclick="event.stopPropagation(); togglePlotPick('${p.id}')"></td>` : ''}
            <td class="strong">${esc(p.plotNumber)}</td>
            <td>${esc(p.name || '—')}</td>
            <td>${p.sizeSqm ? fmtSqm(p.sizeSqm) : '—'}</td>
            <td>${catTag(p.categoryName)}</td>
            <td>${plotPill(p.status)}</td>
            <td style="text-align:right; white-space:nowrap;">
              <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); openPlotModal('${p.id}')">Details</button>
              <a class="btn btn-ghost btn-sm" href="planningMap.html?plot=${p.id}" onclick="event.stopPropagation()">View on map</a>
            </td>
          </tr>`).join('')}</tbody>
      </table>
    </div>
  `);
}

function renderPlanningAreas(){
  const area = selectedArea();
  if(area) renderAreaDetail(area); else renderAreasOverview();
}

initPage({ role:'lands', page:'planning-areas', nav:PLANNING_NAV, render:renderPlanningAreas });
