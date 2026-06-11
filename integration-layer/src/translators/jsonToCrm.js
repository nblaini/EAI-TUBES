/**
 * EIP: Message Translator
 * Normalisasi payload Canonical JSON → format standar CRM
 */
function toCRM(payload) {
  return {
    customer_id:    payload.customer_id,
    customer_name:  payload.customer_name  || 'Unknown',
    customer_email: payload.customer_email || '',
    order_id:       payload.transaction_id,
    total_amount:   payload.total_amount,
    created_at:     payload.created_at
  };
}
module.exports = { toCRM };