/**
 * EIP: Channel Adapter
 * POST data pelanggan/order ke CRM Service
 */
const axios = require('axios');
const CRM_URL = process.env.CRM_SERVICE_URL || 'http://crm-service:5000';

async function callCRMREST(crmPayload) {
  const response = await axios.post(`${CRM_URL}/customers`, crmPayload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: 10000
  });
  console.log('[Adapter][CRM] status:', response.status);
  return response.data;
}
module.exports = { callCRMREST };