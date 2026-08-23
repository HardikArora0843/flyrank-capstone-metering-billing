const usageRepository = require('../repositories/usage.repository');
const subscriptionRepository = require('../repositories/subscription.repository');
const { logger } = require('../utils/logger');

async function processUsageRollupJob(payload) {
  const { tenantId, startDate, endDate } = payload;

  if (!tenantId) {
    throw new Error('UsageRollupJob requires tenantId');
  }

  const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const end = endDate ? new Date(endDate) : new Date();

  logger.info(`Starting background usage rollup for tenant: ${tenantId}`, {
    tenantId,
    start: start.toISOString(),
    end: end.toISOString(),
  });

  const subscription = await subscriptionRepository.findByTenantId(tenantId);
  const summary = await usageRepository.getUsageSummary(tenantId, start, end);

  const rollupResult = {
    tenantId,
    period: { start, end },
    plan: subscription ? subscription.plan.name : 'UNKNOWN',
    apiCalls: summary.apiCallsUsed,
    tokens: summary.tokensUsed,
    costMicroCents: summary.totalCostMicroCents,
    costFormatted: summary.totalCostFormatted,
    processedAt: new Date().toISOString(),
  };

  logger.info(`Completed usage rollup for tenant: ${tenantId}`, rollupResult);

  return rollupResult;
}

module.exports = { processUsageRollupJob };
