// Получаем HTML-элементы корзины
const cartBlock = document.getElementById('cartBlock');
const cartItems = document.getElementById('cartItems');
const cartCount = document.getElementById('cartCount');
const cartTotal = document.getElementById('cartTotal');
const cartMessage = document.getElementById('cartMessage');
const checkoutButton = document.getElementById('checkoutButton');

// Массив занятий текущего пользователя
let cart = [];

// Состояние загрузки корзины
let cartLoading = false;

// Успешно ли загружена корзина
let cartLoaded = false;

// Форматирование стоимости в рублях
function formatCartPrice(price) {

    return Number(price).toLocaleString('ru-RU', {
        style: 'currency',
        currency: 'RUB',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}


// Отображение содержимого корзины
function displayCart() {

    // Удаляем старые элементы
    cartItems.replaceChildren();

    // Обновляем количество занятий
    cartCount.textContent = cart.length;
    checkoutButton.hidden = cart.length === 0;
    checkoutButton.disabled = cartLoading || cart.some(item => !item.available);

    // Проверяем пустую корзину
    if (cart.length === 0) {

        const emptyText = document.createElement('p');

        emptyText.textContent = 'Корзина пока пуста';
        emptyText.className = 'empty-cart';

        cartItems.appendChild(emptyText);
    }

    // Перебираем выбранные занятия
    for (const item of cart) {

        // Создаём контейнер занятия
        const cartItem = document.createElement('div');
        cartItem.className = 'cart-item';

        // Блок информации о занятии
        const info = document.createElement('div');
        info.className = 'cart-info';

        // Название секции
        const title = document.createElement('h3');
        title.textContent = item.section;

        // Дата и время занятия
        const date = new Date(item.starts_at);

        const dateText = document.createElement('p');

        dateText.textContent = date.toLocaleString('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        info.appendChild(title);
        info.appendChild(dateText);
        const venue = document.createElement('p');
        venue.textContent = [item.hall, item.trainer].filter(Boolean).join(' · ');
        info.appendChild(venue);

        // Стоимость занятия
        const price = document.createElement('p');

        price.className = 'cart-price';
        price.textContent = formatCartPrice(item.price);

        // Предупреждение о недоступном занятии
        if (!item.available) {

            const warning = document.createElement('p');

            warning.textContent = 'Удалите недоступное занятие перед оформлением. Оно исключено из суммы.';

            warning.className = 'error';

            info.appendChild(warning);
        }

        // Создаём кнопку удаления
        const removeButton = document.createElement('button');

        removeButton.textContent = 'Удалить';
        removeButton.className = 'remove-cart-button';
        removeButton.type = 'button';

        // Обработчик удаления
        removeButton.addEventListener('click', function() {
            removeFromCart(item.id);
        });

        // Собираем элемент корзины
        cartItem.appendChild(info);
        cartItem.appendChild(price);
        cartItem.appendChild(removeButton);

        // Добавляем его на страницу
        cartItems.appendChild(cartItem);
    }

    // Вычисляем общую стоимость корзины
    const total = calculateCartTotal(cart);

    // Отображаем итоговую стоимость
    cartTotal.textContent = formatCartPrice(total);
}


// Загрузка корзины с сервера
async function loadCart() {

    // Запоминаем текущего пользователя
    const user = currentUser;

    // Корзина доступна только клиенту
    if (!user || user.role !== 'customer') {
        return false;
    }

    try {

        const response = await fetch('/api/cart');

        const data = await response.json();

        // Если пользователь сменился во время запроса
        if (currentUser !== user) {
            return false;
        }

        // Проверяем ответ сервера
        if (!response.ok) {

            if (response.status === 401) {
                displayUser(null);

                authMessage.textContent =
                    'Сессия истекла. Войдите повторно';

                authMessage.className = 'error';

                return false;
            }

            throw new Error(data.error);
        }

        // Сохраняем полученные занятия
        cart = data;
        cartLoaded = true;

        // Отображаем корзину
        displayCart();

        return true;

    }
    catch (error) {

        if (currentUser !== user) {
            return false;
        }

        cartLoaded = false;
        checkoutButton.hidden = true;

        cartItems.replaceChildren();

        cartCount.textContent = '—';
        cartTotal.textContent = '—';

        cartMessage.textContent =
            'Не удалось загрузить корзину. Обновите страницу';

        cartMessage.className = 'error';

        console.error(error);

        return false;
    }
}


// Изменение содержимого корзины
async function changeCart(url, method, body) {

    // Проверяем авторизацию и состояние корзины
    if (
        !currentUser ||
        currentUser.role !== 'customer' ||
        cartLoading ||
        !cartLoaded
    ) {
        return;
    }

    const user = currentUser;

    // Блокируем повторные операции
    cartLoading = true;

    cartMessage.textContent = '';

    // Временно отключаем кнопки
    const buttons = document.querySelectorAll(
        '.add-cart-button, .remove-cart-button, #checkoutButton'
    );

    for (const button of buttons) {
        button.disabled = true;
    }

    try {

        // Подготавливаем параметры запроса
        const options = {
            method: method
        };

        // При добавлении передаём данные занятия
        if (body) {

            options.headers = {
                'Content-Type': 'application/json'
            };

            options.body = JSON.stringify(body);
        }

        // Отправляем запрос
        const response = await fetch(url, options);

        const data = await response.json();

        if (currentUser !== user) {
            return;
        }

        // Проверяем срок действия сессии
        if (response.status === 401) {

            displayUser(null);

            authMessage.textContent =
                'Сессия истекла. Войдите повторно';

            authMessage.className = 'error';

            return;
        }

        // После оформления или изменения доступности обновляем и расписание.
        if (url === '/api/orders' || response.status === 409) {
            await loadSessions();
        }

        // Загружаем актуальное содержимое корзины
        const loaded = await loadCart();

        if (!loaded || currentUser !== user) {
            return;
        }

        // Выводим результат операции
        if (response.ok) {

            cartMessage.textContent = data.message;
            cartMessage.className = 'success';

        }
        else {

            cartMessage.textContent = data.error;
            cartMessage.className = 'error';
            if (url === '/api/cart') {
                cartMessage.scrollIntoView({ block: 'center' });
            }
        }

    }
    catch (error) {

        if (currentUser === user) {

            cartMessage.textContent =
                'Ошибка соединения. Обновите страницу для проверки корзины';

            cartMessage.className = 'error';

            console.error(error);
        }

    }
    finally {

        if (currentUser === user) {

            cartLoading = false;

            // Восстанавливаем кнопки корзины
            if (cartLoaded) {
                displayCart();
            }

            // Обновляем кнопки каталога
            if (sessions.length > 0) {
                updateCatalog();
            }
        }
    }
}


// Добавление занятия в корзину
function addToCart(sessionId) {

    return changeCart('/api/cart', 'POST', {
        sessionId: sessionId
    });
}


// Удаление занятия из корзины
function removeFromCart(sessionId) {

    return changeCart('/api/cart/' + sessionId, 'DELETE');
}

// Сервер проверит, что состав корзины, время, зал и цены ещё актуальны.
checkoutButton.addEventListener('click', () => {
    const items = cart.map(({ id, price, hall_id, starts_at }) => ({
        id, price, hall_id, starts_at
    }));
    changeCart('/api/orders', 'POST', { items });
});


// Обновление корзины при смене пользователя
async function updateCartForUser() {

    // Очищаем данные предыдущего пользователя
    cart = [];
    cartLoaded = false;
    cartLoading = false;
    checkoutButton.hidden = true;

    cartItems.replaceChildren();
    cartMessage.textContent = '';

    cartCount.textContent = '0';
    cartTotal.textContent = '0 ₽';

    // Проверяем роль пользователя
    if (currentUser && currentUser.role === 'customer') {

        // Показываем корзину
        cartBlock.hidden = false;

        cartItems.textContent = 'Загрузка корзины...';

        // Получаем данные из базы
        await loadCart();

    }
    else {

        // Скрываем корзину
        cartBlock.hidden = true;
    }

    // Обновляем карточки каталога
    if (sessions.length > 0) {
        updateCatalog();
    }
}


