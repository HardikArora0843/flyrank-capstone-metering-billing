const pricingService = require('../../src/services/pricing/pricing.service');
const { PRICING_CONFIG } = require('../../src/config/pricing.config');

describe('Pricing Engine — Pinned Constants and Calculations', () => {
  test('Verify pinned rates configuration', () => {
    expect(PRICING_CONFIG.TOKEN_RATES.INPUT_PER_1K_MICRO_CENTS).toBe(3000); // $3.00 / 1M
    expect(PRICING_CONFIG.TOKEN_RATES.CACHED_INPUT_PER_1K_MICRO_CENTS).toBe(750); // $0.75 / 1M (75% discount)
    expect(PRICING_CONFIG.TOKEN_RATES.OUTPUT_PER_1K_MICRO_CENTS).toBe(15000); // $15.00 / 1M
    expect(PRICING_CONFIG.TOKEN_RATES.REASONING_PER_1K_MICRO_CENTS).toBe(15000); // Billed at output rate
    expect(PRICING_CONFIG.API_CALL_RATES.DEFAULT_PER_CALL_MICRO_CENTS).toBe(1000); // $0.001 / call
  });

  test('Cached input tokens are cheaper than standard input tokens', () => {
    const freshCost = pricingService.calculateTokenCost({ inputTokens: 10000 });
    const cachedCost = pricingService.calculateTokenCost({ cachedInputTokens: 10000 });

    // 10,000 input tokens = 10 * 3,000 = 30,000 micro-cents ($0.03)
    expect(freshCost.totalCostMicroCents).toBe(30000);

    // 10,000 cached input tokens = 10 * 750 = 7,500 micro-cents ($0.0075)
    expect(cachedCost.totalCostMicroCents).toBe(7500);
    expect(cachedCost.totalCostMicroCents).toBeLessThan(freshCost.totalCostMicroCents);
    expect(cachedCost.totalCostMicroCents).toBe(freshCost.totalCostMicroCents * 0.25);
  });

  test('Reasoning tokens are billed exactly at output rate', () => {
    const outputCost = pricingService.calculateTokenCost({ outputTokens: 5000 });
    const reasoningCost = pricingService.calculateTokenCost({ reasoningTokens: 5000 });

    // 5,000 output tokens = 5 * 15,000 = 75,000 micro-cents
    expect(outputCost.totalCostMicroCents).toBe(75000);
    // 5,000 reasoning tokens = 5 * 15,000 = 75,000 micro-cents
    expect(reasoningCost.totalCostMicroCents).toBe(75000);
    expect(reasoningCost.totalCostMicroCents).toBe(outputCost.totalCostMicroCents);
  });

  test('Combined multi-token scenario calculates deterministic exact integer micro-cents', () => {
    // 2,000 input tokens -> 2 * 3,000 = 6,000
    // 4,000 cached input tokens -> 4 * 750 = 3,000
    // 1,000 output tokens -> 1 * 15,000 = 15,000
    // 3,000 reasoning tokens -> 3 * 15,000 = 45,000
    // Expected Total = 6,000 + 3,000 + 15,000 + 45,000 = 69,000 micro-cents ($0.0690)
    const result = pricingService.calculateTokenCost({
      inputTokens: 2000,
      cachedInputTokens: 4000,
      outputTokens: 1000,
      reasoningTokens: 3000,
    });

    expect(result.totalBillableTokens).toBe(10000);
    expect(result.totalCostMicroCents).toBe(69000);
    expect(result.totalCostCents).toBe(7); // 69000 / 10000 = 6.9 -> 7 cents
    expect(result.totalCostFormatted).toBe('$0.0690');
    expect(result.breakdown.input.costMicroCents).toBe(6000);
    expect(result.breakdown.cachedInput.costMicroCents).toBe(3000);
    expect(result.breakdown.output.costMicroCents).toBe(15000);
    expect(result.breakdown.reasoning.costMicroCents).toBe(45000);
  });

  test('API call calculation uses integer micro-cents', () => {
    const result = pricingService.calculateApiCallCost(25);
    // 25 calls * 1,000 micro-cents = 25,000 micro-cents ($0.0250)
    expect(result.costMicroCents).toBe(25000);
    expect(result.costCents).toBe(3);
    expect(result.costFormatted).toBe('$0.0250');
  });

  test('Negative token counts throw ValidationError', () => {
    expect(() => {
      pricingService.calculateTokenCost({ inputTokens: -100 });
    }).toThrow('Token counts cannot be negative');
  });
});
