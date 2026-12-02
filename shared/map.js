// Ndola Land Management System — the plot map.
// Shared by Planning (draws plots), Legal and Auditor (view only).

const MAP_EXTENT_E = 1000;   // metres east-west
const MAP_EXTENT_N = 650;    // metres north-south

const MAP_SVG = `
<svg viewBox="0 0 700 460" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="surveyGrid" width="35" height="35" patternUnits="userSpaceOnUse">
      <path d="M35 0 L0 0 0 35" fill="none" stroke="#C9D2C3" stroke-width="0.6"/>
    </pattern>
  </defs>
  <rect width="700" height="460" fill="#E9EBDD"/>
  <rect width="700" height="460" fill="url(#surveyGrid)"/>
  <path d="M0,55 C55,90 35,145 88,188 C138,228 108,300 68,338 C40,364 18,398 0,418 Z" fill="#BBD6DE" opacity="0.85"/>
  <path d="M0,55 C55,90 35,145 88,188 C138,228 108,300 68,338 C40,364 18,398 0,418" fill="none" stroke="#9CC1CC" stroke-width="2"/>
  <ellipse cx="592" cy="92" rx="82" ry="56" fill="#B9CFA0" opacity="0.9"/>
  <text x="592" y="96" font-family="IBM Plex Sans, sans-serif" font-size="11" fill="#5C6B4A" text-anchor="middle" font-style="italic">Freedom Park</text>
  <g fill="#B9B4A8">
    <rect x="38" y="258" width="26" height="20"/>
    <rect x="70" y="253" width="22" height="26"/>
    <rect x="38" y="290" width="20" height="18"/>
    <rect x="64" y="284" width="30" height="20"/>
  </g>
  <text x="30" y="328" font-family="IBM Plex Sans, sans-serif" font-size="10" fill="#8A8578" font-style="italic">Existing township</text>
  <rect x="0" y="222" width="700" height="18" fill="#C7C4BC"/>
  <rect x="331" y="0" width="18" height="460" fill="#C7C4BC"/>
  <line x1="0" y1="231" x2="700" y2="231" stroke="#fff" stroke-width="2" stroke-dasharray="10 8"/>
  <line x1="340" y1="0" x2="340" y2="460" stroke="#fff" stroke-width="2" stroke-dasharray="10 8"/>
  <text x="352" y="16" font-family="IBM Plex Mono, monospace" font-size="10" fill="#7C7C74">UNITY AVE</text>
  <text x="522" y="245" font-family="IBM Plex Mono, monospace" font-size="10" fill="#7C7C74">FREEDOM RD</text>
  <text x="150" y="55" font-family="IBM Plex Sans, sans-serif" font-size="12" fill="#5B6B62" font-style="italic" opacity="0.65">Block A</text>
  <text x="470" y="55" font-family="IBM Plex Sans, sans-serif" font-size="12" fill="#5B6B62" font-style="italic" opacity="0.65">Block B</text>
  <text x="150" y="415" font-family="IBM Plex Sans, sans-serif" font-size="12" fill="#5B6B62" font-style="italic" opacity="0.65">Block C</text>
  <text x="470" y="415" font-family="IBM Plex Sans, sans-serif" font-size="12" fill="#5B6B62" font-style="italic" opacity="0.65">Block D</text>
  <g transform="translate(648,38)">
    <circle r="22" fill="#fff" stroke="#C7C4BC" stroke-width="1.5"/>
    <path d="M0,-15 L5,0 L0,15 L-5,0 Z" fill="#1B4332"/>
    <text y="-27" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="#5B6B62">N</text>
  </g>
  <g transform="translate(24,436)">
    <line x1="0" y1="0" x2="70" y2="0" stroke="#5B6B62" stroke-width="2"/>
    <line x1="0" y1="-4" x2="0" y2="4" stroke="#5B6B62" stroke-width="2"/>
    <line x1="70" y1="-4" x2="70" y2="4" stroke="#5B6B62" stroke-width="2"/>
    <text x="35" y="-8" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" fill="#5B6B62">approx. 200m</text>
  </g>
</svg>`;

function pointToCoords(xPct, yPct){
  return {
    easting: Math.round((xPct / 100) * MAP_EXTENT_E),
    northing: Math.round((1 - yPct / 100) * MAP_EXTENT_N)
  };
}
function coordsToPoint(easting, northing){
  return {
    x: Math.min(98, Math.max(2, (easting / MAP_EXTENT_E) * 100)),
    y: Math.min(98, Math.max(2, (1 - northing / MAP_EXTENT_N) * 100))
  };
}
function blockForPoint(x, y){
  const onRoad = (x > 45 && x < 51) || (y > 46 && y < 54);
  if(onRoad) return 'Fronting the main road';
  if(x < 45 && y < 46) return 'Block A';
  if(x > 51 && y < 46) return 'Block B';
  if(x < 45 && y > 54) return 'Block C';
  return 'Block D';
}

