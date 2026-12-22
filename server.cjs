const express = require('express');
const { Pool } = require('pg');

const bcrypt = require('bcryptjs');
const session = require('express-session');
const crypto = require('node:crypto');

const app = express();

// Разрешаем серверу принимать данные в формате JSON
app.use(express.json());

// Настройка пользовательских сессий
app.use(session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,

    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        maxAge: 1000 * 60 * 60
    }
}));

app.use(express.static('public'));
const pool = new Pool({ connectionTimeoutMillis: 3000 });

// Проверка прав администратора
function checkAdmin(req, res, next) {

    // Проверяем авторизацию
    if (!req.session.user) {
        return res.status(401).json({
            error: 'Необходимо войти в аккаунт'
        });
    }

    // Проверяем роль пользователя
    if (req.session.user.role !== 'admin') {
        return res.status(403).json({
            error: 'Недостаточно прав доступа'
        });
    }

    // Разрешаем выполнение следующей функции
    next();
}

// Проверка прав клиента
function checkCustomer(req, res, next) {

    // Проверяем авторизацию
    if (!req.session.user) {

        return res.status(401).json({
            error: 'Необходимо войти в аккаунт'
        });
    }

    // Проверяем роль пользователя
    if (req.session.user.role !== 'customer') {

        return res.status(403).json({
            error: 'Корзина доступна только клиентам'
        });
    }

    // Разрешаем выполнение запроса
    next();
}

// Корзина не влияет на доступность. Места занимают только действующие заявки.
const sessionDetails = `
    SELECT s.id, s.section_id, sec.name AS section, sec.description,
           s.trainer_id, t.full_name AS trainer, s.hall_id, h.name AS hall,
           s.starts_at, s.price, s.capacity,
           s.capacity - reservations.occupied AS remaining,
           reservations.booked,
           (s.is_active AND s.starts_at > statement_timestamp()
             AND s.capacity > reservations.occupied AND NOT reservations.booked) AS available
    FROM sessions s
    JOIN sections sec ON sec.id = s.section_id
    JOIN halls h ON h.id = s.hall_id
    JOIN trainers t ON t.id = s.trainer_id
    CROSS JOIN LATERAL (
        SELECT count(*)::int AS occupied,
               count(*) FILTER (WHERE o.user_id = $1) > 0 AS booked
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.session_id = s.id AND o.status IN ('pending', 'confirmed')
    ) reservations`;

app.get('/api/sessions', async (req, res) => {
    const { rows } = await pool.query(
        sessionDetails + ' WHERE s.is_active ORDER BY s.starts_at, s.id',
        [req.session.user?.id ?? null]
    );
    res.json(rows);
});

app.get('/api/session-options', checkAdmin, async (req, res) => {
    const [sections, trainers, halls] = await Promise.all([
        pool.query('SELECT id, name FROM sections ORDER BY name'),
        pool.query('SELECT id, full_name FROM trainers ORDER BY full_name, id'),
        pool.query('SELECT id, name FROM halls ORDER BY name')
    ]);
    res.json({ sections: sections.rows, trainers: trainers.rows, halls: halls.rows });
});

// Авторизация пользователя
app.post('/api/login', async (req, res) => {

    try {
        // Получаем данные из формы авторизации
        const { email, password } = req.body || {};

        // Проверяем заполнение полей
        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            email.trim() === '' ||
            password === ''
        ) {
            return res.status(400).json({
                error: 'Заполните все поля'
            });
        }

        // Ищем пользователя в базе данных
        const result = await pool.query(
            `SELECT
                users.id,
                users.full_name,
                users.email,
                users.password_hash,
                roles.code AS role
             FROM users
             JOIN roles ON users.role_id = roles.id
             WHERE users.email = $1`,
            [email.trim().toLowerCase()]
        );

        // Проверяем существование пользователя
        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'Неверная почта или пароль'
            });
        }

        const user = result.rows[0];

        // Проверяем наличие установленного пароля
        if (!user.password_hash) {
            return res.status(401).json({
                error: 'Неверная почта или пароль'
            });
        }

        // Сравниваем введённый пароль с хешем
        const isPasswordCorrect = await bcrypt.compare(
            password,
            user.password_hash
        );

        // Проверяем результат сравнения
        if (!isPasswordCorrect) {
            return res.status(401).json({
                error: 'Неверная почта или пароль'
            });
        }

        // Создаём новую сессию после успешного входа
        req.session.regenerate(function(error) {

            if (error) {
                return res.status(500).json({
                    error: 'Ошибка создания сессии'
                });
            }

            // Сохраняем информацию о пользователе
            req.session.user = {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                role: user.role
            };

            // Сохраняем сессию на сервере
            req.session.save(function(error) {

                if (error) {
                    return res.status(500).json({
                        error: 'Ошибка сохранения сессии'
                    });
                }

                // Отправляем результат клиенту
                res.json({
                    message: 'Авторизация выполнена успешно',
                    user: req.session.user
                });
            });
        });

    }
    catch (error) {
        console.error('Ошибка авторизации:', error.message);

        res.status(500).json({
            error: 'Внутренняя ошибка сервера'
        });
    }
});

