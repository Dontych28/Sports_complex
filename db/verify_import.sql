SELECT o.legacy_number AS order_number, u.full_name AS customer,
       o.status, s.id AS session_id, sec.name AS section,
       oi.unit_price
FROM orders o
JOIN users u ON u.id = o.user_id
JOIN order_items oi ON oi.order_id = o.id
JOIN sessions s ON s.id = oi.session_id
JOIN sections sec ON sec.id = s.section_id
ORDER BY o.legacy_number, sec.name;
