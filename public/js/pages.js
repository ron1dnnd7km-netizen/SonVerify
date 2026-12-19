// This must be BEFORE renderMainContent because renderMainContent uses 'render' + 'Page' pattern
//
// NOTE: The real renderRentPage is defined further down in this file (search for
// "function renderRentPage(main)" below). An earlier copy-paste duplicate used to
// live here and called window.renderRentPageContent (which does not exist),
// causing an infinite-recursion / ReferenceError. That duplicate has been removed.
// page-extra.js supplies renderRentPageContent / loadRentPageData.

// ===== FORCE BALANCE FIX - MUST BE FIRST LINE =====
(function() {
  var email = null;
  var tries = 0;
  var maxTries = 50;
  
  var checker = setInterval(function() {
    tries++;
    email = (typeof getUserEmail === 'function') ? getUserEmail() : 
           localStorage.getItem('sonverify_email') || 
           localStorage.getItem('userEmail');
    
    if (!email || tries >= maxTries) {
      clearInterval(checker);
      return;
    }
    
    clearInterval(checker);
    
    var cached = localStorage.getItem('cachedBalance_' + email);
    if (cached && parseFloat(cached) > 0) {
      window.balance = parseFloat(cached);
      var selectors = ['#balanceAmount', '.balance-amount', '#depositCurrentBalance', '.nav-balance', '#navBalance'];
      selectors.forEach(function(sel) {
        document.querySelectorAll(sel).forEach(function(el) {
          el.textContent = '$' + parseFloat(cached).toFixed(2);
        });
      });
    }
    
    fetch('/api/user/' + email)
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.balance !== undefined) {
          window.balance = parseFloat(data.balance);
          localStorage.setItem('cachedBalance_' + email, data.balance.toString());
          selectors.forEach(function(sel) {
            document.querySelectorAll(sel).forEach(function(el) {
              el.textContent = '$' + parseFloat(data.balance).toFixed(2);
            });
          });
        }
      })
      .catch(function() {});
  }, 100);
})();

// ===== ADD THIS FUNCTION TO SHOW INSUFFICIENT BALANCE WARNING =====
window.showInsufficientBalanceWarning = function(requiredAmount, knownBalance) {
  var currentBalance = knownBalance;
  
  if (currentBalance === undefined || currentBalance === null) {
    currentBalance = 0;
    var balanceEl = document.querySelector('.balance-amount') || 
                    document.getElementById('balanceDisplay') || 
                    document.getElementById('userBalance');
    if (balanceEl) {
      currentBalance = parseFloat(balanceEl.textContent.replace(/[^0-9.-]/g, '')) || 0;
    }
  }
  
  if (currentBalance <= 0) {
    var selectors = [
      '.balance-amount', '#balanceDisplay', '#userBalance',
      '[data-balance]', '.nav-balance', '#navBalance',
      '.wallet-balance'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) {
        var parsed = parseFloat(el.textContent.replace(/[^0-9.-]/g, ''));
        if (!isNaN(parsed) && parsed > 0) {
          currentBalance = parsed;
          break;
        }
      }
    }
  }
  
  var shortage = Math.max(0, (requiredAmount - currentBalance)).toFixed(2);
  
  var overlay = document.createElement('div');
  overlay.id = 'insufficientBalanceOverlay';
  overlay.className = 'modal-overlay show';
  overlay.style.zIndex = '10001';
  overlay.onclick = function(e) {
    if (e.target === overlay) overlay.remove();
  };
  
  overlay.innerHTML = 
    '<div class="modal" style="width:420px;max-width:90vw;text-align:center;">' +
      '<div class="modal-body" style="padding:32px;">' +
        '<div style="width:72px;height:72px;border-radius:50%;background:rgba(217,48,37,0.1);display:flex;align-items:center;justify-content:center;margin:0 auto 20px;">' +
          '<i class="fas fa-wallet" style="font-size:32px;color:var(--danger);"></i>' +
        '</div>' +
        '<h2 style="font-size:20px;font-weight:700;margin-bottom:12px;color:var(--text-primary);">Insufficient Balance</h2>' +
        '<p style="font-size:14px;color:var(--text-secondary);margin-bottom:8px;line-height:1.6;">You need <strong style="color:var(--danger);">$' + requiredAmount.toFixed(2) + '</strong> to get this number</p>' +
        '<p style="font-size:14px;color:var(--text-secondary);margin-bottom:24px;line-height:1.6;">Current balance: <strong>$' + currentBalance.toFixed(2) + '</strong><br>Please deposit <strong style="color:var(--accent);">$' + shortage + '</strong> more</p>' +
        '<div style="display:flex;gap:12px;justify-content:center;">' +
          '<button class="btn btn-secondary" onclick="document.getElementById(\'insufficientBalanceOverlay\').remove()" style="min-width:120px;">Cancel</button>' +
          '<button class="btn btn-primary" onclick="document.getElementById(\'insufficientBalanceOverlay\').remove();closeBuyModal();goToPage(\'deposit\');" style="min-width:160px;">' +
            '<i class="fas fa-plus-circle"></i> Deposit $' + shortage +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  
  var existing = document.getElementById('insufficientBalanceOverlay');
  if (existing) existing.remove();
  
  document.body.appendChild(overlay);
};

// ===== ADD LOW BALANCE INDICATOR IN THE NAV =====
window.checkAndShowLowBalance = function() {
  var balanceEl = document.querySelector('.balance-amount') || 
                  document.getElementById('balanceDisplay') || 
                  document.getElementById('userBalance');
  
  if (!balanceEl) return;
  
  var balance = parseFloat(balanceEl.textContent.replace(/[^0-9.-]/g, '')) || 0;
  var badge = document.getElementById('lowBalanceIndicator');
  
  if (balance < 1) {
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'lowBalanceIndicator';
      badge.style.cssText = 'display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--danger);margin-left:6px;animation:pulse-dot 1.5s infinite;';
      balanceEl.parentNode.appendChild(badge);
    }
    badge.style.background = 'var(--danger)';
  } else if (balance < 5) {
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'lowBalanceIndicator';
      badge.style.cssText = 'display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--warning);margin-left:6px;animation:pulse-dot 1.5s infinite;';
      balanceEl.parentNode.appendChild(badge);
    }
    badge.style.background = 'var(--warning)';
  } else {
    if (badge) {
      badge.remove();
    }
  }
};

// ===== FIX: Cache balance to prevent flash of $0.00 =====
var originalUpdateBalanceDisplay = window.updateBalanceDisplay;
window.updateBalanceDisplay = function(newBalance) {
  var balance = parseFloat(newBalance) || 0;
  window.balance = balance;
  
  var selectors = [
    '.balance-amount', '#balanceDisplay', '#userBalance',
    '#depositCurrentBalance', '.nav-balance', '#navBalance',
    '[data-balance]', '.wallet-balance'
  ];
  
  selectors.forEach(function(sel) {
    var els = document.querySelectorAll(sel);
    els.forEach(function(el) {
      el.textContent = '$' + balance.toFixed(2);
    });
  });
  
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (email) {
    localStorage.setItem('cachedBalance_' + email, balance.toString());
    try { localStorage.setItem('userBalance', balance.toString()); } catch(e) {}
  }
  
  setTimeout(function() {
    window.checkAndShowLowBalance();
  }, 100);
};

// ===== SHOW CACHED BALANCE INSTANTLY ON PAGE LOAD =====
(function() {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (email) {
    var cached = localStorage.getItem('cachedBalance_' + email);
    if (cached) {
      window.balance = parseFloat(cached);
      var selectors = [
        '.balance-amount', '#balanceDisplay', '#userBalance',
        '#depositCurrentBalance', '.nav-balance', '#navBalance',
        '[data-balance]', '.wallet-balance'
      ];
      selectors.forEach(function(sel) {
        var els = document.querySelectorAll(sel);
        els.forEach(function(el) {
          el.textContent = '$' + parseFloat(cached).toFixed(2);
        });
      });
    }
  }
})();

// ===== LISTEN FOR BALANCE UPDATES FROM OTHER TABS =====
window.addEventListener('storage', function(e) {
  if (e.key === 'userBalance' && e.newValue) {
    window.updateBalanceDisplay(parseFloat(e.newValue));
  }
});

// ===== MASK EMAIL FOR PRIVACY =====
function maskEmail(email) {
  if (!email) return 'Unknown';
  var parts = email.split('@');
  if (parts.length !== 2) return '***';
  var name = parts[0];
  var domain = parts[1];
  var maskedName = name.substring(0, 2) + '***';
  return maskedName + '@' + domain;
}

// ===== MISSING HELPER FUNCTIONS =====
window.getUserEmail = function() {
  try {
    return localStorage.getItem('sonverify_email') || 
           localStorage.getItem('userEmail') || 
           sessionStorage.getItem('userEmail') || '';
  } catch (e) {
    return '';
  }
};

window.copyNumber = function(phone) {
  var cleaned = phone.replace(/[^\d+\s-]/g, '');
  if (navigator.clipboard) {
    navigator.clipboard.writeText(cleaned)
      .then(function() { showToast('Number copied!', 'success'); })
      .catch(function() { fallbackCopy(cleaned); });
  } else {
    fallbackCopy(cleaned);
  }
};

function fallbackCopy(text) {
  var ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('Number copied!', 'success');
  } catch (e) {
    showToast('Failed to copy', 'error');
  }
  document.body.removeChild(ta);
}

// ===== REPLACE cancelNumber WITH THIS VERSION =====
window.cancelNumber = function(id) {
  if (!confirm('Cancel this number and get a refund?')) return;
  
  var btn = window.event ? window.event.target : null;
  if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; btn.disabled = true; }
  
  smsbusCancelActivation(id)
    .then(function(cancelData) {
      console.log('SMS-Bus cancel result:', cancelData);
      return fetch('/api/numbers/' + id + '/cancel', { method: 'POST' })
        .then(function(res) { return res.json(); });
    })
    .catch(function(err) {
      console.warn('SMS-Bus cancel failed, cancelling locally:', err.message);
      return fetch('/api/numbers/' + id + '/cancel', { method: 'POST' })
        .then(function(res) { return res.json(); });
    })
    .then(function(data) {
      if (data && data.error) {
        showToast(data.error, 'error');
        if (btn) { btn.disabled = false; }
        return;
      }
      
      showToast('Number cancelled! Balance refunded.', 'success');
      
      if (data && data.balance !== undefined) {
        window.updateBalanceDisplay(data.balance);
      } else {
        if (typeof loadBalance === 'function') loadBalance();
      }
      
      window.activeNumbers = window.activeNumbers.filter(function(n) { return n.id != id; });
      if (typeof renderMainContent === 'function') renderMainContent();
      
      if (typeof loadUnifiedHistory === 'function') {
        loadUnifiedHistory().catch(function() {});
      }
    })
    .catch(function(err) {
      console.error('Cancel error:', err);
      showToast('Error cancelling: ' + err.message, 'error');
      if (btn) { btn.disabled = false; }
    });
};

// Toast notification
window.showToast = function(message, type) {
  type = type || 'info';
  var colors = {
    success: 'var(--accent)',
    error: 'var(--danger)',
    warning: 'var(--warning)',
    info: '#3b82f6'
  };
  var icons = {
    success: 'fa-check-circle',
    error: 'fa-exclamation-circle',
    warning: 'fa-exclamation-triangle',
    info: 'fa-info-circle'
  };
  
  var toast = document.createElement('div');
  toast.style.cssText = 'position:fixed;top:20px;right:20px;z-index:100000;padding:14px 20px;border-radius:12px;background:var(--bg-card);border:1px solid ' + colors[type] + ';box-shadow:0 10px 40px rgba(0,0,0,0.2);display:flex;align-items:center;gap:10px;font-size:14px;max-width:400px;animation:slideInRight 0.3s ease;';
  toast.innerHTML = '<i class="fas ' + icons[type] + '" style="color:' + colors[type] + ';font-size:16px;"></i><span style="color:var(--text-primary);">' + message + '</span>';
  
  if (!document.getElementById('toastAnimationStyle')) {
    var style = document.createElement('style');
    style.id = 'toastAnimationStyle';
    style.textContent = '@keyframes slideInRight { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }';
    document.head.appendChild(style);
  }
  
  document.body.appendChild(toast);
  
  setTimeout(function() {
    toast.style.transition = 'all 0.3s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(function() { toast.remove(); }, 300);
  }, 3000);
};

// ===== FIX: GRACE PERIOD - 5 minute received-code removal =====
window.gracePeriodTimers = window.gracePeriodTimers || {};
var GRACE_PERIOD_MS = 300000;

window.startGracePeriod = function(numberId) {
  if (!numberId) return;
  numberId = String(numberId);
  if (window.gracePeriodTimers[numberId]) return;

  var storageKey = 'smsvc_grace_' + numberId;
  var storedUntil = parseInt(localStorage.getItem(storageKey) || '0', 10);
  var graceUntil = storedUntil > Date.now() ? storedUntil : (Date.now() + GRACE_PERIOD_MS);
  if (!storedUntil || storedUntil <= Date.now()) localStorage.setItem(storageKey, String(graceUntil));

  var remaining = Math.max(0, graceUntil - Date.now());
  console.log('Grace period STARTED for', numberId, '- visible for', Math.ceil(remaining / 1000), 'seconds');

  var finish = function() {
    delete window.gracePeriodTimers[numberId];
    localStorage.removeItem(storageKey);
    if (typeof window.addPersistedExpiredId === 'function') window.addPersistedExpiredId(numberId);

    var receivedNumber = (window.activeNumbers || []).find(function(n) {
      var ids = [n.id, n.provider_request_id].map(function(v) { return v == null ? '' : String(v); });
      return ids.indexOf(numberId) !== -1;
    });
    var removedKeys = [numberId];
    if (receivedNumber) {
      removedKeys.push(receivedNumber.id, receivedNumber.provider_request_id, (receivedNumber.phone || '').replace(/[^0-9]/g, ''));
    }
    removedKeys.forEach(function(key) {
      if (key !== undefined && key !== null && String(key) !== '') {
        if (typeof window.addPersistedExpiredId === 'function') window.addPersistedExpiredId(String(key));
      }
    });
    window.activeNumbers = (window.activeNumbers || []).filter(function(n) {
      var ids = [n.id, n.provider_request_id, (n.phone || '').replace(/[^0-9]/g, '')].map(function(v) { return v == null ? '' : String(v); });
      return !ids.some(function(id) { return removedKeys.map(String).indexOf(id) !== -1; });
    });
    if (window._numbersCache) {
      window._numbersCache.data = (window._numbersCache.data || []).filter(function(n) {
        var ids = [n.id, n.provider_request_id].map(function(v) { return v == null ? '' : String(v); });
        return ids.indexOf(numberId) === -1;
      });
    }

    // Mark the server number expired/completed. The server sees existing code
    // and does not refund, then excludes it from active-number responses.
    fetch('/api/numbers/' + encodeURIComponent(numberId) + '/expire', { method: 'POST' })
      .catch(function() {});

    if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') renderMainContent();
  };

  if (remaining <= 0) {
    finish();
  } else {
    window.gracePeriodTimers[numberId] = setTimeout(finish, remaining);
  }
};

window.clearGracePeriod = function(numberId) {
  numberId = String(numberId || '');
  if (window.gracePeriodTimers[numberId]) {
    clearTimeout(window.gracePeriodTimers[numberId]);
    delete window.gracePeriodTimers[numberId];
  }
  localStorage.removeItem('smsvc_grace_' + numberId);
};


// ===== FIX: CANADIAN AREA CODE DETECTION FOR FLAG =====
var CANADIAN_AREA_CODES = ['204','226','236','249','250','263','289','306','343','354','365','367','368','382','387','403','416','418','431','437','438','450','474','506','514','519','548','579','581','584','587','600','604','613','639','647','672','683','705','709','742','753','778','780','782','807','819','825','867','873','879','902','905'];

function getFlagFromPhone(phone, countryCode, country_code) {
  if (countryCode) {
    var cc = countryCode.toLowerCase();
    var c1 = (typeof countries !== 'undefined') ? countries.find(function(c) { return c.code === cc; }) : null;
    if (c1) return c1.flag;
  }
  if (country_code) {
    var cc2 = country_code.toLowerCase();
    var c2 = (typeof countries !== 'undefined') ? countries.find(function(c) { return c.code === cc2; }) : null;
    if (c2) return c2.flag;
  }
  if (!phone) return '🌍';
  var p = phone.replace(/\s/g, '');
  if (p.charAt(0) === '+') p = p.substring(1);
  if (p.indexOf('44') === 0) return '🇬🇧';
  else if (p.indexOf('380') === 0) return '🇺🇦';
  else if (p.indexOf('971') === 0) return '🇦🇪';
  else if (p.indexOf('966') === 0) return '🇸🇦';
  else if (p.indexOf('353') === 0) return '🇮🇪';
  else if (p.indexOf('81') === 0) return '🇯🇵';
  else if (p.indexOf('62') === 0) return '🇮🇩';
  else if (p.indexOf('63') === 0) return '🇵🇭';
  else if (p.indexOf('84') === 0) return '🇻🇳';
  else if (p.indexOf('55') === 0) return '🇧🇷';
  else if (p.indexOf('49') === 0) return '🇩🇪';
  else if (p.indexOf('33') === 0) return '🇫🇷';
  else if (p.indexOf('39') === 0) return '🇮🇹';
  else if (p.indexOf('34') === 0) return '🇪🇸';
  else if (p.indexOf('61') === 0) return '🇦🇺';
  else if (p.indexOf('91') === 0) return '🇮🇳';
  else if (p.indexOf('90') === 0) return '🇹🇷';
  else if (p.indexOf('31') === 0) return '🇳🇱';
  else if (p.indexOf('48') === 0) return '🇵🇱';
  else if (p.indexOf('40') === 0) return '🇷🇴';
  else if (p.indexOf('43') === 0) return '🇦🇹';
  else if (p.indexOf('60') === 0) return '🇲🇾';
  else if (p.indexOf('65') === 0) return '🇸🇬';
  else if (p.indexOf('7') === 0) return '🇷🇺';
  else if (p.indexOf('1') === 0 && p.length >= 4) {
    var areaCode = p.substring(1, 4);
    if (CANADIAN_AREA_CODES.indexOf(areaCode) !== -1) return '🇨🇦';
    return '🇺🇸';
  }
  return '🌍';
}

/* ===== AUTO-VERIFY DEPOSIT ON PAGE LOAD ===== */
(function() {
  var urlParams = new URLSearchParams(window.location.search);
  var depositStatus = urlParams.get('deposit');
  var depositRef = urlParams.get('ref');
  
  if (depositStatus === 'success' && depositRef) {
    console.log('Detected return from payment, verifying:', depositRef);
    
    var verifyAttempts = 0;
    var maxAttempts = 30;
    
    function checkDepositStatus() {
      verifyAttempts++;
      
      fetch('/api/deposit/status/' + depositRef)
        .then(function(res) { return res.json(); })
        .then(function(data) {
          console.log('Deposit check #' + verifyAttempts + ':', data.status);
          
          if (data.status === 'completed') {
            var paidAmount = parseFloat(data.amount) || 0;
            
            if (typeof showToast === 'function') {
              showToast('Payment confirmed! $' + paidAmount.toFixed(2) + ' added to your balance.', 'success');
            }
            
            if (typeof loadBalance === 'function') {
              loadBalance();
              var extraPolls = 0;
              (function keepPolling() {
                extraPolls++;
                if (extraPolls > 24) return;
                setTimeout(function() {
                  loadBalance();
                  keepPolling();
                }, 5000);
              })();
            }
            
            setTimeout(function() {
              if (typeof loadDepositHistory === 'function') {
                loadDepositHistory();
              }
            }, 1000);
            
            window.history.replaceState({}, document.title, '/app');
            return;
          }
          
          if (data.status === 'failed' || data.status === 'declined' || data.status === 'cancelled') {
            var failMsg = data.status === 'declined' ? 'Payment was declined.' : 
                         data.status === 'cancelled' ? 'Payment was cancelled.' : 'Payment failed.';
            if (typeof showToast === 'function') {
              showToast(failMsg, 'error');
            }
            window.history.replaceState({}, document.title, '/app');
            if (typeof loadDepositHistory === 'function') {
              loadDepositHistory();
            }
            return;
          }
          
          if (verifyAttempts < maxAttempts) {
            setTimeout(checkDepositStatus, 3000);
          } else {
            if (typeof showToast === 'function') {
              showToast('Payment is still processing. Your balance will update automatically once confirmed.', 'info');
            }
            startBackgroundPolling(depositRef);
          }
        })
        .catch(function(err) {
          console.error('Error checking deposit:', err);
          if (verifyAttempts < maxAttempts) {
            setTimeout(checkDepositStatus, 3000);
          }
        });
    }
    
    setTimeout(checkDepositStatus, 2000);
  }
  
  if (depositStatus === 'failed' || depositStatus === 'declined' || depositStatus === 'cancelled') {
    var directMsg = depositStatus === 'declined' ? 'Payment was declined.' : 
                    depositStatus === 'cancelled' ? 'Payment was cancelled.' : 'Payment failed.';
    if (typeof showToast === 'function') {
      showToast(directMsg, 'error');
    }
    window.history.replaceState({}, document.title, '/app');
    if (typeof loadDepositHistory === 'function') {
      loadDepositHistory();
    }
  }
})();

function startBackgroundPolling(reference) {
  var bgAttempts = 0;
  var bgMaxAttempts = 60;
  var completedSeenAt = null;

  function bgCheck() {
    bgAttempts++;
    
    fetch('/api/deposit/status/' + reference)
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.status === 'completed') {
          var bgPaidAmount = parseFloat(data.amount) || 0;
          
          if (typeof showToast === 'function') {
            showToast('Payment confirmed! $' + bgPaidAmount.toFixed(2) + ' added to your balance.', 'success');
          }
          
          if (!completedSeenAt) {
            completedSeenAt = Date.now();
            
            if (typeof loadBalance === 'function') loadBalance();
            
            var balancePollCount = 0;
            var balancePollMax = 24;
            
            function keepRefreshingBalance() {
              balancePollCount++;
              if (balancePollCount > balancePollMax) return;
              setTimeout(function() {
                if (typeof loadBalance === 'function') loadBalance();
                keepRefreshingBalance();
              }, 5000);
            }
            keepRefreshingBalance();
          }
          
          if (typeof loadDepositHistory === 'function') {
            setTimeout(function() { loadDepositHistory(); }, 500);
          }
          return;
        }
        
        if (data.status === 'failed' || data.status === 'declined' || data.status === 'cancelled' || bgAttempts >= bgMaxAttempts) {
          if (data.status === 'failed' || data.status === 'declined' || data.status === 'cancelled') {
            if (typeof loadDepositHistory === 'function') loadDepositHistory();
          }
          return;
        }
        
        setTimeout(bgCheck, 5000);
      })
      .catch(function() {
        setTimeout(bgCheck, 5000);
      });
  }
  
  setTimeout(bgCheck, 5000);
}

