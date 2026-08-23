const { prisma } = require('../db/prisma');

class StripeEventRepository {
  async findByEventId(stripeEventId) {
    return prisma.stripeEvent.findUnique({
      where: { stripeEventId },
    });
  }

  async recordEvent(stripeEventId, eventType, status = 'processed', payload = null) {
    return prisma.stripeEvent.create({
      data: {
        stripeEventId,
        eventType,
        status,
        payload: payload ? JSON.stringify(payload) : null,
      },
    });
  }
}

module.exports = new StripeEventRepository();
