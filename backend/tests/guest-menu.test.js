const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('Гость открывает общий каталог, добавляет блюдо и получает уведомление при выборе точки', async () => {
  const storage = new Map();
  const page = vm.createContext({
    getApiUrl: () => '/api',
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, String(value))
    },
    window: { location: {} },
    document: { getElementById: () => null, querySelector: () => null },
    fetch: jest.fn().mockResolvedValue({ ok: true, json: async () => [] }),
    showNotice: jest.fn(),
    console
  });
  for (const file of ['cart-storage.js', 'menu.js']) {
    const source = fs.readFileSync(path.join(__dirname, '../../frontend/js', file), 'utf8');
    vm.runInContext(source.replace(/initMenuPage\(\);\s*$/, ''), page);
  }
  await page.initMenuPage();
  expect(page.fetch).toHaveBeenCalledWith('/api/catalog');
  page.updateQuantity({ id: 1, name: 'Бургер', price: '290.00' }, 1);
  expect(page.getCart()).toEqual([{ dishId: 1, name: 'Бургер', price: '290.00', quantity: 1 }]);
  const branches = fs.readFileSync(path.join(__dirname, '../../frontend/js/branches.js'), 'utf8');
  vm.runInContext(branches.replace('const API_URL = getApiUrl();', '').replace(/initBranchesPage\(\);\s*$/, ''), page);
  page.selectBranch(1);
  expect(storage.has('branchId')).toBe(false);
  expect(page.showNotice).toHaveBeenCalledWith('Войдите в аккаунт, чтобы выбрать ресторан', 'info');
  expect(page.window.location.href).toBeUndefined();
});
