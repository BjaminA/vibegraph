-- An order's total, from its lines.
CREATE FUNCTION order_total(o_id INT) RETURNS NUMERIC LANGUAGE sql AS $$
  SELECT sum(amount) FROM order_lines WHERE order_id = o_id;
$$;

-- The same total, rounded: a later migration replaces the first.
CREATE OR REPLACE FUNCTION order_total(o_id INT) RETURNS NUMERIC LANGUAGE sql AS $$
  SELECT round(sum(amount), 2) FROM order_lines WHERE order_id = o_id;
$$;

-- Stamps an order when it changes.
CREATE FUNCTION touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER orders_touch BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION touch();

-- Two functions with one name: which one runs depends on the argument.
CREATE FUNCTION label(x INT) RETURNS TEXT LANGUAGE sql AS $$ SELECT 'order ' || x; $$;
CREATE FUNCTION label(x TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT 'sku ' || x; $$;
