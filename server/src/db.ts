import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * SQLite through Node's built-in driver: one file, real transactions, no
 * dependency. Every write that must not race (quota reservations, payment
 * fulfilment) runs inside `tx`, which takes the write lock up front
 * (BEGIN IMMEDIATE) so check-then-update cannot interleave.
 */

export type Params = Record<string, SQLInputValue> | SQLInputValue[];
export type Row = Record<string, SQLInputValue>;

export class Database {
  readonly raw: DatabaseSync;
  private readonly statements = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  private depth = 0;

  constructor(path: string) {
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
    migrate(this);
  }

  private prepare(sql: string) {
    let statement = this.statements.get(sql);
    if (!statement) {
      statement = this.raw.prepare(sql);
      this.statements.set(sql, statement);
    }
    return statement;
  }

  one<T = Row>(sql: string, params: Params = []): T | undefined {
    const statement = this.prepare(sql);
    return (Array.isArray(params) ? statement.get(...params) : statement.get(params)) as T | undefined;
  }

  all<T = Row>(sql: string, params: Params = []): T[] {
    const statement = this.prepare(sql);
    return (Array.isArray(params) ? statement.all(...params) : statement.all(params)) as T[];
  }

  run(sql: string, params: Params = []): { changes: number } {
    const statement = this.prepare(sql);
    const result = Array.isArray(params) ? statement.run(...params) : statement.run(params);
    return { changes: Number(result.changes) };
  }

