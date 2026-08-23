const express = require('express');
const { meteringController, generateSchema, directMeterSchema } = require('../controllers/metering.controller');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

// The primary billable endpoint POST /generate
router.post(
  '/generate',
  authenticate,
  validate(generateSchema),
  (req, res, next) => meteringController.generate(req, res, next)
);

// Generic direct metering endpoint POST /meter
router.post(
  '/meter',
  authenticate,
  validate(directMeterSchema),
  (req, res, next) => meteringController.recordDirect(req, res, next)
);

module.exports = router;
