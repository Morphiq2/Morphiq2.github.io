// Public plot application page.
// Shows areas open for applications and their available plots, and takes applications.
// An application goes to the online inbox (publicApplications); Legal accepts it in the
// staff system, which gives it a form number. Nothing here links to the staff system.

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const data = { rounds: [], areas: [], plots: [], fees: [], form: null };
let view = { name: 'list' };   // list | area | apply | done

// ---------- Helpers ----------
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const fmtK = n => 'K ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDay = d => d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }) : '';
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtSqm = n => Math.round(n).toLocaleString('en-GB') + ' sqm';

// A round is open until the end of its deadline day and until Legal closes it
const isOpen = r => r && !r.closedAt && r.deadline >= todayStr();
function openAreas(){
  return data.areas.filter(a => a.readyAt).map(a => {
    const r = data.rounds.filter(x => x.areaId === a.id).sort((x, y) => (y.openedAt || '').localeCompare(x.openedAt || ''))[0];
    return { area: a, round: r };
  }).filter(x => isOpen(x.round)).sort((x, y) => x.area.name.localeCompare(y.area.name));
}
const feeFor = areaId => { const f = data.fees.find(x => x.id === areaId); return f && Number(f.applicationFee) > 0 ? Number(f.applicationFee) : null; };
const plotsFor = areaId => data.plots.filter(p => p.areaId === areaId && p.status === 'available' && p.categoryId).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber));

// ---------- Loading ----------
async function load(){
  try{
    const [rounds, areas, plots, fees, formDoc] = await Promise.all([
      db.collection('rounds').get(), db.collection('areas').get(), db.collection('plots').get(),
      db.collection('areaFees').get(), db.collection('documents').doc('legalFormDesign').get()
    ]);
    // The form design IT published, or the built-in one
    const v = formDoc.exists ? formDoc.data().publishedVersion : 0;
    const t = v ? await db.collection('formTemplates').doc('v' + v).get() : null;
    data.form = normaliseDesign(t && t.exists ? t.data() : DEFAULT_FORM_DESIGN);
    const list = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
    data.rounds = list(rounds); data.areas = list(areas); data.plots = list(plots); data.fees = list(fees);
    route();
  } catch(err){
    console.error(err);
    document.getElementById('app').innerHTML = '<div class="notice error">The advertised plots could not be loaded. Please check your connection and try again.</div>';
  }
}

// ---------- Pages ----------
function route(){
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if(h[0] === 'area' && h[1]) view = { name:'area', id: h[1] };
  else if(h[0] === 'apply' && h[1]) view = { name:'apply', id: h[1] };
  else if(view.name !== 'done') view = { name:'list' };
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { if(view.name === 'done') view = { name:'list' }; route(); });

function render(){
  const app = document.getElementById('app');
  if(view.name === 'area') app.innerHTML = areaHtml(view.id);
  else if(view.name === 'apply') app.innerHTML = applyHtml(view.id);
  else if(view.name === 'done') app.innerHTML = doneHtml();
  else app.innerHTML = listHtml();
}

function listHtml(){
  const open = openAreas();
  return `
    <h1>Apply for a plot</h1>
    <p class="lead">Choose an area, then a plot. Pay the application fee at the bank before you apply.</p>
    ${open.length === 0 ? '<div class="notice">No areas are open for applications at the moment. Please check again later.</div>' : `
    <div class="list">
      ${open.map(({ area, round }) => {
        const n = plotsFor(area.id).length;
        return `<a class="row" href="#/area/${area.id}">
          <div><b>${esc(area.name)}</b><span>${n} plot${n === 1 ? '' : 's'} · closes ${fmtDay(round.deadline)}</span></div>
          <i>›</i>
        </a>`;
      }).join('')}
    </div>`}`;
}

