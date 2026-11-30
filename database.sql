-- PostgreSQL. Run against a NEW, empty database.
-- This script does not drop existing tables or data. Sessions store token hashes.
BEGIN;

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) NOT NULL UNIQUE,
    email VARCHAR(254),
    role VARCHAR(20) NOT NULL DEFAULT 'client' CHECK (role = 'client'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE branches (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    address TEXT NOT NULL,
    working_hours VARCHAR(100) NOT NULL
);

CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE dishes (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    category_id INTEGER NOT NULL REFERENCES categories(id),
    image_url TEXT
);

CREATE TABLE branch_dishes (
    branch_id INTEGER NOT NULL REFERENCES branches(id),
    dish_id INTEGER NOT NULL REFERENCES dishes(id),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    price_override NUMERIC(10, 2) CHECK (price_override >= 0),
    PRIMARY KEY (branch_id, dish_id)
);

CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    branch_id INTEGER NOT NULL REFERENCES branches(id),
    total_price NUMERIC(10, 2) NOT NULL CHECK (total_price >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'created'
        CHECK (status IN ('created', 'cooking', 'ready', 'issued', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    dish_id INTEGER NOT NULL REFERENCES dishes(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0)
);

CREATE TABLE auth_codes (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) NOT NULL REFERENCES users(phone),
    code VARCHAR(4) NOT NULL CHECK (code ~ '^[0-9]{4}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX sessions_expires_idx ON sessions(expires_at);

CREATE INDEX orders_user_created_idx ON orders(user_id, created_at DESC);
CREATE INDEX order_items_order_idx ON order_items(order_id);
CREATE INDEX auth_codes_phone_created_idx ON auth_codes(phone, created_at DESC);

INSERT INTO users (phone) VALUES
    ('79999999999'),
    ('78888888888'),
    ('78908908989');

INSERT INTO branches (name, address, working_hours) VALUES
    ('MunchCrunch — Центр', 'Красноярск, проспект Мира, 10', 'Ежедневно 10:00–22:00'),
    ('MunchCrunch — Взлётка', 'Красноярск, улица Весны, 5', 'Ежедневно 09:00–23:00'),
    ('MunchCrunch — Академгородок', 'Красноярск, Академгородок, 15', 'Ежедневно 11:00–21:00');

INSERT INTO categories (name) VALUES
    ('Шашлык и люля-кебаб'), ('Гарниры и закуски'), ('Соусы и хлеб'), ('Напитки');

INSERT INTO dishes (name, description, price, category_id) VALUES
    ('Шашлык из свиной шеи', 'Свиная шея на углях с маринованным луком и зеленью, 200 г.', 390, 1),
    ('Шашлык из куриного бедра', 'Куриное бедро без кости на углях с маринованным луком, 200 г.', 320, 1),
    ('Шашлык из баранины', 'Баранина на углях с маринованным луком и зеленью, 200 г.', 550, 1),
    ('Люля-кебаб из говядины', 'Рубленая говядина со специями на шампуре, с луком и зеленью, 180 г.', 380, 1),
    ('Картофель на мангале', 'Картофель, запечённый на углях с маслом и специями, 180 г.', 160, 2),
    ('Овощи на мангале', 'Баклажан, кабачок, сладкий перец и томат на углях, 200 г.', 250, 2),
    ('Овощной салат', 'Свежие томаты, огурцы, красный лук и зелень с растительным маслом, 180 г.', 190, 2),
    ('Соус шашлычный', 'Томатный соус с чесноком, зеленью и специями, 50 г.', 60, 3),
    ('Соус чесночный', 'Сметанный соус с чесноком и укропом, 50 г.', 60, 3),
    ('Лаваш', 'Тонкий пшеничный лаваш, 60 г.', 50, 3),
    ('Морс брусничный', 'Ягодный морс из брусники, 400 мл.', 130, 4),
    ('Лимонад тархун', 'Освежающий лимонад с ароматом эстрагона, 400 мл.', 150, 4);

-- Keep any image paths that have already been configured.
UPDATE dishes AS d
SET image_url = images.image_url
FROM (VALUES
    ('Шашлык из свиной шеи', '/images/products/pork-shashlik.jpg'),
    ('Шашлык из куриного бедра', '/images/products/chicken-shashlik.jpg'),
    ('Шашлык из баранины', '/images/products/lamb-shashlik.jpg'),
    ('Люля-кебаб из говядины', '/images/products/beef-kebab.jpg'),
    ('Картофель на мангале', '/images/products/grilled-potatoes.jpg'),
    ('Овощи на мангале', '/images/products/grilled-vegetables.jpg'),
    ('Овощной салат', '/images/products/vegetable-salad.jpg'),
    ('Соус шашлычный', '/images/products/shashlik-sauce.jpg'),
    ('Соус чесночный', '/images/products/garlic-sauce.jpg'),
    ('Лаваш', '/images/products/lavash.jpg'),
    ('Морс брусничный', '/images/products/lingonberry-mors.jpg'),
    ('Лимонад тархун', '/images/products/tarragon-lemonade.jpg')
) AS images(name, image_url)
WHERE d.name = images.name
  AND (d.image_url IS NULL OR BTRIM(d.image_url) = '');

-- Seed branches use base prices; price_override can set a branch-specific price.
INSERT INTO branch_dishes (branch_id, dish_id, is_available)
SELECT b.id, d.id,
       NOT ((b.id = 2 AND d.id = 10) OR (b.id = 3 AND d.id IN (6, 12)))
FROM branches b CROSS JOIN dishes d;

INSERT INTO orders (user_id, branch_id, total_price, status, created_at, updated_at) VALUES
    (1, 1, 740, 'created', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes'),
    (1, 2, 540, 'cooking', NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '15 minutes'),
    (1, 1, 850, 'ready', NOW() - INTERVAL '40 minutes', NOW() - INTERVAL '5 minutes'),
    (1, 3, 740, 'issued', NOW() - INTERVAL '1 day', NOW() - INTERVAL '23 hours'),
    (1, 1, 390, 'cancelled', NOW() - INTERVAL '2 days', NOW() - INTERVAL '47 hours'),
    (2, 2, 950, 'issued', NOW() - INTERVAL '3 hours', NOW() - INTERVAL '2 hours');

INSERT INTO order_items (order_id, dish_id, quantity, price) VALUES
    (1, 1, 1, 390), (1, 5, 1, 160), (1, 8, 1, 60), (1, 11, 1, 130),
    (2, 2, 1, 320), (2, 5, 1, 160), (2, 9, 1, 60),
    (3, 3, 1, 550), (3, 6, 1, 250), (3, 10, 1, 50),
    (4, 4, 1, 380), (4, 7, 1, 190), (4, 8, 1, 60), (4, 10, 1, 50), (4, 9, 1, 60),
    (5, 1, 1, 390),
    (6, 4, 2, 380), (6, 8, 1, 60), (6, 11, 1, 130);

-- Codes are generated by POST /api/login; no expiring seed codes are needed.
-- Fail the entire transaction if a seeded order total is inconsistent.
DO $$
BEGIN
    IF EXISTS (
        SELECT o.id FROM orders o
        LEFT JOIN order_items i ON i.order_id = o.id
        GROUP BY o.id, o.total_price
        HAVING o.total_price <> COALESCE(SUM(i.quantity * i.price), 0)
    ) THEN
        RAISE EXCEPTION 'Order totals do not match order items';
    END IF;
END;
$$;

COMMIT;
