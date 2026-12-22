export const MIGRATION_001 = `

CREATE TABLE IF NOT EXISTS session (

  id INTEGER PRIMARY KEY CHECK (id = 1),

  futodds_user TEXT,

  futodds_plan TEXT,

  futodds_expires_at TEXT,

  authorized INTEGER NOT NULL DEFAULT 0,

  last_validated_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

);



CREATE TABLE IF NOT EXISTS strategies (

  id TEXT PRIMARY KEY,

  name TEXT NOT NULL,

  enabled INTEGER NOT NULL DEFAULT 1,

  market TEXT NOT NULL,

  side TEXT NOT NULL CHECK (side IN ('BACK', 'LAY')),

  stake_type TEXT NOT NULL,

  stake_value REAL NOT NULL,

  cooldown_minutes INTEGER,

  max_entries_per_event INTEGER,

  max_entries_total INTEGER,

  created_at TEXT NOT NULL,

  updated_at TEXT NOT NULL

);



CREATE TABLE IF NOT EXISTS strategy_conditions (

  id TEXT PRIMARY KEY,

  strategy_id TEXT NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,

  field TEXT NOT NULL,

  operator TEXT NOT NULL,

  value TEXT NOT NULL,

  sort_order INTEGER NOT NULL DEFAULT 0

);



CREATE TABLE IF NOT EXISTS events (

  id TEXT PRIMARY KEY,

  external_id TEXT,

  home_team TEXT,

  away_team TEXT,

  competition TEXT,

  status TEXT,

  home_score INTEGER,

  away_score INTEGER,

  minute INTEGER,

  last_updated_at TEXT

);



CREATE TABLE IF NOT EXISTS bets (

  id TEXT PRIMARY KEY,

  strategy_id TEXT NOT NULL,

  strategy_name TEXT NOT NULL,

  event_id TEXT NOT NULL,

  event_name TEXT NOT NULL,

  market_id TEXT NOT NULL,

  market_name TEXT NOT NULL,

  selection_id TEXT NOT NULL,

  selection_name TEXT NOT NULL,

  side TEXT NOT NULL,

  odds REAL NOT NULL,

  stake REAL NOT NULL,

  result REAL,

  status TEXT NOT NULL,

  mode TEXT NOT NULL CHECK (mode IN ('SIMULATION', 'REAL')),

  external_bet_id TEXT,

  duplication_key TEXT,

  placed_at TEXT NOT NULL,

  settled_at TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))

);



CREATE INDEX IF NOT EXISTS idx_bets_strategy ON bets(strategy_id);

CREATE INDEX IF NOT EXISTS idx_bets_event ON bets(event_id);

CREATE INDEX IF NOT EXISTS idx_bets_duplication ON bets(duplication_key);

CREATE INDEX IF NOT EXISTS idx_bets_placed_at ON bets(placed_at);



CREATE TABLE IF NOT EXISTS logs (

  id TEXT PRIMARY KEY,

  timestamp TEXT NOT NULL,

  level TEXT NOT NULL,

  message TEXT NOT NULL,

  context TEXT,

  created_at TEXT NOT NULL DEFAULT (datetime('now'))

);



CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp);

CREATE INDEX IF NOT EXISTS idx_logs_level ON logs(level);



CREATE TABLE IF NOT EXISTS settings (

  key TEXT PRIMARY KEY,

  value TEXT NOT NULL,

  updated_at TEXT NOT NULL DEFAULT (datetime('now'))

);

`



export const MIGRATION_002 = `

ALTER TABLE strategies ADD COLUMN min_odds REAL;

ALTER TABLE strategies ADD COLUMN max_odds REAL;

`

export const MIGRATION_003 = `

ALTER TABLE strategies ADD COLUMN selection_template TEXT NOT NULL DEFAULT 'Empate';

`

export const MIGRATION_004 = `

ALTER TABLE strategies ADD COLUMN disadvantage_ticks INTEGER NOT NULL DEFAULT 0;

`

export const MIGRATION_005 = `

ALTER TABLE strategies ADD COLUMN description TEXT NOT NULL DEFAULT '';

`

