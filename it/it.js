// Ndola Land Management System — IT department: code shared by every IT page.
// Staff account details and status changes.

// Sidebar links for every IT page
const IT_NAV = [
  { view:'it', label:'Dashboard', icon:'dash', href:'itDashboard.html' },
  { view:'it-departments', label:'Departments', icon:'dept', href:'itDepartments.html', also:['it-dept'] },
  { view:'settings', label:'Settings', icon:'settings', href:'itSettings.html' }
];

function userStatusPill(status){
  const map = { active:'available', suspended:'pending', blocked:'rejected' };
  const label = { active:'Active', suspended:'Suspended', blocked:'Blocked' };
  return `<span class="pill ${map[status]}">${label[status]}</span>`;
}

function userActionsHtml(u){
  if(u.system) return `<span style="font-size:11px; color:var(--ink-muted);">System account</span>`;
  if(u.status === 'active'){
    return `<div style="display:flex; gap:6px; flex-wrap:wrap;">
      <button class="btn btn-block btn-sm" onclick="suspendUser('${u.id}')">Suspend</button>
      <button class="btn btn-reject btn-sm" onclick="blockUser('${u.id}')">Block</button>
    </div>`;
  }
  return `<button class="btn btn-approve btn-sm" onclick="reactivateUser('${u.id}')">Reactivate</button>`;
}

function openUserModal(id){
  const u = state.users.find(x => x.id === id);
  if(!u) return;
  const m = DEPT_META[u.role];
  openModal(`
    <div class="user-cell" style="margin-bottom:18px;">
      <div class="user-avatar" style="width:44px;height:44px;font-size:14px;">${esc(initialsOf(u))}${isOnline(u) ? '<span class="live"></span>' : ''}</div>
      <div><h2 style="margin:0;">${esc(u.fullName || u.username)}</h2><div class="muted-sm">${esc(u.username)}</div></div>
      <div style="margin-left:auto;">${userStatusPill(u.status)}</div>
    </div>
    <dl class="detail-list">
      <dt>Department</dt><dd>${m.label}</dd>
      <dt>NRC number</dt><dd>${esc(u.nrc || '—')}</dd>
      <dt>Activity</dt><dd>${presenceHtml(u)}</dd>
      <dt>Last login</dt><dd>${u.lastLoginAt ? `${fmtRelative(u.lastLoginAt)} <span class="muted-sm">· ${fmtDate(u.lastLoginAt)}</span>` : 'Never'}</dd>
      <dt>Created</dt><dd>${fmtDate(u.createdAt)}${u.createdBy ? ` <span class="muted-sm">· by ${esc(u.createdBy)}</span>` : ''}</dd>
    </dl>
    <div class="btn-row">${userActionsHtml(u)}<button class="btn btn-ghost btn-sm" style="margin-left:auto;" onclick="closeModal()">Close</button></div>
  `);
}

const DEPT_TINT = {
  lands:   { bg:'#ECFDF3', fg:'#15803D' },
  legal:   { bg:'#FEF6EE', fg:'#B54708' },
  finance: { bg:'#EFF8FF', fg:'#175CD3' },
  it:      { bg:'#F4F3FF', fg:'#5925DC' },
  auditor: { bg:'#F2F4F7', fg:'#344054' }
};

function deptIcon(role){
  const t = DEPT_TINT[role];
  return `<div class="dept-icon" style="background:${t.bg}; color:${t.fg};">${DEPT_META[role].code}</div>`;
}

function deptCounts(role){
  const list = state.users.filter(u => u.role === role);
  return {
    total: list.length,
    active: list.filter(u => u.status === 'active').length,
    suspended: list.filter(u => u.status === 'suspended').length,
    blocked: list.filter(u => u.status === 'blocked').length,
    online: list.filter(isOnline).length
  };
}

function suspendUser(id){
  const u = state.users.find(x => x.id === id);
  if(!u || u.system) return;
  if(u.id === currentUser.id){ alert('You cannot change your own account status.'); return; }
  withBusy(async () => {
    await db.collection('users').doc(id).update({ status:'suspended' });
    await log('User suspended', u.username);
    closeModal();
  });
}

function blockUser(id){
  const u = state.users.find(x => x.id === id);
  if(!u || u.system) return;
  if(u.id === currentUser.id){ alert('You cannot change your own account status.'); return; }
  withBusy(async () => {
    await db.collection('users').doc(id).update({ status:'blocked' });
    await log('User blocked', u.username);
    closeModal();
  });
}

function reactivateUser(id){
  const u = state.users.find(x => x.id === id);
  if(!u || u.system) return;
  if(u.id === currentUser.id){ alert('You cannot change your own account status.'); return; }
  withBusy(async () => {
    await db.collection('users').doc(id).update({ status:'active' });
    await log('User reactivated', u.username);
    closeModal();
  });
}
