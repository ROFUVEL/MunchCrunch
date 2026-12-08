const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('Гость собирает корзину, выбирает точку и открывает меню выбранного ресторана', async () => {
  const storage = new Map();
  const page = vm.createContext({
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
  for (const file of ['api.js', 'cart-storage.js', 'menu.js']) {
    const source = fs.readFileSync(path.join(__dirname, '../../frontend/js', file), 'utf8');
    vm.runInContext(source.replace(/initMenuPage\(\);\s*$/, ''), page);
  }
  await page.initMenuPage();
  expect(page.fetch).toHaveBeenCalledWith('/api/catalog', expect.objectContaining({ credentials: 'same-origin' }));
  page.updateQuantity({ id: 1, name: 'Бургер', price: '290.00' }, 1);
  expect(page.getCart()).toEqual([{ dishId: 1, name: 'Бургер', price: '290.00', quantity: 1 }]);
  const branches = fs.readFileSync(path.join(__dirname, '../../frontend/js/branches.js'), 'utf8');
  vm.runInContext(branches.replace(/initBranchesPage\(\);\s*$/, ''), page);
  page.selectBranch(1);
  expect(storage.get('branchId')).toBe('1');
  expect(page.showNotice).toHaveBeenCalledWith('Точка выбрана', 'success');
  expect(page.window.location.href).toBeUndefined();
  await page.initMenuPage();
  expect(page.fetch).toHaveBeenCalledWith('/api/menu?branchId=1', expect.objectContaining({ credentials: 'same-origin' }));
  expect(page.getCart()).toEqual([{ dishId: 1, name: 'Бургер', price: '290.00', quantity: 1 }]);
  page.goToCart();
  expect(page.window.location.href).toBe('cart.html');
});
