const stripeService = require('../services/stripe/stripe.service');
const { ValidationError } = require('../utils/errors');
const { logger } = require('../utils/logger');

class WebhookController {
  async handleStripeWebhook(req, res, next) {
    try {
      const signature = req.headers['stripe-signature'];
      if (!signature) {
        throw new ValidationError('Stripe signature header (stripe-signature) is missing');
      }

      // rawBody is attached by express.raw middleware
      const rawBody = req.rawBody || req.body;
      if (!rawBody) {
        throw new ValidationError('Webhook body is empty');
      }

      const result = await stripeService.handleWebhook(rawBody, signature);

      res.status(200).json({
        received: true,
        data: result,
      });
    } catch (err) {
      logger.warn('Stripe webhook processing error', { message: err.message });
      next(err);
    }
  }
}

module.exports = { webhookController: new WebhookController() };
