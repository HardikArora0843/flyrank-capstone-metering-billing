const express = require('express');
const { usageController } = require('../controllers/usage.controller');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// The core GET /usage read path
router.get('/', authenticate, (req, res, next) => usageController.getUsage(req, res, next));
router.get('/events', authenticate, (req, res, next) => usageController.getRecentEvents(req, res, next));
router.post('/rollup-job', authenticate, (req, res, next) => usageController.triggerRollupJob(req, res, next));
router.get('/jobs/:jobId', authenticate, (req, res, next) => usageController.getJobStatus(req, res, next));

module.exports = router;
