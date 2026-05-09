const request = require('supertest');
// Mock db and cache before requiring app
jest.mock('../src/db', () => ({
  query: jest.fn().mockResolvedValue({ rows: [] }),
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

describe('Health Check', () => {
  let app;
  beforeAll(async () => {
    process.env.JWT_SECRET = 'test';
    process.env.PORT = '3001';
    app = require('../src/server');
  });
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
