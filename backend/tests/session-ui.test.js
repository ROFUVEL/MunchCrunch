const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test.each([true, false])('Навигация использует ответ сервера (вход: %s), игнорируя подменённый localStorage', async loggedIn => {
  const storage = new Map([['userId', '999'], ['cart', 'saved cart'], ['branchId', '2']]);
  const authLink = {}, guestLink = {};
  const page = vm.createContext({
    localStorage: { removeItem: key => storage.delete(key) },
    fetch: jest.fn().mockResolvedValue({ ok: loggedIn, status: loggedIn ? 200 : 401, json: async () => ({ id: 1 }) }),
    window: { addEventListener: jest.fn() },
    document: { querySelectorAll: selector => selector === '[data-auth-only]' ? [authLink] : [guestLink] }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../frontend/js/api.js'), 'utf8'), page);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../frontend/js/ui.js'), 'utf8'), page);
  await vm.runInContext('authReady', page);
  expect(authLink.hidden).toBe(!loggedIn);
  expect(guestLink.hidden).toBe(loggedIn);
  expect(storage.has('userId')).toBe(false);
  expect(storage.get('cart')).toBe('saved cart');
  expect(storage.get('branchId')).toBe('2');
});
