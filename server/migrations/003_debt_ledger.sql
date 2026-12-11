CREATE TABLE IF NOT EXISTS debts (
  id BIGSERIAL PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT,
  service TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  debt_amount BIGINT NOT NULL CHECK (debt_amount > 0),
  paid_amount BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount BIGINT GENERATED ALWAYS AS (debt_amount - paid_amount) STORED,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'paid')),
  created_at TEXT NOT NULL DEFAULT app_now(),
  updated_at TEXT NOT NULL DEFAULT app_now(),
  deleted_at TEXT,
  deleted_by BIGINT,
  CONSTRAINT debts_paid_within_debt_check CHECK (paid_amount <= debt_amount),
  CONSTRAINT debts_status_amounts_check CHECK (
    (status = 'unpaid' AND paid_amount = 0) OR
    (status = 'partially_paid' AND paid_amount > 0 AND paid_amount < debt_amount) OR
    (status = 'paid' AND paid_amount = debt_amount)
  )
);
CREATE INDEX IF NOT EXISTS debts_list_idx ON debts (deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS debts_status_idx ON debts (status);
CREATE INDEX IF NOT EXISTS debts_phone_idx ON debts (phone);
CREATE INDEX IF NOT EXISTS debts_name_idx ON debts (lower(customer_name));
CREATE INDEX IF NOT EXISTS debts_service_idx ON debts (lower(service));
CREATE INDEX IF NOT EXISTS debts_remaining_idx ON debts (remaining_amount);

CREATE TABLE IF NOT EXISTS debt_payments (
  id BIGSERIAL PRIMARY KEY,
  debt_id BIGINT NOT NULL REFERENCES debts(id) ON DELETE RESTRICT,
  amount BIGINT NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  created_by BIGINT,
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS debt_payments_debt_idx ON debt_payments (debt_id, created_at);
CREATE INDEX IF NOT EXISTS debt_payments_created_idx ON debt_payments (created_at DESC);

CREATE TABLE IF NOT EXISTS debt_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  debt_id BIGINT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated', 'payment_added', 'marked_paid', 'archived', 'purged')),
  admin_id BIGINT,
  admin_username TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS debt_audit_debt_idx ON debt_audit_logs (debt_id, id DESC);
CREATE INDEX IF NOT EXISTS debt_audit_created_idx ON debt_audit_logs (created_at DESC);
