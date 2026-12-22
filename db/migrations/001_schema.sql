BEGIN;

CREATE TABLE roles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code IN ('customer', 'manager', 'admin'))
);
INSERT INTO roles (code) VALUES ('customer'), ('manager'), ('admin');

CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id integer NOT NULL REFERENCES roles(id),
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  password_hash text
);
COMMENT ON COLUMN users.password_hash IS 'NULL means the imported account cannot sign in until a password is set.';

CREATE TABLE categories (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE sections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id integer NOT NULL REFERENCES categories(id),
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT ''
);
CREATE TABLE trainers (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name text NOT NULL
);
CREATE TABLE halls (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE sessions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section_id integer NOT NULL REFERENCES sections(id),
  trainer_id integer NOT NULL REFERENCES trainers(id),
  hall_id integer NOT NULL REFERENCES halls(id),
  starts_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (hall_id, starts_at),
  UNIQUE (trainer_id, starts_at)
);
CREATE INDEX sessions_starts_at_idx ON sessions (starts_at);

CREATE TABLE cart_items (
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  session_id integer REFERENCES sessions(id),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, session_id)
);
CREATE TABLE orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  legacy_number text UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_user_id_idx ON orders (user_id);
CREATE TABLE order_items (
  order_id integer REFERENCES orders(id) ON DELETE CASCADE,
  session_id integer REFERENCES sessions(id),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (order_id, session_id)
);
CREATE INDEX order_items_session_id_idx ON order_items (session_id);

COMMIT;
