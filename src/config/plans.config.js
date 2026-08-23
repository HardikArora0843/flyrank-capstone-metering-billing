/**
 * Core Plan Definitions
 * 
 * Free:
 * - 1,000 API calls/month
 * - 100,000 AI tokens/month
 * - $0 / month
 * 
 * Pro:
 * - 50,000 API calls/month
 * - 5,000,000 AI tokens/month
 * - $49 / month ($49.00 = 4900 cents)
 */

const PLANS = {
  FREE: {
    name: 'FREE',
    monthlyApiQuota: 1000,
    monthlyTokenQuota: 100000,
    priceCents: 0,
    currency: 'USD',
    description: 'Free tier for hobbyists and evaluation',
  },
  PRO: {
    name: 'PRO',
    monthlyApiQuota: 50000,
    monthlyTokenQuota: 5000000,
    priceCents: 4900,
    currency: 'USD',
    description: 'Pro tier for high-volume production applications',
  },
};

module.exports = { PLANS };
