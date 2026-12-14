-- Migration 001: schema inicial OpenBot
-- Aplicada via StorageManager na ETAPA 11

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
