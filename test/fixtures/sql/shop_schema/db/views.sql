CREATE VIEW order_summary AS
  SELECT o.id, c.name, o.total
  FROM orders o
  JOIN customers c ON c.id = o.customer_id;