  /** Runs `work` atomically. Nested calls join the outer transaction through savepoints. */
  tx<T>(work: () => T): T {
    const savepoint = `sp${this.depth}`;
    this.raw.exec(this.depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`);
    this.depth++;
    try {
      const result = work();
      this.depth--;
      this.raw.exec(this.depth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      this.depth--;
      this.raw.exec(this.depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
      throw error;
    }
  }

  close() {
    this.raw.close();
  }
}

/** Append-only: never edit a shipped migration, add a new one. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    phone TEXT,
    home_city TEXT,
    bio TEXT,
    default_vegetarian INTEGER NOT NULL DEFAULT 1,
    marketing_opt_in INTEGER NOT NULL DEFAULT 0,
    email_verified_at TEXT,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('personal', 'agency')),
    owner_id TEXT NOT NULL REFERENCES users(id),
    state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'suspended')),
    brand_name TEXT,
    brand_color TEXT,
    support_phone TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE memberships (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'planner', 'viewer')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, user_id)
  );
  CREATE INDEX memberships_user ON memberships(user_id);

  CREATE TABLE invitations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'planner', 'viewer')),
    token_hash TEXT NOT NULL UNIQUE,
    invited_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    accepted_at TEXT,
    revoked_at TEXT
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    token_hash TEXT NOT NULL UNIQUE,
    -- No foreign key: when a workspace is deleted, its members' sessions fall back to their own workspace.
    workspace_id TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE one_time_tokens (
    token_hash TEXT PRIMARY KEY,
    purpose TEXT NOT NULL CHECK (purpose IN ('reset', 'verify')),
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  );

  CREATE TABLE outbox (
    id TEXT PRIMARY KEY,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE subscriptions (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    billing_interval TEXT CHECK (billing_interval IN ('month', 'year')),
    current_period_start TEXT,
    current_period_end TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE usage_counters (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    period TEXT NOT NULL,
    metric TEXT NOT NULL CHECK (metric IN ('standard', 'deep')),
    used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
    PRIMARY KEY (workspace_id, period, metric)
  );

  CREATE TABLE credits (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    deep_credits INTEGER NOT NULL DEFAULT 0 CHECK (deep_credits >= 0)
  );

  CREATE TABLE plan_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT,
    api_key_id TEXT,
    trip_id TEXT,
    depth TEXT NOT NULL CHECK (depth IN ('standard', 'deep')),
    source TEXT NOT NULL CHECK (source IN ('allowance', 'credit')),
    period TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('running', 'done', 'refunded')),
    created_at TEXT NOT NULL,
    finished_at TEXT,
    elapsed_ms INTEGER
  );
  CREATE INDEX plan_runs_workspace ON plan_runs(workspace_id, status);

  CREATE TABLE billing_orders (
    id TEXT PRIMARY KEY,
    -- No foreign key: payment records outlive a deleted workspace (accounting, GST).
    workspace_id TEXT NOT NULL,
    product TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    currency TEXT NOT NULL,
    gateway TEXT NOT NULL CHECK (gateway IN ('razorpay', 'demo')),
    status TEXT NOT NULL CHECK (status IN ('created', 'paid')),
    payment_id TEXT UNIQUE,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    paid_at TEXT
  );
  CREATE INDEX billing_orders_workspace ON billing_orders(workspace_id);

  CREATE TABLE webhook_events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    received_at TEXT NOT NULL
  );

  CREATE TABLE travellers (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    relation TEXT,
    age_band TEXT NOT NULL,
    mobility TEXT NOT NULL,
    pace TEXT NOT NULL,
    vegetarian INTEGER NOT NULL,
    heat_tolerance REAL NOT NULL,
    crowd_tolerance REAL NOT NULL,
    feelings_json TEXT NOT NULL,
    comparisons_json TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX travellers_workspace ON travellers(workspace_id);

  CREATE TABLE trips (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL,
    title TEXT NOT NULL,
    client_name TEXT,
    city_id TEXT NOT NULL,
    start_date TEXT NOT NULL,
    days INTEGER NOT NULL,
    draft_json TEXT NOT NULL,
    latest_version INTEGER NOT NULL DEFAULT 0,
    summary_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    archived_at TEXT
  );
  CREATE INDEX trips_workspace ON trips(workspace_id, updated_at);

  CREATE TABLE plan_versions (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    depth TEXT NOT NULL,
    draft_json TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (trip_id, version)
  );

  CREATE TABLE share_links (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT,
    revoked_at TEXT,
    views INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE feedback (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    place_id TEXT NOT NULL,
    traveller_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    note TEXT,
    consent_model INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (trip_id, version, place_id, traveller_name)
  );

  CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at TEXT
  );

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT,
    user_id TEXT,
    action TEXT NOT NULL,
    target TEXT,
    meta_json TEXT,
    ip TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX audit_workspace ON audit_log(workspace_id, id);
  `,
  `
  ALTER TABLE users ADD COLUMN disabled_at TEXT;
  ALTER TABLE users ADD COLUMN disabled_reason TEXT;
  ALTER TABLE users ADD COLUMN signup_ip TEXT;
  ALTER TABLE users ADD COLUMN signup_ua TEXT;
  ALTER TABLE users ADD COLUMN signup_country TEXT;
  ALTER TABLE users ADD COLUMN signup_city TEXT;
  ALTER TABLE users ADD COLUMN signup_ref TEXT;
  ALTER TABLE users ADD COLUMN last_seen_at TEXT;
  ALTER TABLE users ADD COLUMN last_ip TEXT;
  ALTER TABLE users ADD COLUMN last_country TEXT;
  ALTER TABLE users ADD COLUMN last_city TEXT;

  -- One row per API call (kind 'api') or page view reported by the web app (kind 'page').
  CREATE TABLE request_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('api', 'page')),
    user_id TEXT,
    workspace_id TEXT,
    api_key_id TEXT,
    visitor_id TEXT,
    method TEXT NOT NULL,
    route TEXT NOT NULL,
    path TEXT NOT NULL,
    status INTEGER NOT NULL,
    ms REAL NOT NULL DEFAULT 0,
    bytes INTEGER NOT NULL DEFAULT 0,
    ip TEXT,
    ua TEXT,
    referrer TEXT,
    country TEXT,
    region TEXT,
    city TEXT,
    internal INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX request_log_at ON request_log(at);
  CREATE INDEX request_log_user ON request_log(user_id, at);
  CREATE INDEX request_log_visitor ON request_log(visitor_id, at);
  CREATE INDEX request_log_route ON request_log(route, at);
  CREATE INDEX audit_user ON audit_log(user_id, id);

  -- Operators added from the console. Admins named in RAAHGIR_ADMIN_EMAILS are the roots and are not listed here.
  CREATE TABLE platform_admins (
    user_id TEXT PRIMARY KEY REFERENCES users(id),
    granted_by TEXT NOT NULL REFERENCES users(id),
    granted_at TEXT NOT NULL
  );
  `,
  `
  -- Sign in with Google. sub is Google's stable id for the person (emails can change). Accounts made this way
  -- have no password: password_hash stays '!', which verifyPassword never accepts.
  ALTER TABLE users ADD COLUMN google_sub TEXT;
  CREATE UNIQUE INDEX users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
  `,
  `
  -- Multi-city itineraries. One row per version, append-only: a replan or a restore adds a row, nothing is edited.
  -- version_json is the catalog's ItineraryVersion (route, plan, summary, request), which the server never trusts from a client.
  CREATE TABLE itinerary_versions (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('initial', 'replan', 'restore')),
    note TEXT NOT NULL,
    version_json TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (trip_id, version)
  );
  `,
  `
  -- A traveller's own reorder of a day is a version too (source 'edit'). SQLite cannot change a CHECK, so the table is rebuilt.
  CREATE TABLE itinerary_versions_next (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('initial', 'replan', 'restore', 'edit')),
    note TEXT NOT NULL,
    version_json TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (trip_id, version)
  );
  INSERT INTO itinerary_versions_next SELECT id, trip_id, version, source, note, version_json, created_by, created_at FROM itinerary_versions;
  DROP TABLE itinerary_versions;
  ALTER TABLE itinerary_versions_next RENAME TO itinerary_versions;
  `,
  `
  -- Answers from free outside services (road routes, weather, photos, hotels), kept so each question is asked once.
  -- Nothing personal is stored here: keys are coordinates, dates and place ids.
  CREATE TABLE geo_cache (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX geo_cache_expires ON geo_cache(expires_at);
  `,
];

function migrate(db: Database) {
  db.raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.all<{ version: number }>('SELECT version FROM schema_migrations').map((row) => Number(row.version)));
  MIGRATIONS.forEach((sql, index) => {
    const version = index + 1;
    if (applied.has(version)) return;
    db.tx(() => {
      db.raw.exec(sql);
      db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [version, new Date().toISOString()]);
    });
  });
}
