import os, json, threading
import pika
import psycopg2
from flask import Flask, request, jsonify

app = Flask(__name__)

# ── Database ─────────────────────────────────────────
def get_db():
    return psycopg2.connect(
        host=os.environ['CRM_DB_HOST'],
        port=int(os.environ.get('CRM_DB_PORT', 5432)),
        dbname=os.environ['CRM_DB_NAME'],
        user=os.environ['CRM_DB_USER'],
        password=os.environ['CRM_DB_PASS']
    )

# ── REST Endpoints ────────────────────────────────────
@app.route('/health')
def health():
    return jsonify({'status': 'ok', 'service': 'crm'})

@app.route('/customers', methods=['GET'])
def get_customers():
    conn = get_db(); cur = conn.cursor()
    cur.execute('SELECT * FROM customers ORDER BY created_at DESC LIMIT 50')
    rows = cur.fetchall()
    cols = [d[0] for d in cur.description]
    conn.close()
    return jsonify([dict(zip(cols, r)) for r in rows])

@app.route('/customers', methods=['POST'])
def upsert_customer():
    data = request.get_json()
    customer_id    = data.get('customer_id')
    customer_name  = data.get('customer_name', '')
    customer_email = data.get('customer_email', '')
    order_id       = data.get('order_id')
    total_amount   = data.get('total_amount', 0)
    created_at     = data.get('created_at')

    conn = get_db(); cur = conn.cursor()
    try:
        # Idempotent Consumer: upsert customer
        cur.execute('''
            INSERT INTO customers (customer_id, customer_name, customer_email)
            VALUES (%s, %s, %s)
            ON CONFLICT (customer_id) DO UPDATE
            SET customer_name=%s, customer_email=%s
        ''', (customer_id, customer_name, customer_email,
              customer_name, customer_email))

        # Idempotent Consumer: cek order_id sebelum insert
        if order_id:
            cur.execute('SELECT 1 FROM customer_orders WHERE order_id=%s', (order_id,))
            if not cur.fetchone():
                cur.execute('''
                    INSERT INTO customer_orders
                    (order_id, customer_id, total_amount, created_at)
                    VALUES (%s, %s, %s, %s)
                ''', (order_id, customer_id, total_amount, created_at))

        conn.commit()
        return jsonify({'status': 'ok', 'customer_id': customer_id}), 201
    except Exception as e:
        conn.rollback()
        return jsonify({'error': str(e)}), 500
    finally:
        conn.close()

# ── RabbitMQ Consumer (background thread) ────────────
def start_consumer():
    import time
    for _ in range(15):
        try:
            params = pika.URLParameters(os.environ['RABBITMQ_URL'])
            connection = pika.BlockingConnection(params)
            channel = connection.channel()
            channel.queue_declare(queue='queue.crm', durable=True)

            def callback(ch, method, properties, body):
                try:
                    payload = json.loads(body)
                    # Hanya proses event tipe 'order'
                    if payload.get('event_type') != 'order':
                        ch.basic_ack(method.delivery_tag)
                        return
                    print(f"[CRM Consumer] Order: {payload.get('transaction_id')}")
                    ch.basic_ack(method.delivery_tag)
                except Exception as e:
                    print(f'[CRM] Error: {e}')
                    ch.basic_nack(method.delivery_tag, requeue=False)

            channel.basic_consume('queue.crm', callback)
            print('[CRM] Consumer started on queue.crm')
            channel.start_consuming()
            return
        except Exception as e:
            print(f'[CRM] RabbitMQ connect failed: {e}, retry...')
            time.sleep(4)

if __name__ == '__main__':
    t = threading.Thread(target=start_consumer, daemon=True)
    t.start()
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 5000)))