// Planning — Areas and categories page.
// Without ?area= it shows all areas and the categories. With ?area=<id> it opens
// that area to cut its plots, categorise them and mark it ready for Legal.

// ---------- Areas and categories ----------
let pendingAreaRect = null;   // section just drawn on the map for a new area

function renderAreasOverview(){
  const cats = [...state.categories].sort(byName);
  const areas = [...state.areas].sort(byName);
  setMapView(null);
  shell(`
    ${topbar('Areas and categories', 'Drag on the map to cut a new area. Open an area to cut and categorise its plots.')}
    <div class="layout-map">
      ${mapPanelHtml('Areas on the map', 'Drag on the map to select a new area', false)}
      <div>
        <div class="panel">
          <div class="panel-head"><h2>Areas</h2></div>
          ${areas.length === 0 ? '<div class="empty-note">No areas yet. Drag on the map to select the first one.</div>' : areas.map(a => {
            const plots = state.plots.filter(p => p.areaId === a.id).length;
            return `
            <div class="list-row">
              <div style="min-width:0;">
                <div class="t">${esc(a.name)} <span class="muted-sm">· ${plots} plot${plots === 1 ? '' : 's'}${a.readyAt ? ' · ready for Legal' : ''}</span></div>
                <div class="chips" style="margin-top:8px;">${(a.categoryIds || []).map(categoryById).filter(Boolean).sort(byName).map(c => `<span class="chip">${esc(c.name)}</span>`).join('') || '<span class="muted-sm">No categories</span>'}</div>
              </div>
              <div style="display:flex; gap:6px;">
                <button class="btn btn-ghost btn-sm" onclick="openAreaModal('${a.id}')">Edit</button>
                <button class="btn btn-primary btn-sm" onclick="selectPlanningArea('${a.id}')">Open</button>
              </div>
            </div>`;
          }).join('')}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Categories</h2></div>
          <div class="inline-form" style="margin-bottom:14px;">
            <input id="newCategory" type="text" placeholder="e.g. Commercial – High cost" onkeydown="if(event.key==='Enter') addCategory()">
            <button class="btn btn-primary btn-sm" onclick="addCategory()">Add</button>
          </div>
          ${cats.length === 0 ? `<div class="empty-note">No categories yet.<div style="margin-top:12px;"><button class="btn btn-ghost btn-sm" onclick="addStandardCategories()">Add the standard list</button></div></div>` :
            cats.map(c => {
              const used = state.plots.some(p => p.categoryId === c.id);
              return `<div class="list-row"><div class="t">${esc(c.name)}</div>${used ? '<span class="muted-sm">In use</span>' : `<button class="btn btn-ghost btn-sm" onclick="removeCategory('${c.id}')">Remove</button>`}</div>`;
            }).join('')}
        </div>
      </div>
    </div>
  `);
  renderPlotShapesOnMap();
  renderAreaShapes('selectPlanningArea');
  enableMapDrawing({ cls:'area-shape temp', clickSize:0, onDone: newAreaSection });
}
function newAreaSection(r){
  if(r.x2 - r.x1 < 5 || r.y2 - r.y1 < 5){ removeTempShape(); alert('That section is too small. Drag a bigger box.'); return; }
  const overlap = state.areas.filter(areaRect).find(a => a.x1 < r.x2 && a.x2 > r.x1 && a.y1 < r.y2 && a.y2 > r.y1);
  if(overlap){ removeTempShape(); alert(`That section overlaps ${overlap.name}. Areas can't overlap.`); return; }
  pendingAreaRect = r;
  openAreaModal(null);
}
function addCategory(){
  const name = document.getElementById('newCategory').value.trim();
  if(!name) return;
  if(state.categories.some(c => c.name.toLowerCase() === name.toLowerCase())){ alert('That category already exists.'); return; }
  withBusy(async () => {
    await db.collection('categories').add({ name, createdAt: new Date().toISOString(), createdBy: currentUser.username });
    await log('Category added', name);
    document.getElementById('newCategory').value = '';
  });
}

function addStandardCategories(){
  withBusy(async () => {
    for(const name of STANDARD_CATEGORIES){
      await db.collection('categories').add({ name, createdAt: new Date().toISOString(), createdBy: currentUser.username });
    }
    await log('Categories added', STANDARD_CATEGORIES.join(', '));
  });
}

