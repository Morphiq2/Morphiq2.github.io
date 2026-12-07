// Ndola Land Management System — Firebase connection and shared settings.
// Loaded first on every page.

const firebaseConfig = {
  apiKey: "AIzaSyDY094AYc7ouwRSympqCeWywT1SCVPDgws",
  authDomain: "unihome1-3e107.firebaseapp.com",
  projectId: "unihome1-3e107",
  storageBucket: "unihome1-3e107.firebasestorage.app",
  messagingSenderId: "420673785021",
  appId: "1:420673785021:web:98b3740311f0553d617bd4",
  measurementId: "G-KQSJ8L6TW3"
};
// ---------- Satellite map (Esri) ----------
// Paste the API key from your ArcGIS Location Platform account here.
// Without a key the map still shows areas and plots, but no satellite picture.
const ESRI_API_KEY = 'AAPTaHwD85U67kyj8jnrcJ_kUXg..nZc8GPzl6fbwswJ6Ttdd3XkxZrJTE7OYQWh_bNffGqymbVauLmGoWm4G14_xu741Vx0jLPftPPERPlg-9n4gNu9SD9b27LqaTOhKAr_7rwbi_fv2ApnYWK0atsMnB1KcIi7wSHBfauYI0wzAF409mARPeIjuBSHgDOVWnnDeDhMXcbiolhHdh8S2IP0dURYCWidUybFO-3t3N3v6PMdjG1plJlae1dCpEplm-HrIiWYwiiNMIwEnr04.AT1_hg904Se5';
const NDOLA_CENTER = [-12.9587, 28.6366];   // latitude, longitude
const NDOLA_ZOOM = 13;
// The map stays inside this box around the Copperbelt Province (south-west and
// north-east corners). Areas and plots must also lie inside it. The map still opens on Ndola.
const MAP_BOUNDS = [[-14.20, 26.50], [-12.00, 29.30]];
const MAP_REGION_NAME = 'the Copperbelt';

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
// File storage is loaded only on pages that upload files (IT's Legal department page)
const storage = firebase.storage ? firebase.storage() : null;
// Keep a local copy of the data in the browser so each page opens quickly
if(db.enablePersistence) db.enablePersistence({ synchronizeTabs: true }).catch(() => {});

// Path from the current page back to the main folder (set in each HTML file)
if(typeof ROOT === 'undefined') var ROOT = '';

const SYSTEM_NAME = 'Ndola Land Management System';
const EMAIL_DOMAIN = 'ndola-lms.app';

// Default IT manager account (created automatically the first time it signs in)
const DEFAULT_ADMIN_USERNAME = 'admin@IT';
const DEFAULT_ADMIN_PASSWORD = 'Admin@123';

// "chanda@PLANNING" -> "chanda.planning@ndola-lms.app"
function usernameToEmail(username){
  const [local, dept] = username.trim().toLowerCase().split('@');
  if(!local || !dept) return null;
  return `${local}.${dept}@${EMAIL_DOMAIN}`;
}
const DEFAULT_ADMIN_EMAIL = usernameToEmail(DEFAULT_ADMIN_USERNAME);

// Departments. The key is the role saved on each user account.
const DEPT_META = {
  lands:   { label:'Planning', code:'PL', page:'planning/planningDashboard.html', desc:'Creates areas, cuts plots and sets their categories.' },
  legal:   { label:'Legal',    code:'LG', page:'legal/legalDashboard.html',    desc:'Handles applications, interviews and plot allocation.' },
  finance: { label:'Finance',  code:'FN', page:'finance/financeDashboard.html',  desc:'Verifies bank transaction IDs for all fees paid.' },
  it:      { label:'IT',       code:'IT', page:'it/itDashboard.html',       desc:'Manages user accounts and monitors the system.' },
  auditor: { label:'Auditor',  code:'AU', page:'auditor/auditorDashboard.html',  desc:'Reviews the whole process without making changes.' }
};

// Categories suggested to Planning the first time (Planning can add, rename or remove its own)
const STANDARD_CATEGORIES = [
  'Commercial – High cost', 'Commercial – Medium cost', 'Commercial – Low cost',
  'Residential – High cost', 'Residential – Medium cost', 'Residential – Low cost',
  'School', 'Church'
];

// Plot status: available -> offered (demand notice issued) -> allocated
const PLOT_STATUS = {
  available: 'Available',
  offered:   'Offered',
  allocated: 'Allocated'
};

