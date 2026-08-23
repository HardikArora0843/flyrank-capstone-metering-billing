const request = require('supertest');
const app = require('../../src/app');
const { prisma } = require('../../src/db/prisma');

describe('Multi-Tenant Data Isolation', () => {
  let tenantA;
  let tenantB;

  beforeAll(async () => {
    const freePlan = await prisma.plan.findUnique({ where: { name: 'FREE' } });
    const now = new Date();
    const periodEnd = new Date(Date.now() + 30 * 86400000);

    // Create 2 isolated tenants specifically for this test suite
    tenantA = await prisma.tenant.create({
      data: {
        name: 'Isolation Org Alpha',
        email: `isolation_a_${Date.now()}@example.com`,
        apiKey: `fr_iso_a_${Date.now()}`,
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

    tenantB = await prisma.tenant.create({
      data: {
        name: 'Isolation Org Beta',
        email: `isolation_b_${Date.now()}@example.com`,
        apiKey: `fr_iso_b_${Date.now()}`,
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
    if (tenantA) {
      await prisma.usageEvent.deleteMany({ where: { tenantId: tenantA.id } });
      await prisma.subscription.deleteMany({ where: { tenantId: tenantA.id } });
      await prisma.tenant.deleteMany({ where: { id: tenantA.id } });
    }
    if (tenantB) {
      await prisma.usageEvent.deleteMany({ where: { tenantId: tenantB.id } });
      await prisma.subscription.deleteMany({ where: { tenantId: tenantB.id } });
      await prisma.tenant.deleteMany({ where: { id: tenantB.id } });
    }
    await prisma.$disconnect();
  });

  test('Tenant A cannot view Tenant B usage data', async () => {
    // Generate usage on Tenant A only
    await request(app)
      .post('/generate')
      .set('x-api-key', tenantA.apiKey)
      .set('Idempotency-Key', `tenant_a_usage_${Date.now()}`)
      .send({ inputTokens: 500, outputTokens: 500 });

    const resA = await request(app)
      .get('/usage')
      .set('x-api-key', tenantA.apiKey);

    const resB = await request(app)
      .get('/usage')
      .set('x-api-key', tenantB.apiKey);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    expect(resA.body.data.tenant.id).toBe(tenantA.id);
    expect(resB.body.data.tenant.id).toBe(tenantB.id);

    // Tenant A has 1 API call and 1000 tokens used; Tenant B has 0 used
    expect(resA.body.data.usage.apiCalls.used).toBe(1);
    expect(resA.body.data.usage.tokens.used).toBe(1000);

    expect(resB.body.data.usage.apiCalls.used).toBe(0);
    expect(resB.body.data.usage.tokens.used).toBe(0);
  });

  test('Tenant A usage events are never returned in Tenant B recent events query', async () => {
    const idemKeyA = `isolation_test_a_${Date.now()}`;
    await request(app)
      .post('/generate')
      .set('x-api-key', tenantA.apiKey)
      .set('Idempotency-Key', idemKeyA)
      .send({ inputTokens: 50, outputTokens: 50 });

    const eventsResB = await request(app)
      .get('/usage/events')
      .set('x-api-key', tenantB.apiKey);

    expect(eventsResB.status).toBe(200);
    const eventKeysForB = eventsResB.body.data.map((e) => e.idempotencyKey);
    expect(eventKeysForB).not.toContain(idemKeyA);
  });

  test('Identical idempotency keys across two DIFFERENT tenants do not conflict', async () => {
    const sharedIdemKey = `cross_tenant_shared_key_${Date.now()}`;

    // Tenant A uses key
    const resA = await request(app)
      .post('/generate')
      .set('x-api-key', tenantA.apiKey)
      .set('Idempotency-Key', sharedIdemKey)
      .send({ inputTokens: 20, outputTokens: 20 });

    // Tenant B uses SAME key -> should NOT be treated as duplicate of Tenant A's event
    const resB = await request(app)
      .post('/generate')
      .set('x-api-key', tenantB.apiKey)
      .set('Idempotency-Key', sharedIdemKey)
      .send({ inputTokens: 30, outputTokens: 30 });

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(resA.body.metering.usageEventId).not.toBe(resB.body.metering.usageEventId);
    expect(resA.body.metering.isDuplicate).toBe(false);
    expect(resB.body.metering.isDuplicate).toBe(false);
  });
});
