\i views.sql

INSERT INTO customers (email, name) VALUES ('ada@example.com', 'Ada');
INSERT INTO orders (customer_id, status) VALUES (1, 'new');
UPDATE orders SET total = order_total(id) WHERE status = 'new';
SELECT label(id), count(*) FROM orders GROUP BY id;

DO $$ BEGIN PERFORM order_total(1); END $$;
