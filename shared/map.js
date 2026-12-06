// Ndola Land Management System — the land map.
// Live Esri satellite imagery with the council's own areas and plots on top.
// Areas and plots are stored in Firestore as real coordinates:
//   boundary: [{ lat, lng }, ...]   corners in order, WGS84 latitude and longitude
//   sizeSqm:  land size worked out from the boundary
//   centre:   { lat, lng }
// The map picture comes from Esri; the land records never depend on it.

// ---------- Geometry ----------
const EARTH_R = 6371008.8;
const toRad = d => d * Math.PI / 180;
const toDeg = r => r * 180 / Math.PI;

function hasBoundary(x){ return !!(x && Array.isArray(x.boundary) && x.boundary.length >= 3); }

// Points as metres east/north of an origin, good for land-sized shapes
function toLocal(points, origin){
  const o = origin || points[0];
  const k = Math.cos(toRad(o.lat));
  return points.map(p => ({ x: toRad(p.lng - o.lng) * EARTH_R * k, y: toRad(p.lat - o.lat) * EARTH_R }));
}
function areaOfLocal(xy){
  let s = 0;
  for(let i = 0; i < xy.length; i++){ const a = xy[i], b = xy[(i + 1) % xy.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}
function polygonAreaSqm(points){ return points.length < 3 ? 0 : areaOfLocal(toLocal(points)); }
function polygonCentre(points){
  const xy = toLocal(points), o = points[0];
  let a = 0, cx = 0, cy = 0;
  for(let i = 0; i < xy.length; i++){
    const p = xy[i], q = xy[(i + 1) % xy.length], c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  if(Math.abs(a) < 1e-9){ cx = xy.reduce((s, p) => s + p.x, 0) / xy.length; cy = xy.reduce((s, p) => s + p.y, 0) / xy.length; }
  else { cx /= 3 * a; cy /= 3 * a; }
  return { lat: o.lat + toDeg(cy / EARTH_R), lng: o.lng + toDeg(cx / (EARTH_R * Math.cos(toRad(o.lat)))) };
}
function boundaryBounds(points){
  return {
    south: Math.min(...points.map(p => p.lat)), north: Math.max(...points.map(p => p.lat)),
    west: Math.min(...points.map(p => p.lng)),  east: Math.max(...points.map(p => p.lng))
  };
}

const GEO_TOL = 0.05;   // metres: points closer than this count as touching
function distToSeg(p, a, b){
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
function onBoundaryXY(p, poly){
  for(let i = 0; i < poly.length; i++) if(distToSeg(p, poly[i], poly[(i + 1) % poly.length]) <= GEO_TOL) return true;
  return false;
}
function insideXY(p, poly){
  let inside = false;
  for(let i = 0, j = poly.length - 1; i < poly.length; j = i++){
    const a = poly[i], b = poly[j];
    if((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
// Edges that properly cross (touching at a point or along a line does not count)
function edgesCross(a, b, c, d){
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  const eps = 1e-6;
  return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
}
function anyEdgesCross(A, B){
  for(let i = 0; i < A.length; i++) for(let j = 0; j < B.length; j++)
    if(edgesCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  return false;
}
// Sample points along a shape: corners and edge midpoints
function samplePoints(P){ return P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return [p, { x:(p.x + q.x) / 2, y:(p.y + q.y) / 2 }]; }); }
function strictlyInside(p, poly){ return insideXY(p, poly) && !onBoundaryXY(p, poly); }

// True when two shapes share land (sharing a boundary line is allowed)
function boundariesOverlap(a, b){
  const o = a[0], A = toLocal(a, o), B = toLocal(b, o);
  if(anyEdgesCross(A, B)) return true;
  if(samplePoints(A).some(p => strictlyInside(p, B))) return true;
  if(samplePoints(B).some(p => strictlyInside(p, A))) return true;
  const ca = toLocal([polygonCentre(a)], o)[0];
  return strictlyInside(ca, B) && areaOfLocal(A) > 0;
}
// True when the inner shape lies completely inside the outer one (edges may touch)
function boundaryInside(inner, outer){
  const o = outer[0], I = toLocal(inner, o), O = toLocal(outer, o);
  if(anyEdgesCross(I, O)) return false;
  return samplePoints(I).every(p => insideXY(p, O) || onBoundaryXY(p, O));
}
// True when a shape's own edges cross each other
function selfIntersects(points){
  const P = toLocal(points);
  for(let i = 0; i < P.length; i++) for(let j = i + 1; j < P.length; j++){
    if(Math.abs(i - j) <= 1 || (i === 0 && j === P.length - 1)) continue;
    if(edgesCross(P[i], P[(i + 1) % P.length], P[j], P[(j + 1) % P.length])) return true;
  }
  return false;
}
function fmtSqm(n){ const v = Math.round(n); return v >= 10000 ? `${v.toLocaleString('en-GB')} sqm (${(v / 10000).toFixed(2)} ha)` : `${v.toLocaleString('en-GB')} sqm`; }
function fmtLatLng(p){ return `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`; }

// ---------- Surveyed coordinates ----------
// Formats Planning can type in: latitude/longitude, or UTM zone 35 south (Zambia's grid).
const COORD_FORMATS = {
  latlng:   { label:'Latitude, longitude (WGS84)', hint:'One corner per line: latitude, longitude' },
  utm35:    { label:'UTM zone 35S (WGS84)',        hint:'One corner per line: easting, northing in metres' },
  utm35arc: { label:'UTM zone 35S (Arc 1950)',     hint:'One corner per line: easting, northing in metres' }
};
const WGS84 = { a:6378137, f:1 / 298.257223563 };
const CLARKE1880 = { a:6378249.145, f:1 / 293.465 };   // ellipsoid used by Arc 1950
const ARC1950_TO_WGS84 = { dx:-147, dy:-74, dz:-283 };   // shift commonly used for Zambia

function utmToLatLng(E, N, zone, south, ell){
  const k0 = 0.9996, a = ell.a, e2 = ell.f * (2 - ell.f), ep2 = e2 / (1 - e2);
  const x = E - 500000, y = south ? N - 10000000 : N;
  const mu = (y / k0) / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
           + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
  const N1 = a / Math.sqrt(1 - e2 * s * s), T1 = t * t, C1 = ep2 * c * c;
  const R1 = a * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5), D = x / (N1 * k0);
  const lat = p1 - (N1 * t / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
            + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lng = toRad(zone * 6 - 183) + (D - (1 + 2 * T1 + C1) * D ** 3 / 6
            + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c;
  return { lat: toDeg(lat), lng: toDeg(lng) };
}
function shiftDatum(p, from, shift, to){
  const e2f = from.f * (2 - from.f), la = toRad(p.lat), lo = toRad(p.lng);
  const Nf = from.a / Math.sqrt(1 - e2f * Math.sin(la) ** 2);
  const X = Nf * Math.cos(la) * Math.cos(lo) + shift.dx, Y = Nf * Math.cos(la) * Math.sin(lo) + shift.dy, Z = Nf * (1 - e2f) * Math.sin(la) + shift.dz;
  const e2 = to.f * (2 - to.f), r = Math.hypot(X, Y);
  let lat = Math.atan2(Z, r * (1 - e2));
  for(let i = 0; i < 6; i++){ const N = to.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2); lat = Math.atan2(Z + e2 * N * Math.sin(lat), r); }
  return { lat: toDeg(lat), lng: toDeg(Math.atan2(Y, X)) };
}
// Reads typed corners. Returns { points } or { error }.
function parseCoordinates(text, format){
  const lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);
  const points = [];
  for(let i = 0; i < lines.length; i++){
    const nums = lines[i].replace(/[;\t]/g, ',').split(/[,\s]+/).filter(Boolean).map(Number);
    if(nums.length < 2 || nums.slice(0, 2).some(isNaN)) return { error:`Line ${i + 1} is not two numbers.` };
    const [u, v] = nums;
    let p;
    if(format === 'latlng'){
      if(u < -90 || u > 90 || v < -180 || v > 180) return { error:`Line ${i + 1}: latitude must be between -90 and 90 and longitude between -180 and 180.` };
      p = { lat:u, lng:v };
    } else {
      if(u < 100000 || u > 900000 || v < 1000000 || v > 10000000) return { error:`Line ${i + 1} does not look like a UTM easting and northing in metres.` };
      p = utmToLatLng(u, v, 35, true, format === 'utm35arc' ? CLARKE1880 : WGS84);
      if(format === 'utm35arc') p = shiftDatum(p, CLARKE1880, ARC1950_TO_WGS84, WGS84);
    }
    points.push({ lat: +p.lat.toFixed(8), lng: +p.lng.toFixed(8) });
  }
  // The same first and last corner closes the shape: keep it once
  if(points.length > 3){
    const a = points[0], b = points[points.length - 1];
    if(Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lng - b.lng) < 1e-9) points.pop();
  }
  if(points.length < 3) return { error:'Enter at least three corners.' };
  if(!insideMapArea(points)) return { error:`These corners are outside ${MAP_REGION_NAME}. Check the coordinate format and the order of the numbers.` };
  return { points };
}

// ---------- The map on the page ----------
// The map is created once per page and kept while the page re-draws, so moving
// around or new data never counts as another map load.
let geoMap = null, geoEl = null, areaLayer = null, plotLayer = null, drawLayer = null;
let mapViewKey = null, mapWantedView = null, streetLayer = null;

// Street names on or off, remembered in this browser
function streetNamesOn(){ try{ return localStorage.getItem('nlms_streets') !== 'off'; } catch(e){ return true; } }
function toggleStreetNames(on){
  try{ localStorage.setItem('nlms_streets', on ? 'on' : 'off'); } catch(e){}
  if(!geoMap || !streetLayer) return;
  if(on) streetLayer.addTo(geoMap); else geoMap.removeLayer(streetLayer);
}
// Inside the map box set in firebase.js
function insideMapArea(points){
  const [[s, w], [n, e]] = MAP_BOUNDS;
  return points.every(p => p.lat >= s && p.lat <= n && p.lng >= w && p.lng <= e);
}

function mapAvailable(){ return typeof L !== 'undefined'; }
function esriKeySet(){ return typeof ESRI_API_KEY === 'string' && ESRI_API_KEY && !ESRI_API_KEY.startsWith('PASTE_'); }

// area: one area to zoom to, or null for all areas
function setMapView(area){ mapWantedView = area && hasBoundary(area) ? area : null; }

function mapLegendHtml(){
  return `<div class="map-legend">
    <div class="row"><span class="dot" style="background:var(--available)"></span>Available</div>
    <div class="row"><span class="dot" style="background:var(--pending)"></span>Offered</div>
    <div class="row"><span class="dot" style="background:var(--sold)"></span>Allocated</div>
    ${typeof PAGE !== 'undefined' && PAGE && PAGE.role === 'lands' ? '<div class="row"><span class="dot" style="background:#9CA3AF"></span>No category</div>' : ''}
    ${esriKeySet() ? `<label class="row street-toggle"><input type="checkbox" ${streetNamesOn() ? 'checked' : ''} onchange="toggleStreetNames(this.checked)">Street names</label>` : ''}
  </div>`;
}
// The map itself: the slot the persistent map is placed into, with its key and notes.
// extra: page overlays (toolbar chips, side panel) placed over the map.
function mapSlotHtml(readonly, cls, extra){
  return `<div class="geo-map-slot ${readonly ? 'readonly' : ''} ${cls || ''}" id="mapSlot">
        ${mapLegendHtml()}
        <div id="drawBar"></div>
        ${extra || ''}
        ${mapAvailable() ? (esriKeySet() ? '' : '<div class="map-note">Satellite picture off: add the Esri key in shared/firebase.js</div>') : '<div class="map-offline">The map could not load. Check the internet connection and refresh the page.</div>'}
      </div>`;
}
// Map in a panel with a title. readonly = true for Legal and Auditor. extraHead: buttons beside the title.
function mapPanelHtml(title, hint, readonly, extraHead, cls){
  return `
    <div class="panel">
      <div class="panel-head"><h2>${title}</h2><div style="display:flex; align-items:center; gap:10px;"><span class="hint">${hint}</span>${extraHead || ''}</div></div>
      ${mapSlotHtml(readonly, cls)}
    </div>`;
}

function mountMap(){
  const slot = document.getElementById('mapSlot');
  if(!slot || !mapAvailable()) return null;
  if(!geoEl){ geoEl = document.createElement('div'); geoEl.className = 'geo-map'; }
  if(geoEl.parentNode !== slot) slot.insertBefore(geoEl, slot.firstChild);
  if(!geoMap){
    // Kept inside the Copperbelt: the map cannot be moved or zoomed out beyond it
    geoMap = L.map(geoEl, { center: NDOLA_CENTER, zoom: NDOLA_ZOOM, zoomControl: true, attributionControl: true, doubleClickZoom: false,
      maxZoom: 21, minZoom: 8, maxBounds: L.latLngBounds(MAP_BOUNDS), maxBoundsViscosity: 1.0 });
    if(esriKeySet()){
      L.tileLayer('https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + encodeURIComponent(ESRI_API_KEY), {
        maxZoom: 21, maxNativeZoom: 19, attribution: 'Powered by Esri · Imagery © Esri and its partners'
      }).addTo(geoMap);
      // Street and place names, drawn over the satellite picture
      streetLayer = L.tileLayer('https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/labels/static/tile/{z}/{y}/{x}?token=' + encodeURIComponent(ESRI_API_KEY), {
        maxZoom: 21, maxNativeZoom: 19, tileSize: 512, zoomOffset: -1, attribution: 'Esri, TomTom, Garmin, © OpenStreetMap contributors'
      });
      if(streetNamesOn()) streetLayer.addTo(geoMap);
    }
    areaLayer = L.layerGroup().addTo(geoMap);
    plotLayer = L.layerGroup().addTo(geoMap);
    drawLayer = L.layerGroup().addTo(geoMap);
    geoMap.on('click', e => onMapClick(e.latlng));
    geoMap.on('zoomend', updateZoomClass);
    updateZoomClass();
  } else {
    geoMap.invalidateSize();
  }
  // Move the view only when a different area (or all areas) is asked for
  const key = mapWantedView ? mapWantedView.id + ':' + mapWantedView.boundary.length : 'all:' + state.areas.filter(hasBoundary).length;
  if(key !== mapViewKey){ mapViewKey = key; fitMapTo(mapWantedView); }
  drawOpts = null;   // each page turns drawing on again if it needs it
  updateDrawBar();
  // A page that no longer allows drawing drops a half-drawn shape
  queueMicrotask(() => { if(!drawOpts && drawPoints){ drawPoints = null; redrawSketch(); } });
  return geoMap;
}
// Treat the current view as belonging to this area, so later redraws don't move the map
function keepMapViewFor(area){ mapViewKey = area && hasBoundary(area) ? area.id + ':' + area.boundary.length : 'all:' + state.areas.filter(hasBoundary).length; }
function fitMapTo(area){
  if(!geoMap) return;
  const shapes = area ? [area.boundary] : state.areas.filter(hasBoundary).map(a => a.boundary);
  if(shapes.length === 0){ geoMap.setView(NDOLA_CENTER, NDOLA_ZOOM); return; }
  const pts = shapes.flat().map(p => [p.lat, p.lng]);
  // A single plot is shown with room around it, clear of the side panel on the right
  geoMap.fitBounds(L.latLngBounds(pts), area && area.plotNumber
    ? { paddingTopLeft: [80, 120], paddingBottomRight: [440, 120], maxZoom: 20 }
    : { padding: [30, 30], maxZoom: 19 });
}
function updateZoomClass(){ if(geoMap && geoEl) geoEl.classList.toggle('zoomed-in', geoMap.getZoom() >= 17); }
const latlngs = b => b.map(p => [p.lat, p.lng]);

// An area's stage: being prepared by Planning, ready for Legal, or opened by Legal
const AREA_STAGES = {
  preparing: { label:'Being prepared',  pill:'neutral',   colour:'#FFFFFF' },
  ready:     { label:'Ready for Legal', pill:'available', colour:'#22C55E' },
  legal:     { label:'With Legal',      pill:'sold',      colour:'#60A5FA' }
};
function areaStage(a){ return !a.readyAt ? 'preparing' : roundForArea(a.id) ? 'legal' : 'ready'; }
function areaStagePill(a){ const s = AREA_STAGES[areaStage(a)]; return `<span class="pill ${s.pill}">${s.label}</span>`; }

// Area outlines with their names. onClick: name of a function to call with the area's id.
function renderAreaShapes(onClick){
  if(!mountMap()) return;
  areaLayer.clearLayers();
  state.areas.filter(hasBoundary).forEach(a => {
    const c = AREA_STAGES[areaStage(a)].colour;
    const shape = L.polygon(latlngs(a.boundary), {
      color: c, weight: 2, dashArray: '6 5', fillColor: c, fillOpacity: 0.06,
      interactive: !!onClick, className: 'area-poly'
    });
    shape.bindTooltip(esc(a.name), { permanent: true, direction: 'center', className: 'area-label' });
    if(onClick) shape.on('click', e => { if(drawingActive()){ onMapClick(e.latlng); return; } L.DomEvent.stopPropagation(e); window[onClick](a.id); });
    shape.addTo(areaLayer);
  });
}

// opts.onClick: name of a function to call with the plot id instead of opening the plot
// opts.selected: plot ids to show as selected
function renderPlotShapesOnMap(opts){
  opts = opts || {};
  if(!mountMap()) return;
  plotLayer.clearLayers();
  const click = opts.onClick || 'openPlotModal';
  const selected = opts.selected || new Set();
  const colour = p => !p.categoryId && typeof PAGE !== 'undefined' && PAGE.role === 'lands' ? '#9CA3AF'
    : p.status === 'allocated' ? '#1E3A8A' : p.status === 'offered' ? '#D97706' : '#15803D';
  state.plots.filter(hasBoundary).forEach(p => {
    const on = selected.has(p.id);
    const shape = L.polygon(latlngs(p.boundary), {
      color: on ? '#FACC15' : '#FFFFFF', weight: on ? 3 : 1.2, fillColor: colour(p), fillOpacity: 0.62, className: 'plot-poly'
    });
    shape.bindTooltip(p.plotNumber.replace('PLT-', ''), { permanent: true, direction: 'center', className: 'plot-label' });
    shape.on('click', e => { if(drawingActive()){ onMapClick(e.latlng); return; } L.DomEvent.stopPropagation(e); window[click](p.id); });
    shape.addTo(plotLayer);
  });
}

// ---------- Drawing a boundary by clicking its corners (Planning) ----------
// opts: { label, onDone(points) }. Drawing starts with startDrawing().
let drawOpts = null, drawPoints = null;
function enableMapDrawing(opts){ drawOpts = opts; updateDrawBar(); }
function drawingActive(){ return !!(drawOpts && drawPoints); }
function startDrawing(){ if(!drawOpts) return; drawPoints = []; redrawSketch(); updateDrawBar(); }
function cancelDrawing(){ drawPoints = null; redrawSketch(); updateDrawBar(); }
function undoDrawPoint(){ if(drawPoints && drawPoints.length){ drawPoints.pop(); redrawSketch(); updateDrawBar(); } }
function finishDrawing(){
  if(!drawPoints || drawPoints.length < 3){ alert('Click at least three corners on the map.'); return; }
  const pts = drawPoints.map(p => ({ lat: +p.lat.toFixed(8), lng: +p.lng.toFixed(8) }));
  if(!insideMapArea(pts)){ alert(`Every corner must be inside ${MAP_REGION_NAME}.`); return; }
  drawPoints = null; redrawSketch(); updateDrawBar();
  if(drawOpts) drawOpts.onDone(pts);
}
// A click near an existing corner snaps to it, so neighbouring plots share corners exactly
function snapToCorner(latlng){
  if(!geoMap) return latlng;
  const here = geoMap.latLngToContainerPoint(latlng);
  let best = null, bestD = 10;
  const corners = state.plots.filter(hasBoundary).flatMap(p => p.boundary).concat(state.areas.filter(hasBoundary).flatMap(a => a.boundary)).concat(drawPoints || []);
  corners.forEach(c => {
    const pt = geoMap.latLngToContainerPoint(L.latLng(c.lat, c.lng));
    const d = Math.hypot(pt.x - here.x, pt.y - here.y);
    if(d < bestD){ bestD = d; best = c; }
  });
  return best ? { lat: best.lat, lng: best.lng } : { lat: latlng.lat, lng: latlng.lng };
}
function onMapClick(latlng){
  if(!drawingActive()) return;
  const p = snapToCorner(latlng);
  // Clicking the first corner again closes the shape
  if(drawPoints.length >= 3 && p.lat === drawPoints[0].lat && p.lng === drawPoints[0].lng){ finishDrawing(); return; }
  if(drawPoints.some(q => q.lat === p.lat && q.lng === p.lng)) return;
  drawPoints.push(p);
  redrawSketch(); updateDrawBar();
}
function redrawSketch(){
  if(!drawLayer) return;
  drawLayer.clearLayers();
  const pts = drawPoints || showPoints;
  if(!pts || pts.length === 0) return;
  const ll = latlngs(pts);
  if(pts.length >= 3) L.polygon(ll, { color:'#FACC15', weight:2, dashArray:'5 4', fillColor:'#FACC15', fillOpacity:0.18, interactive:false }).addTo(drawLayer);
  else if(pts.length === 2) L.polyline(ll, { color:'#FACC15', weight:2, dashArray:'5 4', interactive:false }).addTo(drawLayer);
  pts.forEach((p, i) => L.circleMarker([p.lat, p.lng], { radius: i === 0 ? 6 : 4, color:'#111827', weight:1.5, fillColor:'#FACC15', fillOpacity:1, interactive:false }).addTo(drawLayer));
}
// A finished boundary waiting to be saved stays on the map
let showPoints = null;
function showBoundary(points){ showPoints = points; redrawSketch(); }
function clearBoundary(){ showPoints = null; redrawSketch(); }

function updateDrawBar(){
  const bar = document.getElementById('drawBar');
  if(!bar) return;
  if(!drawOpts || !mapAvailable()){ bar.innerHTML = ''; return; }
  bar.innerHTML = drawPoints
    ? `<div class="draw-bar active">
        <span>${drawPoints.length < 3 ? `Click the corners of the ${drawOpts.label} (${drawPoints.length} so far)` : `${drawPoints.length} corners · ${fmtSqm(polygonAreaSqm(drawPoints))}`}</span>
        <button class="btn btn-primary btn-sm" onclick="finishDrawing()" ${drawPoints.length >= 3 ? '' : 'disabled'}>Finish</button>
        <button class="btn btn-ghost btn-sm" onclick="undoDrawPoint()" ${drawPoints.length ? '' : 'disabled'}>Undo</button>
        <button class="btn btn-ghost btn-sm" onclick="cancelDrawing()">Cancel</button>
      </div>`
    : `<div class="draw-bar"><button class="btn btn-primary btn-sm" onclick="startDrawing()">Draw ${drawOpts.label}</button>
        <button class="btn btn-ghost btn-sm" onclick="openCoordinatesModal()">Enter coordinates</button></div>`;
}

// ---------- Typing surveyed coordinates ----------
let coordFormat = 'latlng';
function openCoordinatesModal(){
  if(!drawOpts) return;
  openModal(`
    <h2>Enter the ${drawOpts.label}'s coordinates</h2>
    <p class="sub">Type or paste the surveyed corners in order around the boundary.</p>
    <div class="form-field"><label>Coordinate format</label>
      <select id="coordFormat" onchange="coordFormat=this.value; document.getElementById('coordHint').textContent=COORD_FORMATS[this.value].hint;">
        ${Object.entries(COORD_FORMATS).map(([k, f]) => `<option value="${k}" ${coordFormat === k ? 'selected' : ''}>${f.label}</option>`).join('')}
      </select></div>
    <div class="form-field"><label>Corners</label>
      <textarea id="coordText" rows="7" class="coord-text" placeholder="${coordFormat === 'latlng' ? '-12.958700, 28.636600' : '570000, 8567000'}"></textarea>
      <p class="field-hint" id="coordHint">${COORD_FORMATS[coordFormat].hint}</p></div>
    <div class="form-field"><label>Or import a file</label>
      <input type="file" id="coordFile" accept=".csv,.txt" onchange="readCoordFile(this)">
      <p class="field-hint">A CSV or text file with one corner per line.</p></div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="useTypedCoordinates()">Place on map</button>
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    </div>
  `);
}
function readCoordFile(input){
  const f = input.files && input.files[0];
  if(!f) return;
  const r = new FileReader();
  // Drop a header line such as "lat,lng" or "easting,northing"
  r.onload = () => { document.getElementById('coordText').value = String(r.result).split(/\r?\n/).filter(l => /\d/.test(l)).join('\n'); };
  r.readAsText(f);
}
function useTypedCoordinates(){
  const res = parseCoordinates(document.getElementById('coordText').value, document.getElementById('coordFormat').value);
  if(res.error){ alert(res.error); return; }
  closeModal();
  if(geoMap) geoMap.fitBounds(L.latLngBounds(latlngs(res.points)), { padding:[40, 40], maxZoom: 19 });
  drawOpts.onDone(res.points);
}

// ---------- Plot details ----------
function openPlotModal(id){
  const p = state.plots.find(x => x.id === id);
  if(!p) return;
  const amount = noticeAmountFor(p);
  const round = roundForArea(p.areaId);
  const apps = plotApplications(p, round);
  const holder = state.applications.find(a => a.plotId === p.id && ['notice','notice_check','notice_rejected','ready','allocated'].includes(a.stage));
  openModal(`
    <div style="display:flex; gap:8px; align-items:center; margin-bottom:12px;"><span class="code lg">${esc(p.plotNumber)}</span>${plotPill(p.status)}</div>
    <h2>${p.name ? esc(p.name) : esc(p.areaName)}</h2>
    <p class="sub">${p.name ? esc(p.areaName) + ' · ' : ''}Cut out ${fmtDate(p.createdAt)}${p.createdBy ? ` by ${esc(p.createdBy)}` : ''}</p>
    <dl class="detail-list">
      <dt>Category</dt><dd>${catTag(p.categoryName)}</dd>
      <dt>Size</dt><dd>${p.sizeSqm ? fmtSqm(p.sizeSqm) : '—'}</dd>
      ${p.location ? `<dt>Description</dt><dd>${esc(p.location)}</dd>` : ''}
      <dt>Centre</dt><dd>${p.centre ? fmtLatLng(p.centre) : '—'}</dd>
      <dt>Price</dt><dd>${amount !== null ? fmtK(amount) : '<span class="muted-sm">Not set by Legal yet</span>'}</dd>
      <dt>Applications</dt><dd>${roundStatusText(round)}${round ? ` · ${apps.length} of ${round.limitPerPlot} applicants` : ''}</dd>
      ${holder ? `<dt>${p.status === 'allocated' ? 'Issued to' : 'Offered to'}</dt><dd>${esc(applicantName(holder))} <span class="muted-sm">${esc(holder.serialNumber)}</span></dd>` : ''}
    </dl>
    ${hasBoundary(p) ? `<details class="corner-list"><summary>${p.boundary.length} corners (latitude, longitude)</summary>
      <ol>${p.boundary.map(c => `<li>${fmtLatLng(c)}</li>`).join('')}</ol></details>` : ''}
    <div class="btn-row"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
  `);
}
