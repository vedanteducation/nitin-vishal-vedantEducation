const cron = require('node-cron');
const Order = require('../models/Order');
const mongoose = require('mongoose');

/**
 * Cron job to cleanup abandoned partial payment orders
 * Runs every 30 minutes - deletes pending partial orders >30min old
 */
class CleanupService {
  constructor() {
    this.connection = null;
  }

  async connect() {
    if (!this.connection) {
      this.connection = await mongoose.createConnection(process.env.MONGO_URI);
    }
    return this.connection;
  }

  async cleanupPendingOrders() {
    try {
      const db = await this.connect();
      const OrderModel = db.model('Order', require('../models/Order').schema);

      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
      
      const result = await OrderModel.deleteMany({
        paymentStatus: 'pending',
        partialPayment: true,
        orderDate: { $lt: thirtyMinsAgo }
      });

      console.log(`🧹 Cleanup: Deleted ${result.deletedCount} abandoned partial orders`);
      return result.deletedCount;
    } catch (error) {
      console.error('Cleanup error:', error);
    }
  }

  startCron() {
    // Every 30 minutes
    cron.schedule('*/30 * * * *', async () => {
      console.log('🧹 Starting pending orders cleanup...');
      await this.cleanupPendingOrders();
    });

    console.log('✅ Cleanup cron started (every 30min)');
  }
}

module.exports = CleanupService;

