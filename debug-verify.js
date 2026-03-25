const express = require('express');
const app = express();
app.use(express.json());

app.post('/api/payment/debug-verify', (req, res) => {
  console.log('=== DEBUG VERIFY PAYMENT ===');
  console.log('Body:', JSON.stringify(req.body, null, 2));
  console.log('totalAmount:', req.body.totalAmount);
  console.log('razorpay_order_id:', req.body.razorpay_order_id);
  console.log('razorpay_payment_id:', req.body.razorpay_payment_id);
  console.log('paymentMethod:', req.body.paymentMethod);
  console.log('====================');
  res.json({ debug: true, received: req.body });
});

app.listen(5001, () => console.log('Debug server on 5001'));

