const { AppError } = require('../utils/errors');
const { logger } = require('../utils/logger');

function errorHandler(err, req, res, next) {
  // If it's a custom application error
  if (err instanceof AppError) {
    if (err.statusCode === 429 && err.retryAfterSeconds) {
      res.setHeader('Retry-After', err.retryAfterSeconds.toString());
    }

    if (err.statusCode >= 500) {
      logger.error(`Server Error: ${err.message}`, {
        code: err.code,
        stack: err.stack,
        path: req.originalUrl,
      });
    } else {
      logger.warn(`Client Error (${err.statusCode}): ${err.message}`, {
        code: err.code,
        path: req.originalUrl,
      });
    }

    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details || undefined,
      },
    });
  }

  // Handle SyntaxError / JSON parse errors
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload in request body',
      },
    });
  }

  // Handle unhandled errors
  logger.error(`Unhandled Error: ${err.message}`, {
    stack: err.stack,
    path: req.originalUrl,
  });

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred',
    },
  });
}

module.exports = { errorHandler };
