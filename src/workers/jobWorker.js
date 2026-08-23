const jobRepository = require('../repositories/job.repository');
const { processUsageRollupJob } = require('../jobs/usageRollup.job');
const { processQuotaAlertJob } = require('../jobs/quotaAlert.job');
const { logger } = require('../utils/logger');
const { env } = require('../config/env');

const JOB_HANDLERS = {
  USAGE_ROLLUP: processUsageRollupJob,
  QUOTA_ALERT: processQuotaAlertJob,
};

class JobWorker {
  constructor(pollIntervalMs = env.WORKER_POLL_INTERVAL_MS) {
    this.pollIntervalMs = pollIntervalMs;
    this.isRunning = false;
    this.timer = null;
  }

  async processNextJob() {
    const job = await jobRepository.acquireNextJob();
    if (!job) {
      return null;
    }

    logger.info(`Acquired job ${job.id} [${job.type}] (Attempt ${job.attempts}/${job.maxAttempts})`);

    const handler = JOB_HANDLERS[job.type];
    if (!handler) {
      const errorMsg = `No handler registered for job type: ${job.type}`;
      logger.error(errorMsg, { jobId: job.id });
      await jobRepository.markFailed(job.id, errorMsg);
      return { job, error: errorMsg, success: false };
    }

    try {
      const payload = JSON.parse(job.payload);
      const result = await handler(payload);
      await jobRepository.markCompleted(job.id);
      logger.info(`Successfully completed job ${job.id} [${job.type}]`, { jobId: job.id });
      return { job, result, success: true };
    } catch (err) {
      logger.error(`Job ${job.id} failed on attempt ${job.attempts}: ${err.message}`, {
        jobId: job.id,
        error: err.message,
      });

      // Exponential backoff: 2s, 4s, 8s...
      const backoffMs = Math.pow(2, job.attempts) * 1000;
      const nextRunAt = new Date(Date.now() + backoffMs);

      await jobRepository.markFailed(job.id, err.message, nextRunAt);
      return { job, error: err.message, success: false };
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    logger.info('Background Job Worker started polling...');

    const runLoop = async () => {
      if (!this.isRunning) return;
      try {
        await this.processNextJob();
      } catch (err) {
        logger.error('Worker loop encountered unexpected error', { error: err.message });
      }

      if (this.isRunning) {
        this.timer = setTimeout(runLoop, this.pollIntervalMs);
      }
    };

    runLoop();
  }

  stop() {
    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    logger.info('Background Job Worker stopped');
  }
}

module.exports = { JobWorker };
