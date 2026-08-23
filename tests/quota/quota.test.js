const request = require('supertest');
const app = require('../../src/app');
const { prisma } = require('../../src/db/prisma');

describe('Quota Enforcement & Boundaries (Acceptance Probe 2)', () => {
  let nearQuotaApiKey = 'fr_test_near_quota_key_22222';
  let pastDueApiKey = 'fr_test_lapsed_sub_key_55555';
  let nearQuotaTenant;

  beforeAll(async () => {
    nearQuotaTenant = await prisma.tenant.findUnique({
      where: { apiKey: nearQuotaApiKey },
    });
  });

  beforeEach(async () => {
    // Reset usage for nearQuotaTenant to exactly 999 API calls
    await prisma.usageEvent.deleteMany({
      where: { tenantId: nearQuotaTenant.id },
    });
    await prisma.usageEvent.create({
      data: {
        tenantId: nearQuotaTenant.id,
        type: 'API_CALL',
        quantity: 999,
        costMicroCents: 999 * 1000,
        idempotencyKey: `seed_reset_${Date.now()}`,
        timestamp: new Date(),
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test('Probe 2: Boundary testing — 999/1000 calls allows 1 call to reach 1000/1000, then next call rejects with 429', async () => {
    // Tenant 2 has 999 API calls seeded (limit is 1,000)
    // 1. Call at boundary: 1 API call -> total becomes 1000/1000 (Exact quota limit)
    const exactBoundaryRes = await request(app)
      .post('/generate')
      .set('x-api-key', nearQuotaApiKey)
      .set('Idempotency-Key', `boundary_call_1000_${Date.now()}`)
      .send({
        inputTokens: 10,
        outputTokens: 10,
      });

    expect(exactBoundaryRes.status).toBe(200);
    expect(exactBoundaryRes.body.success).toBe(true);

    // 2. Next call attempts to exceed 1000 -> must return 429 Too Many Requests
    const overLimitRes = await request(app)
      .post('/generate')
      .set('x-api-key', nearQuotaApiKey)
      .set('Idempotency-Key', `over_limit_call_1001_${Date.now()}`)
      .send({
        inputTokens: 10,
        outputTokens: 10,
      });

    expect(overLimitRes.status).toBe(429);
    expect(overLimitRes.body.success).toBe(false);
    expect(overLimitRes.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(overLimitRes.body.error.message).toContain('quota exceeded');
    expect(overLimitRes.headers['retry-after']).toBeDefined();
    expect(overLimitRes.body.error.details.usageType).toBe('API_CALL');
    expect(overLimitRes.body.error.details.planLimit).toBe(1000);
    expect(overLimitRes.body.error.details.currentUsage).toBe(1000);
  });

  test('AI token quota exceeded returns 429 with token usage details', async () => {
    // Attempting to request 200,000 tokens on a Free plan (limit 100,000)
    const res = await request(app)
      .post('/generate')
      .set('x-api-key', 'fr_test_fresh_free_key_11111')
      .set('Idempotency-Key', `token_quota_overflow_${Date.now()}`)
      .send({
        inputTokens: 100000,
        outputTokens: 100000,
      });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(res.body.error.details.usageType).toBe('AI_TOKEN');
    expect(res.body.error.details.planLimit).toBe(100000);
    expect(res.body.error.details.requestedAmount).toBe(200000);
  });

  test('Past due / inactive subscription returns 402 Payment Required', async () => {
    const res = await request(app)
      .post('/generate')
      .set('x-api-key', pastDueApiKey)
      .set('Idempotency-Key', `past_due_test_${Date.now()}`)
      .send({
        inputTokens: 10,
        outputTokens: 10,
      });

    expect(res.status).toBe(402);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('PAYMENT_REQUIRED');
    expect(res.body.error.message).toContain('past_due');
    expect(res.body.error.details.upgradeRequired).toBe(true);
  });
});
