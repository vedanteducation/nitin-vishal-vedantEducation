const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const Order = require('../models/Order');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// =========================
// ⚙️ CONFIG
// =========================
const SPECIAL_CATEGORIES = {
  bags: 1,
  certificates: 50,
  id_cards: 50,
  report_card: 50,
  progress_card: 50
};

// =========================
// 🔍 CATEGORY VALIDATION
// =========================
const validateCategoryTotals = async (items) => {
  if (!items || items.length === 0) return { valid: true };

  const categoryTotals = {};

  items.forEach(item => {
    const category = item.category || item.product?.category || 'other';
    categoryTotals[category] = (categoryTotals[category] || 0) + (item.quantity || 0);
  });

  for (const [category, minQty] of Object.entries(SPECIAL_CATEGORIES)) {
    const total = Object.entries(categoryTotals)
      .find(([key]) => key.toLowerCase() === category.toLowerCase())?.[1] || 0;

    if (total > 0 && total < minQty) {
      return {
        valid: false,
        message: `Minimum ${minQty} required for ${category}`
      };
    }
  }

  return { valid: true };
};

// =========================
// 🆔 GENERATORS
// =========================
const generateOrderId = () =>
  `VED${Date.now()}${Math.floor(Math.random() * 1000)}`;

const generateTrackingNumber = () =>
  `TRK${Date.now()}${Math.floor(Math.random() * 1000)}`;

// ✅ REMOVED: verify-payment (moved to paymentRoutes.js)


// =========================
// 💵 COD ORDER
// =========================
router.post('/cod', protect, async (req, res) => {
  try {
    const {
      items,
      totalAmount,
      shippingAddress,
      state,
      district,
      pincode,
      phoneNumber,
      notes
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'No items in order' });
    }

    const qtyValidation = await validateCategoryTotals(items);
    if (!qtyValidation.valid) {
      return res.status(400).json({ message: qtyValidation.message });
    }

    const order = new Order({
      userId: req.user._id,
      orderId: generateOrderId(),
      trackingNumber: generateTrackingNumber(),
      items,
      totalAmount,
      shippingAddress: `${shippingAddress}, ${district}, ${state} - ${pincode}`,
      phoneNumber,
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      status: 'pending',
      notes
    });

    const savedOrder = await order.save();
    res.status(201).json(savedOrder);

  } catch (error) {
    console.error('COD error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// =========================
// 📦 MY ORDERS
// =========================
router.get('/my-orders', protect, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// =========================
// 👥 USER ORDERS
// =========================
router.get('/user/:userId', protect, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.params.userId }).sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// =========================
// 📊 MY TRANSACTIONS (NEW - Step 2)
// =========================
router.get('/my-transactions', protect, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user._id })
      .populate('userId', 'schoolName schoolEmail phoneNumber')
      .populate('payments', 'razorpayPaymentId amount paymentDate status')
      .sort({ createdAt: -1 });
    
    // Compute effectivePaymentStatus
    const transactions = orders.map(order => ({
      ...order.toObject(),
      effectivePaymentStatus: order.pendingAmount > 0 ? 'partial' : order.paymentStatus
    }));
    
    res.json(transactions);
  } catch (err) {
    console.error('My transactions error:', err);
    res.status(500).json({ message: err.message });
  }
});


// =========================
// ❌ CANCEL ORDER
// =========================
router.delete('/:orderId', protect, async (req, res) => {
  try {
    const order = await Order.findOne({ orderId: req.params.orderId });

    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (order.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (order.status !== 'pending') {
      return res.status(400).json({ message: 'Cannot cancel' });
    }

    order.status = 'cancelled';
    await order.save();

    res.json({ message: 'Cancelled', order });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// =========================
// 🔥 ADMIN: ALL ORDERS
// =========================
router.get('/', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const orders = await Order.find({})
      .sort({ createdAt: -1 })
      .populate('userId', 'schoolName schoolEmail phoneNumber state district pincode');

    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// =========================
// 🔥 ADMIN: UPDATE ORDER
// =========================
router.put('/:orderId', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const { status, paymentStatus } = req.body;

    const order = await Order.findOne({ orderId: req.params.orderId });
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (status !== undefined) order.status = status;
    if (paymentStatus !== undefined) order.paymentStatus = paymentStatus;

    await order.save();

    const updatedOrder = await Order.findById(order._id)
      .populate('userId', 'schoolName schoolEmail phoneNumber state district pincode');

    res.json(updatedOrder);

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;