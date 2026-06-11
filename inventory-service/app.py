"""
Inventory Service — Python + SOAP (Spyne) + MySQL
Receives XML via SOAP, updates stock in MySQL.
"""

import os
import logging
from spyne import Application, ServiceBase, Unicode, rpc
from spyne.protocol.soap import Soap11
from spyne.server.wsgi import WsgiApplication
from wsgiref.simple_server import make_server
import mysql.connector
import xml.etree.ElementTree as ET

logging.basicConfig(level=logging.INFO, format="[Inventory] %(message)s")
log = logging.getLogger(__name__)


def get_db():
    return mysql.connector.connect(
        host=os.environ.get("DB_HOST", "mysql"),
        port=int(os.environ.get("DB_PORT", 3306)),
        database=os.environ.get("DB_NAME", "inventory_db"),
        user=os.environ.get("DB_USER", "inv_user"),
        password=os.environ.get("DB_PASS", "inv_pass"),
    )


class InventoryService(ServiceBase):

    @rpc(Unicode, _returns=Unicode)
    def updateStock(ctx, xml_body):
        """
        EIP: Channel Adapter target.
        Parses StockUpdateRequest XML and decrements stock for each item.
        """
        try:
            root = ET.fromstring(xml_body)
            transaction_id = root.findtext("TransactionId")
            log.info(f"Processing stock update for transaction: {transaction_id}")

            db = get_db()
            cursor = db.cursor()

            for item_el in root.findall(".//Item"):
                product_id = item_el.findtext("ProductId")
                qty        = int(item_el.findtext("Qty") or 0)

                # Reduce stock quantity
                cursor.execute(
                    "UPDATE products SET stock = stock - %s WHERE product_id = %s AND stock >= %s",
                    (qty, product_id, qty),
                )
                if cursor.rowcount == 0:
                    log.warning(f"Insufficient stock or product not found: {product_id}")

            db.commit()
            cursor.close()
            db.close()

            log.info(f"Stock updated for transaction: {transaction_id}")
            return f"<Status>OK</Status><TransactionId>{transaction_id}</TransactionId>"

        except Exception as e:
            log.error(f"Error updating stock: {e}")
            return f"<Status>ERROR</Status><Message>{str(e)}</Message>"


application = Application(
    [InventoryService],
    tns="http://retail.integration/inventory",
    in_protocol=Soap11(validator="lxml"),
    out_protocol=Soap11(),
)

wsgi_app = WsgiApplication(application)

if __name__ == "__main__":
    port = int(os.environ.get("SOAP_PORT", 8080))
    server = make_server("0.0.0.0", port, wsgi_app)
    log.info(f"Inventory SOAP Service running on port {port}")
    server.serve_forever()
