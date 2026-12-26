const loginForm = document.getElementById('loginForm');
const loginBlock = document.getElementById('loginBlock');
const userBlock = document.getElementById('userBlock');

const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');

const userName = document.getElementById('userName');
const userRole = document.getElementById('userRole');

const logoutButton = document.getElementById('logoutButton');
const authMessage = document.getElementById('authMessage');

let currentUser = null;

function displayUser(user) {

    const previousId = currentUser?.id;
    currentUser = user;
    document.getElementById('addSessionButton').hidden = user?.role !== 'admin';
    const canManageOrders = user?.role === 'admin' || user?.role === 'manager';
    for (const button of document.querySelectorAll('.open-orders')) {
        button.hidden = !canManageOrders;
    }

    if (user) {

        loginBlock.hidden = true;

        userBlock.hidden = false;

        userName.textContent = 'Имя: ' + user.fullName;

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

        loginBlock.hidden = false;

        userBlock.hidden = true;

        userName.textContent = '';
        userRole.textContent = '';
    }

    updateCartForUser();

    if (previousId !== user?.id) {
        loadSessions();
    }
}

loginForm.addEventListener('submit', async function(event) {

    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    authMessage.textContent = '';

    try {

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

        if (!response.ok) {

            authMessage.textContent = data.error;
            authMessage.className = 'error';

            return;
        }

        displayUser(data.user);

        loginForm.reset();

        authMessage.textContent = 'Вход выполнен успешно';
        authMessage.className = 'success';

    }
    catch (error) {

        authMessage.textContent = 'Ошибка соединения с сервером';
        authMessage.className = 'error';

        console.error(error);
    }
});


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

document.addEventListener('DOMContentLoaded', checkAuthorization);