// ---------- Areas on the map ----------
// An area is a section of the map: x1, y1, x2, y2 in percent of the whole map.
function areaRect(a){ return a && a.x2 > a.x1 && a.y2 > a.y1 ? a : null; }
// The part of the map on screen: the whole map, or one area's section
let MAP_VIEW = { x1:0, y1:0, x2:100, y2:100 };
function setMapView(area){
  const r = areaRect(area);
  MAP_VIEW = r ? { x1:r.x1, y1:r.y1, x2:r.x2, y2:r.y2 } : { x1:0, y1:0, x2:100, y2:100 };
}

// Map panel. readonly = true for Legal and Auditor. Call setMapView first to show one area.
function mapPanelHtml(title, hint, readonly, extraHead){
  const v = MAP_VIEW, w = v.x2 - v.x1, h = v.y2 - v.y1;
  const aspect = (w * 700) / (h * 460);
  const inner = `left:${-v.x1 / w * 100}%; top:${-v.y1 / h * 100}%; width:${100 / w * 100}%; height:${100 / h * 100}%;`;
  return `
    <div class="panel">
      <div class="panel-head"><h2>${title}</h2><div style="display:flex; align-items:center; gap:10px;"><span class="hint">${hint}</span>${extraHead || ''}</div></div>
      <div class="map-canvas ${readonly ? 'readonly' : ''}" id="mapCanvas" style="aspect-ratio:${aspect.toFixed(4)}; max-width:${Math.round(640 * aspect)}px; margin:0 auto;">
        <div class="map-inner" style="${inner}">
          ${MAP_SVG}
          <div id="plotsLayer"></div>
        </div>
        <div class="map-legend">
          <div class="row"><span class="dot" style="background:var(--available)"></span>Available</div>
          <div class="row"><span class="dot" style="background:var(--pending)"></span>Offered</div>
          <div class="row"><span class="dot" style="background:var(--sold)"></span>Allocated</div>
          ${PAGE && PAGE.role === "lands" ? `<div class="row"><span class="dot" style="background:rgba(107,114,128,0.78)"></span>No category</div>` : ""}
        </div>
      </div>
    </div>`;
}
// Area outlines with their names. onClick: name of a function to call with the area's id.
function renderAreaShapes(onClick){
  const layer = document.getElementById('plotsLayer');
  if(!layer) return;
  layer.querySelectorAll('.area-shape').forEach(el => el.remove());
  const html = state.areas.filter(areaRect).map(a => `
    <div class="area-shape ${onClick ? 'clickable' : ''}" style="left:${a.x1}%; top:${a.y1}%; width:${a.x2 - a.x1}%; height:${a.y2 - a.y1}%;"
      ${onClick ? `onclick="event.stopPropagation(); ${onClick}('${a.id}')"` : ''}><span>${esc(a.name)}</span></div>`).join('');
  layer.insertAdjacentHTML('afterbegin', html);
}

