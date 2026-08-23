const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const tenantRepository = require('../../repositories/tenant.repository');
const subscriptionRepository = require('../../repositories/subscription.repository');
const { env } = require('../../config/env');
const { AuthenticationError, ConflictError, NotFoundError } = require('../../utils/errors');

class AuthService {
  generateApiKey() {
    return `fr_${crypto.randomBytes(24).toString('hex')}`;
  }

  generateToken(tenant) {
    return jwt.sign(
      {
        tenantId: tenant.id,
        email: tenant.email,
        name: tenant.name,
      },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );
  }

  verifyToken(token) {
    try {
      return jwt.verify(token, env.JWT_SECRET);
    } catch {
      throw new AuthenticationError('Invalid or expired authentication token');
    }
  }

  async register({ name, email }) {
    const existing = await tenantRepository.findByEmail(email);
    if (existing) {
      throw new ConflictError(`Tenant with email ${email} already exists`);
    }

    const freePlan = await subscriptionRepository.findPlanByName('FREE');
    if (!freePlan) {
      throw new NotFoundError('FREE plan configuration not found in database');
    }

    const apiKey = this.generateApiKey();
    const now = new Date();
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

    const tenant = await tenantRepository.create({
      name,
      email,
      apiKey,
      subscription: {
        create: {
          planId: freePlan.id,
          status: 'active',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      },
    });

    const token = this.generateToken(tenant);

    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        email: tenant.email,
        apiKey: tenant.apiKey,
        subscription: tenant.subscription,
      },
      token,
    };
  }

  async loginWithApiKey(apiKey) {
    if (!apiKey) {
      throw new AuthenticationError('API Key is required');
    }

    const tenant = await tenantRepository.findByApiKey(apiKey);
    if (!tenant) {
      throw new AuthenticationError('Invalid API Key');
    }

    const token = this.generateToken(tenant);

    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        email: tenant.email,
        apiKey: tenant.apiKey,
        subscription: tenant.subscription,
      },
      token,
    };
  }

  async authenticateRequest(authHeader, apiKeyHeader) {
    // 1. Bearer JWT
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const decoded = this.verifyToken(token);
      const tenant = await tenantRepository.findById(decoded.tenantId);
      if (!tenant) {
        throw new AuthenticationError('Tenant associated with token not found');
      }
      return tenant;
    }

    // 2. x-api-key header
    if (apiKeyHeader) {
      const tenant = await tenantRepository.findByApiKey(apiKeyHeader.trim());
      if (!tenant) {
        throw new AuthenticationError('Invalid API Key provided in header');
      }
      return tenant;
    }

    throw new AuthenticationError('Authentication required. Provide Authorization Bearer token or x-api-key header.');
  }
}

module.exports = new AuthService();
