CREATE TABLE IF NOT EXISTS products (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    product_id VARCHAR(50) UNIQUE NOT NULL,
    name       VARCHAR(100),
    stock      INT NOT NULL DEFAULT 0,
    price      DECIMAL(12, 2)
);

-- Seed data for demo
INSERT IGNORE INTO products (product_id, name, stock, price) VALUES
    ('PROD-001', 'Laptop Stand',    100, 150000),
    ('PROD-002', 'USB Hub',         200,  85000),
    ('PROD-003', 'Mechanical KB',    50, 350000);