window.startPendingDepositsPolling = function() {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : null;
  if (!email) return;
  
  fetch('/api/deposits/' + email)
    .then(function(res) { return res.json(); })
    .then(function(deposits) {
      var pendingDeposits = deposits.filter(function(d) { return d.status === 'pending'; });
      
      if (pendingDeposits.length > 0) {
        console.log('Found', pendingDeposits.length, 'pending deposit(s), starting polling...');
        
        pendingDeposits.forEach(function(deposit) {
          startBackgroundPolling(deposit.reference);
        });
      }
    })
    .catch(function(err) {
      console.log('Could not check pending deposits:', err.message);
    });
};

var originalLoginCheck = window.checkAuth;
if (originalLoginCheck) {
  window.checkAuth = function() {
    originalLoginCheck().then(function() {
      setTimeout(function() {
        window.startPendingDepositsPolling();
      }, 2000);
    });
  };
}

/* ===== REAL BRAND ICON MAPPER ===== */
function getServiceIconData(serviceName, serviceId, existingIcon) {
  var name = (serviceName || '').toLowerCase();
  var id = (serviceId || '').toLowerCase();
  var icon = (existingIcon || '').trim();
  
  var isImage = /\.(png|jpg|jpeg|gif|svg|webp)(\?.*)?$/i.test(icon) || icon.indexOf('http') === 0 || icon.indexOf('/') === 0;
  if (isImage) {
    return { 
      html: '<img src="' + icon + '" style="width:100%;height:100%;object-fit:contain;" onerror="this.outerHTML=\'<i class=fas fa-globe></i>\'">', 
      color: '#374151', 
      bg: 'rgba(0,0,0,0.04)' 
    };
  }

  var nameImageMap = {
    'whatsapp': 'https://upload.wikimedia.org/wikipedia/commons/a/a7/2062095_application_chat_communication_logo_whatsapp_icon.svg',
    'telegram': 'https://upload.wikimedia.org/wikipedia/commons/8/82/Telegram_logo.svg',
    'facebook': 'https://upload.wikimedia.org/wikipedia/commons/5/51/Facebook_f_logo_%282019%29.svg',
    'instagram': 'https://upload.wikimedia.org/wikipedia/commons/9/95/Instagram_logo_2022.svg',
    'tiktok': 'https://upload.wikimedia.org/wikipedia/commons/6/61/Tiktok_hyper.png',
    'google': 'https://upload.wikimedia.org/wikipedia/commons/2/2f/Google_2015_logo.svg',
    'netflix': 'https://upload.wikimedia.org/wikipedia/commons/0/09/Netflix_Icon.svg',
    'twitter': 'https://upload.wikimedia.org/wikipedia/commons/c/ce/X_logo_2023.svg',
    'discord': 'https://upload.wikimedia.org/wikipedia/fr/4/4f/Discord_Logo_sans_text.svg',
    'steam': 'https://upload.wikimedia.org/wikipedia/commons/8/83/Steam_icon_logo.svg',
    'uber': 'https://upload.wikimedia.org/wikipedia/commons/5/58/Uber_logo_2018.svg',
    'spotify': 'https://upload.wikimedia.org/wikipedia/commons/1/19/Spotify_logo_without_text.svg',
    'twitch': 'https://upload.wikimedia.org/wikipedia/commons/d/d0/Twitch_logo.svg',
    'linkedin': 'https://upload.wikimedia.org/wikipedia/commons/0/01/LinkedIn_Logo.svg',
    'snapchat': 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Snapchat_logo.svg',
    'pinterest': 'https://upload.wikimedia.org/wikipedia/commons/5/53/Pinterest_logo.svg',
    'reddit': 'https://upload.wikimedia.org/wikipedia/commons/9/95/Reddit_logo_and_wordmark.svg',
    'youtube': 'https://upload.wikimedia.org/wikipedia/commons/0/09/YouTube_full-color_icon_%282017%29.svg',
    'fiverr': 'https://upload.wikimedia.org/wikipedia/commons/5/51/Fiverr_logo.svg',
    'ebay': 'https://upload.wikimedia.org/wikipedia/commons/1/1b/EBay_logo.svg',
    'apple': 'https://upload.wikimedia.org/wikipedia/commons/f/fa/Apple_logo_black.svg',
    'microsoft': 'https://upload.wikimedia.org/wikipedia/commons/4/44/Microsoft_logo.svg',
    'amazon': 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Amazon_logo.svg',
    'paypal': 'https://upload.wikimedia.org/wikipedia/commons/b/b5/PayPal_logo_%28old%29.svg',
    'venmo': 'https://upload.wikimedia.org/wikipedia/commons/8/85/Venmo_logo_2021.svg',
    'cash app': 'https://upload.wikimedia.org/wikipedia/commons/3/3f/Square_Cash_App_logo.svg',
    'binance': 'https://upload.wikimedia.org/wikipedia/commons/d/d0/Binance_logo.svg',
    'coinbase': 'https://upload.wikimedia.org/wikipedia/commons/8/86/Coinbase_logo.svg',
    'airbnb': 'https://upload.wikimedia.org/wikipedia/commons/6/69/Airbnb_Logo_B%C3%A9lo.svg',
    'booking': 'https://upload.wikimedia.org/wikipedia/commons/2/29/Booking.com_logo.svg',
    'booking.com': 'https://upload.wikimedia.org/wikipedia/commons/2/29/Booking.com_logo.svg',
    'nike': 'https://upload.wikimedia.org/wikipedia/commons/a/a6/Logo_NIKE.svg',
    'openai': 'https://upload.wikimedia.org/wikipedia/commons/4/4d/OpenAI_Logo.svg',
    'chatgpt': 'https://upload.wikimedia.org/wikipedia/commons/4/4d/OpenAI_Logo.svg',
    'viber': 'https://upload.wikimedia.org/wikipedia/commons/9/9e/Viber_logo.svg',
    'signal': 'https://upload.wikimedia.org/wikipedia/commons/6/60/Signal-Logo-Ultramarine_%282024%29.svg',
    'skype': 'https://upload.wikimedia.org/wikipedia/commons/7/7e/Skype_logo_%282019%E2%80%93present%29.svg',
    'line': 'https://upload.wikimedia.org/wikipedia/commons/3/3e/LINE_logo.svg',
    'vk': 'https://upload.wikimedia.org/wikipedia/commons/f/f7/VKontakte_logo.svg',
    'tinder': 'https://upload.wikimedia.org/wikipedia/commons/c/cb/Tinder_logo.svg',
    'bumble': 'https://upload.wikimedia.org/wikipedia/commons/8/8e/Bumble_Logo_2024.svg',
    'hinge': 'https://upload.wikimedia.org/wikipedia/commons/8/87/Hinge_logo.svg',
    'yandex': 'https://upload.wikimedia.org/wikipedia/commons/5/51/Yandex_logo.svg',
    'baidu': 'https://upload.wikimedia.org/wikipedia/commons/9/91/Baidu_logo.svg',
    'shopee': 'https://upload.wikimedia.org/wikipedia/commons/8/8e/Shopee_logo.svg',
    'temu': 'https://upload.wikimedia.org/wikipedia/commons/a/a7/Temu_logo.svg',
    'shein': 'https://upload.wikimedia.org/wikipedia/commons/8/82/Shein_logo.svg',
    'walmart': 'https://upload.wikimedia.org/wikipedia/commons/1/14/Walmart_logo.svg',
    'truecaller': 'https://upload.wikimedia.org/wikipedia/commons/4/4d/Truecaller_logo.svg',
    'authy': 'https://upload.wikimedia.org/wikipedia/commons/4/40/Authy_logo.svg',
    'chime': 'https://upload.wikimedia.org/wikipedia/commons/d/d8/Chime_logo.svg',
    'nvidia': 'https://upload.wikimedia.org/wikipedia/commons/2/22/Nvidia_logo.svg',
    'badoo': 'https://upload.wikimedia.org/wikipedia/commons/7/7e/Badoo_logo.svg',
    'roblox': 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Roblox_logo.svg',
    'pubg': 'https://upload.wikimedia.org/wikipedia/commons/2/28/PUBG_logo.svg',
    'slack': 'https://upload.wikimedia.org/wikipedia/commons/d/d5/Slack_icon_2019.svg',
    'github': 'https://upload.wikimedia.org/wikipedia/commons/9/91/GitHub_logo.svg',
    'alipay': 'https://upload.wikimedia.org/wikipedia/commons/d/d5/Alipay_logo_%282021%29.svg',
  };
  
  var nameKeys = Object.keys(nameImageMap).sort(function(a, b) { return b.length - a.length; });
  for (var img_i = 0; img_i < nameKeys.length; img_i++) {
    if (name.indexOf(nameKeys[img_i]) !== -1) {
      var imgUrl = nameImageMap[nameKeys[img_i]];
      return {
        html: '<img src="' + imgUrl + '" style="width:100%;height:100%;object-fit:contain;" onerror="this.outerHTML=\'<i class=fas fa-globe></i>\'">',
        color: '#374151',
        bg: 'rgba(0,0,0,0.04)'
      };
    }
  }
  
  var iconColorMap = {
    'fab fa-whatsapp':        { color: '#25D366', bg: 'rgba(37,211,102,0.12)' },
    'fab fa-telegram':        { color: '#26A5E4', bg: 'rgba(38,165,228,0.12)' },
    'fab fa-facebook-f':      { color: '#1877F2', bg: 'rgba(24,119,242,0.12)' },
    'fab fa-instagram':       { color: '#E4405F', bg: 'rgba(228,64,95,0.12)' },
    'fab fa-x-twitter':       { color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'fab fa-tiktok':          { color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'fab fa-google':          { color: '#4285F4', bg: 'rgba(66,133,244,0.12)' },
    'fab fa-youtube':         { color: '#FF0000', bg: 'rgba(255,0,0,0.12)' },
    'fab fa-amazon':          { color: '#FF9900', bg: 'rgba(255,153,0,0.12)' },
    'fab fa-discord':         { color: '#5865F2', bg: 'rgba(88,101,242,0.12)' },
    'fab fa-microsoft':       { color: '#00A4EF', bg: 'rgba(0,164,239,0.12)' },
    'fab fa-uber':            { color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'fab fa-paypal':          { color: '#003087', bg: 'rgba(0,48,135,0.12)' },
    'fab fa-steam':           { color: '#1B2838', bg: 'rgba(27,40,56,0.12)' },
    'fab fa-snapchat':        { color: '#FFFC00', bg: 'rgba(255,252,0,0.18)' },
    'fab fa-linkedin-in':     { color: '#0A66C2', bg: 'rgba(10,102,194,0.12)' },
    'fab fa-vk':              { color: '#0077FF', bg: 'rgba(0,119,255,0.12)' },
    'fab fa-skype':           { color: '#00AFF0', bg: 'rgba(0,175,240,0.12)' },
    'fab fa-twitch':          { color: '#9146FF', bg: 'rgba(145,70,255,0.12)' },
    'fab fa-netflix':         { color: '#E50914', bg: 'rgba(229,9,20,0.12)' },
    'fab fa-airbnb':          { color: '#FF5A5F', bg: 'rgba(255,90,95,0.12)' },
    'fab fa-spotify':         { color: '#1DB954', bg: 'rgba(29,185,84,0.12)' },
    'fab fa-reddit-alien':    { color: '#FF4500', bg: 'rgba(255,69,0,0.12)' },
    'fab fa-venmo':           { color: '#3D95CE', bg: 'rgba(61,149,206,0.12)' },
    'fab fa-apple':           { color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'fab fa-slack':           { color: '#4A154B', bg: 'rgba(74,21,75,0.12)' },
    'fab fa-github':          { color: '#181717', bg: 'rgba(24,23,23,0.10)' },
  };

  if (icon && iconColorMap[icon]) {
    var mapped = iconColorMap[icon];
    return { html: '<i class="' + icon + '"></i>', color: mapped.color, bg: mapped.bg };
  }

  var nameMap = {
    'whatsapp':              { icon: 'fab fa-whatsapp',       color: '#25D366', bg: 'rgba(37,211,102,0.12)' },
    'telegram':              { icon: 'fab fa-telegram',       color: '#26A5E4', bg: 'rgba(38,165,228,0.12)' },
    'facebook':              { icon: 'fab fa-facebook-f',     color: '#1877F2', bg: 'rgba(24,119,242,0.12)' },
    'instagram':             { icon: 'fab fa-instagram',      color: '#E4405F', bg: 'rgba(228,64,95,0.12)' },
    'tiktok':                { icon: 'fab fa-tiktok',         color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'twitter':               { icon: 'fab fa-x-twitter',      color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'google':                { icon: 'fab fa-google',         color: '#4285F4', bg: 'rgba(66,133,244,0.12)' },
    'youtube':               { icon: 'fab fa-youtube',        color: '#FF0000', bg: 'rgba(255,0,0,0.12)' },
    'amazon':                { icon: 'fab fa-amazon',         color: '#FF9900', bg: 'rgba(255,153,0,0.12)' },
    'discord':               { icon: 'fab fa-discord',        color: '#5865F2', bg: 'rgba(88,101,242,0.12)' },
    'microsoft':             { icon: 'fab fa-microsoft',      color: '#00A4EF', bg: 'rgba(0,164,239,0.12)' },
    'uber':                  { icon: 'fab fa-uber',           color: '#000000', bg: 'rgba(0,0,0,0.08)' },
    'paypal':                { icon: 'fab fa-paypal',         color: '#003087', bg: 'rgba(0,48,135,0.12)' },
    'steam':                 { icon: 'fab fa-steam',          color: '#1B2838', bg: 'rgba(27,40,56,0.12)' },
    'snapchat':              { icon: 'fab fa-snapchat',       color: '#FFFC00', bg: 'rgba(255,252,0,0.18)' },
    'linkedin':              { icon: 'fab fa-linkedin-in',    color: '#0A66C2', bg: 'rgba(10,102,194,0.12)' },
    'skype':                 { icon: 'fab fa-skype',          color: '#00AFF0', bg: 'rgba(0,175,240,0.12)' },
    'twitch':                { icon: 'fab fa-twitch',         color: '#9146FF', bg: 'rgba(145,70,255,0.12)' },
    'tinder':                { icon: 'fas fa-fire',           color: '#FE3C72', bg: 'rgba(254,60,114,0.12)' },
    'viber':                 { icon: 'fab fa-viber',          color: '#7360F2', bg: 'rgba(115,96,242,0.12)' },
    'line':                  { icon: 'fab fa-line',           color: '#00C300', bg: 'rgba(0,195,0,0.12)' },
    'netflix':               { icon: 'fab fa-netflix',        color: '#E50914', bg: 'rgba(229,9,20,0.12)' },
    'openai':                { icon: 'fas fa-brain',          color: '#10A37F', bg: 'rgba(16,163,127,0.12)' },
    'chatgpt':               { icon: 'fas fa-brain',          color: '#10A37F', bg: 'rgba(16,163,127,0.12)' },
    'airbnb':                { icon: 'fab fa-airbnb',         color: '#FF5A5F', bg: 'rgba(255,90,95,0.12)' },
    'coinbase':              { icon: 'fas fa-circle-dollar-to-slot', color: '#0052FF', bg: 'rgba(0,82,255,0.12)' },
    'binance':               { icon: 'fas fa-coins',          color: '#F0B90B', bg: 'rgba(240,185,11,0.12)' },
    'venmo':                 { icon: 'fab fa-venmo',          color: '#3D95CE', bg: 'rgba(61,149,206,0.12)' },
    'cash app':              { icon: 'fas fa-dollar-sign',    color: '#00C853', bg: 'rgba(0,200,83,0.12)' },
    'nike':                  { icon: 'fab fa-nike',           color: '#111111', bg: 'rgba(17,17,17,0.08)' },
    'walmart':               { icon: 'fas fa-shopping-cart',  color: '#0071CE', bg: 'rgba(0,113,206,0.12)' },
    'roblox':                { icon: 'fas fa-gamepad',        color: '#E2231A', bg: 'rgba(226,35,26,0.12)' },
    'yandex':                { icon: 'fab fa-yandex',         color: '#FF0000', bg: 'rgba(255,0,0,0.12)' },
    'truecaller':            { icon: 'fas fa-phone',          color: '#0F82FF', bg: 'rgba(15,130,255,0.12)' },
    'authy':                 { icon: 'fas fa-shield-alt',     color: '#EC1C24', bg: 'rgba(236,28,36,0.12)' },
    'nvidia':                { icon: 'fas fa-microchip',      color: '#76B900', bg: 'rgba(118,185,0,0.12)' },
    'any other':             { icon: 'fas fa-globe',          color: '#0d9b7a', bg: 'rgba(13,155,122,0.12)' },
    'any':                   { icon: 'fas fa-globe',          color: '#0d9b7a', bg: 'rgba(13,155,122,0.12)' },
  };
  
  var keys = Object.keys(nameMap).sort(function(a, b) { return b.length - a.length; });
  for (var i = 0; i < keys.length; i++) {
     if (name.indexOf(keys[i]) !== -1) { var m = nameMap[keys[i]]; return { html: '<i class="' + m.icon + '"></i>', color: m.color, bg: m.bg }; }
  }
  
  var idMap = {
    'wa': 'whatsapp', 'tg': 'telegram', 'fb': 'facebook', 'ig': 'instagram',
    'tk': 'tiktok', 'tw': 'twitter', 'vb': 'viber', 'sk': 'skype',
    'nf': 'netflix', 'ub': 'uber', 'gv': 'google'
  };
  if (idMap[id]) { var m2 = nameMap[idMap[id]]; return { html: '<i class="' + m2.icon + '"></i>', color: m2.color, bg: m2.bg }; }
  
  if (icon) {
    return { html: '<i class="' + icon + '"></i>', color: '#374151', bg: 'rgba(55,65,81,0.08)' };
  }
  
  return { html: '<i class="fas fa-mobile-alt"></i>', color: 'var(--text-secondary)', bg: 'rgba(0,0,0,0.05)' };
}

// ===== ACTIVE NUMBER CARD =====
function renderActiveNumberCard(n) {
  var phone = n.phone || n.number || '';
  var code = n.code || '';
  var serviceName = n.service_name || n.serviceName || n.service_id || 'SMS Verification';
  var status = n.status === 'received' ? 'Code received' : 'Waiting for SMS';
  var createdAt = n.created_at ? new Date(String(n.created_at).replace(' ', 'T')) : null;
  var totalTime = parseInt(n.total_time || n.totalTime || 300, 10);
  var elapsed = createdAt && !isNaN(createdAt.getTime()) ? Math.floor((Date.now() - createdAt.getTime()) / 1000) : 0;
  var timeLeft = Math.max(0, totalTime - elapsed);
  var minutes = Math.floor(timeLeft / 60);
  var seconds = timeLeft % 60;
  var ico = getServiceIconData(serviceName, n.service_id || n.serviceId, n.service_icon || n.serviceIcon);

  return '<div class="active-number-card" style="background:var(--bg-primary);border:1px solid var(--border);border-radius:14px;padding:16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;">' +
    '<div style="display:flex;align-items:center;gap:12px;min-width:0;">' +
      '<div style="width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex-shrink:0;background:' + ico.bg + ';color:' + ico.color + ';">' + ico.html + '</div>' +
      '<div style="min-width:0;"><div style="font-size:13px;font-weight:700;margin-bottom:4px;">' + serviceName + '</div>' +
      '<div style="font-family:JetBrains Mono,monospace;font-size:16px;font-weight:800;letter-spacing:1px;">' + (phone || 'Assigning number...') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);margin-top:5px;">' + status + (code ? ' • Code: <strong style="color:var(--accent);font-size:14px;">' + code + '</strong>' : '') + '</div></div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;margin-left:auto;">' +
      (phone ? '<button type="button" onclick="copyNumber(' + JSON.stringify(phone).replace(/'/g, '\\u0027') + ')" style="border:1px solid var(--border);background:var(--bg-card);border-radius:9px;padding:8px 10px;cursor:pointer;"><i class="fas fa-copy"></i></button>' : '') +
      '<span style="font-size:12px;font-weight:700;color:' + (code ? 'var(--accent)' : 'var(--text-muted)') + ';">' + (code ? 'Received' : minutes + ':' + (seconds < 10 ? '0' : '') + seconds) + '</span>' +
      '<button type="button" onclick="cancelNumber(' + JSON.stringify(n.id) + ')" style="border:1px solid #ef4444;color:#ef4444;background:transparent;border-radius:9px;padding:8px 10px;cursor:pointer;"><i class="fas fa-times"></i></button>' +
    '</div>' +
  '</div>';
}
window.renderActiveNumberCard = renderActiveNumberCard;

// ===== FIX: renderNumbersPage - Show WAITING and RECEIVED numbers =====
function renderNumbersPage(main) {
  var now = Date.now();
  
  // ✅ Show only VALID waiting and received numbers - NO handleExpiredNumber calls here
  var visibleNumbers = (activeNumbers || []).filter(function(n) {
    // Skip if already marked as handled
    if (n._expiredHandled) return false;
    
    // Skip explicitly expired status
    if (n.status === 'expired' || n.status === 'cancelled') return false;
    
    // Skip if in the handled set
    var phone = (n.phone || '').replace(/[^\d]/g, '');
    var lockKey = phone || n.id;
    if (n.status !== 'received' && lockKey && window._expiredHandledIds && window._expiredHandledIds.has(lockKey)) {
      return false;
    }
    
    // Show both waiting AND received status
    if (n.status !== 'waiting' && n.status !== 'received') return false;
    
    // For waiting numbers, check if expired based on timestamp
    // BUT DON'T call handleExpiredNumber - just silently filter out
    if (n.status === 'waiting') {
      var totalTime = n.total_time || n.totalTime || 300;
      var createdAt = n.created_at;
      
      if (createdAt) {
        var ts = new Date(createdAt).getTime();
        if (isNaN(ts)) {
          ts = new Date(createdAt.replace(' ', 'T') + 'Z').getTime();
        }
        
        if (!isNaN(ts)) {
          var elapsed = Math.floor((now - ts) / 1000);
          if (elapsed < 0) elapsed = 0;
          var timeLeft = totalTime - elapsed;
          
          // ✅ SILENTLY filter out - don't call handleExpiredNumber here
          // The timer-based checkExpiredNumbers will handle the actual expiration
          if (timeLeft <= 0) {
            return false;
          }
        }
      }
    }
    
    return true;
  });
  
  var totalActive = visibleNumbers.length;

  var activeNumbersHTML = totalActive > 0
    ? visibleNumbers.map(renderActiveNumberCard).join('')
    : '<div style="padding:22px;border:1px dashed var(--border);border-radius:14px;color:var(--text-secondary);font-size:14px;">' + t('No active numbers yet. Buy one from below.') + '</div>';

    var serviceGridHTML = '<div id="mobileServiceGridWrapper" style="margin-bottom:28px;">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">' +
      '<h2 style="font-size:18px;font-weight:700;display:flex;align-items:center;gap:10px;">' +
        '<i class="fas fa-shopping-cart" style="color:var(--accent);font-size:16px;"></i> ' + t('Get Virtual Number') + '</h2>' +
    '</div>' +
    '<div id="mobileServiceGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;">' +
      getDashboardServiceListHTML() +
    '</div>' +
  '</div>';

  var scrollDownBtn = totalActive > 0 ? 
    '<div style="text-align:center;margin-top:12px;">' +
      '<button onclick="document.getElementById(\'mobileServiceGridWrapper\').scrollIntoView({behavior:\'smooth\',block:\'start\'})" ' +
        'style="display:inline-flex;align-items:center;gap:6px;padding:8px 20px;background:var(--accent-dim);color:var(--accent);border:1px solid var(--accent);border-radius:20px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.2s;font-family:inherit;" ' +
        'onmouseover="this.style.background=\'var(--accent)\';this.style.color=\'#fff\'" ' +
        'onmouseout="this.style.background=\'var(--accent-dim)\';this.style.color=\'var(--accent)\'">' +
        '<i class="fas fa-chevron-down"></i> ' + t('Browse Services Below') +
      '</button>' +
    '</div>' : '';

  var activeSectionHTML = '<div id="activeNumbersSection" style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:24px;box-shadow:var(--shadow-sm);margin-bottom:28px;">' +
    '<div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">' +
        '<h2 style="font-size:18px;font-weight:700;display:flex;align-items:center;gap:10px;">' +
          '<i class="fas fa-phone-alt" style="color:var(--accent);font-size:15px;"></i> ' + t('Active Numbers') + '</h2>' +
        '<span style="font-size:12px;padding:3px 10px;border-radius:8px;font-weight:600;background:var(--cent-dim);color:var(--accent);">' + t('Active count').replace('{count}', String(totalActive)) + '</span>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:12px;">' + activeNumbersHTML + '</div>' +
      scrollDownBtn +
    '</div>' +
  '</div>';

  var infoSectionsHTML = 
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-bottom:28px;">' +
      '<div style="background:rgba(13,155,122,0.08);border:1px solid rgba(13,155,122,0.2);border-radius:12px;padding:16px;box-shadow:var(--shadow-sm);">' +
        '<h3 style="font-size:13px;font-weight:700;margin-bottom:8px;color:var(--accent);">' + t('No Cancellations Within 45s') + '</h3>' +
        '<p style="font-size:12px;color:var(--text-secondary);line-height:1.5;">' + t('Orders cannot be canceled within 45 seconds after a number is purchased.') + '</p>' +
      '</div>' +
      '<div style="background:rgba(13,155,122,0.08);border:1px solid rgba(13,155,122,0.2);border-radius:12px;padding:16px;box-shadow:var(--shadow-sm);">' +
        '<h3 style="font-size:13px;font-weight:700;margin-bottom:8px;color:var(--accent);">' + t('SMS Not Received?') + '</h3>' +
        '<p style="font-size:12px;color:var(--text-secondary);line-height:1.5;">' + t('Try removing the country code from the number and attempt again.') + '</p>' +
      '</div>' +
      '<div style="background:rgba(13,155,122,0.08);border:1px solid rgba(13,155,122,0.2);border-radius:12px;padding:16px;box-shadow:var(--shadow-sm);">' +
        '<h3 style="font-size:13px;font-weight:700;margin-bottom:8px;color:var(--accent);">' + t('Automatic Refunds') + '</h3>' +
        '<p style="font-size:12px;color:var(--text-secondary);line-height:1.5;">' + t('Funds are automatically refunded if the number expires without receiving a code.') + '</p>' +
      '</div>' +
    '</div>' +
    '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:28px;box-shadow:var(--shadow-sm);margin-bottom:28px;">' +
      '<h2 style="font-size:22px;font-weight:700;margin-bottom:16px;">' + t('Why use temporary phone numbers') + '</h2>' +
      '<p style="font-size:14px;color:var(--text-secondary);line-height:1.8;margin-bottom:14px;">' + t('When creating accounts, most websites require a valid mobile number. Temporary numbers let you create and manage multiple accounts without limitations.') + '</p>' +
      '<p style="font-size:14px;color:var(--text-secondary);line-height:1.8;margin-bottom:14px;"><strong>' + t('Protect your privacy') + '</strong> — ' + t('Your personal phone number can reveal sensitive details. Using temporary numbers helps keep your identity secure.') + '</p>' +
      '<p style="font-size:14px;color:var(--text-secondary);line-height:1.8;"><strong>' + t('Bypass regional restrictions') + '</strong> — ' + t('Temporary numbers from different countries allow you to register on platforms without geographic barriers.') + '</p>' +
    '</div>';

  // ===== NEW WALLET-STYLE HOME =====
  var bal = (typeof _balanceCache !== 'undefined' && _balanceCache.value) ? _balanceCache.value : 0;

  // Wallet hero card (live balance, growth badge, View Wallet button -> deposit page)
  var walletCardHTML =
    '<section class="wallet-desktop-hide" style="position:relative;overflow:hidden;background:linear-gradient(120deg,#c9fff0,#7bf2c5);color:#071d18;border-radius:27px;padding:30px;margin-bottom:28px;">' +
      // Decorative rising chart squiggle (top-right)
      '<svg width="170" height="90" viewBox="0 0 170 90" style="position:absolute;top:14px;right:10px;opacity:0.5;pointer-events:none;" fill="none">' +
        '<path d="M5 75 Q 30 70 45 55 T 80 40 T 120 22 T 160 8" stroke="#008c50" stroke-width="3" stroke-linecap="round" fill="none"/>' +
        '<polyline points="150,14 160,8 156,20" stroke="#008c50" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '</svg>' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative;z-index:1;">' +
        '<div>' +
          '<div style="font-size:17px;font-weight:600;display:flex;align-items:center;gap:8px;">' +
            '<i class="fas fa-wallet" style="color:#008c50;"></i> ' + t('USD Wallet') +
            ' <i class="far fa-eye" id="homeWalletEye" onclick="window.toggleHomeBalance()" style="cursor:pointer;font-size:14px;color:#071d18;opacity:0.7;"></i>' +
          '</div>' +
          '<div id="homeWalletBalance" style="font-size:43px;font-weight:800;margin-top:12px;letter-spacing:-2px;">$' + bal.toFixed(2) + '</div>' +
        '</div>' +
        '<div style="background:#56e9b5;padding:10px 16px;border-radius:30px;font-weight:700;font-size:13px;color:#065f3e;align-self:flex-start;">↑ +12.5%</div>' +
      '</div>' +
      '<button onclick="goToPage(\'deposit\')" style="margin-top:25px;border:none;padding:14px 27px;border-radius:35px;background:#008c50;color:#fff;font-size:16px;font-weight:700;cursor:pointer;font-family:inherit;position:relative;z-index:1;">' +
        t('View Wallet') + ' →</button>' +
    '</section>';

  // Quick Services heading + 6 service tiles (wired to real pages)
  var servicesHeadingHTML =
    '<div class="quick-services-desktop-hide" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">' +
      '<h2 style="font-size:22px;font-weight:800;">⚡ ' + t('Quick Services') + '</h2>' +
      '<button onclick="goToPage(\'history\')" style="color:#008c50;font-weight:700;cursor:pointer;background:none;border:none;font-family:inherit;font-size:14px;">' + t('See All') + ' →</button>' +
    '</div>';

  var servicesGridHTML2 =
    '<section class="quick-services-desktop-hide" style="display:grid;grid-template-columns:repeat(3,1fr);gap:15px;margin-bottom:30px;">' +
      '<div style="min-width:0;">' +
        homeServiceTileAction('window.buyNumberFlow()', '#0cc47b', 'fas fa-arrow-up', t('Buy Number')) +
      '</div>' +
      homeServiceTile('rent', '#9333ea', 'fas fa-calendar-alt', t('Rent Number')) +
      homeServiceTile('esim', '#1689ed', 'fas fa-sim-card', t('eSIM & iMessage Numbers')) +
      homeServiceTile('settings', '#0cc47b', 'fas fa-arrow-down', t('Withdraw')) +
      homeServiceTile('cards', '#f7a817', 'far fa-credit-card', t('Virtual Card')) +
      homeServiceTile('deposit', '#0cc47b', 'fas fa-plus', t('Add Funds')) +
    '</section>';

  // Virtual Dollar Card promo banner
  var promoHTML =
    '<section style="background:linear-gradient(120deg,#d4fff1,#a1f5d7);color:#071d18;border-radius:25px;padding:28px;margin-bottom:30px;display:flex;justify-content:space-between;align-items:center;overflow:hidden;gap:15px;">' +
      '<div>' +
        '<h2 style="font-size:28px;margin-bottom:10px;line-height:1.2;font-weight:800;">' + t('Get a Virtual') + '<br>' + t('Dollar Card') + '</h2>' +
        '<p style="font-size:14px;margin-bottom:18px;">' + t('Shop, pay and subscribe worldwide with ease.') + '</p>' +
        '<button onclick="goToPage(\'cards\')" style="background:#008c50;color:#fff;border:none;padding:12px 23px;border-radius:30px;font-weight:700;cursor:pointer;font-family:inherit;">' +
          t('Get Card') + ' →</button>' +
      '</div>' +
      '<div style="min-width:180px;max-width:240px;aspect-ratio:1.6;border-radius:16px;background:linear-gradient(145deg,#333,#050505);color:#f9c94c;padding:22px;transform:rotate(-9deg);box-shadow:0 15px 25px #008c5040;display:flex;flex-direction:column;justify-content:space-between;">' +
        '<div style="width:35px;height:25px;background:linear-gradient(135deg,#ffe28a,#d99d18);border-radius:5px;"></div>' +
        '<div style="font-size:22px;font-weight:800;text-align:right;">VISA</div>' +
      '</div>' +
    '</section>';

  // Recent Activity removed from the home dashboard.
  main.innerHTML =
    walletCardHTML +
    activeSectionHTML +
    servicesHeadingHTML +
    servicesGridHTML2 +
    promoHTML +
    infoSectionsHTML;

  // Refresh active numbers immediately on the Numbers page.
  if (typeof loadNumbers === 'function') {
    loadNumbers(true).catch(function() {});
  }

  // Refresh the hero balance once the latest balance resolves.
  if (typeof loadBalance === 'function') {
    loadBalance(true).then(function(v) {
      var el = document.getElementById('homeWalletBalance');
      if (el && typeof v === 'number') el.textContent = '$' + v.toFixed(2);
    }).catch(function() {});
  }
}

// Reusable page header WITH a back-to-home arrow. Renders the circular back
// button used on the Get Virtual Number page, followed by a title (with optional
// icon) and an optional subtitle. `title` may contain HTML (e.g. an icon <i>).
// `subtitle` is optional. `target` is the page to go back to (default 'numbers').
window.backHeader = function(title, subtitle, target) {
  target = target || 'numbers';
  var tTitle = (typeof t === 'function' && title) ? title : (title || '');
  var tSub = (typeof t === 'function' && subtitle) ? subtitle : (subtitle || '');
  return '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
    '<button onclick="goToPage(\'' + target + '\')" aria-label="' + (typeof t === 'function' ? t('Back') : 'Back') + '" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
      '<i class="fas fa-arrow-left"></i>' +
    '</button>' +
    '<div>' +
      '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;">' + tTitle + '</h1>' +
      (tSub ? '<p style="font-size:13px;color:var(--text-muted);margin-top:4px;">' + tSub + '</p>' : '') +
    '</div>' +
  '</div>';
};

// ===== Dedicated "Get Virtual Number" page (opened by the Buy Number tile) =====
window.renderGetnumberPage = function(main) {

  // Page header with a back-to-home affordance.
  var headerHTML =
    '<div class="page-header" style="display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin-bottom:22px;">' +
      '<button onclick="goToPage(\'numbers\')" aria-label="' + t('Back') + '" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
        '<i class="fas fa-arrow-left"></i>' +
      '</button>' +
      '<div>' +
        '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;">' +
          '<i class="fas fa-shopping-cart" style="color:var(--accent);font-size:18px;"></i> ' + t('Get Virtual Number') +
        '</h1>' +
        '<p style="font-size:13px;color:var(--text-muted);margin-top:4px;">' + t('Pick a service below to receive your verification code.') + '</p>' +
      '</div>' +
    '</div>';

  var searchHTML = '<div class="mobile-search-wrapper" style="margin-bottom:18px;">' +
    '<div style="position:relative;">' +
      '<i class="fas fa-search" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:13px;"></i>' +
      '<input type="text" id="mobileServiceSearch" placeholder="Search services..." style="width:100%;padding:12px 14px 12px 40px;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;color:var(--text-primary);font-size:14px;font-family:inherit;outline:none;box-sizing:border-box;" oninput="filterMobileServices(this.value)">' +
    '</div>' +
  '</div>';

  // The service picker grid (reuses the shared dashboard list builder).
  var gridHTML = '<div id="mobileServiceGridWrapper">' +
    '<div id="mobileServiceGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;">' +
      getDashboardServiceListHTML() +
    '</div>' +
  '</div>';

  main.innerHTML = headerHTML + searchHTML + gridHTML;

  // Keep the cached balance fresh in the background (the bar itself was removed).
  if (typeof loadBalance === 'function') {
    loadBalance(true).catch(function() {});
  }
}

// Renders a single Home service tile (prototype-style circular icon + label).
function homeServiceTile(page, color, iconClass, label) {
  return homeServiceTileAction('goToPage(\'' + page + '\')', color, iconClass, label);
}

// Renders a Home service tile that runs a custom onclick action (not page nav).
function homeServiceTileAction(action, color, iconClass, label) {
  return '<button onclick="' + action + '" ' +
    'style="width:100%;height:135px;background:var(--bg-card);border:1px solid var(--border);border-radius:20px;padding:20px 10px;text-align:center;cursor:pointer;box-shadow:var(--shadow-sm);transition:.2s;font-family:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;box-sizing:border-box;" ' +
    'onmouseover="this.style.transform=\'translateY(-5px)\';this.style.borderColor=\'' + color + '\'" ' +
    'onmouseout="this.style.transform=\'translateY(0)\';this.style.borderColor=\'var(--border)\'">' +
      '<span style="width:52px;height:52px;border-radius:50%;display:grid;place-items:center;font-size:23px;color:#fff;background:' + color + ';"><i class="' + iconClass + '"></i></span>' +
      '<span style="font-size:12px;font-weight:700;line-height:1.3;color:var(--text-primary);">' + label + '</span>' +
    '</button>';
}

// "Buy Number" Home tile: open the dedicated Get Virtual Number page.
window.buyNumberFlow = function() {
  goToPage('getnumber');
};

// Centered "Coming Soon" popup, reused by eSIM & iMessage service taps.
window.showComingSoon = function(featureName) {
  var name = featureName || 'This service';
  var overlay = document.createElement('div');
  overlay.className = 'modal-overlay show';
  overlay.setAttribute('data-coming-soon', '1');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(10,15,22,0.55);display:flex;align-items:center;justify-content:center;z-index:10000;padding:20px;';
  overlay.innerHTML =
    '<div style="background:var(--bg-card);border-radius:20px;max-width:360px;width:100%;padding:30px 26px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.3);font-family:inherit;animation:csPop .2s ease;">' +
      '<div style="width:66px;height:66px;border-radius:50%;background:linear-gradient(135deg,#12d98a,#008c50);display:grid;place-items:center;margin:0 auto 18px;color:#fff;font-size:30px;"><i class="fas fa-clock"></i></div>' +
      '<h3 style="font-size:20px;font-weight:800;color:var(--text-primary);margin-bottom:6px;">' + t('Coming Soon') + '</h3>' +
      '<div style="font-size:14px;font-weight:700;color:var(--accent);margin-bottom:12px;">' + t(name) + '</div>' +
      '<p style="font-size:14px;color:var(--text-muted);line-height:1.6;margin-bottom:22px;">' + t('This service is on the way. We\'re putting the finishing touches on it — please check back soon.') + '</p>' +
      '<button type="button" class="cs-close" style="background:linear-gradient(135deg,#12d98a,#008c50);color:#fff;border:none;padding:12px 30px;border-radius:30px;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;width:100%;">' + t('Got it') + '</button>' +
    '</div>';
  var close = function() { if (overlay.parentNode) overlay.remove(); };
  overlay.querySelector('.cs-close').addEventListener('click', close);
  overlay.addEventListener('click', function(e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); }
  });
  document.body.appendChild(overlay);
};

// Eye-icon toggle: hide/show the wallet balance on the Home hero card.
window.toggleHomeBalance = function() {
  var el = document.getElementById('homeWalletBalance');
  var eye = document.getElementById('homeWalletEye');
  if (!el) return;
  if (el.dataset.hidden === '1') {
    el.textContent = '$' + ((typeof _balanceCache !== 'undefined' && _balanceCache.value) ? _balanceCache.value : 0).toFixed(2);
    el.dataset.hidden = '0';
    if (eye) eye.className = 'far fa-eye';
  } else {
    el.dataset.real = el.textContent;
    el.textContent = '••••';
    el.dataset.hidden = '1';
    if (eye) eye.className = 'far fa-eye-slash';
  }
};

// Builds the Recent Activity list from real history (deposits, SMS, rent).
function buildHomeRecentActivity(limit) {
  var items = [];
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';

  // Deposits = money IN (+)
  try {
    var deps = window.depositHistoryData || [];
    deps.forEach(function(d) {
      if (d.status !== 'completed' && d.status !== 'success') return;
      items.push({
        title: t('Wallet Funded'),
        sub: formatDateShort(d.created_at || d.date || d.createdAt),
        amount: parseFloat(d.amount) || 0,
        sign: '+',
        ts: new Date(d.created_at || d.date || d.createdAt || 0).getTime() || 0
      });
    });
  } catch (e) {}

  // SMS number purchases = money OUT (-)
  try {
    var sms = (window.unifiedHistory && window.unifiedHistory.sms) ? window.unifiedHistory.sms : [];
    sms.forEach(function(h) {
      items.push({
        title: t('Number Purchase') + (h.service_name ? ' · ' + h.service_name : ''),
        sub: formatDateShort(h.created_at),
        amount: h.refunded ? 0 : (parseFloat(h.cost) || 0),
        sign: h.refunded ? '+' : '-',
        ts: new Date(h.created_at || 0).getTime() || 0
      });
    });
  } catch (e) {}

  // Rent purchases = money OUT (-)
  try {
    var rent = (window.unifiedHistory && window.unifiedHistory.rent) ? window.unifiedHistory.rent : [];
    rent.forEach(function(r) {
      items.push({
        title: t('Rent Number') + (r.plan_name ? ' · ' + r.plan_name : ''),
        sub: formatDateShort(r.created_at),
        amount: parseFloat(r.cost) || 0,
        sign: '-',
        ts: new Date(r.created_at || 0).getTime() || 0
      });
    });
  } catch (e) {}

  // Newest first, then take the requested number of rows.
  items.sort(function(a, b) { return (b.ts || 0) - (a.ts || 0); });
  items = items.slice(0, limit || 5);

  if (items.length === 0) {
    return '<div style="padding:22px;border:1px dashed var(--border);border-radius:14px;color:var(--text-secondary);font-size:14px;text-align:center;">' +
      t('No recent activity yet') + '</div>';
  }

  return items.map(function(it) {
    var isPositive = it.sign === '+' && it.amount > 0;
    var amtColor = isPositive ? '#008c50' : '#e75a5a';
    var iconBg = isPositive ? '#d8ffed' : '#ffe3e3';
    var iconColor = isPositive ? '#009d5b' : '#e75a5a';
    var iconChar = isPositive ? '↑' : '↓';
    return '<div style="display:flex;align-items:center;justify-content:space-between;background:var(--bg-card);border:1px solid var(--border);border-radius:17px;padding:17px;box-shadow:var(--shadow-sm);">' +
      '<div style="display:flex;align-items:center;gap:13px;">' +
        '<div style="width:45px;height:45px;border-radius:50%;background:' + iconBg + ';color:' + iconColor + ';display:grid;place-items:center;font-size:22px;font-weight:800;">' + iconChar + '</div>' +
        '<div><h3 style="font-size:14px;margin-bottom:5px;color:var(--text-primary);">' + it.title + '</h3>' +
        '<p style="color:var(--text-muted);font-size:12px;">' + (it.sub || '') + '</p></div>' +
      '</div>' +
      '<div style="color:' + amtColor + ';font-weight:800;font-size:14px;">' + it.sign + '$' + it.amount.toFixed(2) + ' USD</div>' +
    '</div>';
  }).join('');
}

// Compact date formatter for activity rows.
function formatDateShort(d) {
  if (!d) return '';
  var dt = new Date(d);
  if (isNaN(dt.getTime())) {
    dt = new Date(String(d).replace(' ', 'T') + 'Z');
  }
  if (isNaN(dt.getTime())) return String(d);
  var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var h = dt.getHours(); var m = dt.getMinutes(); var ampm = h >= 12 ? 'PM' : 'AM';
  var hh = h % 12 || 12;
  return months[dt.getMonth()] + ' ' + dt.getDate() + ', ' + dt.getFullYear() + ' • ' + hh + ':' + (m < 10 ? '0' : '') + m + ' ' + ampm;
}

/* ===== MOBILE SEARCH FILTER ===== */
window.filterMobileServices = function(query) {
  query = query.toLowerCase().trim();
  var grid = document.getElementById('mobileServiceGrid');
  if (!grid) return;

  var items = grid.children;
  for (var i = 0; i < items.length; i++) {
    var serviceName = items[i].textContent.toLowerCase();
    if (query === '' || serviceName.indexOf(query) !== -1) {
      items[i].style.display = ''; 
    } else {
      items[i].style.display = 'none'; 
    }
  }
};

window.openDesktopServiceSearch = function(value) {
  window.desktopServiceSearchValue = value || '';
  if (typeof goToPage === 'function') goToPage('getnumber');
};

// Populate the search field after opening the Get Virtual Number page.
var originalRenderGetnumberPage = window.renderGetnumberPage;
window.renderGetnumberPage = function(main) {
  originalRenderGetnumberPage(main);
  if (window.desktopServiceSearchValue) {
    var input = document.getElementById('mobileServiceSearch');
    if (input) {
      input.value = window.desktopServiceSearchValue;
      if (typeof filterMobileServices === 'function') filterMobileServices(input.value);
      input.focus();
    }
  }
};

// ===== FIX: handleExpiredNumber - Silent and robust duplicate prevention =====
window._expiredHandledIds = window._expiredHandledIds || new Set();

window.handleExpiredNumber = function(number) {
  if (!number) return;
  
  var phone = (number.phone || '').replace(/[^\d]/g, '');
  var ids = [number.id, number.provider_request_id, phone].filter(Boolean);
  
  // ✅ Create a single lock key (use phone as primary, fallback to id)
  var lockKey = phone || ids[0];
  if (!lockKey) return;
  
  // ✅ ATOMIC CHECK - if already handled, return IMMEDIATELY
  if (window._expiredHandledIds.has(lockKey)) return;
  
  // ✅ Mark as handled FIRST (synchronous - prevents race condition)
  window._expiredHandledIds.add(lockKey);
  ids.forEach(function(id) { window._expiredHandledIds.add(String(id)); });
  number._expiredHandled = true;
  
  // Update local state immediately
  number.status = 'expired';
  number.time_left = 0;
  
  // ✅ Track if we actually removed it (only refund if removed)
  var wasRemoved = false;
  window.activeNumbers = (window.activeNumbers || []).filter(function(n) {
    var nPhone = (n.phone || '').replace(/[^\d]/g, '');
    // Check if this is the same number
    if (nPhone && nPhone === phone) { wasRemoved = true; return false; }
    if (n.id && String(n.id) === String(number.id)) { wasRemoved = true; return false; }
    if (n.provider_request_id && String(n.provider_request_id) === String(number.provider_request_id)) { wasRemoved = true; return false; }
    return true;
  });
  
  // ✅ Only call refund API if we actually removed it from the array
  if (wasRemoved) {
    var apiId = number.id || number.provider_request_id;
    if (apiId) {
      fetch('/api/numbers/' + apiId + '/expire', { method: 'POST' }).catch(function() {});
    }
  }
  
  // ✅ Batch render - prevents multiple rapid re-renders
  if (!window._pendingRender) {
    window._pendingRender = true;
    requestAnimationFrame(function() {
      window._pendingRender = false;
      if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
        renderMainContent();
      }
    });
  }
};


window.loadDepositHistory = function() {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!email) return;
  
  fetch('/api/deposits/' + email)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      var container = document.getElementById('depositHistoryList');
      if (!container) return;
      if (data.length === 0) {
        container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No deposits yet</div>';
        return;
      }
      // ... render deposit items
    })
    .catch(function(err) {
      console.warn('Failed to load deposit history:', err);
    });
};

