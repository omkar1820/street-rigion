'use strict';
require('dotenv').config();
const express   = require('express');
const http      = require('http');
const path      = require('path');
const cors      = require('cors');
const helmet    = require('helmet');
const morgan    = require('morgan');
const rateLimit = require('express-rate-limit');

const db         = require('./db');
const cache      = require('./cache');
const GameSocket = require('./socket/gameSocket');
const authRoutes    = require('./routes/auth');
const playerRoutes  = require('./routes/player');
const leaderRoutes  = require('./routes/leaderboard');

const app    = express();
const server = http.createServer(app);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',') || '*' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10kb' }));
app.use('/api/', rateLimit({ windowMs: 15*60*1000, max: 300 }));

// Serve frontend
app.use(express.static(path.join(__dirname, '../../frontend/public')));

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    await cache.ping();
    res.json({ status: 'ok', uptime: process.uptime(), ts: Date.now() });
  } catch (e) {
    res.status(503).json({ status: 'error', message: e.message });
  }
});

app.use('/api/auth',        authRoutes);
app.use('/api/player',      playerRoutes);
app.use('/api/leaderboard', leaderRoutes);

app.get('*', (req, res) =>
  res.sendFile(path.join(__dirname, '../../frontend/public/index.html'))
);

app.use((err, req, res, next) => {
  console.error('[Error]', err.message);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Server error' : err.message,
  });
});

new GameSocket(server);

async function boot() {
  try {
    await db.connect();   console.log('[DB]    PostgreSQL connected');
    await cache.connect();console.log('[Cache] Redis connected');
    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () =>
      console.log(`[Server] Street Reign → http://0.0.0.0:${PORT}`)
    );
  } catch (e) {
    console.error('[Boot] Fatal:', e.message);
    process.exit(1);
  }
}
process.on('SIGTERM', async () => {
  server.close(); await db.end(); await cache.quit(); process.exit(0);
});
boot();
module.exports = app;
