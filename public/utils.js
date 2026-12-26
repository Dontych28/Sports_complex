function searchSessions(sessions, searchText) {

    const search = searchText.trim().toLowerCase();

    return sessions.filter(function(session) {

        return session.section
            .toLowerCase()
            .includes(search);
    });
}


function filterSessions(sessions, section) {

    if (section === '') {
        return sessions;
    }

    return sessions.filter(function(session) {

        return session.section === section;
    });
}


function sortSessions(sessions, sortType) {

    const result = [...sessions];

    switch (sortType) {

        case 'priceAsc':

            result.sort(function(a, b) {
                return Number(a.price) - Number(b.price);
            });

            break;

        case 'priceDesc':

            result.sort(function(a, b) {
                return Number(b.price) - Number(a.price);
            });

            break;

        case 'dateAsc':

            result.sort(function(a, b) {
                return new Date(a.starts_at) - new Date(b.starts_at);
            });

            break;

        case 'dateDesc':

            result.sort(function(a, b) {
                return new Date(b.starts_at) - new Date(a.starts_at);
            });

            break;
    }

    return result;
}


function calculateCartTotal(cart) {

    let total = 0;

    for (const item of cart) {

        if (item.available) {

            total += Math.round(Number(item.price) * 100);
        }
    }

    return total / 100;
}


if (typeof module !== 'undefined' && module.exports) {

    module.exports = {
        searchSessions,
        filterSessions,
        sortSessions,
        calculateCartTotal
    };
}