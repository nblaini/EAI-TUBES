/**
 * EIP: Channel Adapter
 * Posts CSV payload to the Accounting REST service.
 */

const axios = require("axios");

const ACCOUNTING_URL = process.env.ACCOUNTING_SERVICE_URL || "http://accounting-service:8081";

async function callAccountingREST(csvPayload) {
  const response = await axios.post(`${ACCOUNTING_URL}/journal`, csvPayload, {
    headers: { "Content-Type": "text/csv" },
    timeout: 10000,
  });

  console.log("[Adapter][Accounting] REST response status:", response.status);
  return response.data;
}

module.exports = { callAccountingREST };