function areaHtml(id){
  const x = openAreas().find(o => o.area.id === id);
  if(!x) return `<div class="notice">This area is not open for applications. <a href="#/">See open areas</a></div>`;
  const plots = plotsFor(id), fee = feeFor(id);
  return `
    <a class="back" href="#/">‹ Back</a>
    <h1>${esc(x.area.name)}</h1>
    <p class="lead">Closes ${fmtDay(x.round.deadline)} · Application fee ${fee !== null ? fmtK(fee) : 'to be confirmed'}</p>
    ${plots.length === 0 ? '<div class="notice">No plots are available in this area at the moment.</div>' : `
    <div class="list">
      ${plots.map(p => `<a class="row" href="#/apply/${p.id}">
        <div><b>${esc(p.plotNumber)}</b><span>${esc(p.categoryName)}${p.sizeSqm ? ` · ${fmtSqm(p.sizeSqm)}` : ''}</span></div>
        <em>Apply</em>
      </a>`).join('')}
    </div>`}`;
}

function applyHtml(plotId){
  const p = data.plots.find(x => x.id === plotId);
  const x = p && openAreas().find(o => o.area.id === p.areaId);
  if(!p || !x || p.status !== 'available') return `<div class="notice">This plot is not open for applications. <a href="#/">See open areas</a></div>`;
  const fee = feeFor(p.areaId);
  const fields = data.form.sections.flatMap(s => s.fields);
  return `
    <a class="back" href="#/area/${p.areaId}">‹ Back</a>
    <h1>Apply for ${esc(p.plotNumber)}</h1>
    <p class="lead">${esc(x.area.name)} · ${esc(p.categoryName)}${p.sizeSqm ? ` · ${fmtSqm(p.sizeSqm)}` : ''}</p>
    <form class="form" onsubmit="submitApplication(event, '${p.id}')">
      ${fields.map(f => `<label>${esc(f.label)}${f.required ? '' : ' <small>(optional)</small>'}${formInputHtml(f, 'f_')}</label>`).join('')}
      <label>Bank transaction ID <small>${fee !== null ? `(fee ${fmtK(fee)})` : ''}</small><input id="fTx" required maxlength="50" placeholder="From your bank receipt"></label>
      <label class="check"><input id="fConsent" type="checkbox" required> ${esc(data.form.declaration || 'I confirm the details above are true.')}</label>
      <button class="btn" type="submit" id="fSubmit">Submit application</button>
    </form>`;
}

let lastRef = null;
function doneHtml(){
  return `
    <section class="done">
      <div class="tick">✓</div>
      <h1>Application submitted</h1>
      <p>Your reference number</p>
      <div class="ref">${esc(lastRef)}</div>
      <p>Keep it with your bank receipt. The Council will contact you on the phone number you gave.</p>
      <a class="btn ghost" href="#/">Done</a>
    </section>`;
}

function makeRef(){
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for(let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return 'ONL-' + s;
}
async function submitApplication(ev, plotId){
  ev.preventDefault();
  const v = id => document.getElementById(id).value.trim();
  const p = data.plots.find(x => x.id === plotId);
  const x = p && openAreas().find(o => o.area.id === p.areaId);
  if(!x){ alert('Applications for this area have closed.'); return; }
  const form = readFormAnswers(data.form, 'f_');
  if(form.error){ alert(form.error); return; }
  const btn = document.getElementById('fSubmit');
  btn.disabled = true; btn.textContent = 'Submitting…';
  const ref = makeRef();
  try{
    await db.collection('publicApplications').add({
      ref, status: 'new', submittedAt: new Date().toISOString(),
      plotId: p.id, plotNumber: p.plotNumber, areaId: p.areaId, areaName: x.area.name, roundId: x.round.id,
      applicant: form.applicant, formAnswers: form.answers, formVersion: data.form.version || 0,
      feeTxId: v('fTx'), consent: document.getElementById('fConsent').checked
    });
    lastRef = ref;
    view = { name: 'done' };
    history.replaceState(null, '', '#/done');
    render(); window.scrollTo(0, 0);
  } catch(err){
    console.error(err);
    alert('Your application could not be sent. Please check your details and connection, then try again.');
    btn.disabled = false; btn.textContent = 'Submit application';
  }
}

load();