function removeCategory(id){
  const c = categoryById(id);
  if(!c || !confirm(`Remove the category "${c.name}"?`)) return;
  withBusy(async () => {
    await db.collection('categories').doc(id).delete();
    for(const a of state.areas.filter(a => (a.categoryIds || []).includes(id))){
      await db.collection('areas').doc(a.id).update({ categoryIds: a.categoryIds.filter(x => x !== id) });
    }
    await log('Category removed', c.name);
  });
}

function openAreaModal(id){
  const a = id ? areaById(id) : null;
  if(!a && !pendingAreaRect){ alert('Drag on the map to select the new area first.'); return; }
  const cats = [...state.categories].sort(byName);
  openModal(`
    <h2>${a ? 'Edit area' : 'New area'}</h2>
    <p class="sub">Tick the categories of land allowed in this area. You can also do this later, before categorising its plots.</p>
    <div class="form-field"><label>Area name</label><input id="areaName" type="text" placeholder="e.g. Kansenshi Extension" value="${a ? esc(a.name) : ''}"></div>
    <label style="display:block; font-size:13px; font-weight:500; color:#374151; margin-bottom:6px;">Categories available</label>
    ${cats.length === 0 ? '<p class="field-hint" style="margin:0 0 16px;">No categories have been added yet. Add them on this page, then click Edit on the area to tick them.</p>' : ''}
    <div class="check-list" ${cats.length ? '' : 'style="display:none;"'}>
      ${cats.map(c => `<label><input type="checkbox" class="areaCat" value="${c.id}" ${a && (a.categoryIds || []).includes(c.id) ? 'checked' : ''}>${esc(c.name)}</label>`).join('')}
    </div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="saveArea(${a ? `'${a.id}'` : ''})">Save area</button>
      <button class="btn btn-ghost" onclick="cancelAreaModal()">Cancel</button>
    </div>
  `);
}
function cancelAreaModal(){ pendingAreaRect = null; removeTempShape(); closeModal(); }

function saveArea(id){
  const name = document.getElementById('areaName').value.trim();
  const categoryIds = [...document.querySelectorAll('.areaCat:checked')].map(el => el.value);
  if(!name){ alert('Enter the area name.'); return; }
  if(state.areas.some(a => a.id !== id && a.name.toLowerCase() === name.toLowerCase())){ alert('An area with that name already exists.'); return; }
  const catNames = categoryIds.length ? categoryIds.map(c => categoryById(c).name).join(', ') : 'no categories yet';
  withBusy(async () => {
    if(id){
      await db.collection('areas').doc(id).update({ name, categoryIds, updatedAt: new Date().toISOString() });
      await log('Area updated', `${name} · ${catNames}`);
    } else {
      const r = pendingAreaRect;
      await db.collection('areas').add({ name, categoryIds, x1:r.x1, y1:r.y1, x2:r.x2, y2:r.y2, createdAt: new Date().toISOString(), createdBy: currentUser.username });
      pendingAreaRect = null;
      await log('Area created', `${name} · ${catNames}`);
    }
    closeModal();
  });
}

function renderPlanningAreas(){
  const area = selectedArea();
  if(area) renderAreaWork(area); else renderAreasOverview();
}

