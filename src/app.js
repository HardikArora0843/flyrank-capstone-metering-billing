const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const authRoutes = require('./routes/auth.routes');
const meteringRoutes = require('./routes/metering.routes');
const usageRoutes = require('./routes/usage.routes');
const billingRoutes = require('./routes/billing.routes');
const webhookRoutes = require('./routes/webhook.routes');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();

// Security middleware
app.use(helmet());
app.use(cors());

// Parse JSON while preserving raw body for Stripe webhook signature verification
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
    limit: '2mb',
  })
);

app.use(express.urlencoded({ extended: true }));

// Root and Health endpoints
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'flyrank-metering-billing-engine',
  });
});

// Mount modular routes
app.use('/auth', authRoutes);
app.use('/billing', billingRoutes);
app.use('/usage', usageRoutes);
app.use('/webhooks', webhookRoutes);

// Mount metering routes directly so POST /generate and POST /meter are top-level
app.use('/', meteringRoutes);

// 404 Catch-all handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Cannot ${req.method} ${req.originalUrl}`,
    },
  });
});

// Centralized error handler
app.use(errorHandler);

module.exports = app;
