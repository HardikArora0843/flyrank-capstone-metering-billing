/**
 * Structured logger with secret sanitization.
 * Never logs sensitive credentials, Stripe keys, JWT secrets, or tokens.
 */

const SENSITIVE_PATTERNS = [
  /sk_test_[a-zA-Z0-9_]+/g,
  /sk_live_[a-zA-Z0-9_]+/g,
  /whsec_[a-zA-Z0-9_]+/g,
  /Bearer\s+[a-zA-Z0-9\-._~+/]+=*/gi,
  /eyJ[a-zA-Z0-9-_]+\.[a-zA-Z0-9-_]+\.[a-zA-Z0-9-_]+/g, // JWT tokens
  /api[_-]?key["']?\s*[:=]\s*["']?[a-zA-Z0-9_\-]+/gi,
  /password["']?\s*[:=]\s*["']?[^"'\s]+/gi,
];

function sanitize(input) {
  if (typeof input === 'string') {
    let sanitized = input;
    for (const pattern of SENSITIVE_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[REDACTED_SECRET]');
    }
    return sanitized;
  }
  if (input !== null && typeof input === 'object') {
    const clone = Array.isArray(input) ? [] : {};
    for (const [key, value] of Object.entries(input)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes('password') ||
        lowerKey.includes('secret') ||
        lowerKey.includes('token') ||
        lowerKey.includes('apikey') ||
        lowerKey.includes('api_key') ||
        lowerKey.includes('authorization')
      ) {
        clone[key] = '[REDACTED_SECRET]';
      } else if (typeof value === 'object' && value !== null) {
        clone[key] = sanitize(value);
      } else if (typeof value === 'string') {
        clone[key] = sanitize(value);
      } else {
        clone[key] = value;
      }
    }
    return clone;
  }
  return input;
}

const logger = {
  info: (message, context = {}) => {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[INFO] ${new Date().toISOString()} - ${sanitize(message)}`, sanitize(context));
    }
  },
  warn: (message, context = {}) => {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(`[WARN] ${new Date().toISOString()} - ${sanitize(message)}`, sanitize(context));
    }
  },
  error: (message, context = {}) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[ERROR] ${new Date().toISOString()} - ${sanitize(message)}`, sanitize(context));
    }
  },
  debug: (message, context = {}) => {
    if (process.env.NODE_ENV === 'development') {
      console.debug(`[DEBUG] ${new Date().toISOString()} - ${sanitize(message)}`, sanitize(context));
    }
  },
};

module.exports = { logger, sanitize };
