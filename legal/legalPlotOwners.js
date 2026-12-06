// Legal — Plot owners page: everyone who has been issued a plot.

let ownerSearch = '';
let ownerArea = 'all';
let ownerSort = { key:'issued', dir:'desc' };

function plotOwners(){ return state.applications.filter(a => a.stage === 'allocated'); }
function ownerPlot(a){ return state.plots.find(p => p.id === a.plotId) || {}; }

function ownerList(){
  const q = ownerSearch.trim().toLowerCase();
  const val = {
    name:   a => applicantName(a).toLowerCase(),
    plot:   a => a.plotNumber || '',
    area:   a => (a.areaName || '').toLowerCase(),
    amount: a => String(Number((a.notice || {}).amount) || 0).padStart(14, '0'),
    issued: a => a.allocatedAt || ''
  }[ownerSort.key];
  return plotOwners()
    .filter(a => ownerArea === 'all' || a.areaId === ownerArea)
    .filter(a => {
      if(!q) return true;
      const p = a.applicant || {};
      return [p.fullName, p.nrc, p.phone, a.plotNumber, a.notice && a.notice.number].some(v => (v || '').toLowerCase().includes(q));
    })
    .sort((a,b) => { const r = val(a).localeCompare(val(b)); return ownerSort.dir === 'asc' ? r : -r; });
}
function sortOwners(key){
  ownerSort = ownerSort.key === key ? { key, dir: ownerSort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'issued' || key === 'amount' ? 'desc' : 'asc' };
  refreshOwners();
}
function setOwnerSearch(v){ ownerSearch = v; refreshOwners(); }
function setOwnerArea(v){ ownerArea = v; refreshOwners(); }
function refreshOwners(){ const el = document.getElementById('ownersTable'); if(el) el.innerHTML = ownersTableHtml(); }

// Row menu (⋮)
let ownerMenuFor = null;
function toggleOwnerMenu(ev, id){
  ev.stopPropagation();
  ownerMenuFor = ownerMenuFor === id ? null : id;
  refreshOwners();
}
document.addEventListener('click', () => { if(ownerMenuFor){ ownerMenuFor = null; refreshOwners(); } });

