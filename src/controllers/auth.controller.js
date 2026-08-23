const authService = require('../services/auth/auth.service');
const { z } = require('zod');

const registerSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  email: z.string().email('Invalid email address'),
});

const loginSchema = z.object({
  apiKey: z.string().min(1, 'API key is required'),
});

class AuthController {
  async register(req, res, next) {
    try {
      const result = await authService.register(req.body);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async login(req, res, next) {
    try {
      const result = await authService.loginWithApiKey(req.body.apiKey);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async me(req, res, next) {
    try {
      res.status(200).json({
        success: true,
        data: {
          tenant: {
            id: req.tenant.id,
            name: req.tenant.name,
            email: req.tenant.email,
            apiKey: req.tenant.apiKey,
            subscription: req.tenant.subscription,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

module.exports = {
  authController: new AuthController(),
  registerSchema,
  loginSchema,
};