// ===== SIMPLIFIED: Only update timer display, NO SMS checking (handled by polling) =====
// ===== TIMER UPDATER - Two-pass to prevent modification during iteration =====
// NOTE: An older duplicate of checkExpiredNumbers used to live here. It used the
// obsolete _expiredHandled flag and was silently overwritten by the newer version
// further down (which uses window.isPersistedExpired). The duplicate has been
// removed to avoid confusion and to prevent a hard SyntaxError under ES-module
// loading. The persistent-expired helpers below are still used by the real
// checkExpiredNumbers defined later in this file.

// ====================================================================
// ====== PERSISTENT EXPIRED TRACKING (Survives page refresh) ======
// ====================================================================

// Use localStorage to persist handled IDs
window.getPersistedExpiredIds = function() {
  try {
    var data = localStorage.getItem('expiredHandledIds');
    return data ? new Set(JSON.parse(data)) : new Set();
  } catch (e) {
    return new Set();
  }
};

window.addPersistedExpiredId = function(id) {
  var ids = window.getPersistedExpiredIds();
  ids.add(String(id));
  try {
    localStorage.setItem('expiredHandledIds', JSON.stringify(Array.from(ids)));
  } catch (e) {}
};

window.isPersistedExpired = function(id) {
  return window.getPersistedExpiredIds().has(String(id));
};

