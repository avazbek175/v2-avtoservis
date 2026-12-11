-- Inventory: support spare parts ("part"), multiple units, currency, articul and
-- compatible car metadata. 004 only knew oil/filter with liter/piece.

ALTER TABLE inventory_products ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'UZS';
ALTER TABLE inventory_products ADD COLUMN IF NOT EXISTS articul TEXT;
ALTER TABLE inventory_products ADD COLUMN IF NOT EXISTS compatible_car TEXT;

ALTER TABLE inventory_products DROP CONSTRAINT IF EXISTS inventory_products_type_check;
ALTER TABLE inventory_products DROP CONSTRAINT IF EXISTS inventory_products_unit_check;
ALTER TABLE inventory_products DROP CONSTRAINT IF EXISTS inventory_products_pair_check;
ALTER TABLE inventory_products DROP CONSTRAINT IF EXISTS inventory_products_currency_check;

ALTER TABLE inventory_products
  ADD CONSTRAINT inventory_products_type_check CHECK (type IN ('oil', 'filter', 'part'));
ALTER TABLE inventory_products
  ADD CONSTRAINT inventory_products_unit_check CHECK (unit IN ('liter', 'piece', 'set', 'pair', 'other'));
ALTER TABLE inventory_products
  ADD CONSTRAINT inventory_products_currency_check CHECK (currency IN ('UZS', 'USD'));
ALTER TABLE inventory_products
  ADD CONSTRAINT inventory_products_pair_check CHECK (
    (type = 'oil' AND unit = 'liter' AND viscosity IS NOT NULL AND btrim(viscosity) <> '') OR
    (type = 'filter' AND unit = 'piece' AND viscosity IS NULL) OR
    (type = 'part' AND unit IN ('piece', 'set', 'pair', 'other') AND viscosity IS NULL)
  );

CREATE INDEX IF NOT EXISTS inventory_products_articul_idx ON inventory_products (lower(articul));
