const mongoose = require('mongoose');

const SettingsSchema = new mongoose.Schema({
    type: {
    type: String,
    required: true,
  },
  value: {
    type: String,
    required: true,
    unique: true
  },
  label: {
    type: String,
    required: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  minQty: {
    type: Number,
    default: 0,
    min: 0
  }
}, { timestamps: true });

const Settings = mongoose.model('Settings', SettingsSchema);
module.exports = Settings;
