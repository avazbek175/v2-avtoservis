-- AvtoServis v2 initial schema (schema-compatible with v1 001).
CREATE OR REPLACE FUNCTION app_now() RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS')
$$;

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'master')),
  permissions TEXT NOT NULL DEFAULT '[]',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username));

CREATE TABLE IF NOT EXISTS master_applications (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  specialty TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  created_at TEXT NOT NULL DEFAULT app_now(),
  reviewed_at TEXT,
  reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS master_applications_pending_username_idx
  ON master_applications (lower(username)) WHERE status IN ('pending', 'approved');
CREATE UNIQUE INDEX IF NOT EXISTS master_applications_pending_email_idx
  ON master_applications (lower(email)) WHERE status IN ('pending', 'approved') AND email IS NOT NULL;
CREATE INDEX IF NOT EXISTS master_applications_status_idx ON master_applications (status, created_at DESC);

CREATE TABLE IF NOT EXISTS services (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  benefits TEXT,
  image TEXT,
  icon TEXT,
  price TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS services_active_sort_idx ON services (is_active, sort_order);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS media (
  id BIGSERIAL PRIMARY KEY,
  filename TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size BIGINT NOT NULL DEFAULT 0,
  object_key TEXT,
  created_at TEXT NOT NULL DEFAULT app_now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_id TEXT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT app_now(),
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS work_logs (
  id BIGSERIAL PRIMARY KEY,
  master_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  customer_name TEXT,
  customer_phone TEXT,
  car_make TEXT,
  car_model TEXT,
  car_plate TEXT,
  car_year TEXT,
  service_type TEXT NOT NULL DEFAULT '',
  description TEXT,
  start_date TEXT,
  end_date TEXT,
  price REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Jarayonda' CHECK (status IN ('Jarayonda', 'Tugallangan')),
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT app_now(),
  updated_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS work_logs_master_idx ON work_logs (master_id, created_at DESC);
CREATE INDEX IF NOT EXISTS work_logs_status_idx ON work_logs (status);
CREATE INDEX IF NOT EXISTS work_logs_service_idx ON work_logs (service_type);
CREATE INDEX IF NOT EXISTS work_logs_public_idx ON work_logs (is_public, status);

CREATE TABLE IF NOT EXISTS work_log_images (
  id BIGSERIAL PRIMARY KEY,
  work_log_id BIGINT NOT NULL REFERENCES work_logs(id) ON DELETE CASCADE,
  image_path TEXT NOT NULL,
  original_filename TEXT,
  object_key TEXT,
  created_at TEXT NOT NULL DEFAULT app_now()
);
CREATE INDEX IF NOT EXISTS work_log_images_log_idx ON work_log_images (work_log_id);
