const test = require('node:test');

const assert = require('node:assert/strict');

const {
    searchSessions,
    filterSessions,
    sortSessions,
    calculateCartTotal
} = require('../public/utils.js');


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

test('Поиск занятия без учёта регистра', function() {

    const result = searchSessions(sessions, '  йОгА  ');

    assert.equal(result.length, 1);

    assert.equal(result[0].section, 'Йога');
});


test('Фильтрация занятий по секции', function() {

    const result = filterSessions(sessions, 'Плавание');

    assert.equal(result.length, 1);

    assert.equal(result[0].section, 'Плавание');

    const allSessions = filterSessions(sessions, '');

    assert.equal(allSessions.length, 3);
});


test('Сортировка занятий по цене', function() {

    const ascending = sortSessions(sessions, 'priceAsc');

    assert.equal(Number(ascending[0].price), 400);
    assert.equal(Number(ascending[1].price), 500);
    assert.equal(Number(ascending[2].price), 1200);

    const descending = sortSessions(sessions, 'priceDesc');

    assert.equal(Number(descending[0].price), 1200);
    assert.equal(Number(descending[1].price), 500);
    assert.equal(Number(descending[2].price), 400);

    assert.equal(sessions[0].id, 1);
});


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


test('Пустая корзина и недоступные занятия', function() {

    const emptyCart = [];

    assert.equal(calculateCartTotal(emptyCart), 0);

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