// ---------- Drawing a box on the map (Planning) ----------
let dragState = null;
function clampTo(v, lo, hi){ return Math.min(hi, Math.max(lo, v)); }
// Mouse position as percent of the WHOLE map, kept inside the part on screen
function eventToMapPct(e){
  const rect = document.getElementById('mapCanvas').getBoundingClientRect();
  const v = MAP_VIEW;
  return {
    x: clampTo(v.x1 + ((e.clientX - rect.left) / rect.width) * (v.x2 - v.x1), v.x1, v.x2),
    y: clampTo(v.y1 + ((e.clientY - rect.top) / rect.height) * (v.y2 - v.y1), v.y1, v.y2)
  };
}
function showTempShape(r, cls){
  removeTempShape();
  const layer = document.getElementById('plotsLayer');
  if(!layer) return;
  const div = document.createElement('div');
  div.id = 'tempShape';
  div.className = cls || 'plot-shape temp';
  Object.assign(div.style, { left:r.x1+'%', top:r.y1+'%', width:(r.x2-r.x1)+'%', height:(r.y2-r.y1)+'%' });
  layer.appendChild(div);
}
function removeTempShape(){ const el = document.getElementById('tempShape'); if(el) el.remove(); }
// opts: { onDone(rect), cls, clickSize (percent of the whole map for a single click; 0 = ignore clicks) }
function enableMapDrawing(opts){
  const canvas = document.getElementById('mapCanvas');
  if(!canvas) return;
  const norm = (a, b) => ({ x1:Math.min(a.x,b.x), y1:Math.min(a.y,b.y), x2:Math.max(a.x,b.x), y2:Math.max(a.y,b.y) });
  canvas.addEventListener('mousedown', e => {
    if(e.target.closest('.plot-shape') || e.target.closest('.area-shape.clickable')) return;
    const p = eventToMapPct(e);
    dragState = { start:p, cur:p };
  });
  canvas.addEventListener('mousemove', e => {
    if(!dragState) return;
    dragState.cur = eventToMapPct(e);
    showTempShape(norm(dragState.start, dragState.cur), opts.cls);
  });
  const finish = () => {
    if(!dragState) return;
    const { start, cur } = dragState;
    dragState = null;
    let r = norm(start, cur);
    if(r.x2 - r.x1 < 1 && r.y2 - r.y1 < 1){
      if(!opts.clickSize){ removeTempShape(); return; }
      const v = MAP_VIEW, h = opts.clickSize;
      r = { x1:clampTo(start.x - h, v.x1, v.x2), y1:clampTo(start.y - h, v.y1, v.y2), x2:clampTo(start.x + h, v.x1, v.x2), y2:clampTo(start.y + h, v.y1, v.y2) };
    }
    showTempShape(r, opts.cls);
    opts.onDone(r);
    if(renderAfterDrag){ renderAfterDrag = false; scheduleRender(); }
  };
  canvas.addEventListener('mouseup', finish);
  canvas.addEventListener('mouseleave', finish);
}
let renderAfterDrag = false;
// Wait with page refreshes while a box is being drawn
renderBlocked = () => { if(dragState){ renderAfterDrag = true; return true; } return false; };

// opts.onClick: name of a function to call with the plot id instead of opening the plot
// opts.selected: plot ids to show as selected
function renderPlotShapesOnMap(opts){
  opts = opts || {};
  const layer = document.getElementById('plotsLayer');
  if(!layer) return;
  const click = opts.onClick || 'openPlotModal';
  const selected = opts.selected || new Set();
  layer.innerHTML = state.plots.map(p => `
    <div class="plot-shape ${p.status}${p.categoryId ? '' : ' uncategorised'}${selected.has(p.id) ? ' selected' : ''}" style="left:${p.x1}%; top:${p.y1}%; width:${p.x2 - p.x1}%; height:${p.y2 - p.y1}%;" title="${p.plotNumber}${p.categoryName ? ' · ' + esc(p.categoryName) : ' · No category yet'}" onclick="event.stopPropagation(); ${click}('${p.id}')">${p.plotNumber.replace('PLT-','')}</div>
  `).join('');
}
function openPlotModal(id){
  const p = state.plots.find(x => x.id === id);
  if(!p) return;
  const amount = noticeAmountFor(p);
  const round = roundForArea(p.areaId);
  const apps = plotApplications(p, round);
  const holder = state.applications.find(a => a.plotId === p.id && ['notice','notice_check','notice_rejected','ready','allocated'].includes(a.stage));
  openModal(`
    <div style="display:flex; gap:8px; align-items:center; margin-bottom:12px;"><span class="code lg">${esc(p.plotNumber)}</span>${plotPill(p.status)}</div>
    <h2>${esc(p.areaName)}</h2>
    <p class="sub">Cut out ${fmtDate(p.createdAt)}${p.createdBy ? ` by ${esc(p.createdBy)}` : ''}</p>
    <dl class="detail-list">
      <dt>Category</dt><dd>${catTag(p.categoryName)}</dd>
      <dt>Size</dt><dd>${p.sizeSqm} sqm</dd>
      ${p.location ? `<dt>Description</dt><dd>${esc(p.location)}</dd>` : ''}
      <dt>Coordinates</dt><dd>E${p.easting}m N${p.northing}m</dd>
      <dt>Price</dt><dd>${amount !== null ? fmtK(amount) : '<span class="muted-sm">Not set by Legal yet</span>'}</dd>
      <dt>Applications</dt><dd>${roundStatusText(round)}${round ? ` · ${apps.length} of ${round.limitPerPlot} applicants` : ''}</dd>
      ${holder ? `<dt>${p.status === 'allocated' ? 'Issued to' : 'Offered to'}</dt><dd>${esc(applicantName(holder))} <span class="muted-sm">${esc(holder.serialNumber)}</span></dd>` : ''}
    </dl>
    <div class="btn-row"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
  `);
}
