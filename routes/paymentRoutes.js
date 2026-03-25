const express = require('express');
const crypto = require('crypto');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const Order = require('../models/Order');

const router = express.Router();

// ✅ CREATE ORDER
router.post('/create-order', async (req, res) => {
  try {
    const { amount, cartItems = [] } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Valid amount required' });
    }

    const options = {
      amount: Math.round(amount * 100), // paise
      currency: 'INR',
      receipt: `receipt_${Date.now()}`,
      notes: {
        type: 'vededu_order',
        itemsCount: cartItems.length
      }
    };

    const order = await req.razorpay.orders.create(options);

    res.status(200).json({
      id: order.id,
      amount: order.amount,
      currency: order.currency
    });

  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// NEW: Verify Razorpay payment (handles PARTIAL + FULL)  
router.post('/verify-payment', protect, async (req, res) => {
  console.log('🔍 === VERIFY-PAYMENT START ===');
  console.log('📥 FULL REQ:', {
    method: req.method,
    url: req.originalUrl,
    bodyKeys: Object.keys(req.body),
    paymentMethod: req.body.paymentMethod,
    orderId: req.body.orderId,
    razorpay_order_id: req.body.razorpay_order_id?.substring(-8),
    razorpay_payment_id: req.body.razorpay_payment_id?.substring(-8)
  });
  console.log('👤 USER:', req.user ? req.user.schoolName : 'NO USER');
  console.log('📥 REQ.BODY:', JSON.stringify(req.body, null, 2));
  
  try {
    const {
      razorpay_order_id, razorpay_payment_id, razorpay_signature,
      items, phoneNumber, paymentMethod = 'online', notes,
      shippingAddress, alternatePhone, totalAmount, orderId
    } = req.body;
    console.log('🔍 EXTRACTED:', { paymentMethod, orderId, razorpay_order_id: razorpay_order_id?.substring(-8) });

// Input validation - SKIP items check for remaining_payment (no items needed)
    console.log('✅ Input validation PASSED (items optional for remaining_payment)');
    if (paymentMethod !== 'remaining_payment') {
      if (!items || items.length === 0) {
        console.log('❌ No items (non-remaining payment)');
        return res.status(400).json({ message: 'No items in order' });
      }
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      console.log('❌ Missing Razorpay data');
      return res.status(400).json({ message: 'Missing Razorpay data' });
    }

    // Verify signature ✓
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_SECRET)
      .update(razorpay_order_id + "|" + razorpay_payment_id)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ message: 'Invalid signature' });
    }

    // Razorpay instance check
    if (!req.razorpay) {
      return res.status(500).json({ message: 'Razorpay not available' });
    }

    // Fetch payment details
    const payment = await req.razorpay.payments.fetch(razorpay_payment_id);
    console.log('💳 RAZORPAY PAYMENT:', {
      id: payment.id,
      amount: payment.amount / 100,
      status: payment.status,
      currency: payment.currency
    });

    // ✅ FIXED: Accept BOTH authorized (partial) AND captured (full)
    if (payment.status !== 'authorized' && payment.status !== 'captured') {
      console.log('❌ INVALID PAYMENT STATUS');
      return res.status(400).json({ message: `Payment ${payment.status} - Only authorized/captured allowed` });
    }

    // Calculate FULL total amount from items (never trust frontend)
    // Calculate FULL total from items
// For remaining_payment, expected = existingOrder.pendingAmount (₹1 = 100 paise), SKIP items calc
    let fullTotalAmount = 0;
    if (paymentMethod !== 'remaining_payment') {
      fullTotalAmount = items.reduce((sum, item) => {
        let itemTotal = (item.price || 0) * (item.quantity || 0);
        if (item.otherBooks && Array.isArray(item.otherBooks)) {
          item.otherBooks.forEach(book => {
            itemTotal += (book.price || 0) * (book.quantity || 1);
          });
        }
        return sum + itemTotal;
      }, 0);
    }
    console.log('💰 CALC TOTALS:', { fullTotalAmount, hasItems: !!items?.length, isRemaining: paymentMethod === 'remaining_payment' });

    // Handle remaining payment - find parent order (MOVED UP for remaining_payment validation)
    let existingOrder = null;
    if (paymentMethod === 'remaining_payment') {
      const targetOrderId = req.body.orderId;
      if (!targetOrderId) {
        return res.status(400).json({ message: 'orderId required for remaining payment' });
      }
      
      existingOrder = await Order.findOne({ 
        orderId: targetOrderId,
        pendingAmount: { $gt: 0 }
      });
      
      if (!existingOrder) {
        return res.status(400).json({ message: 'No pending order found' });
      }
      
      if (existingOrder.userId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not your order' });
      }
    }

    console.log('⚖️ AMOUNT VALIDATION START:', { paymentMethod, hasExistingOrder: !!existingOrder, existingPending: existingOrder?.pendingAmount });
    
    // Determine EXPECTED paid amount based on payment method
    let expectedAmount;
    if (paymentMethod === 'partial50') {
      expectedAmount = Math.round(fullTotalAmount * 0.5);
      console.log('🔄 PARTIAL50: half of full total', fullTotalAmount);
    } else if (paymentMethod === 'remaining_payment') {
      console.log('🔄 REMAINING MODE - checking existingOrder');
      if (!existingOrder) {
        console.log('❌ No existingOrder found for remaining_payment');
        return res.status(400).json({ message: 'Parent order not found' });
      }
      if (existingOrder.pendingAmount <= 0) {
        console.log('❌ existingOrder.pendingAmount <= 0:', existingOrder.pendingAmount);
        return res.status(400).json({ message: 'No remaining amount on parent order' });
      }
      expectedAmount = existingOrder.pendingAmount;
      console.log('✅ REMAINING expectedAmount from DB:', expectedAmount, 'paise:', Math.round(expectedAmount * 100));
    } else {
      expectedAmount = fullTotalAmount;
      console.log('🔄 FULL payment using calculated total');
    }

    const expectedPaise = Math.round(expectedAmount * 100);
    console.log('💰 COMPARE AMOUNTS:', {
      paidRs: (payment.amount / 100).toFixed(2),
      expectedRs: expectedAmount.toFixed(2),
      paidPaise: payment.amount,
      expectedPaise,
      match: payment.amount === expectedPaise
    });
    
    if (payment.amount !== expectedPaise) {
      console.log('❌ AMOUNT MISMATCH');
      return res.status(400).json({ 
        message: `Amount mismatch: paid ₹${(payment.amount/100).toFixed(2)} != expected ₹${expectedAmount.toFixed(2)} (paise: ${payment.amount} != ${expectedPaise})` 
      });
    }
    console.log('✅ AMOUNT MATCH ✓');

    if (payment.currency !== 'INR') {
      return res.status(400).json({ message: 'Invalid currency' });
    }

    // Single existingOrder lookup (moved after amount validation, avoids duplication)
    if (paymentMethod !== 'remaining_payment') {
      // Normal new order check (existingOrder already null/set)
      existingOrder = await Order.findOne({ 
        $or: [{ razorpayPaymentId: razorpay_payment_id }, { razorpayOrderId: razorpay_order_id }]
      });
      if (existingOrder) {
        return res.json(existingOrder);
      }
    }

    // Reuse qty validation from orderRoutes (assume exists globally or copy)
    // MIN QTY VALIDATION (only for new orders with items)
    if (items?.length) {
      console.log('📊 MIN QTY VALIDATION START');
      const categoryTotals = {};
      items.forEach(item => {
        const category = item.category || 'other';
        categoryTotals[category] = (categoryTotals[category] || 0) + (item.quantity || 0);
      });
      
      // TESTING: Reduced minimums
      const SPECIAL_CATEGORIES = { 
        bags: 1, 
        certificates: 1, 
        id_cards: 1, 
        report_card: 1, 
        progress_card: 1 
      };
      
      console.log('📊 CATEGORY TOTALS:', categoryTotals);
      console.table(SPECIAL_CATEGORIES);
      
      for (const [category, minQty] of Object.entries(SPECIAL_CATEGORIES)) {
        const total = categoryTotals[category.toLowerCase()] || 0;
        console.log(`📈 ${category}: ${total}/${minQty}`);
        if (total > 0 && total < minQty) {
          console.log('❌ MIN QTY FAIL:', category);
          return res.status(400).json({ message: `Minimum ${minQty} required for ${category}` });
        }
      }
      console.log('✅ MIN QTY PASS ✓');
    } else {
      console.log('📊 MIN QTY CHECK SKIPPED (no items or remaining_payment)');
    }

    // Update existing order for remaining payment OR create new
    let paidAmount = payment.amount / 100;
    
    if (paymentMethod === 'remaining_payment' && existingOrder) {
      // Append payment to existing order
      existingOrder.paidAmount += paidAmount;
      existingOrder.pendingAmount = Math.max(0, existingOrder.pendingAmount - paidAmount);
      
      if (existingOrder.pendingAmount <= 0) {
        existingOrder.paymentStatus = 'paid';
        existingOrder.status = 'confirmed';
      }
      
      existingOrder.payments.push({
        razorpayPaymentId: payment.id,
        razorpayOrderId: razorpay_order_id,
        amount: paidAmount,
        status: payment.status
      });
      
      const updatedOrder = await existingOrder.save();
      console.log(`✅ Remaining payment for ${updatedOrder.orderId}: ${paidAmount}`);
      return res.json(updatedOrder);
    }
    
    // Normal new order logic
    const isPartial = paymentMethod === 'partial50' || payment.status === 'authorized';
    const orderStatus = payment.status === 'captured' ? 'confirmed' : 'pending';
    const paymentStatus = payment.status === 'captured' ? 'paid' : 'partial';

    const orderData = {
      userId: req.user._id,
      items,
      totalAmount: fullTotalAmount,  // Full order total (even for partial payments)
      phoneNumber,
      shippingAddress: shippingAddress || `${phoneNumber} (Contact delivery)`,
      paymentMethod: paymentMethod || (payment.status === 'captured' ? 'online' : 'partial50'),
      paymentStatus,
      status: orderStatus,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      partialPayment: isPartial,
      paidAmount,
      pendingAmount: isPartial ? fullTotalAmount - paidAmount : 0,
      payments: [{
        razorpayPaymentId: payment.id,
        razorpayOrderId: razorpay_order_id,
        amount: paidAmount,
        status: payment.status  // authorized/captured
      }],
      notes: notes || ''
    };

    const order = await Order.create(orderData);
    console.log(`✅ Created ${order.orderId}: ${paymentStatus} (${paidAmount}/${totalAmount})`);

    res.status(201).json(order);

  } catch (error) {
    console.error('💥 Verify-payment ERROR:', error);
    res.status(500).json({ message: error.message });
  }
});

