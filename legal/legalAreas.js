// Legal — Areas page.
// Lists the areas Planning has marked ready. Opening an area (legalAreas.html?area=<id>) shows
// everything about it: its fees, applications, totals, plot owners, map section and plots.

function openedAreaId(){ return new URLSearchParams(location.search).get('area'); }
function openArea(id){ location.href = id ? 'legalAreas.html?area=' + encodeURIComponent(id) : 'legalAreas.html'; }
const readyAreas = () => state.areas.filter(a => a.readyAt).sort(byName);
// Fees can be changed until the first demand notice in the area is issued
function areaFeesLocked(areaId){ return state.applications.some(a => a.areaId === areaId && a.notice && a.notice.number); }
function areaCategories(area){ return (area.categoryIds || []).map(categoryById).filter(Boolean).sort(byName); }

function renderLegalAreas(){
  const area = areaById(openedAreaId());
  if(area && area.readyAt) renderLegalArea(area); else renderLegalAreaList();
}

// ---------- All ready areas ----------
function renderLegalAreaList(){
  const areas = readyAreas();
  shell(`
    ${topbar('Areas', 'Areas Planning has prepared. Open one to set its fees and take applications.')}
    ${areas.length === 0 ? '<div class="empty-note">Planning has not marked any area as ready yet.</div>' : `
    <div class="area-grid">
      ${areas.map(a => {
        const plots = state.plots.filter(p => p.areaId === a.id);
        const count = s => plots.filter(p => p.status === s).length;
        const r = roundForArea(a.id);
        const applicants = state.applications.filter(x => x.areaId === a.id).length;
        return `
        <button class="area-card" onclick="openArea('${a.id}')">
          <div class="head">
            <div><div class="nm">${esc(a.name)}</div><div class="muted-sm">Application fee ${areaFee(a.id) !== null ? fmtK(areaFee(a.id)) : 'not set'}</div></div>
            <span class="pill ${isRoundOpen(r) ? 'available' : 'neutral'}">${roundStatusText(r)}</span>
          </div>
          <div class="metrics">
            <div><div class="v">${plots.length}</div><div class="k">Plots</div></div>
            <div><div class="v" style="color:var(--available)">${count('available')}</div><div class="k">Available</div></div>
            <div><div class="v" style="color:var(--sold)">${count('allocated')}</div><div class="k">Allocated</div></div>
            <div><div class="v">${applicants}</div><div class="k">Applicants</div></div>
          </div>
        </button>`;
      }).join('')}
    </div>`}
  `);
}

