CREATE TABLE IF NOT EXISTS customers (
    customer_id    VARCHAR(36) PRIMARY KEY,
    customer_name  VARCHAR(255),
    customer_email VARCHAR(255),
    created_at     TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_orders (
    order_id     VARCHAR(36) PRIMARY KEY,
    customer_id  VARCHAR(36) REFERENCES customers(customer_id),
    total_amount NUMERIC(12,2),
    created_at   VARCHAR(50)
);