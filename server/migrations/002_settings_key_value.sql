-- v1 started with a wide settings row and later moved to key/value.
-- Fresh installs already have the final shape; legacy databases are migrated
-- without deleting data (the old table is renamed to settings_legacy_backup).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'settings'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'settings' AND column_name = 'key'
  ) THEN
    ALTER TABLE settings RENAME TO settings_legacy_backup;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '{}'
);

-- If a legacy wide row exists, preserve the JSON blob under a legacy key.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'settings_legacy_backup'
  ) THEN
    INSERT INTO settings (key, value)
    SELECT 'legacy', to_jsonb(row_to_json(t))::text
      FROM settings_legacy_backup t
     LIMIT 1
    ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;