// Clean up old entries (keep last 24 hours)
window.cleanupPersistedExpiredIds = function() {
  try {
    // Simple cleanup: if too many entries, clear all (they're just for dedup)
    var ids = window.getPersistedExpiredIds();
    if (ids.size > 1000) {
      localStorage.removeItem('expiredHandledIds');
    }
  } catch (e) {}
};

// Run cleanup on load
window.cleanupPersistedExpiredIds();

// ====================================================================
// ====== FIXED loadNumbers - Don't re-process known expired ======
// ====================================================================

// Single canonical loadNumbers (the bare `loadNumbers` in app.js is overridden
// here — there must be exactly ONE definition to avoid the page "jumping" caused
// by two different implementations fighting over window.activeNumbers).
// It is also diff-aware: it only calls renderMainContent() when the list of
// active numbers actually changed, so the polling loop no longer rebuilds the
// DOM on every tick (which was the visible "jumping").
window.loadNumbers = function(forceRefresh) {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!email) return Promise.resolve();

  // Cache hit: short-circuit unless the caller forced a refresh.
  var now = Date.now();
  if (!forceRefresh && window._numbersCache && window._numbersCache.timestamp &&
      (now - window._numbersCache.timestamp) < (window.CACHE_TTL || 30000)) {
    window.activeNumbers = window._numbersCache.data || [];
    if (typeof window._renderNumbersIfChanged === 'function') window._renderNumbersIfChanged();
    return Promise.resolve();
  }

  return fetch('/api/numbers/' + email)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (!Array.isArray(data)) return;
      
      var now = Date.now();
      var numbersToExpire = [];
      
      // Server now only returns waiting/received, so we just need to check timing
      window.activeNumbers = data.filter(function(n) {
        var nId = n.id || n.provider_request_id;
        if (!nId) return false;
        
        // Skip if already persistently tracked as expired
        if (window.isPersistedExpired(nId)) {
          return false;
        }
        
        // Received numbers stay visible only for the persisted 5-minute grace period.
        if (n.status === 'received' || n.status === 'success') {
          var receivedId = n.id || n.provider_request_id;
          if (receivedId && typeof window.startGracePeriod === 'function') window.startGracePeriod(receivedId);
          var graceKey = 'smsvc_grace_' + String(receivedId);
          var graceUntil = parseInt(localStorage.getItem(graceKey) || '0', 10);
          if (graceUntil && graceUntil <= Date.now()) return false;
          return true;
        }
        
        // Only process waiting numbers
        if (n.status !== 'waiting') return false;
        
        // Calculate time left
        var totalTime = n.total_time || n.totalTime || 300;
        var createdAt = n.created_at;
        
        if (createdAt) {
          var ts = new Date(createdAt).getTime();
          if (isNaN(ts)) {
            ts = new Date(createdAt.replace(' ', 'T') + 'Z').getTime();
          }
          
          if (!isNaN(ts)) {
            var elapsed = Math.floor((now - ts) / 1000);
            if (elapsed < 0) elapsed = 0;
            var timeLeft = totalTime - elapsed;
            
            // Already expired - queue for refund
            if (timeLeft <= 0) {
              console.log('[LOAD] Found expired number:', n.phone, '- queuing for refund');
              numbersToExpire.push({
                id: nId,
                dbId: n.id,
                phone: n.phone
              });
              return false;
            }
          }
        }
        
        return true;
      });
      
      // Update the shared cache so the next poll within CACHE_TTL short-circuits.
      if (window._numbersCache) {
        window._numbersCache.data = window.activeNumbers;
        window._numbersCache.timestamp = now;
      }

      // Process expired numbers
      numbersToExpire.forEach(function(item) {
        // Mark as handled FIRST
        window.addPersistedExpiredId(item.id);
        
        // Then call expire API
        fetch('/api/numbers/' + item.id + '/expire', { 
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        })
        .then(function(r) { return r.json(); })
        .then(function(data) {
          if (data.success && data.refunded > 0) {
            console.log('💰 Refund confirmed for:', item.phone, '$' + data.refunded);
            if (data.balance !== undefined) {
              window.updateBalanceDisplay(data.balance);
            }
            if (typeof loadBalance === 'function') loadBalance();
          } else if (data.message) {
            console.log('[LOAD] Expire result for', item.phone, ':', data.message);
          }
        })
        .catch(function(err) {
          console.error('[LOAD] Expire failed for', item.phone, ':', err.message);
        });
      });
      
      // Re-render ONLY if the active list actually changed.
      if (typeof window._renderNumbersIfChanged === 'function') {
        window._renderNumbersIfChanged();
      } else if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
        renderMainContent();
      }
    })
    .catch(function(err) {
      console.error('[LOAD] loadNumbers error:', err.message);
    });
};

// ====================================================================
// ====== FIXED handleExpiredNumber - With proper error handling ======
// ====================================================================

window.handleExpiredNumber = function(number) {
  if (!number) return;
  
  var phone = (number.phone || '').replace(/[^\d]/g, '');
  var nId = number.id || number.provider_request_id;
  
  if (!nId && !phone) {
    console.warn('[EXPIRE] No ID or phone for number');
    return;
  }
  
  var lockKey = nId || phone;
  
  // Check persistent storage FIRST
  if (window.isPersistedExpired(lockKey)) {
    console.log('[EXPIRE] Already handled (persisted):', phone || nId);
    return;
  }
  
  // Mark as handled IMMEDIATELY
  window.addPersistedExpiredId(lockKey);
  if (nId) window.addPersistedExpiredId(nId);
  if (phone && phone !== String(nId)) window.addPersistedExpiredId(phone);
  
  // Also update in-memory set for backward compatibility
  if (!window._expiredHandledIds) window._expiredHandledIds = new Set();
  window._expiredHandledIds.add(lockKey);
  if (nId) window._expiredHandledIds.add(String(nId));
  if (phone) window._expiredHandledIds.add(phone);
  
  // Update local state
  number.status = 'expired';
  number.time_left = 0;
  
  // Remove from active numbers
  window.activeNumbers = (window.activeNumbers || []).filter(function(n) {
    var nPhone = (n.phone || '').replace(/[^\d]/g, '');
    if (nPhone && nPhone === phone) return false;
    if (n.id && String(n.id) === String(nId)) return false;
    if (n.provider_request_id && String(n.provider_request_id) === String(nId)) return false;
    return true;
  });
  
  // Call expire API with PROPER error handling
  var apiId = nId || phone;
  
  fetch('/api/numbers/' + apiId + '/expire', { 
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  })
  .then(function(response) {
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }
    return response.json();
  })
  .then(function(data) {
    console.log('[EXPIRE] API response for', phone || apiId, ':', JSON.stringify(data));
    
    if (data.success && data.refunded > 0) {
      console.log('💰 Refund confirmed: $' + data.refunded + ' to balance');
      
      // Update balance display
      if (data.balance !== undefined) {
        window.updateBalanceDisplay(data.balance);
      } else {
        if (typeof loadBalance === 'function') loadBalance();
      }
      
      // Show toast
      if (typeof showToast === 'function') {
        showToast('Number expired - $' + data.refunded.toFixed(2) + ' refunded', 'info');
      }
    } else if (data.message && data.message.indexOf('code was received') !== -1) {
      // Code was received, no refund - this is correct
      console.log('[EXPIRE] No refund - code was received');
    } else if (data.message && data.message.indexOf('Already refunded') !== -1) {
      // Already refunded - this is correct
      console.log('[EXPIRE] Already refunded');
    } else {
      console.log('[EXPIRE] Result:', data.message);
    }
  })
  .catch(function(err) {
    console.error('[EXPIRE] API ERROR for', phone || apiId, ':', err.message);
    
    // Don't show error to user - the persistent tracking will prevent double-processing
    // The next loadNumbers call will retry if needed
  });
  
  // Re-render
  if (!window._pendingRender) {
    window._pendingRender = true;
    requestAnimationFrame(function() {
      window._pendingRender = false;
      if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
        renderMainContent();
      }
    });
  }
};

// ====================================================================
// ====== FIXED checkExpiredNumbers - Timer-based expiration ======
// ====================================================================

async function checkExpiredNumbers() {
  if (!window.activeNumbers || window.activeNumbers.length === 0) return;
  
  if (!window._expiredHandledIds) {
    window._expiredHandledIds = new Set();
  }
  
  var expiredNumbers = [];
  
  // First pass: check timers
  window.activeNumbers.forEach(function(n) {
    if (n.status !== 'waiting') return;
    
    // Check if already handled
    var nId = n.id || n.provider_request_id;
    var phone = (n.phone || '').replace(/[^\d]/g, '');
    var lockKey = nId || phone;
    
    if (window._expiredHandledIds.has(lockKey) || window.isPersistedExpired(lockKey)) {
      return;
    }
    
    // Find timer element
    var timerEl = document.getElementById('timer-active-' + n.id) ||
                  document.getElementById('timer-wait-' + n.id);
    
    if (!timerEl) return;
    
    // Read and decrement time
    var timeStr = timerEl.textContent.trim();
    var parts = timeStr.split(':');
    var totalSeconds = (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
    
    if (totalSeconds <= 0) {
      timerEl.textContent = '00:00';
      expiredNumbers.push(n);
      return;
    }
    
    // Decrement
    totalSeconds--;
    timerEl.textContent = String(Math.floor(totalSeconds / 60)).padStart(2, '0') + ':' + 
                          String(totalSeconds % 60).padStart(2, '0');
  });
  
  // Second pass: handle expired
  expiredNumbers.forEach(function(n) {
    if (typeof window.handleExpiredNumber === 'function') {
      window.handleExpiredNumber(n);
    }
  });
}

/* ===== DYNAMIC SERVICE GRID ===== */
function getDashboardServiceListHTML() {
  if (typeof services === 'undefined' || !services || services.length === 0) {
    return '<div style="padding:20px;text-align:center;color:var(--danger);font-size:14px;">Services data not loaded. Check data.js</div>';
  }
  
  return services.map(function(s) {
    var name = s.name || 'Unknown';
    var price = (s.price || 0).toFixed(2);
    var id = s.id || 'other';
        var availableText = (s.available !== undefined && s.available !== null) ? s.available.toLocaleString() + ' pc' : '';
    var ico = getServiceIconData(name, id, s.icon);
    
    return '<div style="padding:16px 12px;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;text-align:center;box-shadow:var(--shadow-sm);cursor:pointer;transition:all 0.2s;" ' +
      'onmouseover="this.style.boxShadow=\'var(--shadow-md)\';this.style.borderColor=\'' + ico.color + '\'" ' +
      'onmouseout="this.style.boxShadow=\'var(--shadow-sm)\';this.style.borderColor=\'var(--border)\'" ' +
      'onclick="openModalById(\'' + id + '\')">' +
      '<div style="width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px;font-size:18px;background:' + ico.bg + ';color:' + ico.color + ';">' +
      ico.html + '</div>' +
      '<div style="font-size:12px;font-weight:600;margin-bottom:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + name + '</div>' +
      (availableText ? '<div style="font-size:11px;color:var(--text-secondary);margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + availableText + '</div>' : '') +
      '<div style="font-size:13px;font-weight:700;color:var(--accent);">$' + price + '</div></div>';
  }).join('');
}

// ===== UNIFIED HISTORY SYSTEM =====
window.unifiedHistory = {
  // UNIFIED-HISTORY-V2
  ownerEmail: '',
  sms: [],
  rent: [],
  deposit: [],
  withdrawal: [],
  card: [],
  all: [],            // merged, normalized, sorted by date desc
  loading: false,
  loaded: false,
  activeTab: 'all',   // all | sms | rent | deposit | withdrawal | card
  searchQuery: ''
};

function resetUnifiedHistoryForOwner(email) {
  email = email || '';
  if (window.unifiedHistory.ownerEmail === email) return;
  window.unifiedHistory.ownerEmail = email;
  window.unifiedHistory.sms = [];
  window.unifiedHistory.rent = [];
  window.unifiedHistory.deposit = [];
  window.unifiedHistory.withdrawal = [];
  window.unifiedHistory.card = [];
  window.unifiedHistory.all = [];
  window.unifiedHistory.loaded = false;
}

function getHistoryCacheKey() {
  var ue = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  return 'unified_history_' + (ue || 'guest');
}

function saveHistoryToCache() {
  try {
    var cache = {
      sms: window.unifiedHistory.sms,
      rent: window.unifiedHistory.rent,
      deposit: window.unifiedHistory.deposit,
      withdrawal: window.unifiedHistory.withdrawal,
      card: window.unifiedHistory.card,
      timestamp: Date.now()
    };
    localStorage.setItem(getHistoryCacheKey(), JSON.stringify(cache));
  } catch (e) {}
}

function loadHistoryFromCache() {
  try {
    var raw = localStorage.getItem(getHistoryCacheKey());
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed.sms) window.unifiedHistory.sms = parsed.sms;
      if (parsed.rent) window.unifiedHistory.rent = parsed.rent;
      if (parsed.deposit) window.unifiedHistory.deposit = parsed.deposit || [];
      if (parsed.withdrawal) window.unifiedHistory.withdrawal = parsed.withdrawal || [];
      if (parsed.card) window.unifiedHistory.card = parsed.card || [];
      if (parsed.all) window.unifiedHistory.all = parsed.all;
      else rebuildUnifiedAll();
      return true;
    }
  } catch (e) {}
  return false;
}

// Build the merged "all" array from the per-type arrays. Each item is normalized
// to a common shape { type, id, description, amount, status, date }.
function rebuildUnifiedAll() {
  var all = [];
  window.unifiedHistory.sms.forEach(function(h) {
    all.push({
      type: 'sms', id: 'sms-' + h.id, raw: h,
      description: h.service_name || 'SMS Verification',
      amount: parseFloat(h.cost) || 0,
      status: h.status || 'expired',
      date: h.created_at
    });
  });
  window.unifiedHistory.rent.forEach(function(r) {
    all.push({
      type: 'rent', id: 'rent-' + r.id, raw: r,
      description: (r.plan_name || 'Number Rental') + (r.phone ? ' ' + r.phone : ''),
      amount: parseFloat(r.cost) || 0,
      status: r.status || 'completed',
      date: r.created_at
    });
  });
  window.unifiedHistory.deposit.forEach(function(d) {
    all.push({
      type: 'deposit', id: 'dep-' + d.id, raw: d,
      description: 'Deposit' + (d.method ? ' (' + d.method + ')' : '') + (d.reference ? ' #' + String(d.reference).slice(0, 8) : ''),
      amount: parseFloat(d.amount) || 0,
      status: d.status || 'pending',
      date: d.created_at
    });
  });
  window.unifiedHistory.withdrawal.forEach(function(w) {
    all.push({
      type: 'withdrawal', id: 'wd-' + w.id, raw: w,
      description: 'Withdrawal' + (w.method ? ' (' + w.method + ')' : ''),
      amount: parseFloat(w.amount) || 0,
      status: w.status || 'pending',
      date: w.date || w.created_at
    });
  });
  window.unifiedHistory.card.forEach(function(c) {
    all.push({
      type: 'card', id: 'card-' + c.id, raw: c,
      description: 'Virtual Card' + (c.card_name ? ' ' + c.card_name : '') + (c.card_number ? ' •' + String(c.card_number).slice(-4) : ''),
      amount: parseFloat(c.balance) || 0,
      status: c.status || 'active',
      date: c.created_at
    });
  });
  all.sort(function(a, b) {
    var da = a.date ? new Date(String(a.date).replace(' ', 'T') + (String(a.date).indexOf('T') === -1 ? 'Z' : '')).getTime() : 0;
    if (isNaN(da)) da = new Date(a.date).getTime() || 0;
    var db = b.date ? new Date(String(b.date).replace(' ', 'T') + (String(b.date).indexOf('T') === -1 ? 'Z' : '')).getTime() : 0;
    if (isNaN(db)) db = new Date(b.date).getTime() || 0;
    return db - da;
  });
  window.unifiedHistory.all = all;
}

