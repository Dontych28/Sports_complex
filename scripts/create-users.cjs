// Подключаем библиотеку для работы с PostgreSQL
const { Pool } = require('pg');

// Подключаем библиотеку для хеширования паролей
const bcrypt = require('bcryptjs');

// Создаём подключение к базе данных
const pool = new Pool({
    connectionTimeoutMillis: 3000
});

// Массив тестовых пользователей
const users = [
    {
        fullName: 'Иван Иванов',
        email: 'client@example.com',
        password: 'Client123!',
        role: 'customer'
    },
    {
        fullName: 'Анна Петрова',
        email: 'manager@example.com',
        password: 'Manager123!',
        role: 'manager'
    },
    {
        fullName: 'Алексей Смирнов',
        email: 'admin@example.com',
        password: 'Admin123!',
        role: 'admin'
    }
];


// Функция создания пользователей
async function createUsers() {

    const client = await pool.connect();

    try {
        // Начинаем транзакцию
        await client.query('BEGIN');

        // Перебираем всех пользователей
        for (const user of users) {

            // Получаем идентификатор роли
            const roleResult = await client.query(
                'SELECT id FROM roles WHERE code = $1',
                [user.role]
            );

            // Проверяем существование роли
            if (roleResult.rows.length === 0) {
                throw new Error('Роль не найдена: ' + user.role);
            }

            const roleId = roleResult.rows[0].id;

            // Хешируем пароль
            const passwordHash = await bcrypt.hash(
                user.password,
                12
            );

            // Добавляем пользователя в базу данных
            const result = await client.query(
                `INSERT INTO users
                    (role_id, full_name, email, password_hash)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (email) DO NOTHING
                 RETURNING id`,
                [
                    roleId,
                    user.fullName,
                    user.email,
                    passwordHash
                ]
            );

            // Проверяем результат добавления
            if (result.rowCount === 1) {
                console.log('Добавлен пользователь:', user.email);
            }
            else {
                console.log('Уже существует:', user.email);
            }
        }

        // Сохраняем изменения
        await client.query('COMMIT');

        console.log('Создание пользователей завершено');
    }
    catch (error) {
        // Отменяем изменения при ошибке
        await client.query('ROLLBACK');

        throw error;
    }
    finally {
        // Освобождаем подключение
        client.release();
    }
}


// Запускаем создание пользователей
createUsers()
    .catch(function(error) {
        console.error('Ошибка:', error.message);
        process.exitCode = 1;
    })
    .finally(function() {
        pool.end();
    });