const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  orderId: {
    type: String,
    required: false,  // ✅ pre-save generates it
    unique: true
  },
  items: [{
    productId: { type: String, required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    price: { type: Number, required: true },
    imageUrl: { type: String }
  }],
  totalAmount: {
    type: Number,
    required: true
  },
  shippingAddress: {
    type: String,
    required: true
  },
  phoneNumber: {
    type: String,
    required: true
  },
paymentMethod: {
    type: String,
    enum: ['cod', 'card', 'online', 'partial50'],
    default: 'cod'
  },
paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'partial'],
    default: 'pending'
  },
  transactionId: {
    type: String
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  trackingNumber: {
    type: String
  },
  orderDate: {
    type: Date,
    default: Date.now
  },
  deliveryDate: {
    type: Date
  },
  notes: {
    type: String
  },
  razorpayOrderId: {
    type: String
  },
  razorpayPaymentId: {
    type: String
  },
razorpaySignature: {
    type: String
  },
  partialPayment: {
    type: Boolean,
    default: false
  },
  paidAmount: {
    type: Number,
    default: 0
  },
  pendingAmount: {
    type: Number,
    default: 0
  },
  payments: [{
    razorpayPaymentId: { type: String, required: true },
    razorpayOrderId: String,
    amount: { type: Number, required: true },
    paymentDate: { type: Date, default: Date.now },
    status: { type: String, enum: ['created','authorized','captured','failed'], default: 'captured' }
  }]
}, { timestamps: true });

// Virtual for effective payment status (Step 3)
OrderSchema.virtual('effectivePaymentStatus').get(function() {
  return this.pendingAmount > 0 ? 'partial' : this.paymentStatus;
});

// Enable virtuals in JSON output
OrderSchema.set('toJSON', { virtuals: true });
OrderSchema.set('toObject', { virtuals: true });

// Generate unique order ID before saving
OrderSchema.pre('save', async function(next) {
  console.log('📝 ORDER PRE-SAVE:', {
    _id: this._id,
    orderId: this.orderId,
    totalAmount: this.totalAmount,
    paidAmount: this.paidAmount,
    pendingAmount: this.pendingAmount
  });

  if (!this.orderId) {
    const date = new Date();
    const year = date.getFullYear().toString().slice(-2);
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    this.orderId = `VED${year}${month}${day}${random}`;
    console.log('🆕 GENERATED orderId:', this.orderId);
  }
  
  if (!this.trackingNumber) {
    this.trackingNumber = `TRK${Date.now()}${Math.floor(Math.random() * 1000)}`;
  }
  
  next();
});

const Order = mongoose.model('Order', OrderSchema);
module.exports = Order;
