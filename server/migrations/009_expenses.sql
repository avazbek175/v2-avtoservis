-- Expenses: supplier / master expenses tracked with the same ledger discipline as
-- debts (paid_amount only changes through payments), plus voidable payments.

CREATE TABLE IF NOT EXISTS expenses (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  supplier TEXT NOT NULL DEFAULT '',
  master_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount > 0),
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount NUMERIC(14,2) GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  currency TEXT NOT NULL DEFAULT 'UZS' CHECK (currency IN ('UZS', 'USD')),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partially_paid', 'paid')),
  expense_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT app_now(),
  updated_at TEXT NOT NULL DEFAULT app_now(),
  deleted_at TEXT,
  deleted_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT expenses_paid_within_total_check CHECK (paid_amount <= total_amount),
  CONSTRAINT expenses_status_amounts_check CHECK (
    (status = 'unpaid' AND paid_amount = 0) OR
    (status = 'partially_paid' AND paid_amount > 0 AND paid_amount < total_amount) OR
    (status = 'paid' AND paid_amount = total_amount)
  )
);
CREATE INDEX IF NOT EXISTS expenses_list_idx ON expenses (deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS expenses_status_idx ON expenses (status);
CREATE INDEX IF NOT EXISTS expenses_category_idx ON expenses (lower(category));
CREATE INDEX IF NOT EXISTS expenses_master_idx ON expenses (master_id);
CREATE INDEX IF NOT EXISTS expenses_supplier_idx ON expenses (lower(supplier));

CREATE TABLE IF NOT EXISTS expense_payments (
  id BIGSERIAL PRIMARY KEY,
  expense_id BIGINT NOT NULL REFERENCES expenses(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'UZS' CHECK (currency IN ('UZS', 'USD')),
  note TEXT NOT NULL DEFAULT '',
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT app_now(),
  voided_at TEXT,
  voided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS expense_payments_expense_idx ON expense_payments (expense_id, created_at);
CREATE INDEX IF NOT EXISTS expense_payments_created_idx ON expense_payments (created_at DESC);

CREATE TABLE IF NOT EXISTS expense_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  expense_id BIGINT NOT NULL,
  action TEXT NOT NULL,
  admin_id BIGINT,
  admin_username TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS expense_audit_expense_idx ON expense_audit_logs (expense_id, id DESC);
CREATE INDEX IF NOT EXISTS expense_audit_created_idx ON expense_audit_logs (created_at DESC);
