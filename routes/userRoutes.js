const express = require('express');
const router = express.Router();
const User = require('../models/User');
const mongoose = require('mongoose');

const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const nodemailer = require('nodemailer');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

router.post('/register', async (req, res) => {
  const { schoolName, schoolEmail, phoneNumber, address, state, district, pincode, password } = req.body;
  try {
    const userExists = await User.findOne({ schoolEmail });
    if (userExists) return res.status(400).json({ message: 'User already exists' });
    const user = await User.create({ schoolName, schoolEmail, phoneNumber, address, state, district, pincode, password });
    
    // Send welcome email (non-blocking)
    sendWelcomeEmail(user.schoolEmail, user.schoolName).catch(console.error);
    
    if (user) res.status(201).json({ _id: user._id, schoolName: user.schoolName, schoolEmail: user.schoolEmail, phoneNumber: user.phoneNumber, address: user.address, state: user.state, district: user.district, pincode: user.pincode, role: user.role });
    else res.status(400).json({ message: 'Invalid user data' });
  } catch (error) { console.error(error); res.status(500).json({ message: 'Server error' }); }
});

router.post('/login', async (req, res) => {
  const { schoolEmail, password } = req.body;
  const user = await User.findOne({ schoolEmail });
  if (user && (await user.matchPassword(password))) {
    res.json({ 
      _id: user._id, 
      schoolName: user.schoolName, 
      schoolEmail, 
      phoneNumber: user.phoneNumber,
      address: user.address,
      state: user.state,
      district: user.district,
      pincode: user.pincode,
      role: user.role, 
      cart: user.cart || [],
      savedForLater: user.savedForLater || [],
      token: user.generateAuthToken() 
    });
  } else res.status(401).json({ message: 'Invalid email or password' });
});

