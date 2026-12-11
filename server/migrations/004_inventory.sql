CREATE TABLE IF NOT EXISTS inventory_products (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  brand TEXT,
  viscosity TEXT,
  unit TEXT NOT NULL,
  package_size TEXT,
  current_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (current_quantity >= 0),
  minimum_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (minimum_quantity >= 0),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL DEFAULT app_now(),
  updated_at TEXT NOT NULL DEFAULT app_now(),
  CONSTRAINT inventory_products_type_check CHECK (type IN ('oil', 'filter')),
  CONSTRAINT inventory_products_unit_check CHECK (unit IN ('liter', 'piece')),
  CONSTRAINT inventory_products_pair_check CHECK (
    (type = 'oil' AND unit = 'liter' AND viscosity IS NOT NULL AND btrim(viscosity) <> '') OR
    (type = 'filter' AND unit = 'piece' AND viscosity IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS inventory_products_type_idx ON inventory_products (type, name);
CREATE INDEX IF NOT EXISTS inventory_products_active_idx ON inventory_products (is_active);
CREATE INDEX IF NOT EXISTS inventory_products_low_stock_idx
  ON inventory_products (current_quantity, minimum_quantity) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES inventory_products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'consumption', 'adjustment')),
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity <> 0),
  before_quantity NUMERIC(14,3) NOT NULL,
  after_quantity NUMERIC(14,3) NOT NULL,
  reference_type TEXT,
  reference_id BIGINT,
  admin_id BIGINT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT app_now(),
  CONSTRAINT inventory_movements_balanced_check CHECK (after_quantity = before_quantity + quantity),
  CONSTRAINT inventory_movements_reference_check CHECK (
    (reference_type IS NULL AND reference_id IS NULL) OR
    (reference_type IS NOT NULL AND reference_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx ON inventory_movements (product_id, id DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_type_idx ON inventory_movements (movement_type, created_at DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_created_idx ON inventory_movements (created_at DESC);

CREATE TABLE IF NOT EXISTS service_materials (
  id BIGSERIAL PRIMARY KEY,
  work_log_id BIGINT NOT NULL REFERENCES work_logs(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES inventory_products(id) ON DELETE RESTRICT,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  movement_id BIGINT NOT NULL REFERENCES inventory_movements(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS service_materials_log_idx ON service_materials (work_log_id);
CREATE INDEX IF NOT EXISTS service_materials_product_idx ON service_materials (product_id);

CREATE TABLE IF NOT EXISTS inventory_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'stock_in', 'consumed', 'adjusted', 'archived', 'deleted')),
  admin_id BIGINT,
  admin_username TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS inventory_audit_product_idx ON inventory_audit_logs (product_id, id DESC);
CREATE INDEX IF NOT EXISTS inventory_audit_created_idx ON inventory_audit_logs (created_at DESC);