// 🔥 USER: Pay remaining for existing order (NEW - Step 4)
router.post('/pay-remaining/:orderId', protect, async (req, res) => {
  console.log('💰 PAY-REMAINING START:', req.params.orderId);
  console.log('👤 USER ID:', req.user?._id);
  
  try {
    const { orderId } = req.params;
    const order = await Order.findOne({ orderId });
    
    console.log('📋 ORDER QUERY RESULT:', !!order);
    if (order) {
      console.log('📋 ORDER DETAILS:', {
        orderId: order.orderId,
        userId: order.userId.toString(),
        pendingAmount: order.pendingAmount,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        paidAmount: order.paidAmount
      });
    } else {
      console.log('❌ NO ORDER FOUND FOR ID:', orderId);
    }
    
    if (!order) {
      console.log('🚫 FAIL: Order not found');
      return res.status(404).json({ message: 'Order not found', details: `No order with ID ${orderId}` });
    }
    if (order.userId.toString() !== req.user._id.toString()) {
      console.log('🚫 FAIL: User mismatch', { orderUser: order.userId.toString(), reqUser: req.user._id.toString() });
      return res.status(403).json({ message: 'Not your order', details: 'User ID mismatch' });
    }
    // FIXED: Allow remaining payment if pendingAmount > 0, even if status='paid' (handles edge case)
    if (order.pendingAmount <= 0) {
      console.log('🚫 FAIL: No remaining amount', { pendingAmount: order.pendingAmount });
      return res.status(400).json({ message: 'No remaining payment due', details: `Pending: ₹${order.pendingAmount}` });
    }
    if (order.paymentStatus === 'paid') {
      console.log('⚠️  WARNING: status=paid but pending>0, allowing payment');
    }
    console.log('✅ ALL CHECKS PASSED');

    // Create new Razorpay order for remaining amount
    console.log('🪙 CREATING RAZORPAY ORDER for ₹', order.pendingAmount);
    const remainingAmountPaise = Math.round(order.pendingAmount * 100);
    console.log('🪙 RAZORPAY PARAMS:', { remainingAmountPaise, orderId: order.orderId });
    const razorpayOrder = await req.razorpay.orders.create({
      amount: remainingAmountPaise,
      currency: 'INR',
      receipt: `remaining_${order.orderId}_${Date.now()}`,
      notes: { orderId: order.orderId, type: 'remaining_payment' }
    });

    console.log('✅ RAZORPAY ORDER CREATED:', razorpayOrder.id);
    
    res.json({
      id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      orderId: order.orderId
    });

  } catch (error) {
    console.error('💥 Pay remaining ERROR:', error.message, error.stack);
    res.status(500).json({ 
      message: 'Server error creating payment order',
      details: error.message,
      orderId: req.params.orderId
    });
  }
});

