// =======================================================================
// ===== SUPPRESS NON-CRITICAL ERRORS THAT BLOCK PAYMENTS =====
// =======================================================================
(function suppressNonCriticalErrors() {
  // Suppress OneSignal errors
  window.addEventListener('unhandledrejection', function(event) {
    var reason = event.reason;
    var msg = '';
    
    if (typeof reason === 'string') {
      msg = reason;
    } else if (reason && reason.message) {
      msg = reason.message;
    } else if (reason && reason.toString) {
      msg = reason.toString();
    }
    
    // OneSignal errors - non-critical
    if (msg.indexOf('OneSignal') !== -1 || 
        msg.indexOf('app ID does not match') !== -1 ||
        msg.indexOf('onesignal') !== -1) {
      event.preventDefault();
      console.warn('[Suppressed] OneSignal:', msg);
      return;
    }
    
    // Push notification errors - non-critical
    if (msg.indexOf('push') !== -1 && msg.indexOf('permission') !== -1) {
      event.preventDefault();
      console.warn('[Suppressed] Push:', msg);
      return;
    }
    
    // Service worker errors - non-critical
    if (msg.indexOf('service-worker') !== -1 || msg.indexOf('Service Worker') !== -1) {
      event.preventDefault();
      console.warn('[Suppressed] SW:', msg);
      return;
    }
  });
  
})();

/* v2 - Ultra Complete Translation */
window.currentPage = getPageFromHash() || 'numbers';
if (!window.activeNumbers) window.activeNumbers = [];
if (!window.historyData) window.historyData = [];
if (!window.currentFilter) window.currentFilter = 'all';
if (!window.refreshInterval) window.refreshInterval = null;
if (!window.autoRefreshInterval) window.autoRefreshInterval = null;
var _isTranslating = false;

// ===== CACHING SYSTEM =====
var _balanceCache = { value: parseFloat(localStorage.getItem('cachedBalance') || 0), timestamp: 0, loading: false, revision: 0 };
var _numbersCache = { data: [], timestamp: 0, loading: false };
var _numbersSignature = ''; // fingerprint of the last rendered numbers list — used to skip redundant re-renders that cause page "jumping"
window._balanceCache = _balanceCache;
// Exposed on window so the canonical loadNumbers() in pages.js shares the same cache + signature.
window._numbersCache = _numbersCache;
window._numbersSignature = _numbersSignature;
var _historyCache = { data: [], timestamp: 0, loading: false };
var _depositHistoryCache = { data: [], timestamp: 0, loading: false };
var CACHE_TTL = 30000;

// ===== DEPOSIT PAGE SHARED STATE =====
// Declared here so every file (pages.js processDeposit, page-extra.js, etc.)
// reads a real value instead of an implicit global / ReferenceError.
var selectedDepositAmount = 0;
var selectedPaymentMethod = 'usdt';
var selectedCryptoCurrency = 'trx';

window.invalidateBalanceCache = function() {
  _balanceCache.timestamp = 0;
  _balanceCache.revision++;
};
window.invalidateNumbersCache = function() { _numbersCache.timestamp = 0; _numbersSignature = ''; };
window.invalidateHistoryCache = function() { _historyCache.timestamp = 0; };
window.invalidateDepositHistoryCache = function() { _depositHistoryCache.timestamp = 0; };

document.addEventListener('DOMContentLoaded', function() {
  initSidebar(); initNavigation(); initSearch(); initDropdowns(); initKeyboard();
  changeLanguage(currentLang); checkDepositReturn(); startIntervals(); bootSequence();
  setupTranslationObserver();
  // Bind the notification bell by JS (not inline onclick) so it works even if a
  // stale cached index.html lacks the onclick attribute. Bound again after login.
  initNotificationBell();
  if (typeof window.loadUrgentAlert === 'function') window.loadUrgentAlert();
  if (!window._alertPollStarted) {
    window._alertPollStarted = true;
    setInterval(function() { if (typeof window.loadUrgentAlert === 'function') window.loadUrgentAlert(); }, 15000);
  }
});

// Binds the bell-button click handler + prevents it being bound twice.
window.initNotificationBell = function() {
  var btn = document.getElementById('notificationBtn');
  if (!btn || btn._bellBound) return;
  btn._bellBound = true;
  btn.addEventListener('click', function(e) {
    e.preventDefault();
    if (typeof window.handleBellClick === 'function') {
      window.handleBellClick();
    } else {
      // Last resort: fetch + show a plain alert list if everything else failed.
      fetch('/api/notifications/active').then(function(r){return r.json();}).then(function(d){
        var alerts = (d && d.alerts) ? d.alerts : [];
        alert(alerts.length ? (alerts[0].title + '\n\n' + alerts[0].message) : 'No active notifications');
      }).catch(function(){ alert('Could not load notifications'); });
    }
  });
  btn.style.cursor = 'pointer';
};

function setupTranslationObserver() {
  var targets = [document.getElementById('mainContent'), document.getElementById('sidebar'), document.getElementById('appPages'), document.getElementById('authPages'), document.body].filter(Boolean);
  var observer = new MutationObserver(function(mutations) {
    if (_isTranslating) return;
    var shouldTranslate = false;
    for (var i = 0; i < mutations.length; i++) {
      if (mutations[i].type === 'characterData' && /[A-Za-z\u00c0-\u024f\u0400-\u04ff\u4e00-\u9fff]/.test(mutations[i].target.nodeValue || '')) {
        shouldTranslate = true;
        break;
      }
      if (mutations[i].type === 'attributes') {
        shouldTranslate = true;
        break;
      }
      if (mutations[i].type === 'childList' && mutations[i].addedNodes.length > 0) { 
        for (var j = 0; j < mutations[i].addedNodes.length; j++) {
          var node = mutations[i].addedNodes[j];
          if (node.nodeType === 1 && node.tagName !== 'SCRIPT' && node.tagName !== 'STYLE') {
            shouldTranslate = true;
            break;
          }
          if (node.nodeType === 3 && /[A-Za-z\u00c0-\u024f\u0400-\u04ff\u4e00-\u9fff]/.test(node.nodeValue || '')) {
            shouldTranslate = true;
            break;
          }
        }
        if (shouldTranslate) break;
      }
    }
    if (shouldTranslate) { 
      clearTimeout(window._translateTimeout); 
      window._translateTimeout = setTimeout(function() { 
        _isTranslating = true; 
        applyTranslations(); 
        _isTranslating = false; 
      }, 50);
    }
  });
  for (var i = 0; i < targets.length; i++) {
    observer.observe(targets[i], {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label', 'alt']
    });
  }
}

function initSidebar() {
  var hamburger = document.getElementById('hamburger'); var sidebar = document.getElementById('sidebar'); var overlay = document.getElementById('sidebarOverlay');
  if (!hamburger || !sidebar) return;
  if (!overlay) { overlay = document.createElement('div'); overlay.id = 'sidebarOverlay'; overlay.className = 'sidebar-overlay'; document.body.appendChild(overlay); }
  hamburger.addEventListener('click', function(e) {
    e.stopPropagation();
    if (sidebar.classList.contains('active')) { closeMobileSidebar(); } else {
      var emailEl = document.getElementById('mobileEmail'); if (emailEl && typeof getUserEmail === 'function') emailEl.textContent = getUserEmail();
      sidebar.classList.add('active'); document.body.classList.add('menu-open'); overlay.style.display = 'block'; overlay.style.pointerEvents = 'all';
      requestAnimationFrame(function() { overlay.classList.add('visible'); });
    }
  });
  overlay.addEventListener('click', closeMobileSidebar);
  var mobileLangDrop = document.getElementById('mobileLangDrop'); var mobileLangBtn = document.getElementById('mobileLangBtn');
  if (sidebar && mobileLangDrop && mobileLangBtn) { sidebar.addEventListener('click', function(e) { if (!mobileLangBtn.contains(e.target) && !mobileLangDrop.contains(e.target)) { mobileLangDrop.classList.remove('show','open','active'); mobileLangBtn.classList.remove('open'); } }); }
}

function closeMobileSidebar() {
  var sidebar = document.getElementById('sidebar'); var overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.remove('active'); document.body.classList.remove('menu-open');
  if (overlay) { overlay.classList.remove('visible','active'); overlay.style.display = 'none'; }
  var mobileLangDrop = document.getElementById('mobileLangDrop'); var mobileLangBtn = document.getElementById('mobileLangBtn');
  if (mobileLangDrop) mobileLangDrop.classList.remove('show','open','active'); if (mobileLangBtn) mobileLangBtn.classList.remove('open');
}

function setActiveNav(page) {
  // Highlight desktop nav links
  try {
    document.querySelectorAll('.nav-link').forEach(function(l) { l.classList.remove('active'); });
    var btn = document.querySelector(".nav-link[data-page='" + page + "']");
    if (btn) btn.classList.add('active');
  } catch (e) { console.warn('[nav] desktop active error:', e.message); }

  // Highlight mobile menu buttons
  try {
    document.querySelectorAll('.menu-nav-btn').forEach(function(b) { b.classList.remove('active'); });
    var mobileBtn = document.querySelector(".menu-nav-btn[data-page='" + page + "']");
    if (mobileBtn) mobileBtn.classList.add('active');
  } catch (e) { console.warn('[nav] mobile active error:', e.message); }

  // Highlight dropdown buttons (if any)
  try {
    document.querySelectorAll('.dropdown-menu button[data-page]').forEach(function(b) { b.classList.remove('active-link'); });
    var dropdownBtn = document.querySelector(".dropdown-menu button[data-page='" + page + "']");
    if (dropdownBtn) dropdownBtn.classList.add('active-link');
  } catch (e) { /* dropdown may not exist on this layout */ }

  // Highlight bottom navigation (mobile). Map app pages onto the 4 nav tabs:
  // numbers -> Home, deposit -> Wallet, history -> Transactions, settings -> Settings.
  try {
    var bottomMap = {
      'numbers': 'numbers', 'home': 'numbers',
      'getnumber': 'numbers',
      'deposit': 'deposit', 'add-funds': 'deposit',
      'history': 'history', 'transactions': 'history',
      'settings': 'settings', 'referral': 'settings'
    };
    var target = bottomMap[page] || bottomMap[window.currentPage] || 'numbers';
    document.querySelectorAll('.bottom-nav-item').forEach(function(b) { b.classList.remove('active'); });
    var bottomBtn = document.querySelector(".bottom-nav-item[data-page='" + target + "']");
    if (bottomBtn) bottomBtn.classList.add('active');
  } catch (e) { /* bottom nav may not exist yet */ }
}

function goToPage(page) {
  closeMobileSidebar(); window.scrollTo(0, 0);
  var pageMap = { 'home':'numbers', 'add-funds':'deposit' }; page = pageMap[page] || page;
  window.currentPage = page; updateHash(page);

  // Update the active state on every nav surface. Wrapped so a missing element
  // can never prevent the page from rendering.
  setActiveNav(page);

  renderMainContent();
  preLoadPageData(page);
  // Re-check for an urgent admin alert on every navigation (cheap GET).
  if (typeof loadUrgentAlert === 'function') loadUrgentAlert();
}

window.handleNav = function(page) { goToPage(page); };
window.closeSidebar = function() { closeMobileSidebar(); };
window.toggleMobileLang = function() { var b = document.getElementById('mobileLangBtn'); var d = document.getElementById('mobileLangDrop'); if (!b||!d) return; d.classList.toggle('show', !d.classList.contains('show')); b.classList.toggle('open', !b.classList.contains('open')); };

function getPageFromHash() {
  var h = window.location.hash.replace('#','').trim();
  var m = {
    'numbers':'numbers',
    'home':'numbers',
    'getnumber':'getnumber',
    'get-number':'getnumber',
    'add-funds':'deposit',
    'deposit':'deposit',
    'rent':'rent',
    'cards':'cards',
    'card':'cards',
    'esim':'esim',
    'imessage':'imessage',
    'history':'history',
    'referral':'settings',
    'settings':'settings',
    'help':'help',
    'contacts':'contacts'
  };
  return m[h] || h || 'numbers';
}
function updateHash(page) { if (window.location.hash.replace('#','') !== page) window.history.replaceState(null,'','#'+page); }
function navigateTo(page) { goToPage(page); }
function initNavigation() { document.querySelectorAll('.nav-link[data-page]').forEach(function(link) { link.addEventListener('click', function() { goToPage(this.dataset.page); }); }); }
window.addEventListener('hashchange', function() { var page = getPageFromHash(); if (page !== window.currentPage) goToPage(page); });

function preLoadPageData(page) {
  if (page === 'history') return loadUnifiedHistory();
  else if (page === 'numbers') {
    // The page is rendered by navigation before this preload runs. Do not
    // reload numbers; fetch history and deposits in the background.
    Promise.allSettled([
      (typeof loadUnifiedHistory === 'function') ? loadUnifiedHistory() : Promise.resolve(),
      (typeof loadDepositHistory === 'function') ? loadDepositHistory() : Promise.resolve()
    ]).then(function() {
      if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
        renderMainContent();
      }
    });
    return Promise.resolve();
  }
  else if (page === 'deposit') { loadBalance(); if (typeof loadDepositHistory === 'function') loadDepositHistory(); }
  else if (page === 'cards') { loadBalance(); if (typeof window.loadCardsPageData === 'function') window.loadCardsPageData(); }
  else if (page === 'esim') { loadBalance(); if (typeof window.loadEsimPageData === 'function') window.loadEsimPageData(); }
  else if (page === 'imessage') { loadBalance(); if (typeof window.loadImessagePageData === 'function') window.loadImessagePageData(); }
  else loadBalance();
  return Promise.resolve();
}

function initSearch() { var s = document.getElementById('serviceSearch'); if (s) s.addEventListener('input', function() { if (typeof renderSidebar === 'function') renderSidebar(this.value); }); }
function initDropdowns() {
  var u = document.querySelector('.user-info'); var l = document.getElementById('desktopLangBtn');
  if (u) u.addEventListener('click', function(e) { e.stopPropagation(); toggleDropdown('.user-dropdown'); });
  if (l) l.addEventListener('click', function(e) { e.stopPropagation(); toggleDropdown('#desktopLangDrop'); });
  document.addEventListener('click', function(e) { if (!e.target.closest('.user-menu')) closeDropdown('.user-dropdown'); if (!e.target.closest('.language-menu')) closeDropdown('#desktopLangDrop'); });
}
function toggleDropdown(sel) { var d = document.querySelector(sel); if (d) d.style.display = d.style.display === 'block' ? 'none' : 'block'; }
function closeDropdown(sel) { var d = document.querySelector(sel); if (d) d.style.display = 'none'; }
function initKeyboard() { document.addEventListener('keydown', function(e) { if (e.key === 'Escape') { if (typeof closeModal === 'function') closeModal(); closeDropdown('.user-dropdown'); closeDropdown('#desktopLangDrop'); closeMobileSidebar(); } }); }

