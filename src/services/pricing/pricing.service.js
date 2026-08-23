const { PRICING_CONFIG } = require('../../config/pricing.config');
const { ValidationError } = require('../../utils/errors');

class PricingService {
  /**
   * Calculate cost in integer micro-cents for AI token usage.
   * 
   * @param {Object} tokens
   * @param {number} tokens.inputTokens - Standard fresh input tokens
   * @param {number} tokens.cachedInputTokens - Discounted cached input tokens
   * @param {number} tokens.outputTokens - Standard output tokens
   * @param {number} tokens.reasoningTokens - Reasoning tokens (billed at output rate)
   * @returns {Object} breakdown with integer micro-cents
   */
  calculateTokenCost({
    inputTokens = 0,
    cachedInputTokens = 0,
    outputTokens = 0,
    reasoningTokens = 0,
  } = {}) {
    if (
      inputTokens < 0 ||
      cachedInputTokens < 0 ||
      outputTokens < 0 ||
      reasoningTokens < 0
    ) {
      throw new ValidationError('Token counts cannot be negative');
    }

    const { TOKEN_RATES } = PRICING_CONFIG;

    // Integer micro-cents calculations
    // Rate is defined per 1,000 tokens
    const inputCostMicroCents = Math.round(
      (inputTokens * TOKEN_RATES.INPUT_PER_1K_MICRO_CENTS) / 1000
    );
    const cachedInputCostMicroCents = Math.round(
      (cachedInputTokens * TOKEN_RATES.CACHED_INPUT_PER_1K_MICRO_CENTS) / 1000
    );
    const outputCostMicroCents = Math.round(
      (outputTokens * TOKEN_RATES.OUTPUT_PER_1K_MICRO_CENTS) / 1000
    );
    const reasoningCostMicroCents = Math.round(
      (reasoningTokens * TOKEN_RATES.REASONING_PER_1K_MICRO_CENTS) / 1000
    );

    const totalCostMicroCents =
      inputCostMicroCents +
      cachedInputCostMicroCents +
      outputCostMicroCents +
      reasoningCostMicroCents;

    const totalBillableTokens =
      inputTokens + cachedInputTokens + outputTokens + reasoningTokens;

    return {
      totalBillableTokens,
      breakdown: {
        input: {
          tokens: inputTokens,
          ratePer1kMicroCents: TOKEN_RATES.INPUT_PER_1K_MICRO_CENTS,
          costMicroCents: inputCostMicroCents,
        },
        cachedInput: {
          tokens: cachedInputTokens,
          ratePer1kMicroCents: TOKEN_RATES.CACHED_INPUT_PER_1K_MICRO_CENTS,
          costMicroCents: cachedInputCostMicroCents,
        },
        output: {
          tokens: outputTokens,
          ratePer1kMicroCents: TOKEN_RATES.OUTPUT_PER_1K_MICRO_CENTS,
          costMicroCents: outputCostMicroCents,
        },
        reasoning: {
          tokens: reasoningTokens,
          ratePer1kMicroCents: TOKEN_RATES.REASONING_PER_1K_MICRO_CENTS,
          costMicroCents: reasoningCostMicroCents,
        },
      },
      totalCostMicroCents,
      totalCostCents: Math.round(totalCostMicroCents / PRICING_CONFIG.UNITS.MICRO_CENTS_PER_CENT),
      totalCostFormatted: `$${(totalCostMicroCents / PRICING_CONFIG.UNITS.MICRO_CENTS_PER_DOLLAR).toFixed(4)}`,
    };
  }

  /**
   * Calculate cost in integer micro-cents for API calls.
   * 
   * @param {number} count - Number of API calls
   * @returns {Object}
   */
  calculateApiCallCost(count = 1) {
    if (count < 0) {
      throw new ValidationError('API call count cannot be negative');
    }

    const { API_CALL_RATES } = PRICING_CONFIG;
    const costMicroCents = count * API_CALL_RATES.DEFAULT_PER_CALL_MICRO_CENTS;

    return {
      count,
      ratePerCallMicroCents: API_CALL_RATES.DEFAULT_PER_CALL_MICRO_CENTS,
      costMicroCents,
      costCents: Math.round(costMicroCents / PRICING_CONFIG.UNITS.MICRO_CENTS_PER_CENT),
      costFormatted: `$${(costMicroCents / PRICING_CONFIG.UNITS.MICRO_CENTS_PER_DOLLAR).toFixed(4)}`,
    };
  }
}

module.exports = new PricingService();
