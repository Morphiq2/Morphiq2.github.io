// IT — Dashboard page: totals, online staff and the activity log.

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
    ${activityLogPanel('Activity log')}
  `);
}

initPage({ role:'it', page:'it', nav:IT_NAV, render:renderIT, needsUsers:true });
