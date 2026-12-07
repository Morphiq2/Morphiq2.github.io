// IT — Legal department documents, shown as tabs on itDepartment.html?dept=legal:
//   Application form: IT uploads the blank form; Legal downloads the latest version.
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

// ---------- Application form ----------
const FORM_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
function applicationFormTabHtml(){
  const d = docById('legalApplicationForm');
  const cur = d && d.current;
  const history = (d && d.history) || [];
  return `
    <div class="dash-grid">
      <div class="panel">
        <div class="panel-head"><h2>Current application form</h2>${cur ? `<span class="soft-pill green">Version ${cur.version}</span>` : ''}</div>
        ${cur ? `
          <div class="file-card">
            <div class="file-icon">${cur.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'DOC'}</div>
            <div style="min-width:0; flex:1;"><div class="strong-line ellipsis">${esc(cur.name)}</div>
              <div class="sub-line">${fmtBytes(cur.size)} · uploaded ${fmtDate(cur.uploadedAt)} by ${esc(cur.uploadedBy)}</div></div>
            <a class="btn btn-ghost btn-sm" href="${esc(cur.url)}" target="_blank" rel="noopener">Open</a>
          </div>
          <p class="field-hint">Legal downloads this version from each area's page.</p>`
          : '<div class="empty-note">No application form has been uploaded yet. Legal will see a download button once you upload one.</div>'}
        <h3 class="sub-title">Earlier versions</h3>
        <table class="clean-table">
          <thead><tr><th>Version</th><th>File</th><th>Size</th><th>Uploaded</th><th></th></tr></thead>
          <tbody>${history.length === 0 ? '<tr class="empty-row"><td colspan="5">No earlier versions.</td></tr>' : history.map(h => `
            <tr class="static-row"><td>${h.version}</td><td class="ellipsis" style="max-width:260px;">${esc(h.name)}</td><td>${fmtBytes(h.size)}</td>
              <td>${fmtDay(h.uploadedAt)}<div class="sub-line">${esc(h.uploadedBy)}</div></td>
              <td style="text-align:right;"><a class="btn btn-ghost btn-sm" href="${esc(h.url)}" target="_blank" rel="noopener">Open</a></td></tr>`).join('')}</tbody>
        </table>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>${cur ? 'Upload a new version' : 'Upload the form'}</h2></div>
        <div class="form-field"><label>Form file (PDF or Word)</label>
          <input id="formFile" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></div>
        <button class="btn btn-primary btn-full" onclick="uploadApplicationForm()">Upload</button>
        <p class="field-hint">Up to 15 MB. ${cur ? 'The current version moves to Earlier versions and stays available.' : ''}</p>
      </div>
    </div>`;
}
function uploadApplicationForm(){
  const input = document.getElementById('formFile');
  const file = input.files && input.files[0];
  if(!file){ alert('Choose the form file first.'); return; }
  const okType = FORM_TYPES.includes(file.type) || /\.(pdf|docx?)$/i.test(file.name);
  if(!okType){ alert('The form must be a PDF or Word file.'); return; }
  if(file.size > 15 * 1024 * 1024){ alert('The file is larger than 15 MB.'); return; }
  const d = docById('legalApplicationForm');
  const version = d && d.current ? d.current.version + 1 : 1;
  withBusy(async () => {
    const info = await uploadFile('legal/application-form', file);
    const entry = { ...info, version, uploadedAt: new Date().toISOString(), uploadedBy: currentUser.username };
    await db.collection('documents').doc('legalApplicationForm').set({
      current: entry,
      history: d && d.current ? [d.current, ...(d.history || [])] : []
    });
    await log('Application form uploaded', `Version ${version} · ${file.name}`);
    input.value = '';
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
