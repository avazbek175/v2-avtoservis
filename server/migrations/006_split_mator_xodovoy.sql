-- Retire the combined "Mator xodovoy" service and provide split defaults
-- for legacy databases. Fresh databases are seeded after migrations and get
-- the six default services (Mator, Xodovoy, ...) from db seed.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM services) THEN
    UPDATE services SET is_active = FALSE WHERE lower(name) = lower('Mator xodovoy');

    IF NOT EXISTS (SELECT 1 FROM services WHERE lower(name) = lower('Mator')) THEN
      INSERT INTO services (name, description, benefits, icon, price, sort_order, is_active)
      VALUES ('Mator', 'Dvigatel diagnostikasi va ta''mirlash.', '["Aniq diagnostika","Kafolatli ta''mir"]',
              'engine', 'Kelishilgan narxda', 1, TRUE);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM services WHERE lower(name) = lower('Xodovoy')) THEN
      INSERT INTO services (name, description, benefits, icon, price, sort_order, is_active)
      VALUES ('Xodovoy', 'Yurish qismini tekshirish va ta''mirlash.', '["To''liq tekshiruv","Original ehtiyot qismlar"]',
              'suspension', 'Kelishilgan narxda', 2, TRUE);
    END IF;
  END IF;
END $$;
