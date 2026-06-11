/**
 * Integration Layer — Entry Point
 *
 * Responsibilities:
 * 1. Connect to RabbitMQ
 * 2. Declare Exchange + Queues (Message Channel EIP)
 * 3. Start Content-Based Router consumer
 */

const amqp = require("amqplib");
const { routeMessage } = require("./router");

const RABBITMQ_URL   = process.env.RABBITMQ_URL;
const EXCHANGE       = process.env.EXCHANGE_NAME      || "retail.topic";
const Q_INVENTORY    = process.env.QUEUE_INVENTORY    || "queue.inventory";
const Q_ACCOUNTING   = process.env.QUEUE_ACCOUNTING   || "queue.accounting";
const Q_CRM          = process.env.QUEUE_CRM          || "queue.crm";
const Q_DEAD_LETTER  = "queue.dead-letter";

async function setup(retries = 15) {
  for (let i = 0; i < retries; i++) {
    try {
      const conn = await amqp.connect(RABBITMQ_URL);
      const ch   = await conn.createChannel();
      ch.prefetch(1); // process one message at a time

      // ── EIP: Message Channel ─────────────────────────────────────────────
      // Declare topic exchange
      await ch.assertExchange(EXCHANGE, "topic", { durable: true });

      // Dead Letter Exchange for unroutable messages
      await ch.assertExchange("retail.dead-letter", "fanout", { durable: true });
      await ch.assertQueue(Q_DEAD_LETTER, { durable: true });
      await ch.bindQueue(Q_DEAD_LETTER, "retail.dead-letter", "#");

      // Inventory queue — binds to routing key "transaction.sale"
      await ch.assertQueue(Q_INVENTORY, {
        durable: true,
        arguments: { "x-dead-letter-exchange": "retail.dead-letter" },
      });
      await ch.bindQueue(Q_INVENTORY, EXCHANGE, "transaction.sale");

      // Accounting queue — binds to ALL transaction events (sale + refund)
      await ch.assertQueue(Q_ACCOUNTING, {
        durable: true,
        arguments: { "x-dead-letter-exchange": "retail.dead-letter" },
      });
      await ch.bindQueue(Q_ACCOUNTING, EXCHANGE, "transaction.*");

      // CRM queue — binds to routing key "transaction.order"
      await ch.assertQueue(Q_CRM, {
        durable: true,
        arguments: { "x-dead-letter-exchange": "retail.dead-letter" },
      });
      await ch.bindQueue(Q_CRM, EXCHANGE, "transaction.order");

      console.log("[Integration] Exchange & Queues declared");

      // ── EIP: Content-Based Router ────────────────────────────────────────
      startInventoryConsumer(ch, Q_INVENTORY);
      startAccountingConsumer(ch, Q_ACCOUNTING);
      startCRMConsumer(ch, Q_CRM);

      console.log("[Integration] Consumers started. Waiting for messages...");
      return;
    } catch (err) {
      console.warn(`[Integration] Connect attempt ${i + 1}/${retries} failed. Retrying...`);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw new Error("[Integration] Could not connect to RabbitMQ");
}

function startInventoryConsumer(ch, queue) {
  ch.consume(queue, async (msg) => {
    if (!msg) return;
    try {
      const payload = JSON.parse(msg.content.toString());
      console.log(`[Integration][Inventory] Received: ${payload.transaction_id}`);

      // EIP: Content-Based Router — only sale events update inventory
      if (payload.event_type !== "sale") {
        ch.ack(msg);
        return;
      }

      await routeMessage("inventory", payload);
      ch.ack(msg);
    } catch (err) {
      console.error("[Integration][Inventory] Error:", err.message);
      ch.nack(msg, false, false); // send to dead-letter queue
    }
  });
}

function startAccountingConsumer(ch, queue) {
  ch.consume(queue, async (msg) => {
    if (!msg) return;
    try {
      const payload = JSON.parse(msg.content.toString());
      console.log(`[Integration][Accounting] Received: ${payload.transaction_id} (${payload.event_type})`);

      await routeMessage("accounting", payload);
      ch.ack(msg);
    } catch (err) {
      console.error("[Integration][Accounting] Error:", err.message);
      ch.nack(msg, false, false);
    }
  });
}

function startCRMConsumer(ch, queue) {
  ch.consume(queue, async (msg) => {
    if (!msg) return;
    try {
      const payload = JSON.parse(msg.content.toString());
      if (payload.event_type !== 'order') { 
        ch.ack(msg); 
        return; 
      }
      console.log(`[Integration][CRM] Order: ${payload.transaction_id}`);
      
      // EIP: Content-Based Router → CRM
      await routeMessage('crm', payload);
      // EIP: Aggregator → Accounting (setelah CRM sukses)
      await routeMessage('accounting', payload);
      
      ch.ack(msg);
    } catch (err) {
      console.error('[Integration][CRM] Error:', err.message);
      ch.nack(msg, false, false);
    }
  });
}

// Menjalankan inisialisasi aplikasi
setup().catch((err) => {
  console.error("[Integration] Fatal:", err.message);
  process.exit(1);
});