// Проверка текущей авторизации
app.get('/api/me', (req, res) => {

    if (req.session.user) {
        res.json({
            authorized: true,
            user: req.session.user
        });
    }
    else {
        res.json({
            authorized: false
        });
    }
});

// Выход из аккаунта
app.post('/api/logout', (req, res) => {

    // Удаляем пользовательскую сессию
    req.session.destroy(function(error) {

        if (error) {
            return res.status(500).json({
                error: 'Ошибка выхода из аккаунта'
            });
        }

        // Удаляем cookie браузера
        res.clearCookie('connect.sid');

        res.json({
            message: 'Вы вышли из аккаунта'
        });
    });
});

class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

async function transaction(operation) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await operation(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

function positiveInteger(value) {
    return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function validateSession({ startsAt, price, capacity, hallId }) {
    if (typeof startsAt !== 'string' || !Number.isFinite(Date.parse(startsAt))) {
        throw new RequestError(400, 'Некорректная дата занятия');
    }
    if (!Number.isFinite(price) || price < 0 || price > 99999999.99 ||
        Math.abs(price * 100 - Math.round(price * 100)) > 0.00001) {
        throw new RequestError(400, 'Укажите корректную стоимость занятия');
    }
    if (!positiveInteger(capacity)) {
        throw new RequestError(400, 'Количество мест должно быть целым числом больше нуля');
    }
    if (hallId !== undefined && !positiveInteger(hallId)) {
        throw new RequestError(400, 'Выберите зал');
    }
}

app.post('/api/sessions', checkAdmin, async (req, res) => {
    const values = req.body || {};
    validateSession(values);
    const { sectionId, trainerId, hallId, startsAt, capacity, price } = values;

    if (![sectionId, trainerId, hallId].every(positiveInteger)) {
        throw new RequestError(400, 'Выберите секцию, тренера и зал');
    }
    if (Date.parse(startsAt) <= Date.now()) {
        throw new RequestError(400, 'Выберите будущее время начала занятия');
    }

    const { rows } = await pool.query(
        `INSERT INTO sessions (section_id, trainer_id, hall_id, starts_at, capacity, price)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [sectionId, trainerId, hallId, startsAt, capacity, price]
    );
    res.status(201).json({ id: rows[0].id, message: 'Занятие добавлено' });
});

// Считаем записи после блокировки занятия, как при оформлении заявки.
async function lockSessionAndCountBookings(client, id) {
    if (!positiveInteger(id)) {
        throw new RequestError(400, 'Некорректный идентификатор занятия');
    }
    const session = await client.query(
        'SELECT id FROM sessions WHERE id = $1 AND is_active FOR UPDATE', [id]
    );
    if (!session.rowCount) {
        throw new RequestError(404, 'Занятие не найдено');
    }

    const { rows } = await client.query(
        `SELECT COUNT(*)::int AS occupied
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.session_id = $1 AND o.status IN ('pending', 'confirmed')`, [id]
    );
    return rows[0].occupied;
}

app.delete('/api/sessions/:id', checkAdmin, async (req, res) => {
    const id = Number(req.params.id);
    await transaction(async client => {
        const occupied = await lockSessionAndCountBookings(client, id);
        if (occupied > 0) {
            throw new RequestError(409, 'На занятие есть действующие заявки. Сначала обработайте их в разделе «Заявки».');
        }
        await client.query('UPDATE sessions SET is_active = false WHERE id = $1', [id]);
    });
    res.json({ id, message: 'Занятие удалено из расписания' });
});

app.put('/api/sessions/:id', checkAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const values = req.body || {};
    validateSession(values);
    const { startsAt, price, capacity, hallId } = values;

    await transaction(async client => {
        const occupied = await lockSessionAndCountBookings(client, id);
        if (capacity < occupied) {
            throw new RequestError(409, 'Уже занято мест: ' + occupied);
        }

        // Старые клиенты могут отправлять изменения без идентификатора зала.
        await client.query(
            `UPDATE sessions SET starts_at = $1, price = $2, capacity = $3,
                    hall_id = COALESCE($4, hall_id) WHERE id = $5`,
            [startsAt, price, capacity, hallId, id]
        );
    });
    res.json({ id, message: 'Занятие успешно изменено' });
});

app.get('/api/cart', checkCustomer, async (req, res) => {
    const { rows } = await pool.query(
        `SELECT item.*, c.added_at
         FROM cart_items c JOIN (${sessionDetails}) item ON item.id = c.session_id
         WHERE c.user_id = $1 ORDER BY c.added_at, c.session_id`,
        [req.session.user.id]
    );
    res.json(rows);
});

app.post('/api/cart', checkCustomer, async (req, res) => {
    const userId = req.session.user.id;
    const sessionId = req.body?.sessionId;
    if (!positiveInteger(sessionId)) {
        throw new RequestError(400, 'Некорректный идентификатор занятия');
    }
    const { rows } = await pool.query(sessionDetails + ' WHERE s.id = $2', [userId, sessionId]);
    const item = rows[0];
    if (!item) {
        throw new RequestError(404, 'Занятие не найдено');
    }
    if (item.booked) {
        throw new RequestError(409, 'Вы уже подали заявку на это занятие');
    }
    if (item.remaining <= 0) {
        throw new RequestError(409, 'На занятии нет свободных мест');
    }
    if (!item.available) {
        throw new RequestError(400, 'Занятие недоступно для записи');
    }
    const result = await pool.query(
        `INSERT INTO cart_items (user_id, session_id) VALUES ($1, $2)
         ON CONFLICT (user_id, session_id) DO NOTHING`, [userId, sessionId]
    );
    if (!result.rowCount) {
        throw new RequestError(409, 'Это занятие уже находится в корзине');
    }
    res.status(201).json({ message: 'Занятие добавлено в корзину' });
});

app.delete('/api/cart/:id', checkCustomer, async (req, res) => {
    const sessionId = Number(req.params.id);
    if (!positiveInteger(sessionId)) {
        throw new RequestError(400, 'Некорректный идентификатор занятия');
    }
    const result = await pool.query(
        'DELETE FROM cart_items WHERE user_id = $1 AND session_id = $2',
        [req.session.user.id, sessionId]
    );
    if (!result.rowCount) {
        throw new RequestError(404, 'Занятие отсутствует в корзине');
    }
    res.json({ message: 'Занятие удалено из корзины' });
});

// Сравниваем с той корзиной, которую клиент видел перед отправкой формы.
function sameCart(items, expected) {
    if (!Array.isArray(expected) || expected.length !== items.length) return false;
    const byId = new Map(expected.map(item => [item?.id, item]));
    return items.every(item => {
        const shown = byId.get(item.id);
        return shown && shown.price === item.price && shown.hall_id === item.hall_id &&
            Date.parse(shown.starts_at) === item.starts_at.getTime();
    });
}

app.post('/api/orders', checkCustomer, async (req, res) => {
    const userId = req.session.user.id;
    const expected = req.body?.items;

    const id = await transaction(async client => {
        // Блокируем выбранные позиции и занятия в одном порядке для всех клиентов.
        const selection = await client.query(
            `SELECT s.id FROM cart_items c
             JOIN sessions s ON s.id = c.session_id
             WHERE c.user_id = $1 ORDER BY s.id FOR UPDATE OF c, s`, [userId]
        );
        if (!selection.rowCount) {
            throw new RequestError(409, 'Корзина пуста');
        }
        const ids = selection.rows.map(row => row.id);

        // После ожидания блокировок новый запрос видит уже оформленные заявки.
        const { rows } = await client.query(
            sessionDetails + ' WHERE s.id = ANY($2::int[])', [userId, ids]
        );
        if (rows.some(item => !item.available)) {
            throw new RequestError(409, 'Проверьте корзину и удалите недоступные занятия');
        }
        if (expected !== undefined && !sameCart(rows, expected)) {
            throw new RequestError(409, 'Корзина или расписание изменились. Проверьте данные и сумму ещё раз.');
        }

        const result = await client.query(
            'INSERT INTO orders (user_id) VALUES ($1) RETURNING id', [userId]
        );
        const orderId = result.rows[0].id;
        await client.query(
            `INSERT INTO order_items (order_id, session_id, unit_price)
             SELECT $1, id, price FROM sessions WHERE id = ANY($2::int[])`,
            [orderId, ids]
        );
        await client.query(
            'DELETE FROM cart_items WHERE user_id = $1 AND session_id = ANY($2::int[])',
            [userId, ids]
        );
        return orderId;
    });

    res.status(201).json({ id, message: `Заявка №${id} оформлена и ожидает подтверждения` });
});

// Заявками управляют сотрудники. Изменять само расписание может только администратор.
function checkOrderStaff(req, res, next) {
    const user = req.session.user;
    if (!user) throw new RequestError(401, 'Необходимо войти в аккаунт');
    if (user.role !== 'manager' && user.role !== 'admin') {
        throw new RequestError(403, 'Управление заявками доступно сотрудникам');
    }
    next();
}

app.get('/api/orders', checkOrderStaff, async (req, res) => {
    // Сумма и цены позиций берутся на момент подачи заявки.
    const { rows } = await pool.query(`
        SELECT o.id, o.legacy_number, o.status, o.created_at, u.full_name, u.email,
               COALESCE(sum(oi.unit_price), 0) AS total,
               COALESCE(json_agg(json_build_object(
                   'session_id', s.id, 'section', sec.name, 'starts_at', s.starts_at,
                   'hall', h.name, 'trainer', t.full_name, 'unit_price', oi.unit_price::text
               ) ORDER BY s.starts_at, s.id) FILTER (WHERE oi.session_id IS NOT NULL), '[]') AS items
        FROM orders o
        JOIN users u ON u.id = o.user_id
        LEFT JOIN order_items oi ON oi.order_id = o.id
        LEFT JOIN sessions s ON s.id = oi.session_id
        LEFT JOIN sections sec ON sec.id = s.section_id
        LEFT JOIN halls h ON h.id = s.hall_id
        LEFT JOIN trainers t ON t.id = s.trainer_id
        GROUP BY o.id, u.id
        ORDER BY (o.status = 'pending') DESC, o.created_at DESC, o.id DESC
    `);
    res.set('Cache-Control', 'no-store').json(rows);
});

app.patch('/api/orders/:id', checkOrderStaff, async (req, res) => {
    const id = Number(req.params.id);
    const { status, expectedStatus } = req.body || {};
    if (!positiveInteger(id) || !['confirmed', 'cancelled'].includes(status)) {
        throw new RequestError(400, 'Проверьте номер и статус заявки');
    }
    if (expectedStatus !== undefined && !['pending', 'confirmed', 'cancelled'].includes(expectedStatus)) {
        throw new RequestError(400, 'Некорректный исходный статус заявки');
    }

    // Условие проверяется в самом UPDATE, в том числе после ожидания другого сотрудника.
    const result = await pool.query(
        `UPDATE orders SET status = $2
         WHERE id = $1 AND ($3::text IS NULL OR status = $3)
           AND (status = 'pending' OR (status = 'confirmed' AND $2 = 'cancelled'))
         RETURNING id, status`, [id, status, expectedStatus]
    );
    if (!result.rowCount) {
        const order = await pool.query('SELECT id FROM orders WHERE id = $1', [id]);
        if (!order.rowCount) throw new RequestError(404, 'Заявка не найдена');
        throw new RequestError(409, 'Статус заявки уже изменился. Проверьте обновлённый список.');
    }
    res.json(result.rows[0]);
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof RequestError) {
        return res.status(error.status).json({ error: error.message });
    }
    if (error.code === '23505') {
        return res.status(409).json({ error: 'Зал или тренер уже занят в это время' });
    }
    if (error.code === '23503') {
        return res.status(400).json({ error: 'Выбранная запись больше не существует' });
    }
    if (error.type === 'entity.parse.failed' || error.code === '22008' || error.code === '22007') {
        return res.status(400).json({ error: 'Некорректный формат данных' });
    }
    console.error('Ошибка запроса:', error.message);
    res.status(500).json({ error: 'Не удалось выполнить операцию. Попробуйте ещё раз.' });
});

if (require.main === module) {
    app.listen(3000, '127.0.0.1', () => {
        console.log('Сервер запущен: http://127.0.0.1:3000/');
    });
}

module.exports = { app, pool };
