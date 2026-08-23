const stripeService = require('../services/stripe/stripe.service');
const subscriptionRepository = require('../repositories/subscription.repository');
const { z } = require('zod');

const checkoutSchema = z.object({
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

class BillingController {
  async getPlans(req, res, next) {
    try {
      const plans = await subscriptionRepository.listPlans();
      res.status(200).json({
        success: true,
        data: plans,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCheckoutSession(req, res, next) {
    try {
      const { successUrl, cancelUrl } = req.body;
      const result = await stripeService.createCheckoutSession({
        tenantId: req.tenant.id,
        customerEmail: req.tenant.email,
        successUrl,
        cancelUrl,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = {
  billingController: new BillingController(),
  checkoutSchema,
};
