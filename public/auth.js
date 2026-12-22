// Получаем элементы формы авторизации
const loginForm = document.getElementById('loginForm');
const loginBlock = document.getElementById('loginBlock');
const userBlock = document.getElementById('userBlock');

const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');

const userName = document.getElementById('userName');
const userRole = document.getElementById('userRole');

const logoutButton = document.getElementById('logoutButton');
const authMessage = document.getElementById('authMessage');

// Текущий авторизованный пользователь
let currentUser = null;

// Отображение информации о пользователе
function displayUser(user) {

    const previousId = currentUser?.id;
    currentUser = user;
    document.getElementById('addSessionButton').hidden = user?.role !== 'admin';
    const canManageOrders = user?.role === 'admin' || user?.role === 'manager';
    for (const button of document.querySelectorAll('.open-orders')) {
        button.hidden = !canManageOrders;
    }

    if (user) {

        // Скрываем форму входа
        loginBlock.hidden = true;

        // Показываем информацию о пользователе
        userBlock.hidden = false;

        userName.textContent = 'Имя: ' + user.fullName;

        // Переводим название роли на русский язык
        let roleName;

        switch (user.role) {

            case 'customer':
                roleName = 'Клиент';
                break;

            case 'manager':
                roleName = 'Менеджер';
                break;

            case 'admin':
                roleName = 'Администратор';
                break;

            default:
                roleName = 'Неизвестная роль';
        }

        userRole.textContent = 'Роль: ' + roleName;
    }
    else {

        // Показываем форму входа
        loginBlock.hidden = false;

        // Скрываем информацию о пользователе
        userBlock.hidden = true;

        userName.textContent = '';
        userRole.textContent = '';
    }

    // Обновляем корзину после смены пользователя
    updateCartForUser();

    // В каталоге есть индивидуальная отметка об уже поданной заявке.
    if (previousId !== user?.id) {
        loadSessions();
    }
}

// Обработка отправки формы авторизации
loginForm.addEventListener('submit', async function(event) {

    // Отменяем стандартную перезагрузку страницы
    event.preventDefault();

    // Получаем введённые данные
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    authMessage.textContent = '';

    try {

        // Отправляем данные на сервер
        const response = await fetch('/api/login', {

            method: 'POST',

            headers: {
                'Content-Type': 'application/json'
            },

            body: JSON.stringify({
                email: email,
                password: password
            })
        });

        const data = await response.json();

        // Проверяем наличие ошибки
        if (!response.ok) {

            authMessage.textContent = data.error;
            authMessage.className = 'error';

            return;
        }

        // Отображаем пользователя
        displayUser(data.user);

        // Очищаем форму
        loginForm.reset();

        // Выводим сообщение об успешном входе
        authMessage.textContent = 'Вход выполнен успешно';
        authMessage.className = 'success';

    }
    catch (error) {

        authMessage.textContent = 'Ошибка соединения с сервером';
        authMessage.className = 'error';

        console.error(error);
    }
});


// Проверяем наличие активной сессии
async function checkAuthorization() {

    try {

        const response = await fetch('/api/me');

        if (!response.ok) {
            throw new Error('Ошибка проверки авторизации');
        }

        const data = await response.json();

        if (data.authorized) {
            displayUser(data.user);
        }
        else {
            displayUser(null);
        }

    }
    catch (error) {

        authMessage.textContent = 'Не удалось проверить авторизацию';
        authMessage.className = 'error';

        console.error(error);
    }
}


// Выход из аккаунта
logoutButton.addEventListener('click', async function() {

    try {

        const response = await fetch('/api/logout', {
            method: 'POST'
        });

        const data = await response.json();

        if (!response.ok) {

            authMessage.textContent = data.error;
            authMessage.className = 'error';

            return;
        }

        // Убираем информацию о пользователе
        displayUser(null);

        authMessage.textContent = 'Вы вышли из аккаунта';
        authMessage.className = 'success';

    }
    catch (error) {

        authMessage.textContent = 'Ошибка соединения с сервером';
        authMessage.className = 'error';

        console.error(error);
    }
});

// Проверяем авторизацию после загрузки всех скриптов
document.addEventListener('DOMContentLoaded', checkAuthorization);
