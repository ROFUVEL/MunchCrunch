const fs = require('fs');
const path = require('path');
const vm = require('vm');

test.each(['profile.js', 'api.js'])('%s: выход и повторный вход сохраняют общую корзину и точку', async file => {
  const cart = JSON.stringify([{ dishId: 1, name: 'Бургер', price: 290, quantity: 2 }]);
  const storage = new Map([
    ['userId', '1'], ['userPhone', '79999999999'], ['branchId', '2'], ['cart', cart]
  ]);
  const session = new Map([['verifyPhone', '79999999999']]);
  const wrapStorage = map => ({
    getItem: key => map.get(key) || null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  });
  const page = vm.createContext({
    getApiUrl: () => '/api',
    currentUser: { id: 1 },
    updateAuthLinks: jest.fn(),
    refreshSession: jest.fn().mockResolvedValue({ id: 1 }),
    localStorage: wrapStorage(storage),
    sessionStorage: wrapStorage(session),
    window: { location: {} },
    document: { getElementById: () => ({ value: '2468', innerText: '' }) },
    showNotice: jest.fn(),
    fetch: jest.fn().mockResolvedValue({ ok: true, json: async () => ({ userId: 1 }) })
  });
  const readScript = name => fs.readFileSync(path.join(__dirname, '../../frontend/js', name), 'utf8');
  vm.runInContext(readScript(file).replace(/(?:loadProfile|initBranchesPage)\(\);\s*$/, ''), page);

  await page.logout();

  expect(storage.has('userId')).toBe(false);
  expect(storage.has('userPhone')).toBe(false);
  expect(session.has('verifyPhone')).toBe(false);
  expect(page.window.location.href).toBe('login.html');
  expect(storage.get('cart')).toBe(cart);
  expect(storage.get('branchId')).toBe('2');

  // Гостевая корзина после выхода остаётся той же при повторном входе.
  const guestCart = JSON.parse(cart);
  guestCart[0].quantity = 3;
  storage.set('cart', JSON.stringify(guestCart));
  session.set('verifyPhone', '79999999999');
  vm.runInContext(readScript('verify.js').replace('const API_URL = getApiUrl();', '').replace(/initVerify\(\);\s*$/, ''), page);
  await page.loadVerifyPage();
  await page.verifyCode();

  expect(storage.has('userId')).toBe(false);
  expect(page.refreshSession).toHaveBeenCalled();
  expect(storage.get('branchId')).toBe('2');
  expect(JSON.parse(storage.get('cart'))).toEqual(guestCart);
  expect(page.window.location.href).toBe('menu.html');
});
