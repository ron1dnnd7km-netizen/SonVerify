// ====== UTILITY FUNCTIONS ======
function togglePasswordVisibility(inputId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(inputId + 'Icon');
  if (input.type === 'password') {
    input.type = 'text';
    icon.className = 'fas fa-eye-slash';
  } else {
    input.type = 'password';
    icon.className = 'fas fa-eye';
  }
}

function getServiceListHTML() {
  return '<div id="serviceListContainer" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px;"></div>';
}

function renderAllServices(searchQuery = '') {
  const container = document.getElementById('serviceListContainer');
  if (!container) return;
  
  let filteredServices = services;
  
  if (searchQuery.trim()) {
    const query = searchQuery.toLowerCase();
    filteredServices = services.filter(s => 
      (s.name || '').toLowerCase().includes(query) || 
      (s.id || '').toLowerCase().includes(query)
    );
  }
  
  if (filteredServices.length === 0) {
    container.innerHTML = '<div style="grid-column:1/-1;padding:40px;text-align:center;color:var(--text-secondary);">No services found. Try a different search.</div>';
    return;
  }
  
  container.innerHTML = filteredServices.map(s => {
    var safePrice = s.price || 0;
    return `
    <div onclick="openModalById('${s.id}')" style="padding:16px 12px;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;text-align:center;box-shadow:var(--shadow-sm);transition:all 0.2s;cursor:pointer;"
         onmouseover="this.style.boxShadow='var(--shadow-md)';this.style.transform='translateY(-3px)';this.style.backgroundColor='rgba(13,155,122,0.08)'"
         onmouseout="this.style.boxShadow='var(--shadow-sm)';this.style.transform='translateY(0)';this.style.backgroundColor='var(--bg-card)'">
      <div style="width:44px;height:44px;border-radius:10px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px;font-size:18px;background:var(--bg-primary);color:var(--text-secondary);">
        <i class="fas fa-globe"></i>
      </div>
      <div style="font-size:12px;font-weight:600;margin-bottom:6px;line-height:1.3;">${s.name}</div>
      <div style="font-size:13px;font-weight:700;color:var(--accent);">$${safePrice.toFixed(2)}</div>
    </div>
  `}).join('');
}

function getReferralCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('ref');
  if (code) {
    try { localStorage.setItem('referralCode', code); } catch (e) {}
  }
}
getReferralCodeFromUrl();

// ====== AUTH STATE ======
let currentUser = null;

function isLoggedIn() {
  return currentUser !== null;
}

function getUserEmail() {
  return currentUser ? currentUser.email : '';
}

function getStoredAuthUser() {
  for (const storageName of ['sessionStorage', 'localStorage']) {
    let storage;
    let saved = '';
    try {
      storage = window[storageName];
      saved = storage.getItem('smsvc_user') || '';
    } catch (e) { continue; }
    if (!saved) continue;

    try {
      const user = JSON.parse(saved);
      if (user && typeof user.email === 'string' && user.email.trim()) return user;
    } catch (e) {}
  }
  return null;
}

function persistAuthUser(user) {
  try {
    const target = user.rememberMe ? localStorage : sessionStorage;
    target.setItem('smsvc_user', JSON.stringify(user));
  } catch (e) {
    console.warn('[AUTH] Could not persist browser login state; continuing with server session.', e.message);
  }
}

