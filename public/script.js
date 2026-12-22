// Получаем элементы HTML-страницы
const catalog = document.getElementById('catalog');
const message = document.getElementById('message');

const searchInput = document.getElementById('search');
const filterSelect = document.getElementById('filter');
const sortSelect = document.getElementById('sort');

// Массив всех занятий, полученных с сервера
let sessions = [];
let latestCatalogRequest = 0;

// Загрузка занятий с сервера
async function loadSessions() {
    const requestId = ++latestCatalogRequest;
    try {

        const response = await fetch('/api/sessions');

        if (!response.ok) {
            throw new Error('Ошибка сервера: ' + response.status);
        }

        const rows = await response.json();
        if (requestId !== latestCatalogRequest) return false;
        sessions = rows;

        createFilter();
        updateCatalog();

        return true;

    }
    catch (error) {
        if (requestId !== latestCatalogRequest) return false;
        message.textContent = 'Не удалось загрузить занятия';

        console.error(error);

        return false;
    }
}

// Создание списка секций для фильтра
function createFilter() {

    // Запоминаем выбранную секцию
    const selectedSection = filterSelect.value;

    // Очищаем старые элементы
    filterSelect.replaceChildren();

    // Создаём вариант "Все секции"
    const allOption = document.createElement('option');

    allOption.value = '';
    allOption.textContent = 'Все секции';

    filterSelect.appendChild(allOption);

    // Получаем уникальные названия секций
    const sections = new Set();

    for (const session of sessions) {
        sections.add(session.section);
    }

    // Добавляем секции в список
    for (const section of sections) {

        const option = document.createElement('option');

        option.value = section;
        option.textContent = section;

        filterSelect.appendChild(option);
    }

    // Восстанавливаем выбранный фильтр
    if (sections.has(selectedSection)) {
        filterSelect.value = selectedSection;
    }
}


// Отображение карточек занятий
function displaySessions(list) {

    // Очищаем старые карточки
    catalog.replaceChildren();

    // Проверяем наличие результатов
    if (list.length === 0) {
        message.textContent = 'Занятия не найдены';
        return;
    }

    message.textContent = '';

    for (const session of list) {

        const card = document.getElementById('sessionCard').content.firstElementChild.cloneNode(true);
        const body = card.querySelector('.card-body');
        card.dataset.section = session.section;
        card.dataset.sessionId = session.id;
        card.querySelector('h3').textContent = session.section;
        card.querySelector('.description').textContent = session.description;
        card.querySelector('.trainer').textContent = session.trainer;
        card.querySelector('.hall').textContent = session.hall;
        card.querySelector('.session-info').hidden = !session.trainer && !session.hall;

        const date = new Date(session.starts_at);
        const dateText = card.querySelector('.date');
        const timeText = card.querySelector('.time');

        dateText.dateTime = timeText.dateTime = session.starts_at;
        dateText.textContent = date.toLocaleDateString('ru-RU', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Europe/Moscow'
        });
        timeText.textContent = date.toLocaleTimeString('ru-RU', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Europe/Moscow'
        });

        card.querySelector('.capacity').textContent = session.remaining == null
            ? 'Всего мест: ' + session.capacity
            : 'Свободно ' + session.remaining + ' из ' + session.capacity;
        card.querySelector('.price').textContent = Number(session.price).toLocaleString('ru-RU', {
            style: 'currency',
            currency: 'RUB',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        });

        // Показываем кнопку только администратору
        if (currentUser && currentUser.role === 'admin') {

            const editButton = document.createElement('button');

            editButton.textContent = 'Редактировать';
            editButton.className = 'edit-button';
            editButton.type = 'button';

            // Обработка нажатия кнопки
            editButton.addEventListener('click', function() {
                openEditDialog(session);
            });

            const deleteButton = document.createElement('button');
            deleteButton.textContent = 'Удалить';
            deleteButton.type = 'button';
            deleteButton.className = 'delete-session';
            deleteButton.addEventListener('click', () => openDeleteDialog(session));

            const actions = document.createElement('div');
            actions.className = 'session-actions';
            actions.append(editButton, deleteButton);
            body.appendChild(actions);
        }

        // Кнопка добавления занятия для клиента
        if (currentUser && currentUser.role === 'customer') {

            const addButton = document.createElement('button');

            addButton.className = 'add-cart-button';
            addButton.type = 'button';

            // Проверяем наличие занятия в корзине
            const inCart = cart.some(function(item) {
                return item.id === session.id;
            });

            // Проверяем состояние корзины
            if (!cartLoaded || cartLoading) {

                addButton.textContent = 'В корзину';
                addButton.disabled = true;

            }
            else if (session.booked) {
                addButton.textContent = 'Заявка подана';
                addButton.disabled = true;
            }
            else if (inCart) {

                addButton.textContent = 'Уже в корзине';
                addButton.disabled = true;

            }
            else if (session.available === false || new Date(session.starts_at) <= new Date()) {

                addButton.textContent = 'Запись закрыта';
                addButton.disabled = true;

            }
            else {

                addButton.textContent = 'Добавить в корзину';

                addButton.addEventListener('click', function() {
                    addToCart(session.id);
                });
            }

            body.appendChild(addButton);
            if (inCart) {
                const link = document.createElement('a');
                link.href = '#cartBlock';
                link.className = 'view-cart';
                link.textContent = 'К корзине →';
                body.appendChild(link);
            }
        }

        // Добавляем карточку в каталог
        catalog.appendChild(card);
    }
}


