\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE customer_id integer; swimming_id integer;
BEGIN
  IF (SELECT count(*) FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        AND table_name IN ('roles', 'users', 'categories', 'sections', 'trainers',
                           'halls', 'sessions', 'cart_items', 'orders', 'order_items')) <> 10 THEN
    RAISE EXCEPTION 'Expected 10 application tables';
  END IF;
  IF (SELECT count(DISTINCT session_id) FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.legacy_number IN ('101','102')) <> 2
     OR (SELECT count(*) FROM orders WHERE legacy_number IN ('101','102')) <> 2
     OR (SELECT count(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.legacy_number IN ('101','102')) <> 3 THEN
    RAISE EXCEPTION 'Expected two sessions, two orders, three order items';
  END IF;
  SELECT id INTO STRICT customer_id FROM users WHERE email = 'irina@example.com';
  SELECT s.id INTO STRICT swimming_id FROM sessions s
    JOIN sections sec ON sec.id = s.section_id
    JOIN order_items oi ON oi.session_id = s.id
    JOIN orders o ON o.id = oi.order_id
    WHERE sec.name = 'Плавание' AND o.legacy_number = '101';
  IF (SELECT count(*) FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.session_id = swimming_id AND o.legacy_number IN ('101','102')) <> 2 THEN
    RAISE EXCEPTION 'Swimming must be shared between orders';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM orders WHERE legacy_number = '102' AND status = 'confirmed')
     OR (SELECT sum(unit_price) FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.legacy_number = '101') IS DISTINCT FROM 900::numeric THEN
    RAISE EXCEPTION 'Status or historical total did not survive import';
  END IF;
  INSERT INTO cart_items (user_id, session_id) VALUES (customer_id, swimming_id)
  ON CONFLICT DO NOTHING;
  BEGIN
    INSERT INTO cart_items (user_id, session_id) VALUES (customer_id, swimming_id);
    RAISE EXCEPTION 'Duplicate cart item was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE sessions SET capacity = 0 WHERE id = swimming_id;
    RAISE EXCEPTION 'Invalid capacity was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO cart_items (user_id, session_id) VALUES (customer_id, -1);
    RAISE EXCEPTION 'Cart item with nonexistent session was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;
ROLLBACK;
SELECT 'Database smoke checks passed' AS result;
