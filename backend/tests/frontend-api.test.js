const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const frontend = path.join(__dirname, '../../frontend');
const source = fs.readFileSync(path.join(frontend, 'js/api.js'), 'utf8');

function client(response, config) {
  // No DOM, storage or UI globals: the HTTP client must work independently.
  const context = vm.createContext({
    window: { APP_CONFIG: config },
    fetch: jest.fn().mockResolvedValue(response)
  });
  vm.runInContext(source, context);
  return { api: vm.runInContext('api', context), fetch: context.fetch };
}

test('Client sends only order contract fields and includes session credentials', async () => {
  const { api, fetch } = client({ ok: true, json: async () => ({ id: 10 }) });
  await expect(api.createOrder({
    userId: 99, branchId: '2',
    items: [{ dishId: 1, quantity: 3, price: '1.00', name: 'Ignored' }]
  })).resolves.toEqual({ id: 10 });
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('/api/orders');
  expect(options).toMatchObject({
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }
  });
  expect(JSON.parse(options.body)).toEqual({ branchId: 2, items: [{ dishId: 1, quantity: 3 }] });
});

test.each([400, 401, 403, 429, 500])('HTTP %s preserves server message and status for the page', async status => {
  const { api } = client({ ok: false, status, json: async () => ({ error: 'Server message' }) });
  await expect(api.getUserProfile()).rejects.toMatchObject({ message: 'Server message', status });
});

test('A non-JSON error preserves HTTP status', async () => {
  const { api } = client({ ok: false, status: 401, json: async () => { throw new Error('HTML'); } });
  await expect(api.getUserProfile()).rejects.toMatchObject({ status: 401 });
});

test('A successful response with invalid JSON is rejected', async () => {
  const { api } = client({ ok: true, status: 200, json: async () => { throw new Error('Invalid JSON'); } });
  await expect(api.getCatalog()).rejects.toMatchObject({ status: 200 });
});

test('Network failures produce an error without a fabricated HTTP status', async () => {
  const { api, fetch } = client();
  fetch.mockRejectedValue(new Error('Failed to fetch'));
  await expect(api.getBranches()).rejects.toMatchObject({ message: expect.any(String) });
  await expect(api.getBranches()).rejects.not.toHaveProperty('status');
});

test('Configured API URL is used and query values are encoded', async () => {
  const { api, fetch } = client({ ok: true, json: async () => [] }, { API_URL: '/custom-api/' });
  await api.getMenu('2&other=1');
  expect(fetch).toHaveBeenCalledWith('/custom-api/menu?branchId=2%26other%3D1', {
    credentials: 'same-origin'
  });
});

test('Session requests bypass cache; GET requests do not send a JSON content type', async () => {
  const { api, fetch } = client({ ok: true, json: async () => ({ id: 1 }) });
  await api.getUserProfile();
  expect(fetch).toHaveBeenCalledWith('/api/me', { credentials: 'same-origin', cache: 'no-store' });
});

const pages = ['index.html', ...fs.readdirSync(path.join(frontend, 'pages'))
  .filter(name => name.endsWith('.html')).map(name => 'pages/' + name)];

test.each(pages)('%s loads the client before UI and has no conflicting script declarations', name => {
  const file = path.join(frontend, name);
  const html = fs.readFileSync(file, 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)]
    .map(match => path.resolve(path.dirname(file), match[1]));
  expect(scripts.filter(file => path.basename(file) === 'api.js')).toHaveLength(1);
  const names = scripts.map(file => path.basename(file));
  expect(names.indexOf('config.js')).toBeLessThan(names.indexOf('api.js'));
  expect(names.indexOf('api.js')).toBeLessThan(names.indexOf('ui.js'));
  expect(() => new vm.Script(scripts.map(file => fs.readFileSync(file, 'utf8')).join('\n'))).not.toThrow();
});
