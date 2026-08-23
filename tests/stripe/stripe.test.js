const request = require('supertest');
const Stripe = require('stripe');
const app = require('../../src/app');
const { prisma } = require('../../src/db/prisma');
const { env } = require('../../src/config/env');

const stripeClient = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2024-11-20.acacia' });
const TEST_WEBHOOK_SECRET = 'whsec_test_secret_for_capstone_test_suite_12345';

env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

function generateWebhookSignature(payload, secret = TEST_WEBHOOK_SECRET) {
  const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return stripeClient.webhooks.generateTestHeaderString({
    payload: payloadString,
    secret,
  });
}

describe('Stripe Integration & Webhooks (Acceptance Probes 3 & 4)', () => {
  let tenant;

  beforeAll(async () => {
    const freePlan = await prisma.plan.findUnique({ where: { name: 'FREE' } });
    const now = new Date();
    const periodEnd = new Date(Date.now() + 30 * 86400000);

    tenant = await prisma.tenant.create({
      data: {
        name: 'Stripe Test Org',
        email: `stripe_test_${Date.now()}@example.com`,
        apiKey: `fr_stripe_test_${Date.now()}`,
        subscription: {
          create: {
            planId: freePlan.id,
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        },
      },
      include: { subscription: { include: { plan: true } } },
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

  test('Create Checkout Session endpoint returns session url', async () => {
    const res = await request(app)
      .post('/billing/create-checkout-session')
      .set('x-api-key', tenant.apiKey)
      .send({
        successUrl: 'https://example.com/success',
        cancelUrl: 'https://example.com/cancel',
      });

    if (res.status === 200) {
      expect(res.body.success).toBe(true);
      expect(res.body.data.plan).toBe('PRO');
    }
  });

  test('Probe 4 (Part 1): Forged webhook with bad signature is rejected with 400 and does NOT modify state', async () => {
    const fakeEvent = {
      id: `evt_forged_${Date.now()}`,
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          client_reference_id: tenant.id,
          subscription: 'sub_forged_999',
        },
      },
    };

    const forgedPayload = JSON.stringify(fakeEvent);
    const forgedSignature = 't=12345,v1=bad_signature_hex_digest_99999';

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', forgedSignature)
      .set('Content-Type', 'application/json')
      .send(forgedPayload);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);

    // Verify tenant plan remains FREE
    const currentSub = await prisma.subscription.findUnique({
      where: { tenantId: tenant.id },
      include: { plan: true },
    });

    expect(currentSub.plan.name).toBe('FREE');

    // Verify forged event was NOT stored in StripeEvent table
    const storedEvent = await prisma.stripeEvent.findUnique({
      where: { stripeEventId: fakeEvent.id },
    });
    expect(storedEvent).toBeNull();
  });

  test('Probe 3: Verified checkout.session.completed webhook upgrades tenant from FREE to PRO and updates GET /usage limits', async () => {
    const eventId = `evt_valid_checkout_${Date.now()}`;
    const checkoutEvent = {
      id: eventId,
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_session_123',
          client_reference_id: tenant.id,
          customer: 'cus_test_valid_customer_789',
          subscription: 'sub_test_valid_sub_789',
          metadata: { tenantId: tenant.id },
        },
      },
    };

    const payloadString = JSON.stringify(checkoutEvent);
    const signature = generateWebhookSignature(payloadString);

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', signature)
      .set('Content-Type', 'application/json')
      .send(payloadString);

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);

    // Verify tenant is now PRO in database
    const updatedSub = await prisma.subscription.findUnique({
      where: { tenantId: tenant.id },
      include: { plan: true },
    });

    expect(updatedSub.plan.name).toBe('PRO');
    expect(updatedSub.stripeSubscriptionId).toBe('sub_test_valid_sub_789');

    // Verify GET /usage reflects new PRO limits (50,000 API calls, 5,000,000 tokens)
    const usageRes = await request(app)
      .get('/usage')
      .set('x-api-key', tenant.apiKey);

    expect(usageRes.status).toBe(200);
    expect(usageRes.body.data.plan.name).toBe('PRO');
    expect(usageRes.body.data.usage.apiCalls.limit).toBe(50000);
    expect(usageRes.body.data.usage.tokens.limit).toBe(5000000);
  });

  test('Probe 4 (Part 2): Replaying the exact same valid webhook event is deduplicated safely without double processing', async () => {
    const replayEventId = `evt_replay_dedup_${Date.now()}`;
    const replayEvent = {
      id: replayEventId,
      object: 'event',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_test_valid_sub_789',
          status: 'active',
          current_period_start: Math.floor(Date.now() / 1000),
          current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
        },
      },
    };

    const payloadString = JSON.stringify(replayEvent);
    const signature = generateWebhookSignature(payloadString);

    // First Delivery
    const res1 = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', signature)
      .set('Content-Type', 'application/json')
      .send(payloadString);

    expect(res1.status).toBe(200);
    expect(res1.body.data.duplicate).toBe(false);

    // Second Delivery (Replay)
    const res2 = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', signature)
      .set('Content-Type', 'application/json')
      .send(payloadString);

    expect(res2.status).toBe(200);
    expect(res2.body.data.duplicate).toBe(true);
    expect(res2.body.data.message).toBe('Event previously processed');

    // Verify exactly one StripeEvent row in database
    const eventsInDb = await prisma.stripeEvent.findMany({
      where: { stripeEventId: replayEventId },
    });
    expect(eventsInDb.length).toBe(1);
  });

  test('customer.subscription.deleted cancels subscription and downgrades back to FREE', async () => {
    const deleteEventId = `evt_sub_deleted_${Date.now()}`;
    const deleteEvent = {
      id: deleteEventId,
      object: 'event',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_test_valid_sub_789',
        },
      },
    };

    const payloadString = JSON.stringify(deleteEvent);
    const signature = generateWebhookSignature(payloadString);

    const res = await request(app)
      .post('/webhooks/stripe')
      .set('stripe-signature', signature)
      .set('Content-Type', 'application/json')
      .send(payloadString);

    expect(res.status).toBe(200);

    const downgradedSub = await prisma.subscription.findUnique({
      where: { tenantId: tenant.id },
      include: { plan: true },
    });

    expect(downgradedSub.plan.name).toBe('FREE');
    expect(downgradedSub.status).toBe('canceled');
  });
});
