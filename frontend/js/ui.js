function getNoticeEl() {
  let el = document.getElementById('notice');
  if (!el) {
    el = document.createElement('div');
    el.id = 'notice';
    el.className = 'notice notice--hidden';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.insertBefore(el, document.body.firstChild);
  }
  return el;
}

function showNotice(message, variant = 'info') {
  const el = getNoticeEl();
  el.className = `notice notice--${variant}`;
  el.textContent = message;
  window.clearTimeout(el.__hideTimer);
  el.__hideTimer = window.setTimeout(() => {
    el.className = 'notice notice--hidden';
    el.textContent = '';
  }, 3500);
}

function getApiUrl() {
  return window.APP_CONFIG && window.APP_CONFIG.API_URL
    ? window.APP_CONFIG.API_URL
    : '/api';
}

function updateAuthLinks() {
  const isLoggedIn = Boolean(currentUser);
  document.querySelectorAll('[data-auth-only]').forEach(el => {
    el.hidden = !isLoggedIn;
  });
  document.querySelectorAll('[data-guest-only]').forEach(el => {
    el.hidden = isLoggedIn;
  });
}

// Authentication state is loaded from the server, never from localStorage.
let currentUser = null;
localStorage.removeItem('userId');
localStorage.removeItem('userPhone');
async function refreshSession() {
  const response = await fetch(getApiUrl() + '/me', { cache: 'no-store' });
  if (!response.ok && response.status !== 401) throw new Error('Не удалось проверить вход');
  currentUser = response.ok ? await response.json() : null;
  updateAuthLinks();
  return currentUser;
}
const authReady = refreshSession().catch(() => { updateAuthLinks(); return null; });
window.addEventListener('pageshow', () => { refreshSession().catch(() => {}); });
window.addEventListener('focus', () => { refreshSession().catch(() => {}); });
