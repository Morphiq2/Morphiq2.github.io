// Planning — Map page: creating areas and cutting plots on the satellite map.
// Categorising, editing and marking areas ready happen on the Areas page.

let mapAreaId = new URLSearchParams(location.search).get('area');   // area being worked in
let focusPlotId = new URLSearchParams(location.search).get('plot');  // plot opened from the Areas page
let mapPlotId = null;        // plot shown in the side panel
let pendingArea = null;      // corners of a new area waiting to be saved
let pendingPlot = null;      // corners of a new plot waiting to be saved

function mapArea(){ const a = areaById(mapAreaId); return hasBoundary(a) ? a : null; }
function selectMapArea(id){
  focusPlotId = null;
  if(id === mapAreaId){ mapPlotId = null; scheduleRender(); return; }
  mapAreaId = id; mapPlotId = null; pendingPlot = null; pendingArea = null;
  clearBoundary(); cancelDrawing();
  history.replaceState(null, '', id ? '?area=' + encodeURIComponent(id) : location.pathname);
  scheduleRender();
}
function showMapPlot(id){ mapPlotId = id; scheduleRender(); }
function closeMapPanel(){ mapPlotId = null; focusPlotId = null; scheduleRender(); }

// ---------- Overlays on the map ----------
function mapChipHtml(){
  const a = mapArea();
  if(!a) return '';
  const st = AREA_STAGES[areaStage(a)];
  return `<div class="map-chip on">
    <span class="dot" style="background:${st.colour}"></span><b>${esc(a.name)}</b><span class="muted">${st.label}</span>
    <button onclick="selectMapArea(null)" title="Back to all areas">✕</button>
  </div>`;
}
function sidePanelHtml(){
  const body = pendingArea ? newAreaPanelHtml() : pendingPlot ? newPlotPanelHtml()
    : mapPlotId ? plotPanelHtml() : mapArea() ? areaPanelHtml(mapArea()) : '';
  return body ? `<aside class="map-side">${body}</aside>` : '';
}
const sideHead = (title, sub, close) => `<div class="side-head"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${close ? `<button class="x" onclick="${close}" title="Close">✕</button>` : ''}</div>`;