// Get user's cart
router.get('/cart', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    res.json({ cart: user.cart || [] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update user's cart
router.put('/cart', protect, async (req, res) => {
  try {
    const { cart } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { cart: cart },
      { new: true, runValidators: true }
    );
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({ cart: user.cart });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's saved for later items
router.get('/saved-for-later', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    res.json({ savedForLater: user.savedForLater || [] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update user's saved for later items
router.put('/saved-for-later', protect, async (req, res) => {
  try {
    const { savedForLater } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { savedForLater: savedForLater },
      { new: true, runValidators: true }
    );
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({ savedForLater: user.savedForLater });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Protected route - only authenticated users can access
router.get('/profile', protect, (req, res) => {
  res.json({
    _id: req.user._id,
    schoolName: req.user.schoolName,
    schoolEmail: req.user.schoolEmail,
    phoneNumber: req.user.phoneNumber,
    address: req.user.address,
    state: req.user.state,
    district: req.user.district,
    pincode: req.user.pincode,
    role: req.user.role,
  });
});

// Protected route - only users with 'admin' or 'publisherhouse' roles can access
router.get('/admin-data', protect, authorizeRoles('admin', 'publisherhouse'), (req, res) => {
  res.json({ message: `Welcome ${req.user.schoolName}, you have access to admin data as a ${req.user.role}.` });
});

// Get all users - PROTECTED: only admin can access
router.get('/all', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const users = await User.find({}).select('-password');
    res.json(users);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update user - PROTECTED: admin or own user
router.put('/:id', protect, async (req, res) => {
  try {
    const userId = req.params.id;
    
    // Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: 'Invalid user ID format' });
    }
    
    // Find target user
    const user = await User.findById(userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // Auth checks
    if (req.user._id.toString() !== userId && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to update this user' });
    }
    
    // Admin-only role changes
    const updateData = {
      schoolName: req.body.schoolName,
      schoolEmail: req.body.schoolEmail,
      phoneNumber: req.body.phoneNumber,
      address: req.body.address,
      state: req.body.state,
      district: req.body.district,
      pincode: req.body.pincode
    };
    
    // Role only if admin
    if (req.user.role === 'admin' && req.body.role) {
      updateData.role = req.body.role;
    }
    
    // Atomic update - skips unchanged field validation
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { 
        runValidators: true, 
        new: true,
        select: '-password -otp -otpExpiry'
      }
    ).select('-password');
    
    res.json(updatedUser);
  } catch (error) {
    console.error('User update error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});



// Delete user - PROTECTED: only admin can delete
router.delete('/:id', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    if (req.user._id.toString() === req.params.id) {
      return res.status(400).json({ message: 'Cannot delete your own account' });
    }
    
    await user.deleteOne();
    res.json({ message: 'User removed' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Seed admin user endpoint - PROTECTED: only admin can create
router.post('/seed-admin', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const { schoolEmail, password } = req.body;
    
    // Check if admin already exists
    const existingAdmin = await User.findOne({ role: 'admin' });
    if (existingAdmin) {
      return res.status(400).json({ message: 'Admin user already exists' });
    }
    
    // Create admin user
    const adminUser = await User.create({
      schoolName: 'Vedant Education Admin',
      schoolEmail: schoolEmail || 'admin@vedant.com',
      phoneNumber: '+91 98765 43210',
      address: 'Vedant Education HQ',
      password: password || 'admin123',
      role: 'admin'
    });
    
    res.status(201).json({ 
      message: 'Admin user created successfully',
      admin: {
        schoolName: adminUser.schoolName,
        schoolEmail: adminUser.schoolEmail,
        role: adminUser.role
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// === FORGOT PASSWORD OTP ROUTES ===

// Generate 6-digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Send Welcome Email after registration (reuse same transporter config)
const sendWelcomeEmail = async (email, schoolName) => {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // SSL connection (465 port)
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_APP_PASS
    }
  });

  /*
    Gmail App Password setup:
    1. Enable 2FA on Gmail
    2. Google Account → Security → App passwords → Generate app password
    3. Add to backend/.env:
       SMTP_USER=yourgmail@gmail.com
       SMTP_APP_PASS=abcd efgh ijkl mnop  # 16-char code
  */

  const mailOptions = {
    from: process.env.EMAIL_FROM || 'noreply@vedanteducation.com',
    to: email,
    subject: 'Welcome to Vedant Education!',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #2c3e50;">🎉 Welcome to Vedant Education, ${schoolName}!</h2>
        <p>Hi <strong>${schoolName}</strong>,</p>
        <p>Your account has been successfully created. We're excited to have you on board!</p>
        <div style="background: #e8f5e8; padding: 20px; border-radius: 8px; text-align: center; margin: 20px 0;">
          <h3>📚 Premium Educational Materials for Schools</h3>
        </div>
        <p>You can now:</p>
        <ul>
          <li>Browse our premium educational books</li>
          <li>Manage your cart and orders</li>
          <li>Access your school dashboard</li>
        </ul>
        <hr style="border: 1px solid #eee;">
        <p>If you need any assistance, please don't hesitate to contact us.</p>
        <p>Happy Learning!<br><strong>Vedant Education Team</strong></p>
      </div>
    `
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Welcome email sent to ${email}`);
  } catch (error) {
    console.error(`❌ Failed to send welcome email to ${email}:`, error.message);
  }
};

// Send OTP email using nodemailer
const sendOTPEmail = async (email, otp) => {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // SSL connection (465 port)
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_APP_PASS
    }
  });

  /*
    Gmail App Password setup:
    1. Enable 2FA on Gmail
    2. Google Account → Security → App passwords → Generate app password
    3. Add to backend/.env:
       SMTP_USER=yourgmail@gmail.com
       SMTP_APP_PASS=abcd efgh ijkl mnop  # 16-char code
  */

  const mailOptions = {
    from: process.env.EMAIL_FROM || 'noreply@vedanteducation.com',
    to: email,
    subject: 'Vedant Education - Password Reset OTP',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Your Password Reset OTP</h2>
        <p>Hello,</p>
        <p>Use this One-Time Password (OTP) to reset your password:</p>
        <div style="background: #f0f8ff; padding: 20px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
          ${otp}
        </div>
        <p>This OTP is valid for <strong>15 minutes</strong>. If you didn't request this, please ignore this email.</p>
        <hr>
        <p>Best regards,<br>Vedant Education Team</p>
      </div>
    `
  };

  await transporter.sendMail(mailOptions);
};

// POST /api/users/forgot-password - Send OTP
router.post('/forgot-password', async (req, res) => {
  try {
    const { schoolEmail } = req.body;
    
    if (!schoolEmail) {
      return res.status(400).json({ message: 'School email is required' });
    }

    // Find user by email
    const user = await User.findOne({ schoolEmail });
    if (!user) {
      return res.status(404).json({ message: 'No account found with this email' });
    }

    // Generate and hash OTP
    const otp = generateOTP();
    const salt = await bcrypt.genSalt(10);
    const hashedOtp = await bcrypt.hash(otp, salt);

    // Calculate timestamps (UTC)
    const now = Date.now();
    const otpExpiryTime = now + 15 * 60 * 1000; // 15 min for reliable testing
    const otpExpiry = new Date(otpExpiryTime); // Explicit Date for Mongoose


    // Set OTP and expiry
    user.otp = hashedOtp;
    user.otpExpiry = otpExpiry;

    // Graceful save with error handling
    try {
      await user.save({ validateBeforeSave: false });
      console.log(`💾 OTP saved successfully at ${new Date().toISOString()} for ${schoolEmail}`);
    } catch (saveError) {
      console.error(`❌ Failed to save OTP for ${schoolEmail}:`, saveError.message);
      // Continue - OTP generated, email will still be sent
    }

    // Send email (non-blocking with error handling)
    sendOTPEmail(schoolEmail, otp).catch(error => {
      console.error(`❌ Failed to send OTP to ${schoolEmail}:`, error.message);
      // Don't fail the route, OTP saved in DB
    });

    res.status(200).json({ 
      success: true, 
      message: 'OTP sent successfully to your email. Check your inbox/spam.' 
    });


  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Server error sending OTP' });
  }
});

// POST /api/users/verify-otp - Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { schoolEmail, otp } = req.body;

    if (!schoolEmail || !otp) {
      return res.status(400).json({ message: 'Email and OTP are required' });
    }

    const user = await User.findOne({ schoolEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Log verification attempt
    const now = Date.now();
    console.log(`🔍 OTP verification attempt at ${new Date(now).toISOString()} for ${schoolEmail}`);
    
    // Check expiry first
    if (!user.otpExpiry || now > user.otpExpiry.getTime()) {
      console.log(`⏰ OTP expired for ${schoolEmail}`);
      return res.status(400).json({ message: 'OTP expired. Please request a new one.' });
    }

    // Verify OTP
    const isOtpValid = await bcrypt.compare(otp, user.otp);
    if (!isOtpValid) {
console.log(`❌ Invalid OTP for ${schoolEmail} at ${new Date().toISOString()}`);
      return res.status(400).json({ message: 'Invalid OTP' });
    }

console.log(`✅ OTP verified successfully for ${schoolEmail} at ${new Date().toISOString()}`);


    res.status(200).json({ 
      success: true, 
      verified: true, 
      message: 'OTP verified successfully' 
    });

  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ message: 'Server error verifying OTP' });
  }
});

// POST /api/users/reset-password - Reset password after OTP verification
router.post('/reset-password', async (req, res) => {
  try {
    const { schoolEmail, newPassword } = req.body;

    if (!schoolEmail || !newPassword) {
      return res.status(400).json({ message: 'Email and new password are required' });
    }

    const user = await User.findOne({ schoolEmail });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if OTP is still valid
    if (!user.otp || !user.otpExpiry || Date.now() > user.otpExpiry.getTime()) {
      return res.status(400).json({ message: 'OTP expired or invalid. Please request a new one.' });
    }

    // Set new password (pre-save hook will hash it and clear OTP)
    user.password = newPassword;
    await user.save();

    res.status(200).json({ 
      success: true, 
      message: 'Password reset successfully. You can now login with your new password.' 
    });

  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Server error resetting password' });
  }
});

module.exports = router;
