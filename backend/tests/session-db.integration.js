// Uses a disposable schema in the configured database; existing tables are untouched.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { Pool } = require('pg');
const admin = require('../db');
const schema = 'auth_test_' + randomBytes(8).toString('hex');
const pool = new Pool({ ...admin.options, options: `-c search_path=${schema}`, max: 5 });
require.cache[require.resolve('../db')].exports = pool;
const database = require('../adapters/DatabaseAdapter');
const app = require('../server');

async function main() {
  let server;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    const sql = fs.readFileSync(path.join(__dirname, '../../database.sql'), 'utf8');
    // Validate the existing-database migration in a rolled-back transaction first.
    const oldSchemaSql = sql
      .replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '')
      .replace(/CREATE TABLE sessions \([\s\S]*?CREATE INDEX sessions_expires_idx ON sessions\(expires_at\);/, '')
      .replace(/    attempts INTEGER NOT NULL DEFAULT 0 CHECK \(attempts >= 0\),\r?\n/, '');
    const migration = fs.readFileSync(path.join(__dirname, '../migrations/003-auth-sessions.sql'), 'utf8')
      .replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '');
    const migrationClient = await pool.connect();
    try {
      await migrationClient.query('BEGIN');
      await migrationClient.query(oldSchemaSql);
      await migrationClient.query(migration);
      await migrationClient.query('SELECT attempts FROM auth_codes');
      await migrationClient.query('SELECT token_hash FROM sessions');
    } finally {
      await migrationClient.query('ROLLBACK');
      migrationClient.release();
    }
    await pool.query(sql);
    server = await new Promise(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = (url, body, cookie, extra = {}) => fetch(base + url, {
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
      ...extra,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...extra.headers }
    });
    assert.equal((await request('/me')).status, 401);
    assert.equal((await request('/users/1')).status, 401);
    assert.equal((await request('/orders', { userId: 1 })).status, 401);
    assert.equal((await request('/catalog')).status, 200);
    assert.equal((await request('/login', { phone: '79999999999' }, null,
      { headers: { Origin: 'https://other.example' } })).status, 403);

    assert.equal((await request('/login', { phone: '79999999999' })).status, 200);
    assert.equal((await request('/login', { phone: '79999999999' })).status, 429);
    const codeRow = await pool.query('SELECT code FROM auth_codes WHERE phone = $1', ['79999999999']);
    const code = codeRow.rows[0].code;
    assert.match(code, /^\d{4}$/);
    const attempts = await Promise.all([0, 1].map(() => request('/verify', { phone: '79999999999', code })));
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 401]);
    const success = attempts.find(r => r.status === 200);
    const setCookie = success.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    const cookie = setCookie.split(';')[0];
    const token = cookie.split('=')[1];
    const stored = await pool.query('SELECT token_hash FROM sessions');
    assert.equal(stored.rows[0].token_hash, createHash('sha256').update(token).digest('hex'));
    assert.equal((await (await request('/me', undefined, cookie)).json()).id, 1);
    assert.equal((await request('/users/2', undefined, cookie)).status, 403);
    assert.equal((await request('/me/orders/6', undefined, cookie)).status, 403);
    assert.equal((await request('/me', { email: 'demo@example.com' }, cookie, { method: 'PATCH' })).status, 200);
    const order = await request('/orders', { userId: 2, branchId: 1, items: [{ dishId: 1, quantity: 1 }] }, cookie);
    assert.equal(order.status, 201);
    const created = await order.json();
    assert.equal(created.user_id, 1);
    assert.equal((await request(`/me/orders/${created.id}/items`, undefined, cookie)).status, 200);
    assert.equal((await request(`/me/orders/${created.id}/cancel`, {}, cookie)).status, 200);
    assert.equal((await request('/logout', {}, cookie)).status, 200);
    assert.equal((await request('/me', undefined, cookie)).status, 401);

    await database.createSession('b'.repeat(64), 1, new Date(Date.now() - 1000));
    assert.equal(await database.getSessionUser('b'.repeat(64)), undefined);
    await pool.query('DELETE FROM auth_codes');
    await database.saveAuthCode('79999999999', '2468');
    const wrong = await Promise.all(Array.from({ length: 5 }, () => database.verifyAuthCode('79999999999', '0000')));
    assert.ok(wrong.every(value => value === false));
    assert.equal(await database.verifyAuthCode('79999999999', '2468'), false);
    await pool.query("UPDATE auth_codes SET created_at = NOW() - INTERVAL '61 seconds'");
    await database.saveAuthCode('79999999999', '1357');
    assert.equal(await database.verifyAuthCode('79999999999', '2468'), false);
    assert.equal(await database.verifyAuthCode('79999999999', '1357'), true);
    await pool.query('DELETE FROM auth_codes');
    await database.saveAuthCode('79999999999', '2468');
    await pool.query("UPDATE auth_codes SET expires_at = NOW() - INTERVAL '1 second'");
    assert.equal(await database.verifyAuthCode('79999999999', '2468'), false);
    console.log('PostgreSQL integration passed: sessions, ownership, CSRF, code limits, concurrent verification, logout.');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
