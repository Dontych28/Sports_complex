const cartBlock = document.getElementById('cartBlock');
const cartItems = document.getElementById('cartItems');
const cartCount = document.getElementById('cartCount');
const cartTotal = document.getElementById('cartTotal');
const cartMessage = document.getElementById('cartMessage');
const checkoutButton = document.getElementById('checkoutButton');

let cart = [];

let cartLoading = false;

let cartLoaded = false;

function formatCartPrice(price) {

    return Number(price).toLocaleString('ru-RU', {
        style: 'currency',
        currency: 'RUB',
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}


function displayCart() {

    cartItems.replaceChildren();

    cartCount.textContent = cart.length;
    checkoutButton.hidden = cart.length === 0;
    checkoutButton.disabled = cartLoading || cart.some(item => !item.available);

    if (cart.length === 0) {

        const emptyText = document.createElement('p');

        emptyText.textContent = 'Корзина пока пуста';
        emptyText.className = 'empty-cart';

        cartItems.appendChild(emptyText);
    }

    for (const item of cart) {

        const cartItem = document.createElement('div');
        cartItem.className = 'cart-item';

        const info = document.createElement('div');
        info.className = 'cart-info';

        const title = document.createElement('h3');
        title.textContent = item.section;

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

        const price = document.createElement('p');

        price.className = 'cart-price';
        price.textContent = formatCartPrice(item.price);

        if (!item.available) {

            const warning = document.createElement('p');

            warning.textContent = 'Удалите недоступное занятие перед оформлением. Оно исключено из суммы.';

            warning.className = 'error';

            info.appendChild(warning);
        }

        const removeButton = document.createElement('button');

        removeButton.textContent = 'Удалить';
        removeButton.className = 'remove-cart-button';
        removeButton.type = 'button';

        removeButton.addEventListener('click', function() {
            removeFromCart(item.id);
        });

        cartItem.appendChild(info);
        cartItem.appendChild(price);
        cartItem.appendChild(removeButton);

        cartItems.appendChild(cartItem);
    }

    const total = calculateCartTotal(cart);

    cartTotal.textContent = formatCartPrice(total);
}


async function loadCart() {

    const user = currentUser;

    if (!user || user.role !== 'customer') {
        return false;
    }

    try {

        const response = await fetch('/api/cart');

        const data = await response.json();

        if (currentUser !== user) {
            return false;
        }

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

        cart = data;
        cartLoaded = true;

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


async function changeCart(url, method, body) {

    if (
        !currentUser ||
        currentUser.role !== 'customer' ||
        cartLoading ||
        !cartLoaded
    ) {
        return;
    }

    const user = currentUser;

    cartLoading = true;

    cartMessage.textContent = '';

    const buttons = document.querySelectorAll(
        '.add-cart-button, .remove-cart-button, #checkoutButton'
    );

    for (const button of buttons) {
        button.disabled = true;
    }

    try {

        const options = {
            method: method
        };

        if (body) {

            options.headers = {
                'Content-Type': 'application/json'
            };

            options.body = JSON.stringify(body);
        }

        const response = await fetch(url, options);

        const data = await response.json();

        if (currentUser !== user) {
            return;
        }

        if (response.status === 401) {

            displayUser(null);

            authMessage.textContent =
                'Сессия истекла. Войдите повторно';

            authMessage.className = 'error';

            return;
        }

        if (url === '/api/orders' || response.status === 409) {
            await loadSessions();
        }

        const loaded = await loadCart();

        if (!loaded || currentUser !== user) {
            return;
        }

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

            if (cartLoaded) {
                displayCart();
            }

            if (sessions.length > 0) {
                updateCatalog();
            }
        }
    }
}


function addToCart(sessionId) {

    return changeCart('/api/cart', 'POST', {
        sessionId: sessionId
    });
}


function removeFromCart(sessionId) {

    return changeCart('/api/cart/' + sessionId, 'DELETE');
}

checkoutButton.addEventListener('click', () => {
    const items = cart.map(({ id, price, hall_id, starts_at }) => ({
        id, price, hall_id, starts_at
    }));
    changeCart('/api/orders', 'POST', { items });
});


async function updateCartForUser() {

    cart = [];
    cartLoaded = false;
    cartLoading = false;
    checkoutButton.hidden = true;

    cartItems.replaceChildren();
    cartMessage.textContent = '';

    cartCount.textContent = '0';
    cartTotal.textContent = '0 ₽';

    if (currentUser && currentUser.role === 'customer') {

        cartBlock.hidden = false;

        cartItems.textContent = 'Загрузка корзины...';

        await loadCart();

    }
    else {

        cartBlock.hidden = true;
    }

    if (sessions.length > 0) {
        updateCatalog();
    }
}


