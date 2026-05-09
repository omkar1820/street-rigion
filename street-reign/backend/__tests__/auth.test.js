const request = require('supertest');
const db = require('../src/db');

jest.mock('../src/db', () => ({
  query: jest.fn(),
  connect: jest.fn().mockResolvedValue(true),
  end: jest.fn(),
}));
jest.mock('../src/cache', () => ({
  connect: jest.fn().mockResolvedValue(true),
  ping: jest.fn().mockResolvedValue('PONG'),
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue('OK'),
  quit: jest.fn(),
}));
jest.mock('../src/socket/gameSocket', () => function(){});

describe('Auth Routes', () => {
  let app;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test_secret';
    app = require('../src/server');
  });

  it('POST /api/auth/register - validation error', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'ab' });
    expect(res.status).toBe(400);
  });

  it('POST /api/auth/login - invalid credentials', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app).post('/api/auth/login').send({ username: 'nobody', password: 'wrongpass' });
    expect(res.status).toBe(401);
  });
});
