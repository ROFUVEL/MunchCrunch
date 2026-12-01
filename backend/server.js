const express = require('express');
const path = require('node:path');
const { createSession, requireAuth, logout, sameOrigin } = require('./auth');
const { sendApiError } = require('./errors');
const { isPositiveInteger, parseId } = require('./validation');

const AuthFacade = require('./facades/AuthFacade');
const ProfileFacade = require('./facades/ProfileFacade');
const MenuFacade = require('./facades/MenuFacade');
const BranchFacade = require('./facades/BranchFacade');
const OrderFacade = require('./facades/OrderFacade');

const app = express();

app.use('/api', sameOrigin);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json());


const route = handler => async (req, res, next) => {
  try { await handler(req, res); } catch (error) { next(error); }
};

app.post('/api/login', route(async (req, res) => {
  res.json(await AuthFacade.requestCode(req.body?.phone));
}));

app.post('/api/verify', route(async (req, res) => {
  const user = await AuthFacade.verifyCode(req.body?.phone, req.body?.code);
  await createSession(req, res, user.id);
  res.json({ success: true, userId: user.id });
}));

app.post('/api/logout', route(logout));

// Personal URLs require a session. Legacy URLs only expose the current account.
app.use(['/api/me', '/api/users/:userId'], requireAuth, (req, res, next) => {
  if (req.params.userId === undefined) return next();
  const userId = parseId(req.params.userId);
  if (!isPositiveInteger(userId)) return res.status(400).json({ error: 'Некорректный ID пользователя' });
  if (userId !== req.user.id) return res.status(403).json({ error: 'Нет доступа к этому аккаунту' });
  next();
});

app.get(['/api/me', '/api/users/:userId'], route(async (req, res) => {
  res.json(await ProfileFacade.getProfile(req.user.id));
}));

app.patch(['/api/me', '/api/users/:userId'], route(async (req, res) => {
  res.json(await ProfileFacade.updateEmail(req.user.id, req.body?.email));
}));

app.get('/api/categories', route(async (req, res) => {
  res.json(await MenuFacade.getCategories());
}));

app.get('/api/branches', route(async (req, res) => {
  res.json(await BranchFacade.getBranches());
}));

app.get('/api/catalog', route(async (req, res) => {
  res.json(await MenuFacade.getCatalog());
}));

app.get('/api/menu', route(async (req, res) => {
  res.json(await MenuFacade.getMenu(parseId(req.query.branchId)));
}));

app.post('/api/orders', requireAuth, route(async (req, res) => {
  res.status(201).json(await OrderFacade.createOrder(req.user.id, req.body?.branchId, req.body?.items));
}));

app.get(['/api/me/orders', '/api/users/:userId/orders'], route(async (req, res) => {
  res.json(await OrderFacade.getUserOrders(req.user.id));
}));

app.get(['/api/me/orders/:orderId', '/api/users/:userId/orders/:orderId'], route(async (req, res) => {
  res.json(await OrderFacade.getUserOrder(parseId(req.params.orderId), req.user.id));
}));

app.get(['/api/me/orders/:orderId/items', '/api/users/:userId/orders/:orderId/items'], route(async (req, res) => {
  res.json(await OrderFacade.getUserOrderItems(parseId(req.params.orderId), req.user.id));
}));

app.get('/api/test', (req, res) => {
  res.json({ message: 'Сервер работает', time: new Date().toISOString() });
});

app.post(['/api/me/orders/:orderId/cancel', '/api/users/:userId/orders/:orderId/cancel'], route(async (req, res) => {
  res.json(await OrderFacade.cancelOrder(parseId(req.params.orderId), req.user.id));
}));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

app.use(express.static(path.join(__dirname, '..', 'frontend')));

const PORT = 3000;
app.use((error, req, res, next) => {
  sendApiError(error, res);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
    console.log(`Site: http://localhost:${PORT}`);
    console.log(`Test: http://localhost:${PORT}/api/test`);
  });
}

module.exports = app;
