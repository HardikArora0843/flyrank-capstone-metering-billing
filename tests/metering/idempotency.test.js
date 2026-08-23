const request = require('supertest');
const app = require('../../src/app');
const { prisma } = require('../../src/db/prisma');

describe('Metering & Idempotency Engine (Acceptance Probe 1)', () => {
  let tenant;

  beforeAll(async () => {
    const freePlan = await prisma.plan.findUnique({ where: { name: 'FREE' } });
    const now = new Date();
    const periodEnd = new Date(Date.now() + 30 * 86400000);

    tenant = await prisma.tenant.create({
      data: {
        name: 'Idempotency Test Org',
        email: `idem_test_${Date.now()}@example.com`,
        apiKey: `fr_idem_test_${Date.now()}`,
        subscription: {
          create: {
            planId: freePlan.id,
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        },
      },
    });
  });

  afterAll(async () => {
    if (tenant) {
      await prisma.usageEvent.deleteMany({ where: { tenantId: tenant.id } });
      await prisma.subscription.deleteMany({ where: { tenantId: tenant.id } });
      await prisma.tenant.deleteMany({ where: { id: tenant.id } });
    }
    await prisma.$disconnect();
  });

  test('Probe 1: Duplicate request with same Idempotency-Key creates exactly one database row and mirrors response', async () => {
    const idempotencyKey = `probe1_key_${Date.now()}`;
    const payload = {
      prompt: 'Summarize quarterly earnings report',
      model: 'flyrank-simulated-llm-v1',
      inputTokens: 1200,
      cachedInputTokens: 800,
      outputTokens: 400,
      reasoningTokens: 200,
    };

    // First Request
    const res1 = await request(app)
      .post('/generate')
      .set('x-api-key', tenant.apiKey)
      .set('Idempotency-Key', idempotencyKey)
      .send(payload);

    expect(res1.status).toBe(200);
    expect(res1.body.success).toBe(true);
    expect(res1.body.metering.isDuplicate).toBe(false);
    expect(res1.headers['x-idempotency-replay']).toBeUndefined();
    expect(res1.body.data.usage.totalTokens).toBe(2600);

    const firstEventId = res1.body.metering.usageEventId;

    // Second Request (Immediate Retry with identical Idempotency-Key)
    const res2 = await request(app)
      .post('/generate')
      .set('x-api-key', tenant.apiKey)
      .set('Idempotency-Key', idempotencyKey)
      .send(payload);

    expect(res2.status).toBe(200);
    expect(res2.body.success).toBe(true);
    expect(res2.body.metering.isDuplicate).toBe(true);
    expect(res2.headers['x-idempotency-replay']).toBe('true');
    expect(res2.body.metering.usageEventId).toBe(firstEventId);
    expect(res2.body.data.output).toBe(res1.body.data.output);
    expect(res2.body.data.pricing.totalCostMicroCents).toBe(res1.body.data.pricing.totalCostMicroCents);

    // Verify DB contains EXACTLY ONE row for this tenant and idempotency key
    const dbEvents = await prisma.usageEvent.findMany({
      where: {
        tenantId: tenant.id,
        idempotencyKey,
      },
    });

    expect(dbEvents.length).toBe(1);
    expect(dbEvents[0].id).toBe(firstEventId);
    expect(dbEvents[0].quantity).toBe(2600);
  });

  test('Missing Idempotency-Key header is rejected with 400 Validation Error', async () => {
    const res = await request(app)
      .post('/generate')
      .set('x-api-key', tenant.apiKey)
      .send({
        inputTokens: 100,
        outputTokens: 100,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('Idempotency-Key');
  });

  test('Different idempotency keys create separate usage events', async () => {
    const key1 = `diff_key_1_${Date.now()}`;
    const key2 = `diff_key_2_${Date.now()}`;

    const res1 = await request(app)
      .post('/generate')
      .set('x-api-key', tenant.apiKey)
      .set('Idempotency-Key', key1)
      .send({ inputTokens: 50, outputTokens: 50 });

    const res2 = await request(app)
      .post('/generate')
      .set('x-api-key', tenant.apiKey)
      .set('Idempotency-Key', key2)
      .send({ inputTokens: 50, outputTokens: 50 });

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.body.metering.usageEventId).not.toBe(res2.body.metering.usageEventId);
  });
});
