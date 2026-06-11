/**
 * EIP: Message Translator
 * Converts Canonical JSON payload → XML for Inventory/SOAP service.
 *
 * Input (Canonical JSON):
 * {
 *   transaction_id, event_type, cashier_id, customer_id,
 *   items: [{ product_id, product_name, qty, price }],
 *   total_amount, created_at
 * }
 *
 * Output (XML):
 * <StockUpdateRequest>
 *   <TransactionId>...</TransactionId>
 *   <Items><Item>...</Item></Items>
 * </StockUpdateRequest>
 */

const { create } = require("xmlbuilder2");

function toXML(payload) {
  const root = create()
    .ele("StockUpdateRequest")
      .ele("TransactionId").txt(payload.transaction_id).up()
      .ele("EventType").txt(payload.event_type).up()
      .ele("CreatedAt").txt(payload.created_at).up()
      .ele("Items");

  for (const item of payload.items) {
    root
      .ele("Item")
        .ele("ProductId").txt(item.product_id).up()
        .ele("ProductName").txt(item.product_name || "").up()
        .ele("Qty").txt(String(item.qty)).up()
        .ele("Price").txt(String(item.price)).up()
      .up();
  }

  const xmlString = root.end({ prettyPrint: false, headless: true });
  return xmlString;
}

module.exports = { toXML };