// ---------- One area: cutting and categorising its plots ----------
function planningListHtml(){
  const area = selectedArea();
  const list = area ? state.plots.filter(p => p.areaId === selectedAreaId) : state.plots;
  if(list.length === 0) return `<div class="empty-note">No plots ${area ? 'in this area ' : ''}yet.</div>`;
  const sorted = [...list].sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
  const picking = area && !area.readyAt;
  if(!picking){
    return sorted.map(p => `
      <div class="plot-list-item" style="cursor:pointer;" onclick="openPlotModal('${p.id}')">
        <div>
          <span class="code">${esc(p.plotNumber)}</span> ${catTag(p.categoryName)}
          <div class="meta">${esc(p.areaName)} · E${p.easting}m N${p.northing}m · ${p.sizeSqm} sqm</div>
        </div>
        ${plotPill(p.status)}
      </div>`).join('');
  }
  const allOn = sorted.every(p => selectedPlotIds.has(p.id));
  return `
    ${categoriseBarHtml(area)}
    <label class="select-all"><input type="checkbox" ${allOn ? 'checked' : ''} onchange="pickAllPlots(this.checked)"> Select all plots in this area</label>
    ${sorted.map(p => `
      <div class="plot-list-item pick ${selectedPlotIds.has(p.id) ? 'on' : ''}" onclick="togglePlotPick('${p.id}')">
        <div style="display:flex; align-items:center;">
          <input type="checkbox" class="pick-box" ${selectedPlotIds.has(p.id) ? 'checked' : ''} onclick="event.stopPropagation(); togglePlotPick('${p.id}')">
          <div>
            <span class="code">${esc(p.plotNumber)}</span> ${catTag(p.categoryName)}
            <div class="meta">E${p.easting}m N${p.northing}m · ${p.sizeSqm} sqm</div>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation(); openPlotModal('${p.id}')">Details</button>
      </div>`).join('')}`;
}

// ---------- Categorising plots ----------
// Plots are cut without a category. Planning then selects plots and gives them
// one of the categories allowed in the area.
let selectedPlotIds = new Set();
function areaCategories(area){ return (area.categoryIds || []).map(categoryById).filter(Boolean).sort(byName); }
function uncategorisedCount(areaId){ return state.plots.filter(p => p.areaId === areaId && !p.categoryId).length; }
function categoriseBarHtml(area){
  const cats = areaCategories(area);
  const n = selectedPlotIds.size;
  if(cats.length === 0){
    return `<div class="cat-bar"><span class="count" style="white-space:normal;">No categories are allowed in this area yet. Click <b>Edit area</b> to tick them.</span>
      <button class="btn btn-primary btn-sm" onclick="openAreaModal('${area.id}')">Edit area</button></div>`;
  }
  return `<div class="cat-bar">
    <span class="count">${n} selected</span>
    <select id="applyCategory">
      <option value="">${cats.length ? 'Choose a category' : 'No categories set for this area'}</option>
      ${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
    </select>
    <button class="btn btn-primary btn-sm" onclick="applyCategory()" ${n ? '' : 'disabled'}>Apply</button>
  </div>`;
}
function togglePlotPick(id){
  if(selectedPlotIds.has(id)) selectedPlotIds.delete(id); else selectedPlotIds.add(id);
  scheduleRender();
}
function pickAllPlots(on){
  selectedPlotIds = new Set(on ? state.plots.filter(p => p.areaId === selectedAreaId).map(p => p.id) : []);
  scheduleRender();
}
// On the map: while the area is being prepared, clicking one of its plots selects it
function planningPlotClick(id){
  const area = selectedArea();
  const p = state.plots.find(x => x.id === id);
  if(area && !area.readyAt && p && p.areaId === area.id) togglePlotPick(id);
  else openPlotModal(id);
}
function applyCategory(){
  const area = selectedArea();
  if(!area || area.readyAt) return;
  const category = categoryById(document.getElementById('applyCategory').value);
  if(!category){ alert('Choose a category to apply.'); return; }
  if(!(area.categoryIds || []).includes(category.id)){ alert('This category is not allowed in this area.'); return; }
  const plots = state.plots.filter(p => selectedPlotIds.has(p.id) && p.areaId === area.id);
  if(plots.length === 0){ alert('Select at least one plot.'); return; }
  withBusy(async () => {
    await Promise.all(plots.map(p => db.collection('plots').doc(p.id).update({ categoryId: category.id, categoryName: category.name })));
    await log('Plots categorised', `${category.name} · ${area.name} · ${plots.map(p => p.plotNumber).join(', ')}`);
    selectedPlotIds = new Set();
    const sel = document.getElementById('applyCategory'); if(sel) sel.value = '';
  });
}

// The area being worked on (also kept in the address, e.g. ?area=<id>)
let selectedAreaId = new URLSearchParams(location.search).get('area');
function selectedArea(){ const a = areaById(selectedAreaId); return areaRect(a) ? a : null; }
function selectPlanningArea(id){
  selectedAreaId = id;
  history.replaceState(null, '', id ? '?area=' + encodeURIComponent(id) : location.pathname);
  clearNewPlotForm(true);
  selectedPlotIds = new Set();
  scheduleRender();
}

