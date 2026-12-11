-- Convert money columns to NUMERIC(14,2) and attach an explicit currency.
-- No conversion between UZS and USD is ever performed: currency is metadata.

/* ----------------------------------------------------------------- debts */
ALTER TABLE debts DROP CONSTRAINT IF EXISTS debts_paid_within_debt_check;
ALTER TABLE debts DROP CONSTRAINT IF EXISTS debts_status_amounts_check;

-- Generated column depends on the money columns, so drop it before retyping.
ALTER TABLE debts DROP COLUMN IF EXISTS remaining_amount;

ALTER TABLE debts ALTER COLUMN debt_amount TYPE NUMERIC(14,2) USING debt_amount::numeric;
ALTER TABLE debts ALTER COLUMN paid_amount TYPE NUMERIC(14,2) USING paid_amount::numeric;

ALTER TABLE debts ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'UZS';

ALTER TABLE debts
  ADD COLUMN remaining_amount NUMERIC(14,2) GENERATED ALWAYS AS (debt_amount - paid_amount) STORED;

ALTER TABLE debts ADD CONSTRAINT debts_paid_within_debt_check CHECK (paid_amount <= debt_amount);
ALTER TABLE debts ADD CONSTRAINT debts_status_amounts_check CHECK (
  (status = 'unpaid' AND paid_amount = 0) OR
  (status = 'partially_paid' AND paid_amount > 0 AND paid_amount < debt_amount) OR
  (status = 'paid' AND paid_amount = debt_amount)
);

ALTER TABLE debts DROP CONSTRAINT IF EXISTS debts_currency_check;
ALTER TABLE debts ADD CONSTRAINT debts_currency_check CHECK (currency IN ('UZS', 'USD'));

/* --------------------------------------------------------- debt_payments */
ALTER TABLE debt_payments ALTER COLUMN amount TYPE NUMERIC(14,2) USING amount::numeric;
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'UZS';
ALTER TABLE debt_payments DROP CONSTRAINT IF EXISTS debt_payments_currency_check;
ALTER TABLE debt_payments ADD CONSTRAINT debt_payments_currency_check CHECK (currency IN ('UZS', 'USD'));

-- Legacy payments inherit the currency of their parent debt.
UPDATE debt_payments p
   SET currency = d.currency
  FROM debts d
 WHERE p.debt_id = d.id AND p.currency = 'UZS' AND d.currency <> 'UZS';

/* ------------------------------------------------------------ work_logs */
ALTER TABLE work_logs ALTER COLUMN price TYPE NUMERIC(14,2) USING price::numeric;
ALTER TABLE work_logs ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'UZS';
ALTER TABLE work_logs DROP CONSTRAINT IF EXISTS work_logs_currency_check;
ALTER TABLE work_logs ADD CONSTRAINT work_logs_currency_check CHECK (currency IN ('UZS', 'USD'));
