// Legal — Dashboard page: totals, what needs Legal's action, open areas and recent activity.

// What Legal has to do next for an application
function legalTask(a){
  switch(a.stage){
    case 'fee_rejected':    return { t:'Re-enter fee transaction ID', tone:'red' };
    case 'interview': {
      const p = interviewPeriodFor(a);
      if(!p) return { t:'Set interview dates', tone:'blue' };
      return todayStr() >= p.from ? { t:'Record results', tone:'blue' } : { t:`Interview from ${fmtDay(p.from)}`, tone:'grey' };
    }
    case 'notice':          return { t:'Enter payment transaction ID', tone:'amber' };
    case 'notice_rejected': return { t:'Re-enter payment ID', tone:'red' };
    case 'ready':           return { t:'Issue plot', tone:'green' };
    default:                return { t:'Open', tone:'grey' };
  }
}

function needsActionTableHtml(list){
  return `
    <table class="clean-table">
      <thead><tr><th>Form no.</th><th>Applicant</th><th>Plot</th><th>Area</th><th>What to do</th></tr></thead>
      <tbody>${list.length === 0 ? '<tr class="empty-row"><td colspan="5">Nothing is waiting on Legal right now.</td></tr>' : list.map(a => {
        const t = legalTask(a);
        return `<tr onclick="openApplication('${a.id}')">
          <td>${esc(a.serialNumber)}</td>
          <td><div class="strong-line">${esc(applicantName(a))}</div><div class="sub-line">${esc((a.applicant || {}).nrc || '')}</div></td>
          <td>${esc(a.plotNumber)}</td>
          <td>${esc(a.areaName || '—')}</td>
          <td><span class="soft-pill ${t.tone}">${t.t}</span></td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;
}

function daysLeft(deadline){
  const d = Math.round((new Date(deadline + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000);
  return d <= 0 ? 'Closes today' : d === 1 ? '1 day left' : `${d} days left`;
}
function openAreasHtml(){
  const open = state.areas.filter(a => isRoundOpen(roundForArea(a.id))).sort(byName);
  if(open.length === 0) return '<div class="side-empty">No areas are open for applications.</div>';
  return open.map(a => {
    const r = roundForArea(a.id);
    return `<a class="side-row" href="legalAreas.html?area=${a.id}">
      <div><div class="strong-line">${esc(a.name)}</div><div class="sub-line">Closes ${fmtDay(r.deadline)}</div></div>
      <span class="soft-pill green">${daysLeft(r.deadline)}</span>
    </a>`;
  }).join('');
}
function recentLegalHtml(){
  const items = state.activityLog.filter(i => i.dept === 'Legal').slice(0, 5);
  if(items.length === 0) return '<div class="side-empty">No activity yet.</div>';
  return items.map(i => `<div class="side-row">
      <div style="min-width:0;"><div class="strong-line">${esc(i.action)}</div><div class="sub-line ellipsis">${esc(i.detail || '')}</div></div>
      <span class="sub-line" style="white-space:nowrap;">${fmtRelative(i.ts)}</span>
    </div>`).join('');
}

function renderLegalDashboard(){
  const openRounds = state.areas.filter(a => isRoundOpen(roundForArea(a.id))).length;
  const active = state.applications.filter(a => !CLOSED_STAGES.includes(a.stage)).length;
  const needs = sortedApplications(legalNeedsAction());
  const issued = state.applications.filter(a => a.stage === 'allocated').length;
  shell(`
    ${topbar('Legal Dashboard', [needs.length ? `${needs.length} application${needs.length === 1 ? ' needs' : 's need'} your action` : '', newOnlineSubmissions().length ? `${newOnlineSubmissions().length} online application${newOnlineSubmissions().length === 1 ? ' is' : 's are'} waiting to be accepted` : ''].filter(Boolean).join(' · ') || 'You are up to date.')}
    <div class="kpi-row">
      ${kpiCard('open', 'green', openRounds, 'Areas open for applications')}
      ${kpiCard('apps', 'blue', active, 'Applications in progress')}
      ${kpiCard('money', 'amber', withFinance().length, 'Waiting for Finance')}
      ${kpiCard('issued', 'purple', issued, 'Plots issued')}
    </div>
    <div class="dash-grid">
      <div class="panel">
        <div class="panel-head"><h2>Needs your action</h2></div>
        ${needsActionTableHtml(needs)}
      </div>
      <div>
        <div class="panel">
          <div class="panel-head"><h2>Open for applications</h2></div>
          ${openAreasHtml()}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Recent activity</h2></div>
          ${recentLegalHtml()}
        </div>
      </div>
    </div>
  `);
}

initPage({ role:'legal', page:'legal', nav:LEGAL_NAV, render:renderLegalDashboard });
