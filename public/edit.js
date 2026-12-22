// Общая форма добавления и редактирования занятия
const editDialog = document.getElementById('editDialog');
const editForm = document.getElementById('editForm');
const editHeading = document.getElementById('editHeading');

const editSection = document.getElementById('editSection');
const editTrainer = document.getElementById('editTrainer');
const editHall = document.getElementById('editHall');
const editDate = document.getElementById('editDate');
const editTime = document.getElementById('editTime');
const editPrice = document.getElementById('editPrice');
const editCapacity = document.getElementById('editCapacity');

const editMessage = document.getElementById('editMessage');
const catalogMessage = document.getElementById('catalogMessage');
const saveButton = document.getElementById('saveButton');
const cancelButton = document.getElementById('cancelButton');

let editingSessionId = null;

const deleteDialog = document.getElementById('deleteDialog');
const deleteMessage = document.getElementById('deleteMessage');
const confirmDelete = document.getElementById('confirmDelete');
const keepSession = document.getElementById('keepSession');

function openDeleteDialog(session) {
    if (currentUser?.role !== 'admin' || deleteDialog.open) return;

    const when = new Date(session.starts_at).toLocaleString('ru-RU', {
        timeZone: 'Europe/Moscow', dateStyle: 'long', timeStyle: 'short'
    });
    document.getElementById('deleteDetails').textContent =
        session.section + ' · ' + when + ' МСК · ' + session.hall + ' · ' + session.trainer;
    deleteDialog.dataset.targetId = session.id;
    deleteMessage.textContent = '';
    catalogMessage.textContent = '';
    deleteDialog.showModal();
}

keepSession.addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('cancel', event => {
    if (confirmDelete.disabled) event.preventDefault();
});

confirmDelete.addEventListener('click', async () => {
    if (confirmDelete.disabled || currentUser?.role !== 'admin') return;

    const id = Number(deleteDialog.dataset.targetId);
    keepSession.disabled = confirmDelete.disabled = true;
    deleteMessage.textContent = '';
    try {
        const response = await fetch('/api/sessions/' + id, { method: 'DELETE' });
        const data = await response.json();
        if (response.status === 401 || response.status === 403) {
            deleteDialog.close();
            showSessionError(response.status, data.error);
            return;
        }
        if (!response.ok && response.status !== 404) {
            deleteMessage.textContent = data.error;
            return;
        }

        sessions = sessions.filter(item => item.id !== id);
        createFilter();
        updateCatalog();
        deleteDialog.close();
        catalogMessage.className = response.ok ? 'success' : 'error';
        catalogMessage.textContent = response.ok ? data.message : data.error;
        catalogMessage.scrollIntoView({ block: 'center' });
    } catch (error) {
        deleteMessage.textContent = 'Не удалось проверить результат. Обновите расписание.';
    } finally {
        keepSession.disabled = confirmDelete.disabled = false;
    }
});

function fillOptions(select, rows, selectedId, placeholder) {
    select.replaceChildren(new Option(placeholder, ''));

    for (const row of rows) {
        select.add(new Option(row.name ?? row.full_name, row.id));
    }

    select.value = selectedId ?? '';
}

// Время на форме и в каталоге всегда московское.
function fillSessionTime(startsAt) {
    const formatter = new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Europe/Moscow',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    });

    const values = {};
    for (const part of formatter.formatToParts(new Date(startsAt))) {
        values[part.type] = part.value;
    }

    editDate.value = values.year + '-' + values.month + '-' + values.day;
    editTime.value = values.hour + ':' + values.minute;
}

function showSessionError(status, error) {
    if (status === 401 || status === 403) {
        editDialog.close();
        displayUser(null);
        catalogMessage.textContent = status === 401
            ? 'Сессия истекла. Войдите в аккаунт повторно'
            : 'Для изменения расписания нужны права администратора';
        catalogMessage.className = 'error';
        return;
    }

    editMessage.textContent = error;
}