// ===== TIMER UPDATER ONLY - Delegates expiration to pages.js =====
async function checkExpiredNumbers() {
  if (!window.activeNumbers || window.activeNumbers.length === 0) return;
  
  // Initialize Set if not exists (defined in pages.js)
  if (!window._expiredHandledIds) {
    window._expiredHandledIds = new Set();
  }
  
  window.activeNumbers.forEach(function(n) {
    // Skip non-waiting
    if (n.status !== 'waiting') return;
    
    // Skip if already handled
    if (n._expiredHandled) return;
    
    // Check global set
    var phone = (n.phone || '').replace(/[^\d]/g, '');
    if (window._expiredHandledIds.has(n.id) || 
        window._expiredHandledIds.has(n.provider_request_id) ||
        window._expiredHandledIds.has(phone)) {
      return;
    }
    
    // Find timer element
    var timerEl = document.getElementById('timer-active-' + n.id) ||
                  document.getElementById('timer-wait-' + n.id);
    
    if (!timerEl) return;
    
    // Read current time from display
    var timeStr = timerEl.textContent.trim();
    var parts = timeStr.split(':');
    var totalSeconds = (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
    
    // Timer expired - delegate to handleExpiredNumber (defined in pages.js)
    if (totalSeconds <= 0) {
      timerEl.textContent = '00:00';
      if (typeof window.handleExpiredNumber === 'function') {
        window.handleExpiredNumber(n);
      }
      return;
    }
    
    // Decrement and update display
    totalSeconds--;
    var newTimeStr = String(Math.floor(totalSeconds / 60)).padStart(2, '0') + ':' + 
                     String(totalSeconds % 60).padStart(2, '0');
    timerEl.textContent = newTimeStr;
  });
}

function startIntervals() {
  // Idempotent: if the timer is already running, do not start a second one.
  // A duplicate 1s timer would tick checkExpiredNumbers twice as often and
  // double the visible "jumping" of the countdown.
  if (window._intervalsStarted) return;
  window._intervalsStarted = true;
  refreshInterval = setInterval(checkExpiredNumbers, 1000);
  // Poll for urgent admin alerts every 45s so users see new broadcasts quickly.
  setInterval(function() {
    if (window.currentUser && typeof loadUrgentAlert === 'function') loadUrgentAlert();
  }, 45000);
}

// Updates the nav-bar bell badge to reflect the number of active notifications.
// Hides the badge when there are none. Called whenever alerts are fetched/dismissed.
window.updateNotifBadge = function(count) {
  var badge = document.getElementById('notifBadge');
  if (!badge) return;
  count = parseInt(count, 10) || 0;
  if (count > 0) {
    badge.textContent = count > 9 ? '9+' : String(count);
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
    badge.textContent = '0';
  }
};

// Wrapper for the bell button so it never silently fails: if viewCurrentAlert
// somehow isn't loaded yet (e.g. a script error), fall back to a fetch + a
// simple inline modal rather than doing nothing.
window.handleBellClick = function() {
  if (typeof window.viewCurrentAlert === 'function') {
    window.viewCurrentAlert();
    return;
  }
  // Fallback: build a minimal modal directly from the active-alerts endpoint.
  fetch('/api/notifications/active', { method: 'GET' })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      var alerts = (data && data.alerts) ? data.alerts : [];
      var o = document.getElementById('notifDetailOverlay');
      if (o) o.remove();
      o = document.createElement('div');
      o.id = 'notifDetailOverlay';
      o.className = 'modal-overlay show';
      o.style.zIndex = '10005';
      o.onclick = function(e) { if (e.target === o) o.remove(); };
      var body = alerts.length
        ? alerts.map(function(a, i) {
            return '<div style="border:1px solid #e5e7eb;border-radius:12px;padding:14px 16px;' + (i ? 'margin-top:10px;' : '') + '">' +
              (a.title ? '<h3 style="margin:0 0 6px;font-size:15px;font-weight:800;color:#111827;">' + a.title + '</h3>' : '') +
              (a.message ? '<p style="margin:0;font-size:13px;color:#4b5563;line-height:1.5;white-space:pre-wrap;">' + a.message + '</p>' : '') +
            '</div>';
          }).join('')
        : '<p style="text-align:center;color:#9ca3af;padding:30px 0;margin:0;">No active notifications right now.</p>';
      o.innerHTML =
        '<div class="modal" style="width:480px;max-width:92vw;max-height:85vh;overflow-y:auto;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #f3f4f6;">' +
            '<h2 style="font-size:16px;font-weight:800;margin:0;">Notifications</h2>' +
            '<button type="button" onclick="document.getElementById(\'notifDetailOverlay\').remove()" style="background:none;border:none;cursor:pointer;font-size:18px;color:#9ca3af;">&times;</button>' +
          '</div>' +
          '<div class="modal-body" style="padding:16px 20px;">' + body + '</div>' +
        '</div>';
      document.body.appendChild(o);
    })
    .catch(function() {
      if (typeof showToast === 'function') showToast('Could not load notifications', 'error');
      else alert('Could not load notifications. Please try again.');
    });
};

// Fetches the latest active urgent admin alert and renders it as a banner for
// logged-in users. Hides the banner when there is no active alert.
window.loadUrgentAlert = function() {
  if (!window.currentUser) {
    var b = document.getElementById('urgentAlertBanner');
    if (b) b.style.display = 'none';
    window.updateNotifBadge(0);
    return;
  }
  fetch('/api/notifications/active', { method: 'GET' })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      var banner = document.getElementById('urgentAlertBanner');
      if (!banner) return;
      var alerts = (data && data.alerts) ? data.alerts : [];
      if (!alerts.length) {
        banner.style.display = 'none';
        banner.innerHTML = '';
        window._lastAlertId = null;
        window._currentAlert = null;
        window._activeAlerts = [];
        window.updateNotifBadge(0);
        return;
      }
      var a = alerts[0]; // newest active alert
      // Respect a per-session dismissal (user clicked X) so polling/nav don't resurface it.
      try { if (sessionStorage.getItem('dismissedAlert_' + a.id) === '1') { window._lastAlertId = a.id; var b2 = document.getElementById('urgentAlertBanner'); if (b2) { b2.style.display = 'none'; b2.innerHTML = ''; } window.updateNotifBadge(alerts.length - 1); return; } } catch ( e) {}
      var isNew = window._lastAlertId !== a.id;
      window._lastAlertId = a.id;
      // Keep the full current alert + all active alerts so the detail modal can show them.
      window._currentAlert = a;
      window._activeAlerts = alerts;
      window.updateNotifBadge(alerts.length);
      var colors = {
        urgent:   { bg: '#fef2f2', border: '#dc2626', icon: 'fa-circle-exclamation', iconColor: '#dc2626', title: '#991b1b' },
        warning:  { bg: '#fff7ed', border: '#ea580c', icon: 'fa-triangle-exclamation', iconColor: '#ea580c', title: '#9a3412' },
        info:     { bg: '#eff6ff', border: '#2563eb', icon: 'fa-circle-info', iconColor: '#2563eb', title: '#1e40af' },
        success:  { bg: '#f0fdf4', border: '#16a34a', icon: 'fa-circle-check', iconColor: '#16a34a', title: '#166534' }
      };
      var c = colors[a.type] || colors.urgent;
      banner.style.cssText = 'display:block;background:' + c.bg + ';border-bottom:2px solid ' + c.border + ';padding:12px 16px;';
      banner.innerHTML =
        '<div style="max-width:1100px;margin:0 auto;display:flex;align-items:center;gap:12px;">' +
          '<i class="fas ' + c.icon + '" style="font-size:20px;color:' + c.iconColor + ';flex-shrink:0;"></i>' +
          '<div onclick="viewCurrentAlert()" title="Click to view full notification" style="flex:1;min-width:0;cursor:pointer;">' +
            (a.title ? '<div style="font-size:14px;font-weight:800;color:' + c.title + ';margin-bottom:2px;">' + escapeHtmlSafe(a.title) + '</div>' : '') +
            (a.message ? '<div style="font-size:13px;color:#374151;line-height:1.4;">' + escapeHtmlSafe(a.message) + '</div>' : '') +
          '</div>' +
          '<button type="button" onclick="viewCurrentAlert()" title="View notification" style="background:transparent;border:1px solid ' + c.border + ';color:' + c.iconColor + ';border-radius:8px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700;flex-shrink:0;font-family:inherit;white-space:nowrap;">View</button>' +
          '<button type="button" onclick="dismissUrgentAlert(' + a.id + ')" style="background:transparent;border:none;cursor:pointer;color:#6b7280;font-size:18px;padding:4px;flex-shrink:0;line-height:1;" aria-label="Dismiss">' +
            '<i class="fas fa-times"></i>' +
          '</button>' +
        '</div>';
      // If this is a freshly-arrived alert, also fire a toast so the user notices.
      if (isNew && typeof showToast === 'function' && a.title) {
        showToast('Urgent: ' + a.title, a.type === 'success' ? 'success' : 'info');
      }
    })
    .catch(function() { /* silent — don't spam errors if the endpoint is briefly unavailable */ });
};

// Per-user dismiss: hides the banner locally for this session (admin can still
// deactivate globally from the panel). Remembered so re-polling won't resurface it.
window.dismissUrgentAlert = function(id) {
  var banner = document.getElementById('urgentAlertBanner');
  if (banner) { banner.style.display = 'none'; banner.innerHTML = ''; }
  window._lastAlertId = id; // treat as already-seen so the 45s poll won't re-show it
  try { sessionStorage.setItem('dismissedAlert_' + id, '1'); } catch (e) {}
  // Drop the dismissed alert from the cache and refresh the bell badge count.
  if (window._activeAlerts) {
    window._activeAlerts = window._activeAlerts.filter(function(x) { return x.id !== id; });
    window._currentAlert = window._activeAlerts.length ? window._activeAlerts[0] : null;
    window.updateNotifBadge(window._activeAlerts.length);
  }
};

// Opens a detail modal showing the current (latest active) notification, and
// lists any other still-active notifications below it. Triggered by clicking
// the banner message or its "View" button. Falls back to fetching fresh data
// from the server when the cached alert is missing.
window.viewCurrentAlert = function() {
  function esc(str) { return (typeof escapeHtmlSafe === 'function') ? escapeHtmlSafe(str) : String(str || ''); }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) d = new Date(iso);
    if (isNaN(d.getTime())) return esc(iso);
    return d.toLocaleString(undefined, { year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' });
  }
  var typeMeta = {
    urgent:  { label: 'Urgent',  color: '#dc2626', bg: '#fef2f2', icon: 'fa-circle-exclamation' },
    warning: { label: 'Warning', color: '#ea580c', bg: '#fff7ed', icon: 'fa-triangle-exclamation' },
    info:    { label: 'Info',    color: '#2563eb', bg: '#eff6ff', icon: 'fa-circle-info' },
    success: { label: 'Success', color: '#16a34a', bg: '#f0fdf4', icon: 'fa-circle-check' }
  };
  function alertCard(a, isCurrent) {
    var m = typeMeta[a.type] || typeMeta.urgent;
    return '<div style="border:1px solid ' + m.color + '33;border-radius:14px;overflow:hidden;' + (isCurrent ? '' : 'margin-top:12px;') + '">' +
      '<div style="background:' + m.bg + ';padding:14px 18px;display:flex;align-items:center;gap:10px;border-bottom:1px solid ' + m.color + '22;">' +
        '<i class="fas ' + m.icon + '" style="font-size:18px;color:' + m.color + ';flex-shrink:0;"></i>' +
        '<span style="font-size:11px;font-weight:800;letter-spacing:0.5px;text-transform:uppercase;color:' + m.color + ';background:#fff;padding:2px 8px;border-radius:6px;border:1px solid ' + m.color + '33;">' + esc(m.label) + '</span>' +
        (isCurrent ? '<span style="font-size:11px;font-weight:700;color:#6b7280;margin-left:auto;">CURRENT</span>' : '') +
      '</div>' +
      '<div style="padding:18px;background:#fff;">' +
        (a.title ? '<h2 style="font-size:18px;font-weight:800;color:#111827;margin:0 0 8px 0;line-height:1.3;">' + esc(a.title) + '</h2>' : '') +
        (a.message ? '<p style="font-size:14px;color:#374151;line-height:1.65;margin:0 0 12px 0;white-space:pre-wrap;">' + esc(a.message) + '</p>' : '') +
        (a.created_at ? '<div style="font-size:12px;color:#9ca3af;display:flex;align-items:center;gap:6px;"><i class="far fa-clock"></i>' + fmtDate(a.created_at) + '</div>' : '') +
      '</div>' +
    '</div>';
  }
  function renderModal(alerts) {
    var current = (alerts && alerts.length) ? alerts[0] : null;
    var others = (alerts && alerts.length > 1) ? alerts.slice(1) : [];
    var overlay = document.getElementById('notifDetailOverlay');
    if (overlay) overlay.remove();
    overlay = document.createElement('div');
    overlay.id = 'notifDetailOverlay';
    overlay.className = 'modal-overlay show';
    overlay.style.zIndex = '10005';
    overlay.onclick = function(e) { if (e.target === overlay) overlay.remove(); };
    var bodyHTML;
    if (!current) {
      bodyHTML = '<div style="text-align:center;padding:40px 20px;">' +
        '<i class="fas fa-bell-slash" style="font-size:40px;color:#d1d5db;margin-bottom:16px;display:block;"></i>' +
        '<p style="font-size:15px;color:#6b7280;margin:0;">No active notifications right now.</p>' +
      '</div>';
    } else {
      bodyHTML = alertCard(current, true) +
        (others.length ?
          ('<div style="margin-top:20px;padding-top:16px;border-top:1px solid #f3f4f6;">' +
            '<div style="font-size:12px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">Other active notifications (' + others.length + ')</div>' +
            others.map(function(o) { return alertCard(o, false); }).join('') +
          '</div>')
        : '');
    }
    overlay.innerHTML =
      '<div class="modal" style="width:520px;max-width:92vw;max-height:85vh;overflow-y:auto;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid #f3f4f6;position:sticky;top:0;background:#fff;z-index:1;">' +
          '<h2 style="font-size:17px;font-weight:800;color:#111827;margin:0;display:flex;align-items:center;gap:10px;"><i class="fas fa-bell" style="color:var(--accent);font-size:16px;"></i>Notification</h2>' +
          '<button type="button" onclick="document.getElementById(\'notifDetailOverlay\').remove()" style="background:transparent;border:none;cursor:pointer;color:#9ca3af;font-size:20px;padding:4px;line-height:1;" aria-label="Close"><i class="fas fa-times"></i></button>' +
        '</div>' +
        '<div class="modal-body" style="padding:20px 22px;">' + bodyHTML + '</div>' +
        (current ? '<div style="padding:14px 22px;border-top:1px solid #f3f4f6;display:flex;gap:10px;justify-content:flex-end;position:sticky;bottom:0;background:#fff;">' +
          '<button type="button" onclick="dismissUrgentAlert(' + current.id + ');document.getElementById(\'notifDetailOverlay\').remove();" style="background:#fff;border:1px solid #e5e7eb;color:#6b7280;border-radius:10px;padding:9px 16px;cursor:pointer;font-size:13px;font-weight:600;font-family:inherit;">Dismiss</button>' +
          '<button type="button" onclick="document.getElementById(\'notifDetailOverlay\').remove()" style="background:var(--accent);border:none;color:#fff;border-radius:10px;padding:9px 20px;cursor:pointer;font-size:13px;font-weight:700;font-family:inherit;">Got it</button>' +
        '</div>' : '') +
      '</div>';
    document.body.appendChild(overlay);
  }
  // Use cached alerts if present; otherwise fetch fresh from the server.
  if (window._activeAlerts && window._activeAlerts.length) {
    renderModal(window._activeAlerts);
    return;
  }
  if (!window.currentUser) { renderModal([]); return; }
  fetch('/api/notifications/active', { method: 'GET' })
    .then(function(r) { return r.json(); })
    .then(function(data) { renderModal((data && data.alerts) ? data.alerts : []); })
    .catch(function() { renderModal([]); });
};

