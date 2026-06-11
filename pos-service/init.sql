CREATE TABLE IF NOT EXISTS transactions (
    id           UUID PRIMARY KEY,
    cashier_id   VARCHAR(50),
    customer_id  VARCHAR(50),
    total_amount NUMERIC(12, 2) NOT NULL,
    status       VARCHAR(20) DEFAULT 'completed',
    created_at   TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_items (
    id             SERIAL PRIMARY KEY,
    transaction_id UUID REFERENCES transactions(id),
    product_id     VARCHAR(50) NOT NULL,
    product_name   VARCHAR(100),
    qty            INT NOT NULL,
    price          NUMERIC(12, 2) NOT NULL
);
