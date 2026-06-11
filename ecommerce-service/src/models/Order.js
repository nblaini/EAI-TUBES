const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  product_id: String,
  product_name: String,
  qty: Number,
  price: Number
});

const orderSchema = new mongoose.Schema({
  order_id:       { type: String, unique: true, required: true },
  customer_id:    { type: String, required: true },
  customer_name:  String,
  customer_email: String,
  items:          [itemSchema],
  total_amount:   Number,
  status:         { type: String, default: 'pending' },
  created_at:     { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model('Order', orderSchema);