// Minimal HTML escaper for alert content (alerts come from admin, but escape anyway).
function escapeHtmlSafe(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function stopIntervals() { if (refreshInterval) clearInterval(refreshInterval); if (autoRefreshInterval) clearInterval(autoRefreshInterval); }

function formatTime(seconds) { var m = Math.floor(seconds/60); var s = seconds%60; return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0'); }

function showToast(message, type) {
  type = type || 'success'; var container = document.getElementById('toastContainer'); if (!container) return;
  var toast = document.createElement('div'); toast.className = 'toast ' + type;
  var icons = { success:'fa-check-circle', error:'fa-exclamation-circle', info:'fa-info-circle' };
  var colors = { success:'var(--accent)', error:'var(--danger)', info:'var(--info)' };
  toast.innerHTML = '<i class="fas '+(icons[type]||icons.info)+'" style="color:'+(colors[type]||colors.info)+'"></i> ' + message;
  container.appendChild(toast); setTimeout(function() { if (toast.parentNode) toast.remove(); }, 3000);
}

function updateBalanceDisplay(amount) {
  _balanceCache.value = parseFloat(amount) || 0;
  
  // Update ALL balance elements
  var selectors = ['#balanceAmount', '.balance-amount', '#depositCurrentBalance', '.nav-balance', '#navBalance'];
  selectors.forEach(function(sel) {
    document.querySelectorAll(sel).forEach(function(el) {
      el.textContent = '$' + _balanceCache.value.toFixed(2);
    });
  });
  
  // Cache to localStorage for instant display on next page load
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (email) {
    localStorage.setItem('cachedBalance', _balanceCache.value.toString());
    localStorage.setItem('cachedBalance_' + email, _balanceCache.value.toString());
  }
}

async function loadBalance(forceRefresh) {
  if (typeof getUserEmail !== 'function') return _balanceCache.value;
  var now = Date.now();
  if (!forceRefresh && _balanceCache.timestamp && (now - _balanceCache.timestamp) < CACHE_TTL) { updateBalanceDisplay(_balanceCache.value); return _balanceCache.value; }
  if (_balanceCache.loading) return new Promise(function(resolve) { var check = setInterval(function() { if (!_balanceCache.loading) { clearInterval(check); resolve(_balanceCache.value); } }, 50); });
  _balanceCache.loading = true;
  var email = getUserEmail();
  var requestRevision = _balanceCache.revision;
  if (!email) { _balanceCache.loading = false; return _balanceCache.value; }
  try {
    var r = await fetch('/api/user/' + encodeURIComponent(email));
    if (!r.ok) throw new Error('Balance request failed with status ' + r.status);
    var d = await r.json();
    if (requestRevision !== _balanceCache.revision) return _balanceCache.value;
    _balanceCache.value = d.balance;
    _balanceCache.timestamp = now;
    updateBalanceDisplay(d.balance);
    return d.balance;
  } catch(e) {
    return _balanceCache.value;
  } finally {
    _balanceCache.loading = false;
  }
}

// Render the numbers page ONLY if the data actually changed. Re-rendering on
// every poll tick rebuilds the whole list and makes the page visibly "jump".
// We compute a cheap signature of the active numbers and compare it to the
// last one we rendered; if they match, leave the DOM alone.
function _renderNumbersIfChanged() {
  if (window.currentPage !== 'numbers') return;
  var nums = window.activeNumbers || [];
  var sig = nums.map(function(n) {
    return [n.id, n.provider_request_id, n.status, n.code, n.phone, n.time_left, n.total_time].join('|');
  }).join(';;');
  if (sig === _numbersSignature) return; // unchanged — do NOT re-render
  _numbersSignature = sig;
  if (typeof renderMainContent === 'function') renderMainContent();
}
// Exposed on window so the canonical loadNumbers in pages.js can reuse it.
window._renderNumbersIfChanged = _renderNumbersIfChanged;

// NOTE: the canonical loadNumbers() lives in pages.js (it has the persistent
// expired-tracking that survives reloads). There is intentionally NO
// `async function loadNumbers()` here — having two definitions (one in app.js,
// one in pages.js) made the page "jump" because the two implementations
// disagreed on window.activeNumbers. If pages.js hasn't loaded yet, calls are
// no-ops via this stub so nothing throws.
if (typeof window.loadNumbers !== 'function') {
  window.loadNumbers = function () { return Promise.resolve(); };
}

function renderMainContent() {
  var main = document.getElementById('mainContent'); if (!main) return;
  var page = window.currentPage; var functionName = 'render' + page.charAt(0).toUpperCase() + page.slice(1) + 'Page';
  if (typeof window[functionName] === 'function') { try { window[functionName](main); } catch(error) { main.innerHTML = '<div style="padding:20px;background:#ffebee;border:2px solid red;border-radius:12px;color:#c62828;">CRASH: '+error.message+'</div>'; } }
  else { main.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle"></i><p>'+t('Page')+' "'+page+'" '+t('is missing')+'</p></div>'; }
  // Each page starts/renders active: keep every nav surface (desktop pills,
  // mobile sidebar menu, bottom nav) in sync with the current page on EVERY
  // render — not only inside goToPage(). renderMainContent() is also called
  // from cancelNumber / refreshNumber / setFilter / background data loads, and
  // without this the highlighted button can go stale after those actions.
  try { if (typeof setActiveNav === 'function') setActiveNav(page); } catch (e) { /* nav elements may be absent pre-login */ }
  if (page === 'deposit') { var el = document.getElementById('depositCurrentBalance'); if (el) el.textContent = '$' + _balanceCache.value.toFixed(2); }
  setTimeout(function() { applyTranslations(); }, 100);
}

function copyNumber(phone) { navigator.clipboard.writeText(phone.replace(/\s/g,'')).then(function() { showToast(t('Number copied to clipboard'), 'success'); }).catch(function() { showToast(t('Copy failed'), 'error'); }); }
async function cancelNumber(id) { if (!confirm(t('Are you sure you want to cancel this number?'))) return; try { var r = await fetch('/api/numbers/'+id, {method:'DELETE'}); if (!r.ok) throw new Error(); var d = await r.json(); if (d.error) { showToast(d.error, 'error'); return; } window.invalidateBalanceCache(); updateBalanceDisplay(d.balance); renderMainContent(); showToast(t('Number cancelled, balance refunded'), 'info'); } catch(e) { showToast(t('Error cancelling number'), 'error'); } }
async function refreshNumber(id) { try { var r = await fetch('/api/numbers/'+id+'/expire', {method:'POST'}); if (!r.ok) throw new Error(); renderMainContent(); showToast(t('Requesting new number...'), 'info'); } catch(e) { showToast(t('Error refreshing number'), 'error'); } }
function setFilter(filter) { window.currentFilter = filter; renderMainContent(); }
function refreshAllNumbers() { window.invalidateNumbersCache(); loadNumbers(true).then(function() { showToast(t('All numbers refreshed'), 'info'); renderMainContent(); }); }

var depositPollingInterval = null;
function checkDepositReturn() {
  var p = new URLSearchParams(window.location.search);
  var s = p.get('deposit');
  var ref = p.get('ref');
  
  if (s) window.history.replaceState({}, '', window.location.pathname);
  
  Promise.all([loadBalance(true), (typeof loadDepositHistory === 'function' ? loadDepositHistory(true) : Promise.resolve())]).then(function() {
    if (s === 'success' && ref) {
      showToast(t('Payment submitted! Checking status...'), 'info');
      startDepositPollingByRef(ref);
    } else if (s === 'cancel' || s === 'cancelled') {
      showToast(t('Payment was cancelled.'), 'error');
    } else if (s === 'failed' || s === 'declined') {
      showToast(t('Payment failed.'), 'error');
    } else {
      if (window.depositHistoryData && window.depositHistoryData.length > 0) {
        var pendingDep = window.depositHistoryData.find(function(d) { return d.status === 'pending'; });
        if (pendingDep && pendingDep.reference) {
          startDepositPollingByRef(pendingDep.reference);
        }
      }
    }
  });
}

function startDepositPollingByRef(reference) {
  if (depositPollingInterval) clearInterval(depositPollingInterval);
  
  var attempts = 0;
  var balanceRetryCount = 0;
  
  depositPollingInterval = setInterval(function() {
    attempts++;
    
    fetch('/api/deposit/status/' + reference)
      .then(function(res) {
        if (!res.ok) throw new Error('API error');
        return res.json();
      })
      .then(function(data) {
        if (data.status === 'completed') {
          showToast(t('Payment successful! Balance updated.'), 'success');
          stopDepositPolling();
          
          window.invalidateBalanceCache();
          window.invalidateDepositHistoryCache();
          balanceRetryCount = 0;
          (function keepRefreshingBalance() {
            balanceRetryCount++;
            if (balanceRetryCount > 24) return;
            setTimeout(function() {
              loadBalance(true);
              keepRefreshingBalance();
            }, 5000);
          })();
          
          if (typeof loadDepositHistory === 'function') loadDepositHistory(true);
          if (window.currentPage === 'deposit') renderMainContent();
          return;
        }
        
        if (data.status === 'failed' || data.status === 'declined' || data.status === 'cancelled') {
          var msg = data.status === 'declined' ? t('Payment was declined.') :
                    data.status === 'cancelled' ? t('Payment was cancelled.') : t('Payment failed.');
          showToast(msg, 'error');
          stopDepositPolling();
          if (typeof loadDepositHistory === 'function') loadDepositHistory(true);
          if (window.currentPage === 'deposit') renderMainContent();
          return;
        }
        
        if (attempts >= 36) {
          stopDepositPolling();
          showToast(t('Payment is still processing. It will update automatically.'), 'info');
          if (typeof startBackgroundPolling === 'function') {
            startBackgroundPolling(reference);
          }
        }
      })
      .catch(function(err) {
        console.error('Deposit status check error:', err);
        if (attempts >= 36) {
          stopDepositPolling();
          showToast(t('Could not verify payment status. Please check deposit history.'), 'error');
        }
      });
  }, 5000);
}

function stopDepositPolling() {
  if (depositPollingInterval) {
    clearInterval(depositPollingInterval);
    depositPollingInterval = null;
  }
}

window.handleLogout = function() { closeMobileSidebar(); if (typeof logout === 'function') logout(); };
window.handleDeleteAccount = function() { closeMobileSidebar(); deleteAccount(); };
function deleteAccount() { if (confirm(t('Are you sure you want to delete your account? This action cannot be undone.'))) showToast(t('Account deletion not implemented yet'), 'error'); }

// ================================================================
// ====== MEGA TRANSLATION DICTIONARY (ALL PAGES) ======
// ================================================================
var translations = {
  en: {
    'Home':'Home','History':'History','Pricing':'Pricing','Help':'Help',
    'Settings':'Settings','Contacts':'Contacts','Add Funds':'Add Funds',
    'Logout':'Logout','Delete Account':'Delete Account',
    'Menu':'Menu','Language':'Language',
    'Referral Program':'Referral Program','Help Center':'Help Center',
    'English':'English','Chinese':'中文','Russian':'Русский',
    'Search services...':'Search services...',
    'Recommended':'Recommended','Popular Services':'Popular Services',
    'Social Media':'Social Media','E-Commerce':'E-Commerce',
    'All Services':'All Services','numbers':'numbers',
    'Get Virtual Number':'Get Virtual Number',
    'Service':'Service','Select a service...':'Select a service...',
    'Country / Region':'Country / Region','Select country...':'Select country...',
    'Payment Method':'Payment Method',
    'Tether - Lowest fees':'Tether - Lowest fees',
    'Enter service name (e.g., MyApp, CustomService)':'Enter service name (e.g., MyApp, CustomService)',
    'Cancel':'Cancel','Get Number':'Get Number','Close':'Close',
    'Active':'Active','Waiting':'Waiting','Expired':'Expired',
    'Active count':'{count} active',
    'Received':'Received','Cancelled':'Cancelled','Failed':'Failed',
    'Pending':'Pending','Completed':'Completed','Timeout':'Timeout',
    'Copy':'Copy','Cancel Number':'Cancel Number',
    'Number copied to clipboard':'Number copied to clipboard',
    'Copy failed':'Copy failed',
    'Number cancelled, balance refunded':'Number cancelled, balance refunded',
    'Error cancelling number':'Error cancelling number',
    'Requesting new number...':'Requesting new number...',
    'Error refreshing number':'Error refreshing number',
    'All numbers refreshed':'All numbers refreshed',
    'Number expired':'Number expired',
    'Waiting for SMS':'Waiting for SMS','Time remaining':'Time remaining',
    'Refresh':'Refresh','Copy Number':'Copy Number',
    'No active numbers':'No active numbers',
    'Your virtual numbers will appear here':'Your virtual numbers will appear here',
    'No history yet':'No history yet',
    'Your transaction history will appear here':'Your transaction history will appear here',
    'No deposit history':'No deposit history',
    'No results found':'No results found','Loading...':'Loading...',
    'All':'All','Filter':'Filter',
    'Date':'Date','Amount':'Amount','Status':'Status',
    'Number':'Number','Country':'Country',
    'Phone':'Phone','Code':'Code','Message':'Message',
    'SMS History':'SMS History',
    'Top Up Balance':'Top Up Balance',
    'USDT':'USDT','Bank Cards':'Bank Cards','Cryptocurrency':'Cryptocurrency',
    'USDT - TRC20':'USDT - TRC20',
    'Recent Deposits':'Recent Deposits',
    'Custom amount':'Custom amount',
    'Enter amount':'Enter amount',
    'Top Up':'Top Up','Deposit':'Deposit','Pay':'Pay',
    'Current Balance':'Current Balance',
    'Select amount':'Select amount',
    'Minimum deposit':'Minimum deposit','Minimum':'Minimum',
    'Maximum deposit':'Maximum deposit','Maximum':'Maximum',
    'Deposit History':'Deposit History',
    'Payment submitted! Checking status...':'Payment submitted! Checking status...',
    'Payment successful! Balance updated.':'Payment successful! Balance updated.',
    'Payment was cancelled.':'Payment was cancelled.',
    'Payment failed or cancelled.':'Payment failed or cancelled.',
    'Payment is still processing. It will update automatically.':'Payment is still processing. It will update automatically.',
    'Recommend the service and earn money':'Recommend the service and earn money',
    'Share your referral link and earn 10% commission on every purchase':'Share your referral link and earn 10% commission on every purchase',
    'Read more...':'Read more...',
    'TOTAL COMMISSIONS':'TOTAL COMMISSIONS',
    'Lifetime earnings':'Lifetime earnings',
    'REFERRAL COUNT':'REFERRAL COUNT',
    'invited friends':'invited friends',
    'Copy referral link':'Copy referral link',
    'Referral link copied':'Referral link copied',
    'Withdraw Commissions':'Withdraw Commissions',
    'Withdrawal method':'Withdrawal method',
    'Select withdrawal method...':'Select withdrawal method...',
    'Amount (USD)':'Amount (USD)',
    'Enter withdrawal amount':'Enter withdrawal amount',
    'Minimum withdrawal':'Minimum withdrawal',
    'Request Withdrawal':'Request Withdrawal',
    'Withdrawal requested successfully':'Withdrawal requested successfully',
    'Error requesting withdrawal':'Error requesting withdrawal',
    'Referral History':'Referral History',
    'Withdrawal History':'Withdrawal History',
    'No referrals yet':'No referrals yet',
    'No withdrawals yet':'No withdrawals yet',
    'When someone signs up using your link, they will appear here':'When someone signs up using your link, they will appear here',
    'Your withdrawal history will appear here':'Your withdrawal history will appear here',
    'Commission':'Commission','User':'User',
    'Withdrawn':'Withdrawn',
    'Earn':'Earn','for each referral':'for each referral',
    'Your referral link':'Your referral link','Copy Link':'Copy Link',
    'Referral earnings':'Referral earnings','Total referrals':'Total referrals',
    'Share your link':'Share your link',
    'commission':'commission','purchase':'purchase',
    'earn 10%':'earn 10%','10% commission':'10% commission',
    'Contact Us':'Contact Us','Get in Touch':'Get in Touch',
    'Send Message':'Send Message',
    'Subject':'Subject','Your message':'Your message',
    'Name':'Name','Email':'Email','Telegram Support':'Telegram Support',
    'Message sent successfully':'Message sent successfully',
    'Error sending message':'Error sending message',
    'Type your message...':'Type your message...',
    'Enter your name':'Enter your name',
    'Enter subject':'Enter subject',
    'Enter your email':'Enter your email',
    'FAQ':'FAQ','Frequently Asked Questions':'Frequently Asked Questions',
    'How it works':'How it works','Support':'Support',
    'User Guide':'User Guide',
    'Virtual Number Service – User Guide':'Virtual Number Service – User Guide',
    'How to Use Our Service':'How to Use Our Service',
    'Service Updates':'Service Updates',
    'Join our Telegram channel for the latest service updates and notifications':'Join our Telegram channel for the latest service updates and notifications',
    'Telegram channel':'Telegram channel',
    'Purchase Not Showing?':'Purchase Not Showing?',
    'Tap Restore Purchases to retrieve your purchase':'Tap Restore Purchases to retrieve your purchase',
    'Restore Purchases':'Restore Purchases',
    'If the issue persists, contact our support team with a screenshot of your receipt or payment confirmation':'If the issue persists, contact our support team with a screenshot of your receipt or payment confirmation',
    'contact our support team with a screenshot of your receipt or payment confirmation':'contact our support team with a screenshot of your receipt or payment confirmation',
    'receipt or payment confirmation':'receipt or payment confirmation',
    'Step 1':'Step 1','Step 2':'Step 2','Step 3':'Step 3','Step 4':'Step 4',
    'Select the service you need (e.g., WhatsApp, Telegram)':'Select the service you need (e.g., WhatsApp, Telegram)',
    'Choose the country or region for your number':'Choose the country or region for your number',
    'Get a virtual number and paste it during registration':'Get a virtual number and paste it during registration',
    'The verification SMS will appear in our app':'The verification SMS will appear in our app',
    'Select a service':'Select a service',
    'Choose a country':'Choose a country',
    'Get your number':'Get your number',
    'Service Types':'Service Types',
    'Activations':'Activations',
    'Short-term numbers valid for approximately 20 minutes':'Short-term numbers valid for approximately 20 minutes',
    'approximately 20 minutes':'approximately 20 minutes',
    'SMS Not Received?':'SMS Not Received?',
    'Wait at least 3 minutes before canceling':'Wait at least 3 minutes before canceling',
    'at least 3 minutes':'at least 3 minutes',
    'Cancel to receive a refund and try a different number':'Cancel to receive a refund and try a different number',
    'receive a refund and try a different number':'receive a refund and try a different number',
    'Some services may have delays':'Some services may have delays',
    'Account Bans':'Account Bans',
    'Using virtual numbers may result in account restrictions on some platforms':'Using virtual numbers may result in account restrictions on some platforms',
    'may result in account restrictions on some platforms':'may result in account restrictions on some platforms',
    'We are not responsible for third-party account actions':'We are not responsible for third-party account actions',
    'not responsible for third-party account actions':'not responsible for third-party account actions',
    'Privacy & Security':'Privacy & Security',
    'We do not store your SMS messages':'We do not store your SMS messages',
    'do not store your SMS messages':'do not store your SMS messages',
    'All numbers are temporary and anonymous':'All numbers are temporary and anonymous',
    'temporary and anonymous':'temporary and anonymous',
    'Your personal data is protected':'Your personal data is protected',
    'personal data is protected':'personal data is protected',
    'Need Help?':'Need Help?',
    'Our support team is available 24/7':'Our support team is available 24/7',
    'available 24/7':'available 24/7',
    'Troubleshooting':'Troubleshooting',
    'If you didn\'t receive a code':'If you didn\'t receive a code',
    'Try requesting a new number':'Try requesting a new number',
    'Check if the service is available':'Check if the service is available',
    'Contact support':'Contact support',
    'No Cancellations Within 45s':'No Cancellations Within 45s',
    'Please wait at least 45 seconds before canceling to allow the system to process your request properly':'Please wait at least 45 seconds before canceling to allow the system to process your request properly',
    'wait at least 45 seconds before canceling':'wait at least 45 seconds before canceling',
    'allow the system to process your request properly':'allow the system to process your request properly',
    'If you don\'t receive an SMS within 3 minutes, you can cancel and get a refund, then try a different number':'If you don\'t receive an SMS within 3 minutes, you can cancel and get a refund, then try a different number',
    'within 3 minutes':'within 3 minutes',
    'cancel and get a refund':'cancel and get a refund',
    'try a different number':'try a different number',
    'Automatic Refunds':'Automatic Refunds',
    'If a number doesn\'t receive an SMS before it expires, you\'ll be automatically refunded':'If a number doesn\'t receive an SMS before it expires, you\'ll be automatically refunded',
    'doesn\'t receive an SMS before it expires':'doesn\'t receive an SMS before it expires',
    'you\'ll be automatically refunded':'you\'ll be automatically refunded',
    'Why use temporary phone numbers':'Why use temporary phone numbers',
    'Create multiple accounts on platforms without using your real phone number':'Create multiple accounts on platforms without using your real phone number',
    'Create multiple accounts':'Create multiple accounts',
    'without using your real phone number':'without using your real phone number',
    'Protect your privacy when signing up for new services':'Protect your privacy when signing up for new services',
    'Protect your privacy':'Protect your privacy',
    'when signing up for new services':'when signing up for new services',
    'Bypass regional restrictions and access content from anywhere':'Bypass regional restrictions and access content from anywhere',
    'Bypass regional restrictions':'Bypass regional restrictions',
    'access content from anywhere':'access content from anywhere',
    'Avoid spam and unwanted marketing messages on your personal number':'Avoid spam and unwanted marketing messages on your personal number',
    'Avoid spam':'Avoid spam',
    'unwanted marketing messages':'unwanted marketing messages',
    'on your personal number':'on your personal number',
    'No SMS received?':'No SMS received?',
    'Cancel and try another number':'Cancel and try another number',
    'Wait for the timer to expire':'Wait for the timer to expire',
    'The code will appear here automatically':'The code will appear here automatically',
    'Profile':'Profile','Referral':'Referral',
    'Save':'Save','Submit':'Submit','Update':'Update',
    'Password':'Password','Change Password':'Change Password',
    'Confirm Password':'Confirm Password',
    'Login':'Login','Sign Up':'Sign Up','Register':'Register',
    'Forgot Password?':'Forgot Password?',
    'Don\'t have an account?':'Don\'t have an account?',
    'Already have an account?':'Already have an account?',
    'Sign in':'Sign in','Create account':'Create account',
    'Logging in...':'Logging in...','Creating account...':'Creating account...',
    'Login successful':'Login successful','Registration successful':'Registration successful',
    'Invalid email or password':'Invalid email or password',
    'Passwords do not match':'Passwords do not match',
    'Account already exists':'Account already exists',
    'Reset Password':'Reset Password',
    'Welcome back':'Welcome back','Create your account':'Create your account',
    'Enter your email':'Enter your email','Enter your password':'Enter your password',
    'Remember me':'Remember me',
    'Error':'Error','Success':'Success','Info':'Info',
    'Logging out...':'Logging out...',
    'Account deletion not implemented yet':'Account deletion not implemented yet',
    'Are you sure you want to delete your account? This action cannot be undone.':'Are you sure you want to delete your account? This action cannot be undone.',
    'Are you sure you want to cancel this number?':'Are you sure you want to cancel this number?',
    'Language changed to':'Language changed to',
    'Page':'Page','is missing':'is missing',
    'or':'or','USD':'USD','per':'per',
    'available':'available','online':'online',
    'Back':'Back','Next':'Next','Continue':'Continue',
    'Show more':'Show more','Show less':'Show less',
    'View all':'View all','See all':'See all',
    'Copied!':'Copied!','Link copied':'Link copied',
    'Nothing here yet':'Nothing here yet',
    'You have no items':'You have no items',
    'Rent Number': 'Rent Number',
    'Virtual Cards': 'Virtual Cards',
    '租用号码': 'Rent Number',
    '虚拟卡': 'Virtual Cards',
    'Аренда номера': 'Rent Number',
    'Виртуальные карты': 'Virtual Cards', 
    'Start by getting a number':'Start by getting a number',
    'Get started':'Get started'
  },
  zh: {
    'Home':'首页','History':'历史记录','Pricing':'价格','Help':'帮助',
    'Settings':'设置','Contacts':'联系我们','Add Funds':'充值',
    'Logout':'退出登录','Delete Account':'删除账户',
    'Menu':'菜单','Language':'语言',
    'Referral Program':'推荐计划','Help Center':'帮助中心',
    'English':'English','Chinese':'中文','Russian':'Русский',
    'Search services...':'搜索服务...',
    'Recommended':'推荐','Popular Services':'热门服务',
    'Social Media':'社交媒体','E-Commerce':'电子商务',
    'All Services':'所有服务','numbers':'个号码',
    'Get Virtual Number':'获取虚拟号码',
    'Service':'服务','Select a service...':'选择服务...',
    'Country / Region':'国家/地区','Select country...':'选择国家...',
    'Payment Method':'支付方式',
    'Tether - Lowest fees':'泰达币 - 最低手续费',
    'Enter service name (e.g., MyApp, CustomService)':'输入服务名称（如：MyApp）',
    'Cancel':'取消','Get Number':'获取号码','Close':'关闭',
    'Active':'活跃','Waiting':'等待中','Expired':'已过期',
    'Received':'已接收','Cancelled':'已取消','Failed':'失败',
    'Pending':'处理中','Completed':'已完成','Timeout':'超时',
    'Copy':'复制','Cancel Number':'取消号码',
    'Number copied to clipboard':'号码已复制到剪贴板',
    'Copy failed':'复制失败',
    'Number cancelled, balance refunded':'号码已取消，余额已退款',
    'Error cancelling number':'取消号码时出错',
    'Requesting new number...':'正在请求新号码...',
    'Error refreshing number':'刷新号码时出错',
    'All numbers refreshed':'所有号码已刷新',
    'Number expired':'号码已过期',
    'Waiting for SMS':'等待短信','Time remaining':'剩余时间',
    'Refresh':'刷新','Copy Number':'复制号码',
    'No active numbers':'暂无活跃号码',
    'Your virtual numbers will appear here':'您的虚拟号码将显示在这里',
    'No history yet':'暂无历史记录',
    'Your transaction history will appear here':'您的交易历史将显示在这里',
    'No deposit history':'暂无充值记录',
    'No results found':'未找到结果','Loading...':'加载中...',
    'All':'全部','Filter':'筛选',
    'Date':'日期','Amount':'金额','Status':'状态',
    'Number':'号码','Country':'国家',
    'Phone':'电话','Code':'验证码','Message':'消息',
    'SMS History':'短信历史',
    'Top Up Balance':'充值余额',
    'USDT':'USDT','Bank Cards':'银行卡','Cryptocurrency':'加密货币',
    'USDT - TRC20':'USDT - TRC20',
    'Recent Deposits':'最近充值',
    'Custom amount':'自定义金额',
    'Enter amount':'输入金额',
    'Top Up':'充值','Deposit':'充值','Pay':'支付',
    'Current Balance':'当前余额',
    'Select amount':'选择金额',
    'Minimum deposit':'最低充值','Minimum':'最低',
    'Maximum deposit':'最高充值','Maximum':'最高',
    'Deposit History':'充值记录',
    'Payment submitted! Checking status...':'支付已提交！正在检查状态...',
    'Payment successful! Balance updated.':'支付成功！余额已更新。',
    'Payment was cancelled.':'支付已取消。',
    'Payment failed or cancelled.':'支付失败或已取消。',
    'Payment is still processing. It will update automatically.':'支付仍在处理中，将自动更新。',
    'Recommend the service and earn money':'推荐服务赚取佣金',
    'Share your referral link and earn 10% commission on every purchase':'分享您的推荐链接，每笔购买可赚取10%佣金',
    'Read more...':'阅读更多...',
    'TOTAL COMMISSIONS':'总佣金',
    'Lifetime earnings':'终身收益',
    'REFERRAL COUNT':'邀请人数',
    'invited friends':'位好友',
    'Copy referral link':'复制推荐链接',
    'Referral link copied':'推荐链接已复制',
    'Withdraw Commissions':'提现佣金',
    'Withdrawal method':'提现方式',
    'Select withdrawal method...':'选择提现方式...',
    'Amount (USD)':'金额（美元）',
    'Enter withdrawal amount':'输入提现金额',
    'Minimum withdrawal':'最低提现',
    'Request Withdrawal':'申请提现',
    'Withdrawal requested successfully':'提现申请已提交',
    'Error requesting withdrawal':'提现申请失败',
    'Referral History':'推荐记录',
    'Withdrawal History':'提现记录',
    'No referrals yet':'暂无推荐记录',
    'No withdrawals yet':'暂无提现记录',
    'When someone signs up using your link, they will appear here':'当有人通过您的链接注册时，将显示在这里',
    'Your withdrawal history will appear here':'您的提现记录将显示在这里',
    'Commission':'佣金','User':'用户',
    'Withdrawn':'已提现',
    'Earn':'赚取','for each referral':'每个推荐',
    'Your referral link':'您的推荐链接','Copy Link':'复制链接',
    'Referral earnings':'推荐收益','Total referrals':'总推荐数',
    'Share your link':'分享您的链接',
    'commission':'佣金','purchase':'购买',
    'earn 10%':'赚取10%','10% commission':'10%佣金',
    'Contact Us':'联系我们','Get in Touch':'联系我们',
    'Send Message':'发送消息',
    'Subject':'主题','Your message':'您的消息',
    'Name':'姓名','Email':'邮箱',
    'Message sent successfully':'消息发送成功',
    'Error sending message':'消息发送失败',
    'Wallet':'钱包','Transactions':'交易',
    'Dark Mode':'深色模式','Light Mode':'浅色模式'
  },
  ru: {
    'Home':'Главная','History':'История','Pricing':'Цены','Help':'Помощь',
    'Settings':'Настройки','Contacts':'Контакты','Add Funds':'Пополнить',
    'Logout':'Выйти','Delete Account':'Удалить аккаунт',
    'Menu':'Меню','Language':'Язык',
    'Referral Program':'Реферальная программа','Help Center':'Центр помощи',
    'English':'English','Chinese':'中文','Russian':'Русский',
    'Search services...':'Поиск сервисов...',
    'Recommended':'Рекомендуемые','Popular Services':'Популярные',
    'Social Media':'Соц. сети','E-Commerce':'Интернет-магазины',
    'All Services':'Все сервисы','numbers':'номеров',
    'Get Virtual Number':'Получить номер',
    'Service':'Сервис','Select a service...':'Выберите сервис...',
    'Country / Region':'Страна / Регион','Select country...':'Выберите страну...',
    'Payment Method':'Способ оплаты',
    'Tether - Lowest fees':'Tether - Низкие комиссии',
    'Enter service name (e.g., MyApp, CustomService)':'Введите название (напр., MyApp)',
    'Cancel':'Отмена','Get Number':'Получить номер','Close':'Закрыть',
    'Active':'Активен','Waiting':'Ожидание','Expired':'Истек',
    'Received':'Получен','Cancelled':'Отменен','Failed':'Ошибка',
    'Pending':'Ожидает','Completed':'Завершен','Timeout':'Таймаут',
    'Copy':'Копировать','Cancel Number':'Отменить номер',
    'Number copied to clipboard':'Номер скопирован',
    'Copy failed':'Ошибка копирования',
    'Number cancelled, balance refunded':'Номер отменен, баланс возвращен',
    'Error cancelling number':'Ошибка отмены',
    'Requesting new number...':'Запрос нового номера...',
    'Error refreshing number':'Ошибка обновления',
    'All numbers refreshed':'Все номера обновлены',
    'Number expired':'Номер истек',
    'Waiting for SMS':'Ожидание SMS','Time remaining':'Осталось',
    'Refresh':'Обновить','Copy Number':'Копировать номер',
    'No active numbers':'Нет активных номеров',
    'Your virtual numbers will appear here':'Ваши номера появятся здесь',
    'No history yet':'Истории пока нет',
    'Your transaction history will appear here':'История появится здесь',
    'No deposit history':'Нет истории пополнений',
    'No results found':'Ничего не найдено','Loading...':'Загрузка...',
    'All':'Все','Filter':'Фильтр',
    'Date':'Дата','Amount':'Сумма','Status':'Статус',
    'Number':'Номер','Country':'Страна',
    'Phone':'Телефон','Code':'Код','Message':'Сообщение',
    'SMS History':'История SMS',
    'Top Up Balance':'Пополнить баланс',
    'USDT':'USDT','Bank Cards':'Банковские карты','Cryptocurrency':'Криптовалюта',
    'USDT - TRC20':'USDT - TRC20',
    'Recent Deposits':'Последние пополнения',
    'Custom amount':'Другая сумма',
    'Enter amount':'Введите сумму',
    'Top Up':'Пополнить','Deposit':'Пополнить','Pay':'Оплатить',
    'Current Balance':'Текущий баланс',
    'Select amount':'Выберите сумму',
    'Minimum deposit':'Мин. пополнение','Minimum':'Минимум',
    'Maximum deposit':'Макс. пополнение','Maximum':'Максимум',
    'Deposit History':'История пополнений',
    'Payment submitted! Checking status...':'Платеж отправлен! Проверка...',
    'Payment successful! Balance updated.':'Платеж успешен! Баланс обновлен.',
    'Payment was cancelled.':'Платеж отменен.',
    'Payment failed or cancelled.':'Платеж не удался или отменен.',
    'Payment is still processing. It will update automatically.':'Платеж обрабатывается. Обновится автоматически.',
    'Recommend the service and earn money':'Рекомендуйте сервис и зарабатывайте',
    'Share your referral link and earn 10% commission on every purchase':'Поделитесь реферальной ссылкой и получайте 10% с каждой покупки',
    'Read more...':'Подробнее...',
    'TOTAL COMMISSIONS':'ВСЕГО КОМИССИЙ',
    'Lifetime earnings':'За все время',
    'REFERRAL COUNT':'КОЛИЧЕСТВО РЕФЕРАЛОВ',
    'invited friends':'друзей приглашено',
    'Copy referral link':'Копировать реферальную ссылку',
    'Referral link copied':'Реферальная ссылка скопирована',
    'Withdraw Commissions':'Вывод комиссий',
    'Withdrawal method':'Способ вывода',
    'Select withdrawal method...':'Выберите способ вывода...',
    'Amount (USD)':'Сумма (USD)',
    'Enter withdrawal amount':'Введите сумму вывода',
    'Minimum withdrawal':'Мин. вывод',
    'Request Withdrawal':'Запросить вывод',
    'Withdrawal requested successfully':'Запрос на вывод отправлен',
    'Error requesting withdrawal':'Ошибка запроса вывода',
    'Referral History':'История рефералов',
    'Withdrawal History':'История выводов',
    'No referrals yet':'Рефералов пока нет',
    'No withdrawals yet':'Выводов пока нет',
    'When someone signs up using your link, they will appear here':'Когда кто-то зарегистрируется по вашей ссылке, он появится здесь',
    'Your withdrawal history will appear here':'История выводов появится здесь',
    'Commission':'Комиссия','User':'Пользователь',
    'Withdrawn':'Выведено',
    'Earn':'Зарабатывайте','for each referral':'за каждого реферала',
    'Your referral link':'Ваша реф. ссылка','Copy Link':'Копировать ссылку',
    'Referral earnings':'Реф. заработок','Total referrals':'Всего рефералов',
    'Share your link':'Поделитесь ссылкой',
    'commission':'комиссия','purchase':'покупка',
    'earn 10%':'зарабатывайте 10%','10% commission':'10% комиссия',
    'Contact Us':'Связаться с нами','Get in Touch':'Связаться с нами',
    'Send Message':'Отправить сообщение',
    'Subject':'Тема','Your message':'Ваше сообщение',
    'Name':'Имя','Email':'Email',
    'Message sent successfully':'Сообщение отправлено',
    'Error sending message':'Не удалось отправить сообщение',
    'Wallet':'Кошелек','Transactions':'Транзакции',
    'Dark Mode':'Темный режим','Light Mode':'Светлый режим'
  }
};

var currentLang = localStorage.getItem('language') || 'en';
var langData = { en:{flag:'🇬🇧',label:'English'}, zh:{flag:'🇨🇳',label:'中文'}, ru:{flag:'🇷🇺',label:'Русский'} };
var appOriginalTitle = document.title;
var appDescriptionMeta = document.querySelector('meta[name="description"]');
var appOriginalDescription = appDescriptionMeta ? appDescriptionMeta.content : '';

function t(key) { return (translations[currentLang] && translations[currentLang][key]) || key; }

function changeLanguage(lang) {
  if (!langData[lang]) lang = 'en';
  var info = langData[lang];
  var dFlag = document.getElementById('desktopLangFlag'); if (dFlag) dFlag.textContent = info.flag;
  var mFlag = document.getElementById('mobileLangFlag'); if (mFlag) mFlag.textContent = info.flag;
  closeDropdown('#desktopLangDrop');
  var mld = document.getElementById('mobileLangDrop'); if (mld) mld.classList.remove('show','open','active');
  var mlb = document.getElementById('mobileLangBtn'); if (mlb) mlb.classList.remove('open');
  currentLang = lang;
  localStorage.setItem('language', lang);
  var pageScrollX = window.scrollX;
  var pageScrollY = window.scrollY;
  _isTranslating = true;
  try {
    applyTranslations();
  } finally {
    _isTranslating = false;
  }
  closeMobileSidebar();
  requestAnimationFrame(function() { window.scrollTo(pageScrollX, pageScrollY); });
}

function applyTranslations() {
  var tr = translations[currentLang];
  if (!tr) return;
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : (currentLang === 'ru' ? 'ru' : 'en');
  document.title = translateText(appOriginalTitle, tr);
  if (appDescriptionMeta) appDescriptionMeta.content = translateText(appOriginalDescription, tr);
  document.querySelectorAll('[data-i18n]').forEach(function(el) {
    var k = el.getAttribute('data-i18n');
    var translated = tr[k] !== undefined ? tr[k] : (translations.en[k] !== undefined ? translations.en[k] : k);
    if (el.textContent !== translated) el.textContent = translated;
  });
  [['data-i18n-placeholder','placeholder'],['data-i18n-title','title'],['data-i18n-aria-label','aria-label'],['data-i18n-alt','alt']].forEach(function(pair) {
    document.querySelectorAll('[' + pair[0] + ']').forEach(function(el) {
      var k = el.getAttribute(pair[0]);
      var translated = tr[k] !== undefined ? tr[k] : k;
      if (el.getAttribute(pair[1]) !== translated) el.setAttribute(pair[1], translated);
    });
  });
  document.querySelectorAll('select option:not([data-i18n])').forEach(function(opt) {
    translateElementValue(opt, 'textContent', opt.textContent, tr, function(value) {
      opt.textContent = value;
    });
  });
  var attrI18nKeys = {
    'aria-label': 'data-i18n-aria-label',
    title: 'data-i18n-title',
    placeholder: 'data-i18n-placeholder',
    alt: 'data-i18n-alt'
  };
  ['aria-label','title','placeholder','alt'].forEach(function(attr) {
    document.querySelectorAll('[' + attr + ']').forEach(function(el) {
      if (el.hasAttribute('data-notranslate')) return;
      if (el.hasAttribute(attrI18nKeys[attr])) return;
      translateElementValue(el, attr, el.getAttribute(attr), tr, function(value) {
        el.setAttribute(attr, value);
      });
    });
  });
  ultraScanTextNodes(tr);
}

function ultraScanTextNodes(tr) {
  var root = document.documentElement;
  var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: function(node) {
      var parent = node.parentNode;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest && parent.closest('[data-notranslate], script, style, noscript')) return NodeFilter.FILTER_REJECT;
      var tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
      if (parent.hasAttribute && parent.hasAttribute('data-i18n')) return NodeFilter.FILTER_REJECT;
      if (!node.textContent || !node.textContent.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var nodes = [];
  var node;
  while (node = walker.nextNode()) nodes.push(node);
  nodes.forEach(function(textNode) {
    translateElementValue(textNode, 'textContent', textNode.textContent, tr, function(value) {
      textNode.textContent = value;
    });
  });
}

async function bootSequence() {
  if (typeof showApp === 'function') {
    var orig = showApp;
    showApp = async function() {
      await orig();
      window.currentPage = getPageFromHash() || 'numbers';
      // Make sure the nav button for the active page is highlighted on first load.
      setActiveNav(window.currentPage);
      renderMainContent();
      preLoadPageData(window.currentPage);
      // Fetch + show any active urgent admin alert right after login.
      if (typeof loadUrgentAlert === 'function') loadUrgentAlert();
    };
  }
  if (typeof checkSession === 'function') checkSession();
  initTheme();
}

function initTheme() {
  var isDark = localStorage.getItem('darkMode') === 'true';
  if (isDark) applyDarkMode();
  updateThemeButton();
}

function toggleTheme() {
  var isDark = localStorage.getItem('darkMode') === 'true';
  if (isDark) {
    localStorage.setItem('darkMode', 'false');
    removeDarkMode();
  } else {
    localStorage.setItem('darkMode', 'true');
    applyDarkMode();
  }
  updateThemeButton();
}

function applyDarkMode() {
  document.documentElement.setAttribute('data-theme', 'dark');
}

function removeDarkMode() {
  document.documentElement.removeAttribute('data-theme');
}

function updateThemeButton() {
  var isDark = localStorage.getItem('darkMode') === 'true';
  var btn = document.getElementById('themeToggle');
  var label = document.getElementById('themeLabel');
  var mobileBtn = document.getElementById('mobileThemeBtn');
  var mobileLabel = document.getElementById('mobileThemeLabel');
  
  if (btn && label) {
    var icon = btn.querySelector('i');
    if (isDark) {
      if (icon) icon.className = 'fas fa-sun';
      label.textContent = 'Light Mode';
    } else {
      if (icon) icon.className = 'fas fa-moon';
      label.textContent = 'Dark Mode';
    }
  }
  
  if (mobileBtn && mobileLabel) {
    var mobileIcon = mobileBtn.querySelector('i');
    if (isDark) {
      if (mobileIcon) mobileIcon.className = 'fas fa-sun';
      mobileLabel.textContent = 'Light Mode';
    } else {
      if (mobileIcon) mobileIcon.className = 'fas fa-moon';
      mobileLabel.textContent = 'Dark Mode';
    }
  }
}

// Extra Chinese shared-page translations.
Object.assign(translations.zh, {
  'Help Center':'帮助中心','General Questions':'常见问题','Virtual Numbers':'虚拟号码','Rent Numbers':'租用号码','eSIM Services':'eSIM 服务','Virtual Cards':'虚拟卡','About Us':'关于我们','Terms of Service':'服务条款','Refund Policy':'退款政策','Privacy Policy':'隐私政策','Contact Us':'联系我们','Search for a question...':'搜索问题...','All categories':'全部分类','All Categories':'全部分类','Back':'返回','Last updated: December 2026':'最后更新：2026年12月','Close':'关闭','Send Message':'发送消息','Your name':'您的姓名','Your email':'您的邮箱','Subject':'主题','Message':'留言','What is this about?':'这是关于什么？','Write your message here...':'在这里填写您的消息...','Send message':'发送消息','Google':'谷歌','Apple':'苹果','Telegram':'电报','OR':'或','Welcome back':'欢迎回来','Create account':'创建账户','Remember me':'记住我','Forgot password?':'忘记密码？','Log in':'登录','Log In':'登录','Sign Up':'注册','Sign in to your account':'登录您的账户','Create a password':'创建密码','Confirm Password':'确认密码','Name':'姓名','Email':'邮箱','Password':'密码','you@example.com':'you@example.com','Send reset link':'发送重置链接','Reset your password':'重置密码','Send us a message and we\'ll get back to you.':'发送消息给我们，我们会尽快回复您。','Message sent successfully':'消息发送成功','Error sending message':'消息发送失败'
});
// Extra Russian shared-page translations.
Object.assign(translations.ru, {
  'Help Center':'Центр помощи','General Questions':'Общие вопросы','Virtual Numbers':'Виртуальные номера','Rent Numbers':'Аренда номеров','eSIM Services':'Сервисы eSIM','Virtual Cards':'Виртуальные карты','About Us':'О нас','Terms of Service':'Условия обслуживания','Refund Policy':'Политика возврата','Privacy Policy':'Политика конфиденциальности','Contact Us':'Связаться с нами','Search for a question...':'Поиск по вопросам...','All categories':'Все категории','All Categories':'Все категории','Back':'Назад','Last updated: December 2026':'Последнее обновление: декабрь 2026','Close':'Закрыть','Send Message':'Отправить сообщение','Your name':'Ваше имя','Your email':'Ваш e-mail','Subject':'Тема','Message':'Сообщение','What is this about?':'Тема обращения','Write your message here...':'Напишите сообщение здесь...','Send message':'Отправить сообщение','Google':'Google','Apple':'Apple','Telegram':'Telegram','OR':'ИЛИ','Welcome back':'С возвращением','Create account':'Создать аккаунт','Remember me':'Запомнить меня','Forgot password?':'Забыли пароль?','Log in':'Войти','Log In':'Войти','Sign Up':'Регистрация','Sign in to your account':'Войдите в аккаунт','Create a password':'Создайте пароль','Confirm Password':'Подтверждение пароля','Name':'Имя','Email':'Электронная почта','Password':'Пароль','you@example.com':'you@example.com','Send reset link':'Отправить ссылку','Reset your password':'Сбросьте пароль','Send us a message and we\'ll get back to you.':'Отправьте нам сообщение — мы скоро ответим.','Message sent successfully':'Сообщение отправлено','Error sending message':'Не удалось отправить сообщение'
});

Object.assign(translations.zh, {
  'Welcome to':'欢迎来到','Your global digital services in one place.':'一站式畅享全球数字服务。',
  'Sonverify — Virtual Phone Numbers & SMS Verification':'Sonverify — 虚拟电话号码与短信验证',
  'Get temporary and rental virtual phone numbers for SMS verification. Fast, private, affordable. WhatsApp, Telegram, Facebook and 100+ services.':'获取用于短信验证的临时及租用虚拟号码。快速、私密、实惠，支持 WhatsApp、Telegram、Facebook 等 100 多项服务。',
  'Account service is temporarily unavailable. Please try again later.':'账户服务暂时不可用，请稍后重试。',
  'Unable to create account right now. Please try again.':'暂时无法创建账户，请重试。',
  'Unable to sign in right now. Please try again.':'暂时无法登录，请重试。',
  'Email already registered':'该邮箱已注册','Invalid email or password':'邮箱或密码错误',
  'This account has no password set':'此账户尚未设置密码','All fields are required':'请填写所有必填项',
  'Please enter a valid email address':'请输入有效的电子邮箱地址',
  'Simple. Fast. Reliable.':'简单、快速、可靠。','Worldwide Coverage':'全球覆盖',
  'Bank-Level Security':'银行级安全','Instant Activation':'即时启用',
  'Sign in to continue to your Sonverify dashboard.':'登录以继续使用 Sonverify 控制面板。',
  'Sign In':'登录','Sign Up':'注册','Continue with Google':'使用 Google 继续',
  'Show password':'显示密码','New here?':'新用户？','Create an account':'创建账户',
  'Your data is protected with bank-grade encryption.':'您的数据受到银行级加密保护。',
  'Enter your password':'输入密码','Forgot password?':'忘记密码？',
  'View notifications':'查看通知','Search services...':'搜索服务...'
});
Object.assign(translations.ru, {
  'Welcome to':'Добро пожаловать в','Your global digital services in one place.':'Все цифровые услуги по всему миру в одном месте.',
  'Sonverify — Virtual Phone Numbers & SMS Verification':'Sonverify — виртуальные номера и SMS-проверка',
  'Get temporary and rental virtual phone numbers for SMS verification. Fast, private, affordable. WhatsApp, Telegram, Facebook and 100+ services.':'Получайте временные и арендуемые виртуальные номера для SMS-проверки. Быстро, конфиденциально и доступно: WhatsApp, Telegram, Facebook и ещё 100+ сервисов.',
  'Account service is temporarily unavailable. Please try again later.':'Сервис аккаунтов временно недоступен. Повторите попытку позже.',
  'Unable to create account right now. Please try again.':'Не удалось создать аккаунт. Повторите попытку.',
  'Unable to sign in right now. Please try again.':'Не удалось войти. Повторите попытку.',
  'Email already registered':'Этот адрес электронной почты уже зарегистрирован','Invalid email or password':'Неверный адрес электронной почты или пароль',
  'This account has no password set':'Для этого аккаунта не задан пароль','All fields are required':'Заполните все обязательные поля',
  'Please enter a valid email address':'Введите корректный адрес электронной почты',
  'Simple. Fast. Reliable.':'Просто. Быстро. Надёжно.','Worldwide Coverage':'Весь мир',
  'Bank-Level Security':'Банковский уровень защиты','Instant Activation':'Мгновенная активация',
  'Sign in to continue to your Sonverify dashboard.':'Войдите, чтобы перейти в панель Sonverify.',
  'Sign In':'Войти','Sign Up':'Регистрация','Continue with Google':'Продолжить с Google',
  'Show password':'Показать пароль','New here?':'Впервые у нас?','Create an account':'Создать аккаунт',
  'Your data is protected with bank-grade encryption.':'Ваши данные защищены банковским шифрованием.',
  'Enter your password':'Введите пароль','Forgot password?':'Забыли пароль?',
  'View notifications':'Просмотреть уведомления','Search services...':'Поиск сервисов...'
});
Object.assign(translations.zh, {
  'Account deletion not implemented yet':'账户删除功能尚未实现',
  'All your transactions in one place':'查看所有交易记录',
  'Are you sure you want to cancel this number?':'确定要取消此号码吗？',
  'Are you sure you want to delete your account? This action cannot be undone.':'确定要删除账户吗？此操作无法撤销。',
  'Buy Number':'购买号码','Coming Soon':'即将推出',
  'Could not verify payment status. Please check deposit history.':'无法验证付款状态，请查看充值记录。',
  'Current balance':'当前余额','Dollar Card':'美元卡','Get Card':'获取卡片',
  'Get a Virtual':'获取虚拟','Gift Cards':'礼品卡','Got it':'知道了',
  'No recent activity yet':'暂无近期活动','Number Purchase':'号码购买','Page':'页面',
  'Active count':'{count} 个活跃号码','Active Numbers':'活跃号码',
  'Automatic Refunds':'自动退款','Browse Services Below':'浏览下方服务',
  'No Cancellations Within 45s':'45秒内不可取消',
  'No active numbers yet. Buy one from below.':'暂无已激活的号码，请在下方购买。',
  'Orders cannot be canceled within 45 seconds after a number is purchased.':'购买号码后的45秒内不能取消订单。',
  'SMS Not Received?':'未收到短信？',
  'Try removing the country code from the number and attempt again.':'尝试去掉号码中的国家/地区代码，然后重试。',
  'Funds are automatically refunded if the number expires without receiving a code.':'如果号码过期前仍未收到验证码，款项将自动退还。',
  'Why use temporary phone numbers':'为什么要使用临时电话号码',
  'When creating accounts, most websites require a valid mobile number. Temporary numbers let you create and manage multiple accounts without limitations.':'创建账户时，大多数网站都要求有效的手机号码。临时号码让您可以不受限制地创建和管理多个账户。',
  'Protect your privacy':'保护您的隐私',
  'Your personal phone number can reveal sensitive details. Using temporary numbers helps keep your identity secure.':'您的个人电话号码可能会泄露敏感信息。使用临时号码有助于保护您的身份。',
  'Bypass regional restrictions':'绕过地区限制',
  'Temporary numbers from different countries allow you to register on platforms without geographic barriers.':'来自不同国家的临时号码可帮助您注册平台，不受地域限制。',
  'Get Virtual Number':'获取虚拟号码',
  'Payment failed.':'支付失败。','Payment was declined.':'支付被拒绝。',
  'Pick a service below to receive your verification code.':'选择下方服务以接收验证码。',
  'Quick Services':'快捷服务','Rent Number':'租用号码','Search country...':'搜索国家...',
  'See All':'查看全部','Shop, pay and subscribe worldwide with ease.':'轻松在全球购物、付款和订阅。',
  "This service is on the way. We're putting the finishing touches on it — please check back soon.":'该服务即将上线。我们正在进行最后完善，请稍后再来查看。',
  'USD Wallet':'美元钱包','View Wallet':'查看钱包','Virtual Card':'虚拟卡',
  'Wallet Funded':'钱包已充值','Withdraw':'提现','eSIM':'eSIM',
  'eSIM & iMessage Numbers':'eSIM 和 iMessage 号码','eSIM Numbers':'eSIM 号码',
  'iMessage':'iMessage','iMessage Numbers':'iMessage 号码','is missing':'缺失'
});
Object.assign(translations.ru, {
  'Account deletion not implemented yet':'Удаление аккаунта пока не реализовано',
  'All your transactions in one place':'Все ваши транзакции в одном месте',
  'Are you sure you want to cancel this number?':'Вы действительно хотите отменить этот номер?',
  'Are you sure you want to delete your account? This action cannot be undone.':'Удалить аккаунт? Это действие нельзя отменить.',
  'Buy Number':'Купить номер','Coming Soon':'Скоро',
  'Could not verify payment status. Please check deposit history.':'Не удалось проверить статус платежа. Проверьте историю пополнений.',
  'Current balance':'Текущий баланс','Dollar Card':'Долларовая карта','Get Card':'Получить карту',
  'Get a Virtual':'Получить виртуальную','Gift Cards':'Подарочные карты','Got it':'Понятно',
  'No recent activity yet':'Недавних операций пока нет','Number Purchase':'Покупка номера','Page':'Страница',
  'Active count':'Активных номеров: {count}','Active Numbers':'Активные номера',
  'Automatic Refunds':'Автоматический возврат','Browse Services Below':'Смотреть услуги ниже',
  'No Cancellations Within 45s':'Отмена невозможна в течение 45 секунд',
  'No active numbers yet. Buy one from below.':'Активных номеров пока нет. Выберите номер ниже.',
  'Orders cannot be canceled within 45 seconds after a number is purchased.':'Номер нельзя отменить в течение 45 секунд после покупки.',
  'SMS Not Received?':'Не получили SMS?',
  'Try removing the country code from the number and attempt again.':'Удалите код страны из номера и попробуйте снова.',
  'Funds are automatically refunded if the number expires without receiving a code.':'Если срок действия номера истечет без получения кода, средства будут возвращены автоматически.',
  'Why use temporary phone numbers':'Зачем использовать временные номера',
  'When creating accounts, most websites require a valid mobile number. Temporary numbers let you create and manage multiple accounts without limitations.':'Для регистрации на большинстве сайтов нужен действующий номер телефона. Временные номера позволяют создавать и использовать несколько аккаунтов без ограничений.',
  'Protect your privacy':'Защитите свою конфиденциальность',
  'Your personal phone number can reveal sensitive details. Using temporary numbers helps keep your identity secure.':'Личный номер телефона может раскрыть важные сведения. Временные номера помогают защитить вашу личность.',
  'Bypass regional restrictions':'Обход региональных ограничений',
  'Temporary numbers from different countries allow you to register on platforms without geographic barriers.':'Номера из разных стран позволяют регистрироваться на платформах без географических ограничений.',
  'Payment failed.':'Платеж не выполнен.','Payment was declined.':'Платеж отклонен.',
  'Pick a service below to receive your verification code.':'Выберите сервис ниже, чтобы получить код подтверждения.',
  'Quick Services':'Быстрые услуги','Rent Number':'Арендовать номер','Search country...':'Поиск по странам...',
  'See All':'Посмотреть все','Shop, pay and subscribe worldwide with ease.':'Покупайте, оплачивайте и оформляйте подписки по всему миру.',
  "This service is on the way. We're putting the finishing touches on it — please check back soon.":'Сервис скоро появится. Мы завершаем последние приготовления — загляните позже.',
  'USD Wallet':'USD-кошелек','View Wallet':'Открыть кошелек','Virtual Card':'Виртуальная карта',
  'Wallet Funded':'Кошелек пополнен','Withdraw':'Вывести средства','eSIM':'eSIM',
  'eSIM & iMessage Numbers':'Номера eSIM и iMessage','eSIM Numbers':'Номера eSIM',
  'iMessage':'iMessage','iMessage Numbers':'Номера iMessage','is missing':'Отсутствует'
});

Object.assign(translations.zh, {
  'Virtual Number Service – User Guide':'虚拟号码服务 — 使用指南',
  'Stay updated by joining our Telegram Channel for the latest announcements, updates, and support.':'加入我们的 Telegram 频道，获取最新公告、更新和支持。',
  'Join Telegram Channel':'加入 Telegram 频道',
  'If your purchased activations are not credited to your balance after payment, simply tap the "Restore Purchases" button in the app. If the issue continues, please contact support and provide a screenshot from your App Store or purchase history, or proof of payment from your bank for quick assistance.':'如果付款后购买的号码未计入余额，请在应用中点击“恢复购买”。如果问题仍未解决，请联系支持团队，并提供 App Store 或购买记录的截图，或银行付款凭证，以便我们尽快协助。',
  'Our service is simple and easy to use. First, order a number by selecting the service you need (for example, Tinder, WhatsApp, or any supported platform) and choose your preferred country. Once the number is issued, copy it and paste it into the registration form of the selected service. When the verification SMS is sent, it will appear directly in the app. You can then copy the confirmation code and complete your registration.':'我们的服务简单易用。首先，选择所需服务（例如 Tinder、WhatsApp 或其他支持的平台）并选择国家/地区来购买号码。号码分配后，将其复制并粘贴到所选服务的注册表单中。验证短信发送后会直接显示在应用中。复制验证码即可完成注册。',
  'If you experience issues receiving SMS, wait at least 3 minutes and then cancel the activation. Your balance will be refunded automatically, and you can try purchasing another number. There are several factors that may affect message delivery. For better success rates, use a VPN or proxy that matches the country of the selected number, ensure you choose SMS verification instead of voice calls, and for some services like WhatsApp, reinstalling the app may help.':'如果没有收到短信，请至少等待 3 分钟后再取消激活。余额将自动退还，您可以尝试购买其他号码。多种因素可能影响短信送达。为提高成功率，请使用与所选号码国家/地区相符的 VPN 或代理，选择短信验证而非语音通话；对于 WhatsApp 等服务，重新安装应用也可能有帮助。',
  'In case your registered account gets banned, it is recommended to use mobile proxies that match the geolocation of the purchased number or a mobile user agent. Please note that we only provide virtual numbers and do not control or manage account registrations. We advise users to follow best practices and research methods to avoid account restrictions.':'如果注册的账户被封禁，建议使用与购买号码地理位置相符的移动代理或移动用户代理。请注意，我们只提供虚拟号码，不控制或管理账户注册。建议您遵循最佳实践并了解相关方法，以避免账户受限。',
  'Your privacy and security are important to us. Each number is assigned exclusively to one user during its usage period. SMS messages received are not shared or reused for the same service, ensuring that no one else can access your verification codes or accounts.':'您的隐私和安全对我们至关重要。每个号码在使用期内仅分配给一位用户。收到的短信不会被共享或在同一服务中重复使用，以确保其他人无法访问您的验证码或账户。',
  'If you need further assistance, our support team is available to help. Please provide detailed information and screenshots when reporting any issues to ensure a faster resolution.':'如需进一步帮助，我们的支持团队随时为您提供协助。报告问题时请提供详细信息和截图，以便更快解决。',
  'Get a dedicated number for extended use':'获取可长期使用的专属号码',
  'Rental Configuration':'租用设置','Unlimited SMS':'无限短信','Dedicated Number':'专属号码','Auto-Extend':'自动续租',
  'Country':'国家/地区','Duration':'租期','1 Month':'1 个月','2 Months':'2 个月','3 Months':'3 个月','5 Months':'5 个月','12 Months':'12 个月',
  'Checking availability...':'正在检查可用性...','Not available for this country.':'该国家/地区暂不可用。',
  'Using estimated pricing.':'当前显示的是预估价格。','Total:':'总计：','Rent Now':'立即租用',
  'Free cancellation within 20 minutes if no SMS received.':'如果未收到短信，可在 20 分钟内免费取消。',
  'Your Rentals':'我的租用号码','Refresh':'刷新','No rentals yet':'暂无租用号码',
  'Rented:':'租用时间：','left':'剩余','Ends:':'结束日期：','Expiry unavailable':'无法获取到期时间',
  'No messages yet':'暂无消息','message':'条消息','messages':'条消息','available':'可用',
  'My Cards':'我的卡片','Manage your virtual and gift cards':'管理您的虚拟卡和礼品卡',
  'Virtual Cards':'虚拟卡','Gift Cards':'礼品卡','No Virtual Card':'暂无虚拟卡',
  'Tap the button below to purchase a virtual card':'点击下方按钮购买虚拟卡','New Virtual Card':'新建虚拟卡',
  'Balance':'余额','Card Holder':'持卡人','Expires':'有效期至','FROZEN':'已冻结','Unfreeze':'解冻','Freeze':'冻结',
  'Details':'详情','Card Number':'卡号','CVV':'安全码','Type':'类型','Tap to flip back':'点击翻转卡片',
  'Top Up':'充值','Copy':'复制','Share':'分享','Tap card to flip':'点击卡片翻面','Add Another Card':'添加另一张卡',
  'Card Type':'卡片类型','Recipient':'收件人','Select gift card type':'选择礼品卡类型','Recipient Email':'收件人邮箱',
  'Card Amount':'卡片金额','Select to continue':'选择后继续','Send Gift Card':'发送礼品卡','Fill in email & amount':'填写邮箱和金额',
  'Instant data eSIMs for travel — activate in minutes, no physical SIM required.':'适合旅行使用的高速流量 eSIM — 几分钟内即可激活，无需实体 SIM 卡。',
  'Loading your eSIMs...':'正在加载您的 eSIM...',
  'Available eSIM Plans':'可用 eSIM 套餐','Get eSIM':'获取 eSIM','Your Active eSIMs':'已启用的 eSIM','Status:':'状态：','Remove':'移除',
  'Get a dedicated Apple ID or phone number with iMessage activated for verification.':'获取已启用 iMessage 的专属 Apple ID 或电话号码，用于验证。',
  'Loading your iMessage accounts...':'正在加载您的 iMessage 账户...',
  'Available iMessage Accounts':'可用的 iMessage 账户','Apple ID iMessage':'已启用 iMessage 的 Apple ID',
  'Dedicated Apple ID with iMessage activated':'已启用 iMessage 的专属 Apple ID',
  'US iMessage Number':'美国 iMessage 号码','US phone number with iMessage & FaceTime':'支持 iMessage 和 FaceTime 的美国电话号码',
  'UK iMessage Number':'英国 iMessage 号码','UK phone number with iMessage enabled':'已启用 iMessage 的英国电话号码',
  'Your iMessage Accounts':'您的 iMessage 账户','Purchase':'购买',
  'Search by type, amount, status, date...':'按类型、金额、状态或日期搜索...',
  'All':'全部','Rent':'租用','Deposits':'充值','Withdrawals':'提现','Cards':'卡片','Loading history...':'正在加载历史记录...',
  'Get in Touch':'联系我们','Telegram':'Telegram','Email':'邮箱',
  'Recommend the service and earn money':'推荐服务赚取奖励',
  'Share your referral link with friends and earn 10% of every purchase they make.':'与朋友分享您的推荐链接，即可从他们的每笔消费中赚取 10%。',
  'Share your referral link with friends and earn 10% of every purchase made by users who sign up through your link. There is no limit to how much you can earn.':'与朋友分享推荐链接，即可从通过该链接注册用户的每笔消费中赚取 10%，奖励金额没有上限。',
  'The bonus is automatically added to your balance. Share your referral link on social media, chat, or email to grow your earnings. You can withdraw your commissions anytime via Crypto.':'奖励会自动存入余额。通过社交媒体、聊天或电子邮件分享推荐链接，增加收入。您可以随时通过加密货币提取佣金。',
  'Read more...':'展开阅读...','Read less...':'收起...',
  'Total Commissions':'佣金总额','Lifetime earnings':'累计收入','Referral Count':'推荐人数','Total friends invited':'邀请好友总数',
  'Your REF code':'您的推荐码','Copy referral link':'复制推荐链接','Withdraw Commissions':'提取佣金',
  'Withdrawal Method':'提现方式','Select method...':'选择方式...','Crypto (USDT, BTC, ETH)':'加密货币（USDT、BTC、ETH）',
  'Withdraw ($)':'提现金额（美元）','Wallet Address':'钱包地址','Enter your wallet address':'输入您的钱包地址',
  'Request Withdrawal':'申请提现','Referral History':'推荐记录','Withdrawal History':'提现记录',
  'No referrals yet':'暂无推荐记录','No withdrawals yet':'暂无提现记录','Loading...':'正在加载...',
  'Top Up By':'充值方式：','Top Up By USDT-TRC20':'通过 USDT-TRC20 充值',
  '5-10 min confirmation':'预计 5–10 分钟确认','1-5 min confirmation':'预计 1–5 分钟确认',
  '5-30 min confirmation':'预计 5–30 分钟确认','Cryptocurrency':'加密货币','Bank / Card':'银行转账 / 银行卡',
  'Bank Transfer, Mobile Money, Visa, Mastercard.':'支持银行转账、移动支付、Visa 和 Mastercard。',
  'BTC, ETH, LTC, DOGE, BNB, SOL and more.':'支持 BTC、ETH、LTC、DOGE、BNB、SOL 等。',
  'Send USDT via TRC20 network. Low fees, fast confirmation.':'仅通过 TRC20 网络发送 USDT。手续费低，确认速度快。',
  'Select':'选择','Custom amount (USD)':'自定义金额（美元）','Recent Deposits':'最近充值',
  'Note that the minimum amount is: US$2':'请注意，最低充值金额为：US$2',
  'Note that the minimum amount for USDT TRC-20 is: US$5':'请注意，USDT TRC-20 的最低充值金额为：US$5',
  'Note that the minimum amount for card/bank payment is: US$2':'请注意，银行卡/银行转账的最低充值金额为：US$2',
  'Send USDT via TRC20 network only. Do not use ERC20 or BEP20 networks.':'仅通过 TRC20 网络发送 USDT。请勿使用 ERC20 或 BEP20 网络。',
  'Confirmation: 5-10 minutes':'确认时间：5–10 分钟','Confirmation: 1-5 minutes':'确认时间：1–5 分钟',
  'Confirmation: 5-30 minutes depending on network':'确认时间：5–30 分钟，具体取决于网络',
  'Select Payment Currency':'选择付款货币','Select cryptocurrency':'选择加密货币',
  'Payments processed securely':'安全处理付款',
  'You will pay:':'您需要支付：','No deposits yet':'暂无充值记录',
  'Nigerian Naira (₦)':'尼日利亚奈拉（₦）','Ghana Cedi (₵)':'加纳塞地（₵）',
  'Kenyan Shilling (KSh)':'肯尼亚先令（KSh）','South African Rand (R)':'南非兰特（R）',
  'Ugandan Shilling (USh)':'乌干达先令（USh）','Tanzanian Shilling (TSh)':'坦桑尼亚先令（TSh）',
  'Rwandan Franc (FRw)':'卢旺达法郎（FRw）','West African CFA (CFA)':'西非法郎（CFA）',
  'Central African CFA (CFA)':'中非法郎（CFA）','Egyptian Pound (E£)':'埃及镑（E£）','Moroccan Dirham (MAD)':'摩洛哥迪拉姆（MAD）'
});

Object.assign(translations.ru, {
  'Virtual Number Service – User Guide':'Виртуальные номера — руководство пользователя',
  'Stay updated by joining our Telegram Channel for the latest announcements, updates, and support.':'Подпишитесь на наш канал Telegram, чтобы получать новости, обновления и поддержку.',
  'Join Telegram Channel':'Перейти в канал Telegram',
  'If your purchased activations are not credited to your balance after payment, simply tap the "Restore Purchases" button in the app. If the issue continues, please contact support and provide a screenshot from your App Store or purchase history, or proof of payment from your bank for quick assistance.':'Если после оплаты купленные активации не зачислены на баланс, нажмите в приложении «Восстановить покупки». Если проблема не исчезнет, обратитесь в службу поддержки и приложите снимок экрана из App Store или истории покупок либо подтверждение оплаты из банка.',
  'Our service is simple and easy to use. First, order a number by selecting the service you need (for example, Tinder, WhatsApp, or any supported platform) and choose your preferred country. Once the number is issued, copy it and paste it into the registration form of the selected service. When the verification SMS is sent, it will appear directly in the app. You can then copy the confirmation code and complete your registration.':'Нашим сервисом просто пользоваться. Сначала выберите нужную услугу (например, Tinder, WhatsApp или другую поддерживаемую платформу) и страну, затем закажите номер. После выдачи скопируйте его и вставьте в форму регистрации выбранного сервиса. Полученное SMS с кодом появится в приложении. Скопируйте код подтверждения, чтобы завершить регистрацию.',
  'If you experience issues receiving SMS, wait at least 3 minutes and then cancel the activation. Your balance will be refunded automatically, and you can try purchasing another number. There are several factors that may affect message delivery. For better success rates, use a VPN or proxy that matches the country of the selected number, ensure you choose SMS verification instead of voice calls, and for some services like WhatsApp, reinstalling the app may help.':'Если SMS не приходит, подождите не менее 3 минут, а затем отмените активацию. Средства автоматически вернутся на баланс, и вы сможете купить другой номер. На доставку сообщений могут влиять разные факторы. Для повышения вероятности получения используйте VPN или прокси той же страны, что и номер, выбирайте подтверждение по SMS, а не звонком; для некоторых сервисов, например WhatsApp, может помочь переустановка приложения.',
  'In case your registered account gets banned, it is recommended to use mobile proxies that match the geolocation of the purchased number or a mobile user agent. Please note that we only provide virtual numbers and do not control or manage account registrations. We advise users to follow best practices and research methods to avoid account restrictions.':'Если зарегистрированный аккаунт заблокирован, рекомендуется использовать мобильные прокси с геолокацией, соответствующей приобретённому номеру, или мобильный user-agent. Обратите внимание: мы предоставляем только виртуальные номера и не контролируем регистрацию аккаунтов. Соблюдайте рекомендации платформ и изучайте их правила, чтобы избежать ограничений.',
  'Your privacy and security are important to us. Each number is assigned exclusively to one user during its usage period. SMS messages received are not shared or reused for the same service, ensuring that no one else can access your verification codes or accounts.':'Ваша конфиденциальность и безопасность важны для нас. В течение срока действия номер назначается только одному пользователю. Полученные SMS не передаются другим пользователям и не используются повторно для того же сервиса, поэтому посторонние не получат доступ к вашим кодам или аккаунтам.',
  'If you need further assistance, our support team is available to help. Please provide detailed information and screenshots when reporting any issues to ensure a faster resolution.':'Если вам нужна дополнительная помощь, обратитесь в нашу службу поддержки. При описании проблемы приложите подробную информацию и снимки экрана — это ускорит её решение.',
  'Get a dedicated number for extended use':'Арендуйте номер для длительного использования',
  'Rental Configuration':'Настройки аренды','Unlimited SMS':'Безлимитные SMS','Dedicated Number':'Выделенный номер','Auto-Extend':'Автопродление',
  'Country':'Страна','Duration':'Срок','1 Month':'1 месяц','2 Months':'2 месяца','3 Months':'3 месяца','5 Months':'5 месяцев','12 Months':'12 месяцев',
  'Checking availability...':'Проверяем доступность...','Not available for this country.':'Недоступно для этой страны.',
  'Using estimated pricing.':'Используется примерная цена.','Total:':'Итого:','Rent Now':'Арендовать',
  'Free cancellation within 20 minutes if no SMS received.':'Бесплатная отмена в течение 20 минут, если SMS не поступило.',
  'Your Rentals':'Арендованные номера','Refresh':'Обновить','No rentals yet':'Арендованных номеров пока нет',
  'Rented:':'Арендован:','left':'осталось','Ends:':'Дата окончания:','Expiry unavailable':'Срок действия неизвестен',
  'No messages yet':'Сообщений пока нет','message':'сообщение','messages':'сообщений','available':'доступно',
  'My Cards':'Мои карты','Manage your virtual and gift cards':'Управляйте виртуальными и подарочными картами',
  'Virtual Cards':'Виртуальные карты','Gift Cards':'Подарочные карты','No Virtual Card':'Виртуальных карт пока нет',
  'Tap the button below to purchase a virtual card':'Нажмите кнопку ниже, чтобы оформить виртуальную карту','New Virtual Card':'Новая виртуальная карта',
  'Balance':'Баланс','Card Holder':'Держатель карты','Expires':'Срок действия','FROZEN':'ЗАМОРОЖЕНА','Unfreeze':'Разморозить','Freeze':'Заморозить',
  'Details':'Данные','Card Number':'Номер карты','CVV':'CVV','Type':'Тип','Tap to flip back':'Нажмите, чтобы перевернуть',
  'Top Up':'Пополнить','Copy':'Копировать','Share':'Поделиться','Tap card to flip':'Нажмите на карту, чтобы перевернуть','Add Another Card':'Добавить ещё одну карту',
  'Card Type':'Тип карты','Recipient':'Получатель','Select gift card type':'Выберите тип подарочной карты','Recipient Email':'Электронная почта получателя',
  'Card Amount':'Сумма карты','Select to continue':'Выберите, чтобы продолжить','Send Gift Card':'Отправить подарочную карту','Fill in email & amount':'Укажите почту и сумму',
  'Instant data eSIMs for travel — activate in minutes, no physical SIM required.':'eSIM с мобильным интернетом для путешествий — активация за несколько минут, физическая SIM-карта не нужна.',
  'Loading your eSIMs...':'Загружаем ваши eSIM...',
  'Available eSIM Plans':'Доступные тарифы eSIM','Get eSIM':'Подключить eSIM','Your Active eSIMs':'Активные eSIM','Status:':'Статус:','Remove':'Удалить',
  'Get a dedicated Apple ID or phone number with iMessage activated for verification.':'Получите отдельный Apple ID или номер телефона с iMessage для подтверждения.',
  'Loading your iMessage accounts...':'Загружаем ваши аккаунты iMessage...',
  'Available iMessage Accounts':'Доступные аккаунты iMessage','Apple ID iMessage':'Apple ID с iMessage',
  'Dedicated Apple ID with iMessage activated':'Отдельный Apple ID с активированным iMessage',
  'US iMessage Number':'Номер iMessage в США','US phone number with iMessage & FaceTime':'Номер США с iMessage и FaceTime',
  'UK iMessage Number':'Номер iMessage в Великобритании','UK phone number with iMessage enabled':'Номер Великобритании с iMessage',
  'Your iMessage Accounts':'Ваши аккаунты iMessage','Purchase':'Купить',
  'Search by type, amount, status, date...':'Поиск по типу, сумме, статусу или дате...',
  'All':'Все','Rent':'Аренда','Deposits':'Пополнения','Withdrawals':'Выводы','Cards':'Карты','Loading history...':'Загружаем историю...',
  'Get in Touch':'Связаться с нами','Telegram':'Telegram','Email':'Электронная почта',
  'Recommend the service and earn money':'Рекомендуйте сервис и зарабатывайте',
  'Share your referral link with friends and earn 10% of every purchase they make.':'Поделитесь ссылкой с друзьями и получайте 10% от каждой их покупки.',
  'Share your referral link with friends and earn 10% of every purchase made by users who sign up through your link. There is no limit to how much you can earn.':'Поделитесь ссылкой и получайте 10% от каждой покупки пользователей, зарегистрировавшихся по ней. Размер заработка не ограничен.',
  'The bonus is automatically added to your balance. Share your referral link on social media, chat, or email to grow your earnings. You can withdraw your commissions anytime via Crypto.':'Бонус автоматически зачисляется на баланс. Делитесь ссылкой в социальных сетях, чатах и по электронной почте, чтобы увеличить доход. Комиссию можно вывести в криптовалюте в любое время.',
  'Read more...':'Подробнее...','Read less...':'Свернуть...',
  'Total Commissions':'Всего комиссий','Lifetime earnings':'Заработано за всё время','Referral Count':'Количество рефералов','Total friends invited':'Всего приглашённых друзей',
  'Your REF code':'Ваш реферальный код','Copy referral link':'Скопировать ссылку','Withdraw Commissions':'Вывести комиссию',
  'Withdrawal Method':'Способ вывода','Select method...':'Выберите способ...','Crypto (USDT, BTC, ETH)':'Криптовалюта (USDT, BTC, ETH)',
  'Withdraw ($)':'Сумма вывода ($)','Wallet Address':'Адрес кошелька','Enter your wallet address':'Введите адрес кошелька',
  'Request Withdrawal':'Запросить вывод','Referral History':'История рефералов','Withdrawal History':'История выводов',
  'No referrals yet':'Рефералов пока нет','No withdrawals yet':'Выводов пока нет','Loading...':'Загрузка...',
  'Top Up By':'Пополнение:','Top Up By USDT-TRC20':'Пополнить через USDT-TRC20',
  '5-10 min confirmation':'Подтверждение за 5–10 мин','1-5 min confirmation':'Подтверждение за 1–5 мин',
  '5-30 min confirmation':'Подтверждение за 5–30 мин','Cryptocurrency':'Криптовалюта','Bank / Card':'Банк / карта',
  'Bank Transfer, Mobile Money, Visa, Mastercard.':'Банковский перевод, мобильные платежи, Visa и Mastercard.',
  'BTC, ETH, LTC, DOGE, BNB, SOL and more.':'BTC, ETH, LTC, DOGE, BNB, SOL и другие валюты.',
  'Send USDT via TRC20 network. Low fees, fast confirmation.':'Отправляйте USDT только через сеть TRC20. Низкая комиссия и быстрое подтверждение.',
  'Select':'Выбрать','Custom amount (USD)':'Другая сумма (USD)','Recent Deposits':'Последние пополнения',
  'Note that the minimum amount is: US$2':'Минимальная сумма: US$2',
  'Note that the minimum amount for USDT TRC-20 is: US$5':'Минимальная сумма для USDT TRC-20: US$5',
  'Note that the minimum amount for card/bank payment is: US$2':'Минимальная сумма для оплаты картой или переводом: US$2',
  'Send USDT via TRC20 network only. Do not use ERC20 or BEP20 networks.':'Отправляйте USDT только через сеть TRC20. Не используйте ERC20 или BEP20.',
  'Confirmation: 5-10 minutes':'Подтверждение: 5–10 минут','Confirmation: 1-5 minutes':'Подтверждение: 1–5 минут',
  'Confirmation: 5-30 minutes depending on network':'Подтверждение: 5–30 минут в зависимости от сети',
  'Select Payment Currency':'Выберите валюту платежа','Select cryptocurrency':'Выберите криптовалюту',
  'Payments processed securely':'Безопасная обработка платежей',
  'You will pay:':'К оплате:','No deposits yet':'Пополнений пока нет',
  'Nigerian Naira (₦)':'Нигерийская найра (₦)','Ghana Cedi (₵)':'Ганский седи (₵)',
  'Kenyan Shilling (KSh)':'Кенийский шиллинг (KSh)','South African Rand (R)':'Южноафриканский рэнд (R)',
  'Ugandan Shilling (USh)':'Угандийский шиллинг (USh)','Tanzanian Shilling (TSh)':'Танзанийский шиллинг (TSh)',
  'Rwandan Franc (FRw)':'Руандийский франк (FRw)','West African CFA (CFA)':'Западноафриканский франк КФА',
  'Central African CFA (CFA)':'Центральноафриканский франк КФА','Egyptian Pound (E£)':'Египетский фунт (E£)','Moroccan Dirham (MAD)':'Марокканский дирхам (MAD)'
});

Object.assign(translations.zh, {
  'Loading rental page...':'正在加载租用页面...','Unknown':'未知','Get Virtual Number':'获取虚拟号码'
});
Object.assign(translations.ru, {
  'Loading rental page...':'Загружаем страницу аренды...','Unknown':'Неизвестно','Get Virtual Number':'Получить виртуальный номер'
});

Object.assign(translations.zh, {
  'Top Up By USDT-TRC20':'通过 USDT-TRC20 充值',
  'Top Up By Bank Transfer / Card':'通过银行转账 / 银行卡充值',
  'Top Up By Cryptocurrency':'通过加密货币充值',
  'Your Active eSIMs ({count})':'已启用的 eSIM（{count}）',
  'Your iMessage Accounts ({count})':'您的 iMessage 账户（{count}）',
  'Select withdrawal method':'请选择提现方式',
  'Enter wallet address':'请输入钱包地址',
  'Enter valid amount':'请输入有效金额',
  'Processing...':'处理中...',
  'Withdrawal request submitted!':'提现申请已提交！',
  'Network error. Please try again.':'网络错误，请重试。',
  'Referral link not ready yet':'推荐链接尚未准备好',
  'Failed to copy':'复制失败',
  'Error generating code. Contact support.':'生成代码失败，请联系支持。',
  'Network error.':'网络错误。',
  'Please wait...':'请稍候...',
  'Checking...':'正在检查...',
  'Renting...':'正在租用...',
  'eSIM removed':'eSIM 已移除',
  'Error removing eSIM':'移除 eSIM 时出错',
  'iMessage account removed':'iMessage 账户已移除',
  'Error removing iMessage account':'移除 iMessage 账户时出错',
  'Remove this eSIM?':'移除此 eSIM？',
  'Remove this iMessage account?':'移除此 iMessage 账户？',
  'Status:':'状态：',
  'active':'活跃',
  'expired':'已过期',
  'cancelled':'已取消',
  'pending':'处理中',
  'received':'已接收',
  'failed':'失败',
  'waiting':'等待中'
});
Object.assign(translations.ru, {
  'Top Up By USDT-TRC20':'Пополнить через USDT-TRC20',
  'Top Up By Bank Transfer / Card':'Пополнение банковским переводом / картой',
  'Top Up By Cryptocurrency':'Пополнение криптовалютой',
  'Your Active eSIMs ({count})':'Активные eSIM ({count})',
  'Your iMessage Accounts ({count})':'Ваши аккаунты iMessage ({count})',
  'Select withdrawal method':'Выберите способ вывода',
  'Enter wallet address':'Введите адрес кошелька',
  'Enter valid amount':'Введите корректную сумму',
  'Processing...':'Обработка...',
  'Withdrawal request submitted!':'Запрос на вывод отправлен!',
  'Network error. Please try again.':'Ошибка сети. Повторите попытку.',
  'Referral link not ready yet':'Реферальная ссылка ещё не готова',
  'Failed to copy':'Не удалось скопировать',
  'Error generating code. Contact support.':'Не удалось создать код. Обратитесь в поддержку.',
  'Network error.':'Ошибка сети.',
  'Please wait...':'Пожалуйста, подождите...',
  'Checking...':'Проверка...',
  'Renting...':'Аренда...',
  'eSIM removed':'eSIM удалена',
  'Error removing eSIM':'Не удалось удалить eSIM',
  'iMessage account removed':'Аккаунт iMessage удалён',
  'Error removing iMessage account':'Не удалось удалить аккаунт iMessage',
  'Remove this eSIM?':'Удалить эту eSIM?',
  'Remove this iMessage account?':'Удалить этот аккаунт iMessage?',
  'Status:':'Статус:',
  'active':'Активен',
  'expired':'Истек',
  'cancelled':'Отменен',
  'pending':'Ожидает',
  'received':'Получен',
  'failed':'Ошибка',
  'waiting':'Ожидание'
});

var translationOrigins = new WeakMap();
var translationReverseIndexes = {};
var translationTemplateIndexes = {};

function translateElementValue(element, slot, value, tr, update) {
  var slots = translationOrigins.get(element) || {};
  var state = slots[slot];
  var original = state && state.translated === value ? state.original : value;
  var translated = translateText(original, tr);
  slots[slot] = { original: original, translated: translated };
  translationOrigins.set(element, slots);
  if (translated !== value) update(translated);
}

function getTranslationSource(text) {
  var languages = ['zh', 'ru'];
  for (var i = 0; i < languages.length; i++) {
    var lang = languages[i];
    if (!translationReverseIndexes[lang]) {
      var index = {};
      Object.keys(translations[lang]).forEach(function(key) {
        var translated = translations[lang][key];
        if (translated && translated !== key && index[translated] === undefined) index[translated] = key;
      });
      translationReverseIndexes[lang] = index;
    }
    if (translationReverseIndexes[lang][text] !== undefined) return translationReverseIndexes[lang][text];
  }
  return null;
}

function translateText(text, tr) {
  if (typeof text !== 'string' || !text.trim()) return text;
  var trimmed = text.trim();
  var key = trimmed;
  var exact = tr[key];
  if (exact === undefined) {
    key = getTranslationSource(trimmed);
    if (key !== null) exact = tr[key] !== undefined ? tr[key] : key;
  }
  if (exact === undefined) {
    if (!translationTemplateIndexes[currentLang]) {
      translationTemplateIndexes[currentLang] = Object.keys(tr).filter(function(candidate) { return candidate.indexOf('{count}') !== -1; });
    }
    var templateKeys = translationTemplateIndexes[currentLang];
    for (var i = 0; i < templateKeys.length; i++) {
      var candidate = templateKeys[i];
      var escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\{count\\}', '(\\d+)');
      var match = trimmed.match(new RegExp('^' + escaped + '$'));
      if (match) {
        exact = tr[candidate].replace('{count}', match[1]);
        break;
      }
    }
  }
  if (exact !== undefined) {
    return text.substring(0, text.indexOf(trimmed)) + exact + text.substring(text.indexOf(trimmed) + trimmed.length);
  }

  var colonIndex = trimmed.indexOf(':');
  if (colonIndex !== -1) {
    var label = trimmed.substring(0, colonIndex + 1);
    if (tr[label] !== undefined) {
      var value = trimmed.substring(colonIndex + 1).trim();
      var translatedValue = tr[value];
      if (translatedValue === undefined) {
        var sourceValue = getTranslationSource(value);
        if (sourceValue !== null) translatedValue = tr[sourceValue];
      }
      return text.substring(0, text.indexOf(trimmed)) + tr[label] + (value ? ' ' + (translatedValue || value) : '') + text.substring(text.indexOf(trimmed) + trimmed.length);
    }
  }
  return text;
}