window.loadUnifiedHistory = async function() {
  if (window.unifiedHistory.loading) return false;
  window.unifiedHistory.loading = true;

  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!email) {
    window.unifiedHistory.loading = false;
    return false;
  }
  resetUnifiedHistoryForOwner(email);

  try {
    var results = await Promise.allSettled([
      fetch('/api/numbers/history/' + encodeURIComponent(email), { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('/api/numbers/' + encodeURIComponent(email), { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('/api/rentals/' + email, { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('/api/deposits/' + email, { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('/api/user/' + encodeURIComponent(email), { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      fetch('/api/cards/' + email, { headers: { 'Accept': 'application/json' } }).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    ]);
    var historySources = ['number transaction history', 'active number history', 'rental history', 'deposit history', 'user history', 'card history'];
    results.forEach(function(result, index) {
      if (result.status === 'rejected') {
        console.warn('Failed to load ' + historySources[index] + ':', result.reason && result.reason.message);
      }
    });
    var activeEmail = (typeof getUserEmail === 'function') ? getUserEmail() : '';
    if (activeEmail !== email) {
      resetUnifiedHistoryForOwner(activeEmail);
      if (activeEmail && window.currentPage === 'history') {
        setTimeout(function() { window.loadUnifiedHistory(); }, 0);
      }
      return false;
    }
    var hasSuccessfulHistorySource = results.some(function(result) { return result.status === 'fulfilled'; });

    // Load every activation, not just the latest activation for each phone.
    var smsData = results[0].status === 'fulfilled' ? results[0].value : null;
    if (Array.isArray(smsData)) {
      window.unifiedHistory.sms = smsData.map(function(h) {
        var status = String(h.status || '').toLowerCase();
        var mappedStatus = h.code || status === 'success' || status === 'received' || status === 'code_received'
          ? 'received'
          : status === 'cancelled' || status === 'canceled'
            ? 'cancelled'
            : status === 'expired' || status === 'timeout' || status === 'failed'
              ? 'expired'
              : status === 'waiting' || status === 'pending' || status === 'active'
                ? 'waiting'
                : 'expired';
        return {
          type: 'sms', id: h.id, phone: h.phone,
          service_name: h.service_name || 'Unknown', service_id: h.service_id, service_icon: h.service_icon,
          country_flag: h.country_flag, country_code: h.countryCode || h.country_code,
          code: h.code, cost: parseFloat(h.cost) || 0, status: mappedStatus, created_at: h.created_at,
          refunded: h.refunded || mappedStatus === 'cancelled' || mappedStatus === 'expired'
        };
      }).sort(function(a, b) {
        var dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        var dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateB - dateA;
      });
    }

    // Refresh active activation details without collapsing separate purchases that used the same phone.
    var activeData = results[1].status === 'fulfilled' ? results[1].value : null;
    if (Array.isArray(activeData)) {
      activeData.forEach(function(n) {
        if (!n || (!n.phone && !n.number)) return;
        var phone = n.phone || n.number;
        var existing = window.unifiedHistory.sms.find(function(h) { return n.id != null && String(h.id) === String(n.id); });
        var liveItem = {
          type: 'sms', id: n.id || n.provider_request_id,
          phone: phone,
          service_name: n.service_name || n.serviceName || 'SMS Verification',
          service_id: n.service_id || n.serviceId,
          service_icon: n.service_icon || n.serviceIcon,
          country_flag: n.country_flag || n.countryFlag,
          country_code: n.country_code || n.countryCode,
          code: n.code || '', cost: parseFloat(n.cost)||0,
          status: n.code ? 'received' : 'waiting',
          created_at: n.created_at || n.createdAt,
          refunded: false
        };
        if (existing) {
          var activeStatus = String(n.status || '').toLowerCase();
          existing.status = n.code || activeStatus === 'received' || activeStatus === 'success'
            ? 'received'
            : activeStatus === 'cancelled' || activeStatus === 'canceled'
              ? 'cancelled'
              : activeStatus === 'expired' || activeStatus === 'failed'
                ? 'expired'
                : 'waiting';
          existing.code = liveItem.code || existing.code;
          existing.service_name = liveItem.service_name;
          existing.phone = phone;
        } else {
          window.unifiedHistory.sms.unshift(liveItem);
        }
      });
    }

    // --- Rentals ---
    var rentData = results[2].status === 'fulfilled' ? results[2].value : null;
    if (Array.isArray(rentData)) {
      window.unifiedHistory.rent = rentData.map(function(r) {
        return {
          type: 'rent', id: r.id, phone: r.phone,
          country_flag: r.country_flag || r.countryFlag || '🌍',
          country_code: r.country_code || r.countryCode,
          cost: parseFloat(r.cost) || 0, status: r.status || 'completed',
          created_at: r.created_at || r.createdAt, expires_at: r.expires_at || r.expiresAt,
          plan_name: r.plan_name || r.planName
        };
      });
    }

    // --- Deposits ---
    var depData = results[3].status === 'fulfilled' ? results[3].value : null;
    if (Array.isArray(depData)) {
      window.unifiedHistory.deposit = depData.map(function(d) {
        return {
          type: 'deposit', id: d.id, amount: parseFloat(d.amount) || 0,
          method: d.method, status: d.status || 'pending',
          reference: d.reference, created_at: d.created_at
        };
      });
    }

    // --- Withdrawals (embedded in /api/user/:email) ---
    var userData = results[4].status === 'fulfilled' ? results[4].value : null;
    if (userData && Array.isArray(userData.withdrawals)) {
      window.unifiedHistory.withdrawal = userData.withdrawals.map(function(w, idx) {
        return {
          type: 'withdrawal', id: w.id || ('wd-' + idx),
          amount: parseFloat(w.amount) || 0, method: w.method,
          status: w.status || 'pending', created_at: w.date || w.created_at
        };
      });
    }

    // --- Cards ---
    var cardData = results[5].status === 'fulfilled' ? results[5].value : null;
    if (Array.isArray(cardData)) {
      window.unifiedHistory.card = cardData.map(function(c) {
        return {
          type: 'card', id: c.id, card_name: c.card_name,
          card_number: c.card_number, balance: parseFloat(c.balance) || 0,
          status: c.status || 'active', created_at: c.created_at
        };
      });
    }

    rebuildUnifiedAll();
    window.unifiedHistory.loaded = true;
    saveHistoryToCache();

    if (window.currentPage === 'history') {
      var container = document.getElementById('historyTabContent');
      if (container) renderHistoryTabContent(container);
      updateHistoryTabCounts();
    }
    return hasSuccessfulHistorySource;
  } catch (err) {
    console.warn('Failed to load unified history:', err.message);
    return false;
  } finally {
    window.unifiedHistory.loading = false;
  }
};

function updateHistoryTabCounts() {
  var counts = {
    all: window.unifiedHistory.all.length,
    sms: window.unifiedHistory.sms.length,
    rent: window.unifiedHistory.rent.length,
    deposit: window.unifiedHistory.deposit.length,
    withdrawal: window.unifiedHistory.withdrawal.length,
    card: window.unifiedHistory.card.length
  };
  document.querySelectorAll('.history-tab-btn').forEach(function(button) {
    var badge = button.querySelector('[data-history-count]');
    var count = counts[button.dataset.tab] || 0;
    if (count === 0) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.setAttribute('data-history-count', '');
      badge.style.fontSize = '10px';
      badge.style.padding = '1px 6px';
      badge.style.borderRadius = '6px';
      badge.style.background = button.dataset.tab === window.unifiedHistory.activeTab ? 'rgba(255,255,255,0.2)' : 'var(--accent-dim)';
      badge.style.color = button.dataset.tab === window.unifiedHistory.activeTab ? '#fff' : 'var(--accent)';
      button.appendChild(badge);
    }
    badge.textContent = String(count);
  });
}

function refreshVisibleHistory() {
  if (window.currentPage === 'history' && document.visibilityState === 'visible') {
    window.loadUnifiedHistory();
  }
}

function ensureHistoryAutoRefresh() {
  if (!window._historyAutoRefreshTimer) {
    window._historyAutoRefreshTimer = setInterval(refreshVisibleHistory, 30000);
    document.addEventListener('visibilitychange', refreshVisibleHistory);
    window.addEventListener('focus', refreshVisibleHistory);
  }
}

window.switchHistoryTab = function(tab) {
  window.unifiedHistory.activeTab = tab;
  var container = document.getElementById('historyTabContent');
  if (container) renderHistoryTabContent(container);
  document.querySelectorAll('.history-tab-btn').forEach(function(btn) {
    var isActive = btn.dataset.tab === tab;
    btn.style.background = isActive ? 'var(--accent)' : 'var(--bg-primary)';
    btn.style.color = isActive ? '#fff' : 'var(--text-secondary)';
  });
};

// Live search across the merged history (matches type, description, amount, status, date).
window.filterHistory = function(query) {
  window.unifiedHistory.searchQuery = (query || '').toLowerCase().trim();
  var container = document.getElementById('historyTabContent');
  if (container) renderHistoryTabContent(container);
};

window.clearHistorySearch = function() {
  var input = document.getElementById('historySearchInput');
  if (input) input.value = '';
  window.unifiedHistory.searchQuery = '';
  var container = document.getElementById('historyTabContent');
  if (container) renderHistoryTabContent(container);
};

function getFilteredHistoryItems() {
  var tab = window.unifiedHistory.activeTab;
  // `all` is already the common-shaped merged array; per-type views are just a
  // filter over it so the search logic below always works on the same shape.
  var items = (tab === 'all')
    ? window.unifiedHistory.all
    : window.unifiedHistory.all.filter(function(x) { return x.type === tab; });
  var q = window.unifiedHistory.searchQuery;
  if (!q) return items;
  return items.filter(function(x) {
    var hay = [
      x.type, x.description, x.status,
      '$' + (x.amount || 0).toFixed(2),
      x.date ? new Date(String(x.date).replace(' ', 'T')).toLocaleString() : ''
    ].join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  });
}

function renderHistoryTabContent(container) {
  var items = getFilteredHistoryItems();
  var q = window.unifiedHistory.searchQuery;

  if (!items || items.length === 0) {
    var msg = q ? 'No transactions match "' + q + '"' : 'No history yet';
    container.innerHTML = '<div style="text-align:center;padding:48px 20px;">' +
      '<i class="fas fa-inbox" style="font-size:40px;color:var(--text-muted);opacity:0.2;display:block;margin-bottom:14px;"></i>' +
      '<p style="font-size:14px;color:var(--text-muted);margin:0;">' + msg + '</p></div>';
    return;
  }

  var html = items.map(function(item) {
    if (item.type === 'sms') return renderSmsHistoryItem(item.raw);
    if (item.type === 'rent') return renderRentHistoryItem(item.raw);
    if (item.type === 'deposit') return renderDepositHistoryItem(item.raw);
    if (item.type === 'withdrawal') return renderWithdrawalHistoryItem(item.raw);
    if (item.type === 'card') return renderCardHistoryItem(item.raw);
    return '';
  }).join('');

  container.innerHTML = '<div style="display:flex;flex-direction:column;gap:10px;">' + html + '</div>';
}

// --- Renderers for SMS and Rent history (re-added for the unified view) ---

function renderSmsHistoryItem(h) {
  var service = (typeof services !== 'undefined') ? services.find(function(s) { return s.name.toLowerCase() === (h.service_name || '').toLowerCase(); }) : null;
  var ico = getServiceIconData(h.service_name, h.service_id, service ? service.icon : h.service_icon);
  var countryFlag = h.country_flag || (typeof getFlagFromPhone === 'function' ? getFlagFromPhone(h.phone, h.country_code) : '🌍');
  var phoneDisplay = (h.phone || '').charAt(0) !== '+' ? '+' + h.phone : h.phone;

  var statusColor, statusLabel;
  if (h.status === 'received' || h.status === 'success') {
    statusColor = 'var(--accent)';
    statusLabel = 'Code Received';
  } else if (h.status === 'waiting') {
    statusColor = 'var(--accent)';
    statusLabel = 'Active / Waiting';
  } else if (h.status === 'cancelled') {
    statusColor = 'var(--text-muted)';
    statusLabel = 'Cancelled';
  } else {
    statusColor = 'var(--danger)';
    statusLabel = 'Timeout';
  }

  var codeDisplay = '';
  if (h.code && (h.status === 'received' || h.status === 'success')) {
    codeDisplay = '<div style="font-family:JetBrains Mono,monospace;font-size:14px;font-weight:800;color:var(--accent);letter-spacing:2px;margin:0 8px;">' + h.code + '</div>';
  }

  var dateStr = _histDateStr(h.created_at);

  var borderStyle = h.status === 'received' ? 'border-left:3px solid var(--accent);' :
                    h.status === 'cancelled' ? 'border-left:3px solid var(--text-muted);' :
                    'border-left:3px solid var(--danger);';

  return '<div style="background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;' + borderStyle + '">' +
    '<div style="display:flex;align-items:center;gap:8px;flex:1;min-width:150px;">' +
      '<div style="font-size:18px;flex-shrink:0;">' + countryFlag + '</div>' +
      '<div style="width:28px;height:28px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;background:' + ico.bg + ';color:' + ico.color + ';">' + ico.html + '</div>' +
      '<div><div style="font-size:11px;color:var(--text-muted);">' + (h.service_name || 'Unknown') + '</div>' +
      '<div style="font-family:JetBrains Mono,monospace;font-size:13px;font-weight:700;">' + phoneDisplay + '</div></div>' +
    '</div>' +
    codeDisplay +
    '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
      _histStatusBadge(h.status, statusColor, statusLabel) +
      '<span style="font-size:11px;font-weight:700;color:var(--accent);">$' + (h.cost || 0).toFixed(2) + '</span>' +
    '</div>' +
    (dateStr ? '<div style="width:100%;font-size:10px;color:var(--text-muted);margin-top:4px;">' + dateStr + '</div>' : '') +
  '</div>';
}

function renderRentHistoryItem(r) {
  var phoneDisplay = (r.phone || '').charAt(0) !== '+' ? '+' + r.phone : r.phone;
  var dateStr = r.created_at ? new Date(String(r.created_at).replace(' ', 'T')).toLocaleDateString() : '';
  var expiresStr = r.expires_at ? new Date(String(r.expires_at).replace(' ', 'T')).toLocaleDateString() : '';

  var statusColor, statusLabel;
  if (r.status === 'cancelled') {
    statusColor = 'var(--text-muted)';
    statusLabel = 'Cancelled';
  } else if (r.status === 'expired') {
    statusColor = 'var(--danger)';
    statusLabel = 'Expired';
  } else if (r.status === 'active') {
    statusColor = 'var(--accent)';
    statusLabel = 'Active';
  } else {
    statusColor = 'var(--accent)';
    statusLabel = 'Completed';
  }

  return '<div style="background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;padding:14px;">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
      '<div style="display:flex;align-items:center;gap:10px;">' +
        '<span style="font-size:24px;">' + (r.country_flag || '🌍') + '</span>' +
        '<div><div style="font-family:JetBrains Mono,monospace;font-size:15px;font-weight:700;">' + phoneDisplay + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);">' + (r.plan_name || '1 Month') + '</div></div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:8px;">' +
        _histStatusBadge(r.status, statusColor, statusLabel) +
        '<span style="font-size:13px;font-weight:700;color:var(--accent);">$' + (r.cost || 0).toFixed(2) + '</span>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-bottom:8px;">' +
      '<span>Rented: ' + dateStr + '</span>' +
      (expiresStr ? '<span>Expires: ' + expiresStr + '</span>' : '') +
    '</div>' +
  '</div>';
}

// --- Renderers for the new transaction types ---

function _histDateStr(d) {
  if (!d) return '';
  var dateObj;
  if (typeof d === 'string') {
    dateObj = new Date(d);
    if (isNaN(dateObj.getTime())) dateObj = new Date(d.replace(' ', 'T') + 'Z');
  } else if (typeof d === 'number') {
    dateObj = new Date(d < 10000000000 ? d * 1000 : d);
  } else {
    dateObj = new Date(d);
  }
  if (isNaN(dateObj.getTime())) return '';
  return dateObj.toLocaleDateString() + ' ' + dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function _histStatusBadge(status, color, label) {
  return '<span style="font-size:10px;padding:3px 8px;border-radius:6px;font-weight:600;background:' + color + '22;color:' + color + ';white-space:nowrap;">' + label + '</span>';
}

function renderDepositHistoryItem(d) {
  var statusLower = (d.status || '').toLowerCase();
  var color = (statusLower === 'success' || statusLower === 'completed' || statusLower === 'confirmed') ? 'var(--accent)' :
              (statusLower === 'pending' || statusLower === 'processing') ? '#f59e0b' : 'var(--danger)';
  var label = d.status ? (d.status.charAt(0).toUpperCase() + d.status.slice(1)) : 'Pending';
  return '<div style="background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-left:3px solid ' + color + ';">' +
    '<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:150px;">' +
      '<div style="width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;background:var(--accent-dim);color:var(--accent);"><i class="fas fa-arrow-down"></i></div>' +
      '<div><div style="font-size:13px;font-weight:600;color:var(--text-primary);">Deposit' + (d.method ? ' · ' + (d.method === 'kora' || d.method === 'stripe' ? 'Bank / Card' : d.method === 'crypto' || d.method === 'plisio' ? 'Cryptocurrency' : d.method) : '') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);">' + (d.reference ? '#' + String(d.reference).slice(0, 12) : 'Top-up') + '</div></div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
      _histStatusBadge(d.status, color, label) +
      '<span style="font-size:13px;font-weight:700;color:var(--accent);">+$' + (d.amount || 0).toFixed(2) + '</span>' +
    '</div>' +
    (d.created_at ? '<div style="width:100%;font-size:10px;color:var(--text-muted);margin-top:4px;">' + _histDateStr(d.created_at) + '</div>' : '') +
  '</div>';
}

function renderWithdrawalHistoryItem(w) {
  var statusLower = (w.status || '').toLowerCase();
  var color = statusLower === 'completed' || statusLower === 'approved' || statusLower === 'paid' ? 'var(--accent)' :
              (statusLower === 'pending' || statusLower === 'processing') ? '#f59e0b' :
              (statusLower === 'rejected' || statusLower === 'failed') ? 'var(--danger)' : 'var(--text-muted)';
  var label = w.status ? (w.status.charAt(0).toUpperCase() + w.status.slice(1)) : 'Pending';
  return '<div style="background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-left:3px solid ' + color + ';">' +
    '<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:150px;">' +
      '<div style="width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;background:#fee2e2;color:#dc2626;"><i class="fas fa-arrow-up"></i></div>' +
      '<div><div style="font-size:13px;font-weight:600;color:var(--text-primary);">Withdrawal' + (w.method ? ' · ' + w.method : '') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);">Cash out</div></div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
      _histStatusBadge(w.status, color, label) +
      '<span style="font-size:13px;font-weight:700;color:var(--danger);">-$' + (w.amount || 0).toFixed(2) + '</span>' +
    '</div>' +
    (w.created_at ? '<div style="width:100%;font-size:10px;color:var(--text-muted);margin-top:4px;">' + _histDateStr(w.created_at) + '</div>' : '') +
  '</div>';
}

function renderCardHistoryItem(c) {
  var color = (c.status || '').toLowerCase() === 'active' ? 'var(--accent)' : 'var(--text-muted)';
  var label = c.status ? (c.status.charAt(0).toUpperCase() + c.status.slice(1)) : 'Active';
  var last4 = c.card_number ? String(c.card_number).slice(-4) : '';
  return '<div style="background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-left:3px solid ' + color + ';">' +
    '<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:150px;">' +
      '<div style="width:32px;height:32px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0;background:#fef3c7;color:#d97706;"><i class="far fa-credit-card"></i></div>' +
      '<div><div style="font-size:13px;font-weight:600;color:var(--text-primary);">Virtual Card' + (c.card_name ? ' · ' + c.card_name : '') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);">' + (last4 ? '•••• ' + last4 : 'Card purchase') + '</div></div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
      _histStatusBadge(c.status, color, label) +
      '<span style="font-size:13px;font-weight:700;color:var(--accent);">$' + (c.balance || 0).toFixed(2) + '</span>' +
    '</div>' +
    (c.created_at ? '<div style="width:100%;font-size:10px;color:var(--text-muted);margin-top:4px;">' + _histDateStr(c.created_at) + '</div>' : '') +
  '</div>';
}

function renderHistoryPage(main) {
  ensureHistoryAutoRefresh();
  var currentEmail = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  resetUnifiedHistoryForOwner(currentEmail);
  if (!window.unifiedHistory.loaded) {
    loadHistoryFromCache();
  }

  var tab = window.unifiedHistory.activeTab;
  var counts = {
    all: window.unifiedHistory.all.length,
    sms: window.unifiedHistory.sms.length,
    rent: window.unifiedHistory.rent.length,
    deposit: window.unifiedHistory.deposit.length,
    withdrawal: window.unifiedHistory.withdrawal.length,
    card: window.unifiedHistory.card.length
  };
  var totalCount = counts.all;

  var tabBtnStyle = function(t, label, count, icon) {
    var isActive = tab === t;
    return '<button class="history-tab-btn" data-tab="' + t + '" onclick="switchHistoryTab(\'' + t + '\')" style="padding:9px 6px;border-radius:10px;border:none;cursor:pointer;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:5px;transition:all 0.2s;background:' + (isActive ? 'var(--accent)' : 'var(--bg-primary)') + ';color:' + (isActive ? '#fff' : 'var(--text-secondary)') + ';">' +
      '<i class="' + icon + '" style="font-size:11px;"></i>' +
      '<span>' + label + '</span>' +
      (count > 0 ? '<span data-history-count style="font-size:10px;padding:1px 6px;border-radius:6px;background:' + (isActive ? 'rgba(255,255,255,0.2)' : 'var(--accent-dim)') + ';color:' + (isActive ? '#fff' : 'var(--accent)') + ';">' + count + '</span>' : '') +
    '</button>';
  };

  var hasCachedData = totalCount > 0;

  main.innerHTML =
    '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
      '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
        '<i class="fas fa-arrow-left"></i>' +
      '</button>' +
      '<div>' +
        '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-clock-rotate-left" style="color:var(--accent);font-size:18px;"></i>' + t('History') + '</h1>' +
        '<div style="font-size:13px;color:var(--text-muted);margin-top:4px;">' + t('All your transactions in one place') + '</div>' +
      '</div>' +
    '</div>' +

    // Search box
    '<div style="position:relative;margin-bottom:16px;">' +
      '<i class="fas fa-search" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:13px;pointer-events:none;"></i>' +
      '<input type="text" id="historySearchInput" value="' + (window.unifiedHistory.searchQuery || '').replace(/"/g, '&quot;') + '" placeholder="Search by type, amount, status, date..." oninput="filterHistory(this.value)" style="width:100%;padding:12px 40px 12px 40px;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;color:var(--text-primary);font-size:14px;font-family:inherit;outline:none;transition:all 0.2s;box-sizing:border-box;" onfocus="this.style.borderColor=\'var(--accent)\';this.style.boxShadow=\'0 0 0 3px var(--accent-dim)\'" onblur="this.style.borderColor=\'var(--border)\';this.style.boxShadow=\'none\'">' +
      (window.unifiedHistory.searchQuery ? '<button onclick="clearHistorySearch()" style="position:absolute;right:10px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:16px;padding:4px;"><i class="fas fa-times-circle"></i></button>' : '') +
    '</div>' +

    // Filter tabs (wraps on narrow screens)
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:20px;background:var(--bg-card);border:1px solid var(--border);border-radius:14px;padding:6px;">' +
      tabBtnStyle('all', 'All', counts.all, 'fas fa-list') +
      tabBtnStyle('sms', 'SMS', counts.sms, 'fas fa-comment-dots') +
      tabBtnStyle('rent', 'Rent', counts.rent, 'fas fa-phone-alt') +
      tabBtnStyle('deposit', 'Deposits', counts.deposit, 'fas fa-arrow-down') +
      tabBtnStyle('withdrawal', 'Withdrawals', counts.withdrawal, 'fas fa-arrow-up') +
      tabBtnStyle('card', 'Cards', counts.card, 'far fa-credit-card') +
    '</div>' +

    '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:20px;box-shadow:var(--shadow-sm);">' +
      '<div id="historyTabContent">' +
        (hasCachedData
          ? ''
          : '<div style="text-align:center;padding:40px 20px;"><i class="fas fa-spinner fa-spin" style="font-size:24px;color:var(--accent);display:block;margin-bottom:12px;"></i><p style="font-size:14px;color:var(--text-muted);margin:0;">Loading history...</p></div>') +
      '</div>' +
    '</div>';

  if (hasCachedData) {
    var container = document.getElementById('historyTabContent');
    if (container) renderHistoryTabContent(container);
  }

  window.loadUnifiedHistory();
}

// ====== REFERRAL PROGRAM HELPERS ======
window.generateRefCode = function(length) {
  length = length || 6;
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  var result = 'REF-';
  for (var i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

window.toggleReadMore = function() {
  var short = document.getElementById('refDescShort');
  var full = document.getElementById('refDescFull');
  var btn = document.getElementById('readMoreBtn');
  if (!short || !full || !btn) return;
  
  if (full.style.display === 'none') {
    short.style.display = 'none';
    full.style.display = 'block';
    btn.textContent = 'Read less...';
  } else {
    short.style.display = 'block';
    full.style.display = 'none';
    btn.textContent = 'Read more...';
  }
};

window.switchRefTab = function(tab) {
  var histBtn = document.getElementById('tabBtnHistory');
  var withdBtn = document.getElementById('tabBtnWithdrawals');
  var histContent = document.getElementById('refTabHistory');
  var withdContent = document.getElementById('refTabWithdrawals');
  
  if (tab === 'history') {
    if (histBtn) { histBtn.style.background = 'var(--accent)'; histBtn.style.color = '#fff'; }
    if (withdBtn) { withdBtn.style.background = 'var(--bg-primary)'; withdBtn.style.color = 'var(--text-secondary)'; }
    if (histContent) histContent.style.display = 'block';
    if (withdContent) withdContent.style.display = 'none';
  } else {
    if (withdBtn) { withdBtn.style.background = 'var(--accent)'; withdBtn.style.color = '#fff'; }
    if (histBtn) { histBtn.style.background = 'var(--bg-primary)'; histBtn.style.color = 'var(--text-secondary)'; }
    if (withdContent) withdContent.style.display = 'block';
    if (histContent) histContent.style.display = 'none';
  }
};

window.requestWithdrawal = async function() {
  var method = document.getElementById('withdrawMethod');
  var address = document.getElementById('withdrawAddress');
  var amount = document.getElementById('withdrawAmount');
  
  if (!method || !method.value) { showToast('Select withdrawal method', 'error'); return; }
  if (!address || !address.value.trim()) { showToast('Enter wallet address', 'error'); return; }
  if (!amount || parseFloat(amount.value) <= 0) { showToast('Enter valid amount', 'error'); return; }

  var btn = document.querySelector('[onclick="requestWithdrawal()"]');
  if (!btn) return;
  var originalText = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
  btn.disabled = true;

  try {
    var res = await fetch('/api/withdraw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: paymentEmail,
        method: method.value,
        address: address.value.trim(),
        amount: parseFloat(amount.value)
      })
    });
    var data = await res.json();
    
    if (data.error) {
      showToast(data.error, 'error');
    } else {
      showToast('Withdrawal request submitted!', 'success');
      method.value = '';
      address.value = '';
      amount.value = '';
      switchRefTab('withdrawals');
      loadReferralHistory();
    }
  } catch (err) {
    showToast('Network error. Please try again.', 'error');
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
};

function copyReferralLink() {
  var el = document.getElementById('referralLink');
  if (!el || !el.dataset.link) {
    showToast('Referral link not ready yet', 'error');
    return;
  }
  navigator.clipboard.writeText(el.dataset.link)
    .then(function() { showToast('Referral link copied', 'success'); })
    .catch(function() { showToast('Failed to copy', 'error'); });
}

window.loadReferralHistory = async function() {
  try {
    var res = await fetch('/api/user/' + getUserEmail());
    if (!res.ok) throw new Error('Unable to load referral data');
    var data = await res.json();

    var referralCode = data.refCode || data.referral_code || '';
    var isEmail = /[@]/.test(referralCode);

    if (!referralCode || isEmail) {
      var newCode = window.generateRefCode(6);

      try {
        var saveRes = await fetch('/api/user/refcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: paymentEmail, refCode: newCode })
        });
        var saveData = await saveRes.json();

        if (!saveData.error) {
          referralCode = newCode;
        } else {
          var linkEl = document.getElementById('referralLink');
          if (linkEl) linkEl.textContent = 'Error generating code. Contact support.';
          return;
        }
      } catch (e) {
        var linkEl2 = document.getElementById('referralLink');
        if (linkEl2) linkEl2.textContent = 'Network error.';
        return;
      }
    }

    localStorage.setItem('cachedRefCode_' + getUserEmail(), referralCode);

    var url = window.location.origin + '/?ref=' + referralCode;
    var linkElFinal = document.getElementById('referralLink');
    if (linkElFinal) {
      linkElFinal.textContent = url;
      linkElFinal.dataset.link = url;
    }

    var commEl = document.getElementById('refTotalCommissions');
    if (commEl) commEl.textContent = '$' + (data.totalCommissions || data.commissions || 0).toFixed(2);

    var countEl = document.getElementById('refCount');
    if (countEl) countEl.textContent = (data.referralCount || data.refCount || 0);

    var referrals = data.referrals || data.referralHistory || [];
    var histContainer = document.getElementById('refTabHistory');
    if (histContainer) {
      if (referrals.length === 0) {
        histContainer.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);">No referrals yet</div>';
      } else {
        histContainer.innerHTML = referrals.map(function(r) {
          var dateStr = r.date || (r.created_at ? new Date(r.created_at).toLocaleDateString() : '—');
          var email = r.email || r.referee || 'Unknown';
          
          var earnedValue = 0;
          if (r.earned !== undefined && r.earned !== null) {
            if (typeof r.earned === 'string') {
              earnedValue = parseFloat(r.earned.replace(/[^0-9.-]/g, '')) || 0;
            } else {
              earnedValue = parseFloat(r.earned) || 0;
            }
          } else if (r.commission !== undefined && r.commission !== null) {
            earnedValue = parseFloat(r.commission) || 0;
          }
          var earned = '$' + earnedValue.toFixed(2);
          
          var status = r.status || 'Pending';
          var statusColor = status === 'Paid' ? 'var(--accent)' : 'var(--warning)';
          
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);font-size:13px;">' +
            '<div><span style="color:var(--text-muted);">' + dateStr + '</span><br><span style="font-size:11px;">' + email + '</span></div>' +
            '<div style="font-weight:700;color:var(--accent);">' + earned + ' <span style="font-size:10px;color:' + statusColor + ';">(' + status + ')</span></div></div>';
        }).join('');
      }
    }

    var withdrawals = data.withdrawals || data.withdrawalHistory || [];
    var withdContainer = document.getElementById('refTabWithdrawals');
    if (withdContainer) {
      if (withdrawals.length === 0) {
        withdContainer.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No withdrawals yet</div>';
      } else {
        withdContainer.innerHTML = withdrawals.map(function(w) {
          var dateStr = w.date || (w.created_at ? new Date(w.created_at).toLocaleDateString() : '—');
          var methodLabel = w.method || 'Unknown';
          var amt = '$' + (w.amount || 0).toFixed(2);
          var status = w.status || 'Pending';
          var statusColor = status === 'Completed' ? 'var(--accent)' : status === 'Pending' ? 'var(--warning)' : 'var(--danger)';
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);font-size:13px;">' +
            '<div><span style="color:var(--text-muted);">' + dateStr + '</span><br><span style="font-size:11px;">' + methodLabel + '</span></div>' +
            '<div style="font-weight:700;color:var(--accent);">' + amt + ' <span style="font-size:10px;color:' + statusColor + ';">(' + status + ')</span></div></div>';
        }).join('');
      }
    }

  } catch (err) {
    console.log('Referral data load error (non-critical):', err.message);
  }
}

async function renderSettingsPage(main) {
  var userEmail = getUserEmail();
  var cachedRefCode = localStorage.getItem('cachedRefCode_' + userEmail) || '';
  var cachedLink = cachedRefCode ? (window.location.origin + '/?ref=' + cachedRefCode) : '';
  
  main.innerHTML =
    '<div class="page-header"><h1 class="page-title">Referral Program</h1></div>' +
    '<div style="max-width:900px;margin:0 auto;display:grid;gap:22px;">' +
      '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:26px;box-shadow:var(--shadow-sm);">' +
        '<h2 style="font-size:24px;font-weight:500;margin-bottom:9px;">Recommend the service and earn money</h2>' +
        '<div id="refDescShort">' +
          '<p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin:0;">Share your referral link with friends and earn 10% of every purchase they make.</p>' +
        '</div>' +
        '<div id="refDescFull" style="display:none;">' +
          '<p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin:0 0 12px 0;">Share your referral link with friends and earn 10% of every purchase made by users who sign up through your link. There is no limit to how much you can earn.</p>' +
          '<p style="font-size:15px;color:var(--text-secondary);line-height:1.8;margin:0;">The bonus is automatically added to your balance. Share your referral link on social media, chat, or email to grow your earnings. You can withdraw your commissions anytime via Crypto.</p>' +
        '</div>' +
        '<button class="btn btn-secondary" style="margin-top:16px;" id="readMoreBtn" onclick="toggleReadMore()">Read more...</button>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:22px;">' +
        '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:24px;box-shadow:var(--shadow-sm);">' +
          '<div style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;font-weight:500;margin-bottom:8px;">Total Commissions</div>' +
          '<div style="font-size:21px;font-weight:450;color:var(--accent);margin-bottom:4px;" id="refTotalCommissions">$0.00</div>' +
          '<div style="font-size:13px;color:var(--text-secondary);">Lifetime earnings</div>' +
        '</div>' +
        '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:12px;padding:23px;box-shadow:var(--shadow-sm);">' +
          '<div style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;font-weight:500;margin-bottom:8px;">Referral Count</div>' +
          '<div style="font-size:21px;font-weight:450;color:var(--text-primary);margin-bottom:4px;" id="refCount">0</div>' +
          '<div style="font-size:13px;color:var(--text-secondary);">Total friends invited</div>' +
        '</div>' +
      '</div>' +
      '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:24px;box-shadow:var(--shadow-sm);">' +
        '<div style="font-size:12px;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;font-weight:600;margin-bottom:8px;">Your REF code</div>' +
        '<div style="font-size:14px;color:var(--text-primary);line-height:1.6;margin-bottom:16px;word-break:break-all;" id="referralLink">' + 
          (cachedLink ? cachedLink : 'Loading...') + 
        '</div>' +
        '<button class="btn btn-primary" style="width:100%;justify-content:center;" onclick="copyReferralLink()"><i class="fas fa-copy" style="margin-right:6px;"></i> Copy referral link</button>' +
      '</div>' +
      '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:24px;box-shadow:var(--shadow-sm);">' +
        '<h3 style="font-size:18px;font-weight:600;margin-bottom:20px;"><i class="fas fa-arrow-right-from-bracket" style="color:var(--accent);margin-right:8px;"></i>Withdraw Commissions</h3>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">' +
          '<div>' +
            '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;">Withdrawal Method</label>' +
            '<select id="withdrawMethod" class="form-select" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-primary);color:var(--text-primary);font-size:14px;">' +
              '<option value="">Select method...</option>' +
              '<option value="crypto">Crypto (USDT, BTC, ETH)</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;">Withdraw ($)</label>' +
            '<input type="number" id="withdrawAmount" class="form-input" placeholder="0.00" min="1" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-primary);color:var(--text-primary);font-size:14px;">' +
          '</div>' +
        '</div>' +
        '<div style="margin-bottom:20px;">' +
          '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;">Wallet Address</label>' +
          '<input type="text" id="withdrawAddress" class="form-input" placeholder="Enter your wallet address" style="width:100%;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-primary);color:var(--text-primary);font-size:14px;">' +
        '</div>' +
        '<button class="btn btn-primary" style="width:100%;justify-content:center;padding:14px;" onclick="requestWithdrawal()"><i class="fas fa-paper-plane" style="margin-right:6px;"></i> Request Withdrawal</button>' +
      '</div>' +
      '<div style="background:var(--bg-card);border:1px solid var(--border);border-radius:18px;padding:24px;box-shadow:var(--shadow-sm);">' +
        '<div style="display:flex;gap:10px;margin-bottom:20px;border-bottom:1px solid var(--border);padding-bottom:10px;">' +
          '<button id="tabBtnHistory" onclick="switchRefTab(\'history\')" style="flex:1;padding:10px;border-radius:8px;border:none;cursor:pointer;font-weight:600;font-size:14px;background:var(--accent);color:#fff;transition:0.2s;">Referral History</button>' +
          '<button id="tabBtnWithdrawals" onclick="switchRefTab(\'withdrawals\')" style="flex:1;padding:10px;border-radius:8px;border:none;cursor:pointer;font-weight:600;font-size:14px;background:var(--bg-primary);color:var(--text-secondary);transition:0.2s;">Withdrawal History</button>' +
        '</div>' +
        '<div id="refTabHistory"><div style="text-align:center;padding:20px;color:var(--text-muted);">Loading...</div></div>' +
        '<div id="refTabWithdrawals" style="display:none;"><div style="text-align:center;padding:20px;color:var(--text-muted);">Loading...</div></div>' +
      '</div>' +
    '</div>';

  try {
    var res = await fetch('/api/user/' + userEmail);
    if (!res.ok) throw new Error('Unable to load referral data');
    var data = await res.json();

    var referralCode = data.refCode || data.referral_code || '';
    var isEmail = /[@]/.test(referralCode);

    if (!referralCode || isEmail) {
      var newCode = window.generateRefCode(6);

      try {
        var saveRes = await fetch('/api/user/refcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: userEmail, refCode: newCode })
        });
        var saveData = await saveRes.json();

        if (!saveData.error) {
          referralCode = newCode;
        } else {
          var linkEl = document.getElementById('referralLink');
          if (linkEl) linkEl.textContent = 'Error generating code. Contact support.';
          return;
        }
      } catch (e) {
        var linkEl2 = document.getElementById('referralLink');
        if (linkEl2) linkEl2.textContent = 'Network error.';
        return;
      }
    }

    localStorage.setItem('cachedRefCode_' + userEmail, referralCode);

    var url = window.location.origin + '/?ref=' + referralCode;
    var linkElFinal = document.getElementById('referralLink');
    if (linkElFinal) {
      linkElFinal.textContent = url;
      linkElFinal.dataset.link = url;
    }

    var commEl = document.getElementById('refTotalCommissions');
    if (commEl) commEl.textContent = '$' + (data.totalCommissions || data.commissions || 0).toFixed(2);

    var countEl = document.getElementById('refCount');
    if (countEl) countEl.textContent = (data.referralCount || data.refCount || 0);

    var referrals = data.referrals || data.referralHistory || [];
    var histContainer = document.getElementById('refTabHistory');
    if (histContainer) {
      if (referrals.length === 0) {
        histContainer.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);">No referrals yet</div>';
      } else {
        histContainer.innerHTML = referrals.map(function(r) {
          var dateStr = r.date || (r.created_at ? new Date(r.created_at).toLocaleDateString() : '—');
          var email = r.email || r.referee || 'Unknown';
          
          var earnedValue = 0;
          if (r.earned !== undefined && r.earned !== null) {
            if (typeof r.earned === 'string') {
              earnedValue = parseFloat(r.earned.replace(/[^0-9.-]/g, '')) || 0;
            } else {
              earnedValue = parseFloat(r.earned) || 0;
            }
          } else if (r.commission !== undefined && r.commission !== null) {
            earnedValue = parseFloat(r.commission) || 0;
          }
          var earned = '$' + earnedValue.toFixed(2);
          
          var status = r.status || 'Pending';
          var statusColor = status === 'Paid' ? 'var(--accent)' : 'var(--warning)';
          
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);font-size:13px;">' +
            '<div><span style="color:var(--text-muted);">' + dateStr + '</span><br><span style="font-size:11px;">' + email + '</span></div>' +
            '<div style="font-weight:700;color:var(--accent);">' + earned + ' <span style="font-size:10px;color:' + statusColor + ';">(' + status + ')</span></div></div>';
        }).join('');
      }
    }

    var withdrawals = data.withdrawals || data.withdrawalHistory || [];
    var withdContainer = document.getElementById('refTabWithdrawals');
    if (withdContainer) {
      if (withdrawals.length === 0) {
        withdContainer.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No withdrawals yet</div>';
      } else {
        withdContainer.innerHTML = withdrawals.map(function(w) {
          var dateStr = w.date || (w.created_at ? new Date(w.created_at).toLocaleDateString() : '—');
          var methodLabel = w.method || 'Unknown';
          var amt = '$' + (w.amount || 0).toFixed(2);
          var status = w.status || 'Pending';
          var statusColor = status === 'Completed' ? 'var(--accent)' : status === 'Pending' ? 'var(--warning)' : 'var(--danger)';
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border);font-size:13px;">' +
            '<div><span style="color:var(--text-muted);">' + dateStr + '</span><br><span style="font-size:11px;">' + methodLabel + '</span></div>' +
            '<div style="font-weight:700;color:var(--accent);">' + amt + ' <span style="font-size:10px;color:' + statusColor + ';">(' + status + ')</span></div></div>';
        }).join('');
      }
    }

  } catch (err) {
    console.log('Referral data load error (non-critical):', err.message);
  }
}

