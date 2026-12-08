// IT — Legal department documents, shown as tabs on itDepartment.html?dept=legal:
//   Application form: IT designs which details the form asks for and publishes it; Legal, the public page and the printed form use it.
//   Demand notice: IT designs the printed notice (header, text, payment, terms) and publishes it; Legal prints with it.
// Files go to Firebase Storage; their details are kept in Firestore (documents, noticeTemplates).

let deptTab = new URLSearchParams(location.search).get('tab') || 'staff';
function setDeptTab(t){
  deptTab = t;
  history.replaceState(null, '', `?dept=${selectedDept}${t === 'staff' ? '' : '&tab=' + t}`);
  scheduleRender();
}
function legalDocTabsHtml(){
  const tabs = [['staff', 'Staff'], ['form', 'Application form'], ['notice', 'Demand notice']];
  return `<div class="page-tabs">${tabs.map(([k, l]) => `<button class="page-tab ${deptTab === k ? 'active' : ''}" onclick="setDeptTab('${k}')">${l}</button>`).join('')}</div>`;
}
const docById = id => state.documents.find(d => d.id === id) || null;
function fmtBytes(n){ return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

// Upload one file to storage and return its details
async function uploadFile(folder, file){
  if(!storage) throw new Error('File storage is not available on this page.');
  const path = `documents/${folder}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`;
  const snap = await storage.ref(path).put(file, { contentType: file.type || 'application/octet-stream' });
  const url = await snap.ref.getDownloadURL();
  return { name: file.name, path, url, size: file.size, contentType: file.type || '' };
}

// ---------- Application form designer ----------
// IT decides the details the application form asks for. The design being edited is kept in
// formEdit (in memory) and saved as a draft or published as a new version.
// Designer inputs have no ids, so a re-render never puts back old values.
let formEdit = null;           // the design being edited
let formEditFrom = null;       // what it was loaded from, to know when to reload
function formDesignDoc(){ return docById('legalFormDesign'); }
function loadFormEdit(){
  const d = formDesignDoc();
  const key = d ? (d.draftSavedAt || '') + '|' + (d.publishedVersion || 0) : 'none';
  if(formEdit && formEditFrom === key) return;
  if(formEdit && formEditDirty) return;   // keep unsaved changes
  formEditFrom = key;
  formEdit = normaliseDesign(d && d.draft ? d.draft : publishedFormDesign());
}
let formEditDirty = false;
function changed(rerender){
  formEditDirty = true;
  refreshFormPreview();
  if(rerender) scheduleRender();
}
const newFieldKey = () => 'f_' + Math.random().toString(36).slice(2, 8);

// Editing actions (s = section index, i = field index)
function fdSet(k, v){ formEdit[k] = v; changed(); }
function fdSectionTitle(s, v){ formEdit.sections[s].title = v; changed(); }
function fdAddSection(){ formEdit.sections.push({ title: 'New section', fields: [] }); changed(true); }
function fdRemoveSection(s){
  const sec = formEdit.sections[s];
  if(sec.fields.some(f => LOCKED_FIELDS.includes(f.key))){ alert('This section holds the full name or NRC number, which every form must ask for. Move those fields to another section first.'); return; }
  if(sec.fields.length && !confirm(`Remove the section "${sec.title}" and its ${sec.fields.length} field(s)?`)) return;
  formEdit.sections.splice(s, 1); changed(true);
}
function fdMoveSection(s, dir){
  const t = s + dir; if(t < 0 || t >= formEdit.sections.length) return;
  const x = formEdit.sections; [x[s], x[t]] = [x[t], x[s]]; changed(true);
}
function fdAddField(s){ formEdit.sections[s].fields.push({ key: newFieldKey(), label: 'New question', type: 'text', required: false }); changed(true); }
function fdField(s, i){ return formEdit.sections[s].fields[i]; }
function fdLabel(s, i, v){ fdField(s, i).label = v; changed(); }
function fdType(s, i, v){
  const f = fdField(s, i); f.type = v;
  if(v === 'choice' && !(f.options && f.options.length)) f.options = ['Option 1', 'Option 2'];
  changed(true);
}
function fdOptions(s, i, v){ fdField(s, i).options = v.split('\n').map(x => x.trim()).filter(Boolean); changed(); }
function fdRequired(s, i, v){ fdField(s, i).required = v; changed(); }
function fdRemoveField(s, i){
  const f = fdField(s, i);
  if(LOCKED_FIELDS.includes(f.key)) return;
  formEdit.sections[s].fields.splice(i, 1); changed(true);
}
// Moves a field up or down, crossing into the next or previous section at the ends
function fdMoveField(s, i, dir){
  const secs = formEdit.sections, list = secs[s].fields, t = i + dir;
  if(t >= 0 && t < list.length){ [list[i], list[t]] = [list[t], list[i]]; }
  else {
    const ns = s + dir; if(ns < 0 || ns >= secs.length) return;
    const [f] = list.splice(i, 1);
    if(dir < 0) secs[ns].fields.push(f); else secs[ns].fields.unshift(f);
  }
  changed(true);
}
function fdReset(){
  if(!confirm('Start again from the built-in form? Your unsaved changes will be lost.')) return;
  formEdit = normaliseDesign(DEFAULT_FORM_DESIGN); changed(true);
}

let formPreviewTimer = null;
function refreshFormPreview(){
  clearTimeout(formPreviewTimer);
  formPreviewTimer = setTimeout(() => {
    const el = document.getElementById('formPreview');
    if(el) el.innerHTML = formPreviewHtml(formEdit);
  }, 100);
}
function formPreviewHtml(d){
  return `<div class="af-preview">
    <div class="af-head"><div class="af-council">${esc(d.councilName)}</div><div class="af-dept">${esc(d.departmentLine)}</div></div>
    <div class="af-title">${esc(d.title)}</div>
    ${d.intro ? `<p class="af-intro">${esc(d.intro)}</p>` : ''}
    <h3 class="af-section">Plot applied for</h3>
    <div class="af-grid"><label class="af-field"><span>Plot</span><select disabled><option>Chosen from the open plots</option></select></label></div>
    ${formFieldsHtml(d, 'pv_', true)}
    <h3 class="af-section">Application fee</h3>
    <div class="af-grid"><label class="af-field"><span>Bank transaction ID <i class="af-req">*</i></span><input disabled></label></div>
    ${d.declaration ? `<p class="af-decl">${esc(d.declaration)}</p>` : ''}
  </div>`;
}

function fieldEditorHtml(f, s, i, last){
  const locked = LOCKED_FIELDS.includes(f.key);
  return `<div class="fd-field">
    <div class="fd-field-main">
      <input class="fd-label" type="text" value="${esc(f.label)}" oninput="fdLabel(${s},${i},this.value)" aria-label="Question">
      <select onchange="fdType(${s},${i},this.value)" ${locked ? 'disabled' : ''} aria-label="Answer type">
        ${Object.entries(FORM_FIELD_TYPES).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <label class="fd-req"><input type="checkbox" ${f.required ? 'checked' : ''} ${locked ? 'disabled' : ''} onchange="fdRequired(${s},${i},this.checked)"> Required</label>
      <div class="fd-tools">
        <button class="icon-btn" title="Move up" onclick="fdMoveField(${s},${i},-1)">↑</button>
        <button class="icon-btn" title="Move down" onclick="fdMoveField(${s},${i},1)">↓</button>
        ${locked ? '<span class="fd-lock" title="Every form must ask for this">Always</span>' : `<button class="icon-btn danger" title="Remove" onclick="fdRemoveField(${s},${i})">✕</button>`}
      </div>
    </div>
    ${f.type === 'choice' ? `<textarea class="fd-options" rows="${Math.max(2, (f.options || []).length)}" placeholder="One choice per line" oninput="fdOptions(${s},${i},this.value)">${esc((f.options || []).join('\n'))}</textarea>` : ''}
  </div>`;
}

function applicationFormTabHtml(){
  loadFormEdit();
  const d = formDesignDoc(), e = formEdit;
  const pv = publishedFormVersion();
  const pub = pv ? state.formTemplates.find(x => x.version === pv) : null;
  return `
    <div class="notice-status">
      <div>${pub ? `<span class="soft-pill green">Version ${pv} published</span> <span class="sub-line">on ${fmtDate(pub.publishedAt)} by ${esc(pub.publishedBy)}</span>`
        : '<span class="soft-pill amber">Not published</span> <span class="sub-line">Legal and the public page use the built-in form until you publish one</span>'}
        ${formEditDirty ? '<span class="sub-line"> · unsaved changes</span>' : d && d.draft ? `<span class="sub-line"> · draft saved ${fmtRelative(d.draftSavedAt)}</span>` : ''}</div>
      <div class="btn-row" style="margin:0;">
        <button class="btn btn-ghost btn-sm" onclick="printPaperForm(formEdit)">Print blank form</button>
        <button class="btn btn-ghost btn-sm" onclick="saveFormDraft()">Save draft</button>
        <button class="btn btn-primary btn-sm" onclick="publishFormDesign()">Publish</button>
      </div>
    </div>
    <div class="designer">
      <div class="panel designer-form">
        <div class="panel-head"><h2>Design</h2><button class="btn btn-ghost btn-sm" onclick="fdReset()">Start from built-in</button></div>
        <h3 class="sub-title">Header</h3>
        <div class="form-field"><label>Council name</label><input type="text" value="${esc(e.councilName)}" oninput="fdSet('councilName', this.value)"></div>
        <div class="form-field"><label>Department</label><input type="text" value="${esc(e.departmentLine)}" oninput="fdSet('departmentLine', this.value)"></div>
        <div class="form-field"><label>Form title</label><input type="text" value="${esc(e.title)}" oninput="fdSet('title', this.value)"></div>
        <div class="form-field"><label>Instructions</label><textarea rows="2" oninput="fdSet('intro', this.value)">${esc(e.intro || '')}</textarea></div>
        <h3 class="sub-title">Details asked for</h3>
        <p class="field-hint" style="margin-top:0;">The plot and the bank transaction ID are always asked for.</p>
        ${e.sections.map((sec, s) => `
          <div class="fd-section">
            <div class="fd-section-head">
              <input class="fd-section-title" type="text" value="${esc(sec.title)}" oninput="fdSectionTitle(${s}, this.value)" aria-label="Section title">
              <div class="fd-tools">
                <button class="icon-btn" title="Move section up" onclick="fdMoveSection(${s},-1)">↑</button>
                <button class="icon-btn" title="Move section down" onclick="fdMoveSection(${s},1)">↓</button>
                <button class="icon-btn danger" title="Remove section" onclick="fdRemoveSection(${s})">✕</button>
              </div>
            </div>
            ${sec.fields.length ? sec.fields.map((f, i) => fieldEditorHtml(f, s, i)).join('') : '<div class="empty-note">No fields in this section.</div>'}
            <button class="btn btn-ghost btn-sm" onclick="fdAddField(${s})">+ Add field</button>
          </div>`).join('')}
        <button class="btn btn-ghost btn-sm" onclick="fdAddSection()">+ Add section</button>
        <h3 class="sub-title">Declaration</h3>
        <div class="form-field"><label>Text above the signature</label><textarea rows="3" oninput="fdSet('declaration', this.value)">${esc(e.declaration || '')}</textarea></div>
      </div>
      <div class="panel designer-preview">
        <div class="panel-head"><h2>Preview</h2><span class="hint">How applicants and Legal will see it</span></div>
        <div id="formPreview" class="form-preview">${formPreviewHtml(e)}</div>
      </div>
    </div>`;
}
// Checks the design before saving or publishing
function checkFormDesign(e){
  if(!e.councilName.trim() || !e.title.trim()) return 'Enter the council name and the form title.';
  for(const s of e.sections){
    if(!s.title.trim()) return 'Every section needs a title.';
    for(const f of s.fields){
      if(!f.label.trim()) return `A field in "${s.title}" has no question.`;
      if(f.type === 'choice' && (!f.options || f.options.length < 2)) return `"${f.label}" needs at least two choices.`;
    }
  }
  return '';
}
function saveFormDraft(){
  const err = checkFormDesign(formEdit); if(err){ alert(err); return; }
  const draft = normaliseDesign(formEdit);
  return withBusy(async () => {
    const now = new Date().toISOString();
    await db.collection('documents').doc('legalFormDesign').set({ draft, draftSavedAt: now, draftSavedBy: currentUser.username, publishedVersion: publishedFormVersion() });
    formEditDirty = false; formEditFrom = now + '|' + publishedFormVersion();
    await log('Application form draft saved', 'Legal application form design');
  });
}
function publishFormDesign(){
  const err = checkFormDesign(formEdit); if(err){ alert(err); return; }
  const version = Math.max(0, ...state.formTemplates.map(x => x.version || 0)) + 1;
  if(!confirm(`Publish this form as version ${version}? Legal and the public page will use it for every new application. Applications already made keep their answers.`)) return;
  const design = normaliseDesign(formEdit);
  withBusy(async () => {
    const now = new Date().toISOString();
    await db.collection('formTemplates').doc('v' + version).set({ ...design, version, publishedAt: now, publishedBy: currentUser.username });
    await db.collection('documents').doc('legalFormDesign').set({ draft: null, publishedVersion: version, publishedAt: now, publishedBy: currentUser.username });
    formEditDirty = false; formEditFrom = '|' + version;
    await log('Application form published', `Version ${version}`);
  });
}

// ---------- Demand notice designer ----------
const NOTICE_TEXT_FIELDS = [
  ['councilName', 'Council name', 'input'], ['departmentLine', 'Department', 'input'],
  ['address', 'Address', 'area2'], ['contacts', 'Phone and email', 'area2'],
  ['title', 'Notice title', 'input'], ['body', 'Main text', 'area5'],
  ['payment', 'Payment details', 'area3'], ['terms', 'Terms and conditions', 'area4']
];
// The design being edited: the saved draft, else the published one, else the built-in one
function noticeDraft(){
  const d = docById('legalDemandNotice');
  if(d && d.draft) return Object.assign({}, DEFAULT_NOTICE_TEMPLATE, d.draft);
  return Object.assign({}, DEFAULT_NOTICE_TEMPLATE, noticeTemplateById(publishedNoticeVersion()) || {});
}
// What is in the form right now
function noticeFormValues(){
  const t = noticeDraft();
  NOTICE_TEXT_FIELDS.forEach(([k]) => { const el = document.getElementById('nt_' + k); if(el) t[k] = el.value; });
  const tbl = document.getElementById('nt_showTable'); if(tbl) t.showTable = tbl.checked;
  ['logoUrl'].forEach(k => { const el = document.getElementById('nt_' + k); if(el) t[k] = el.value; });
  return t;
}
// Sample applicant used for the preview
const NOTICE_SAMPLE = {
  applicant_name: 'Applicant name', nrc: '000000/00/0', phone: '0970 000000', address: 'Applicant address',
  form_number: 'FRM-000000', plot_number: 'PLT-000000', area: 'Area name', category: 'Category', plot_size: '600 sqm',
  amount: 'K 0.00', pay_by: 'Pay-by date', notice_number: 'DN-000000', issue_date: 'Date issued'
};
let lastNoticeField = 'body';
function insertNoticeField(key){
  const el = document.getElementById('nt_' + lastNoticeField);
  if(!el) return;
  const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, s) + `{{${key}}}` + el.value.slice(e);
  el.focus(); el.selectionStart = el.selectionEnd = s + key.length + 4;
  refreshNoticePreview();
}
let previewTimer = null;
function refreshNoticePreview(){
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    const f = document.getElementById('noticePreview');
    if(f) f.srcdoc = noticeDocumentHtml(noticeFormValues(), NOTICE_SAMPLE, false);
  }, 120);
}
function noticeDesignerHtml(){
  const d = docById('legalDemandNotice');
  const t = noticeDraft();
  const pv = publishedNoticeVersion();
  const pub = noticeTemplateById(pv);
  const field = ([k, label, kind]) => kind === 'input'
    ? `<div class="form-field"><label>${label}</label><input id="nt_${k}" type="text" value="${esc(t[k] || '')}" onfocus="lastNoticeField='${k}'" oninput="refreshNoticePreview()"></div>`
    : `<div class="form-field"><label>${label}</label><textarea id="nt_${k}" rows="${kind.slice(4)}" onfocus="lastNoticeField='${k}'" oninput="refreshNoticePreview()">${esc(t[k] || '')}</textarea></div>`;
  const imageField = (k, label) => `
    <div class="form-field"><label>${label}</label>
      <input id="nt_${k}" type="hidden" value="${esc(t[k] || '')}">
      <div class="image-pick">${t[k] ? `<img src="${esc(t[k])}" alt="">` : '<span class="sub-line">None</span>'}
        <input type="file" accept="image/*" onchange="uploadNoticeImage('${k}', this)">
        ${t[k] ? `<button class="btn btn-ghost btn-sm" onclick="document.getElementById('nt_${k}').value=''; saveNoticeDraft(true)">Remove</button>` : ''}</div></div>`;
  return `
    <div class="notice-status">
      <div>${pub ? `<span class="soft-pill green">Version ${pv} published</span> <span class="sub-line">on ${fmtDate(pub.publishedAt)} by ${esc(pub.publishedBy)}</span>`
        : '<span class="soft-pill amber">Not published</span> <span class="sub-line">Legal is using the built-in design until you publish one</span>'}
        ${d && d.draft ? `<span class="sub-line"> · draft saved ${fmtRelative(d.draftSavedAt)}</span>` : ''}</div>
      <div class="btn-row" style="margin:0;">
        <button class="btn btn-ghost btn-sm" onclick="saveNoticeDraft()">Save draft</button>
        <button class="btn btn-primary btn-sm" onclick="publishNotice()">Publish</button>
      </div>
    </div>
    <div class="designer">
      <div class="panel designer-form">
        <div class="panel-head"><h2>Design</h2></div>
        <h3 class="sub-title">Header</h3>
        ${imageField('logoUrl', 'Logo')}
        ${NOTICE_TEXT_FIELDS.slice(0, 4).map(field).join('')}
        <h3 class="sub-title">Notice</h3>
        ${NOTICE_TEXT_FIELDS.slice(4, 6).map(field).join('')}
        <div class="field-chips"><span class="sub-line">Insert a fill-in field into the text you last clicked:</span>
          ${NOTICE_FIELDS.map(([k, l]) => `<button class="chip-btn" onclick="insertNoticeField('${k}')">${l}</button>`).join('')}</div>
        <label class="check-line"><input id="nt_showTable" type="checkbox" ${t.showTable ? 'checked' : ''} onchange="refreshNoticePreview()"> Show the plot details table (form, plot, area, category, size, amount, pay-by date)</label>
        ${NOTICE_TEXT_FIELDS.slice(6, 8).map(field).join('')}
      </div>
      <div class="panel designer-preview">
        <div class="panel-head"><h2>Preview</h2><span class="hint">With sample details</span></div>
        <iframe id="noticePreview" title="Demand notice preview"></iframe>
      </div>
    </div>`;
}
function saveNoticeDraft(quiet){
  const t = noticeFormValues();
  return withBusy(async () => {
    await db.collection('documents').doc('legalDemandNotice').set({
      draft: t, draftSavedAt: new Date().toISOString(), draftSavedBy: currentUser.username, publishedVersion: publishedNoticeVersion()
    });
    if(!quiet) await log('Demand notice draft saved', 'Legal demand notice design');
  });
}
function uploadNoticeImage(k, input){
  const file = input.files && input.files[0];
  if(!file) return;
  if(!/^image\//.test(file.type)){ alert('Choose an image file.'); return; }
  if(file.size > 3 * 1024 * 1024){ alert('The image is larger than 3 MB.'); return; }
  withBusy(async () => {
    const info = await uploadFile('legal/demand-notice', file);
    document.getElementById('nt_' + k).value = info.url;
    const t = noticeFormValues();
    await db.collection('documents').doc('legalDemandNotice').set({
      draft: t, draftSavedAt: new Date().toISOString(), draftSavedBy: currentUser.username, publishedVersion: publishedNoticeVersion()
    });
  });
}
function publishNotice(){
  const t = noticeFormValues();
  if(!t.councilName.trim() || !t.title.trim()){ alert('Enter the council name and the notice title.'); return; }
  const version = (Math.max(0, ...state.noticeTemplates.map(x => x.version || 0))) + 1;
  if(!confirm(`Publish this design as version ${version}? Legal will use it for every demand notice issued from now on. Notices already issued keep their design.`)) return;
  withBusy(async () => {
    const now = new Date().toISOString();
    await db.collection('noticeTemplates').doc('v' + version).set({ ...t, version, publishedAt: now, publishedBy: currentUser.username });
    await db.collection('documents').doc('legalDemandNotice').set({ draft: null, publishedVersion: version, publishedAt: now, publishedBy: currentUser.username });
    await log('Demand notice published', `Version ${version}`);
  });
}
