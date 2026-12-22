BEGIN;

-- Исходная выгрузка: одна строка на заявку, занятия записаны списком.
CREATE TEMP TABLE legacy_orders (
  number text PRIMARY KEY, customer text NOT NULL, email text NOT NULL,
  status text NOT NULL, created_at timestamptz NOT NULL, items jsonb NOT NULL
) ON COMMIT DROP;
INSERT INTO legacy_orders
SELECT * FROM jsonb_to_recordset($data$
[
  {
    "number": "101",
    "customer": "Ирина",
    "email": "irina@example.com",
    "status": "Новая",
    "created_at": "2026-12-19T14:00:00+03:00",
    "items": [
      {
        "category": "Водный спорт",
        "section": "Плавание",
        "trainer_ref": "T01",
        "trainer": "Анна Орлова",
        "hall": "Бассейн № 1",
        "starts_at": "2026-12-21T18:00:00+03:00",
        "capacity": 12,
        "price": 500
      },
      {
        "category": "Фитнес",
        "section": "Йога",
        "trainer_ref": "T02",
        "trainer": "Олег Миронов",
        "hall": "Зал № 2",
        "starts_at": "2026-12-22T19:00:00+03:00",
        "capacity": 10,
        "price": 400
      }
    ]
  },
  {
    "number": "102",
    "customer": "Максим",
    "email": "maxim@example.com",
    "status": "Подтверждена",
    "created_at": "2026-12-19T14:10:00+03:00",
    "items": [
      {
        "category": "Водный спорт",
        "section": "Плавание",
        "trainer_ref": "T01",
        "trainer": "Анна Орлова",
        "hall": "Бассейн № 1",
        "starts_at": "2026-12-21T18:00:00+03:00",
        "capacity": 12,
        "price": 500
      }
    ]
  }
]
$data$::jsonb) AS r(number text, customer text, email text, status text,
                   created_at timestamptz, items jsonb);

-- Промежуточный набор: одна строка на позицию заявки.
CREATE TEMP VIEW legacy_items AS
SELECT o.number, i.*
FROM legacy_orders o
CROSS JOIN LATERAL jsonb_to_recordset(o.items) AS i(
  category text, section text, trainer_ref text, trainer text, hall text,
  starts_at timestamptz, capacity integer, price numeric(10,2)
);

INSERT INTO categories (name) SELECT DISTINCT category FROM legacy_items;
INSERT INTO sections (category_id, name)
SELECT DISTINCT c.id, i.section FROM legacy_items i
JOIN categories c ON c.name = i.category;

-- Сопоставление по коду из источника, а не по ФИО: у тренеров могут совпадать имена.
CREATE TEMP TABLE trainer_map (
  trainer_ref text PRIMARY KEY, trainer_id integer NOT NULL
) ON COMMIT DROP;
DO $$
DECLARE item record; new_id integer;
BEGIN
  FOR item IN SELECT DISTINCT trainer_ref, trainer FROM legacy_items LOOP
    INSERT INTO trainers (full_name) VALUES (item.trainer) RETURNING id INTO new_id;
    INSERT INTO trainer_map VALUES (item.trainer_ref, new_id);
  END LOOP;
END $$;

INSERT INTO halls (name) SELECT DISTINCT hall FROM legacy_items;
INSERT INTO sessions (section_id, trainer_id, hall_id, starts_at, capacity, price)
SELECT DISTINCT s.id, t.trainer_id, h.id, i.starts_at, i.capacity, i.price
FROM legacy_items i
JOIN sections s ON s.name = i.section
JOIN trainer_map t USING (trainer_ref)
JOIN halls h ON h.name = i.hall;

-- Для импортированных клиентов не создаём и не храним пароль по умолчанию.
INSERT INTO users (role_id, full_name, email)
SELECT DISTINCT r.id, o.customer, lower(btrim(o.email)) FROM legacy_orders o
CROSS JOIN roles r WHERE r.code = 'customer';
INSERT INTO orders (user_id, legacy_number, status, created_at)
SELECT u.id, o.number,
       CASE o.status WHEN 'Новая' THEN 'pending'
                     WHEN 'Подтверждена' THEN 'confirmed'
                     WHEN 'Отменена' THEN 'cancelled' END,
       o.created_at
FROM legacy_orders o JOIN users u ON u.email = lower(btrim(o.email));

INSERT INTO order_items (order_id, session_id, unit_price)
SELECT o.id, s.id, i.price FROM legacy_items i
JOIN orders o ON o.legacy_number = i.number
JOIN halls h ON h.name = i.hall
JOIN sessions s ON s.hall_id = h.id AND s.starts_at = i.starts_at;

COMMIT;
