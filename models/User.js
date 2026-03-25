const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const UserSchema = new mongoose.Schema({
  schoolName: { type: String, required: true, unique: true },
  schoolEmail: { 
    type: String, 
    required: [true, 'School email is required'], 
    unique: true, 
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'] 
  },
  phoneNumber: { 
    type: String, 
    required: [true, 'Phone number is required'], 
    match: [/^([6-9]{1}[0-9]{9})$/, 'Phone must be a valid 10-digit Indian mobile number (starts with 6-9)'] 
  },
  address: { type: String, required: true },
  state: { type: String, required: true },
  district: { type: String, required: true },
  pincode: { 
    type: String, 
    required: [true, 'Pincode is required'], 
    match: [/^\d{6}$/, 'Pincode must be exactly 6 digits'] 
  },
  password: { 
    type: String, 
    required: [true, 'Password is required'], 
    match: [/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/, 'Password must be 8+ characters with 1 uppercase, 1 lowercase, 1 number, 1 special char (@$!%*?&).'] 
  },
  role: {
    type: String,
    enum: ['user', 'admin', 'publisherhouse'],
    default: 'user',
  },
  cart: {
    type: Array,
    default: []
  },
  savedForLater: {
    type: Array,
    default: []
  },
  otp: {
    type: String
  },
  otpExpiry: {
    type: Date,
    expires: '1h'  // Auto-expire documents with otpExpiry in 1hr (cleanup)
  }
}, { timestamps: true });

UserSchema.pre('save', async function (next) {
  if (this.isModified('password')) {
    // Clear OTP fields only when password is changed/reset
    this.otp = undefined;
    this.otpExpiry = undefined;
    
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  }
  next();
});

UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

UserSchema.methods.generateAuthToken = function () {
  return jwt.sign({ id: this._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
};

const User = mongoose.model('User', UserSchema);
module.exports = User;
