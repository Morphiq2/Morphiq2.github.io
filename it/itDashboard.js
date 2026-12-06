// IT — Dashboard page: totals, the departments grid and the activity log.

function renderIT(){
  const totalPlots = state.plots.length;
  const totalApps = state.applications.length;
  const totalUsers = state.users.length;
  const activeUsers = state.users.filter(u => u.status === 'active').length;
  const onlineUsers = state.users.filter(isOnline).length;
  shell(`
    ${topbar('IT Dashboard')}
    <div class="stats-row">
      <div class="stat-card"><div class="n">${totalPlots}</div><div class="l">Total plots</div></div>
      <div class="stat-card"><div class="n">${totalApps}</div><div class="l">Total applications</div></div>
      <div class="stat-card"><div class="n">${totalUsers}</div><div class="l">Total users</div></div>
      <div class="stat-card"><div class="n">${activeUsers}</div><div class="l">Active accounts</div></div>
      <div class="stat-card"><div class="n" style="color:var(--available)">${onlineUsers}</div><div class="l">Online now</div></div>
    </div>
    <div class="section-head"><h2>Departments</h2><a class="link-btn" href="itDepartments.html">View all</a></div>
    <div class="dept-tiles">
      ${Object.keys(DEPT_META).map(role => `
        <a class="dept-tile" href="itDepartment.html?dept=${role}">
          ${deptIcon(role)}
          <div class="nm">${DEPT_META[role].label}</div>
          <div class="ds">${DEPT_META[role].desc}</div>
          <div class="go">View staff <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div>
        </a>`).join('')}
    </div>
    ${activityLogPanel('Activity log')}
  `);
}

initPage({ role:'it', page:'it', nav:IT_NAV, render:renderIT, needsUsers:true });
