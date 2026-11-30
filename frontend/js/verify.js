const API_URL = getApiUrl();

let currentPhone = null;

async function loadVerifyPage() {
  currentPhone = sessionStorage.getItem('verifyPhone');
  
  if (!currentPhone) {
    showNotice('Введите телефон, войдите заново', 'error');
    window.location.href = 'login.html';
    return;
  }
  
  document.getElementById('phone-display').innerText = currentPhone;
}

async function verifyCode() {
  const code = document.getElementById('code').value;
  
  if (!code || code.length !== 4) {
    showNotice('Введите 4-значный код', 'error');
    return;
  }
  
  
  try {
    const res = await fetch(`${API_URL}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        phone: currentPhone,
        code: code 
      })
    });
    
    const data = await res.json().catch(() => ({}));
    
    if (!res.ok) {
      showNotice(data.error || 'Ошибка подтверждения', 'error');
      return;
    }
    
    await refreshSession();
    
    sessionStorage.removeItem('verifyPhone');
    
    showNotice('Вход выполнен успешно!', 'success');
    
    window.location.href = 'menu.html';
    
  } catch (e) {
    showNotice('Ошибка сервера', 'error');
  }
}

async function resendCode() {
  if (!currentPhone) return;
  
  try {
    const res = await fetch(`${API_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: currentPhone })
    });
    
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ошибка отправки кода');
    
    showNotice('Новый код выведен в консоль сервера', 'success');
  } catch (e) {
    showNotice(e.message || 'Ошибка отправки кода', 'error');
  }
}

function initVerify() {
  const verifyBtn = document.getElementById('verify-btn');
  if (verifyBtn) verifyBtn.addEventListener('click', verifyCode);
  
  const resendBtn = document.getElementById('resend-btn');
  if (resendBtn) resendBtn.addEventListener('click', resendCode);
  
  loadVerifyPage();
}

initVerify();
