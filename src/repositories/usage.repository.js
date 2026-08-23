const { prisma } = require('../db/prisma');

class UsageRepository {
  /**
   * Find an existing usage event for a tenant by idempotency key.
   * Guarantees strict multi-tenant isolation.
   */
  async findByIdempotencyKey(tenantId, idempotencyKey) {
    return prisma.usageEvent.findUnique({
      where: {
        tenantId_idempotencyKey: {
          tenantId,
          idempotencyKey,
        },
      },
    });
  }

  /**
   * Create a new usage event.
   */
  async create(data) {
    return prisma.usageEvent.create({
      data,
    });
  }

  /**
   * Aggregate usage for a specific tenant within a date range (e.g. current month).
   * Strict tenant isolation.
   */
  async getUsageSummary(tenantId, startDate, endDate) {
    const where = {
      tenantId,
      timestamp: {
        gte: startDate,
        lte: endDate,
      },
    };

    const events = await prisma.usageEvent.findMany({
      where,
      select: {
        type: true,
        quantity: true,
        inputTokens: true,
        cachedInputTokens: true,
        outputTokens: true,
        reasoningTokens: true,
        costMicroCents: true,
      },
    });

    let apiCallsUsed = 0;
    let tokensUsed = 0;
    let inputTokensTotal = 0;
    let cachedInputTokensTotal = 0;
    let outputTokensTotal = 0;
    let reasoningTokensTotal = 0;
    let totalCostMicroCents = 0;

    for (const event of events) {
      if (event.type === 'API_CALL') {
        apiCallsUsed += event.quantity;
      } else if (event.type === 'AI_TOKEN') {
        apiCallsUsed += 1;
        tokensUsed += event.quantity;
        inputTokensTotal += event.inputTokens;
        cachedInputTokensTotal += event.cachedInputTokens;
        outputTokensTotal += event.outputTokens;
        reasoningTokensTotal += event.reasoningTokens;
      }
      totalCostMicroCents += event.costMicroCents;
    }

    return {
      apiCallsUsed,
      tokensUsed,
      tokenBreakdown: {
        inputTokens: inputTokensTotal,
        cachedInputTokens: cachedInputTokensTotal,
        outputTokens: outputTokensTotal,
        reasoningTokens: reasoningTokensTotal,
      },
      totalCostMicroCents,
      totalCostCents: Math.round(totalCostMicroCents / 10000),
      totalCostFormatted: `$${(totalCostMicroCents / 1000000).toFixed(4)}`,
    };
  }

  /**
   * Get recent usage events for a tenant.
   */
  async listRecentEvents(tenantId, limit = 50) {
    return prisma.usageEvent.findMany({
      where: { tenantId },
      orderBy: { timestamp: 'desc' },
      take: limit,
    });
  }
}

module.exports = new UsageRepository();