export const MIGRATION_006 = `

CREATE TABLE IF NOT EXISTS tip_sources (

  id TEXT PRIMARY KEY,

  label TEXT NOT NULL,

  url TEXT NOT NULL,

  enabled INTEGER NOT NULL DEFAULT 1,

  poll_interval_seconds INTEGER NOT NULL DEFAULT 60,

  last_fetched_at TEXT,

  last_error TEXT,

  last_tip_count INTEGER NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL,

  updated_at TEXT NOT NULL

);



CREATE TABLE IF NOT EXISTS tips (

  id TEXT PRIMARY KEY,

  source_id TEXT NOT NULL REFERENCES tip_sources(id) ON DELETE CASCADE,

  provider TEXT NOT NULL,

  market_type TEXT NOT NULL,

  selection_name TEXT NOT NULL,

  event_id TEXT NOT NULL,

  price REAL NOT NULL,

  fetched_at TEXT NOT NULL

);



CREATE INDEX IF NOT EXISTS idx_tips_source ON tips(source_id);

CREATE INDEX IF NOT EXISTS idx_tips_provider ON tips(provider);

`

export const MIGRATION_007 = `

ALTER TABLE tips ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;

`

export const MIGRATION_008 = `

CREATE TABLE IF NOT EXISTS tips_by_provider (

  id TEXT PRIMARY KEY,

  source_id TEXT REFERENCES tip_sources(id) ON DELETE SET NULL,

  provider TEXT NOT NULL,

  market_type TEXT NOT NULL,

  selection_name TEXT NOT NULL,

  event_id TEXT NOT NULL,

  price REAL NOT NULL,

  fetched_at TEXT NOT NULL,

  enabled INTEGER NOT NULL DEFAULT 1

);



CREATE TABLE IF NOT EXISTS tip_source_items (

  source_id TEXT NOT NULL REFERENCES tip_sources(id) ON DELETE CASCADE,

  tip_id TEXT NOT NULL,

  PRIMARY KEY (source_id, tip_id)

);

`

export const MIGRATION_009 = `

ALTER TABLE events ADD COLUMN kickoff_at TEXT;

ALTER TABLE events ADD COLUMN finished_at TEXT;

ALTER TABLE bets ADD COLUMN tip_id TEXT;

CREATE INDEX IF NOT EXISTS idx_bets_tip ON bets(tip_id);

`

export const MIGRATION_010 = `

ALTER TABLE strategies ADD COLUMN use_imported_tips INTEGER NOT NULL DEFAULT 0;

ALTER TABLE strategies ADD COLUMN tip_provider TEXT;

`

export const MIGRATION_011 = `

ALTER TABLE strategies ADD COLUMN use_tip_market INTEGER NOT NULL DEFAULT 0;

ALTER TABLE tips ADD COLUMN side TEXT NOT NULL DEFAULT 'BACK';

`

export const MIGRATION_012 = `

ALTER TABLE strategies ADD COLUMN use_tip_price INTEGER NOT NULL DEFAULT 0;

`

export const MIGRATION_013 = `

ALTER TABLE strategies ADD COLUMN persist_in_play INTEGER NOT NULL DEFAULT 0;

`

export const MIGRATION_014 = `

ALTER TABLE bets ADD COLUMN status_message TEXT;

`

export const MIGRATION_015 = `

ALTER TABLE strategies ADD COLUMN bookmaker TEXT NOT NULL DEFAULT 'betfair';

ALTER TABLE bets ADD COLUMN bookmaker TEXT NOT NULL DEFAULT 'betfair';

ALTER TABLE tip_sources ADD COLUMN bookmaker TEXT NOT NULL DEFAULT 'betfair';

ALTER TABLE tips ADD COLUMN bookmaker TEXT NOT NULL DEFAULT 'betfair';

CREATE INDEX IF NOT EXISTS idx_strategies_bookmaker ON strategies(bookmaker);

CREATE INDEX IF NOT EXISTS idx_bets_bookmaker ON bets(bookmaker);

CREATE INDEX IF NOT EXISTS idx_tips_bookmaker ON tips(bookmaker);

CREATE TABLE IF NOT EXISTS settings_v2 (
  bookmaker TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (bookmaker, key)
);

INSERT INTO settings_v2 (bookmaker, key, value, updated_at)
SELECT 'betfair', key, value, updated_at FROM settings;

DROP TABLE settings;

ALTER TABLE settings_v2 RENAME TO settings;

`

