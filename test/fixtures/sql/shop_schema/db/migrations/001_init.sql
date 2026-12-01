-- The shop's first schema: customers and their orders.
BEGIN;

-- Who buys.
CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT
);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMP DEFAULT now()
);

CREATE INDEX orders_by_customer ON orders (customer_id, status);

COMMIT;
