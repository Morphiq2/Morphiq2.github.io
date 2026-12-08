// Ndola Land Management System — the application form designed by IT.
// Used by Legal's New application form, the public application page and the printed blank form.
// Needs a global esc() (from firebase.js on staff pages, apply.js on the public page).
//
// A design: { councilName, departmentLine, title, intro, declaration,
//             sections: [{ title, fields: [{ key, label, type, required, options, core }] }] }
// Field types: text, longtext, number, date, yesno, choice.
// Core fields are stored on the application's applicant (fullName, nrc, phone, address);
// fullName and nrc are always on the form. Every other answer is saved with its label in
// formAnswers, so an application shows correctly even after the design changes.

const FORM_FIELD_TYPES = {
  text: 'Short text', longtext: 'Long text', number: 'Number', date: 'Date', yesno: 'Yes or no', choice: 'Choice from a list'
};
const CORE_FIELDS = ['fullName', 'nrc', 'phone', 'address'];
const LOCKED_FIELDS = ['fullName', 'nrc'];   // always on the form and always required

const DEFAULT_FORM_DESIGN = {
  councilName: 'Ndola City Council',
  departmentLine: 'Legal Department',
  title: 'Application for a Plot',
  intro: 'The application fee is non-refundable and is paid at the bank before applying.',
  declaration: 'I declare that the details given in this application are true and correct, and I agree that Ndola City Council may use them to process this application.',
  sections: [
    { title: 'Applicant', fields: [
      { key: 'fullName', label: 'Full name', type: 'text', required: true, core: true },
      { key: 'nrc', label: 'NRC number', type: 'text', required: true, core: true },
      { key: 'phone', label: 'Phone number', type: 'text', required: true, core: true },
      { key: 'address', label: 'Address', type: 'text', required: true, core: true },
      { key: 'development', label: 'What do you plan to build?', type: 'longtext', required: true }
    ]}
  ]
};
const cloneDesign = d => JSON.parse(JSON.stringify(d));

// Makes sure a design has the fields the system relies on
function normaliseDesign(d){
  d = Object.assign(cloneDesign(DEFAULT_FORM_DESIGN), cloneDesign(d || {}));
  if(!Array.isArray(d.sections) || d.sections.length === 0) d.sections = cloneDesign(DEFAULT_FORM_DESIGN.sections);
  d.sections.forEach(s => { s.fields = Array.isArray(s.fields) ? s.fields : []; });
  const all = d.sections.flatMap(s => s.fields);
  LOCKED_FIELDS.forEach(k => {
    let f = all.find(x => x.key === k);
    if(!f){ f = cloneDesign(DEFAULT_FORM_DESIGN.sections[0].fields.find(x => x.key === k)); d.sections[0].fields.unshift(f); }
    f.required = true; f.core = true;
  });
  all.forEach(f => { if(CORE_FIELDS.includes(f.key)) f.core = true; if(!FORM_FIELD_TYPES[f.type]) f.type = 'text'; });
  return d;
}

