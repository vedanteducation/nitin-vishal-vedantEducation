const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Product = require('../models/Product');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// @route   POST /api/reviews
// @desc    Create a new review for a product
// @access  Private
router.post('/', protect, async (req, res) => {
  try {
    const { productId, rating, comment } = req.body;
    const userId = req.user._id;

    let resolvedProductId = productId;

    // Handle merge-set virtual IDs from orders
    if (typeof productId === 'string' && productId.startsWith('merge-set-')) {
      const parts = productId.split('-');
      if (parts.length < 3) {
        return res.status(400).json({ message: 'Invalid merge set product ID' });
      }
      const classCategory = parts[2];

      const product = await Product.findOne({
        category: 'books',
        bookType: 'merged',
        classCategory
      });

      if (!product) {
        return res.status(404).json({ message: 'Merged book product not found for this order' });
      }

      resolvedProductId = product._id;
    }

    if (!resolvedProductId || !rating) {
      return res.status(400).json({ message: 'Product ID and Rating are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    // Check if user already reviewed this product (using resolved ID)
    const existingReview = await Review.findOne({ productId: resolvedProductId, userId });
    if (existingReview) {
      return res.status(400).json({ message: 'You have already reviewed this product' });
    }

    const review = new Review({
      productId: resolvedProductId,
      userId,
      rating,
      comment: comment || ''
    });

    const savedReview = await review.save();
    
    // Populate user info for response
    const populatedReview = await Review.findById(savedReview._id)
      .populate('userId', 'name schoolName');

    res.status(201).json(populatedReview);
  } catch (error) {
    console.error('Error creating review:', error);
    if (error.code === 11000) {
      return res.status(400).json({ message: 'You have already reviewed this product' });
    }
    res.status(500).json({ message: 'Server error: ' + error.message });
  }
});

// @route   GET /api/reviews/product/:productId
// @desc    Get all reviews for a product
// @access  Public
router.get('/product/:productId', async (req, res) => {
  try {
    const reviews = await Review.find({ productId: req.params.productId })
      .populate('userId', 'name schoolName')
      .sort({ createdAt: -1 });
    
    res.json(reviews);
  } catch (error) {
    console.error('Error fetching product reviews:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/reviews/user/:userId
// @desc    Get all reviews by a user
// @access  Private (only own reviews or admin)
router.get('/user/:userId', protect, async (req, res) => {
  try {
    // Users can only view their own reviews unless they are admin
    if (req.user.role !== 'admin' && req.user._id.toString() !== req.params.userId) {
      return res.status(403).json({ message: 'Not authorized to view these reviews' });
    }
    
    const reviews = await Review.find({ userId: req.params.userId })
      .populate('productId', 'name image')
      .sort({ createdAt: -1 });
    
    res.json(reviews);
  } catch (error) {
    console.error('Error fetching user reviews:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/reviews
// @desc    Get all reviews
// @access  Public - anyone can view reviews
router.get('/', async (req, res) => {
  try {
    const reviews = await Review.find()
      .populate('userId', 'name schoolName email')
      .populate('productId', 'name image')
      .sort({ createdAt: -1 });
    
    res.json(reviews);
  } catch (error) {
    console.error('Error fetching all reviews:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   DELETE /api/reviews/:reviewId
// @desc    Delete a review
// @access  Private (only own review or admin)
router.delete('/:reviewId', protect, async (req, res) => {
  try {
    const review = await Review.findById(req.params.reviewId);
    
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }

    // Check if user owns the review or is admin
    if (review.userId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this review' });
    }

    await Review.findByIdAndDelete(req.params.reviewId);
    
    res.json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Error deleting review:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/reviews/check/:productId/:userId
// @desc    Check if user has already reviewed a product
// @access  Private
router.get('/check/:productId/:userId', protect, async (req, res) => {
  try {
    let resolvedProductId = req.params.productId;

    // Handle merge-set virtual IDs from orders (same logic as POST)
    if (typeof req.params.productId === 'string' && req.params.productId.startsWith('merge-set-')) {
      const parts = req.params.productId.split('-');
      if (parts.length < 3) {
        return res.status(400).json({ message: 'Invalid merge set product ID' });
      }
      const classCategory = parts[2];

      const product = await Product.findOne({
        category: 'books',
        bookType: 'merged',
        classCategory
      });

      if (!product) {
        return res.status(404).json({ message: 'Merged book product not found for this order' });
      }

      resolvedProductId = product._id;
    }

    // Users can only check their own reviews unless they are admin
    if (req.user.role !== 'admin' && req.user._id.toString() !== req.params.userId) {
      return res.status(403).json({ message: 'Not authorized to check this review' });
    }
    
    const review = await Review.findOne({ 
      productId: resolvedProductId, 
      userId: req.params.userId 
    });
    
    res.json({ hasReview: !!review, review });
  } catch (error) {
    console.error('Error checking review:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