async function openEditDialog(session = null) {
    if (currentUser?.role !== 'admin' || editDialog.open) {
        return;
    }

    editingSessionId = session?.id ?? null;
    editForm.reset();
    editMessage.textContent = '';
    catalogMessage.textContent = '';
    editHeading.textContent = session ? 'Редактирование занятия' : 'Новое занятие';

    // Секцию и тренера выбирают при создании занятия.
    editSection.disabled = Boolean(session);
    editTrainer.disabled = Boolean(session);
    editSection.replaceChildren();
    editTrainer.replaceChildren();
    editHall.replaceChildren();

    if (session) {
        fillSessionTime(session.starts_at);
        editPrice.value = session.price;
        editCapacity.value = session.capacity;
    }

    saveButton.disabled = true;
    saveButton.textContent = 'Загрузка…';
    editDialog.showModal();

    // Закрытие формы отменяет загрузку справочников для этой карточки.
    const controller = new AbortController();
    editDialog.addEventListener('close', () => controller.abort(), { once: true });

    try {
        const response = await fetch('/api/session-options', { signal: controller.signal });
        const data = await response.json();

        if (!response.ok) {
            showSessionError(response.status, data.error);
            return;
        }

        fillOptions(editSection, data.sections, session?.section_id, 'Выберите секцию');
        fillOptions(editTrainer, data.trainers, session?.trainer_id, 'Выберите тренера');
        fillOptions(editHall, data.halls, session?.hall_id, 'Выберите зал');
        saveButton.disabled = false;
    }
    catch (error) {
        if (!controller.signal.aborted) {
            editMessage.textContent = 'Не удалось загрузить список секций, тренеров и залов. Откройте форму ещё раз.';
        }
    }
    finally {
        if (!controller.signal.aborted) {
            saveButton.textContent = session ? 'Сохранить' : 'Добавить';
        }
    }
}

document.getElementById('addSessionButton').addEventListener('click', () => openEditDialog());
cancelButton.addEventListener('click', () => editDialog.close());

editDialog.addEventListener('cancel', event => {
    if (cancelButton.disabled) {
        event.preventDefault();
    }
});

function showSavedSession(data) {
    // Сбрасываем только те условия поиска, которые скрывают новое занятие.
    const saved = sessions.find(session => session.id === data.id);
    const selector = '[data-session-id="' + data.id + '"]';
    let card = catalog.querySelector(selector);
    if (saved && !card) {
        if (!searchSessions([saved], searchInput.value).length) {
            searchInput.value = '';
        }
        if (filterSelect.value !== saved.section) {
            filterSelect.value = '';
        }
        updateCatalog();
        card = catalog.querySelector(selector);
    }

    if (!card) {
        catalogMessage.textContent = data.message;
        catalogMessage.className = 'success';
        return;
    }

    const notice = document.createElement('p');
    notice.className = 'success';
    notice.setAttribute('role', 'status');
    notice.textContent = data.message;
    card.querySelector('.card-body').appendChild(notice);
    card.scrollIntoView({ block: 'center' });
}

editForm.addEventListener('submit', async event => {
    event.preventDefault();

    if (saveButton.disabled || currentUser?.role !== 'admin') {
        return;
    }

    const creating = editingSessionId === null;
    const values = {
        hallId: Number(editHall.value),
        startsAt: editDate.value + 'T' + editTime.value + ':00+03:00',
        price: editPrice.valueAsNumber,
        capacity: editCapacity.valueAsNumber
    };

    if (creating) {
        values.sectionId = Number(editSection.value);
        values.trainerId = Number(editTrainer.value);
    }

    editMessage.textContent = '';
    saveButton.disabled = true;
    cancelButton.disabled = true;

    try {
        const url = creating ? '/api/sessions' : '/api/sessions/' + editingSessionId;
        const response = await fetch(url, {
            method: creating ? 'POST' : 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(values)
        });
        const data = await response.json();

        if (!response.ok) {
            showSessionError(response.status, data.error);
            return;
        }

        const loaded = await loadSessions();
        editDialog.close();

        if (loaded) {
            showSavedSession(data);
        }
        else {
            catalogMessage.textContent = 'Изменения сохранены. Обновите страницу для загрузки данных';
            catalogMessage.className = 'error';
        }
    }
    catch (error) {
        editMessage.textContent = 'Ошибка соединения с сервером';
        console.error(error);
    }
    finally {
        saveButton.disabled = false;
        cancelButton.disabled = false;
    }
});