// Stages an application moves through. "by" is the department that acts next.
const STAGES = {
  fee_check:        { label:'Application fee: awaiting Finance', short:'Fee check',          tone:'pending',   by:'finance' },
  fee_rejected:     { label:'Application fee rejected',          short:'Fee rejected',       tone:'rejected',  by:'legal' },
  interview:        { label:'Awaiting interview',                short:'Interview',          tone:'pending',   by:'legal' },
  waiting:          { label:'On the waiting list',               short:'Waiting list',       tone:'neutral',   by:null },
  failed:           { label:'Failed interview',                  short:'Failed',             tone:'rejected',  by:null },
  notice:           { label:'Demand notice issued: awaiting payment', short:'Demand notice', tone:'pending',   by:'legal' },
  notice_check:     { label:'Payment: awaiting Finance',         short:'Payment check',      tone:'pending',   by:'finance' },
  notice_rejected:  { label:'Payment rejected',                  short:'Payment rejected',   tone:'rejected',  by:'legal' },
  notice_cancelled: { label:'Demand notice cancelled',           short:'Notice cancelled',   tone:'rejected',  by:null },
  ready:            { label:'Ready to issue plot',               short:'Ready to issue',     tone:'available', by:'legal' },
  allocated:        { label:'Plot issued',                       short:'Plot issued',        tone:'sold',      by:null },
  closed:           { label:'Plot given to another applicant',   short:'Not allocated',      tone:'neutral',   by:null }
};
const CLOSED_STAGES = ['failed','notice_cancelled','allocated','closed'];

// ---------- Small helpers ----------
function esc(v){
  return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function friendlyError(err){
  const map = {
    'auth/operation-not-allowed': 'Email/Password sign-in is not enabled in the Firebase console (Authentication → Sign-in method).',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
    'auth/network-request-failed': 'Network error. Check your internet connection.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/email-already-in-use': 'That username is already taken.',
    'permission-denied': 'You do not have permission to do that. Check the Firestore security rules.'
  };
  return map[err && err.code] || (err && err.message) || 'Something went wrong.';
}
function fmtK(n){ return 'K ' + Number(n||0).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2}); }
function fmtDate(iso){
  if(!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) + ' · ' + d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
}
function fmtDay(iso){
  if(!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
}
function fmtLogTs(iso){
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'}) + ' ' + d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
}
function fmtRelative(iso){
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if(diff < 60) return 'Just now';
  if(diff < 3600) return `${Math.floor(diff/60)} min ago`;
  if(diff < 86400) return `${Math.floor(diff/3600)} hr ago`;
  if(diff < 86400*7){ const d = Math.floor(diff/86400); return d === 1 ? 'Yesterday' : `${d} days ago`; }
  return fmtDay(iso);
}

// Status badges
function plotPill(status){ return `<span class="pill ${status}">${PLOT_STATUS[status] || status}</span>`; }
function stagePill(stage){ const s = STAGES[stage]; return s ? `<span class="pill ${s.tone}">${s.short}</span>` : ''; }
function catTag(name){ return name ? `<span class="cat-tag">${esc(name)}</span>` : '<span class="cat-tag none">No category</span>'; }

// Fees are set by Legal for each area (collection areaFees, one document per area):
//   applicationFee  - non-refundable fee for applying for a plot in the area
//   categoryPrices  - fixed demand notice amount for each category, by category id
function feesForArea(areaId){ return (typeof state !== 'undefined' && state.areaFees.find(f => f.id === areaId)) || {}; }
function areaFee(areaId){
  const f = Number(feesForArea(areaId).applicationFee);
  return f > 0 ? f : null;
}
function noticeAmountFor(plot){
  const prices = feesForArea(plot.areaId).categoryPrices || {};
  const v = Number(prices[plot.categoryId]);
  return v > 0 ? v : null;
}

// Dates kept as YYYY-MM-DD
function todayStr(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function addDays(days){
  const d = new Date(); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// Sequential reference numbers (PLT-000001, FRM-000001) kept in meta/counters
async function nextNumber(field, prefix){
  const ref = db.collection('meta').doc('counters');
  const n = await db.runTransaction(async t => {
    const s = await t.get(ref);
    const v = ((s.exists && s.data()[field]) || 0) + 1;
    t.set(ref, { [field]: v }, { merge:true });
    return v;
  });
  return prefix + String(n).padStart(6,'0');
}
