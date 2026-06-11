const express = require('express');
const mongoose = require('mongoose');
const amqp = require('amqplib');
const { v4: uuidv4 } = require('uuid');
const Order = require('./models/Order');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const EXCHANGE = 'retail.topic';
let channel;

async function connectRabbitMQ(retries = 10) {
  for (let i = 0; i < retries; i++) {
    try {
      const conn = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await conn.createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      console.log('[ECom] RabbitMQ connected');
      return;
    } catch (err) {
      console.warn(`[ECom] RabbitMQ attempt ${i+1} failed, retry...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('[ECom] Cannot connect to RabbitMQ');
}

// POST /orders — buat order baru
app.post('/orders', async (req, res) => {
  const { customer_id, customer_name, customer_email, items } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'items array required' });
  }

  const order_id = uuidv4();
  const total_amount = items.reduce((s, i) => s + i.price * i.qty, 0);
  const created_at = new Date().toISOString();

  // Simpan ke MongoDB (Idempotent: cek order_id sebelum insert)
  const exists = await Order.findOne({ order_id });
  if (exists) return res.status(409).json({ error: 'Duplicate order_id' });

  const order = new Order({
    order_id, customer_id, customer_name, customer_email,
    items, total_amount, status: 'pending', created_at
  });
  await order.save();

  // Publish ke RabbitMQ — routing key transaction.order
  const payload = {
    transaction_id: order_id,
    event_type: 'order',
    customer_id, customer_name, customer_email,
    items, total_amount, created_at,
    source: 'ecommerce-service'
  };
  channel.publish(EXCHANGE, 'transaction.order',
    Buffer.from(JSON.stringify(payload)),
    { persistent: true, contentType: 'application/json' }
  );
  console.log(`[ECom] Published order: ${order_id}`);
  res.status(201).json({ message: 'Order created', order_id, total_amount });
});

// GET /orders
app.get('/orders', async (_req, res) => {
  const orders = await Order.find().sort({ created_at: -1 }).limit(50);
  res.json(orders);
});

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'ecommerce' }));

const PORT = process.env.PORT || 4000;
mongoose.connect(process.env.MONGO_URI)
  .then(() => connectRabbitMQ())
  .then(() => app.listen(PORT, () =>
    console.log(`[ECom] Running on port ${PORT}`)
  ));