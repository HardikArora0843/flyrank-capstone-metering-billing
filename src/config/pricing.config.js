/**
 * Pinning pricing constants for FlyRank Usage Metering & Billing Engine.
 * 
 * Integer Unit Rule:
 * All currency values are calculated and stored in integer micro-cents.
 * 1 USD = 100 Cents = 1,000,000 Micro-Cents.
 * 1 Cent = 10,000 Micro-Cents.
 * 
 * Rules from PDF:
 * 1. Cached input tokens are cheaper than normal input tokens.
 * 2. Reasoning tokens count as output tokens.
 * 3. Token categories cannot simply be added together and priced using one generic rate.
 * 4. Pricing constants must be pinned in configuration.
 * 5. Pricing calculations must have deterministic tests.
 */

const PRICING_CONFIG = {
  CURRENCY: 'USD',
  UNITS: {
    MICRO_CENTS_PER_CENT: 10000,
    MICRO_CENTS_PER_DOLLAR: 1000000,
  },
  // Token Pricing per 1,000 tokens in micro-cents
  TOKEN_RATES: {
    // $3.00 per 1M tokens = $0.003 per 1K tokens = 0.3 cents = 3,000 micro-cents per 1k tokens
    INPUT_PER_1K_MICRO_CENTS: 3000,

    // 75% discount on cached inputs: $0.75 per 1M tokens = 750 micro-cents per 1k tokens
    CACHED_INPUT_PER_1K_MICRO_CENTS: 750,

    // $15.00 per 1M tokens = $0.015 per 1K tokens = 1.5 cents = 15,000 micro-cents per 1k tokens
    OUTPUT_PER_1K_MICRO_CENTS: 15000,

    // Reasoning tokens count as output tokens: 15,000 micro-cents per 1k tokens
    REASONING_PER_1K_MICRO_CENTS: 15000,
  },
  // Base API Call rate in micro-cents per call ($0.001 per call = 0.1 cents = 1,000 micro-cents)
  API_CALL_RATES: {
    DEFAULT_PER_CALL_MICRO_CENTS: 1000,
  },
};

module.exports = { PRICING_CONFIG };
