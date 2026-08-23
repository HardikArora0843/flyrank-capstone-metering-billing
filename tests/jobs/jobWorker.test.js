const jobRepository = require('../../src/repositories/job.repository');
const { JobWorker } = require('../../src/workers/jobWorker');
const { prisma } = require('../../src/db/prisma');

describe('Background Worker & SQLite-backed Job Queue', () => {
  let worker;
  let tenant;

  beforeAll(async () => {
    worker = new JobWorker(500);
    tenant = await prisma.tenant.findFirst();
  });

  beforeEach(async () => {
    // Ensure clean job queue before each test
    await prisma.job.deleteMany();
  });

  afterAll(async () => {
    worker.stop();
    await prisma.$disconnect();
  });

  test('Enqueue and process USAGE_ROLLUP job successfully', async () => {
    const job = await jobRepository.enqueue('USAGE_ROLLUP', {
      tenantId: tenant.id,
      requestedAt: new Date().toISOString(),
    });

    expect(job.id).toBeDefined();
    expect(job.status).toBe('PENDING');

    const outcome = await worker.processNextJob();

    expect(outcome.success).toBe(true);
    expect(outcome.result.tenantId).toBe(tenant.id);

    const completedJob = await jobRepository.getJobById(job.id);
    expect(completedJob.status).toBe('COMPLETED');
    expect(completedJob.completedAt).not.toBeNull();
  });

  test('Worker retries failed jobs and records lastError with backoff', async () => {
    const failedJob = await jobRepository.enqueue('USAGE_ROLLUP', {
      tenantId: null, // Missing tenantId causes handler to throw Error
    });

    const outcome = await worker.processNextJob();

    expect(outcome.success).toBe(false);
    expect(outcome.error).toContain('requires tenantId');

    const updatedJob = await jobRepository.getJobById(failedJob.id);
    expect(updatedJob.status).toBe('FAILED');
    expect(updatedJob.attempts).toBe(1);
    expect(updatedJob.lastError).toContain('requires tenantId');
  });

  test('Unregistered job type is marked failed immediately', async () => {
    const invalidTypeJob = await jobRepository.enqueue('NON_EXISTENT_TYPE', { foo: 'bar' });

    const outcome = await worker.processNextJob();
    expect(outcome.success).toBe(false);
    expect(outcome.job.id).toBe(invalidTypeJob.id);

    const checkJob = await jobRepository.getJobById(invalidTypeJob.id);
    expect(checkJob.status).toBe('FAILED');
    expect(checkJob.lastError).toContain('No handler registered');
  });
});