// ====== CHECK SESSION ON LOAD ======
async function checkSession() {
  const socialEmail = new URLSearchParams(window.location.search).get('social_email');
  const savedUser = getStoredAuthUser();
  if (savedUser) {
    currentUser = savedUser;
    showApp();
    return;
  }

  try {
    const response = await fetch('/api/auth/session', { cache: 'no-store' });
    if (!response.ok) {
      showLanding();
      return;
    }

    const data = await response.json();
    if (!data || typeof data.email !== 'string' || !data.email) {
      showLanding();
      return;
    }

    currentUser = { email: data.email, rememberMe: Boolean(socialEmail) };
    persistAuthUser(currentUser);
    if (socialEmail) {
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
    showApp();
  } catch (e) {
    showLanding();
  }
}

// ====== SHOW/HIDE FUNCTIONS ======
// On the dashboard (/app) we show the login form INLINE in #authPages rather
// than redirecting away to the marketing landing page. Redirecting away was
// why visiting /app bounced the user to / and the dashboard never appeared.
// Callers that explicitly want the marketing site can still navigate to '/'
// directly (e.g. logout()).
function showLanding() {
  var authPages = document.getElementById('authPages');
  var appPages = document.getElementById('appPages');
  if (authPages && appPages) {
    // Show the inline auth view on the dashboard shell.
    authPages.style.display = 'block';
    appPages.style.display = 'none';
    if (typeof renderLogin === 'function') renderLogin();
    return;
  }
  // Fallback: if we're not on the dashboard shell, go to the marketing site.
  window.location.replace('/');
}

function showLogin() {
  document.getElementById('authPages').style.display = 'block';
  document.getElementById('appPages').style.display = 'none';
  renderLogin();
}

function showSignup() {
  document.getElementById('authPages').style.display = 'block';
  document.getElementById('appPages').style.display = 'none';
  renderSignup();
}

function showForgotPassword() {
  document.getElementById('authPages').style.display = 'block';
  document.getElementById('appPages').style.display = 'none';
  renderForgotPassword();
}

function showApp() {
  window.currentUser = currentUser;
  document.getElementById('authPages').style.display = 'none';
  document.getElementById('appPages').style.display = 'block';
  document.getElementById('userEmailDisplay').textContent = currentUser.email;
  document.getElementById('userAvatarDisplay').textContent = currentUser.email.substring(0, 2).toUpperCase();
  var bottomNav = document.getElementById('bottomNav');
  if (bottomNav) bottomNav.style.display = 'flex';
  renderSidebar();
}

function logout() {
  fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(function() {});
  currentUser = null;
  window.currentUser = null;
  try { localStorage.removeItem('smsvc_user'); } catch (e) {}
  try { sessionStorage.removeItem('smsvc_user'); } catch (e) {}
  window.location.replace('/');
}

// ====== API CALLS ======
async function apiSignup(email, password, referralCode) {
  const payload = { email, password };
  if (referralCode) payload.referral = referralCode;
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

async function apiLogin(email, password) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return await res.json();
}

async function apiForgotPassword(email) {
  const res = await fetch('/api/password-reset-link/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  return await res.json();
}

// ====== PAGE RENDERERS ======
function renderLanding() {
  const container = document.getElementById('authPages');
  container.innerHTML = `
    <!-- NAVBAR (Mobile Friendly) -->
    <nav style="position:fixed;top:0;left:0;right:0;height:60px;background:var(--bg-card);backdrop-filter:blur(16px);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;padding:0 clamp(16px, 5vw, 40px);z-index:100;box-sizing:border-box;">
      <div style="display:flex;align-items:center;gap:10px;cursor:pointer;" onclick="showLanding()">
        <div style="width:36px;height:36px;background:linear-gradient(135deg,var(--accent),#087a60);border-radius:10px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:16px;flex-shrink:0;">
          <i class="fas fa-comment-dots"></i>
        </div>
        <span style="font-weight:700;font-size:clamp(16px, 4vw, 19.36px);white-space:nowrap;">Sonverify <span style="color:var(--accent);"></span></span>
      </div>
      <div style="display:flex;gap:8px;flex-shrink:0;">
        <button class="btn btn-secondary" onclick="showLogin()" style="padding:8px 14px;font-size:13px;">Log In</button>
        <button class="btn btn-primary" onclick="showSignup()" style="padding:8px 14px;font-size:13px;">Sign Up Free</button>
      </div>
    </nav>

    <!-- HERO (Responsive Text) -->
    <section style="padding:clamp(90px, 15vw, 120px) clamp(16px, 5vw, 40px) 40px;background:linear-gradient(180deg,rgba(13,155,122,0.12),var(--bg-primary));">
      <div style="max-width:900px;margin:0 auto;text-align:center;">
        <h1 style="font-size:clamp(28px, 6vw, 42px);font-weight:800;line-height:1.1;margin-bottom:20px;">Receive SMS Online with Temporary Numbers</h1>
        <p style="font-size:clamp(14px, 2.5vw, 16px);color:var(--text-secondary);max-width:760px;margin:0 auto 18px;line-height:1.8;">When signing up for social media platforms, messaging apps, or various online services, SMS verification is often required.</p>
        <p style="font-size:clamp(14px, 2.5vw, 16px);color:var(--text-secondary);max-width:760px;margin:0 auto 32px;line-height:1.8;">If you prefer not to purchase a new SIM card every time, you can use our service. We provide temporary phone numbers that allow you to receive SMS online instantly.</p>
      </div>
    </section>

    <!-- FEATURES GRID (Auto-fits mobile) -->
    <section style="padding:0 clamp(16px, 5vw, 40px) 40px;">
      <div style="max-width:900px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit, minmax(280px, 1fr));gap:18px;">
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Global SMS Coverage</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Access numbers from over 30 countries with a pool of more than 1 million active numbers.</p>
        </div>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Loyalty Rewards Program</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Enjoy exclusive benefits and perks designed for our regular and VIP users.</p>
        </div>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Flexible Payment Methods</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Easily top up your balance using e-wallets, bank cards, or cryptocurrency.</p>
        </div>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Daily Number Refresh</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Our system is updated every day with new, clean numbers ready to use.</p>
        </div>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Affiliate Opportunities</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Invite others to join and earn rewards through our affiliate program.</p>
        </div>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:var(--shadow-sm);">
          <h3 style="font-size:16px;font-weight:700;margin-bottom:12px;">Advanced API Integration</h3>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.7;">Develop and automate your registration processes with our simple and powerful API.</p>
        </div>
      </div>
    </section>

    <!-- INFO SECTION -->
    <section style="padding:40px clamp(16px, 5vw, 40px);">
      <div style="max-width:900px;margin:0 auto;">
        <h2 style="font-size:clamp(24px, 5vw, 32px);font-weight:700;text-align:center;letter-spacing:-0.5px;margin-bottom:24px;">Why use temporary phone numbers</h2>
        <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:30px;box-shadow:var(--shadow-sm);">
          <p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin-bottom:20px;">When creating accounts, most websites require a valid mobile number, and typically only one account is allowed per number. By using temporary numbers, you can create and manage multiple accounts without limitations.</p>
          <p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin-bottom:20px;"><strong>Protect your privacy</strong><br>Your personal phone number can reveal sensitive details. Using temporary numbers helps keep your identity and information secure.</p>
          <p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin-bottom:20px;"><strong>Avoid scams and unwanted charges</strong><br>Some websites request phone numbers for downloads or access, which may lead to hidden subscriptions or spam. Temporary numbers help you avoid these risks.</p>
          <p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin-bottom:20px;"><strong>Take advantage of promotions</strong><br>Many platforms offer rewards or bonuses in exchange for phone verification. With temporary numbers, you can participate more freely without restrictions.</p>
          <p style="font-size:15px;color:var(--text-secondary);line-height:1.8;"><strong>Bypass regional restrictions</strong><br>Certain services limit access based on location. Temporary numbers from different countries allow you to register and use platforms without geographic barriers.</p>
        </div>
      </div>
    </section>

    <!-- PRODUCT LIST -->
    <section style="padding:0 clamp(16px, 5vw, 40px) 60px;">
      <div style="max-width:900px;margin:0 auto;">
        <h2 style="font-size:clamp(22px, 5vw, 28px);font-weight:700;text-align:center;letter-spacing:-1px;margin-bottom:8px;">Available Services</h2>
        <p style="font-size:14px;color:var(--text-secondary);text-align:center;margin-bottom:32px;">Search from ${services.length}+ services worldwide</p>
        
        <div style="max-width:500px;margin:0 auto 32px;position:relative;">
          <i class="fas fa-search" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--text-muted);"></i>
          <input type="text" placeholder="Search services..." oninput="renderAllServices(this.value)" 
            style="width:100%;padding:12px 16px 12px 40px;border:1px solid var(--border);border-radius:12px;font-size:14px;background:var(--bg-card);color:var(--text-primary);transition:all 0.2s;box-sizing:border-box;"
            onfocus="this.style.borderColor='var(--accent)';this.style.boxShadow='0 0 0 3px rgba(13,155,122,0.1)'"
            onblur="this.style.borderColor='var(--border)';this.style.boxShadow='none'">
        </div>
        
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px;">
          ${getServiceListHTML()}
        </div>
      </div>
    </section>

    <script>
      setTimeout(() => renderAllServices(''), 100);
    </script>

    <!-- FOOTER -->
    <footer style="padding:40px clamp(16px, 5vw, 40px);text-align:center;border-top:1px solid var(--border);margin-top:40px;">
      <p style="font-size:13px;color:var(--text-muted);">Sonverify &copy; 2025. All rights reserved.</p>
    </footer>
  `;
}

function renderLogin() {
  const container = document.getElementById('authPages');
  container.innerHTML = `
    <main class="son-auth-page">
      <section class="son-auth-card" aria-labelledby="loginTitle">
        <button type="button" class="son-auth-close" onclick="showLanding()" aria-label="Close">&times;</button>
        <aside class="son-auth-brand">
          <div class="son-auth-brand-orb"></div>
          <div class="son-auth-brand-logo"><i class="fas fa-comment-dots"></i></div>
          <h2>Welcome to<br><span>Sonverify</span></h2>
          <p>Your global digital services in one place.<br>Simple. Fast. Reliable.</p>
          <ul>
            <li><b>✓</b> Worldwide Coverage</li>
            <li><b>✓</b> Bank-Level Security</li>
            <li><b>✓</b> Instant Activation</li>
          </ul>
        </aside>
        <div class="son-auth-form-panel">
          <div class="son-auth-mobile-logo"><i class="fas fa-comment-dots"></i></div>
          <h1 id="loginTitle">Welcome back</h1>
          <p class="son-auth-subtitle">Sign in to continue to your Sonverify dashboard.</p>

          <div class="son-auth-tabs" role="tablist" aria-label="Authentication">
            <button type="button" role="tab" aria-selected="false" onclick="showSignup()">Sign Up</button>
            <button type="button" role="tab" aria-selected="true" class="active">Sign In</button>
          </div>

          <div id="googleLoginContainer" class="son-google-btn" aria-label="Continue with Google"></div>

          <div class="son-auth-divider"><span>OR</span></div>
          <div id="loginError" class="son-auth-error" role="alert"></div>

          <form onsubmit="event.preventDefault();handleLogin()">
            <div class="son-auth-field">
              <label for="loginEmail">Email</label>
              <input type="email" id="loginEmail" placeholder="you@example.com" autocomplete="email">
            </div>
            <div class="son-auth-field">
              <label for="loginPassword">Password</label>
              <div class="son-auth-input-wrap">
                <input type="password" id="loginPassword" placeholder="Enter your password" autocomplete="current-password">
                <button type="button" onclick="togglePasswordVisibility('loginPassword')" aria-label="Show password"><i class="fas fa-eye" id="loginPasswordIcon"></i></button>
              </div>
            </div>
            <div class="son-auth-row">
              <label><input type="checkbox" id="rememberMe"> <span>Remember me</span></label>
              <a href="#" onclick="event.preventDefault();showForgotPassword()">Forgot password?</a>
            </div>
            <button type="submit" class="son-auth-submit" id="loginBtn">Sign In <i class="fas fa-arrow-right"></i></button>
          </form>

          <p class="son-auth-switch">New here? <a href="#" onclick="event.preventDefault();showSignup()">Create an account</a></p>
          <p class="son-auth-security"><i class="fas fa-lock"></i> Your data is protected with bank-grade encryption.</p>
        </div>
      </section>
    </main>
  `;
  setTimeout(() => {
    document.getElementById('loginEmail')?.focus();
    setupGoogleButton('googleLoginContainer', 'loginError');
  }, 100);
}

function renderSignup() {
  const container = document.getElementById('authPages');
  container.innerHTML = `
    <main class="son-auth-page">
      <section class="son-auth-card" aria-labelledby="signupTitle">
        <button type="button" class="son-auth-close" onclick="showLanding()" aria-label="Close">&times;</button>
        <aside class="son-auth-brand">
          <div class="son-auth-brand-orb"></div>
          <div class="son-auth-brand-logo"><i class="fas fa-comment-dots"></i></div>
          <h2>Welcome to<br><span>Sonverify</span></h2>
          <p>Your global digital services in one place.<br>Simple. Fast. Reliable.</p>
          <ul>
            <li><b>✓</b> Worldwide Coverage</li>
            <li><b>✓</b> Bank-Level Security</li>
            <li><b>✓</b> Instant Activation</li>
          </ul>
        </aside>
        <div class="son-auth-form-panel">
          <div class="son-auth-mobile-logo"><i class="fas fa-comment-dots"></i></div>
          <h1 id="signupTitle">Create your account</h1>
          <p class="son-auth-subtitle">Start verifying services with Sonverify today.</p>

          <div class="son-auth-tabs" role="tablist" aria-label="Authentication">
            <button type="button" role="tab" aria-selected="true" class="active">Sign Up</button>
            <button type="button" role="tab" aria-selected="false" onclick="showLogin()">Sign In</button>
          </div>

          <div id="googleSignupContainer" class="son-google-btn" aria-label="Continue with Google"></div>

          <div class="son-auth-divider"><span>OR</span></div>
          <div id="signupError" class="son-auth-error" role="alert"></div>

          <form onsubmit="event.preventDefault();handleSignup()">
            <div class="son-auth-field">
              <label for="signupEmail">Email</label>
              <input type="email" id="signupEmail" placeholder="you@example.com" autocomplete="email">
            </div>
            <div class="son-auth-field">
              <label for="signupPassword">Password</label>
              <div class="son-auth-input-wrap">
                <input type="password" id="signupPassword" placeholder="Min 6 characters" autocomplete="new-password">
                <button type="button" onclick="togglePasswordVisibility('signupPassword')" aria-label="Show password"><i class="fas fa-eye" id="signupPasswordIcon"></i></button>
              </div>
            </div>
            <div class="son-auth-field">
              <label for="signupConfirm">Confirm password</label>
              <div class="son-auth-input-wrap">
                <input type="password" id="signupConfirm" placeholder="Re-enter password" autocomplete="new-password">
                <button type="button" onclick="togglePasswordVisibility('signupConfirm')" aria-label="Show password"><i class="fas fa-eye" id="signupConfirmIcon"></i></button>
              </div>
            </div>
            <button type="submit" class="son-auth-submit" id="signupBtn">Create Account <i class="fas fa-arrow-right"></i></button>
          </form>

          <p class="son-auth-switch">Already have an account? <a href="#" onclick="event.preventDefault();showLogin()">Sign in</a></p>
          <p class="son-auth-security"><i class="fas fa-lock"></i> Your data is protected with bank-grade encryption.</p>
        </div>
      </section>
    </main>
  `;
  setTimeout(() => {
    document.getElementById('signupEmail')?.focus();
    setupGoogleButton('googleSignupContainer', 'signupError');
  }, 100);
}

async function setupGoogleButton(containerId, errorId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const showError = (message) => {
    const errorEl = document.getElementById(errorId);
    if (errorEl) {
      errorEl.style.display = 'block';
      errorEl.textContent = message;
    }
  };

  try {
    const res = await fetch('/api/auth/social-config');
    if (!res.ok) throw new Error('Unable to load Google sign-in configuration.');
    const config = await res.json();
    if (!config.googleClientId) throw new Error('Google sign-in is not configured.');

    if (!window.google?.accounts?.oauth2) {
      await new Promise(function(resolve, reject) {
        var script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = function() { reject(new Error('Could not load Google sign-in.')); };
        document.head.appendChild(script);
      });
    }

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: config.googleClientId,
      scope: 'openid email profile',
      callback: async (response) => {
        if (response.error) {
          showError(response.error_description || 'Google sign-in was cancelled or blocked.');
          return;
        }
        try {
          const authRes = await fetch('/api/auth/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accessToken: response.access_token })
          });
          const data = await authRes.json();
          if (!authRes.ok || data.error) throw new Error(data.error || 'Google sign-in failed');
          currentUser = { email: data.email, rememberMe: true };
          persistAuthUser(currentUser);
          showApp();
        } catch (error) {
          showError(error.message);
        }
      }
    });

    container.innerHTML = '<button type="button" id="' + containerId + 'Button" class="google-popup-button">' +
      '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.28 1.51-1.13 2.78-2.4 3.64v3.01h3.87c2.27-2.09 3.55-5.17 3.55-8.89z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.87-3.01c-1.07.72-2.44 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.34v3.11A11.99 11.99 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.27 14.28A7.21 7.21 0 0 1 4.89 12c0-.79.14-1.54.38-2.28V6.61H1.34A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.34 5.39l3.93-3.11z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.34 6.61l3.93 3.11C6.22 6.86 8.87 4.75 12 4.75z"/></svg>' +
      '<span>Continue with Google</span></button>';

    document.getElementById(containerId + 'Button').addEventListener('click', function () {
      tokenClient.requestAccessToken({ prompt: 'select_account' });
    });
  } catch (error) {
    showError(error.message || 'Google sign-in is unavailable right now.');
  }
}

