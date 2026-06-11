/**
 * EIP: Message Translator
 * Converts Canonical JSON payload → CSV rows for Accounting service.
 *
 * Output format (one row per item):
 * transaction_id,event_type,product_id,qty,price,subtotal,total_amount,created_at
 */

function toCSV(payload) {
  const header = "transaction_id,event_type,product_id,qty,price,subtotal,total_amount,created_at";

  const rows = (payload.items || [{ product_id: "", qty: 1, price: payload.total_amount }]).map(
    (item) => {
      const subtotal = item.qty * item.price;
      return [
        payload.transaction_id,
        payload.event_type,
        item.product_id,
        item.qty,
        item.price,
        subtotal,
        payload.total_amount,
        payload.created_at,
      ].join(",");
    }
  );

  return [header, ...rows].join("\n");
}

module.exports = { toCSV };
