// Подключаем встроенный модуль тестирования Node.js
const test = require('node:test');

// Подключаем модуль проверки результатов
const assert = require('node:assert/strict');

// Импортируем функции нашего приложения
const {
    searchSessions,
    filterSessions,
    sortSessions,
    calculateCartTotal
} = require('../public/utils.js');


// Тестовый массив занятий
const sessions = [
    {
        id: 1,
        section: 'Плавание',
        price: '500.00',
        starts_at: '2026-12-21T15:00:00.000Z'
    },
    {
        id: 2,
        section: 'Йога',
        price: '400.00',
        starts_at: '2026-12-22T16:00:00.000Z'
    },
    {
        id: 3,
        section: 'Бокс',
        price: '1200.00',
        starts_at: '2026-12-20T14:00:00.000Z'
    }
];

// Тест №1. Проверка поиска занятий
test('Поиск занятия без учёта регистра', function() {

    // Выполняем поиск
    const result = searchSessions(sessions, '  йОгА  ');

    // Проверяем количество найденных занятий
    assert.equal(result.length, 1);

    // Проверяем название занятия
    assert.equal(result[0].section, 'Йога');
});


// Тест №2. Проверка фильтрации
test('Фильтрация занятий по секции', function() {

    const result = filterSessions(sessions, 'Плавание');

    assert.equal(result.length, 1);

    assert.equal(result[0].section, 'Плавание');

    // Проверяем отключение фильтра
    const allSessions = filterSessions(sessions, '');

    assert.equal(allSessions.length, 3);
});


// Тест №3. Проверка сортировки по стоимости
test('Сортировка занятий по цене', function() {

    // Сортировка по возрастанию
    const ascending = sortSessions(sessions, 'priceAsc');

    assert.equal(Number(ascending[0].price), 400);
    assert.equal(Number(ascending[1].price), 500);
    assert.equal(Number(ascending[2].price), 1200);

    // Сортировка по убыванию
    const descending = sortSessions(sessions, 'priceDesc');

    assert.equal(Number(descending[0].price), 1200);
    assert.equal(Number(descending[1].price), 500);
    assert.equal(Number(descending[2].price), 400);

    // Проверяем сохранение исходного массива
    assert.equal(sessions[0].id, 1);
});


// Тест №4. Проверка сортировки по дате
test('Сортировка занятий по дате', function() {

    const ascending = sortSessions(sessions, 'dateAsc');

    assert.equal(ascending[0].section, 'Бокс');
    assert.equal(ascending[1].section, 'Плавание');
    assert.equal(ascending[2].section, 'Йога');

    const descending = sortSessions(sessions, 'dateDesc');

    assert.equal(descending[0].section, 'Йога');
    assert.equal(descending[1].section, 'Плавание');
    assert.equal(descending[2].section, 'Бокс');
});


// Тест №5. Проверка расчёта стоимости корзины
test('Вычисление общей стоимости корзины', function() {

    const cart = [
        {
            section: 'Плавание',
            price: '500.00',
            available: true
        },
        {
            section: 'Йога',
            price: '400.00',
            available: true
        }
    ];

    const total = calculateCartTotal(cart);

    assert.equal(total, 900);
});


// Тест №6. Проверка особых случаев
test('Пустая корзина и недоступные занятия', function() {

    // Проверяем пустую корзину
    const emptyCart = [];

    assert.equal(calculateCartTotal(emptyCart), 0);

    // Создаём корзину с недоступным занятием
    const cart = [
        {
            section: 'Плавание',
            price: '500.25',
            available: true
        },
        {
            section: 'Йога',
            price: '400.00',
            available: false
        },
        {
            section: 'Бокс',
            price: '700.50',
            available: true
        }
    ];

    const total = calculateCartTotal(cart);

    assert.equal(total, 1200.75);
});


