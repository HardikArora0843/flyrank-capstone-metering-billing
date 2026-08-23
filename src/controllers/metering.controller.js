const meteringService = require('../services/metering/metering.service');
const { z } = require('zod');
const { ValidationError } = require('../utils/errors');

const generateSchema = z.object({
  prompt: z.string().optional(),
  model: z.string().optional(),
  inputTokens: z.coerce.number().int().min(0).default(0),
  cachedInputTokens: z.coerce.number().int().min(0).default(0),
  outputTokens: z.coerce.number().int().min(0).default(0),
  reasoningTokens: z.coerce.number().int().min(0).default(0),
}).refine(
  (data) => (data.inputTokens + data.cachedInputTokens + data.outputTokens + data.reasoningTokens) > 0,
  { message: 'At least one token category must be greater than 0' }
);

const directMeterSchema = z.object({
  type: z.enum(['API_CALL', 'AI_TOKEN']),
  quantity: z.coerce.number().int().min(1, 'Quantity must be positive integer'),
  metadata: z.record(z.any()).optional(),
});

class MeteringController {
  async generate(req, res, next) {
    try {
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        req.body?.idempotencyKey;

      if (!idempotencyKey) {
        throw new ValidationError('Idempotency-Key header is required for billable /generate requests');
      }

      const { prompt, model, inputTokens, cachedInputTokens, outputTokens, reasoningTokens } = req.body;

      const result = await meteringService.processBillableGeneration({
        tenantId: req.tenant.id,
        idempotencyKey,
        tokenUsage: {
          inputTokens,
          cachedInputTokens,
          outputTokens,
          reasoningTokens,
        },
        prompt,
        model,
      });

      // Set header indicating if response is a replayed duplicate
      if (result.isDuplicate) {
        res.setHeader('X-Idempotency-Replay', 'true');
      }

      res.status(200).json({
        success: true,
        data: result.data,
        metering: {
          isDuplicate: result.isDuplicate,
          usageEventId: result.usageEvent.id,
          costMicroCents: result.usageEvent.costMicroCents,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async recordDirect(req, res, next) {
    try {
      const idempotencyKey =
        req.headers['idempotency-key'] ||
        req.headers['x-idempotency-key'] ||
        req.body?.idempotencyKey;

      if (!idempotencyKey) {
        throw new ValidationError('Idempotency-Key header is required');
      }

      const { type, quantity, metadata } = req.body;

      const result = await meteringService.recordUsage({
        tenantId: req.tenant.id,
        type,
        quantity,
        idempotencyKey,
        metadata,
      });

      if (result.isDuplicate) {
        res.setHeader('X-Idempotency-Replay', 'true');
      }

      res.status(200).json({
        success: true,
        data: result.usageEvent,
        isDuplicate: result.isDuplicate,
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = {
  meteringController: new MeteringController(),
  generateSchema,
  directMeterSchema,
};
