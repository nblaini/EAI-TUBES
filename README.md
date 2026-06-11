# Retail Integration System
**Enterprise Application Integration — UAS Project**
Tim SI-48-03

---

## Arsitektur

```
Kasir/Client
    │ HTTP POST /transactions
    ▼
POS Service (Node.js:3000)
    │ publish JSON → routing key: transaction.sale / transaction.refund
    ▼
RabbitMQ Exchange: retail.topic  [EIP: Message Channel]
    │
    ├──── routing key: transaction.sale  ──────► queue.inventory
    │                                                │
    └──── routing key: transaction.*   ──────► queue.accounting
                                                     │
Integration Service (Node.js)
    ├── queue.inventory consumer
    │     ├── [EIP: Content-Based Router]  → event_type == sale only
    │     ├── [EIP: Message Translator]    → JSON → XML
    │     └── [EIP: Channel Adapter]       → SOAP call to Inventory Service
    │
    └── queue.accounting consumer
          ├── [EIP: Message Translator]    → JSON → CSV
          └── [EIP: Channel Adapter]       → REST POST to Accounting Service

Inventory Service (Python:8080)   → MySQL
Accounting Service (Golang:8081)  → SQLite + CSV
```

## EIP yang Diterapkan

| # | Pola                | Implementasi                                                  |
|---|---------------------|---------------------------------------------------------------|
| 1 | Message Channel     | RabbitMQ topic exchange + 2 durable queues                   |
| 2 | Message Translator  | `jsonToXml.js` dan `jsonToCsv.js` di Integration Layer       |
| 3 | Content-Based Router| Routing key AMQP + filter `event_type` di consumer           |
| 4 | Canonical Data Model| Format JSON standar internal di semua pesan dari POS         |

---

## Cara Menjalankan

### Prerequisites
- Docker Desktop / Docker Engine
- Docker Compose v2

### Steps

```bash
# 1. Clone / masuk ke folder proyek
cd retail-integration

# 2. Copy env (opsional, sudah ada default)
cp .env.example .env

# 3. Build dan jalankan semua service
docker compose up --build

# 4. Cek semua container berjalan
docker compose ps
```

### Test End-to-End

```bash
# POST transaksi penjualan ke POS Service
curl -X POST http://localhost:3000/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "cashier_id": "C001",
    "customer_id": "U001",
    "items": [
      { "product_id": "PROD-001", "product_name": "Laptop Stand", "qty": 2, "price": 150000 },
      { "product_id": "PROD-002", "product_name": "USB Hub",      "qty": 1, "price": 85000  }
    ]
  }'

# Cek transaksi di POS
curl http://localhost:3000/transactions

# Cek jurnal akuntansi
curl http://localhost:8081/journal/list

# RabbitMQ Management UI
open http://localhost:15672  # admin / admin123
```

---

## Struktur Folder

```
retail-integration/
├── docker-compose.yml
├── .env
├── pos-service/
│   ├── Dockerfile
│   ├── package.json
│   ├── init.sql
│   └── src/index.js
├── inventory-service/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── init.sql
│   └── app.py
├── accounting-service/
│   ├── Dockerfile
│   ├── go.mod
│   └── main.go
└── integration-layer/
    ├── Dockerfile
    ├── package.json
    └── src/
        ├── index.js              ← bootstrap + queue declarations
        ├── router.js             ← CBR + adapter dispatch
        ├── translators/
        │   ├── jsonToXml.js      ← Message Translator (JSON→XML)
        │   └── jsonToCsv.js      ← Message Translator (JSON→CSV)
        └── adapters/
            ├── inventoryAdapter.js   ← Channel Adapter (SOAP)
            └── accountingAdapter.js  ← Channel Adapter (REST/CSV)
```
