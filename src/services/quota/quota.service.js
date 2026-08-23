const usageRepository = require('../../repositories/usage.repository');
const subscriptionRepository = require('../../repositories/subscription.repository');
const { QuotaExceededError, PaymentRequiredError, NotFoundError } = require('../../utils/errors');

class QuotaService {
  /**
   * Get current billing period boundaries in UTC.
   */
  getBillingPeriodBoundaries(subscription) {
    if (subscription && subscription.currentPeriodStart && subscription.currentPeriodEnd) {
      return {
        startDate: new Date(subscription.currentPeriodStart),
        endDate: new Date(subscription.currentPeriodEnd),
      };
    }

    const now = new Date();
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

    return { startDate, endDate };
  }

  /**
   * Calculate seconds remaining until billing period reset for Retry-After header.
   */
  getSecondsUntilReset(endDate) {
    const now = Date.now();
    const diffSeconds = Math.max(1, Math.ceil((endDate.getTime() - now) / 1000));
    return Math.min(diffSeconds, 86400 * 30); // Capped reasonably
  }

  /**
   * Enforce quota rules BEFORE a billable action is performed.
   * 
   * @param {Object} params
   * @param {string} params.tenantId
   * @param {number} params.requestedApiCalls - Number of API calls requested (e.g. 1)
   * @param {number} params.requestedTokens - Number of AI tokens requested
   * @returns {Promise<Object>} current quota state and allowed status
   */
  async checkQuota({ tenantId, requestedApiCalls = 0, requestedTokens = 0 }) {
    const subscription = await subscriptionRepository.findByTenantId(tenantId);
    if (!subscription) {
      throw new NotFoundError(`Subscription not found for tenant: ${tenantId}`);
    }

    const { plan, status } = subscription;

    // 1. Subscription active status check -> 402 Payment Required
    if (status !== 'active') {
      throw new PaymentRequiredError(
        `Subscription status is '${status}'. Active subscription or payment required.`,
        {
          tenantId,
          subscriptionStatus: status,
          plan: plan.name,
          upgradeRequired: true,
        }
      );
    }

    // 2. Aggregate current usage within billing period
    const { startDate, endDate } = this.getBillingPeriodBoundaries(subscription);
    const summary = await usageRepository.getUsageSummary(tenantId, startDate, endDate);
    const retryAfter = this.getSecondsUntilReset(endDate);

    // 3. Quota check for API calls
    const projectedApiCalls = summary.apiCallsUsed + requestedApiCalls;
    if (projectedApiCalls > plan.monthlyApiQuota) {
      throw new QuotaExceededError(
        `Monthly API call quota exceeded for plan '${plan.name}'. Used ${summary.apiCallsUsed} of ${plan.monthlyApiQuota} calls. Requested ${requestedApiCalls} more. Upgrade to PRO for higher limits.`,
        {
          usageType: 'API_CALL',
          currentUsage: summary.apiCallsUsed,
          requestedAmount: requestedApiCalls,
          projectedUsage: projectedApiCalls,
          planLimit: plan.monthlyApiQuota,
          plan: plan.name,
          periodEnd: endDate.toISOString(),
          upgradeAvailable: plan.name === 'FREE',
        },
        retryAfter
      );
    }

    // 4. Quota check for AI Tokens
    const projectedTokens = summary.tokensUsed + requestedTokens;
    if (projectedTokens > plan.monthlyTokenQuota) {
      throw new QuotaExceededError(
        `Monthly AI token quota exceeded for plan '${plan.name}'. Used ${summary.tokensUsed} of ${plan.monthlyTokenQuota} tokens. Requested ${requestedTokens} more. Upgrade to PRO for higher limits.`,
        {
          usageType: 'AI_TOKEN',
          currentUsage: summary.tokensUsed,
          requestedAmount: requestedTokens,
          projectedUsage: projectedTokens,
          planLimit: plan.monthlyTokenQuota,
          plan: plan.name,
          periodEnd: endDate.toISOString(),
          upgradeAvailable: plan.name === 'FREE',
        },
        retryAfter
      );
    }

    return {
      allowed: true,
      plan: plan.name,
      quotas: {
        apiCalls: {
          current: summary.apiCallsUsed,
          limit: plan.monthlyApiQuota,
          remaining: plan.monthlyApiQuota - projectedApiCalls,
        },
        aiTokens: {
          current: summary.tokensUsed,
          limit: plan.monthlyTokenQuota,
          remaining: plan.monthlyTokenQuota - projectedTokens,
        },
      },
      billingPeriod: {
        start: startDate.toISOString(),
        end: endDate.toISOString(),
      },
    };
  }
}

module.exports = new QuotaService();
