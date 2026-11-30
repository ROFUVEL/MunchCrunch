BEGIN;

ALTER TABLE dishes ADD COLUMN IF NOT EXISTS image_url TEXT;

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

COMMIT;
