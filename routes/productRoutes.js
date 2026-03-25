const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Product = require('../models/Product');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Set up multer storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/');
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

// File filter for images and PDFs
const fileFilter = (req, file, cb) => {
  if (file.fieldname === 'image') {
    // Accept images only
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed for image field'), false);
    }
  } else if (file.fieldname === 'pdf') {
    // Accept PDFs only
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed for pdf field'), false);
    }
  } else {
    cb(null, true);
  }
};

// File size limit: 4MB for PDFs
const upload = multer({ 
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 30 * 1024 * 1024 // 30MB limit
  }
});

// Get all products - Public (needed for browsing)
router.get('/', async (req, res) => {
  try {
    const products = await Product.find({});
    res.json(products);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get unique categories - Public
router.get('/categories', async (req, res) => {
  try {
    const categories = await Product.distinct('category');
    res.json(categories);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get other books (bookType='Other_Book') with optional classCategory filter - Public
router.get('/other', async (req, res) => {
  try {
    const { classCategory } = req.query;
    const query = { category: 'books', bookType: 'Other_Book' };
    if (classCategory) {
      query.classCategory = classCategory;
    }
    const products = await Product.find(query);
    res.json(products);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Add new product with image and PDF upload - PROTECTED: admin/publisherhouse
router.post('/', protect, authorizeRoles('admin', 'publisherhouse'), upload.fields([{ name: 'image', maxCount: 1 }, { name: 'pdf', maxCount: 1 }]), async (req, res) => {
  const { productId, category, name, description, price, classCategory, bookType, subjectName } = req.body;
  const image = req.files && req.files.image ? `/uploads/${req.files.image[0].filename}` : null;
  const pdf = req.files && req.files.pdf ? `/uploads/${req.files.pdf[0].filename}` : null;
  try {
    if (!productId) return res.status(400).json({ message: 'productId is required' });

    const productExists = await Product.findOne({ productId });
    if (productExists) return res.status(400).json({ message: 'Product with this ID already exists' });

    // Normalize bookType - handle both 'Merge'/'Subject Wise'/'Other'/'Other_Book' and 'merged'/'subject wise'/'other'/'Other_Book'
    let normalizedBookType = bookType;
    if (bookType === 'Merge' || bookType === 'merged') {
      normalizedBookType = 'merged';
    } else if (bookType === 'Subject Wise' || bookType === 'subject wise') {
      normalizedBookType = 'subject wise';
    } else if (bookType === 'Other_Book' || bookType === 'other_book' || bookType === 'Other' || bookType === 'other') {
      normalizedBookType = 'Other_Book';
    }

    // Validate subjectName is provided when required
    if (category === 'books' && (normalizedBookType === 'subject wise' || normalizedBookType === 'Other_Book')) {
      if (!subjectName || subjectName.trim() === '') {
        return res.status(400).json({ message: 'Subject name is required for subject wise and other book types' });
      }
    }

    const productData = {
      productId,
      category,
      name,
      description,
      price: parseFloat(price),
      classCategory,
      bookType: normalizedBookType,
      image,
      pdf
    };

    // Only add subjectName if it's provided and required
    if (subjectName && subjectName.trim() !== '') {
      productData.subjectName = subjectName.trim();
    }

    const product = await Product.create(productData);

    res.status(201).json(product);
  } catch (error) {
    console.error('Error creating product:', error);
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: 'Validation Error: ' + error.message });
    }
    res.status(500).json({ message: 'Server error: ' + error.message });
  }
});

// Update product with image and PDF upload - PROTECTED: admin/publisherhouse
router.put('/:id', protect, authorizeRoles('admin', 'publisherhouse'), upload.fields([{ name: 'image', maxCount: 1 }, { name: 'pdf', maxCount: 1 }]), async (req, res) => {
  const { productId, category, name, description, price, classCategory, bookType, subjectName } = req.body;
  const image = req.files && req.files.image ? `/uploads/${req.files.image[0].filename}` : undefined;
  const pdf = req.files && req.files.pdf ? `/uploads/${req.files.pdf[0].filename}` : undefined;
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    product.productId = productId || product.productId;
    product.category = category || product.category;
    product.name = name || product.name;
    product.description = description || product.description;
    product.price = price ? parseFloat(price) : product.price;
    product.classCategory = classCategory || product.classCategory;
    // Normalize bookType in update - handle both formats
    let normalizedBookTypeUpdate = bookType;
    if (bookType === 'Merge' || bookType === 'merged') {
      normalizedBookTypeUpdate = 'merged';
    } else if (bookType === 'Subject Wise' || bookType === 'subject wise') {
      normalizedBookTypeUpdate = 'subject wise';
    } else if (bookType === 'Other_Book' || bookType === 'other_book' || bookType === 'Other' || bookType === 'other') {
      normalizedBookTypeUpdate = 'Other_Book';
    }
    product.bookType = normalizedBookTypeUpdate || product.bookType;
    product.subjectName = subjectName || product.subjectName;
    product.image = image || product.image;
    product.pdf = pdf || product.pdf;

    await product.save();
    res.json(product);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete product - PROTECTED: admin only
router.delete('/:id', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    await product.deleteOne();
    res.json({ message: 'Product removed' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Toggle product default status - PROTECTED: admin only
router.patch('/toggle-default/:id', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { isDefault } = req.body;

    // Find the target product
    const targetProduct = await Product.findById(id);
    if (!targetProduct) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const newDefaultValue = isDefault !== undefined ? isDefault : !targetProduct.isDefault;
    
    // Update target product
    targetProduct.isDefault = newDefaultValue;
    await targetProduct.save();

    // Clear isDefault for other products in same selectionGroup (if any)
    if (targetProduct.selectionGroup) {
      await Product.updateMany(
        { 
          _id: { $ne: id }, 
          selectionGroup: targetProduct.selectionGroup 
        },
        { isDefault: false }
      );
    }

    // Re-fetch to get fully populated product
    const updatedProduct = await Product.findById(id);

    res.json(updatedProduct);
  } catch (error) {
    console.error('Toggle default error:', error);
    res.status(500).json({ message: 'Server error during toggle' });
  }
});

module.exports = router;
