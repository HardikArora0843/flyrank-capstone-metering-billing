const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Seeding FlyRank Metering & Billing database...');

  // 1. Clean existing records in reverse dependency order
  await prisma.job.deleteMany();
  await prisma.stripeEvent.deleteMany();
  await prisma.usageEvent.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.tenant.deleteMany();
  await prisma.plan.deleteMany();

  // 2. Seed Plans
  const freePlan = await prisma.plan.create({
    data: {
      name: 'FREE',
      monthlyApiQuota: 1000,
      monthlyTokenQuota: 100000,
      priceCents: 0,
      currency: 'USD',
    },
  });

  const proPlan = await prisma.plan.create({
    data: {
      name: 'PRO',
      monthlyApiQuota: 50000,
      monthlyTokenQuota: 5000000,
      priceCents: 4900,
      currency: 'USD',
    },
  });

  console.log('Seeded Plans: FREE ($0) and PRO ($49/mo)');

  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

  // 3. Tenant 1: Fresh Free Tenant
  const freshTenant = await prisma.tenant.create({
    data: {
      name: 'Acme Corp (Fresh Free)',
      email: 'acme@example.com',
      apiKey: 'fr_test_fresh_free_key_11111',
      subscription: {
        create: {
          planId: freePlan.id,
          status: 'active',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      },
    },
  });

  // 4. Tenant 2: Near Quota Tenant (999 of 1,000 API calls used)
  const nearQuotaTenant = await prisma.tenant.create({
    data: {
      name: 'Beta Labs (Near Quota)',
      email: 'beta@example.com',
      apiKey: 'fr_test_near_quota_key_22222',
      subscription: {
        create: {
          planId: freePlan.id,
          status: 'active',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      },
    },
  });

  // Seed usage event for Tenant 2 with 999 API calls
  await prisma.usageEvent.create({
    data: {
      tenantId: nearQuotaTenant.id,
      type: 'API_CALL',
      quantity: 999,
      costMicroCents: 999 * 1000,
      idempotencyKey: 'seed_init_api_calls_999',
      timestamp: new Date(),
    },
  });

  // 5. Tenant 3: Exhausted Quota Tenant (1,000 of 1,000 API calls used)
  const exhaustedTenant = await prisma.tenant.create({
    data: {
      name: 'Gamma Systems (Exhausted Quota)',
      email: 'gamma@example.com',
      apiKey: 'fr_test_exhausted_key_33333',
      subscription: {
        create: {
          planId: freePlan.id,
          status: 'active',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      },
    },
  });

  await prisma.usageEvent.create({
    data: {
      tenantId: exhaustedTenant.id,
      type: 'API_CALL',
      quantity: 1000,
      costMicroCents: 1000 * 1000,
      idempotencyKey: 'seed_exhausted_calls_1000',
      timestamp: new Date(),
    },
  });

  await prisma.usageEvent.create({
    data: {
      tenantId: exhaustedTenant.id,
      type: 'AI_TOKEN',
      quantity: 100000,
      inputTokens: 50000,
      outputTokens: 50000,
      costMicroCents: (50 * 3000) + (50 * 15000),
      idempotencyKey: 'seed_exhausted_tokens_100k',
      timestamp: new Date(),
    },
  });

  // 6. Tenant 4: Pro Tenant
  const proTenant = await prisma.tenant.create({
    data: {
      name: 'Delta Enterprises (Pro Tier)',
      email: 'delta@example.com',
      apiKey: 'fr_test_pro_tier_key_44444',
      subscription: {
        create: {
          planId: proPlan.id,
          status: 'active',
          stripeCustomerId: 'cus_test_delta_pro_123',
          stripeSubscriptionId: 'sub_test_delta_pro_456',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      },
    },
  });

  // 7. Tenant 5: Past Due / Lapsed Tenant (for testing 402 Payment Required)
  const pastDueTenant = await prisma.tenant.create({
    data: {
      name: 'Epsilon Tech (Past Due)',
      email: 'epsilon@example.com',
      apiKey: 'fr_test_lapsed_sub_key_55555',
      subscription: {
        create: {
          planId: freePlan.id,
          status: 'past_due',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
      },
    },
  });

  console.log('Seeded 5 Demo Tenants:');
  console.log(`- Fresh Free Tenant: apiKey = ${freshTenant.apiKey}`);
  console.log(`- Near Quota Tenant (999/1000 used): apiKey = ${nearQuotaTenant.apiKey}`);
  console.log(`- Exhausted Quota Tenant (1000/1000 used): apiKey = ${exhaustedTenant.apiKey}`);
  console.log(`- Pro Tier Tenant (50k/5M limit): apiKey = ${proTenant.apiKey}`);
  console.log(`- Past Due Tenant (status=past_due): apiKey = ${pastDueTenant.apiKey}`);
  console.log('Database seeding completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
