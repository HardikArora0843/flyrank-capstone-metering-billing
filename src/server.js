const app = require('./app');
const { env } = require('./config/env');
const { logger } = require('./utils/logger');
const { JobWorker } = require('./workers/jobWorker');

const server = app.listen(env.PORT, () => {
  logger.info(`FlyRank Usage Metering & Billing Engine running on http://localhost:${env.PORT}`);
  logger.info(`Environment: ${env.NODE_ENV}`);
});

// Optionally run background worker in development/standalone mode
let worker = null;
if (process.env.RUN_EMBEDDED_WORKER === 'true' || env.NODE_ENV === 'development') {
  worker = new JobWorker();
  worker.start();
}

function gracefulShutdown() {
  logger.info('Gracefully shutting down server...');
  if (worker) {
    worker.stop();
  }
  server.close(() => {
    logger.info('HTTP server closed.');
    process.exit(0);
  });
}

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