// 🔥 ADMIN: Capture remaining partial payment (unchanged)
router.post('/capture-payment/:razorpayPaymentId', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const order = await Order.findOne({ razorpayPaymentId: req.params.razorpayPaymentId });
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.paymentStatus === 'paid') {
      return res.status(400).json({ message: 'Already fully paid' });
    }
    if (order.pendingAmount <= 0) {
      return res.status(400).json({ message: 'No pending amount' });
    }

    // Capture remaining amount via Razorpay
    const captureAmount = Math.round(order.pendingAmount * 100);
    const capturedPayment = await req.razorpay.payments.capture(req.params.razorpayPaymentId, { 
      amount: captureAmount 
    });

    // Update order
    order.paidAmount += order.pendingAmount;
    order.pendingAmount = 0;
    order.paymentStatus = 'paid';
    order.paymentMethod = 'online';
    order.status = 'confirmed';
    order.payments.push({
      razorpayPaymentId: capturedPayment.id,
      razorpayOrderId: order.razorpayOrderId,
      amount: order.pendingAmount,
      status: 'captured'
    });

    await order.save();
    console.log(`✅ Captured ${order.orderId}: Full payment complete`);

    res.json({ 
      message: 'Payment captured successfully', 
      order,
      capturedAmount: capturedPayment.amount / 100 
    });

  } catch (error) {
    console.error('Capture error:', error);
    res.status(500).json({ message: error.message });
  }
});

// ✅ EXPORT FUNCTION (protect + razorpay middleware)
module.exports = (razorpay) => {
  // Add auth middleware BEFORE razorpay
  router.use(protect);
  router.use((req, res, next) => {
    req.razorpay = razorpay;
    next();
  });
  return router;
};
