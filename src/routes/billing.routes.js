const express = require('express');
const { billingController, checkoutSchema } = require('../controllers/billing.controller');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

router.get('/plans', (req, res, next) => billingController.getPlans(req, res, next));
router.post(
  '/create-checkout-session',
  authenticate,
  validate(checkoutSchema),
  (req, res, next) => billingController.createCheckoutSession(req, res, next)
);

module.exports = router;
