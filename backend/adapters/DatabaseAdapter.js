const pool = require('../db');

class DatabaseAdapter {

  async getUserByPhone(phone) {
    const res = await pool.query(
      `SELECT * FROM users WHERE phone = $1`,
      [phone]
    );
    return res.rows[0];
  }

  async createClient(phone) {
    const res = await pool.query(
      `INSERT INTO users (phone, role) VALUES ($1, 'client')
       ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone RETURNING *`,
      [phone]
    );
    return res.rows[0];
  }

  async getUserById(id) {
    const res = await pool.query(
      `SELECT * FROM users WHERE id = $1`,
      [id]
    );
    return res.rows[0];
  }

  async updateUserEmail(id, email) {
    const res = await pool.query(
      'UPDATE users SET email = $2 WHERE id = $1 RETURNING *',
      [id, email]
    );
    return res.rows[0];
  }

  async getCategories() {
    const res = await pool.query(
      `SELECT * FROM categories ORDER BY name`
    );
    return res.rows;
  }

  async getCatalog() {
    const res = await pool.query(`
      SELECT d.id, d.name, d.description, d.price, d.image_url,
             d.category_id, c.name AS category_name
      FROM dishes d
      LEFT JOIN categories c ON c.id = d.category_id
      ORDER BY d.id
    `);
    return res.rows;
  }
  async getBranches() {
    const res = await pool.query(
      `SELECT * FROM branches ORDER BY id`
    );
    return res.rows;
  }

  async getMenuByBranch(branchId) {
    const res = await pool.query(
      `
      SELECT 
        d.id, 
        d.name, 
        d.description, 
        COALESCE(bd.price_override, d.price) as price,
        d.image_url, 
        d.category_id, 
        c.name as category_name,
        bd.is_available
      FROM dishes d
      LEFT JOIN categories c ON d.category_id = c.id
      INNER JOIN branch_dishes bd ON d.id = bd.dish_id
      WHERE bd.branch_id = $1 AND bd.is_available = true
      ORDER BY d.id
      `,
      [branchId]
    );
    return res.rows;
  }

  async getBranchById(branchId) {
    const res = await pool.query('SELECT * FROM branches WHERE id = $1', [branchId]);
    return res.rows[0];
  }

  async getDishById(id) {
    const res = await pool.query(
      `SELECT * FROM dishes WHERE id = $1`,
      [id]
    );
    return res.rows[0];
  }

  async getDishesByIds(ids) {
    const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
    if (uniqueIds.length === 0) return [];
    const res = await pool.query(
      `SELECT * FROM dishes WHERE id = ANY($1::int[])`,
      [uniqueIds]
    );
    return res.rows;
  }

  async getDishAvailabilityInBranch(dishId, branchId) {
    const res = await pool.query(
      `SELECT is_available FROM branch_dishes WHERE dish_id = $1 AND branch_id = $2`,
      [dishId, branchId]
    );
    return res.rows[0] ? res.rows[0].is_available : null;
  }

  async createFullOrder(userId, branchId, items) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      const totalPrice = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      
      const orderRes = await client.query(
        `INSERT INTO orders (user_id, branch_id, total_price, status)
         VALUES ($1, $2, $3, 'created')
         RETURNING *`,
        [userId, branchId, totalPrice]
      );
      
      const orderId = orderRes.rows[0].id;
      
      for (const item of items) {
        await client.query(
          `INSERT INTO order_items (order_id, dish_id, quantity, price)
           VALUES ($1, $2, $3, $4)`,
          [orderId, item.dishId, item.quantity, item.price]
        );
      }
      
      await client.query('COMMIT');
      return orderRes.rows[0];
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async getUserOrders(userId) {
    const res = await pool.query(
      `SELECT id, user_id, branch_id, status, total_price, created_at, updated_at
       FROM orders
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );
    return res.rows;
  }

  async getOrderById(orderId) {
    const res = await pool.query(
      `SELECT id, user_id, branch_id, status, total_price, created_at, updated_at
       FROM orders
       WHERE id = $1`,
      [orderId]
    );
    return res.rows[0];
  }

  async getOrderItems(orderId) {
    const res = await pool.query(
      `SELECT order_items.*, dishes.name
       FROM order_items
       JOIN dishes ON order_items.dish_id = dishes.id
       WHERE order_items.order_id = $1`,
      [orderId]
    );
    return res.rows;
  }

  async updateOrderStatus(orderId, status) {
    const res = await pool.query(
      `UPDATE orders
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [status, orderId]
    );
    return res.rows[0];
  }

  async cancelCreatedOrder(orderId, userId) {
    const res = await pool.query(
      `UPDATE orders SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND user_id = $2 AND status = 'created'
       RETURNING *`,
      [orderId, userId]
    );
    return res.rows[0];
  }

  async createSession(tokenHash, userId, expiresAt) {
    await pool.query('DELETE FROM sessions WHERE expires_at <= NOW()');
    await pool.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [tokenHash, userId, expiresAt]
    );
  }

  async getSessionUser(tokenHash) {
    const result = await pool.query(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`, [tokenHash]
    );
    return result.rows[0];
  }

  async deleteSession(tokenHash) {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async saveAuthCode(phone, code) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM users WHERE phone = $1 FOR UPDATE', [phone]);
      const recent = await client.query(
        `SELECT id FROM auth_codes WHERE phone = $1
         AND created_at > NOW() - INTERVAL '60 seconds' LIMIT 1`, [phone]
      );
      if (recent.rows.length) {
        const error = new Error('Повторный код можно запросить через 60 секунд');
        error.status = 429;
        throw error;
      }
      await client.query('DELETE FROM auth_codes WHERE phone = $1', [phone]);
      await client.query(
        `INSERT INTO auth_codes (phone, code, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '5 minutes')`, [phone, code]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async verifyAuthCode(phone, code) {
    // Atomic consumption prevents reuse by concurrent requests.
    const result = await pool.query(
      `UPDATE auth_codes SET attempts = attempts + 1, is_used = (code = $2)
       WHERE phone = $1 AND is_used = false AND expires_at > NOW() AND attempts < 5
       RETURNING is_used`, [phone, code]
    );
    return result.rows.some(row => row.is_used);
  }
}

module.exports = new DatabaseAdapter();
