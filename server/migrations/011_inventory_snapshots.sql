-- Preserve audit/history when a product is hard-deleted (allowed only at zero
-- stock): movements and worklog materials keep snapshot columns, and their FK to
-- the product becomes nullable with ON DELETE SET NULL.

/* ----------------------------------------------------- inventory_movements */
ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS product_name TEXT;
ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS product_type TEXT;
ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS product_unit TEXT;

UPDATE inventory_movements m
   SET product_name = p.name,
       product_type = p.type,
       product_unit = p.unit
  FROM inventory_products p
 WHERE m.product_id = p.id AND m.product_name IS NULL;

UPDATE inventory_movements SET product_name = coalesce(product_name, '') WHERE product_name IS NULL;
UPDATE inventory_movements SET product_type = coalesce(product_type, '') WHERE product_type IS NULL;
UPDATE inventory_movements SET product_unit = coalesce(product_unit, '') WHERE product_unit IS NULL;

ALTER TABLE inventory_movements ALTER COLUMN product_name SET NOT NULL;
ALTER TABLE inventory_movements ALTER COLUMN product_type SET NOT NULL;
ALTER TABLE inventory_movements ALTER COLUMN product_unit SET NOT NULL;

ALTER TABLE inventory_movements DROP CONSTRAINT IF EXISTS inventory_movements_product_id_fkey;
ALTER TABLE inventory_movements ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE inventory_movements
  ADD CONSTRAINT inventory_movements_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES inventory_products(id) ON DELETE SET NULL;

/* -------------------------------------------------------- service_materials */
ALTER TABLE service_materials ADD COLUMN IF NOT EXISTS product_name TEXT;
ALTER TABLE service_materials ADD COLUMN IF NOT EXISTS product_type TEXT;
ALTER TABLE service_materials ADD COLUMN IF NOT EXISTS product_unit TEXT;

UPDATE service_materials sm
   SET product_name = p.name,
       product_type = p.type,
       product_unit = p.unit
  FROM inventory_products p
 WHERE sm.product_id = p.id AND sm.product_name IS NULL;

UPDATE service_materials SET product_name = coalesce(product_name, '') WHERE product_name IS NULL;
UPDATE service_materials SET product_type = coalesce(product_type, '') WHERE product_type IS NULL;
UPDATE service_materials SET product_unit = coalesce(product_unit, '') WHERE product_unit IS NULL;

ALTER TABLE service_materials ALTER COLUMN product_name SET NOT NULL;
ALTER TABLE service_materials ALTER COLUMN product_type SET NOT NULL;
ALTER TABLE service_materials ALTER COLUMN product_unit SET NOT NULL;

ALTER TABLE service_materials DROP CONSTRAINT IF EXISTS service_materials_product_id_fkey;
ALTER TABLE service_materials DROP CONSTRAINT IF EXISTS service_materials_movement_id_fkey;
ALTER TABLE service_materials ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE service_materials ALTER COLUMN movement_id DROP NOT NULL;
ALTER TABLE service_materials
  ADD CONSTRAINT service_materials_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES inventory_products(id) ON DELETE SET NULL;
ALTER TABLE service_materials
  ADD CONSTRAINT service_materials_movement_id_fkey
  FOREIGN KEY (movement_id) REFERENCES inventory_movements(id) ON DELETE SET NULL;
