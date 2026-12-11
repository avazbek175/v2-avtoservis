ALTER TABLE inventory_products
  ADD COLUMN IF NOT EXISTS markup_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE inventory_products DROP CONSTRAINT IF EXISTS inventory_products_markup_check;
ALTER TABLE inventory_products ADD CONSTRAINT inventory_products_markup_check CHECK (markup_amount >= 0);
