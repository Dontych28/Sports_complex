BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_active_hall_start
    ON sessions (hall_id, starts_at) WHERE is_active;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_active_trainer_start
    ON sessions (trainer_id, starts_at) WHERE is_active;

ALTER TABLE sessions
    DROP CONSTRAINT IF EXISTS sessions_hall_id_starts_at_key,
    DROP CONSTRAINT IF EXISTS sessions_trainer_id_starts_at_key;

COMMIT;