// Обновление каталога занятий
function updateCatalog() {

    // Получаем значения элементов управления
    const search = searchInput.value;
    const filter = filterSelect.value;
    const sort = sortSelect.value;

    // Выполняем поиск
    let result = searchSessions(sessions, search);

    // Выполняем фильтрацию
    result = filterSessions(result, filter);

    // Выполняем сортировку
    result = sortSessions(result, sort);

    // Отображаем полученные занятия
    displaySessions(result);
}


// Обработчики событий
searchInput.addEventListener('input', updateCatalog);
filterSelect.addEventListener('change', updateCatalog);
sortSelect.addEventListener('change', updateCatalog);


// Загружаем занятия при открытии страницы
loadSessions();

// Окно входа и личного кабинета
const accountDialog = document.getElementById('accountDialog');
for (const button of document.querySelectorAll('#accountButton, #footerAccount')) {
    button.addEventListener('click', () => accountDialog.showModal());
}

// Показываем сообщения об истечении сессии даже при закрытом окне входа.
const accountNotice = new MutationObserver(() => {
    if (!accountDialog.open && authMessage.classList.contains('error') && authMessage.textContent) {
        accountDialog.showModal();
    }
});
accountNotice.observe(authMessage, { childList: true });

// Мобильная навигация
const menuButton = document.getElementById('menuButton');
const navigation = document.getElementById('navigation');

function setMenuOpen(open) {
    menuButton.setAttribute('aria-expanded', String(open));
    navigation.classList.toggle('open', open);
    if (open) {
        navigation.querySelector('a').focus({ preventScroll: true });
    }
}

menuButton.addEventListener('click', () => {
    setMenuOpen(!navigation.classList.contains('open'));
});

document.addEventListener('click', event => {
    if (!menuButton.contains(event.target)) {
        setMenuOpen(false);
    }
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && navigation.classList.contains('open')) {
        setMenuOpen(false);
        menuButton.focus();
    }
});

// Фотографии комплекса
const photos = document.querySelectorAll('.photos img');
const photoProgress = document.querySelector('.position progress');
const photoLabel = document.getElementById('photoLabel');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const photoDelay = 6000;
let photoIndex = 0;
let photoTimer;

photoProgress.max = photos.length;
document.getElementById('photoTotal').textContent = String(photos.length).padStart(2, '0');
photoLabel.textContent = photos[photoIndex].dataset.section;

function restartSlideshow() {
    clearTimeout(photoTimer);
    if (!document.hidden && !reducedMotion.matches) {
        photoTimer = setTimeout(() => changePhoto(1), photoDelay);
    }
}

function changePhoto(direction, manual = false) {
    photos[photoIndex].classList.remove('active');
    photos[photoIndex].setAttribute('aria-hidden', 'true');
    photoIndex = (photoIndex + direction + photos.length) % photos.length;
    photos[photoIndex].classList.add('active');
    photos[photoIndex].removeAttribute('aria-hidden');

    document.getElementById('photoNumber').textContent = String(photoIndex + 1).padStart(2, '0');
    photoProgress.value = photoIndex + 1;
    photoLabel.textContent = photos[photoIndex].dataset.section;
    if (manual) {
        document.getElementById('photoDescription').textContent = photos[photoIndex].alt;
    }
    restartSlideshow();
}

document.querySelector('.previous').addEventListener('click', () => changePhoto(-1, true));
document.querySelector('.next').addEventListener('click', () => changePhoto(1, true));
document.addEventListener('visibilitychange', restartSlideshow);
reducedMotion.addEventListener('change', restartSlideshow);
restartSlideshow();
