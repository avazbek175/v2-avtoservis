-- Live service catalog pricing: structured amount + currency while keeping the
-- legacy free-text `price` column untouched for imported data.

ALTER TABLE services ADD COLUMN IF NOT EXISTS price_amount NUMERIC(14,2);
ALTER TABLE services ADD COLUMN IF NOT EXISTS price_currency TEXT;

ALTER TABLE services DROP CONSTRAINT IF EXISTS services_price_currency_check;
ALTER TABLE services DROP CONSTRAINT IF EXISTS services_price_pair_check;

ALTER TABLE services
  ADD CONSTRAINT services_price_pair_check CHECK (
    (price_amount IS NULL AND price_currency IS NULL) OR
    (price_amount IS NOT NULL AND price_currency IS NOT NULL)
  );
ALTER TABLE services
  ADD CONSTRAINT services_price_currency_check CHECK (price_currency IS NULL OR price_currency IN ('UZS', 'USD'));
