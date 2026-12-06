// Planning — Settings page: account details, password and the categories of land.

function categoriesPanelHtml(){
  const cats = [...state.categories].sort(byName);
  return `<div class="panel">
    <div class="panel-head"><h2>Categories of land</h2><span class="hint">Given to plots on the Areas page</span></div>
    <div class="inline-form" style="margin-bottom:14px; max-width:520px;">
      <input id="newCategory" type="text" placeholder="New category" onkeydown="if(event.key==='Enter') addCategory()">
      <button class="btn btn-primary btn-sm" onclick="addCategory()">Add</button>
    </div>
    <table class="clean-table">
      <thead><tr><th>Category</th><th>Plots</th><th></th></tr></thead>
      <tbody>${cats.length === 0 ? `<tr class="empty-row"><td colspan="3">No categories yet. <button class="btn btn-ghost btn-sm" style="margin-left:8px;" onclick="addStandardCategories()">Add the standard list</button></td></tr>` : cats.map(c => {
        const used = state.plots.filter(p => p.categoryId === c.id).length;
        return `<tr class="static-row">
          <td class="strong">${esc(c.name)}</td>
          <td>${used}</td>
          <td style="text-align:right;">${used ? '<span class="muted-sm">In use</span>' : `<button class="btn btn-ghost btn-sm" onclick="removeCategory('${c.id}')">Remove</button>`}</td>
        </tr>`;
      }).join('')}</tbody>
    </table>
  </div>`;
}

function addCategory(){
  const name = document.getElementById('newCategory').value.trim();
  if(!name) return;
  if(state.categories.some(c => c.name.toLowerCase() === name.toLowerCase())){ alert('That category already exists.'); return; }
  withBusy(async () => {
    await db.collection('categories').add({ name, createdAt: new Date().toISOString(), createdBy: currentUser.username });
    await log('Category added', name);
    document.getElementById('newCategory').value = '';
  });
}
function addStandardCategories(){
  withBusy(async () => {
    for(const name of STANDARD_CATEGORIES){
      await db.collection('categories').add({ name, createdAt: new Date().toISOString(), createdBy: currentUser.username });
    }
    await log('Categories added', STANDARD_CATEGORIES.join(', '));
  });
}
function removeCategory(id){
  const c = categoryById(id);
  if(!c || !confirm(`Remove the category "${c.name}"?`)) return;
  if(state.plots.some(p => p.categoryId === id)){ alert('This category is given to plots, so it cannot be removed.'); return; }
  withBusy(async () => {
    await db.collection('categories').doc(id).delete();
    await log('Category removed', c.name);
  });
}

initPage({ role:'lands', page:'settings', nav:PLANNING_NAV, render: () => renderSettings(categoriesPanelHtml()) });