export const MIGRATION_016 = `

ALTER TABLE strategies ADD COLUMN exchange_mode TEXT NOT NULL DEFAULT 'make_and_take';

ALTER TABLE strategies ADD COLUMN order_duration_seconds INTEGER NOT NULL DEFAULT 15;

`

export const MIGRATION_017 = `

ALTER TABLE strategies ADD COLUMN max_entries_per_market INTEGER NOT NULL DEFAULT 1;

`



export const MIGRATION_018 = `

ALTER TABLE bets ADD COLUMN client_reference TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bets_client_reference
ON bets(bookmaker, client_reference)
WHERE client_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS simulated_provider_orders (
  client_reference TEXT NOT NULL,
  external_bet_id TEXT NOT NULL,
  bookmaker TEXT NOT NULL,
  account_key TEXT NOT NULL,
  status TEXT NOT NULL,
  event_id TEXT NOT NULL,
  market_id TEXT NOT NULL,
  selection_id TEXT NOT NULL,
  side TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (bookmaker, account_key, client_reference)
);

CREATE INDEX IF NOT EXISTS idx_simulated_provider_reference
ON simulated_provider_orders(client_reference);

`


export const MIGRATION_019 = `
CREATE TABLE IF NOT EXISTS simulation_execution_details (
  bookmaker TEXT NOT NULL,
  account_key TEXT NOT NULL,
  client_reference TEXT NOT NULL,
  requested_stake REAL NOT NULL,
  limit_odds REAL NOT NULL,
  book_snapshot_json TEXT NOT NULL,
  matched_stake REAL NOT NULL,
  remaining_stake REAL NOT NULL,
  average_matched_odds REAL,
  snapshot_at TEXT NOT NULL,
  expires_at TEXT,
  PRIMARY KEY (bookmaker, account_key, client_reference)
);

CREATE TABLE IF NOT EXISTS simulation_order_fills (
  bookmaker TEXT NOT NULL,
  account_key TEXT NOT NULL,
  client_reference TEXT NOT NULL,
  fill_index INTEGER NOT NULL,
  odds REAL NOT NULL,
  stake REAL NOT NULL,
  captured_at TEXT NOT NULL,
  PRIMARY KEY (bookmaker, account_key, client_reference, fill_index)
);

CREATE INDEX IF NOT EXISTS idx_simulation_fills_reference
ON simulation_order_fills(bookmaker, account_key, client_reference);
`

/**
 * E03 (second independent review, R1): persistent, additive marker for orders restored by the
 * read-only stable-client-reference recovery. A non-NULL value records when the recovery
 * reconciled the row; automatic mutative provider operations (e.g. expiry cancellation by the
 * settlement service) must skip such rows. The column is nullable, so older app versions keep
 * reading and writing the table unchanged. Rows already reconciled by a pre-release E03 build
 * are identified by their reconciliation message and marked too (conservative backfill).
 */
export const MIGRATION_020 = `
ALTER TABLE bets ADD COLUMN recovered_at TEXT;

UPDATE bets SET recovered_at = datetime('now')
WHERE recovered_at IS NULL AND status_message = 'Reconciled by stable client reference';
`

/**
 * RC-B02: persistent state of the execution kill switch (a single row, for every bookmaker). Mirrors
 * the flag file read by the mutation gate; `acknowledged_bet_ids` lists the uncertain REAL orders the
 * operator had in front of them when turning it off, so that they do not activate it again.
 */
export const MIGRATION_021 = `
CREATE TABLE IF NOT EXISTS kill_switch (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active INTEGER NOT NULL DEFAULT 0,
  activation_id TEXT,
  reason TEXT,
  detail TEXT,
  activated_at TEXT,
  deactivated_at TEXT,
  acknowledged_bet_ids TEXT NOT NULL DEFAULT '[]'
);

INSERT OR IGNORE INTO kill_switch (id, active) VALUES (1, 0);
`

/**
 * RC-B03: LIVE, required by every REAL order (a single row, for every bookmaker). OFF by default and
 * apart from `settings`, which the UI saves without a confirmation.
 */
export const MIGRATION_022 = `
CREATE TABLE IF NOT EXISTS live_gate (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  changed_at TEXT
);

INSERT OR IGNORE INTO live_gate (id, enabled) VALUES (1, 0);
`
