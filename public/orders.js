// Управление заявками доступно менеджеру и администратору.
const ordersDialog = document.getElementById('ordersDialog');
const orderList = document.getElementById('orderList');
const orderFilter = document.getElementById('orderFilter');
const orderMessage = document.getElementById('orderMessage');
const refreshOrders = document.getElementById('refreshOrders');
const cancelOrderDialog = document.getElementById('cancelOrderDialog');

const orderStatuses = {
    pending: 'Ожидает подтверждения',
    confirmed: 'Подтверждена',
    cancelled: 'Отменена'
};
const orderDate = new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow'
});

let orders = [];
let orderToCancel = null;
let savingOrder = false;
let orderRequest = null;

function displayOrders() {
    orderList.replaceChildren();
    for (const order of orders) {
        if (orderFilter.value && order.status !== orderFilter.value) continue;

        const card = document.getElementById('orderCard').content.firstElementChild.cloneNode(true);
        card.dataset.status = order.status;
        card.dataset.orderId = order.id;
        card.querySelector('h3').textContent = 'Заявка №' + order.id;

        const submitted = card.querySelector('time');
        submitted.dateTime = order.created_at;
        submitted.textContent = orderDate.format(new Date(order.created_at));
        card.querySelector('.order-status').textContent = orderStatuses[order.status];
        card.querySelector('.order-client').textContent = order.full_name + ' · ' + order.email;

        for (const item of order.items) {
            const row = document.createElement('li');
            const title = document.createElement('span');
            title.textContent = item.section + ' · ' + orderDate.format(new Date(item.starts_at));
            const details = document.createElement('span');
            details.textContent = item.hall + ' · ' + item.trainer;
            const amount = document.createElement('span');
            amount.textContent = formatCartPrice(item.unit_price);
            row.append(title, details, amount);
            card.querySelector('ul').appendChild(row);
        }
        card.querySelector('strong').textContent = 'Итого ' + formatCartPrice(order.total);

        const confirmButton = card.querySelector('.confirm-order');
        confirmButton.hidden = order.status !== 'pending';
        confirmButton.addEventListener('click', () => changeOrderStatus(order, 'confirmed'));

        const cancelButton = card.querySelector('.cancel-order');
        cancelButton.hidden = order.status === 'cancelled';
        cancelButton.addEventListener('click', () => {
            orderToCancel = order;
            document.getElementById('cancelOrderTitle').textContent = 'Отменить заявку №' + order.id + '?';
            cancelOrderDialog.returnValue = '';
            cancelOrderDialog.showModal();
        });
        orderList.appendChild(card);
    }
    if (!orderList.childElementCount) {
        orderList.textContent = orderFilter.value ? 'Заявок с таким статусом пока нет' : 'Заявок пока нет';
    }
}

function showOrderMessage(text, type = '') {
    orderMessage.className = type;
    orderMessage.textContent = text;
}

function handleOrderAccess(response) {
    if (response.status !== 401 && response.status !== 403) return;
    ordersDialog.close();
    displayUser(null);
    authMessage.textContent = response.status === 401
        ? 'Сессия истекла. Войдите в аккаунт повторно'
        : 'Для управления заявками нужен аккаунт сотрудника';
    authMessage.className = 'error';
}

async function loadOrders() {
    const controller = new AbortController();
    orderRequest = controller;
    refreshOrders.disabled = true;
    orderFilter.disabled = true;
    orders = [];
    orderList.replaceChildren();
    showOrderMessage('Загрузка заявок…');

    try {
        const response = await fetch('/api/orders', { signal: controller.signal });
        handleOrderAccess(response);
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(data.error);
        orders = data;
        displayOrders();
        orderList.scrollTop = 0;
        showOrderMessage('');
    } catch (error) {
        if (!controller.signal.aborted) {
            showOrderMessage('Не удалось загрузить заявки. Нажмите «Обновить».', 'error');
        }
    } finally {
        if (!controller.signal.aborted) {
            refreshOrders.disabled = false;
            orderFilter.disabled = false;
        }
    }
}

async function changeOrderStatus(order, status) {
    if (savingOrder) return;
    savingOrder = true;
    ordersDialog.querySelector('.close-form button').disabled = true;
    orderList.inert = true;
    orderFilter.disabled = true;
    refreshOrders.disabled = true;
    showOrderMessage('Сохранение…');

    try {
        const response = await fetch('/api/orders/' + order.id, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, expectedStatus: order.status })
        });
        handleOrderAccess(response);
        const data = await response.json();
        if (!ordersDialog.open) return;

        if (response.status === 409 || response.status === 404) {
            await loadOrders();
            if (orderMessage.className !== 'error') showOrderMessage(data.error, 'error');
        } else if (response.ok) {
            order.status = data.status;
            displayOrders();
            showOrderMessage('Заявка №' + order.id + (status === 'confirmed'
                ? ' подтверждена' : ' отменена'), 'success');
        } else {
            showOrderMessage(data.error, 'error');
        }
        if (response.ok || response.status === 409) loadSessions();
    } catch (error) {
        showOrderMessage('Не удалось проверить результат. Обновите список заявок.', 'error');
    } finally {
        savingOrder = false;
        orderList.inert = false;
        refreshOrders.disabled = false;
        orderFilter.disabled = false;
        ordersDialog.querySelector('.close-form button').disabled = false;
    }
}

for (const button of document.querySelectorAll('.open-orders')) {
    button.addEventListener('click', () => {
        accountDialog.close();
        orderFilter.value = '';
        ordersDialog.showModal();
        loadOrders();
    });
}

orderFilter.addEventListener('change', () => {
    showOrderMessage('');
    displayOrders();
    orderList.scrollTop = 0;
});
refreshOrders.addEventListener('click', loadOrders);

cancelOrderDialog.addEventListener('close', () => {
    if (cancelOrderDialog.returnValue === 'cancel') {
        changeOrderStatus(orderToCancel, 'cancelled');
    }
    orderToCancel = null;
});

ordersDialog.addEventListener('cancel', event => {
    if (savingOrder) event.preventDefault();
});

ordersDialog.addEventListener('close', () => {
    orderRequest?.abort();
    orders = [];
    orderList.replaceChildren();
    showOrderMessage('');
});
