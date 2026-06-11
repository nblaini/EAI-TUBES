/**
 * EIP: Channel Adapter
 * Calls the Inventory SOAP service with the XML payload.
 * Wraps the XML in a SOAP Envelope before sending.
 */

const axios = require("axios");

const INVENTORY_URL = process.env.INVENTORY_SERVICE_URL || "http://inventory-service:8080";

function escapeXml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapInSOAPEnvelope(xmlBody) {
  const escaped = escapeXml(xmlBody);
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope
  xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
  xmlns:inv="http://retail.integration/inventory">
  <soapenv:Header/>
  <soapenv:Body>
    <inv:updateStock>
      <inv:xml_body>${escaped}</inv:xml_body>
    </inv:updateStock>
  </soapenv:Body>
</soapenv:Envelope>`;
}

async function callInventorySOAP(xmlPayload) {
  const soapEnvelope = wrapInSOAPEnvelope(xmlPayload);

  const response = await axios.post(`${INVENTORY_URL}/soap`, soapEnvelope, {
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: "updateStock",
    },
    timeout: 10000,
  });

  console.log("[Adapter][Inventory] SOAP response status:", response.status);
  return response.data;
}

module.exports = { callInventorySOAP };