function newAreaPanelHtml(){
  return `${sideHead('New area', `${pendingArea.length} corners · ${fmtSqm(polygonAreaSqm(pendingArea))}`, 'cancelNewArea()')}
    <div class="form-field"><label>Area name</label><input id="newAreaName" type="text" placeholder="Name of the area"></div>
    <div class="btn-row"><button class="btn btn-primary" onclick="saveNewArea()">Save area</button><button class="btn btn-ghost" onclick="cancelNewArea()">Cancel</button></div>`;
}
function newPlotPanelHtml(){
  const b = pendingPlot;
  return `${sideHead('New plot', esc(mapArea().name), 'cancelNewPlot()')}
    <dl class="detail-list compact">
      <dt>Corners</dt><dd>${b.length}</dd>
      <dt>Size</dt><dd>${fmtSqm(polygonAreaSqm(b))}</dd>
      <dt>Centre</dt><dd>${fmtLatLng(polygonCentre(b))}</dd>
    </dl>
    <div class="form-field" style="margin-top:16px;"><label>Plot name (optional)</label><input id="plotName" type="text"></div>
    <div class="form-field"><label>Description (optional)</label><input id="plotLocation" type="text"></div>
    <div class="btn-row"><button class="btn btn-primary" onclick="confirmNewPlot()">Cut out plot</button><button class="btn btn-ghost" onclick="cancelNewPlot()">Cancel</button></div>
    <p class="field-hint">The plot number is given when it is cut. Categories are set on the Areas page.</p>`;
}
function plotPanelHtml(){
  const p = state.plots.find(x => x.id === mapPlotId);
  if(!p){ mapPlotId = null; return ''; }
  return `${sideHead(esc(p.plotNumber), p.name ? esc(p.name) : esc(p.areaName), 'closeMapPanel()')}
    <div style="margin-bottom:14px;">${plotPill(p.status)} ${catTag(p.categoryName)}</div>
    <dl class="detail-list compact">
      <dt>Area</dt><dd>${esc(p.areaName)}</dd>
      <dt>Size</dt><dd>${p.sizeSqm ? fmtSqm(p.sizeSqm) : '—'}</dd>
      <dt>Centre</dt><dd>${p.centre ? fmtLatLng(p.centre) : '—'}</dd>
      ${p.location ? `<dt>Description</dt><dd>${esc(p.location)}</dd>` : ''}
      <dt>Cut</dt><dd>${fmtDay(p.createdAt)}${p.createdBy ? ` · ${esc(p.createdBy)}` : ''}</dd>
    </dl>
    ${hasBoundary(p) ? `<details class="corner-list"><summary>${p.boundary.length} corners</summary><ol>${p.boundary.map(c => `<li>${fmtLatLng(c)}</li>`).join('')}</ol></details>` : ''}`;
}
function areaPanelHtml(a){
  const plots = state.plots.filter(p => p.areaId === a.id), done = plots.filter(p => p.categoryId).length;
  return `${sideHead(esc(a.name), AREA_STAGES[areaStage(a)].label, 'selectMapArea(null)')}
    <dl class="detail-list compact">
      <dt>Size</dt><dd>${a.sizeSqm ? fmtSqm(a.sizeSqm) : '—'}</dd>
      <dt>Plots</dt><dd>${plots.length}</dd>
      <dt>Categorised</dt><dd>${plots.length ? `${done} of ${plots.length}` : '—'}</dd>
    </dl>
    <p class="field-hint" style="margin:14px 0;">${a.readyAt ? 'This area is ready for Legal, so no more plots can be cut. Undo ready on the Areas page to change it.'
      : 'Click <b>Draw plot</b> above and click each corner of the plot, or enter its surveyed coordinates.'}</p>
    <div class="btn-row">
      <a class="btn btn-ghost btn-sm" href="planningAreas.html?area=${a.id}">Open in Areas</a>
      ${areaStage(a) === 'preparing' ? `<button class="btn btn-reject btn-sm" onclick="deleteArea('${a.id}')">Delete area</button>` : ''}
    </div>`;
}

// ---------- Deleting an area that is still being prepared ----------
function deleteArea(id){
  const a = areaById(id);
  if(!a || areaStage(a) !== 'preparing'){ alert('Only an area that is still being prepared can be deleted.'); return; }
  const plots = state.plots.filter(p => p.areaId === id);
  if(!confirm(`Delete ${a.name}${plots.length ? ` and its ${plots.length} plot${plots.length === 1 ? '' : 's'}` : ''}? This cannot be undone.`)) return;
  withBusy(async () => {
    // Plots first, while the area still exists
    await Promise.all(plots.map(p => db.collection('plots').doc(p.id).delete()));
    await db.collection('areas').doc(id).delete();
    await log('Area deleted', `${a.name}${plots.length ? ` · ${plots.length} plots (${plots.map(p => p.plotNumber).join(', ')})` : ''}`);
    selectMapArea(null);
  });
}

// ---------- New area ----------
function newAreaBoundary(points){
  if(selfIntersects(points)){ alert("The area's edges cross each other. Draw the corners in order around the boundary."); return; }
  if(polygonAreaSqm(points) < 100){ alert('That area is too small.'); return; }
  const overlap = state.areas.filter(hasBoundary).find(a => boundariesOverlap(points, a.boundary));
  if(overlap){ alert(`That boundary overlaps ${overlap.name}. Areas can't overlap.`); return; }
  pendingArea = points; mapPlotId = null;
  showBoundary(points);
  scheduleRender();
}
function cancelNewArea(){ pendingArea = null; clearBoundary(); scheduleRender(); }
function saveNewArea(){
  const name = document.getElementById('newAreaName').value.trim();
  if(!name){ alert('Enter the area name.'); return; }
  if(state.areas.some(a => a.name.toLowerCase() === name.toLowerCase())){ alert('An area with that name already exists.'); return; }
  const b = pendingArea, sizeSqm = Math.round(polygonAreaSqm(b));
  withBusy(async () => {
    const ref = await db.collection('areas').add({ name, boundary: b, centre: polygonCentre(b), sizeSqm, createdAt: new Date().toISOString(), createdBy: currentUser.username });
    await log('Area created', `${name} · ${fmtSqm(sizeSqm)}`);
    pendingArea = null; clearBoundary();
    selectMapArea(ref.id);   // go straight on to cutting its plots
  });
}

