// IT — Departments page: one card per department.

function openDepartment(role){ location.href = 'itDepartment.html?dept=' + encodeURIComponent(role); }

function renderDepartments(){
  shell(`
    ${topbar('Departments', 'Select a department to see its staff.')}
    <div class="dept-list">
      ${Object.keys(DEPT_META).map(role => `
        <button class="dept-row" onclick="openDepartment('${role}')">
          ${deptIcon(role)}
          <div class="txt"><div class="nm">${DEPT_META[role].label}</div><div class="ds">${DEPT_META[role].desc}</div></div>
          <svg class="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        </button>`).join('')}
    </div>
  `);
}

initPage({ role:'it', page:'it-departments', nav:IT_NAV, render:renderDepartments, needsUsers:true });
