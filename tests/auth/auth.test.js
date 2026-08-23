const request = require('supertest');
const app = require('../../src/app');
const { prisma } = require('../../src/db/prisma');

describe('Authentication & Security', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  test('Register new tenant creates active subscription with FREE plan and returns JWT', async () => {
    const email = `tenant_test_${Date.now()}@example.com`;
    const res = await request(app)
      .post('/auth/register')
      .send({
        name: 'New Test Organization',
        email,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.tenant.email).toBe(email);
    expect(res.body.data.tenant.apiKey).toMatch(/^fr_/);
    expect(res.body.data.tenant.subscription.plan.name).toBe('FREE');
    expect(res.body.data.token).toBeDefined();
  });

  test('Login with valid API key returns JWT token', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ apiKey: 'fr_test_fresh_free_key_11111' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.tenant.apiKey).toBe('fr_test_fresh_free_key_11111');
  });

  test('Protected endpoint refuses request without auth header with 401', async () => {
    const res = await request(app).get('/usage');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  test('Invalid JWT token returns 401', async () => {
    const res = await request(app)
      .get('/usage')
      .set('Authorization', 'Bearer invalid_garbage_token_123');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('Malformed JSON in request body returns clean 400 without crashing', async () => {
    const res = await request(app)
      .post('/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": "Bad JSON, "email":}');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
