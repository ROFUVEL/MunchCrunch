async function loadProfile() {
  await authReady;
  const userId = currentUser?.id;
  
  if (!userId) {
    window.location.href = 'login.html';
    return;
  }
  
  try {
    const user = await api.getUserProfile();
    renderProfile(user);
  } catch (e) {
    if (e.status === 401) { window.location.href = 'login.html'; return; }
    const container = document.getElementById('profile');
    if (container) {
      container.innerHTML = '<div class="card" role="alert">Не удалось загрузить профиль. Попробуйте обновить страницу.</div>';
    }
  }
}

function renderProfile(user) {
  const container = document.getElementById('profile');
  if (!container) return;
  
  
  container.innerHTML = `
    <div class="card">
      <h3>Информация о пользователе</h3>
      <p><strong>Телефон:</strong> ${user.phone}</p>
      <form id="profile-email-form">
        <label for="profile-email"><strong>Электронная почта:</strong></label>
        <input id="profile-email" name="email" type="email" autocomplete="email" maxlength="254" placeholder="example@mail.ru">
        <button type="submit">Сохранить почту</button>
      </form>
      
      <div class="actions actions-spaced">
        <button id="view-orders-btn" class="secondary">Мои заказы</button>
        <button id="logout-btn" class="logout-button">Выйти</button>
      </div>
    </div>
  `;
  
  const emailInput = document.getElementById('profile-email');
  emailInput.value = user.email || '';
  document.getElementById('profile-email-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    try {
      const data = await api.updateEmail(emailInput.value.trim());
      emailInput.value = data.email || '';
      showNotice('Почта сохранена', 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  const ordersBtn = document.getElementById('view-orders-btn');
  if (ordersBtn) {
    ordersBtn.addEventListener('click', () => {
      window.location.href = 'orders.html';
    });
  }
  
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', logout);
  }
}

async function logout() {
  try {
    await api.logout();
  } catch { showNotice('Не удалось выйти. Повторите попытку.', 'error'); return; }
  currentUser = null;
  updateAuthLinks();
  localStorage.removeItem('userId');
  localStorage.removeItem('userPhone');
  sessionStorage.removeItem('verifyPhone');
  showNotice('Вы вышли из системы', 'success');
  window.location.href = 'login.html';
}

loadProfile();
