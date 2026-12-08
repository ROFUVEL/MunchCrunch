// HTTP client only: page scripts manage UI, session state and localStorage.
const api = (() => {
  async function request(path, options = {}) {
    const baseUrl = (window.APP_CONFIG?.API_URL || '/api').replace(/\/$/, '');
    let response;
    try {
      response = await fetch(baseUrl + path, { credentials: 'same-origin', ...options });
    } catch {
      throw new Error('Ошибка сети. Проверьте подключение и повторите попытку.');
    }

    let data;
    try {
      data = await response.json();
    } catch {
      const error = new Error(response.ok
        ? 'Сервер вернул некорректный JSON'
        : `Ошибка запроса (${response.status})`);
      error.status = response.status;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(typeof data?.error === 'string'
        ? data.error : `Ошибка запроса (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function send(path, method, data) {
    return request(path, {
      method,
      ...(data === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
    });
  }

  return Object.freeze({
    requestCode: phone => send('/login', 'POST', { phone }),
    verifyCode: (phone, code) => send('/verify', 'POST', { phone, code }),
    logout: () => send('/logout', 'POST'),
    getUserProfile: () => request('/me', { cache: 'no-store' }),
    updateEmail: email => send('/me', 'PATCH', { email }),
    getBranches: () => request('/branches'),
    getCategories: () => request('/categories'),
    getCatalog: () => request('/catalog'),
    getMenu: branchId => request('/menu?branchId=' + encodeURIComponent(branchId)),
    createOrder: ({ branchId, items }) => send('/orders', 'POST', {
      branchId: Number(branchId),
      items: items.map(({ dishId, quantity }) => ({ dishId, quantity }))
    }),
    getUserOrders: () => request('/me/orders'),
    getUserOrder: orderId => request('/me/orders/' + encodeURIComponent(orderId)),
    getOrderItems: orderId => request('/me/orders/' + encodeURIComponent(orderId) + '/items'),
    cancelOrder: orderId => send('/me/orders/' + encodeURIComponent(orderId) + '/cancel', 'POST')
  });
})();
