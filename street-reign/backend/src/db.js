// db.js
'use strict';
const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost', port: parseInt(process.env.DB_PORT||'5432'),
  database: process.env.DB_NAME||'streetreign', user: process.env.DB_USER||'postgres',
  password: process.env.DB_PASSWORD||'postgres', max: 20,
  ssl: process.env.DB_SSL==='true' ? { rejectUnauthorized: false } : false,
});
pool.on('error', err => console.error('[DB]', err.message));
module.exports = {
  query:   (t,p) => pool.query(t,p),
  connect: ()    => pool.connect().then(c=>{c.release();return true;}),
  end:     ()    => pool.end(),
};
