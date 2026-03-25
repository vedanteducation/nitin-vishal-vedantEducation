const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;
  
  console.log('🔐 protect middleware called');
  console.log('📋 All headers:', Object.keys(req.headers));
  console.log('🔑 Authorization header:', req.headers.authorization ? req.headers.authorization.substring(0, 30) + '...' : 'MISSING');

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      console.log('✅ Token extracted:', token.substring(0, 20) + '...');
      
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = await User.findById(decoded.id).select('-password');
      console.log('👤 User found:', req.user ? req.user.schoolName || req.user.email : 'NO USER');
      next();
    } catch (error) {
      console.error('❌ JWT Error:', error.message);
      res.status(401).json({ message: 'Not authorized, token failed' });
    }
  } else {
    console.log('❌ No Bearer token found');
    res.status(401).json({ message: 'Not authorized, no token' });
  }
};


const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: `User role ${req.user ? req.user.role : 'unknown'} is not authorized to access this route` });
    }
    next();
  };
};

module.exports = { protect, authorizeRoles };
