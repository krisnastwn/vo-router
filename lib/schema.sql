CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform_accounts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  key_enc text NOT NULL,
  limits jsonb NOT NULL,
  safety double precision NOT NULL,
  reset_day integer NOT NULL,
  commercial boolean NOT NULL,
  key_status text NOT NULL DEFAULT 'ok',
  PRIMARY KEY (user_id, platform)
);
CREATE TABLE IF NOT EXISTS quota_usage (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  bucket text NOT NULL,
  period_start text NOT NULL,
  used bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, platform, bucket, period_start)
);
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  lang text NOT NULL,
  voices jsonb NOT NULL,
  UNIQUE (user_id, name)
);
CREATE TABLE IF NOT EXISTS generations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  voice_id text NOT NULL,
  units integer NOT NULL,
  skips jsonb NOT NULL,
  audio bytea,
  created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts (
  id uuid PRIMARY KEY,
  bucket text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_attempts_bucket ON auth_attempts (bucket, at);
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE quota_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_attempts ENABLE ROW LEVEL SECURITY;
-- Several accounts per platform. Slot 1 is the key that existed before this change.
ALTER TABLE platform_accounts ADD COLUMN IF NOT EXISTS slot integer NOT NULL DEFAULT 1;
ALTER TABLE platform_accounts ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'Account 1';
ALTER TABLE platform_accounts ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS platform_accounts_slot ON platform_accounts (user_id, platform, slot);
ALTER TABLE platform_accounts DROP CONSTRAINT IF EXISTS platform_accounts_pkey;
ALTER TABLE quota_usage ADD COLUMN IF NOT EXISTS slot integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS quota_usage_slot ON quota_usage (user_id, platform, slot, bucket, period_start);
ALTER TABLE quota_usage DROP CONSTRAINT IF EXISTS quota_usage_pkey;
ALTER TABLE generations ADD COLUMN IF NOT EXISTS account text;
-- Standard and WaveNet share one quota. Seeds it from the per-model counts and does nothing once it exists.
INSERT INTO quota_usage (user_id, platform, slot, bucket, period_start, used)
SELECT user_id, platform, slot, 'standard_wavenet', period_start, sum(used) FROM quota_usage
WHERE platform = 'google' AND bucket IN ('standard', 'wavenet') GROUP BY user_id, platform, slot, period_start
ON CONFLICT DO NOTHING;
-- Platforms the user added: any service with OpenAI's speech API.
CREATE TABLE IF NOT EXISTS custom_providers (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL,
  base_url text NOT NULL,
  model text NOT NULL,
  voices jsonb NOT NULL,
  max_chars integer NOT NULL,
  PRIMARY KEY (user_id, id)
);
ALTER TABLE custom_providers ENABLE ROW LEVEL SECURITY
;
-- The key of the service that writes scripts (Gemini).
CREATE TABLE IF NOT EXISTS writer_keys (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key_enc text NOT NULL
);
ALTER TABLE writer_keys ENABLE ROW LEVEL SECURITY
