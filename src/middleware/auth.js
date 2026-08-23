const authService = require('../services/auth/auth.service');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];
    const apiKeyHeader = req.headers['x-api-key'];

    const tenant = await authService.authenticateRequest(authHeader, apiKeyHeader);
    req.tenant = tenant;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { authenticate };
