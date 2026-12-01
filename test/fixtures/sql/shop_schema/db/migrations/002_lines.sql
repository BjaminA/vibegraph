CREATE TABLE order_lines (
  order_id INT NOT NULL,
  sku TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  PRIMARY KEY (order_id, sku),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

ALTER TABLE orders ADD COLUMN total NUMERIC;
ALTER TABLE orders ADD COLUMN updated_at TIMESTAMP;
