const { JobWorker } = require('./jobWorker');
const { logger } = require('../utils/logger');

const worker = new JobWorker();
worker.start();

process.on('SIGINT', () => {
  logger.info('Shutting down worker process gracefully...');
  worker.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Shutting down worker process gracefully...');
  worker.stop();
  process.exit(0);
});
