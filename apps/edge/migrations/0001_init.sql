-- ModTunnel core schema (Cloudflare D1 / SQLite)
-- All timestamps are ISO-8601 UTC strings, e.g. 2026-12-21T08:00:00.000Z
-- Money columns use integer micro-USD: 1,000,000 = $1.00

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  last_used_at TEXT,
  revoked_at TEXT
);

CREATE INDEX idx_api_keys_user_id ON api_keys(user_id);

CREATE TABLE reserved_subdomains (
  subdomain TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'reserved' CHECK (category IN ('infrastructure', 'brand', 'security', 'reserved')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  price_per_million_requests_micros INTEGER NOT NULL CHECK (price_per_million_requests_micros >= 0),
  price_per_gb_micros INTEGER NOT NULL CHECK (price_per_gb_micros >= 0),
  included_requests INTEGER NOT NULL DEFAULT 0,
  included_bytes INTEGER NOT NULL DEFAULT 0,
  trial_days INTEGER NOT NULL DEFAULT 0,
  max_tunnels INTEGER NOT NULL DEFAULT 5,
  min_topup_micros INTEGER NOT NULL DEFAULT 5000000,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE billing_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES plans(id),
  trial_requests_limit INTEGER NOT NULL DEFAULT 1000000,
  trial_bytes_limit INTEGER NOT NULL DEFAULT 10000000000,
  trial_started_at TEXT NOT NULL,
  trial_expires_at TEXT NOT NULL,
  balance_micros INTEGER NOT NULL DEFAULT 0,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  period_requests INTEGER NOT NULL DEFAULT 0,
  period_ingress_bytes INTEGER NOT NULL DEFAULT 0,
  period_egress_bytes INTEGER NOT NULL DEFAULT 0,
  period_cost_micros INTEGER NOT NULL DEFAULT 0,
  monthly_budget_micros INTEGER NOT NULL DEFAULT 10000000 CHECK (monthly_budget_micros >= 0),
  hard_cap_enabled INTEGER NOT NULL DEFAULT 1 CHECK (hard_cap_enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_billing_accounts_plan_id ON billing_accounts(plan_id);

-- One row per currently-known subdomain. The UNIQUE constraint on subdomain is
-- the single source of truth that prevents concurrent allocation.
-- Expired rows stay in place during cooldown; after cooldown the same row can be
-- atomically claimed again (id is stable, previous lifecycle is copied into
-- subdomain_history first). The status column stays within the four core states.
CREATE TABLE subdomains (
  id TEXT PRIMARY KEY,
  subdomain TEXT NOT NULL UNIQUE
    CHECK (subdomain = lower(subdomain))
    CHECK (length(subdomain) BETWEEN 3 AND 32)
    CHECK (subdomain NOT GLOB '*[^a-z0-9-]*')
    CHECK (substr(subdomain, 1, 1) <> '-')
    CHECK (substr(subdomain, -1, 1) <> '-'),
  user_id TEXT NOT NULL REFERENCES users(id),
  tunnel_id TEXT,
  custom_domain TEXT,
  custom_domain_status TEXT NOT NULL DEFAULT 'none' CHECK (custom_domain_status IN ('none', 'pending', 'active', 'failed')),
  custom_domain_token TEXT,
  custom_hostname_id TEXT,
  dns_error TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'reserved', 'suspended')),
  created_at TEXT NOT NULL,
  expires_at TEXT,
  released_at TEXT,
  cooldown_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_subdomains_user_id ON subdomains(user_id);
CREATE INDEX idx_subdomains_tunnel_id ON subdomains(tunnel_id);
CREATE INDEX idx_subdomains_sweep ON subdomains(status, expires_at);
CREATE INDEX idx_subdomains_cooldown ON subdomains(status, cooldown_until);
CREATE UNIQUE INDEX idx_subdomains_custom_domain ON subdomains(custom_domain) WHERE custom_domain IS NOT NULL;

CREATE TABLE tunnels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  subdomain_id TEXT NOT NULL REFERENCES subdomains(id),
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  token_prefix TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL CHECK (protocol IN ('http', 'tcp', 'ws')),
  local_port INTEGER NOT NULL CHECK (local_port BETWEEN 1 AND 65535),
  target_ip TEXT NOT NULL DEFAULT '127.0.0.1',
  client_info TEXT,
  latency_ms INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline', 'expired')),
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_tunnels_user_id ON tunnels(user_id);
CREATE INDEX idx_tunnels_subdomain_id ON tunnels(subdomain_id);
CREATE INDEX idx_tunnels_token_hash ON tunnels(token_hash);
-- At most one live tunnel can own a subdomain. Expired (deleted/reclaimed) rows
-- remain for audit and do not block a future lifecycle.
CREATE UNIQUE INDEX idx_tunnels_live_subdomain ON tunnels(subdomain_id) WHERE status IN ('online', 'offline');

-- Previous lifecycles of reused subdomains (cooldown passed, or original owner
-- reclaimed its own expired name). Written inside the same D1 batch as the claim.
CREATE TABLE subdomain_history (
  id TEXT PRIMARY KEY,
  original_subdomain_id TEXT NOT NULL,
  subdomain TEXT NOT NULL,
  user_id TEXT NOT NULL,
  tunnel_id TEXT,
  custom_domain TEXT,
  custom_domain_status TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  released_at TEXT,
  cooldown_until TEXT,
  archived_at TEXT NOT NULL,
  archive_reason TEXT NOT NULL
);

CREATE INDEX idx_subdomain_history_subdomain ON subdomain_history(subdomain, archived_at);

CREATE TABLE subdomain_events (
  id TEXT PRIMARY KEY,
  subdomain_id TEXT NOT NULL REFERENCES subdomains(id),
  subdomain TEXT NOT NULL,
  user_id TEXT,
  event TEXT NOT NULL,
  metadata TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_subdomain_events_subdomain ON subdomain_events(subdomain_id, created_at);

-- Usage is stored only as final aggregates per time window (hour / day).
-- No per-request rows are persisted; rows older than 30 days are pruned.
CREATE TABLE usage_hourly (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  tunnel_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  ingress_bytes INTEGER NOT NULL DEFAULT 0,
  egress_bytes INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, tunnel_id, bucket)
);

CREATE INDEX idx_usage_hourly_user_bucket ON usage_hourly(user_id, bucket);

CREATE TABLE usage_daily (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  tunnel_id TEXT NOT NULL,
  day TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  ingress_bytes INTEGER NOT NULL DEFAULT 0,
  egress_bytes INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, tunnel_id, day)
);

CREATE INDEX idx_usage_daily_user_day ON usage_daily(user_id, day);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider TEXT NOT NULL CHECK (provider IN ('crypto', 'paypal', 'card', 'manual')),
  provider_ref TEXT,
  amount_micros INTEGER NOT NULL CHECK (amount_micros > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  metadata TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE INDEX idx_payments_user_id ON payments(user_id, created_at DESC);
