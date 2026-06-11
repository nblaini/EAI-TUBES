/**
 * EIP: Content-Based Router
 * Decides which adapter to call based on destination and event_type.
 *
 * EIP: Message Translator
 * Transforms Canonical JSON to the target format before calling each adapter.
 */

const { toXML } = require("./translators/jsonToXml");
const { toCSV } = require("./translators/jsonToCsv");
const { callInventorySOAP } = require("./adapters/inventoryAdapter");
const { callAccountingREST } = require("./adapters/accountingAdapter");
const { toCRM }      = require('./translators/jsonToCrm');
const { callCRMREST } = require('./adapters/crmAdapter');

/**
 * @param {"inventory"|"accounting"} destination
 * @param {object} canonicalPayload — Canonical Data Model JSON from POS
 */
async function routeMessage(destination, canonicalPayload) {
  switch (destination) {
    case "inventory": {
      // EIP: Message Translator — JSON → XML
      const xmlPayload = toXML(canonicalPayload);
      console.log("[Router] Translated to XML for Inventory");

      // EIP: Channel Adapter — calls Inventory SOAP service
      await callInventorySOAP(xmlPayload);
      break;
    }

    case "accounting": {
      // EIP: Message Translator — JSON → CSV
      const csvPayload = toCSV(canonicalPayload);
      console.log("[Router] Translated to CSV for Accounting");

      // Channel Adapter — calls Accounting REST endpoint
      await callAccountingREST(csvPayload);
      break;
    }

    case 'crm': {
      // EIP: Message Translator — JSON → JSON (CRM normal form)
      const crmPayload = toCRM(canonicalPayload);
      console.log('[Router] Translated to CRM format');
      // EIP: Channel Adapter
      await callCRMREST(crmPayload);
      break;
    }

    default:
      console.warn("[Router] Unknown destination:", destination);
  }
}

module.exports = { routeMessage };
