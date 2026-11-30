const express = require('express');
const path = require('node:path');
const { randomInt } = require('node:crypto');
const { createSession, requireAuth, logout, sameOrigin } = require('./auth');
const { sendApiError } = require('./errors');
const { isValidPhone, isPositiveInteger, parseId, isValidOrderItems } = require('./validation');

const DatabaseAdapter = require('./adapters/DatabaseAdapter');
const OrderFacade = require('./facades/OrderFacade');

const app = express();

app.use('/api', sameOrigin);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json());


app.post('/api/login', async (req, res) => {
  try {
    const { phone } = req.body || {};
    
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Введите корректный номер телефона' });
    }
    
    // Проверяем или создаем пользователя
    let user = await DatabaseAdapter.getUserByPhone(phone);
    if (!user) {
      user = await DatabaseAdapter.createClient(phone);
    }
    
    // Демонстрационная доставка кода в консоль сервера.
    const code = String(randomInt(0, 10000)).padStart(4, '0');
    
    // Сохраняем код в БД
    await DatabaseAdapter.saveAuthCode(phone, code);
    
    console.log(`[2FA] Код для ${phone}: ${code}`);
    
    res.json({ 
      success: true,
      message: 'Код подтверждения выведен в консоль сервера',
      phone: phone 
    });
    
  } catch (e) {
    sendApiError(e, res);
  }
});

// Шаг 2: Подтверждение кода
app.post('/api/verify', async (req, res) => {
  try {
    const { phone, code } = req.body || {};

    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Введите корректный номер телефона' });
    }
    
    if (typeof code !== 'string' || !/^\d{4}$/.test(code)) {
      return res.status(400).json({ error: 'Код должен содержать 4 цифры' });
    }
    
    // Проверяем код
    const isValid = await DatabaseAdapter.verifyAuthCode(phone, code);
    
    if (!isValid) {
      return res.status(401).json({ error: 'Неверный или просроченный код' });
    }
    
    // Получаем пользователя
    const user = await DatabaseAdapter.getUserByPhone(phone);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    
    await createSession(req, res, user.id);
    res.json({ success: true, userId: user.id });
    
  } catch (e) {
    sendApiError(e, res);
  }
});

app.post('/api/logout', async (req, res, next) => {
  try { await logout(req, res); } catch (error) { next(error); }
});

// Personal URLs require a session. Legacy URLs only expose the current account.
app.use(['/api/me', '/api/users/:userId'], requireAuth, (req, res, next) => {
  if (req.params.userId === undefined) return next();
  const userId = parseId(req.params.userId);
  if (!isPositiveInteger(userId)) return res.status(400).json({ error: 'Некорректный ID пользователя' });
  if (userId !== req.user.id) return res.status(403).json({ error: 'Нет доступа к этому аккаунту' });
  next();
});

app.get(['/api/me', '/api/users/:userId'], async (req, res) => {
  try {
    const userId = req.user.id;
    if (!isPositiveInteger(userId)) {
      return res.status(400).json({ error: 'Некорректный ID пользователя' });
    }
    const user = await DatabaseAdapter.getUserById(userId);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    res.json(user);
  } catch (e) {
    sendApiError(e, res);
  }
});


app.patch(['/api/me', '/api/users/:userId'], async (req, res) => {
  try {
    const userId = req.user.id;
    if (!isPositiveInteger(userId)) {
      return res.status(400).json({ error: 'Некорректный ID пользователя' });
    }
    const value = req.body?.email;
    if (typeof value !== 'string') {
      return res.status(400).json({ error: 'Введите корректный адрес почты' });
    }
    const email = value.trim();
    // Matches the HTML email input syntax; an empty value clears optional email.
    const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    if (email.length > 254 || (email && !emailPattern.test(email))) {
      return res.status(400).json({ error: 'Введите корректный адрес почты' });
    }
    const user = await DatabaseAdapter.updateUserEmail(userId, email || null);
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json(user);
  } catch (e) {
    sendApiError(e, res);
  }
});

app.get('/api/categories', async (req, res) => {
  try {
    const categories = await DatabaseAdapter.getCategories();
    res.json(categories);
  } catch (e) {
    sendApiError(e, res);
  }
});


app.get('/api/branches', async (req, res) => {
  try {
    res.json(await DatabaseAdapter.getBranches());
  } catch (e) {
    sendApiError(e, res);
  }
});

app.get('/api/catalog', async (req, res) => {
  try {
    res.json(await DatabaseAdapter.getCatalog());
  } catch (e) {
    sendApiError(e, res);
  }
});

// Меню для клиента (только доступные блюда в выбранной точке)
app.get('/api/menu', async (req, res) => {
  try {
    const branchId = parseId(req.query.branchId);
    if (!isPositiveInteger(branchId)) {
      return res.status(400).json({ error: 'Некорректный ID ресторана' });
    }
    if (!await DatabaseAdapter.getBranchById(branchId)) {
      return res.status(404).json({ error: 'Ресторан не найден' });
    }
    const dishes = await DatabaseAdapter.getMenuByBranch(branchId);
    res.json(dishes);
  } catch (e) {
    sendApiError(e, res);
  }
});


// Создание заказа (клиент)
app.post('/api/orders', requireAuth, async (req, res) => {
  try {
    const { branchId, items } = req.body || {};
    const userId = req.user.id;
    if (!isPositiveInteger(userId)) {
      return res.status(400).json({ error: 'Некорректный ID пользователя' });
    }
    
    if (!isPositiveInteger(branchId)) {
      return res.status(400).json({ error: 'Некорректный ID ресторана' });
    }
    
    if (!isValidOrderItems(items)) {
      return res.status(400).json({ error: 'Корзина пуста или содержит некорректные позиции' });
    }
    
    const order = await OrderFacade.createOrder(userId, branchId, items);
    res.status(201).json(order);
  } catch (e) {
    sendApiError(e, res);
  }
});

// Заказы пользователя (клиент)
app.get(['/api/me/orders', '/api/users/:userId/orders'], async (req, res) => {
  try {
    const userId = req.user.id;
    if (!isPositiveInteger(userId)) {
      return res.status(400).json({ error: 'Некорректный ID пользователя' });
    }
    if (!await DatabaseAdapter.getUserById(userId)) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    const orders = await DatabaseAdapter.getUserOrders(userId);
    res.json(orders);
  } catch (e) {
    sendApiError(e, res);
  }
});


app.get(['/api/me/orders/:orderId', '/api/users/:userId/orders/:orderId'], async (req, res) => {
  try {
    const userId = req.user.id;
    const orderId = parseId(req.params.orderId);
    res.json(await OrderFacade.getUserOrder(orderId, userId));
  } catch (e) {
    sendApiError(e, res);
  }
});

app.get(['/api/me/orders/:orderId/items', '/api/users/:userId/orders/:orderId/items'], async (req, res) => {
  try {
    const userId = req.user.id;
    const orderId = parseId(req.params.orderId);
    res.json(await OrderFacade.getUserOrderItems(orderId, userId));
  } catch (e) {
    sendApiError(e, res);
  }
});

app.get('/api/test', (req, res) => {
  res.json({ message: 'Сервер работает', time: new Date().toISOString() });
});

app.post(['/api/me/orders/:orderId/cancel', '/api/users/:userId/orders/:orderId/cancel'], async (req, res) => {
  try {
    const userId = req.user.id;
    const orderId = parseId(req.params.orderId);
    res.json(await OrderFacade.cancelOrder(orderId, userId));
  } catch (e) {
    sendApiError(e, res);
  }
});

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
