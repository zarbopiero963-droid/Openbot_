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

/**
 * RC-C01: append-only history of the orders (C-AUD-1). SQLite triggers write the events, so a change of
 * an order (status, identity, stake, odds, result) cannot be stored without its event, whatever code (or older
 * app version) makes it, and a
 * crash keeps both or neither. `order_events` accepts neither UPDATE nor DELETE; only the details in
 * `order_event_payloads` may expire, after 30 days at least. `order_event_context` holds, inside one
 * transaction, who is writing. Rows that already exist start with a BASELINE event, without their text
 * (older versions may have stored it unredacted).
 */
export const MIGRATION_023 = `
CREATE TABLE order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL CHECK (event_type IN
    ('BASELINE', 'STATUS', 'DATA', 'DELETED', 'PROVIDER_REQUEST', 'PROVIDER_RESULT', 'RECONCILIATION', 'KILL_SWITCH', 'LIVE', 'MODE')),
  bet_id TEXT,
  client_reference TEXT,
  external_bet_id TEXT,
  mode TEXT,
  bookmaker TEXT,
  account_key TEXT,
  from_status TEXT,
  to_status TEXT,
  outcome TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_order_events_bet ON order_events(bet_id, id);

CREATE TABLE order_event_payloads (
  event_id INTEGER PRIMARY KEY,
  payload_sanitized TEXT NOT NULL
);

CREATE TABLE order_event_context (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  source TEXT,
  account_key TEXT
);
INSERT INTO order_event_context (id) VALUES (1);

INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, to_status, source)
SELECT 'BASELINE', id, client_reference, external_bet_id, mode, bookmaker, status, 'MIGRATION' FROM bets ORDER BY placed_at, id;

CREATE TRIGGER order_events_no_update BEFORE UPDATE ON order_events
BEGIN SELECT RAISE(ABORT, 'order_events is append-only'); END;
CREATE TRIGGER order_events_no_delete BEFORE DELETE ON order_events
BEGIN SELECT RAISE(ABORT, 'order_events is append-only'); END;
-- INSERT OR REPLACE deletes the old row without firing the DELETE trigger.
CREATE TRIGGER order_events_no_replace BEFORE INSERT ON order_events
WHEN EXISTS (SELECT 1 FROM order_events WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'order_events is append-only'); END;

CREATE TRIGGER order_event_payloads_no_update BEFORE UPDATE ON order_event_payloads
BEGIN SELECT RAISE(ABORT, 'order_event_payloads cannot be changed'); END;
CREATE TRIGGER order_event_payloads_no_replace BEFORE INSERT ON order_event_payloads
WHEN EXISTS (SELECT 1 FROM order_event_payloads WHERE event_id = NEW.event_id)
BEGIN SELECT RAISE(ABORT, 'order_event_payloads cannot be changed'); END;
CREATE TRIGGER order_event_payloads_keep_recent BEFORE DELETE ON order_event_payloads
WHEN EXISTS (SELECT 1 FROM order_events WHERE id = OLD.event_id AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'))
BEGIN SELECT RAISE(ABORT, 'order_event_payloads: details of the last 30 days cannot be deleted'); END;

-- A replaced row (same id or same client reference) disappears without firing the DELETE trigger.
CREATE TRIGGER order_events_bet_replaced BEFORE INSERT ON bets
WHEN NEW.client_reference IS NOT NULL
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, source)
  SELECT 'DELETED', id, client_reference, external_bet_id, mode, bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = bets.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)), status,
    COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED')
  FROM bets WHERE bookmaker = NEW.bookmaker AND client_reference = NEW.client_reference AND id <> NEW.id;
END;

CREATE TRIGGER order_events_bet_insert AFTER INSERT ON bets
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, to_status, source)
  VALUES ('STATUS', NEW.id, NEW.client_reference, NEW.external_bet_id, NEW.mode, NEW.bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = NEW.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)),
    (SELECT to_status FROM order_events WHERE bet_id = NEW.id AND event_type IN ('BASELINE', 'STATUS', 'DELETED') ORDER BY id DESC LIMIT 1),
    NEW.status, COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED'));
  INSERT INTO order_event_payloads (event_id, payload_sanitized)
  VALUES (last_insert_rowid(), json_object('eventId', NEW.event_id, 'marketId', NEW.market_id, 'selectionId', NEW.selection_id, 'side', NEW.side,
    'stake', NEW.stake, 'odds', NEW.odds, 'result', NEW.result, 'message', NEW.status_message));
END;

-- The history of an order is found by its id.
CREATE TRIGGER order_events_bet_id BEFORE UPDATE OF id ON bets WHEN OLD.id IS NOT NEW.id
BEGIN SELECT RAISE(ABORT, 'the id of an order cannot be changed'); END;

CREATE TRIGGER order_events_bet_update AFTER UPDATE ON bets
WHEN OLD.status IS NOT NEW.status OR OLD.stake IS NOT NEW.stake OR OLD.odds IS NOT NEW.odds
  OR OLD.result IS NOT NEW.result OR OLD.external_bet_id IS NOT NEW.external_bet_id
  OR OLD.mode IS NOT NEW.mode OR OLD.bookmaker IS NOT NEW.bookmaker OR OLD.client_reference IS NOT NEW.client_reference
  OR OLD.event_id IS NOT NEW.event_id OR OLD.market_id IS NOT NEW.market_id OR OLD.selection_id IS NOT NEW.selection_id
  OR OLD.side IS NOT NEW.side
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, to_status, source)
  VALUES (CASE WHEN OLD.status IS NOT NEW.status THEN 'STATUS' ELSE 'DATA' END,
    NEW.id, NEW.client_reference, NEW.external_bet_id, NEW.mode, NEW.bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = NEW.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)), OLD.status, NEW.status,
    COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED'));
  INSERT INTO order_event_payloads (event_id, payload_sanitized)
  VALUES (last_insert_rowid(), json_object('eventId', NEW.event_id, 'marketId', NEW.market_id, 'selectionId', NEW.selection_id, 'side', NEW.side,
    'stake', NEW.stake, 'odds', NEW.odds, 'result', NEW.result,
    'message', CASE WHEN OLD.status_message IS NOT NEW.status_message THEN NEW.status_message END));
END;

CREATE TRIGGER order_events_bet_delete AFTER DELETE ON bets
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, source)
  VALUES ('DELETED', OLD.id, OLD.client_reference, OLD.external_bet_id, OLD.mode, OLD.bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = OLD.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)), OLD.status,
    COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED'));
END;

CREATE TRIGGER order_events_kill_switch AFTER UPDATE ON kill_switch
WHEN OLD.active IS NOT NEW.active OR (NEW.active = 1 AND OLD.activation_id IS NOT NEW.activation_id)
BEGIN
  INSERT INTO order_events (event_type, from_status, to_status, outcome, source)
  VALUES ('KILL_SWITCH', CASE WHEN OLD.active = 1 THEN 'ON' ELSE 'OFF' END, CASE WHEN NEW.active = 1 THEN 'ON' ELSE 'OFF' END,
    NEW.reason, 'KILL_SWITCH');
  INSERT INTO order_event_payloads (event_id, payload_sanitized)
  VALUES (last_insert_rowid(), json_object('activationId', NEW.activation_id, 'detail', NEW.detail, 'acknowledgedBetIds', NEW.acknowledged_bet_ids));
END;

CREATE TRIGGER order_events_live AFTER UPDATE ON live_gate
WHEN OLD.enabled IS NOT NEW.enabled
BEGIN
  INSERT INTO order_events (event_type, from_status, to_status, source)
  VALUES ('LIVE', CASE WHEN OLD.enabled = 1 THEN 'ON' ELSE 'OFF' END, CASE WHEN NEW.enabled = 1 THEN 'ON' ELSE 'OFF' END, 'OPERATOR');
END;
`