function ownersTableHtml(){
  const list = ownerList();
  const emptyMsg = plotOwners().length === 0 ? 'No plot owners yet.' : 'No plot owners match.';
  const head = (key, label, cls) => `<th class="sortable ${cls || ''} ${ownerSort.key === key ? 'on' : ''}" onclick="sortOwners('${key}')">${label}<span class="sort-arrows">${ownerSort.key === key ? (ownerSort.dir === 'asc' ? '▲' : '▼') : ''}</span></th>`;
  return `
    <table class="clean-table">
      <thead><tr>
        ${head('issued','Date issued')}${head('plot','Plot no.')}${head('name','Owner')}<th>NRC</th>${head('area','Area')}<th>Category</th>${head('amount','Amount paid','num')}<th class="menu-col"></th>
      </tr></thead>
      <tbody>${list.length === 0 ? `<tr class="empty-row"><td colspan="8">${emptyMsg}</td></tr>` : list.map(a => {
        const p = a.applicant || {}, n = a.notice || {};
        return `<tr onclick="openApplication('${a.id}')">
          <td>${fmtDay(a.allocatedAt)}</td>
          <td>${esc(a.plotNumber)}</td>
          <td class="strong">${esc(p.fullName || '—')}</td>
          <td>${esc(p.nrc || '—')}</td>
          <td>${esc(a.areaName || '—')}</td>
          <td><span class="soft-pill ${categoryTone(a.categoryName)}">${esc(a.categoryName || 'No category')}</span></td>
          <td class="num">${n.amount ? fmtK(n.amount) : '—'}</td>
          <td class="menu-col">
            <button class="kebab" onclick="toggleOwnerMenu(event, '${a.id}')" title="More"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></button>
            ${ownerMenuFor === a.id ? `<div class="row-menu" onclick="event.stopPropagation()">
              <button onclick="ownerMenuFor=null; openApplication('${a.id}')">View details</button>
              <button onclick="ownerMenuFor=null; refreshOwners(); printDemandNotice('${a.id}')">Print demand notice</button>
            </div>` : ''}
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table>
    <div class="log-foot"><span>Showing ${list.length} of ${plotOwners().length} plot owner${plotOwners().length === 1 ? '' : 's'}</span></div>`;
}
// A soft colour per kind of category
function categoryTone(name){
  const n = (name || '').toLowerCase();
  if(n.includes('residential')) return 'green';
  if(n.includes('commercial')) return 'blue';
  if(n.includes('industrial')) return 'amber';
  if(n.includes('school') || n.includes('church')) return 'purple';
  return 'grey';
}

function printPlotOwners(){
  const list = ownerList();
  const area = ownerArea === 'all' ? 'All areas' : (areaById(ownerArea) || {}).name;
  const w = window.open('', '_blank');
  if(!w){ alert('Allow pop-ups to print the list.'); return; }
  w.document.write(`<!DOCTYPE html><html><head><title>Plot owners</title><style>
    body{font-family:Arial,sans-serif; color:#111; margin:32px;}
    h1{font-size:18px; margin:0 0 4px;} p{margin:0 0 18px; font-size:12px; color:#555;}
    table{width:100%; border-collapse:collapse; font-size:11.5px;}
    th,td{border:1px solid #999; padding:6px 8px; text-align:left;} th{background:#eee;}
  </style></head><body>
    <h1>Ndola City Council · Plot owners</h1>
    <p>${esc(area)} · ${list.length} owner${list.length === 1 ? '' : 's'} · printed ${fmtDate(new Date().toISOString())}</p>
    <table><thead><tr><th>Owner</th><th>NRC</th><th>Phone</th><th>Plot</th><th>Area</th><th>Category</th><th>Size</th><th>Demand notice</th><th>Amount paid</th><th>Date issued</th></tr></thead>
    <tbody>${list.map(a => { const p = a.applicant || {}, n = a.notice || {}, plot = ownerPlot(a); return `<tr>
      <td>${esc(p.fullName || '')}</td><td>${esc(p.nrc || '')}</td><td>${esc(p.phone || '')}</td><td>${esc(a.plotNumber)}</td><td>${esc(a.areaName || '')}</td>
      <td>${esc(a.categoryName || '')}</td><td>${plot.sizeSqm ? plot.sizeSqm + ' sqm' : ''}</td><td>${esc(n.number || '')}</td><td>${n.amount ? fmtK(n.amount) : ''}</td><td>${fmtDay(a.allocatedAt)}</td></tr>`; }).join('')}</tbody></table>
    <script>window.onload = () => window.print();<\/script>
  </body></html>`);
  w.document.close();
}

function renderPlotOwners(){
  const areas = [...new Set(plotOwners().map(a => a.areaId))].map(areaById).filter(Boolean).sort(byName);
  shell(`
    ${topbar('Plot owners', 'Everyone who has been issued a plot.')}
    <div class="panel">
      <div class="panel-head">
        <h2>${plotOwners().length} plot owner${plotOwners().length === 1 ? '' : 's'}</h2>
        <div class="log-filters">
          <select id="ownerArea" class="filter-select" style="min-width:180px;" onchange="setOwnerArea(this.value)">
            <option value="all">All areas</option>
            ${areas.map(a => `<option value="${a.id}" ${ownerArea === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
          </select>
          <input id="ownerSearch" class="search-input" type="text" placeholder="Search name, NRC or plot" value="${esc(ownerSearch)}" oninput="setOwnerSearch(this.value)">
          <button class="btn btn-ghost btn-sm" onclick="printPlotOwners()">Print</button>
        </div>
      </div>
      <div id="ownersTable">${ownersTableHtml()}</div>
    </div>
  `);
}

initPage({ role:'legal', page:'legal-owners', nav:LEGAL_NAV, render:renderPlotOwners });
