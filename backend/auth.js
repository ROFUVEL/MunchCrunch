const { randomBytes, createHash } = require('node:crypto');
const DatabaseAdapter = require('./adapters/DatabaseAdapter');

const COOKIE = 'munchcrunch_session';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const hashToken = token => createHash('sha256').update(token).digest('hex');
const cookieOptions = () => ({
  httpOnly: true, sameSite: 'strict', path: '/',
  secure: process.env.NODE_ENV === 'production'
});

function readToken(req) {
  const value = (req.headers.cookie || '').split(';')
    .map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`));
  const token = value?.slice(COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token || '') ? token : null;
}

async function createSession(req, res, userId) {
  const token = randomBytes(32).toString('hex');
  await DatabaseAdapter.createSession(hashToken(token), userId, new Date(Date.now() + MAX_AGE));
  const previous = readToken(req);
  if (previous) await DatabaseAdapter.deleteSession(hashToken(previous));
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MAX_AGE });
}

async function requireAuth(req, res, next) {
  try {
    const token = readToken(req);
    const user = token && await DatabaseAdapter.getSessionUser(hashToken(token));
    if (!user) return res.status(401).json({ error: 'Войдите в аккаунт' });
    req.user = user;
    next();
  } catch (error) { next(error); }
}

async function logout(req, res) {
  const token = readToken(req);
  if (token) await DatabaseAdapter.deleteSession(hashToken(token));
  res.clearCookie(COOKIE, cookieOptions());
  res.json({ success: true });
}

// Same-origin site: reject cross-site mutations, including login/logout CSRF.
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (req.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== `${req.protocol}://${req.get('host')}`)) {
    return res.status(403).json({ error: 'Запрос с другого сайта запрещён' });
  }
  next();
}

module.exports = { createSession, requireAuth, logout, sameOrigin };