/**
 * RC-R02: decisions of the operator on uncertain orders, append-only and never expired (the details of
 * order_events are). `review_mark` marks the REAL rejections stored before the evidence rule (RC-G01) and
 * found by the 023 baseline: they may hide an accepted order. Nothing else of those rows changes.
 */
export const MIGRATION_024 = `
CREATE TABLE order_resolutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bet_id TEXT NOT NULL,
  bookmaker TEXT NOT NULL,
  mode TEXT NOT NULL,
  decision TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('APPLIED', 'REFUSED')),
  refusal TEXT,
  author TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence TEXT NOT NULL,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  from_external_bet_id TEXT,
  to_external_bet_id TEXT,
  from_review_mark TEXT,
  from_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (outcome = 'REFUSED' OR (TRIM(reason) <> '' AND TRIM(evidence) <> ''))
);
CREATE INDEX idx_order_resolutions_bet ON order_resolutions(bet_id, id);
CREATE TRIGGER order_resolutions_no_update BEFORE UPDATE ON order_resolutions
BEGIN SELECT RAISE(ABORT, 'order_resolutions is append-only'); END;
CREATE TRIGGER order_resolutions_no_delete BEFORE DELETE ON order_resolutions
BEGIN SELECT RAISE(ABORT, 'order_resolutions is append-only'); END;
CREATE TRIGGER order_resolutions_no_replace BEFORE INSERT ON order_resolutions
WHEN EXISTS (SELECT 1 FROM order_resolutions WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'order_resolutions is append-only'); END;

CREATE TABLE account_changes (
  bookmaker TEXT PRIMARY KEY,
  changed_at TEXT NOT NULL
);

ALTER TABLE bets ADD COLUMN review_mark TEXT;
UPDATE bets SET review_mark = 'LEGACY_REJECTED'
WHERE mode = 'REAL' AND status = 'REJECTED' AND TRIM(COALESCE(external_bet_id, '')) = ''
  AND EXISTS (SELECT 1 FROM order_events e WHERE e.bet_id = bets.id AND e.event_type = 'BASELINE' AND e.to_status = 'REJECTED');
`

