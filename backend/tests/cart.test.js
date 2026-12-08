const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(
  path.join(__dirname, '../../frontend/js/cart.js'), 'utf8'
);
const storageSource = fs.readFileSync(
  path.join(__dirname, '../../frontend/js/cart-storage.js'), 'utf8'
);

function createPage() {
  const storage = new Map();
  const page = vm.createContext({
    authReady: Promise.resolve(),
    currentUser: { id: 1 },
    updateAuthLinks: jest.fn(),
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    },
    window: { location: {} },
    document: { getElementById: () => null },
    fetch: jest.fn(),
    showNotice: jest.fn(),
    console,
    setTimeout: jest.fn()
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../frontend/js/api.js'), 'utf8'), page);
  vm.runInContext(storageSource, page);
  vm.runInContext(source.replace(/initCartPage\(\);\s*$/, ''), page);
  // Для этих проверок достаточно логики корзины без отрисовки HTML.
  vm.runInContext('renderCart = () => {};', page);
  storage.set('userId', '1');
  storage.set('branchId', '2');
  page.saveCart([
    { dishId: 1, name: 'Бургер', price: 290, quantity: 2 },
    { dishId: 2, name: 'Десерт', price: 200, quantity: 1 }
  ]);
  return page;
}

test.each([null, '2'])('Гость с точкой %s может менять корзину и выбирать ресторан, но не оформлять заказ', async branchId => {
  const page = createPage();
  page.currentUser = null;
  page.localStorage.removeItem('userId');
  page.localStorage.removeItem('branchId');
  if (branchId) page.localStorage.setItem('branchId', branchId);
  page.changeQty(0, 1);
  expect(page.getCart()[0].quantity).toBe(3);
  await page.checkout();
  expect(page.showNotice).toHaveBeenCalledWith('Войдите в аккаунт, чтобы оформить заказ', 'info');
  expect(page.window.location.href).toBeUndefined();
  page.chooseBranch();
  expect(page.window.location.href).toBe('branches.html');
  expect(page.fetch).not.toHaveBeenCalled();
});

test('Без выбранной точки оформление переводит к выбору ресторана и сохраняет корзину', async () => {
  const page = createPage();
  page.localStorage.removeItem('branchId');
  const cart = page.getCart();

  await page.checkout();

  expect(page.window.location.href).toBe('branches.html');
  expect(page.fetch).not.toHaveBeenCalled();
  expect(page.getCart()).toEqual(cart);
});

test('С выбранной точкой заказ оформляется без перехода к выбору ресторана', async () => {
  const page = createPage();
  page.saveCart([{ dishId: 1, name: 'Бургер', price: 290, quantity: 2 }]);
  page.fetch.mockImplementation(async url => url.startsWith('/api/menu')
    ? { ok: true, json: async () => [{ id: 1, name: 'Бургер', price: 290 }] }
    : { ok: true, json: async () => ({ id: 10 }) });

  await page.checkout();

  expect(page.fetch).toHaveBeenCalledWith('/api/orders', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ branchId: 2, items: [{ dishId: 1, quantity: 2 }] })
  }));
  expect(page.window.location.href).toBeUndefined();
  expect(page.localStorage.getItem('branchId')).toBe('2');
  expect(page.getCart()).toEqual([]);
  page.setTimeout.mock.calls[0][0]();
  expect(page.window.location.href).toBe('orders.html');
});

test.each(['{', '{}', 'null', '"text"', '[null]', '[{"dishId":1}]',
  '[{"dishId":1,"name":"Бургер","quantity":1.5,"price":290}]',
  '[{"dishId":1,"name":"Бургер","quantity":1,"price":"invalid"}]'
])('Повреждённая корзина %s не останавливает страницу', savedCart => {
  const page = createPage();
  page.localStorage.setItem('cart', savedCart);
  expect(page.getCart()).toEqual([]);
  expect(page.localStorage.getItem('cart')).toBeNull();
  expect(page.localStorage.getItem('userId')).toBe('1');
  expect(page.localStorage.getItem('branchId')).toBe('2');
  expect(page.showNotice).toHaveBeenCalledTimes(1);
  expect(page.getCart()).toEqual([]);
  expect(page.showNotice).toHaveBeenCalledTimes(1);
});

test.each([0, '0.00', 290, '310.00'])('Корректная цена %j сохраняется при чтении корзины', price => {
  const page = createPage();
  const cart = [{ dishId: 1, name: 'Бургер', price, quantity: 2 }];
  page.saveCart(cart);
  expect(page.getCart()).toEqual(cart);
  expect(page.showNotice).not.toHaveBeenCalled();
});

