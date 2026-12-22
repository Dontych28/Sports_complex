// Поиск занятий по названию
function searchSessions(sessions, searchText) {

    // Удаляем пробелы и приводим текст к нижнему регистру
    const search = searchText.trim().toLowerCase();

    // Возвращаем подходящие занятия
    return sessions.filter(function(session) {

        return session.section
            .toLowerCase()
            .includes(search);
    });
}


// Фильтрация занятий по секции
function filterSessions(sessions, section) {

    // Если секция не выбрана, возвращаем все занятия
    if (section === '') {
        return sessions;
    }

    return sessions.filter(function(session) {

        return session.section === section;
    });
}


// Сортировка занятий
function sortSessions(sessions, sortType) {

    // Создаём копию массива
    const result = [...sessions];

    switch (sortType) {

        // По возрастанию цены
        case 'priceAsc':

            result.sort(function(a, b) {
                return Number(a.price) - Number(b.price);
            });

            break;

        // По убыванию цены
        case 'priceDesc':

            result.sort(function(a, b) {
                return Number(b.price) - Number(a.price);
            });

            break;

        // По возрастанию даты
        case 'dateAsc':

            result.sort(function(a, b) {
                return new Date(a.starts_at) - new Date(b.starts_at);
            });

            break;

        // По убыванию даты
        case 'dateDesc':

            result.sort(function(a, b) {
                return new Date(b.starts_at) - new Date(a.starts_at);
            });

            break;
    }

    return result;
}


// Расчёт общей стоимости корзины
function calculateCartTotal(cart) {

    let total = 0;

    // Перебираем занятия в корзине
    for (const item of cart) {

        // Учитываем только доступные занятия
        if (item.available) {

            // Считаем стоимость в копейках
            total += Math.round(Number(item.price) * 100);
        }
    }

    // Возвращаем стоимость в рублях
    return total / 100;
}


// Экспорт функций для тестирования в Node.js
if (typeof module !== 'undefined' && module.exports) {

    module.exports = {
        searchSessions,
        filterSessions,
        sortSessions,
        calculateCartTotal
    };
}