function renderHelpPage(main) {
  main.innerHTML = '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
    '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
      '<i class="fas fa-arrow-left"></i>' +
    '</button>' +
    '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-question-circle" style="color:var(--accent);font-size:18px;"></i>Help Center</h1></div>' +
    '<div style="max-width:800px;display:flex;flex-direction:column;gap:16px;">' +
    '<h2 style="font-size:18px;font-weight:600;margin-bottom:8px;">' + t('Virtual Number Service – User Guide') + '</h2>' +
    '<div style="background:linear-gradient(135deg,rgba(13,155,122,0.1),rgba(13,155,122,0.05));border:2px solid var(--accent);border-radius:12px;padding:20px;text-align:center;">' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;margin-bottom:12px;">' + t('Stay updated by joining our Telegram Channel for the latest announcements, updates, and support.') + '</p>' +
    '<a href="https://t.me/SonVerifcode" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:8px;background:var(--accent);color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;transition:all 0.3s;border:none;cursor:pointer;">' +
    '<i class="fas fa-paper-plane" style="font-size:16px;"></i>' +
    t('Join Telegram Channel') +
    '</a>' +
    '</div>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('If your purchased activations are not credited to your balance after payment, simply tap the "Restore Purchases" button in the app. If the issue continues, please contact support and provide a screenshot from your App Store or purchase history, or proof of payment from your bank for quick assistance.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('Our service is simple and easy to use. First, order a number by selecting the service you need (for example, Tinder, WhatsApp, or any supported platform) and choose your preferred country. Once the number is issued, copy it and paste it into the registration form of the selected service. When the verification SMS is sent, it will appear directly in the app. You can then copy the confirmation code and complete your registration.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.8;margin-bottom:14px;"><strong>' + t('Protect your privacy') + '</strong> — ' + t('Your personal phone number can reveal sensitive details. Using temporary numbers helps keep your identity secure.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.8;"><strong>' + t('Bypass regional restrictions') + '</strong> — ' + t('Temporary numbers from different countries allow you to register on platforms without geographic barriers.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('If you experience issues receiving SMS, wait at least 3 minutes and then cancel the activation. Your balance will be refunded automatically, and you can try purchasing another number. There are several factors that may affect message delivery. For better success rates, use a VPN or proxy that matches the country of the selected number, ensure you choose SMS verification instead of voice calls, and for some services like WhatsApp, reinstalling the app may help.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('In case your registered account gets banned, it is recommended to use mobile proxies that match the geolocation of the purchased number or a mobile user agent. Please note that we only provide virtual numbers and do not control or manage account registrations. We advise users to follow best practices and research methods to avoid account restrictions.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('Your privacy and security are important to us. Each number is assigned exclusively to one user during its usage period. SMS messages received are not shared or reused for the same service, ensuring that no one else can access your verification codes or accounts.') + '</p>' +
    '<p style="font-size:14px;color:var(--text-secondary);line-height:1.6;">' + t('If you need further assistance, our support team is available to help. Please provide detailed information and screenshots when reporting any issues to ensure a faster resolution.') + '</p>' +
    '</div>';
}

function renderContactsPage(main) {
  main.innerHTML = '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
    '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
      '<i class="fas fa-arrow-left"></i>' +
    '</button>' +
    '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-headset" style="color:var(--accent);font-size:18px;"></i>Contacts</h1></div>' +
    '<div style="max-width:600px;display:flex;flex-direction:column;gap:16px;">' +
    '<div class="stat-card" style="padding:24px;">' +
    '<h3 style="font-size:16px;font-weight:600;margin-bottom:16px;">Get in Touch</h3>' +
    '<div style="display:flex;flex-direction:column;gap:12px;">' +
    '<div style="display:flex;align-items:center;gap:12px;">' +
    '<i class="fas fa-envelope" style="color:var(--accent);font-size:18px;"></i>' +
    '<div><div style="font-size:14px;font-weight:600;">Email</div><div style="font-size:14px;color:var(--text-secondary);">support@sonverify.com</div></div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:12px;">' +
    '<i class="fas fa-telegram" style="color:var(--accent);font-size:18px;"></i>' +
    '<div><div style="font-size:14px;font-weight:600;">Telegram</div><div style="font-size:14px;color:var(--text-secondary);">Getsonverify</div></div>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '</div>';
}

/* ===== Deposit / Add Funds ===== */
var selectedDepositAmount = 0;
var selectedPaymentMethod = 'usdt';
var selectedCryptoCurrency = 'trx';

var depositMethodInfo = {
  usdt: {
    title: 'USDT-TRC20',
    subtitle: 'Confirmation: 5-10 minutes',
    note: 'Send USDT via TRC20 network only. Do not use ERC20 or BEP20 networks.'
  },
  stripe: {
    title: 'Bank Transfer / Card',
    subtitle: 'Confirmation: 1-5 minutes',
    note: 'Pay via Bank Transfer, Mobile Money, Visa, or Mastercard. Select your currency below.'
  },
  crypto: {
    title: 'Cryptocurrency',
    subtitle: 'Confirmation: 5-30 minutes depending on network',
    note: 'Pay with BTC, ETH, LTC, DOGE, BNB, SOL and more through our secure gateway.'
  }
};

var bankTransferCurrencies = [
  { code: 'NGN', name: 'Nigerian Naira (₦)', flag: '🇳🇬' },
  { code: 'GHS', name: 'Ghana Cedi (₵)', flag: '🇬🇭' },
  { code: 'KES', name: 'Kenyan Shilling (KSh)', flag: '🇰🇪' },
  { code: 'ZAR', name: 'South African Rand (R)', flag: '🇿🇦' },
  { code: 'UGX', name: 'Ugandan Shilling (USh)', flag: '🇺🇬' },
  { code: 'TZS', name: 'Tanzanian Shilling (TSh)', flag: '🇹🇿' },
  { code: 'RWF', name: 'Rwandan Franc (FRw)', flag: '🇷🇼' },
  { code: 'XOF', name: 'West African CFA (CFA)', flag: '🇸🇳' },
  { code: 'XAF', name: 'Central African CFA (CFA)', flag: '🇨🇲' },
  { code: 'EGP', name: 'Egyptian Pound (E£)', flag: '🇪🇬' },
  { code: 'MAD', name: 'Moroccan Dirham (MAD)', flag: '🇲🇦' }
];

var selectedBankCurrency = 'NGN';

var cryptoOptions = [
  { id: 'TRX', name: 'TRON' },
  { id: 'BTC', name: 'Bitcoin' },
  { id: 'ETH', name: 'Ethereum' },
  { id: 'LTC', name: 'Litecoin' },
  { id: 'DOGE', name: 'Dogecoin' },
  { id: 'BNB', name: 'BNB Chain' },
  { id: 'SOL', name: 'Solana' }
];

function getBankCurrencyPickerHTML() {
  return '<div id="bankCurrencyPicker" style="margin-bottom:16px;">' +
    '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:8px;">Select Payment Currency</label>' +
    '<div class="dep-bank-grid">' +
    bankTransferCurrencies.map(function(c) {
      var isSelected = c.code === selectedBankCurrency;
      return '<div class="bank-currency-pick" onclick="selectBankCurrency(\'' + c.code + '\', this)" style="border:1px solid ' + (isSelected ? 'var(--accent)' : 'var(--border)') + ';border-radius:8px;cursor:pointer;font-weight:600;background:' + (isSelected ? 'var(--accent-dim)' : 'var(--bg-primary)') + ';color:' + (isSelected ? 'var(--accent)' : 'var(--text-secondary)') + ';transition:all 0.2s;display:flex;align-items:center;gap:6px;">' +
        '<span style="font-size:16px;">' + c.flag + '</span><span>' + c.name + '</span></div>';
    }).join('') +
    '</div>' +
    '<div style="margin-top:8px;font-size:11px;color:var(--text-muted);display:flex;align-items:center;gap:5px;">' +
    '<i class="fas fa-shield-alt" style="color:var(--accent);"></i> Bank Transfer & Mobile Money available</div>' +
  '</div>';
}

function getCryptoPickerHTML() {
  return '<div id="cryptoPicker" style="margin-bottom:16px;">' +
    '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:8px;">Select cryptocurrency</label>' +
    '<div class="dep-crypto-grid">' +
    cryptoOptions.map(function(c) {
      var isSelected = c.id === selectedCryptoCurrency;
      return '<div class="crypto-pick" onclick="selectCryptoCurrency(\'' + c.id + '\', this)" style="border:1px solid ' + (isSelected ? 'var(--accent)' : 'var(--border)') + ';border-radius:8px;cursor:pointer;font-weight:600;background:' + (isSelected ? 'var(--accent-dim)' : 'var(--bg-primary)') + ';color:' + (isSelected ? 'var(--accent)' : 'var(--text-secondary)') + ';transition:all 0.2s;text-align:center;">' + c.name + '</div>';
    }).join('') +
    '</div>' +
    '<div style="margin-top:8px;font-size:11px;color:var(--text-muted);display:flex;align-items:center;gap:5px;">' +
    '<i class="fas fa-shield-alt" style="color:var(--accent);"></i> Payments processed securely</div>' +
  '</div>';
}

window.selectBankCurrency = function(currencyCode, el) {
  selectedBankCurrency = currencyCode;
  document.querySelectorAll('.bank-currency-pick').forEach(function(opt) {
    opt.style.background = 'var(--bg-primary)';
    opt.style.border = '1px solid var(--border)';
    opt.style.color = 'var(--text-secondary)';
  });
  el.style.background = 'var(--accent-dim)';
  el.style.border = '2px solid var(--accent)';
  el.style.color = 'var(--accent)';
  updateBankAmountPreview();
};

function updateBankAmountPreview() {
  var rates = { NGN: 1500, GHS: 15, KES: 150, ZAR: 18, UGX: 3700, TZS: 2500, RWF: 1300, XOF: 600, XAF: 600, EGP: 30, MAD: 10 };
  var rate = rates[selectedBankCurrency] || 1;
  var localAmount = Math.round(selectedDepositAmount * rate);
  
  var currencySymbols = { NGN: '₦', GHS: '₵', KES: 'KSh', ZAR: 'R', UGX: 'USh', TZS: 'TSh', RWF: 'FRw', XOF: 'CFA', XAF: 'CFA', EGP: 'E£', MAD: 'MAD' };
  var symbol = currencySymbols[selectedBankCurrency] || '';
  
  var previewEl = document.getElementById('bankAmountPreview');
  if (previewEl) {
    previewEl.innerHTML = '<i class="fas fa-exchange-alt" style="margin-right:6px;"></i> You will pay: <strong>' + symbol + localAmount.toLocaleString() + ' ' + selectedBankCurrency + '</strong> (≈ $' + selectedDepositAmount.toFixed(2) + ' USD)';
    previewEl.style.display = 'block';
  }
}

function selectCryptoCurrency(currencyId, el) {
  selectedCryptoCurrency = currencyId;
  document.querySelectorAll('.crypto-pick').forEach(function(opt) {
    opt.style.background = 'var(--bg-primary)';
    opt.style.border = '1px solid var(--border)';
    opt.style.color = 'var(--text-secondary)';
  });
  el.style.background = 'var(--accent-dim)';
  el.style.border = '2px solid var(--accent)';
  el.style.color = 'var(--accent)';
  updatePayButton();
}

function renderDepositPage(main) {
  var method = depositMethodInfo[selectedPaymentMethod] || depositMethodInfo.usdt;
  var cryptoPickerBlock = (selectedPaymentMethod === 'crypto') ? getCryptoPickerHTML() : '';
  var bankCurrencyBlock = (selectedPaymentMethod === 'stripe') ? getBankCurrencyPickerHTML() : '';

  if (!document.getElementById('depositResponsiveStyles')) {
    var style = document.createElement('style');
    style.id = 'depositResponsiveStyles';
    style.textContent = 
      '.dep-page-wrap { max-width:980px; width:100%; margin:0 auto; display:grid; gap:20px; }' +
      '.dep-cards-grid { display:grid; grid-template-columns:1fr; gap:12px; }' +
      '.dep-amount-row { display:flex; flex-wrap:wrap; gap:8px; }' +
      '.dep-amount-row .dep-amt { flex:1 1 calc(50% - 4px); min-width:0; text-align:center; box-sizing:border-box; }' +
      '.dep-input-wrap { width:100%; box-sizing:border-box; }' +
      '.dep-input-wrap input { width:100%; box-sizing:border-box; }' +
      '.dep-method-card { padding:20px !important; cursor:pointer; transition:all 0.2s; box-sizing:border-box; }' +
      '.dep-method-card .dep-card-btn { width:100%; padding:10px; font-size:13px; box-sizing:border-box; margin-top:14px; }' +
      '.dep-bank-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }' +
      '.bank-currency-pick { box-sizing:border-box; font-size:12px !important; padding:10px !important; }' +
      '.dep-crypto-grid { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }' +
      '.crypto-pick { box-sizing:border-box; font-size:12px !important; padding:10px !important; }' +
      '@media (min-width:640px) {' +
        '.dep-cards-grid { grid-template-columns:repeat(3,1fr); }' +
        '.dep-amount-row .dep-amt { flex:0 0 auto; }' +
        '.dep-bank-grid { grid-template-columns:repeat(3,1fr); }' +
        '.dep-crypto-grid { grid-template-columns:repeat(4,1fr); }' +
      '}';
    document.head.appendChild(style);
  }

  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  var cached = email ? localStorage.getItem('cachedBalance_' + email) : null;

  main.innerHTML = 
    '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
      '<button onclick="goToPage(\'numbers\')" aria-label="' + t('Back') + '" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
        '<i class="fas fa-arrow-left"></i>' +
      '</button>' +
      '<div>' +
        '<h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-wallet" style="color:var(--accent);font-size:18px;"></i>' + t('Top Up Balance') + '</h1>' +
        '<div style="font-size:13px;color:var(--text-muted);margin-top:4px;">' + t('Current balance') + ': <strong id="depositCurrentBalance">$' + (cached ? parseFloat(cached).toFixed(2) : '0.00') + '</strong></div>' +
      '</div>' +
    '</div>' +
    '<div class="dep-page-wrap">' +
      '<div class="dep-cards-grid">' +
        '<div class="stat-card dep-method-card" style="' + (selectedPaymentMethod === 'usdt' ? 'border:2px solid var(--accent);box-shadow:0 0 20px var(--accent-dim);' : '') + '" onclick="selectPaymentMethod(\'usdt\', this)">' +
          '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">' +
            '<div style="width:40px;height:40px;border-radius:12px;background:rgba(38,161,123,0.15);display:flex;align-items:center;justify-content:center;color:#26a17b;flex-shrink:0;"><i class="fas fa-money-bill-wave" style="font-size:16px;"></i></div>' +
            '<div><div style="font-size:15px;font-weight:700;">USDT-TRC20</div><div style="font-size:12px;color:var(--text-muted);">5-10 min confirmation</div></div>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">Send USDT via TRC20 network. Low fees, fast confirmation.</div>' +
          '<button class="btn btn-outline dep-meth dep-card-btn" data-method="usdt" onclick="event.stopPropagation();selectPaymentMethod(\'usdt\', this)" style="' + (selectedPaymentMethod === 'usdt' ? 'background:var(--accent);color:#fff;border:none;' : '') + '">Select</button>' +
        '</div>' +
        '<div class="stat-card dep-method-card" style="' + (selectedPaymentMethod === 'stripe' ? 'border:2px solid var(--accent);box-shadow:0 0 20px var(--accent-dim);' : '') + '" onclick="selectPaymentMethod(\'stripe\', this)">' +
          '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">' +
            '<div style="width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;background:rgba(0,175,193,0.1);color:#00afc1;"><i class="fas fa-university" style="font-size:16px;"></i></div>' +
            '<div><div style="font-size:15px;font-weight:700;">Bank / Card</div><div style="font-size:12px;color:var(--text-muted);">1-5 min confirmation</div></div>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">Bank Transfer, Mobile Money, Visa, Mastercard.</div>' +
          '<button class="btn btn-outline dep-meth dep-card-btn" data-method="stripe" onclick="event.stopPropagation();selectPaymentMethod(\'stripe\', this)" style="' + (selectedPaymentMethod === 'stripe' ? 'background:var(--accent);color:#fff;border:none;' : '') + '">Select</button>' +
        '</div>' +
        '<div class="stat-card dep-method-card" style="' + (selectedPaymentMethod === 'crypto' ? 'border:2px solid var(--accent);box-shadow:0 0 20px var(--accent-dim);' : '') + '" onclick="selectPaymentMethod(\'crypto\', this)">' +
          '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">' +
            '<div style="width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0;background:rgba(247,147,26,0.1);color:#f7931a;"><i class="fas fa-coins" style="font-size:16px;"></i></div>' +
            '<div><div style="font-size:15px;font-weight:700;">Cryptocurrency</div><div style="font-size:12px;color:var(--text-muted);">5-30 min confirmation</div></div>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">BTC, ETH, LTC, DOGE, BNB, SOL and more.</div>' +
          '<button class="btn btn-outline dep-meth dep-card-btn" data-method="crypto" onclick="event.stopPropagation();selectPaymentMethod(\'crypto\', this)" style="' + (selectedPaymentMethod === 'crypto' ? 'background:var(--accent);color:#fff;border:none;' : '') + '">Select</button>' +
        '</div>' +
      '</div>' +
      '<div class="stat-card" style="padding:20px;">' +
        '<div style="margin-bottom:20px;">' +
          '<div id="depositMethodTitle" style="font-size:17px;font-weight:700;margin-bottom:4px;">Top Up By ' + method.title + '</div>' +
          '<div id="depositMethodSubtitle" style="font-size:13px;color:var(--text-muted);">' + method.subtitle + '</div>' +
        '</div>' +
        '<div class="dep-amount-row" style="margin-bottom:16px;">' +
          '<button class="btn btn-outline dep-amt" data-amount="5" onclick="selectDepositAmount(5,this)">$5</button>' +
          '<button class="btn btn-outline dep-amt" data-amount="10" onclick="selectDepositAmount(10,this)">$10</button>' +
          '<button class="btn btn-outline dep-amt" data-amount="20" onclick="selectDepositAmount(20,this)">$20</button>' +
          '<button class="btn btn-outline dep-amt" data-amount="50" onclick="selectDepositAmount(50,this)">$50</button>' +
          '<button class="btn btn-outline dep-amt" data-amount="100" onclick="selectDepositAmount(100,this)">$100</button>' +
        '</div>' +
        bankCurrencyBlock +
        cryptoPickerBlock +
        '<div id="bankAmountPreview" style="display:none;padding:12px 14px;background:rgba(13,155,122,0.08);border:1px solid rgba(13,155,122,0.2);border-radius:10px;margin-bottom:16px;font-size:13px;color:var(--accent);"></div>' +
        '<div class="dep-input-wrap" style="margin-bottom:16px;">' +
          '<label style="display:block;font-size:13px;font-weight:600;margin-bottom:8px;">Custom amount (USD)</label>' +
          '<input type="number" id="customAmount" placeholder="US$" min="2" max="1000" style="padding:14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-primary);font-size:15px;outline:none;" oninput="selectCustomAmount(this.value)">' +
        '</div>' +
        '<div style="padding:14px;background:var(--bg-primary);border:1px solid var(--border);border-radius:12px;margin-bottom:20px;">' +
          '<ul style="margin:0;padding:0 0 0 16px;color:var(--text-secondary);font-size:13px;line-height:1.8;">' +
            '<li id="cryptoMinNote">Note that the minimum amount is: US$2</li>' +
            '<li id="depositHintNote">' + method.note + '</li>' +
          '</ul>' +
        '</div>' +
        '<button class="btn btn-primary" style="width:100%;padding:14px;font-size:14px;" onclick="processDeposit()" id="depositPayBtn">Pay $' + selectedDepositAmount.toFixed(2) + '</button>' +
      '</div>' +
      '<div class="stat-card" style="padding:20px;">' +
        '<h3 style="font-size:15px;font-weight:600;margin-bottom:14px;display:flex;align-items:center;gap:8px;">' +
          '<i class="fas fa-clock-rotate-left" style="color:var(--accent);"></i> Recent Deposits' +
        '</h3>' +
        '<div id="depositHistoryList"><div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">Loading...</div></div>' +
      '</div>' +
    '</div>';

  updateDepositDetails();
  initDepositPage();

  if (selectedPaymentMethod === 'stripe') {
    setTimeout(function() { updateBankAmountPreview(); }, 100);
  }
}

function initDepositPage() {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : null;
  if (email) {
    var cached = localStorage.getItem('cachedBalance_' + email);
    if (cached) {
      var el = document.getElementById('depositCurrentBalance');
      if (el) el.textContent = '$' + parseFloat(cached).toFixed(2);
    }
    loadDepositHistory();
    fetch('/api/user/' + email).then(function(r) { return r.json(); }).then(function(d) {
      if (d.balance !== undefined) {
        var el = document.getElementById('depositCurrentBalance');
        if (el) el.textContent = '$' + parseFloat(d.balance).toFixed(2);
      }
    }).catch(function() {});
    return;
  }
  loadDepositHistory();
  document.querySelectorAll('.dep-meth').forEach(function(btn) {
    if (btn.dataset.method === selectedPaymentMethod) {
      btn.style.background = 'var(--accent-dim)';
      btn.style.border = '2px solid var(--accent)';
      btn.dataset.sel = '1';
    }
  });
}

function updateDepositDetails() {
  var method = depositMethodInfo[selectedPaymentMethod] || depositMethodInfo.usdt;
  var titleEl = document.getElementById('depositMethodTitle');
  var subtitleEl = document.getElementById('depositMethodSubtitle');
  var hintNote = document.getElementById('depositHintNote');
  var minNote = document.getElementById('cryptoMinNote');
  if (titleEl) titleEl.textContent = 'Top Up By ' + method.title;
  if (subtitleEl) subtitleEl.textContent = method.subtitle;
  if (hintNote) hintNote.textContent = method.note;
  if (minNote) {
    if (selectedPaymentMethod === 'usdt') {
      minNote.textContent = 'Note that the minimum amount for USDT TRC-20 is: US$5';
    } else if (selectedPaymentMethod === 'stripe') {
      minNote.textContent = 'Note that the minimum amount for card/bank payment is: US$2';
    } else {
      minNote.textContent = 'Note that the minimum amount is: US$2';
    }
  }
  updatePayButton();
}

function selectDepositAmount(amount, el) {
  selectedDepositAmount = amount;
  var customInput = document.getElementById('customAmount');
  if (customInput) customInput.value = '';
  document.querySelectorAll('.dep-amt').forEach(function(btn) {
    btn.style.background = 'var(--bg-primary)';
    btn.style.border = '1px solid var(--border)';
    delete btn.dataset.sel;
  });
  el.style.background = 'var(--accent-dim)';
  el.style.border = '2px solid var(--accent)';
  el.dataset.sel = '1';
  updatePayButton();
  if (selectedPaymentMethod === 'stripe') updateBankAmountPreview();
}

function selectCustomAmount(value) {
  var num = parseFloat(value);
  if (num > 0) {
    selectedDepositAmount = num;
    document.querySelectorAll('.dep-amt').forEach(function(btn) {
      btn.style.background = 'var(--bg-primary)';
      btn.style.border = '1px solid var(--border)';
      delete btn.dataset.sel;
    });
    updatePayButton();
    if (selectedPaymentMethod === 'stripe') updateBankAmountPreview();
  }
}

function selectPaymentMethod(method, el) {
  selectedPaymentMethod = method;
  document.querySelectorAll('.dep-meth').forEach(function(opt) {
    opt.style.background = 'var(--bg-primary)';
    opt.style.border = '1px solid var(--border)';
    delete opt.dataset.sel;
  });
  el.style.background = 'var(--accent-dim)';
  el.style.border = '2px solid var(--accent)';
  el.dataset.sel = '1';
  renderDepositPage(document.getElementById('mainContent'));
}

function updatePayButton() {
  var btn = document.getElementById('depositPayBtn');
  if (btn) {
    var label = 'Pay';
    if (selectedPaymentMethod === 'usdt') {
      label = 'Pay with USDT TRC-20';
    } else if (selectedPaymentMethod === 'stripe') {
      label = 'Pay with Card';
    } else if (selectedPaymentMethod === 'crypto') {
      var found = cryptoOptions.find(function(c) { return c.id === selectedCryptoCurrency; });
      label = 'Pay with ' + (found ? found.name : 'Crypto');
    }
    btn.innerHTML = '<i class="fas fa-lock" style="font-size:13px;"></i> ' + label + ' $' + selectedDepositAmount.toFixed(2) + ' Securely';
  }
}

async function processDeposit() {
  var paymentEmail = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!paymentEmail) { showToast('Please sign in again', 'error'); return; }

  if (selectedDepositAmount < 2) {
    showToast('Minimum deposit is $2.00', 'error');
    return;
  }

  if (selectedPaymentMethod === 'usdt' && selectedDepositAmount < 5) {
    showToast('Minimum for USDT TRC-20 is $5.00', 'error');
    return;
  }

  var btn = document.getElementById('depositPayBtn');
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating payment...';
  btn.disabled = true;

  try {
    var endpoint, payload, redirectField;

    if (selectedPaymentMethod === 'stripe') {
      endpoint = '/api/deposit/kora';
      payload = {
        email: paymentEmail,
        amount: selectedDepositAmount,
        currency: selectedBankCurrency
      };
      redirectField = 'payment_link';

    } else if (selectedPaymentMethod === 'usdt') {
      endpoint = '/api/deposit/plisio';
      payload = {
        email: paymentEmail,
        amount: selectedDepositAmount,
        pay_currency: 'USDT_TRX'
      };
      redirectField = 'invoice_url';

    } else {
      endpoint = '/api/deposit/plisio';
      payload = {
        email: paymentEmail,
        amount: selectedDepositAmount,
        pay_currency: selectedCryptoCurrency
      };
      redirectField = 'invoice_url';
    }

    showDepositLoadingOverlay();

    var res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    var data = await res.json();

    if (data.error) {
      hideDepositLoadingOverlay();
      showToast(data.error, 'error');
    } else if (data[redirectField]) {
      window.location.href = data[redirectField];
    } else {
      hideDepositLoadingOverlay();
      showToast('Unexpected response from payment provider', 'error');
    }
  } catch (err) {
    hideDepositLoadingOverlay();
    showToast('Error: ' + err.message, 'error');
  }

  updatePayButton();
  btn.disabled = false;
}

function showDepositLoadingOverlay() {
  hideDepositLoadingOverlay();
  var overlay = document.createElement('div');
  overlay.id = 'depositLoadingOverlay';
  overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:99999;display:flex;align-items:center;justify-content:center;';
  overlay.innerHTML = '<div style="background:var(--bg-card);padding:40px 50px;border-radius:20px;text-align:center;max-width:340px;box-shadow:0 20px 60px rgba(0,0,0,0.3);">' +
    '<div style="width:60px;height:60px;border:4px solid var(--accent);border-top-color:transparent;border-radius:50%;animation:depositSpinner 1s linear infinite;margin:0 auto 20px;"></div>' +
    '<h3 style="color:var(--text-primary);font-size:18px;margin:0 0 10px 0;">Redirecting to Payment...</h3>' +
    '<p style="color:var(--text-secondary);font-size:14px;margin:0;">Please wait, do not close this page.</p>' +
  '</div>';
  
  if (!document.getElementById('depositSpinnerStyle')) {
    var style = document.createElement('style');
    style.id = 'depositSpinnerStyle';
    style.textContent = '@keyframes depositSpinner { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }';
    document.head.appendChild(style);
  }
  
  document.body.appendChild(overlay);
}

function hideDepositLoadingOverlay() {
  var overlay = document.getElementById('depositLoadingOverlay');
  if (overlay) overlay.remove();
}

async function loadDepositHistory() {
  try {
    var res = await fetch('/api/deposits/' + getUserEmail());
    var deposits = await res.json();
    var container = document.getElementById('depositHistoryList');
    if (!container) return;
    if (deposits.length === 0) {
      container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No deposits yet</div>';
      return;
    }
    window.depositHistoryData = deposits;
    container.innerHTML = deposits.map(function(d) {
      var statusColor = d.status === 'completed' ? 'var(--accent)' : d.status === 'pending' ? 'var(--warning)' : 'var(--danger)';
      var statusText = d.status === 'completed' ? 'Completed' : d.status === 'pending' ? 'Pending' : d.status === 'declined' ? 'Declined' : d.status === 'cancelled' ? 'Cancelled' : 'Failed';
      if (d.status === 'declined') statusColor = '#e65100';
      if (d.status === 'cancelled') statusColor = 'var(--text-muted)';
      var methodLabels = {
        kora: 'Bank / Card',
        usdt_trx: 'USDT TRC-20',
        usdt: 'USDT',
        btc: 'BTC',
        eth: 'ETH',
        ltc: 'LTC',
        doge: 'DOGE',
        bnb: 'BNB',
        sol: 'SOL',
        trx: 'TRX'
      };
      var methodLabel = methodLabels[d.method] || methodLabels[d.pay_currency] || d.method || 'Unknown';
      var date = new Date(d.created_at);
      var timeStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      var bgColor = d.status === 'completed' ? 'var(--accent-dim)' : d.status === 'pending' ? 'rgba(212,136,6,0.08)' : d.status === 'cancelled' ? 'rgba(0,0,0,0.04)' : 'rgba(217,48,37,0.06)';
      return '<div style="display:flex;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid var(--border);">' +
        '<div style="flex:1;"><div style="font-size:13px;font-weight:600;">$' + d.amount.toFixed(2) + ' <span style="font-size:11px;color:var(--text-muted);font-weight:400;">' + methodLabel + '</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);">' + timeStr + '</div></div>' +
        '<span style="font-size:11px;padding:3px 10px;border-radius:6px;font-weight:600;background:' + bgColor + ';color:' + statusColor + ';">' + statusText + '</span></div>';
    }).join('');
  } catch (err) {}
}

window.loadHistory = function() {
  var email = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!email) return;
  
  fetch('/api/numbers/history/' + email)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (Array.isArray(data)) {
        window.activeNumbers = data.filter(function(n) { return n.status === 'waiting'; });
        if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
          renderMainContent();
        }
      }
    })
    .catch(function(err) {
      console.warn('Failed to load history:', err);
    });
};


