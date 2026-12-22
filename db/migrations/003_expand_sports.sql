BEGIN;


LOCK TABLE sessions IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
    today_msk date := (now() AT TIME ZONE 'Europe/Moscow')::date;
    sport record;
    new_trainer_id integer;
BEGIN
    INSERT INTO schema_migrations (version) VALUES ('003_expand_sports')
    ON CONFLICT (version) DO NOTHING;

    IF NOT FOUND THEN
        RAISE NOTICE 'Миграция 003_expand_sports уже выполнена';
        RETURN;
    END IF;

    UPDATE sessions SET price = price * 5;

    FOR sport IN
        SELECT * FROM (VALUES
            ('Силовые виды спорта', 'Тяжёлая атлетика',
             'Техника рывка и толчка со штангой, работа на помосте.',
             'Виктор Астахов', 'Зал тяжёлой атлетики', 10, 3,
             TIME '18:30', 2600, TIME '19:30', 2800),
            ('Восточные единоборства', 'Айкидо',
             'Базовые перемещения, страховка и парные упражнения на татами.',
             'Елена Крылова', 'Додзё', 16, 4,
             TIME '19:00', 2200, TIME '17:00', 2100),
            ('Ударные единоборства', 'Бокс',
             'Работа ног, защитные движения и комбинации ударов на лапах.',
             'Роман Зорин', 'Боксёрский зал', 12, 5,
             TIME '18:00', 2400, TIME '20:00', 2700),
            ('Командные игры с мячом', 'Баскетбол',
             'Ведение мяча, броски по кольцу и учебная игра в командах.',
             'Дарья Ветрова', 'Баскетбольная площадка', 20, 6,
             TIME '17:30', 1900, TIME '19:00', 2300),
            ('Игры через сетку', 'Волейбол',
             'Подача, приём мяча и взаимодействие игроков у сетки.',
             'Павел Соколов', 'Волейбольный зал', 18, 7,
             TIME '16:00', 1800, TIME '18:30', 2100)
        ) AS plan(category, section_name, description, trainer, hall, capacity, day_offset,
                  first_time, first_price, second_time, second_price)
    LOOP
        INSERT INTO categories (name) VALUES (sport.category)
        ON CONFLICT (name) DO NOTHING;

        INSERT INTO sections (category_id, name, description)
        SELECT id, sport.section_name, sport.description
        FROM categories WHERE name = sport.category
        ON CONFLICT (name) DO NOTHING;

        INSERT INTO halls (name) VALUES (sport.hall)
        ON CONFLICT (name) DO NOTHING;

        INSERT INTO trainers (full_name) VALUES (sport.trainer)
        RETURNING id INTO new_trainer_id;

        INSERT INTO sessions (section_id, trainer_id, hall_id, starts_at, capacity, price)
        SELECT sec.id, new_trainer_id, h.id,
               (today_msk + slot.days_ahead + slot.start_time) AT TIME ZONE 'Europe/Moscow',
               sport.capacity, slot.price
        FROM sections AS sec
        CROSS JOIN halls AS h
        CROSS JOIN (VALUES
            (sport.day_offset, sport.first_time, sport.first_price),
            (sport.day_offset + 7, sport.second_time, sport.second_price)
        ) AS slot(days_ahead, start_time, price)
        WHERE sec.name = sport.section_name AND h.name = sport.hall;
    END LOOP;
END $$;

COMMIT;
