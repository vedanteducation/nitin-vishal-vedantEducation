const mongoose = require('mongoose');

const ProductSchema = new mongoose.Schema({
  productId: { type: String, required: true, unique: true },
  category: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String, required: function() { return this.category !== 'books'; } },
  price: { type: Number, required: true },
  classCategory: {
    type: String,
    enum: ['Playgroup', 'Nursery', 'Junior', 'Senior'],
    required: true
  },
  bookType: {
    type: String,
    enum: ['merged', 'subject wise', 'Other_Book'],
    required: function() { return this.category === 'books'; }
  },
  subjectName: {
    type: String,
    required: false
  },
  image: { type: String },
  pdf: { type: String },
  selectionGroup: { type: String, default: null },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

const Product = mongoose.model('Product', ProductSchema);
module.exports = Product;
