// IT — One department: its staff, online status and the add-user form.
// Opened as itDepartment.html?dept=<role>. The Legal department also has tabs for the
// application form and the demand notice design (see itLegalDocuments.js).

// The department shown comes from the address, e.g. ?dept=legal
let selectedDept = new URLSearchParams(location.search).get('dept');

let deptSearch = '';

function setDeptSearch(v){ deptSearch = v; renderDeptUsersTable(); }

function deptUsersTableHtml(){
  const q = deptSearch.trim().toLowerCase();
  const list = state.users
    .filter(u => u.role === selectedDept)
    .filter(u => !q || [u.fullName, u.username, u.nrc].some(v => (v || '').toLowerCase().includes(q)))
    .sort((a,b) => (isOnline(b) - isOnline(a)) || (a.fullName || a.username).localeCompare(b.fullName || b.username));
  if(list.length === 0){
    return `<div class="empty-note">${q ? 'No users match your search.' : `No users in ${DEPT_META[selectedDept].label} yet. Add the first one using the form.`}</div>`;
  }
  return `
    <div class="table-wrap"><table>
      <thead><tr><th>User</th><th>NRC number</th><th>Account</th><th>Activity</th><th>Last login</th></tr></thead>
      <tbody>
        ${list.map(u => `
          <tr style="cursor:pointer;" onclick="openUserModal('${u.id}')">
            <td><div class="user-cell">${avatarHtml(u)}<div><div class="nm">${esc(u.fullName || '—')}</div><div class="un">${esc(u.username)}</div></div></div></td>
            <td>${esc(u.nrc || '—')}</td>
            <td>${userStatusPill(u.status)}</td>
            <td>${presenceHtml(u)}</td>
            <td>${u.lastLoginAt ? `<div>${fmtRelative(u.lastLoginAt)}</div><div class="muted-sm">${fmtDate(u.lastLoginAt)}</div>` : '<span class="muted-sm">Never</span>'}</td>
          </tr>`).join('')}
      </tbody>
    </table></div>`;
}

function renderDeptUsersTable(){
  const el = document.getElementById('deptUsersTable');
  if(el) el.innerHTML = deptUsersTableHtml();
}

function renderDepartmentDetail(){
  if(!selectedDept || !DEPT_META[selectedDept]){ navigateTo('it-departments'); return; }
  const m = DEPT_META[selectedDept], c = deptCounts(selectedDept);
  shell(`
    <div class="breadcrumb"><button onclick="navigateTo('it-departments')">Departments</button><span>/</span><span style="color:var(--ink);">${m.label}</span></div>
    <div class="topbar">
      <div class="dept-header">
        ${deptIcon(selectedDept)}
        <div><h1>${m.label}</h1><p class="page-sub">${m.desc}</p></div>
      </div>
      <span class="timestamp">${fmtDate(new Date().toISOString())}</span>
    </div>
    ${selectedDept === 'legal' ? legalDocTabsHtml() : ''}
    ${selectedDept === 'legal' && deptTab === 'form' ? applicationFormTabHtml()
      : selectedDept === 'legal' && deptTab === 'notice' ? noticeDesignerHtml()
      : staffTabHtml(m, c)}
  `);
  if(selectedDept === 'legal' && deptTab === 'notice') refreshNoticePreview();
}

function staffTabHtml(m, c){
  return `
    <div class="stats-row">
      <div class="stat-card"><div class="n">${c.total}</div><div class="l">Total users</div></div>
      <div class="stat-card"><div class="n">${c.active}</div><div class="l">Active accounts</div></div>
      <div class="stat-card"><div class="n" style="color:var(--available)">${c.online}</div><div class="l">Online now</div></div>
      <div class="stat-card"><div class="n" style="color:var(--pending)">${c.suspended}</div><div class="l">Suspended</div></div>
      <div class="stat-card"><div class="n" style="color:var(--rejected)">${c.blocked}</div><div class="l">Blocked</div></div>
    </div>
    <div class="layout-dept">
      <div class="panel">
        <div class="panel-head">
          <h2>Users in ${m.label}</h2>
          <input id="deptSearch" class="search-input" type="text" placeholder="Search users" value="${esc(deptSearch)}" oninput="setDeptSearch(this.value)">
        </div>
        <div id="deptUsersTable">${deptUsersTableHtml()}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Add user to ${m.label}</h2></div>
        <input id="newRole" type="hidden" value="${selectedDept}">
        <div class="form-field"><label>Full name</label><input id="newFullName" type="text" placeholder="First and last name" oninput="refreshGeneratedUsername()"></div>
        <div class="form-field"><label>NRC number</label><input id="newNrc" type="text" placeholder="e.g. 123456/78/1"></div>
        <div class="form-field"><label>Username</label><input id="newUsername" type="text" placeholder="Generated from the full name" readonly></div>
        <div class="form-field"><label>Password</label><input id="newPassword" type="text" placeholder="At least 6 characters"></div>
        <button class="btn btn-primary btn-full" onclick="createUser()">Add user</button>
        <p class="field-hint">The user signs in with the generated username and this password, and can change the password after signing in.</p>
      </div>
    </div>`;
}

function slugFromName(fullName){
  const first = fullName.trim().split(/\s+/)[0] || 'user';
  return first.toLowerCase().replace(/[^a-z0-9]/g,'') || 'user';
}

function genUsername(role, fullName){
  const base = slugFromName(fullName);
  const dept = DEPT_META[role].label.toUpperCase();
  let username = `${base}@${dept}`;
  let n = 2;
  while(state.users.some(u => u.username.toLowerCase() === username.toLowerCase())){
    username = `${base}${n}@${dept}`;
    n++;
  }
  return username;
}

function refreshGeneratedUsername(){
  const role = document.getElementById('newRole').value;
  const fullName = document.getElementById('newFullName').value.trim();
  document.getElementById('newUsername').value = fullName ? genUsername(role, fullName) : '';
}

function createUser(){
  const fullName = document.getElementById('newFullName').value.trim();
  const nrc = document.getElementById('newNrc').value.trim();
  const password = document.getElementById('newPassword').value;
  const role = document.getElementById('newRole').value;
  if(!fullName){ alert("Enter the user's full name."); return; }
  if(!nrc){ alert("Enter the user's NRC number."); return; }
  if(!password || password.length < 6){ alert('Set a password of at least 6 characters.'); return; }
  const username = genUsername(role, fullName);
  withBusy(async () => {
    // A second Firebase app creates the account so the IT manager stays signed in
    const secondary = firebase.apps.find(a => a.name === 'secondary') || firebase.initializeApp(firebaseConfig, 'secondary');
    const cred = await secondary.auth().createUserWithEmailAndPassword(usernameToEmail(username), password);
    await secondary.auth().signOut();
    await db.collection('users').doc(cred.user.uid).set({
      username, role, fullName, nrc, status:'active', system:false,
      createdAt: new Date().toISOString(), createdBy: currentUser.username
    });
    await log('User created', `${username} · ${fullName} · ${DEPT_META[role].label}`);
    document.getElementById('newFullName').value = '';
    document.getElementById('newNrc').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('newUsername').value = '';
    alert(`User created.\n\nUsername: ${username}\nPassword: the one you set`);
  });
}

initPage({ role:'it', page:'it-dept', nav:IT_NAV, render:renderDepartmentDetail, needsUsers:true });