// ---------- One area ----------
function renderLegalArea(area){
  const plots = state.plots.filter(p => p.areaId === area.id).sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
  const count = s => plots.filter(p => p.status === s).length;
  const r = roundForArea(area.id);
  const open = isRoundOpen(r);
  const applicants = state.applications.filter(a => a.areaId === area.id);
  setMapView(area);
  shell(`
    <div class="breadcrumb"><button onclick="openArea(null)">Areas</button><span>/</span><span style="color:var(--ink);">${esc(area.name)}</span></div>
    <div class="topbar">
      <div><h1>${esc(area.name)}</h1><p class="page-sub">${r ? `${roundStatusText(r)} · limit ${r.limitPerPlot} applicants per plot` : 'Not opened for applications yet'}</p></div>
      <div style="display:flex; align-items:center; gap:10px;">
        <span class="pill ${open ? 'available' : 'neutral'}">${open ? 'Open for applications' : r ? 'Applications closed' : 'Not opened'}</span>
        ${open ? `<button class="btn btn-ghost btn-sm" onclick="closeRound('${r.id}')">Close now</button>`
               : `<button class="btn btn-primary btn-sm" onclick="openRoundModal('${area.id}')" ${count('available') ? '' : 'disabled title="No available plots"'}>Open for applications</button>`}
      </div>
    </div>
    <div class="stats-row">
      ${statCard(plots.length, 'Plots')}
      ${statCard(count('available'), 'Available', 'available')}
      ${statCard(count('offered'), 'Offered', 'pending')}
      ${statCard(count('allocated'), 'Allocated', 'sold')}
      ${statCard(applicants.length, 'Applicants')}
    </div>
    <div class="layout-2col">
      ${areaFeesPanelHtml(area)}
      ${plotOwnersPanelHtml(area)}
    </div>
    ${mapPanelHtml('Area map', 'Click a plot for its applicants', true)}
    <div class="panel">
      <div class="panel-head"><h2>Plots</h2><span class="hint">${plots.length} plot${plots.length === 1 ? '' : 's'}</span></div>
      ${plots.length === 0 ? '<div class="empty-note">No plots in this area.</div>' : `
      <div class="table-wrap"><table>
        <thead><tr><th>Plot</th><th>Category</th><th>Size</th><th>Demand notice amount</th><th>Applications</th><th>Status</th></tr></thead>
        <tbody>${plots.map(p => {
          const apps = plotApplications(p, r), amount = noticeAmountFor(p);
          const waiting = apps.filter(a => a.stage === 'waiting').length;
          return `<tr style="cursor:pointer;" onclick="openPlotModal('${p.id}')">
            <td><span class="code">${esc(p.plotNumber)}</span></td>
            <td>${esc(p.categoryName)}</td>
            <td>${p.sizeSqm} sqm</td>
            <td>${amount !== null ? fmtK(amount) : '<span class="muted-sm">Not set</span>'}</td>
            <td>${r ? `${apps.length} / ${r.limitPerPlot}${waiting ? ` <span class="applicants-mini">· ${waiting} waiting</span>` : ''}` : '<span class="muted-sm">Not opened</span>'}</td>
            <td>${plotPill(p.status)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table></div>`}
    </div>
  `);
  renderPlotShapesOnMap();
}

// ---------- Fees for this area ----------
function areaFeesPanelHtml(area){
  const f = feesForArea(area.id), prices = f.categoryPrices || {};
  const cats = areaCategories(area);
  const locked = areaFeesLocked(area.id);
  if(locked){
    return `
      <div class="panel">
        <div class="panel-head"><h2>Fees</h2><span class="pill neutral">Locked</span></div>
        <div class="fee-line"><span>Application fee</span><strong>${areaFee(area.id) !== null ? fmtK(areaFee(area.id)) : 'Not set'}</strong></div>
        ${cats.map(c => `<div class="fee-line"><span>${esc(c.name)}</span><strong>${Number(prices[c.id]) > 0 ? fmtK(prices[c.id]) : 'Not set'}</strong></div>`).join('')}
        <p class="field-hint">Fees are locked because a demand notice has been issued in this area.</p>
      </div>`;
  }
  const input = (id, val, ph) => `<input id="${id}" class="filter-select" style="width:100%;" type="number" min="0" step="0.01" placeholder="${ph}" value="${val ?? ''}">`;
  return `
    <div class="panel">
      <div class="panel-head"><h2>Fees</h2>${f.updatedAt ? `<span class="hint">Changed ${fmtDay(f.updatedAt)} by ${esc(f.updatedBy)}</span>` : ''}</div>
      <div class="form-field"><label>Application fee, non-refundable (K)</label>${input('feeApp', f.applicationFee, 'e.g. 500')}</div>
      <label style="display:block; font-size:13px; font-weight:500; color:#374151; margin-bottom:6px;">Demand notice amount by category (K)</label>
      <div class="table-wrap"><table>
        <tbody>${cats.map(c => `<tr><td style="font-weight:500;">${esc(c.name)}</td><td style="width:200px;">${input('price_' + c.id, prices[c.id], 'e.g. 50000')}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="btn-row"><button class="btn btn-primary" onclick="saveAreaFees('${area.id}')">Save fees</button></div>
      <p class="field-hint">You can change these until the first demand notice in this area is issued.</p>
    </div>`;
}
function saveAreaFees(areaId){
  const area = areaById(areaId);
  if(areaFeesLocked(areaId)){ alert('Fees are locked because a demand notice has been issued in this area.'); return; }
  const applicationFee = parseFloat(document.getElementById('feeApp').value);
  if(!(applicationFee > 0)){ alert('Enter the application fee.'); return; }
  const categoryPrices = {};
  for(const c of areaCategories(area)){
    const v = parseFloat(document.getElementById('price_' + c.id).value);
    if(v > 0) categoryPrices[c.id] = v;
  }
  withBusy(async () => {
    await db.collection('areaFees').doc(areaId).set({
      areaName: area.name, applicationFee, categoryPrices,
      updatedAt: new Date().toISOString(), updatedBy: currentUser.username
    });
    const list = areaCategories(area).filter(c => categoryPrices[c.id]).map(c => `${c.name} ${fmtK(categoryPrices[c.id])}`).join(', ');
    await log('Area fees updated', `${area.name} · application fee ${fmtK(applicationFee)}${list ? ' · ' + list : ''}`);
    alert('Fees saved.');
  });
}

// ---------- Plot owners in this area ----------
function plotOwnersPanelHtml(area){
  const owners = state.applications.filter(a => a.areaId === area.id && a.stage === 'allocated')
    .sort((a,b) => a.plotNumber.localeCompare(b.plotNumber));
  return `
    <div class="panel">
      <div class="panel-head"><h2>Plot owners</h2><span class="hint">${owners.length} plot${owners.length === 1 ? '' : 's'} issued</span></div>
      ${owners.length === 0 ? '<div class="empty-note">No plots have been issued in this area yet.</div>' : owners.map(a => `
        <div class="list-row" style="cursor:pointer;" onclick="openApplication('${a.id}')">
          <div><div class="t">${esc(applicantName(a))}</div><div class="muted-sm">NRC ${esc((a.applicant || {}).nrc)} · ${esc(a.categoryName)}</div></div>
          <div style="text-align:right;"><span class="code">${esc(a.plotNumber)}</span><div class="muted-sm" style="margin-top:4px;">Issued ${fmtDay(a.allocatedAt)}</div></div>
        </div>`).join('')}
    </div>`;
}

// ---------- Opening and closing applications ----------
function openRoundModal(areaId){
  const area = areaById(areaId);
  if(areaFee(areaId) === null){ alert(`Set the application fee for ${area.name} first.`); return; }
  const usedCats = [...new Set(state.plots.filter(p => p.areaId === areaId).map(p => p.categoryId))];
  const missing = usedCats.map(categoryById).filter(c => c && noticeAmountFor({ areaId, categoryId: c.id }) === null);
  if(missing.length){ alert(`Set the demand notice amount for: ${missing.map(c => c.name).join(', ')}.`); return; }
  const avail = state.plots.filter(p => p.areaId === areaId && p.status === 'available').length;
  openModal(`
    <h2>Open ${esc(area.name)} for applications</h2>
    <p class="sub">${avail} available plot${avail === 1 ? '' : 's'} will take applications until the deadline. Application fee: ${fmtK(areaFee(areaId))}.</p>
    <div class="form-row-2">
      <div class="form-field"><label>Deadline</label><input id="rdDeadline" type="date" min="${todayStr()}" value="${addDays(30)}"></div>
      <div class="form-field"><label>Applicants per plot</label><input id="rdLimit" type="number" min="1" step="1" value="10"></div>
    </div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="openRound('${areaId}')">Open applications</button>
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
    </div>
    <p class="field-hint">Applications close at the end of the deadline day. Interviews can be recorded after that.</p>
  `);
}
function openRound(areaId){
  const area = areaById(areaId);
  const deadline = document.getElementById('rdDeadline').value;
  const limit = parseInt(document.getElementById('rdLimit').value, 10);
  if(!deadline || deadline < todayStr()){ alert('Choose a deadline from today onwards.'); return; }
  if(!(limit >= 1)){ alert('Enter how many applicants each plot can take.'); return; }
  withBusy(async () => {
    await db.collection('rounds').add({
      areaId, areaName: area.name, deadline, limitPerPlot: limit,
      openedAt: new Date().toISOString(), openedBy: currentUser.username, closedAt: null
    });
    await log('Applications opened', `${area.name} · deadline ${fmtDay(deadline)} · ${limit} per plot`);
    closeModal();
  });
}
function closeRound(id){
  const r = state.rounds.find(x => x.id === id);
  if(!confirm(`Close applications for ${r.areaName} now? No more applications can be taken, and interviews can start.`)) return;
  withBusy(async () => {
    await db.collection('rounds').doc(id).update({ closedAt: new Date().toISOString(), closedBy: currentUser.username });
    await log('Applications closed', r.areaName);
  });
}

initPage({ role:'legal', page:'legal-areas', nav:LEGAL_NAV, render:renderLegalAreas });