test('Смена ресторана обновляет цену и сохраняет недоступные блюда и количество', async () => {
  const page = createPage();
  page.fetch.mockResolvedValue({ ok: true, json: async () => [{ id: 1, name: 'Бургер', price: '310.00' }] });

  expect(await page.refreshCart()).toBe(true);
  expect(page.fetch).toHaveBeenCalledWith('/api/menu?branchId=2', expect.objectContaining({ credentials: 'same-origin' }));
  expect(page.getCart()).toEqual([
    { dishId: 1, name: 'Бургер', price: '310.00', quantity: 2 },
    { dishId: 2, name: 'Десерт', price: 200, quantity: 1 }
  ]);
  await page.checkout();
  expect(page.fetch.mock.calls.every(([url]) => url.startsWith('/api/menu'))).toBe(true);

  // В другом ресторане ранее недоступное блюдо снова можно заказать.
  page.localStorage.setItem('branchId', '3');
  page.fetch.mockResolvedValue({ ok: true, json: async () => [
    { id: 1, name: 'Бургер', price: 300 },
    { id: 2, name: 'Десерт', price: 210 }
  ] });
  await page.refreshCart();
  expect(vm.runInContext('availableDishIds', page)).toEqual([1, 2]);
  expect(page.getCart()[1].price).toBe(210);
});

test('Ошибка проверки меню сохраняет корзину и запрещает отправку заказа', async () => {
  const page = createPage();
  const originalCart = page.getCart();
  page.fetch.mockRejectedValue(new Error('Нет сети'));

  await page.checkout();

  expect(page.getCart()).toEqual(originalCart);
  expect(vm.runInContext('checkedBranchId', page)).toBeNull();
  expect(page.fetch).toHaveBeenCalledTimes(1);
  expect(page.showNotice).toHaveBeenCalledWith(expect.stringContaining('Не удалось проверить'), 'error');
});

test('Изменение цены перед оформлением требует повторного подтверждения суммы', async () => {
  const page = createPage();
  page.saveCart([{ dishId: 1, name: 'Бургер', price: 290, quantity: 2 }]);
  page.fetch.mockResolvedValue({ ok: true, json: async () => [{ id: 1, name: 'Бургер', price: 310 }] });

  await page.checkout();

  expect(page.fetch).toHaveBeenCalledTimes(1);
  expect(page.getCart()[0].price).toBe(310);
  expect(page.showNotice).toHaveBeenCalledWith(expect.stringContaining('Цены изменились'), 'info');
});

test('Повторное нажатие во время запроса не создаёт второй заказ', async () => {
  const page = createPage();
  page.saveCart([{ dishId: 1, name: 'Бургер', price: 290, quantity: 2 }]);
  let finishOrder;
  let orderStarted;
  const started = new Promise(resolve => { orderStarted = resolve; });
  page.fetch.mockImplementation(url => {
    if (url.startsWith('/api/menu')) {
      return Promise.resolve({ ok: true, json: async () => [{ id: 1, name: 'Бургер', price: 290 }] });
    }
    orderStarted();
    return new Promise(resolve => { finishOrder = resolve; });
  });

  const firstClick = page.checkout();
  await page.checkout(); // Меню ещё проверяется.
  await started;
  await page.checkout(); // Заказ ещё отправляется.
  page.changeQty(0, 1);
  page.removeItem(0);
  expect(page.getCart()[0].quantity).toBe(2);
  expect(page.fetch.mock.calls.filter(([url]) => url === '/api/orders')).toHaveLength(1);
  finishOrder({ ok: true, json: async () => ({ id: 1 }) });
  await firstClick;
  expect(page.getCart()).toEqual([]);
  expect(vm.runInContext('isSubmittingOrder', page)).toBe(false);
});

test('После отказа сервера можно повторить оформление', async () => {
  const page = createPage();
  page.saveCart([{ dishId: 1, name: 'Бургер', price: 290, quantity: 2 }]);
  page.fetch.mockImplementation(async url => url.startsWith('/api/menu')
    ? { ok: true, json: async () => [{ id: 1, name: 'Бургер', price: 290 }] }
    : { ok: false, json: async () => ({ error: 'Попробуйте позже' }) });
  await page.checkout();
  expect(vm.runInContext('isSubmittingOrder', page)).toBe(false);
  expect(page.getCart()).toHaveLength(1);
  await page.checkout();
  expect(page.fetch.mock.calls.filter(([url]) => url === '/api/orders')).toHaveLength(2);
});
