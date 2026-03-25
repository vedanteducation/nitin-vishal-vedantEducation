const express = require('express');
const router = express.Router();
const Settings = require('../models/Settings');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Get all settings
router.get('/', async (req, res) => {
  try {
    const settings = await Settings.find({ isActive: true });
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get settings by type
router.get('/:type', async (req, res) => {
  try {
    const settings = await Settings.find({ type: req.params.type,isActive: true });
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Removed categoryMinQty endpoints - hardcoded frontend/backend

// Add new setting - PROTECTED: only admin
router.post('/', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const { type, value, label } = req.body;
    
    // Check if setting already exists
    const existingSetting = await Settings.findOne({ type, value });
    if (existingSetting) {
      return res.status(400).json({ message: 'This setting already exists' });
    }

    const setting = new Settings({
      type,
      value,
      label
    });

    const savedSetting = await setting.save();
    res.status(201).json(savedSetting);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Delete setting (soft delete) - PROTECTED: only admin
router.delete('/:id', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const setting = await Settings.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );
    
    if (!setting) {
      return res.status(404).json({ message: 'Setting not found' });
    }
    
    res.json({ message: 'Setting deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Initialize default settings - PROTECTED: only admin
router.post('/init', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const defaultSettings = [
      // Classes
      { type: 'class', value: 'Playgroup', label: 'Playgroup' },
      { type: 'class', value: 'Nursery', label: 'Nursery' },
      { type: 'class', value: 'Junior', label: 'Junior' },
      { type: 'class', value: 'Senior', label: 'Senior' },
      // Categories
      { type: 'category', value: 'books', label: 'Books' },
      { type: 'category', value: 'uniform', label: 'Uniform' },
      { type: 'category', value: 'bags', label: 'Bags' },
      { type: 'category', value: 'ID_Cards', label: 'ID_Cards' },
      { type: 'category', value: 'Certificates', label: 'Certificates' },
      { type: 'category', value: 'Report_Card', label: 'Report_Card' },
      { type: 'category', value: 'Progress_Card', label: 'Progress_Card' },
      { type: 'category', value: 'other', label: 'Other' },
      /* Category MinQty Rules moved to category docs - deprecated seeding */
      // Book Types
      { type: 'bookType', value: 'merged', label: 'Merged' },
      { type: 'bookType', value: 'subject wise', label: 'Subject Wise' }
    ];

    for (const setting of defaultSettings) {
      const existing = await Settings.findOne({ type: setting.type, value: setting.value });
      if (!existing) {
        await new Settings(setting).save();
      }
    }

    res.json({ message: 'Default settings initialized successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Toggle setting status - PROTECTED: only admin
router.put('/:type/:value/status', protect, authorizeRoles('admin'), async (req, res) => {
  try {
    const { type, value } = req.params;
    const setting = await Settings.findOne({ type, value });
    if (!setting) {
      return res.status(404).json({ message: 'Setting not found' });
    }
    setting.isActive = !setting.isActive;
    await setting.save();
    res.json({ message: 'Status toggled successfully', setting });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
