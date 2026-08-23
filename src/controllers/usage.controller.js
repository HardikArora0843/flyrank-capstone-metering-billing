const usageRepository = require('../repositories/usage.repository');
const subscriptionRepository = require('../repositories/subscription.repository');
const jobRepository = require('../repositories/job.repository');
const quotaService = require('../services/quota/quota.service');
const { NotFoundError } = require('../utils/errors');

class UsageController {
  async getUsage(req, res, next) {
    try {
      const tenantId = req.tenant.id;
      const subscription = await subscriptionRepository.findByTenantId(tenantId);
      if (!subscription) {
        throw new NotFoundError(`Subscription not found for tenant: ${tenantId}`);
      }

      const { plan, status } = subscription;
      const { startDate, endDate } = quotaService.getBillingPeriodBoundaries(subscription);

      const summary = await usageRepository.getUsageSummary(tenantId, startDate, endDate);

      const apiCallsRemaining = Math.max(0, plan.monthlyApiQuota - summary.apiCallsUsed);
      const tokensRemaining = Math.max(0, plan.monthlyTokenQuota - summary.tokensUsed);

      res.status(200).json({
        success: true,
        data: {
          tenant: {
            id: req.tenant.id,
            name: req.tenant.name,
            email: req.tenant.email,
          },
          plan: {
            name: plan.name,
            priceCents: plan.priceCents,
            currency: plan.currency,
          },
          subscription: {
            status,
            currentPeriodStart: startDate.toISOString(),
            currentPeriodEnd: endDate.toISOString(),
          },
          usage: {
            apiCalls: {
              used: summary.apiCallsUsed,
              limit: plan.monthlyApiQuota,
              remaining: apiCallsRemaining,
              percentUsed: Number(((summary.apiCallsUsed / plan.monthlyApiQuota) * 100).toFixed(2)),
            },
            tokens: {
              used: summary.tokensUsed,
              limit: plan.monthlyTokenQuota,
              remaining: tokensRemaining,
              percentUsed: Number(((summary.tokensUsed / plan.monthlyTokenQuota) * 100).toFixed(2)),
              breakdown: summary.tokenBreakdown,
            },
          },
          cost: {
            totalMicroCents: summary.totalCostMicroCents,
            totalCents: summary.totalCostCents,
            formatted: summary.totalCostFormatted,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getRecentEvents(req, res, next) {
    try {
      const events = await usageRepository.listRecentEvents(req.tenant.id, 50);
      res.status(200).json({
        success: true,
        data: events,
      });
    } catch (err) {
      next(err);
    }
  }

  async triggerRollupJob(req, res, next) {
    try {
      const job = await jobRepository.enqueue('USAGE_ROLLUP', {
        tenantId: req.tenant.id,
        requestedAt: new Date().toISOString(),
      });

      res.status(202).json({
        success: true,
        message: 'Background usage rollup job enqueued',
        data: {
          jobId: job.id,
          status: job.status,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getJobStatus(req, res, next) {
    try {
      const { jobId } = req.params;
      const job = await jobRepository.getJobById(jobId);
      if (!job) {
        throw new NotFoundError(`Job not found: ${jobId}`);
      }

      res.status(200).json({
        success: true,
        data: job,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = { usageController: new UsageController() };