/**
 * RC-C02: quantities of a REAL order apart from the requested stake (`stake`): the price sent, what the
 * provider matched (and at which average price) and what is still open; the rest was cancelled. NULL = not
 * known, and then the whole stake counts. Older rows stay NULL: nothing is guessed. The history triggers of
 * 023 are replaced by the same ones with the new columns.
 */
export const MIGRATION_025 = `
ALTER TABLE bets ADD COLUMN limit_odds REAL;
ALTER TABLE bets ADD COLUMN matched_stake REAL;
ALTER TABLE bets ADD COLUMN matched_odds REAL;
ALTER TABLE bets ADD COLUMN remaining_stake REAL;

DROP TRIGGER order_events_bet_insert;
CREATE TRIGGER order_events_bet_insert AFTER INSERT ON bets
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, to_status, source)
  VALUES ('STATUS', NEW.id, NEW.client_reference, NEW.external_bet_id, NEW.mode, NEW.bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = NEW.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)),
    (SELECT to_status FROM order_events WHERE bet_id = NEW.id AND event_type IN ('BASELINE', 'STATUS', 'DELETED') ORDER BY id DESC LIMIT 1),
    NEW.status, COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED'));
  INSERT INTO order_event_payloads (event_id, payload_sanitized)
  VALUES (last_insert_rowid(), json_object('eventId', NEW.event_id, 'marketId', NEW.market_id, 'selectionId', NEW.selection_id, 'side', NEW.side,
    'stake', NEW.stake, 'odds', NEW.odds, 'limitOdds', NEW.limit_odds, 'matchedStake', NEW.matched_stake, 'matchedOdds', NEW.matched_odds,
    'remainingStake', NEW.remaining_stake, 'result', NEW.result, 'message', NEW.status_message));
END;

DROP TRIGGER order_events_bet_update;
CREATE TRIGGER order_events_bet_update AFTER UPDATE ON bets
WHEN OLD.status IS NOT NEW.status OR OLD.stake IS NOT NEW.stake OR OLD.odds IS NOT NEW.odds
  OR OLD.result IS NOT NEW.result OR OLD.external_bet_id IS NOT NEW.external_bet_id
  OR OLD.mode IS NOT NEW.mode OR OLD.bookmaker IS NOT NEW.bookmaker OR OLD.client_reference IS NOT NEW.client_reference
  OR OLD.event_id IS NOT NEW.event_id OR OLD.market_id IS NOT NEW.market_id OR OLD.selection_id IS NOT NEW.selection_id
  OR OLD.side IS NOT NEW.side OR OLD.limit_odds IS NOT NEW.limit_odds OR OLD.matched_stake IS NOT NEW.matched_stake
  OR OLD.matched_odds IS NOT NEW.matched_odds OR OLD.remaining_stake IS NOT NEW.remaining_stake
BEGIN
  INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, to_status, source)
  VALUES (CASE WHEN OLD.status IS NOT NEW.status THEN 'STATUS' ELSE 'DATA' END,
    NEW.id, NEW.client_reference, NEW.external_bet_id, NEW.mode, NEW.bookmaker,
    COALESCE((SELECT account_key FROM order_event_context WHERE id = 1),
      (SELECT account_key FROM order_events WHERE bet_id = NEW.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)), OLD.status, NEW.status,
    COALESCE((SELECT source FROM order_event_context WHERE id = 1), 'UNSPECIFIED'));
  INSERT INTO order_event_payloads (event_id, payload_sanitized)
  VALUES (last_insert_rowid(), json_object('eventId', NEW.event_id, 'marketId', NEW.market_id, 'selectionId', NEW.selection_id, 'side', NEW.side,
    'stake', NEW.stake, 'odds', NEW.odds, 'limitOdds', NEW.limit_odds, 'matchedStake', NEW.matched_stake, 'matchedOdds', NEW.matched_odds,
    'remainingStake', NEW.remaining_stake, 'result', NEW.result,
    'message', CASE WHEN OLD.status_message IS NOT NEW.status_message THEN NEW.status_message END));
END;
`
