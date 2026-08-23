const { prisma } = require('../db/prisma');

class SubscriptionRepository {
  async findByTenantId(tenantId) {
    return prisma.subscription.findUnique({
      where: { tenantId },
      include: {
        plan: true,
      },
    });
  }

  async findByStripeSubscriptionId(stripeSubscriptionId) {
    return prisma.subscription.findUnique({
      where: { stripeSubscriptionId },
      include: {
        plan: true,
        tenant: true,
      },
    });
  }

  async findByStripeCustomerId(stripeCustomerId) {
    return prisma.subscription.findFirst({
      where: { stripeCustomerId },
      include: {
        plan: true,
        tenant: true,
      },
    });
  }

  async create(data) {
    return prisma.subscription.create({
      data,
      include: { plan: true },
    });
  }

  async updateByTenantId(tenantId, data) {
    return prisma.subscription.update({
      where: { tenantId },
      data,
      include: { plan: true },
    });
  }

  async findPlanByName(name) {
    return prisma.plan.findUnique({
      where: { name },
    });
  }

  async listPlans() {
    return prisma.plan.findMany({
      orderBy: { priceCents: 'asc' },
    });
  }
}

module.exports = new SubscriptionRepository();
