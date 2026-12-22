// Для отдельной тестовой PostgreSQL задайте SPORT_TEST_DATABASE_URL,
// затем выполните node --test tests/booking.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { searchSessions, filterSessions, sortSessions } = require('../public/utils.js');

const databaseUrl = process.env.SPORT_TEST_DATABASE_URL;

function configureDatabase(schema) {
    const url = new URL(databaseUrl);
    assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
    assert.ok(url.hostname && url.username && url.pathname.length > 1);
    Object.assign(process.env, {
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGOPTIONS: `-c search_path=${schema}`
    });
}

test('Миграция, каталог и запись на занятия через HTTP', {
    skip: !databaseUrl && 'Укажите SPORT_TEST_DATABASE_URL для тестовой БД'
}, async t => {
    const schema = 'sport_test_' + randomUUID().replaceAll('-', '');
    configureDatabase(schema);
    const { app, pool } = require('../server.cjs');
    let server;
    let created = false;

    t.after(async () => {
        if (server) {
            server.close();
            await once(server, 'close');
        }
        try {
            if (created) await pool.query(`DROP SCHEMA ${schema} CASCADE`);
        } finally {
            await pool.end();
        }
    });

    await pool.query(`CREATE SCHEMA ${schema}`);
    created = true;
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);

    async function migrate(file) {
        const sql = await readFile(path.join(__dirname, '../db/migrations', file), 'utf8');
        await pool.query(sql);
    }

    const history = async () => (await pool.query(`
        SELECT order_id, session_id, unit_price FROM order_items
        JOIN orders ON orders.id = order_id
        WHERE legacy_number IS NOT NULL ORDER BY order_id, session_id
    `)).rows;

    await migrate('001_schema.sql');
    await migrate('002_import_demo.sql');
    const original = await history();
    assert.equal(original.length, 3);
    await migrate('003_expand_sports.sql');
    await migrate('003_expand_sports.sql');
    assert.deepEqual(await history(), original);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM trainers')).rows[0].n, 7);

    const password = randomUUID();
    await pool.query(`
        INSERT INTO users (role_id, full_name, email, password_hash)
        SELECT roles.id, login, login || '@example.test', $1
        FROM (VALUES ('admin', 'admin'), ('first', 'customer'), ('second', 'customer'),
                     ('manager', 'manager'))
            AS accounts(login, role_code)
        JOIN roles ON roles.code = accounts.role_code
    `, [await bcrypt.hash(password, 4)]);

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/`;

    async function login(name) {
        const response = await fetch(base + 'login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: name + '@example.test', password })
        });
        assert.equal(response.status, 200);
        const cookie = response.headers.get('set-cookie').split(';')[0];

        return async function request(method, route, body, expected = 200) {
            const result = await fetch(base + route, {
                method,
                headers: { cookie, 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await result.json();
            if (expected === null) return result.status;
            assert.equal(result.status, expected, `${method} ${route} — ${JSON.stringify(data)}`);
            return data;
        };
    }

    const [admin, first, second, manager] = await Promise.all(
        ['admin', 'first', 'second', 'manager'].map(login)
    );
    const sessions = await first('GET', 'sessions');
    assert.equal(sessions.length, 12);
    for (const sport of ['Тяжёлая атлетика', 'Айкидо', 'Бокс', 'Баскетбол', 'Волейбол']) {
        const classes = filterSessions(sessions, sport);
        assert.equal(classes.length, 2, sport);
        assert.ok(classes.every(item => Date.parse(item.starts_at) > Date.now()));
    }
    assert.equal(Number(filterSessions(sessions, 'Плавание')[0].price), 2500);
    assert.equal(Number(filterSessions(sessions, 'Йога')[0].price), 2000);
    const prices = sessions.map(item => Number(item.price));
    assert.deepEqual(sortSessions(sessions, 'priceAsc').map(item => Number(item.price)),
        prices.sort((a, b) => a - b));
    const boxing = searchSessions(sessions, 'бокс');
    assert.equal(boxing.length, 2);
    const chosen = boxing[1];
    t.diagnostic('Повторная миграция, цены, поиск, фильтр и сортировка прошли проверку');

    const selection = { sessionId: chosen.id };
    await first('POST', 'cart', selection, 201);
    await first('POST', 'cart', selection, 409);
    assert.deepEqual((await first('GET', 'cart')).map(item => item.id), [chosen.id]);
    const order = await first('POST', 'orders', {}, 201);
    assert.deepEqual(await first('GET', 'cart'), []);

    const route = 'sessions/' + chosen.id;
    const changes = {
        hallId: chosen.hall_id,
        startsAt: chosen.starts_at,
        capacity: chosen.capacity,
        price: Number(chosen.price) + 35
    };
    await first('PUT', route, changes, 403);
    await manager('PUT', route, changes, 403);
    await manager('POST', 'orders', {}, 403);
    await admin('PUT', route, changes);
    const updated = (await first('GET', 'sessions')).find(item => item.id === chosen.id);
    assert.equal(Number(updated.price), changes.price);
    const items = await pool.query('SELECT session_id, unit_price FROM order_items WHERE order_id = $1', [order.id]);
    assert.deepEqual(items.rows, [{ session_id: chosen.id, unit_price: chosen.price }]);
    assert.deepEqual(await history(), original);
    await first('POST', 'cart', selection, 409);
    t.diagnostic('Заявка на конкретное занятие, проверка роли и сохранение исторических цен прошли проверку');

    // Устаревший экран корзины не должен приводить к списанию новой цены.
    await second('POST', 'cart', selection, 201);
    await second('POST', 'cart', { sessionId: boxing[0].id }, 201);
    const beforeEdit = await second('GET', 'cart');
    const options = await admin('GET', 'session-options');
    const otherHall = options.halls.find(hall => hall.id !== chosen.hall_id);
    const revised = {
        ...changes, hallId: otherHall.id, capacity: 4, price: changes.price + 15,
        startsAt: new Date(Date.parse(chosen.starts_at) + 3600000).toISOString()
    };
    await admin('PUT', route, revised);
    await second('POST', 'orders', { items: beforeEdit }, 409);
    const refreshed = await second('GET', 'cart');
    assert.equal(refreshed.length, 2);
    const changed = refreshed.find(item => item.id === chosen.id);
    assert.equal(changed.hall_id, otherHall.id);
    assert.equal(changed.starts_at, revised.startsAt);
    assert.equal(changed.capacity, 4);
    assert.equal(Number(changed.price), revised.price);
    const combined = await second('POST', 'orders', { items: refreshed }, 201);
    const positions = await pool.query('SELECT session_id FROM order_items WHERE order_id = $1', [combined.id]);
    assert.deepEqual(positions.rows.map(row => row.session_id).sort(), boxing.map(item => item.id).sort());
    await admin('PUT', route, { ...revised, capacity: 1 }, 409);
    await migrate('003_expand_sports.sql');
    const afterRetry = (await first('GET', 'sessions')).find(item => item.id === chosen.id);
    assert.equal(Number(afterRetry.price), revised.price);
    assert.deepEqual(await history(), original);
    t.diagnostic('Смена времени, зала, цены и вместимости, повтор миграции и заявка на два занятия проверены');

    // Оба клиента могут положить одно оставшееся место в корзину.
    const newSession = {
        ...changes,
        sectionId: chosen.section_id,
        trainerId: chosen.trainer_id,
        startsAt: new Date(Date.parse(chosen.starts_at) + 30 * 86400000).toISOString(),
        capacity: 1
    };
    await first('POST', 'sessions', newSession, 403);
    const { id } = await admin('POST', 'sessions', newSession, 201);
    await admin('POST', 'sessions', newSession, 409);
    await first('POST', 'cart', { sessionId: id }, 201);
    await second('POST', 'cart', { sessionId: id }, 201);
    const statuses = await Promise.all([
        first('POST', 'orders', {}, null),
        second('POST', 'orders', {}, null)
    ]);
    assert.deepEqual(statuses.sort(), [201, 409]);
    const booked = await pool.query('SELECT order_id FROM order_items WHERE session_id = $1', [id]);
    assert.equal(booked.rowCount, 1);
    t.diagnostic('Создание занятия, конфликт расписания и две заявки на последнее место прошли проверку');

    const orderRoute = 'orders/' + order.id;
    const confirm = { status: 'confirmed', expectedStatus: 'pending' };
    const cancel = { status: 'cancelled', expectedStatus: 'confirmed' };
    assert.equal((await fetch(base + 'orders')).status, 401);
    const guestEdit = await fetch(base + orderRoute, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(confirm)
    });
    assert.equal(guestEdit.status, 401);
    await first('GET', 'orders', undefined, 403);
    await first('PATCH', orderRoute, confirm, 403);
    await manager('PATCH', orderRoute, { ...confirm, status: 'unknown' }, 400);

    const pending = (await manager('GET', 'orders')).find(row => row.id === order.id);
    assert.equal(pending.status, 'pending');
    assert.equal(pending.email, 'first@example.test');
    assert.equal(pending.items.length, 1);
    assert.equal(pending.items[0].session_id, chosen.id);
    assert.equal(pending.items[0].section, 'Бокс');
    assert.equal(Number(pending.items[0].unit_price), Number(chosen.price));
    assert.equal(Number(pending.total), Number(chosen.price));

    const remaining = async sessionId =>
        (await first('GET', 'sessions')).find(item => item.id === sessionId).remaining;
    const beforeConfirm = await remaining(chosen.id);
    const confirmed = await manager('PATCH', orderRoute, confirm);
    assert.equal(confirmed.id, order.id);
    assert.equal(confirmed.status, 'confirmed');
    assert.equal(await remaining(chosen.id), beforeConfirm);

    const cancelled = await admin('PATCH', orderRoute, cancel);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(await remaining(chosen.id), beforeConfirm + 1);
    await manager('PATCH', orderRoute, confirm, 409);
    const archived = (await admin('GET', 'orders')).find(row => row.id === order.id);
    assert.equal(archived.status, 'cancelled');
    assert.deepEqual(archived.items, pending.items);
    assert.equal(archived.total, pending.total);

    const lastSeatRoute = 'orders/' + booked.rows[0].order_id;
    await admin('PATCH', lastSeatRoute, confirm);
    assert.equal(await remaining(id), 0);
    await manager('PATCH', lastSeatRoute, cancel);
    assert.equal(await remaining(id), 1);
    t.diagnostic('Права на просмотр и обработку заявок, исторические цены и освобождение мест проверены');

    // Оба сотрудника открыли одну и ту же новую заявку до решения коллеги.
    const combinedRoute = 'orders/' + combined.id;
    const decisions = await Promise.all([
        manager('PATCH', combinedRoute, confirm, null),
        admin('PATCH', combinedRoute, { status: 'cancelled', expectedStatus: 'pending' }, null)
    ]);
    assert.deepEqual([...decisions].sort(), [200, 409]);
    const finalOrder = (await manager('GET', 'orders')).find(row => row.id === combined.id);
    assert.equal(finalOrder.status, decisions[0] === 200 ? 'confirmed' : 'cancelled');
    assert.equal(finalOrder.items.length, 2);
    assert.deepEqual(await history(), original);
    t.diagnostic('При одновременной обработке заявки сохранено только первое решение');
});
