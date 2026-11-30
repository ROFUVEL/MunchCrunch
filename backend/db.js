const { Pool } = require('pg');
const { loadEnvFile } = require('node:process');
const path = require('node:path');

try {
  loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const pool = new Pool({
  user: process.env.PGUSER || 'postgres',
  host: process.env.PGHOST || 'localhost',
  database: process.env.PGDATABASE || 'name_db',
  password: process.env.PGPASSWORD || 'password',
  port: process.env.PGPORT ? Number(process.env.PGPORT) : 5432,
});

module.exports = pool;