// ====== FORM HANDLERS ======
async function handleLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const rememberMe = document.getElementById('rememberMe').checked;
  const errorEl = document.getElementById('loginError');

  if (!email || !password) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Please fill in all fields.';
    return;
  }

  const btn = document.getElementById('loginBtn');
  btn.textContent = 'Logging in...';
  btn.disabled = true;

  try {
    const data = await apiLogin(email, password);
    if (data.error) {
      errorEl.style.display = 'block';
      errorEl.textContent = data.error;
    } else {
      currentUser = { email: data.email, rememberMe: rememberMe };
      persistAuthUser(currentUser);
      showApp();
    }
  } catch (e) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Connection error. Is the server running?';
  }

  btn.textContent = 'Log In';
  btn.disabled = false;
}

async function handleSignup() {
  const email = document.getElementById('signupEmail').value.trim();
  const password = document.getElementById('signupPassword').value;
  const confirm = document.getElementById('signupConfirm').value;
  const errorEl = document.getElementById('signupError');

  if (!email || !password || !confirm) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Please fill in all fields.';
    return;
  }
  if (password.length < 6) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Password must be at least 6 characters.';
    return;
  }
  if (password !== confirm) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Passwords do not match.';
    return;
  }

  const btn = document.getElementById('signupBtn');
  btn.textContent = 'Creating account...';
  btn.disabled = true;

  try {
    let referralCode = '';
    try { referralCode = localStorage.getItem('referralCode') || ''; } catch (e) {}
    const data = await apiSignup(email, password, referralCode);
    if (data.error) {
      errorEl.style.display = 'block';
      errorEl.textContent = data.error;
    } else {
      currentUser = { email: data.email, rememberMe: true };
      persistAuthUser(currentUser);
      try { localStorage.removeItem('referralCode'); } catch (e) {}
      showApp();
    }
  } catch (e) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Connection error. Is the server running?';
  }

  btn.textContent = 'Create Account';
  btn.disabled = false;
}

async function handleForgotPassword() {
  const email = document.getElementById('forgotEmail').value.trim();
  const errorEl = document.getElementById('forgotError');
  const successEl = document.getElementById('forgotSuccess');

  errorEl.style.display = 'none';
  successEl.style.display = 'none';

  if (!email) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Please enter your email address.';
    return;
  }

  const btn = document.getElementById('forgotBtn');
  btn.textContent = 'Sending...';
  btn.disabled = true;

  try {
    const data = await apiForgotPassword(email);
    if (data.error) {
      errorEl.style.display = 'block';
      errorEl.textContent = data.error;
    } else {
      successEl.style.display = 'block';
      successEl.textContent = 'If an account with that email exists, we\'ve sent you a password reset link.';
    }
  } catch (e) {
    errorEl.style.display = 'block';
    errorEl.textContent = 'Connection error. Is the server running?';
  }

  btn.textContent = 'Send Reset Link';
  btn.disabled = false;
}