window.goToPage = function(page) {
  window.currentPage = page;
  if (typeof renderMainContent === 'function') {
    renderMainContent();
  }
  // If you have a sidebar, update it here
  var navLinks = document.querySelectorAll('[data-page]');
  navLinks.forEach(function(link) {
    link.classList.remove('active');
    if (link.dataset.page === page) {
      link.classList.add('active');
    }
  });
};

// ===== BUY LOGIC =====
window.selectedBuyService = null;

window.openModalById = function(serviceId) {
  var service = services.find(function(s) { return s.id === serviceId; });
  
  if (!service) {
    console.error("Service not found for ID:", serviceId);
    showToast('Error: Service not found', 'error');
    return;
  }

  window.selectedBuyService = service;
  window.modalRealPrice = service.price;
  window.modalServiceAvailable = true;

  var countryOptions = countries.map(function(c) {
    return '<option value="' + c.code + '">' + c.flag + ' ' + c.name + '</option>';
  }).join('');

  var mi = getServiceIconData(service.name, service.id, service.icon);

  var modalHTML = '<div class="modal-overlay show" id="buyModalOverlay" onclick="if(event.target===this)closeBuyModal()">' +
    '<div class="modal" style="width:440px;max-height:90vh;overflow-y:auto;">' +
      '<div class="modal-header">' +
        '<h2 class="modal-title">Get Virtual Number</h2>' +
        '<button class="modal-close" onclick="closeBuyModal()"><i class="fas fa-times"></i></button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="service-image-preview" id="servicePreview" style="display:' + (service.image ? 'flex' : 'none') + ';">' +
          '<img id="serviceImage" src="' + (service.image || '') + '" alt="' + service.name + '" onerror="this.parentElement.style.display=\'none\'">' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:14px;margin-bottom:20px;padding:14px;background:var(--bg-primary);border-radius:12px;border:1px solid var(--border);">' +
        '<div style="width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:18px;background:' + mi.bg + ';color:' + mi.color + ';">' + mi.html + '</div>' +
          '<div style="flex:1;">' +
            '<div style="font-size:16px;font-weight:700;">' + service.name + '</div>' +
            '<div id="modalPriceDisplay" style="font-size:13px;color:var(--accent);font-weight:600;">$' + service.price.toFixed(2) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Country / Region</label>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            '<div style="position:relative;">' +
              '<i class="fas fa-search" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:12px;pointer-events:none;"></i>' +
              '<input type="text" id="countrySearch" placeholder="' + t('Search country...') + '" aria-label="' + t('Search country...') + '" style="width:100%;padding:10px 10px 10px 34px;background:var(--bg-card);border:1px solid var(--border);border-radius:12px;color:var(--text-primary);font-size:12px;font-family:inherit;outline:none;" oninput="filterCountries(this.value)">' +
            '</div>' +
            '<select class="form-select" id="countrySelect" onchange="updateModalPrice()">' + countryOptions + '</select>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button class="btn btn-secondary" onclick="closeBuyModal()">Cancel</button>' +
        '<button class="btn btn-primary" id="finalBuyBtn" onclick="executeBuyNumber()"><i class="fas fa-phone-alt"></i> Get Number</button>' +
      '</div>' +
    '</div>' +
  '</div>';

  var existing = document.getElementById('buyModalOverlay');
  if (existing) existing.remove();

  document.body.insertAdjacentHTML('beforeend', modalHTML);

  var searchInput = document.getElementById('countrySearch');
  if (searchInput) {
    searchInput.addEventListener('input', filterCountries);
  }

  updateModalPrice();
};

