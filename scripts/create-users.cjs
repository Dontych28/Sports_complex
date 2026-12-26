const { Pool } = require('pg');

const bcrypt = require('bcryptjs');

const pool = new Pool({
    connectionTimeoutMillis: 3000
});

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


async function createUsers() {

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        for (const user of users) {

            const roleResult = await client.query(
                'SELECT id FROM roles WHERE code = $1',
                [user.role]
            );

            if (roleResult.rows.length === 0) {
                throw new Error('Роль не найдена: ' + user.role);
            }

            const roleId = roleResult.rows[0].id;

            const passwordHash = await bcrypt.hash(
                user.password,
                12
            );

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

            if (result.rowCount === 1) {
                console.log('Добавлен пользователь:', user.email);
            }
            else {
                console.log('Уже существует:', user.email);
            }
        }

        await client.query('COMMIT');

        console.log('Создание пользователей завершено');
    }
    catch (error) {
        await client.query('ROLLBACK');

        throw error;
    }
    finally {
        client.release();
    }
}


createUsers()
    .catch(function(error) {
        console.error('Ошибка:', error.message);
        process.exitCode = 1;
    })
    .finally(function() {
        pool.end();
    });