// ---------- New plot ----------
function newPlotBoundary(points){
  const area = mapArea();
  if(!area) return;
  if(selfIntersects(points)){ alert("The plot's edges cross each other. Click the corners in order around the plot."); return; }
  if(polygonAreaSqm(points) < 10){ alert('That plot is too small.'); return; }
  if(!boundaryInside(points, area.boundary)){ alert(`The plot must be inside ${area.name}.`); return; }
  const clash = state.plots.filter(hasBoundary).find(p => boundariesOverlap(points, p.boundary));
  if(clash){ alert(`This plot overlaps ${clash.plotNumber}. Plots can share a boundary but not land.`); return; }
  pendingPlot = points; mapPlotId = null;
  showBoundary(points);
  scheduleRender();
}
function cancelNewPlot(){ pendingPlot = null; clearBoundary(); scheduleRender(); }
function confirmNewPlot(){
  const area = mapArea();
  if(!area || !pendingPlot) return;
  if(area.readyAt){ alert('This area is ready for Legal. Undo ready on the Areas page to cut more plots.'); return; }
  const points = pendingPlot;
  const clash = state.plots.filter(hasBoundary).find(p => boundariesOverlap(points, p.boundary));
  if(clash){ alert(`This plot overlaps ${clash.plotNumber}.`); return; }
  const name = document.getElementById('plotName').value.trim();
  const location = document.getElementById('plotLocation').value.trim();
  const sizeSqm = Math.round(polygonAreaSqm(points));
  withBusy(async () => {
    const plotNumber = await nextNumber('plots', 'PLT-');
    await db.collection('plots').add({
      plotNumber, name, areaId: area.id, areaName: area.name, categoryId: null, categoryName: null,
      boundary: points, centre: polygonCentre(points), sizeSqm, location, status:'available',
      createdAt: new Date().toISOString(), createdBy: currentUser.username
    });
    await log('Plot created', `${plotNumber}${name ? ' (' + name + ')' : ''} · ${area.name} · ${fmtSqm(sizeSqm)}`);
    pendingPlot = null; clearBoundary();
  });
}

// ---------- Page ----------
function renderPlanningMap(){
  // Opened for one plot: work in its area, show its details and zoom to it
  const focus = focusPlotId ? state.plots.find(p => p.id === focusPlotId) : null;
  if(focus && hasBoundary(focus)){ mapAreaId = focus.areaId; if(!pendingPlot) mapPlotId = focus.id; }
  const a = mapArea();
  setMapView(focus && hasBoundary(focus) ? focus : a);
  shell(`
    <div class="topbar compact">
      <div><h1>Map</h1><p class="page-sub">${!a ? 'Draw a new area, or click an area to cut plots in it.' : a.readyAt ? `Viewing ${esc(a.name)}. It is ready for Legal, so no more plots can be cut.` : `Cutting plots in ${esc(a.name)}.`}</p></div>
      <span class="timestamp">${fmtDate(new Date().toISOString())}</span>
    </div>
    ${mapSlotHtml(false, 'full', mapChipHtml() + sidePanelHtml())}
  `);
  renderAreaShapes('selectMapArea');
  renderPlotShapesOnMap({ onClick:'showMapPlot', selected: new Set(mapPlotId ? [mapPlotId] : []) });
  // The zoom to the plot happens once; after that the map stays where the user puts it
  if(focus && hasBoundary(focus) && geoMap){ keepMapViewFor(a); focusPlotId = null; }
  if(pendingArea || pendingPlot) return;   // finish or cancel the shape first
  if(!a) enableMapDrawing({ label:'area', onDone: newAreaBoundary });
  else if(!a.readyAt) enableMapDrawing({ label:'plot', onDone: newPlotBoundary });
}

initPage({ role:'lands', page:'planning-map', nav:PLANNING_NAV, render:renderPlanningMap });
