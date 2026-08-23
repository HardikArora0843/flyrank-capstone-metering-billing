const usageRepository = require('../../repositories/usage.repository');
const quotaService = require('../quota/quota.service');
const pricingService = require('../pricing/pricing.service');
const { ValidationError } = require('../../utils/errors');
const { logger } = require('../../utils/logger');

class MeteringService {
  /**
   * Process a billable AI Generation request with full idempotency & quota pre-enforcement.
   * 
   * @param {Object} params
   * @param {string} params.tenantId
   * @param {string} params.idempotencyKey
   * @param {Object} params.tokenUsage
   * @param {number} params.tokenUsage.inputTokens
   * @param {number} params.tokenUsage.cachedInputTokens
   * @param {number} params.tokenUsage.outputTokens
   * @param {number} params.tokenUsage.reasoningTokens
   * @param {string} [params.prompt]
   * @param {string} [params.model]
   * @returns {Promise<Object>} { result, isDuplicate, usageEvent }
   */
  async processBillableGeneration({
    tenantId,
    idempotencyKey,
    tokenUsage = {},
    prompt = 'Simulated prompt',
    model = 'flyrank-simulated-llm-v1',
  }) {
    if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
      throw new ValidationError('Idempotency-Key header is required for billable operations');
    }

    const trimmedKey = idempotencyKey.trim();

    // 1. Check if an event with this idempotency key already exists for this tenant
    const existingEvent = await usageRepository.findByIdempotencyKey(tenantId, trimmedKey);
    if (existingEvent) {
      logger.info('Duplicate request detected via idempotency key', {
        tenantId,
        idempotencyKey: trimmedKey,
        eventId: existingEvent.id,
      });

      let responsePayload = {};
      if (existingEvent.responsePayload) {
        try {
          responsePayload = JSON.parse(existingEvent.responsePayload);
        } catch {
          responsePayload = { message: 'Original response restored' };
        }
      }

      return {
        isDuplicate: true,
        usageEvent: {
          id: existingEvent.id,
          type: existingEvent.type,
          quantity: existingEvent.quantity,
          costMicroCents: existingEvent.costMicroCents,
          timestamp: existingEvent.timestamp,
        },
        data: responsePayload,
      };
    }

    // 2. Validate token counts
    const {
      inputTokens = 0,
      cachedInputTokens = 0,
      outputTokens = 0,
      reasoningTokens = 0,
    } = tokenUsage;

    const totalRequestedTokens =
      inputTokens + cachedInputTokens + outputTokens + reasoningTokens;

    if (totalRequestedTokens <= 0) {
      throw new ValidationError('Total token count must be greater than zero for generation');
    }

    // 3. Pre-enforce quota (Check quota BEFORE allowing billable action)
    // Counts as 1 API Call and totalRequestedTokens AI tokens
    await quotaService.checkQuota({
      tenantId,
      requestedApiCalls: 1,
      requestedTokens: totalRequestedTokens,
    });

    // 4. Calculate cost using integer pricing engine
    const tokenPricing = pricingService.calculateTokenCost({
      inputTokens,
      cachedInputTokens,
      outputTokens,
      reasoningTokens,
    });

    const apiPricing = pricingService.calculateApiCallCost(1);
    const combinedCostMicroCents = tokenPricing.totalCostMicroCents + apiPricing.costMicroCents;

    // 5. Construct simulated AI generation output
    const generationResult = {
      model,
      output: `[SIMULATED GENERATION] Successfully processed ${totalRequestedTokens} tokens for prompt.`,
      usage: {
        inputTokens,
        cachedInputTokens,
        outputTokens,
        reasoningTokens,
        totalTokens: totalRequestedTokens,
      },
      pricing: {
        tokenCostMicroCents: tokenPricing.totalCostMicroCents,
        apiCallCostMicroCents: apiPricing.costMicroCents,
        totalCostMicroCents: combinedCostMicroCents,
        totalCostCents: Math.round(combinedCostMicroCents / 10000),
        totalCostFormatted: `$${(combinedCostMicroCents / 1000000).toFixed(4)}`,
        breakdown: tokenPricing.breakdown,
      },
      completedAt: new Date().toISOString(),
    };

    // 6. Record usage event atomically with response payload for exact replay
    try {
      const usageEvent = await usageRepository.create({
        tenantId,
        type: 'AI_TOKEN',
        quantity: totalRequestedTokens,
        inputTokens,
        cachedInputTokens,
        outputTokens,
        reasoningTokens,
        costMicroCents: combinedCostMicroCents,
        idempotencyKey: trimmedKey,
        responsePayload: JSON.stringify(generationResult),
      });

      return {
        isDuplicate: false,
        usageEvent: {
          id: usageEvent.id,
          type: usageEvent.type,
          quantity: usageEvent.quantity,
          costMicroCents: usageEvent.costMicroCents,
          timestamp: usageEvent.timestamp,
        },
        data: generationResult,
      };
    } catch (err) {
      // Catch unique constraint violation in case of concurrent requests
      if (err.code === 'P2002' || (err.message && err.message.includes('Unique constraint failed'))) {
        logger.warn('Concurrent duplicate caught by unique constraint', {
          tenantId,
          idempotencyKey: trimmedKey,
        });
        const raceEvent = await usageRepository.findByIdempotencyKey(tenantId, trimmedKey);
        if (raceEvent && raceEvent.responsePayload) {
          return {
            isDuplicate: true,
            usageEvent: {
              id: raceEvent.id,
              type: raceEvent.type,
              quantity: raceEvent.quantity,
              costMicroCents: raceEvent.costMicroCents,
              timestamp: raceEvent.timestamp,
            },
            data: JSON.parse(raceEvent.responsePayload),
          };
        }
      }
      throw err;
    }
  }

  /**
   * Generic direct usage event recording.
   */
  async recordUsage({
    tenantId,
    type,
    quantity,
    idempotencyKey,
    metadata = {},
  }) {
    if (!idempotencyKey) {
      throw new ValidationError('Idempotency-Key is required');
    }

    const trimmedKey = idempotencyKey.trim();
    const existingEvent = await usageRepository.findByIdempotencyKey(tenantId, trimmedKey);
    if (existingEvent) {
      return {
        isDuplicate: true,
        usageEvent: existingEvent,
      };
    }

    if (quantity <= 0) {
      throw new ValidationError('Quantity must be greater than zero');
    }

    if (type === 'API_CALL') {
      await quotaService.checkQuota({ tenantId, requestedApiCalls: quantity });
      const pricing = pricingService.calculateApiCallCost(quantity);
      const usageEvent = await usageRepository.create({
        tenantId,
        type: 'API_CALL',
        quantity,
        costMicroCents: pricing.costMicroCents,
        idempotencyKey: trimmedKey,
        responsePayload: JSON.stringify({ type: 'API_CALL', quantity, metadata }),
      });
      return { isDuplicate: false, usageEvent };
    } else if (type === 'AI_TOKEN') {
      await quotaService.checkQuota({ tenantId, requestedTokens: quantity });
      const pricing = pricingService.calculateTokenCost({ outputTokens: quantity });
      const usageEvent = await usageRepository.create({
        tenantId,
        type: 'AI_TOKEN',
        quantity,
        outputTokens: quantity,
        costMicroCents: pricing.totalCostMicroCents,
        idempotencyKey: trimmedKey,
        responsePayload: JSON.stringify({ type: 'AI_TOKEN', quantity, metadata }),
      });
      return { isDuplicate: false, usageEvent };
    } else {
      throw new ValidationError(`Unsupported usage type: ${type}`);
    }
  }
}

module.exports = new MeteringService();
