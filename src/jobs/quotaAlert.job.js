const usageRepository = require('../repositories/usage.repository');
const subscriptionRepository = require('../repositories/subscription.repository');
const { logger } = require('../utils/logger');

async function processQuotaAlertJob(payload) {
  const { tenantId } = payload;
  if (!tenantId) throw new Error('QuotaAlertJob requires tenantId');

  const subscription = await subscriptionRepository.findByTenantId(tenantId);
  if (!subscription) throw new Error(`Subscription not found for tenant: ${tenantId}`);

  const { plan } = subscription;
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

  const summary = await usageRepository.getUsageSummary(tenantId, start, end);

  const apiPercent = Math.round((summary.apiCallsUsed / plan.monthlyApiQuota) * 100);
  const tokenPercent = Math.round((summary.tokensUsed / plan.monthlyTokenQuota) * 100);

  const alerts = [];
  if (apiPercent >= 100) {
    alerts.push({ type: 'API_CALL_EXHAUSTED', level: 'CRITICAL', percent: apiPercent });
  } else if (apiPercent >= 80) {
    alerts.push({ type: 'API_CALL_WARNING', level: 'WARN', percent: apiPercent });
  }

  if (tokenPercent >= 100) {
    alerts.push({ type: 'TOKEN_EXHAUSTED', level: 'CRITICAL', percent: tokenPercent });
  } else if (tokenPercent >= 80) {
    alerts.push({ type: 'TOKEN_WARNING', level: 'WARN', percent: tokenPercent });
  }

  logger.info(`Quota alert check executed for tenant ${tenantId}`, {
    tenantId,
    apiUsagePercent: `${apiPercent}%`,
    tokenUsagePercent: `${tokenPercent}%`,
    alertsTriggered: alerts.length,
  });

  return { tenantId, alerts, apiPercent, tokenPercent };
}

module.exports = { processQuotaAlertJob };
