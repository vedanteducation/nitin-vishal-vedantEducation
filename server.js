require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const Razorpay = require('razorpay');

const app = express();
const PORT = process.env.PORT || 5000;

// Razorpay instance
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_SECRET
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '30mb' }));

app.use('/api', (req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
  next();
});

// DB
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB Connected'))
  .catch(err => console.log(err));

// Routes
const paymentRoutes = require('./routes/paymentRoutes');
const orderRoutes = require('./routes/orderRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const productRoutes = require('./routes/productRoutes');
const userRoutes = require('./routes/userRoutes');
const reviewRoutes = require('./routes/reviewRoutes');

app.use('/api/payment', (req, res, next) => {
  req.razorpay = razorpay;
  next();
}, paymentRoutes(razorpay));

app.use('/api/orders', orderRoutes);

app.use('/api/settings', settingsRoutes);
app.use('/api/products', productRoutes);
app.use('/api/users', userRoutes);
app.use('/api/reviews', reviewRoutes);

// Test
app.get('/', (req, res) => {
  res.send('Server running');
});

// Serve static uploads folder - FIX BROKEN PRODUCT IMAGES
const path = require('path');
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Start
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