// ---------- Ready for Legal ----------
// Once an area's plots are cut, Planning marks it ready. Only then does Legal see it.
function areaBannerHtml(area){
  const plots = state.plots.filter(p => p.areaId === area.id).length;
  const missing = uncategorisedCount(area.id);
  const opened = !!roundForArea(area.id);
  const blockReason = !plots ? 'Cut at least one plot first' : missing ? `${missing} plot${missing === 1 ? ' has' : 's have'} no category yet` : '';
  return `<div class="area-banner">
    <div style="display:flex; align-items:center; gap:14px;">
      <div><span class="muted-sm">Area</span><div style="font-weight:600; font-size:15px;">${esc(area.name)}</div></div>
      ${area.readyAt ? '<span class="pill available">Ready for Legal</span>' : '<span class="pill neutral">Being prepared</span>'}
      ${!area.readyAt && plots && missing ? `<span class="muted-sm">${missing} of ${plots} plots still need a category</span>` : ''}
    </div>
    <div style="display:flex; gap:8px;">
      ${!area.readyAt
        ? `<button class="btn btn-primary btn-sm" onclick="markAreaReady('${area.id}', true)" ${blockReason ? `disabled title="${blockReason}"` : ''}>Mark as ready for Legal</button>`
        : opened ? '' : `<button class="btn btn-ghost btn-sm" onclick="markAreaReady('${area.id}', false)">Undo ready</button>`}
      ${opened ? '' : `<button class="btn btn-ghost btn-sm" onclick="openAreaModal('${area.id}')">Edit area</button>`}
      <button class="btn btn-ghost btn-sm" onclick="selectPlanningArea(null)">All areas</button>
    </div>
  </div>`;
}
function readyNoteHtml(area){
  const opened = !!roundForArea(area.id);
  return `<p class="field-hint" style="margin:0;">This area was marked ready on ${fmtDay(area.readyAt)} by ${esc(area.readyBy)}. Legal can now set its fees and open it for applications.
    ${opened ? 'Legal has opened it for applications, so it can no longer be changed.' : 'To cut or categorise more plots, click <b>Undo ready</b> above.'}</p>`;
}
function markAreaReady(id, ready){
  const area = areaById(id);
  const plots = state.plots.filter(p => p.areaId === id).length;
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

function newPlotFormHtml(area){
  return `
    <div class="form-row-2">
      <div class="form-field"><label>Easting (m)</label><input id="coordEasting" type="number" min="0" max="${MAP_EXTENT_E}" placeholder="Click the map" oninput="updatePlotPreview()"></div>
      <div class="form-field"><label>Northing (m)</label><input id="coordNorthing" type="number" min="0" max="${MAP_EXTENT_N}" placeholder="Click the map" oninput="updatePlotPreview()"></div>
    </div>
    <div class="form-field"><label>Plot size</label><input id="plotSize" type="text" placeholder="Highlight the map" readonly></div>
    <div class="form-field"><label>Description (optional)</label><input id="plotLocation" type="text" placeholder="e.g. Corner plot near the school"></div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="confirmNewPlot()">Cut out plot</button>
      <button class="btn btn-ghost" onclick="clearNewPlotForm()">Clear</button>
    </div>
    <p class="field-hint">Drag in an empty space inside the area to mark the plot's boundary. The plot number is created automatically. Give plots their category below once they are cut.</p>`;
}
function renderAreaWork(area){
  setMapView(area);
  shell(`
    <div class="breadcrumb"><button onclick="selectPlanningArea(null)">Areas and categories</button><span>/</span><span style="color:var(--ink);">${esc(area.name)}</span></div>
    ${areaBannerHtml(area)}
    <div class="layout-map">
      ${mapPanelHtml(esc(area.name), area.readyAt ? 'Ready for Legal: no more changes' : 'Drag in an empty space to cut a plot · click a plot to select it', !!area.readyAt)}
      <div>
        <div class="panel">
          <div class="panel-head"><h2>${area.readyAt ? 'Ready for Legal' : 'New plot'}</h2></div>
          ${area.readyAt ? readyNoteHtml(area) : newPlotFormHtml(area)}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>${area.readyAt ? 'Plots in this area' : 'Categorise plots'}</h2></div>
          ${planningListHtml()}
        </div>
      </div>
    </div>
  `);
  renderPlotShapesOnMap({ onClick:'planningPlotClick', selected:selectedPlotIds });
  renderAreaShapes(null);
  if(!area.readyAt) enableMapDrawing({ clickSize: 2.2, onDone: r => { pendingRect = r; fillFormFromRect(r); refreshSizeAndValue(); } });
}

// ---------- The plot being drawn ----------
let pendingRect = null;
function fillFormFromRect(rect){
  const { easting, northing } = pointToCoords((rect.x1 + rect.x2) / 2, (rect.y1 + rect.y2) / 2);
  document.getElementById('coordEasting').value = easting;
  document.getElementById('coordNorthing').value = northing;
}
function rectSizeSqm(rect){
  const widthM = ((rect.x2 - rect.x1) / 100) * MAP_EXTENT_E;
  const heightM = ((rect.y2 - rect.y1) / 100) * MAP_EXTENT_N;
  return Math.max(1, Math.round(widthM * heightM));
}
function refreshSizeAndValue(){
  const sizeEl = document.getElementById('plotSize');
  if(!sizeEl) return;
  sizeEl.value = pendingRect ? `${rectSizeSqm(pendingRect)} sqm` : '';
}
// Typing coordinates places a small plot there, if it is inside the area
function updatePlotPreview(){
  const area = selectedArea();
  const easting = parseFloat(document.getElementById('coordEasting').value);
  const northing = parseFloat(document.getElementById('coordNorthing').value);
  if(!area || isNaN(easting) || isNaN(northing)){ removeTempShape(); pendingRect = null; refreshSizeAndValue(); return; }
  const { x, y } = coordsToPoint(easting, northing);
  if(x < area.x1 || x > area.x2 || y < area.y1 || y > area.y2){ removeTempShape(); pendingRect = null; refreshSizeAndValue(); return; }
  const h = 2.2;
  pendingRect = { x1:clampTo(x - h, area.x1, area.x2), y1:clampTo(y - h, area.y1, area.y2), x2:clampTo(x + h, area.x1, area.x2), y2:clampTo(y + h, area.y1, area.y2) };
  showTempShape(pendingRect);
  refreshSizeAndValue();
}
function clearNewPlotForm(keepNothing){
  ['coordEasting','coordNorthing','plotSize','plotLocation'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  pendingRect = null;
  removeTempShape();
}
function confirmNewPlot(){
  const area = selectedArea();
  if(area && area.readyAt){ alert('This area is ready for Legal. Undo ready to cut more plots.'); return; }
  const location = document.getElementById('plotLocation').value.trim();
  if(!area) return;
  if(!pendingRect){ alert("Drag inside the area on the map to mark this plot's boundary, or type coordinates inside the area."); return; }
  const r = { ...pendingRect };
  if(r.x1 < area.x1 || r.x2 > area.x2 || r.y1 < area.y1 || r.y2 > area.y2){ alert('The plot must be inside the area.'); return; }
  const overlaps = state.plots.some(p => p.x1 < r.x2 && p.x2 > r.x1 && p.y1 < r.y2 && p.y2 > r.y1);
  if(overlaps){ alert('This plot overlaps an existing plot. Draw it in a free space.'); return; }
  const { easting, northing } = pointToCoords((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2);
  const size = rectSizeSqm(r);
  withBusy(async () => {
    const plotNumber = await nextNumber('plots', 'PLT-');
    await db.collection('plots').add({
      plotNumber, areaId: area.id, areaName: area.name, categoryId: null, categoryName: null,
      easting, northing, x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2,
      sizeSqm: size, location, status:'available',
      createdAt: new Date().toISOString(), createdBy: currentUser.username
    });
    await log('Plot created', `${plotNumber} · ${area.name} · ${size} sqm`);
    clearNewPlotForm();
  });
}

// Keep a half-drawn plot on screen when the page refreshes with new data
afterRender = () => {
  if(pendingRect && selectedArea()){ showTempShape(pendingRect); refreshSizeAndValue(); }
};


initPage({ role:'lands', page:'planning-areas', nav:PLANNING_NAV, render:renderPlanningAreas });
