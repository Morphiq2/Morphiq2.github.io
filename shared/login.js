// Ndola Land Management System — login page.
// Signs the person in, then sends them to their department's page.

let recordLogin = false;   // true only for a real sign-in (not reopening the page)
let loginMessage = null;

auth.onAuthStateChanged(async (fbUser) => {
  if(!fbUser){ renderLogin(); return; }
  try{
    const ref = db.collection('users').doc(fbUser.uid);
    let snap = await ref.get();
    // First sign-in of the default IT manager: create its profile
    if(!snap.exists && fbUser.email === DEFAULT_ADMIN_EMAIL){
      await ref.set({
        username: DEFAULT_ADMIN_USERNAME, role:'it', fullName:'IT Manager', nrc:'—',
        status:'active', system:true, createdAt:new Date().toISOString()
      });
      snap = await ref.get();
    }
    if(!snap.exists){
      loginMessage = 'This account has no profile in the system. Contact IT.';
      await auth.signOut(); return;
    }
    const profile = snap.data();
    if(profile.status !== 'active'){
      loginMessage = `This account has been ${profile.status}. Contact IT.`;
      await auth.signOut(); return;
    }
    if(recordLogin){
      recordLogin = false;
      try{ await ref.update({ lastLoginAt: new Date().toISOString() }); } catch(err){ console.error(err); }
    }
    location.replace(ROOT + DEPT_META[profile.role].page);
  } catch(err){
    loginMessage = friendlyError(err);
    await auth.signOut();
  }
});

async function handleLogin(){
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const email = usernameToEmail(username);
  if(!email || !password){ showLoginError('Enter your username (e.g. name@PLANNING) and password.'); return; }
  const btn = document.getElementById('loginBtn');
  btn.disabled = true; btn.textContent = 'Signing in…';
  try{
    recordLogin = true;
    await auth.signInWithEmailAndPassword(email, password);
  } catch(err){
    const badCreds = ['auth/user-not-found','auth/invalid-credential','auth/invalid-login-credentials','auth/wrong-password','auth/invalid-email'].includes(err.code);
    if(badCreds && email === DEFAULT_ADMIN_EMAIL && password === DEFAULT_ADMIN_PASSWORD){
      // Default IT manager doesn't exist yet: create it
      try{ await auth.createUserWithEmailAndPassword(email, password); return; }
      catch(err2){
        recordLogin = false;
        showLoginError(err2.code === 'auth/email-already-in-use' ? 'Incorrect username or password.' : friendlyError(err2));
        return;
      }
    }
    recordLogin = false;
    showLoginError(badCreds ? 'Incorrect username or password.' : friendlyError(err));
  }
}

function showLoginError(text){
  const el = document.getElementById('loginError');
  el.textContent = text;
  el.hidden = false;
  const btn = document.getElementById('loginBtn');
  btn.disabled = false; btn.textContent = 'Sign in';
}

function renderLogin(){
  document.getElementById('app').innerHTML = `
    <div class="login-page">
      <div class="login-brand">
        <div class="login-map" aria-hidden="true"><div id="loginMap"></div></div>
        <div class="top"><div class="emblem">NLMS</div><span>${SYSTEM_NAME}</span></div>
        <div>
          <h1>Land records, plot sales and approvals in one place.</h1>
          <p class="tag">Planning, Legal, Finance, IT and Audit working from the same up-to-date register.</p>
        </div>
        <div class="foot">© ${new Date().getFullYear()} ${SYSTEM_NAME}</div>
      </div>
      <div class="login-form-side">
        <div class="login-card">
          <div class="login-panel">
            <h2>Sign in</h2>
            <p class="sub">Enter your credentials to access your dashboard.</p>
            <p id="loginError" class="login-error" ${loginMessage ? '' : 'hidden'}>${esc(loginMessage || '')}</p>
            <div class="form-field"><label>Username</label><input id="loginUsername" type="text" placeholder="name@DEPARTMENT" autocomplete="username" onkeydown="if(event.key==='Enter') handleLogin()"></div>
            <div class="form-field"><label>Password</label><input id="loginPassword" type="password" placeholder="••••••••" autocomplete="current-password" onkeydown="if(event.key==='Enter') handleLogin()"></div>
            <button id="loginBtn" class="btn btn-primary btn-full" onclick="handleLogin()">Sign in</button>
          </div>
        </div>
      </div>
    </div>`;
  loginMessage = null;
  showLoginMap();
}

document.getElementById('app').innerHTML = `<div class="loading-screen"></div>`;

// Satellite picture of Ndola behind the sign-in text (Esri). Nothing is shown without a key.
function showLoginMap(){
  const el = document.getElementById('loginMap');
  if(!el || typeof L === 'undefined' || !ESRI_API_KEY || ESRI_API_KEY.startsWith('PASTE_')) return;
  const m = L.map(el, { center: NDOLA_CENTER, zoom: 15, zoomControl: false, attributionControl: true,
    dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false });
  L.tileLayer('https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + encodeURIComponent(ESRI_API_KEY), { maxZoom: 19, attribution: 'Powered by Esri' }).addTo(m);
  m.attributionControl.setPrefix(false);
}
