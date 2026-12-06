// Ndola Land Management System — Settings page, used by every department.
// Shows the signed-in person's account details and lets them change their password.

// extra: a department's own settings, shown below (Planning adds its categories)
function renderSettings(extra){
  const u = currentUser;
  const meta = DEPT_META[u.role];
  const statusLabel = { active:'Active', suspended:'Suspended', blocked:'Blocked' }[u.status] || u.status;
  shell(`
    ${topbar('Settings', extra ? 'Your account details, password and department settings.' : 'Your account details and password.')}
    <div class="settings-grid">
      <div class="panel">
        <div class="panel-head"><h2>Account details</h2></div>
        <div class="profile-head">
          <div class="big-avatar">${esc(initialsOf(u))}</div>
          <div><div class="nm">${esc(u.fullName || u.username)}</div><div class="muted-sm">${meta.label} department</div></div>
        </div>
        <dl class="detail-list">
          <dt>Full name</dt><dd>${esc(u.fullName || '—')}</dd>
          <dt>Username</dt><dd><span class="code">${esc(u.username)}</span></dd>
          <dt>Password</dt><dd>••••••••</dd>
          <dt>Department</dt><dd>${meta.label}</dd>
          <dt>NRC number</dt><dd>${esc(u.nrc || '—')}</dd>
          <dt>Account status</dt><dd>${esc(statusLabel)}</dd>
          <dt>Account created</dt><dd>${u.createdAt ? fmtDate(u.createdAt) : '—'}${u.createdBy ? ` <span class="muted-sm">by ${esc(u.createdBy)}</span>` : ''}</dd>
          <dt>Last login</dt><dd>${u.lastLoginAt ? fmtDate(u.lastLoginAt) : '—'}</dd>
        </dl>
        <p class="field-hint" style="margin-top:18px;">Use your username and password to sign in. Only the IT department can change your name, department or account status.</p>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Change password</h2></div>
        <div class="form-field"><label>Current password</label><input id="cpCurrent" type="password" autocomplete="current-password"></div>
        <div class="form-field"><label>New password</label><input id="cpNew" type="password" placeholder="At least 6 characters" autocomplete="new-password"></div>
        <div class="form-field"><label>Confirm new password</label><input id="cpConfirm" type="password" autocomplete="new-password" onkeydown="if(event.key==='Enter') changePassword()"></div>
        <div class="btn-row"><button class="btn btn-primary" onclick="changePassword()">Update password</button></div>
      </div>
      ${extra ? `<div class="settings-wide">${extra}</div>` : ''}
    </div>
  `);
}
