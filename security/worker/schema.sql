CREATE TABLE IF NOT EXISTS trials(device_id TEXT PRIMARY KEY,started_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,last_seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS licenses(id INTEGER PRIMARY KEY AUTOINCREMENT,key_hash TEXT NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'active',max_devices INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,expires_at INTEGER);
CREATE TABLE IF NOT EXISTS activations(id INTEGER PRIMARY KEY AUTOINCREMENT,license_id INTEGER NOT NULL REFERENCES licenses(id),device_id TEXT NOT NULL,activated_at INTEGER NOT NULL,last_seen INTEGER NOT NULL,UNIQUE(license_id,device_id));
CREATE INDEX IF NOT EXISTS idx_activations_device ON activations(device_id);

CREATE TABLE IF NOT EXISTS trial_keys(id INTEGER PRIMARY KEY AUTOINCREMENT,key_hash TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL,used_at INTEGER,device_id TEXT);

CREATE TABLE IF NOT EXISTS bazaar_oauth_state(state_hash TEXT PRIMARY KEY,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,used_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_bazaar_oauth_state_expiry ON bazaar_oauth_state(expires_at);
CREATE TABLE IF NOT EXISTS bazaar_oauth_tokens(id INTEGER PRIMARY KEY CHECK(id=1),encrypted_tokens TEXT NOT NULL,updated_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS bazaar_subscriptions(
  token_hash TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL CHECK(subscription_id IN ('karsaz_monthly_30d','karsaz_yearly_365d')),
  expires_at INTEGER NOT NULL,
  payment_state INTEGER NOT NULL,
  auto_renewing INTEGER NOT NULL DEFAULT 0,
  order_id TEXT,
  encrypted_purchase_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bazaar_subscriptions_device ON bazaar_subscriptions(device_id,expires_at);
