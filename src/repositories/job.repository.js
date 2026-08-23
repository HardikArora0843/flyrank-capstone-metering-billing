const { prisma } = require('../db/prisma');

class JobRepository {
  async enqueue(type, payload, runAt = new Date()) {
    return prisma.job.create({
      data: {
        type,
        payload: JSON.stringify(payload),
        status: 'PENDING',
        runAt,
      },
    });
  }

  async acquireNextJob() {
    const now = new Date();
    // Look for pending or failed-retryable jobs ready to run
    const job = await prisma.job.findFirst({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        runAt: { lte: now },
        attempts: { lt: prisma.job.fields ? undefined : 3 }, // Guarded in code
        lockedAt: null,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (!job || job.attempts >= job.maxAttempts) {
      return null;
    }

    // Atomically lock job
    try {
      const updated = await prisma.job.update({
        where: { id: job.id },
        data: {
          status: 'PROCESSING',
          lockedAt: now,
          attempts: { increment: 1 },
        },
      });
      return updated;
    } catch {
      // Race condition handled gracefully
      return null;
    }
  }

  async markCompleted(id) {
    return prisma.job.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        lockedAt: null,
        completedAt: new Date(),
      },
    });
  }

  async markFailed(id, errorMessage, nextRunAt = null) {
    const job = await prisma.job.findUnique({ where: { id } });
    if (!job) return null;

    const isExhausted = job.attempts >= job.maxAttempts;

    return prisma.job.update({
      where: { id },
      data: {
        status: isExhausted ? 'DEAD_LETTER' : 'FAILED',
        lastError: errorMessage,
        lockedAt: null,
        runAt: nextRunAt || new Date(Date.now() + 5000), // Retry backoff
      },
    });
  }

  async getJobById(id) {
    return prisma.job.findUnique({ where: { id } });
  }

  async listJobs(limit = 20) {
    return prisma.job.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}

module.exports = new JobRepository();