function filterCountries(query) {
  var select = document.getElementById('countrySelect');
  if (!select) return;
  
  var queryLower = query.toLowerCase().trim();
  var options = select.querySelectorAll('option');
  var firstVisible = null;
  
  for (var i = 0; i < options.length; i++) {
    options[i].style.display = 'none';
  }
  
  if (queryLower === '') {
    for (var i = 0; i < options.length; i++) {
      options[i].style.display = '';
      if (!firstVisible) firstVisible = options[i];
    }
  } else {
    var searchTerms = queryLower.split(/\s+/);
    
    for (var i = 0; i < options.length; i++) {
      var option = options[i];
      var text = option.textContent.toLowerCase();
      var value = option.value.toLowerCase();
      
      var matches = searchTerms.some(function(term) {
        return text.indexOf(term) !== -1 || value.indexOf(term) !== -1;
      });
      
      if (matches) {
        option.style.display = '';
        if (!firstVisible) firstVisible = option;
      }
    }
  }
  
  if (firstVisible) {
    select.value = firstVisible.value;
    updateModalPrice();
  } else if (queryLower !== '') {
    select.value = '';
    var priceEl = document.getElementById('modalPriceDisplay');
    if (priceEl) {
      priceEl.textContent = 'Select a country';
      priceEl.style.color = 'var(--text-muted)';
    }
  }
}

window.closeBuyModal = function() {
  var modal = document.getElementById('buyModalOverlay');
  if (modal) modal.remove();
  window.selectedBuyService = null;
};

window.updateModalPrice = function() {
  var service = window.selectedBuyService;
  if (!service) return;

  var countryDropdown = document.getElementById('countrySelect');
  var countryCode = countryDropdown ? countryDropdown.value : 'us';
  var priceEl = document.getElementById('modalPriceDisplay');
  var buyBtn = document.getElementById('finalBuyBtn');
  if (!priceEl) return;

  var cached = (typeof priceCache !== 'undefined') ? priceCache[countryCode] : null;
  
  if (cached && Object.keys(cached).length > 0) {
    var cachedPrice = cached[service.id];
    
    if (cachedPrice !== undefined && cachedPrice !== null) {
      window.modalRealPrice = cachedPrice;
      window.modalServiceAvailable = true;
      priceEl.textContent = '$' + cachedPrice.toFixed(2);
      priceEl.style.color = 'var(--accent)';
      if (buyBtn) { 
        buyBtn.disabled = false; 
        buyBtn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number'; 
      }
      return; 
    } else {
      window.modalServiceAvailable = false;
      priceEl.textContent = 'Not available';
      priceEl.style.color = 'var(--danger)';
      if (buyBtn) { buyBtn.disabled = true; buyBtn.innerHTML = '<i class="fas fa-ban"></i> Unavailable'; }
      return; 
    }
  }

  window.modalRealPrice = 0;
  window.modalServiceAvailable = false;
  priceEl.textContent = 'Loading...';
  priceEl.style.color = 'var(--text-muted)';
  if (buyBtn) { 
    buyBtn.disabled = true; 
    buyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking...'; 
  }

  if (typeof fetchPricesForCountry === 'function') {
    fetchPricesForCountry(countryCode).then(function(prices) {
      if (!document.getElementById('buyModalOverlay')) return;
      var currentCountry = document.getElementById('countrySelect');
      if (!currentCountry || currentCountry.value !== countryCode) return;
      
      if (prices && Object.keys(prices).length > 0) {
        var fetchedPrice = prices[service.id];
        
        if (fetchedPrice !== undefined && fetchedPrice !== null) {
          window.modalRealPrice = fetchedPrice;
          window.modalServiceAvailable = true;
          priceEl.textContent = '$' + fetchedPrice.toFixed(2);
          priceEl.style.color = 'var(--accent)';
          if (buyBtn) { 
            buyBtn.disabled = false; 
            buyBtn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number'; 
          }
        } else {
          window.modalServiceAvailable = false;
          priceEl.textContent = 'Not available';
          priceEl.style.color = 'var(--danger)';
          if (buyBtn) { buyBtn.disabled = true; buyBtn.innerHTML = '<i class="fas fa-ban"></i> Unavailable'; }
        }
      }
    }).catch(function() {
      priceEl.textContent = 'Error loading price';
      priceEl.style.color = 'var(--danger)';
    });
  }
};

window.executeBuyNumber = function() {
  if (!window.selectedBuyService || !window.selectedBuyService.id) {
    showToast('Please select a service.', 'error');
    return;
  }

  var userEmail = (typeof getUserEmail === 'function') ? getUserEmail() : '';
  if (!userEmail) {
    showToast('Please sign in before getting a number.', 'error');
    return;
  }

  if (!window.modalServiceAvailable) {
    showToast('This service is not available for the selected country.', 'error');
    var btn = document.getElementById('finalBuyBtn');
    if (btn) { btn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number'; btn.disabled = false; }
    return;
  }

  var serviceCode = window.selectedBuyService.id;
  var serviceName = window.selectedBuyService.name;
  var servicePrice = window.modalRealPrice;
  
  var countryDropdown = document.getElementById('countrySelect');
  var countryCode = countryDropdown ? countryDropdown.value : 'us';
  
  var countryData = countries.find(function(c) { return c.code === countryCode; });
  var countryFlag = countryData ? countryData.flag : '🏳️';
  var countryName = countryData ? countryData.name : 'Unknown';
  var serviceIcon = window.selectedBuyService.icon || '';

  var btn = document.getElementById('finalBuyBtn');
  if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...'; btn.disabled = true; }

  if (userEmail) {
    fetch('/api/user/' + userEmail)
      .then(function(res) { return res.json(); })
      .then(function(userData) {
        var serverBalance = parseFloat(userData.balance) || 0;
        window.updateBalanceDisplay(serverBalance);
        
        if (serverBalance < servicePrice) {
          var shortage = (servicePrice - serverBalance).toFixed(2);
          showToast('Insufficient balance! Need $' + servicePrice.toFixed(2) + ', have $' + serverBalance.toFixed(2) + '. Deposit $' + shortage + ' more.', 'error');
          if (btn) {
            btn.innerHTML = '<i class="fas fa-plus-circle"></i> Deposit $' + shortage;
            btn.disabled = false;
            btn.onclick = function() { closeBuyModal(); goToPage('deposit'); };
          }
          return;
        }
        
        proceedWithPurchase();
      })
      .catch(function(err) {
        console.error('Balance check failed:', err);
        proceedWithPurchase();
      });
  } else {
    proceedWithPurchase();
  }
  
  function proceedWithPurchase() {
    var smsBusCountryId = null;
    if (typeof getSmsBusCountryId === 'function') {
      smsBusCountryId = getSmsBusCountryId(countryCode);
    }
    var smsBusServiceCode = null;
    if (typeof getSmsBusServiceCode === 'function') {
      smsBusServiceCode = getSmsBusServiceCode(serviceCode);
    }
    
    console.log('SMS-Bus params:', {
      countryCode: countryCode,
      countryId: smsBusCountryId,
      serviceCode: serviceCode,
      apiServiceCode: smsBusServiceCode,
      email: userEmail,
      cost: servicePrice
    });
    
    if (!smsBusCountryId) {
      showToast('Country not supported. Code: ' + countryCode, 'error');
      if (btn) { btn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number'; btn.disabled = false; }
      return;
    }
    
    if (!smsBusServiceCode) {
      showToast('Service not supported. Code: ' + serviceCode, 'error');
      if (btn) { btn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number'; btn.disabled = false; }
      return;
    }
    
    if (btn) { btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Getting number...'; }
    
    fetch('/api/numbers/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: userEmail,
        serviceName: serviceName,
        serviceId: serviceCode,
        serviceIcon: serviceIcon,
        countryCode: countryCode,
        countryFlag: countryFlag,
        countryName: countryName,
        providerCountryId: smsBusCountryId,
        providerProjectId: smsBusServiceCode
      })
    }).then(function(res) {
      return res.json().then(function(data) {
        if (!res.ok || data.error) throw new Error(data.error || 'Failed to get number');
        return data;
      });
    })
      .then(function(result) {
        if (result.balance !== undefined) {
          window.updateBalanceDisplay(result.balance);
        } else {
          if (typeof loadBalance === 'function') loadBalance();
        }
        
        window.activeNumbers.unshift({
          id: result.id,
          phone: result.phone,
          service_name: serviceName,
          service_id: serviceCode,
          service_icon: serviceIcon,
          country_code: countryCode,
          country_flag: countryFlag,
          status: 'waiting',
          code: null,
          cost: result.cost || servicePrice,
          created_at: new Date().toISOString(),
          total_time: 300,
          time_left: 300
        });

        closeBuyModal();
        showToast('Number ' + result.phone + ' activated', 'success');
        if (typeof goToPage === 'function') goToPage('numbers');
        else if (typeof renderMainContent === 'function') renderMainContent();
        
        setTimeout(function() {
          var activeSection = document.getElementById('activeNumbersSection');
          if (activeSection) activeSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 100);
        
        if (typeof loadNumbers === 'function') {
          loadNumbers().catch(function() {});
        }
      })
      .catch(function(err) {
        console.error('Buy error:', err);
        
        var errorMsg = err.message || 'Failed to get number';
        
        if (errorMsg.includes('409') || errorMsg.toLowerCase().includes('no numbers') || errorMsg.toLowerCase().includes('available')) {
          errorMsg = 'No numbers available for this service/country. Try a different country or try again later.';
        } else if (errorMsg.includes('402') || errorMsg.toLowerCase().includes('insufficient') || errorMsg.toLowerCase().includes('balance')) {
          errorMsg = 'Provider balance too low. Please contact support.';
        } else if (errorMsg.includes('404') || errorMsg.toLowerCase().includes('not found')) {
          errorMsg = 'Service or country not available on provider.';
        } else if (errorMsg.includes('400')) {
          errorMsg = 'Invalid request. Please try again.';
        }
        
        showToast(errorMsg, 'error');
      })
      .finally(function() {
        if (btn) {
          btn.innerHTML = '<i class="fas fa-phone-alt"></i> Get Number';
          btn.disabled = false;
          btn.onclick = window.executeBuyNumber;
        }
      });
  }
};

// ===== RENT PAGE HANDLER (Delegates to page-extra.js) =====
function renderRentPage(main) {
  // Check if page-extra.js is loaded and has the real function
  if (typeof window.loadRentPageData === 'function') {
    // Show loading state first
    main.innerHTML = '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
      '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
        '<i class="fas fa-arrow-left"></i>' +
      '</button>' +
      '<div><h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-calendar-alt" style="color:var(--accent);font-size:18px;"></i>Rent Number</h1>' +
      '<p style="font-size:13px;color:var(--text-muted);margin-top:4px;">Get a dedicated number for extended use</p></div></div>' +
      '<div style="display:flex;align-items:center;justify-content:center;padding:60px 20px;">' +
      '<i class="fas fa-spinner fa-spin" style="font-size:24px;color:var(--accent);margin-right:12px;"></i>' +
      '<span style="color:var(--text-muted);">Loading rental page...</span></div>';
    
    // Call the real function from page-extra.js
    window.loadRentPageData(main).catch(function(err) {
      console.error('Failed to load rent page:', err);
      main.innerHTML = '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
        '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
          '<i class="fas fa-arrow-left"></i>' +
        '</button>' +
        '<h1 class="page-title" style="font-size:22px;font-weight:800;">Rent Number</h1></div>' +
        '<div style="padding:48px 20px;text-align:center;">' +
        '<i class="fas fa-exclamation-triangle" style="font-size:48px;color:var(--danger);opacity:0.3;margin-bottom:16px;display:block;"></i>' +
        '<p style="font-size:16px;color:var(--danger);margin:0;">Failed to load rental page</p>' +
        '<p style="font-size:13px;color:var(--text-muted);margin-top:8px;">Please refresh the page or contact support</p></div>';
    });
  } else {
    // page-extra.js not loaded yet - show placeholder
    main.innerHTML = '<div class="page-header" style="display:flex;align-items:center;gap:14px;margin-bottom:22px;">' +
      '<button onclick="goToPage(\'numbers\')" aria-label="Back" style="background:var(--bg-card);border:1px solid var(--border);border-radius:50%;width:42px;height:42px;display:grid;place-items:center;cursor:pointer;color:var(--text-primary);font-size:15px;flex-shrink:0;">' +
        '<i class="fas fa-arrow-left"></i>' +
      '</button>' +
      '<div><h1 class="page-title" style="display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;"><i class="fas fa-calendar-alt" style="color:var(--accent);font-size:18px;"></i>Rent Number</h1>' +
      '<p style="font-size:13px;color:var(--text-muted);margin-top:4px;">Get a dedicated number for extended use</p></div></div>' +
      '<div style="display:flex;align-items:center;justify-content:center;padding:60px 20px;">' +
      '<i class="fas fa-spinner fa-spin" style="font-size:24px;color:var(--accent);margin-right:12px;"></i>' +
      '<span style="color:var(--text-muted);">Loading rental module...</span></div>';
    
    // Try again after a short delay
    setTimeout(function() {
      if (typeof window.loadRentPageData === 'function') {
        window.loadRentPageData(main).catch(function(err) {
          console.error('Failed to load rent page on retry:', err);
        });
      } else {
        console.warn('page-extra.js still not loaded after delay');
      }
    }, 500);
  }
}

// ===== SMS POLLING - Two-pass with double-check pattern =====
if (!window._smsPollActive) {
  window._smsPollActive = true;
  
  setInterval(function() {
    var currentNumbers = window.activeNumbers || [];
    if (currentNumbers.length === 0) return;
    
    var now = Date.now();
    var numbersToCheck = []; // ✅ FIRST PASS: collect numbers
    
    currentNumbers.forEach(function(n) {
      if (n.status !== 'waiting') return;
      if (n._expiredHandled) return;
      
      var normalizedPhone = (n.phone || '').replace(/[^\d]/g, '');
      var lockKey = normalizedPhone || n.id;
      if (lockKey && window._expiredHandledIds && window._expiredHandledIds.has(lockKey)) {
        return; // Already handled
      }
      
      var realId = n.provider_request_id || n.id;
      if (!realId) return;
      
      var idString = String(realId).trim();
      if (idString.length < 8) {
        // Invalid ID - mark and skip silently
        n._expiredHandled = true;
        if (lockKey) window._expiredHandledIds.add(lockKey);
        return;
      }
      
      // Throttle: don't check more often than every 10 seconds
      if (!n._lastCheck) n._lastCheck = 0;
      if (now - n._lastCheck < 10000) return;
      n._lastCheck = now;
      
      numbersToCheck.push(n); // Queue for API check
    });
    
    // ✅ SECOND PASS: make API calls (after iteration is complete)
    numbersToCheck.forEach(function(n) {
      var realId = n.provider_request_id || n.id;
      
      fetch('/api/v2/status?request_id=' + realId)
        .then(function(r) { return r.json(); })
        .then(function(json) {
          // ✅ DOUBLE-CHECK: verify not handled by another path
          var normalizedPhone = (n.phone || '').replace(/[^\d]/g, '');
          var lockKey = normalizedPhone || n.id;
          if (lockKey && window._expiredHandledIds && window._expiredHandledIds.has(lockKey)) {
            return; // Another path handled it
          }
          
          // Verify still in active list and still waiting
          var current = (window.activeNumbers || []).find(function(a) { 
            return a.id === n.id || a.provider_request_id === n.id;
          });
          if (!current || current.status !== 'waiting') return;
          
          if (json.code === 200 && json.data && String(json.data).length >= 4) {
            var code = String(json.data).trim();
            current.status = 'received';
            current.code = code;
            current.sms_text = 'Your verification code is ' + code;
            current.codeReceivedAt = new Date().toISOString();
            
            // ✅ Mark as handled to prevent expiration
            if (lockKey) window._expiredHandledIds.add(lockKey);
            
            fetch('/api/numbers/' + current.id + '/code', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: code, smsText: current.sms_text, codeReceivedAt: current.codeReceivedAt })
            }).catch(function() {});
            
            if (typeof startGracePeriod === 'function') startGracePeriod(current.id);
            showToast('SMS received! Code: ' + code, 'success');
            
            if (window.currentPage === 'numbers' && typeof renderMainContent === 'function') {
              renderMainContent();
            }
          } 
          else if (json.code === 50102 || json.code === 50103) {
            // Use the improved handleExpiredNumber
            window.handleExpiredNumber(current);
          }
        })
        .catch(function() {
          // Silent fail
        });
    });
  }, 5000);
}