// The input for one field. prefix makes the element ids unique per form.
function formInputHtml(f, prefix, disabled){
  const id = prefix + f.key, dis = disabled ? 'disabled' : '', req = f.required && !disabled ? 'required' : '';
  if(f.type === 'longtext') return `<textarea id="${id}" rows="2" maxlength="1000" ${req} ${dis}></textarea>`;
  if(f.type === 'yesno') return `<select id="${id}" ${req} ${dis}><option value="">Choose</option><option>Yes</option><option>No</option></select>`;
  if(f.type === 'choice') return `<select id="${id}" ${req} ${dis}><option value="">Choose</option>${(f.options || []).map(o => `<option>${esc(o)}</option>`).join('')}</select>`;
  if(f.type === 'number') return `<input id="${id}" type="number" min="0" ${req} ${dis}>`;
  if(f.type === 'date') return `<input id="${id}" type="date" ${req} ${dis}>`;
  return `<input id="${id}" type="text" maxlength="200" ${req} ${dis}>`;
}
// All the sections and fields of a design as form inputs
function formFieldsHtml(design, prefix, disabled){
  return design.sections.filter(s => s.fields.length).map(s => `
    <h3 class="af-section">${esc(s.title)}</h3>
    <div class="af-grid">${s.fields.map(f => `
      <label class="af-field ${f.type === 'longtext' ? 'wide' : ''}"><span>${esc(f.label)}${f.required ? ' <i class="af-req">*</i>' : ''}</span>${formInputHtml(f, prefix, disabled)}</label>`).join('')}
    </div>`).join('');
}
// Reads a filled form. Returns { applicant, answers } or { error }.
function readFormAnswers(design, prefix){
  const applicant = { fullName: '', nrc: '', phone: '', address: '' };
  const answers = [];
  for(const s of design.sections){
    for(const f of s.fields){
      const el = document.getElementById(prefix + f.key);
      let v = el ? String(el.value || '').trim() : '';
      if(f.required && !v) return { error: `Enter ${f.label.toLowerCase().replace(/\?$/, '')}.` };
      if(v && f.type === 'number'){
        const n = Number(v);
        if(!isFinite(n) || n < 0) return { error: `${f.label} must be a number of 0 or more.` };
        v = n;
      }
      if(CORE_FIELDS.includes(f.key)) applicant[f.key] = v;
      else if(v !== '') answers.push({ key: f.key, label: f.label, type: f.type, value: v });
    }
  }
  return { applicant, answers };
}
// Rows for the details list of an application (answers saved with their labels)
function formAnswersRows(answers){
  return (answers || []).map(a => [a.label, a.type === 'number' && /cost|amount|\(k\)/i.test(a.label) ? 'K ' + Number(a.value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(a.value)]);
}

// The blank form to print and fill in by hand
function paperFormHtml(design){
  const d = normaliseDesign(design);
  const line = '<div class="ln"></div>';
  const fieldHtml = f => {
    if(f.type === 'yesno') return `<div class="f"><span class="l">${esc(f.label)}</span><span class="boxes">☐ Yes &nbsp;&nbsp; ☐ No</span></div>`;
    if(f.type === 'choice') return `<div class="f"><span class="l">${esc(f.label)}</span><span class="boxes">${(f.options || []).map(o => `☐ ${esc(o)}`).join(' &nbsp;&nbsp; ')}</span></div>`;
    if(f.type === 'longtext') return `<div class="f col"><span class="l">${esc(f.label)}</span>${line}${line}${line}</div>`;
    return `<div class="f"><span class="l">${esc(f.label)}</span>${line}</div>`;
  };
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>
    body{font-family:Arial,Helvetica,sans-serif; color:#111; margin:40px; font-size:13.5px;}
    .top{text-align:center; border-bottom:2px solid #111; padding-bottom:12px; margin-bottom:18px;}
    h1{font-size:20px; margin:0;} .dept{font-weight:bold; margin:2px 0 0;} h2{font-size:17px; text-transform:uppercase; text-align:center; letter-spacing:.04em; margin:0 0 8px;}
    .intro{text-align:center; color:#333; margin:0 0 18px;} h3{font-size:13px; text-transform:uppercase; letter-spacing:.05em; border-bottom:1px solid #999; padding-bottom:4px; margin:22px 0 10px;}
    .f{display:flex; align-items:flex-end; gap:10px; margin:10px 0;} .f.col{flex-direction:column; align-items:stretch;} .l{white-space:nowrap; font-weight:bold;}
    .ln{flex:1; border-bottom:1px dotted #555; height:18px;} .f.col .ln{margin-top:6px;} .boxes{font-size:14px;}
    .decl{margin-top:22px; padding:12px; border:1px solid #999;} .sign{display:flex; gap:40px; margin-top:28px;} .sign .f{flex:1;}
    .office{margin-top:28px; border:1px dashed #777; padding:10px 12px; font-size:12.5px;} .office b{display:block; margin-bottom:6px;}
    @media print{ body{margin:15mm;} .noprint{display:none;} }
  </style></head><body>
    <div class="top"><h1>${esc(d.councilName)}</h1><p class="dept">${esc(d.departmentLine)}</p></div>
    <h2>${esc(d.title)}</h2>
    ${d.intro ? `<p class="intro">${esc(d.intro)}</p>` : ''}
    <h3>Plot applied for</h3>
    <div class="f"><span class="l">Plot number</span>${line}<span class="l">Area</span>${line}</div>
    ${d.sections.filter(s => s.fields.length).map(s => `<h3>${esc(s.title)}</h3>${s.fields.map(fieldHtml).join('')}`).join('')}
    <h3>Application fee</h3>
    <div class="f"><span class="l">Bank transaction ID</span>${line}</div>
    ${d.declaration ? `<div class="decl">${esc(d.declaration)}</div>` : ''}
    <div class="sign"><div class="f"><span class="l">Signature</span>${line}</div><div class="f"><span class="l">Date</span>${line}</div></div>
    <div class="office"><b>For office use</b><div class="f"><span class="l">Form number</span>${line}<span class="l">Received by</span>${line}</div></div>
    <p class="noprint" style="margin-top:24px;"><button onclick="window.print()">Print</button></p>
  </body></html>`;
}
function printPaperForm(design){
  const w = window.open('', '_blank');
  if(!w){ alert('Allow pop-ups for this site to print the form.'); return; }
  w.document.write(paperFormHtml(design));
  w.document.close();
}
