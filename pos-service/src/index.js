const express = require("express");
const { Pool } = require("pg");
const amqp = require("amqplib");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(express.json());

// ─── CORS ─────────────────────────────────────────────────────────────────────
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

// ─── Database ───────────────────────────────────────────────────────────────
const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
});

// ─── RabbitMQ ────────────────────────────────────────────────────────────────
const EXCHANGE = "retail.topic";
let channel;

async function connectRabbitMQ(retries = 10) {
  for (let i = 0; i < retries; i++) {
    try {
      const conn = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await conn.createChannel();

      // Declare topic exchange (durable = survive broker restart)
      await channel.assertExchange(EXCHANGE, "topic", { durable: true });
      console.log("[RabbitMQ] Connected, exchange declared:", EXCHANGE);
      return;
    } catch (err) {
      console.warn(`[RabbitMQ] Attempt ${i + 1}/${retries} failed. Retrying in 3s...`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw new Error("[RabbitMQ] Failed to connect after max retries");
}

// ─── Publish to Exchange ─────────────────────────────────────────────────────
function publishTransaction(eventType, payload) {
  const routingKey = `transaction.${eventType}`;
  const message = JSON.stringify(payload);

  channel.publish(EXCHANGE, routingKey, Buffer.from(message), {
    persistent: true,
    contentType: "application/json",
  });

  console.log(`[POS] Published to exchange [${routingKey}]:`, payload.transaction_id);
}

// ─── Routes ──────────────────────────────────────────────────────────────────

// POST /transactions — create a new sale transaction
app.post("/transactions", async (req, res) => {
  const { items, cashier_id, customer_id } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "items array is required" });
  }

  const transaction_id = uuidv4();
  const total_amount = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const created_at = new Date().toISOString();

  try {
    await pool.query(
      `INSERT INTO transactions (id, cashier_id, customer_id, total_amount, status, created_at)
       VALUES ($1, $2, $3, $4, 'completed', $5)`,
      [transaction_id, cashier_id, customer_id, total_amount, created_at]
    );

    for (const item of items) {
      await pool.query(
        `INSERT INTO transaction_items (transaction_id, product_id, product_name, qty, price)
         VALUES ($1, $2, $3, $4, $5)`,
        [transaction_id, item.product_id, item.product_name, item.qty, item.price]
      );
    }

    const canonicalPayload = {
      transaction_id,
      event_type: "sale",
      cashier_id,
      customer_id,
      items,
      total_amount,
      created_at,
      source: "pos-service",
    };

    publishTransaction("sale", canonicalPayload);

    res.status(201).json({ message: "Transaction created", transaction_id, total_amount });
  } catch (err) {
    console.error("[POS] Transaction error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /refunds
app.post("/refunds", async (req, res) => {
  const { original_transaction_id, reason, amount } = req.body;

  const refund_id = uuidv4();
  const created_at = new Date().toISOString();

  const canonicalPayload = {
    transaction_id: refund_id,
    event_type: "refund",
    original_transaction_id,
    reason,
    total_amount: -Math.abs(amount),
    created_at,
    source: "pos-service",
  };

  publishTransaction("refund", canonicalPayload);
  res.status(201).json({ message: "Refund event published", refund_id });
});

// GET /transactions
app.get("/transactions", async (_req, res) => {
  const result = await pool.query(
    "SELECT * FROM transactions ORDER BY created_at DESC LIMIT 50"
  );
  res.json(result.rows);
});

// Health check
app.get("/health", (_req, res) => res.json({ status: "ok", service: "pos-service" }));

// ─── Boot ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
connectRabbitMQ().then(() => {
  app.listen(PORT, () => console.log(`[POS] Service running on port ${PORT}`));
});
