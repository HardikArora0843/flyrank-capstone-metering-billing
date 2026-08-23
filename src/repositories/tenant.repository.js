const { prisma } = require('../db/prisma');

class TenantRepository {
  async findById(id) {
    return prisma.tenant.findUnique({
      where: { id },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });
  }

  async findByApiKey(apiKey) {
    return prisma.tenant.findUnique({
      where: { apiKey },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });
  }

  async findByEmail(email) {
    return prisma.tenant.findUnique({
      where: { email },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });
  }

  async create(data) {
    return prisma.tenant.create({
      data,
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });
  }
}

module.exports = new TenantRepository();
