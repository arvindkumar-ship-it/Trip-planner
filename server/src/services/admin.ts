import type { Database } from '../db';
import { HttpError } from '../http';
import type { PlanPool } from '../planPool';
import { PLANS, type PlanId } from '../plans';
import { describeDevice, type Telemetry } from '../telemetry';
import { addDaysIso, nowIso, parseJson } from '../util';
import { audit, isRootAdmin, requestPasswordReset, revokeSession, sendMail, type Principal } from './accounts';
import { entitlementOf } from './billing';

/* ==========================================================================================
 * Platform operator's console. Every function checks requireAdmin; every change is audited.
 * Times are stored in UTC; "days" and "hours of day" are bucketed in India Standard Time.
 * ======================================================================================== */

function requireAdmin(principal: Principal) {
  if (!principal.isPlatformAdmin) throw new HttpError(404, 'Not found.');
}

const num = (value: unknown) => Number(value ?? 0);
const IST = "'+330 minutes'";
const istDay = (column: string) => `substr(datetime(${column}, ${IST}), 1, 10)`;
const iso = (ms: number) => new Date(ms).toISOString();
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(value) || lo));

/** Start of the current IST day, as a UTC instant. */
function istDayStart(now = Date.now()) {
  const shifted = now + 330 * 60_000;
  return iso(shifted - (shifted % 86_400_000) - 330 * 60_000);
}

function percentile(db: Database, where: string, params: Array<string | number>, p: number): number | null {
  const total = num(db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM request_log WHERE ${where}`, params)!.n);
  if (!total) return null;
  const row = db.one<{ ms: number }>(`SELECT ms FROM request_log WHERE ${where} ORDER BY ms LIMIT 1 OFFSET ?`, [...params, Math.min(total - 1, Math.floor(total * p))]);
  return row ? Math.round(num(row.ms) * 10) / 10 : null;
}

const REAL = 'kind = \'api\' AND internal = 0';

/** Daily series over the last `days` IST days, zero-filled. */
function dailySeries(db: Database, sql: string, _days: number, params: Array<string | number> = []): Map<string, number> {
  const rows = db.all<{ day: string; n: number }>(sql, params);
  return new Map(rows.map((r) => [r.day, num(r.n)]));
}

function dayLabels(days: number): string[] {
  const out: string[] = [];
  const today = Date.parse(istDayStart()) + 330 * 60_000;
  for (let i = days - 1; i >= 0; i--) out.push(new Date(today - i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

/* ---- One period of traffic, cut into equal steps of IST time ------------------------------ */

type Unit = 'second' | 'minute' | 'hour' | 'day' | 'month';
const STEP: Record<Exclude<Unit, 'month'>, number> = { second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000 };
/** How much of "YYYY-MM-DD HH:MM:SS" names one step. */
const CUT: Record<Unit, number> = { second: 19, minute: 16, hour: 13, day: 10, month: 7 };
const IST_MS = 330 * 60_000;
const istKey = (column: string, unit: Unit) => `substr(datetime(${column}, ${IST}), 1, ${CUT[unit]})`;
const oneDecimal = (value: unknown) => Math.round(num(value) * 10) / 10;

const unitFor = (span: number): Unit =>
  span <= 2 * 60_000 ? 'second' : span <= 3 * 3_600_000 ? 'minute' : span <= 3 * 86_400_000 ? 'hour' : span <= 400 * 86_400_000 ? 'day' : 'month';

export interface TrafficPoint {
  at: string; until: string; visitors: number; newVisitors: number; pageViews: number; requests: number; errors: number; clientErrors: number;
  avgMs: number | null; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null; maxMs: number | null; signups: number; plans: number;
}

/** Every step between two instants, zero-filled: who came, what they did and how fast the server answered. */
function trafficSeries(db: Database, from: number, to: number, unit: Unit): TrafficPoint[] {
  const range = [iso(from), iso(to)];
  const key = istKey('at', unit);
  const rank = (p: number) => `MAX(CASE WHEN rn = MIN(c, CAST(c * ${p} AS INTEGER) + 1) THEN ms END)`;
  const api = new Map(db.all<Record<string, string | number>>(
    `SELECT b, COUNT(*) AS n, SUM(status >= 500) AS e5, SUM(status >= 400 AND status < 500) AS e4, AVG(ms) AS avg, MAX(ms) AS max, ${rank(0.5)} AS p50, ${rank(0.95)} AS p95, ${rank(0.99)} AS p99
     FROM (SELECT ${key} AS b, status, ms, ROW_NUMBER() OVER (PARTITION BY ${key} ORDER BY ms) AS rn, COUNT(*) OVER (PARTITION BY ${key}) AS c FROM request_log WHERE ${REAL} AND at >= ? AND at < ?) GROUP BY b`, range,
  ).map((r) => [r.b as string, r]));
  const pages = new Map(db.all<{ b: string; n: number; v: number }>(`SELECT ${key} AS b, COUNT(*) AS n, COUNT(DISTINCT visitor_id) AS v FROM request_log WHERE kind = 'page' AND at >= ? AND at < ? GROUP BY b`, range).map((r) => [r.b, r]));
  const tally = (sql: string) => new Map(db.all<{ b: string; n: number }>(sql, range).map((r) => [r.b, num(r.n)]));
  const firsts = tally(`SELECT ${key} AS b, COUNT(*) AS n FROM (SELECT MIN(at) AS at FROM request_log WHERE kind = 'page' GROUP BY visitor_id) WHERE at >= ? AND at < ? GROUP BY b`);
  const signups = tally(`SELECT ${istKey('created_at', unit)} AS b, COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ? GROUP BY b`);
  const plans = tally(`SELECT ${istKey('created_at', unit)} AS b, COUNT(*) AS n FROM plan_runs WHERE status = 'done' AND created_at >= ? AND created_at < ? GROUP BY b`);

  const next = (t: number) => {
    if (unit !== 'month') return t + STEP[unit];
    const d = new Date(t + IST_MS);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - IST_MS;
  };
  const first = new Date(from + IST_MS);
  const start = unit === 'month' ? Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1) - IST_MS : Math.floor((from + IST_MS) / STEP[unit]) * STEP[unit] - IST_MS;
  const out: TrafficPoint[] = [];
  for (let t = start; t < to; t = next(t)) {
    const b = new Date(t + IST_MS).toISOString().replace('T', ' ').slice(0, CUT[unit]);
    const r = api.get(b);
    const v = pages.get(b);
    out.push({
      at: iso(t), until: iso(next(t)), visitors: num(v?.v), newVisitors: firsts.get(b) ?? 0, pageViews: num(v?.n), requests: num(r?.n), errors: num(r?.e5), clientErrors: num(r?.e4),
      avgMs: r ? oneDecimal(r.avg) : null, p50Ms: r ? oneDecimal(r.p50) : null, p95Ms: r ? oneDecimal(r.p95) : null, p99Ms: r ? oneDecimal(r.p99) : null, maxMs: r ? oneDecimal(r.max) : null,
      signups: signups.get(b) ?? 0, plans: plans.get(b) ?? 0,
    });
  }
  return out;
}

/* ------------------------------------------------------------------------------------------
 * Live: what is happening right now
 * ---------------------------------------------------------------------------------------- */

export function live(db: Database, principal: Principal, pool: PlanPool, telemetry: Telemetry) {
  requireAdmin(principal);
  telemetry.flush();
  const now = Date.now();
  const since5 = iso(now - 5 * 60_000);
  const since60 = iso(now - 60 * 60_000);
  const today = istDayStart(now);

  const series = trafficSeries(db, now - 59 * 60_000, now + 1, 'minute');

  const lastHourWhere = `${REAL} AND at >= ?`;
  const hourTotals = db.one<{ n: number; e: number; avg: number; max: number }>(`SELECT COUNT(*) AS n, SUM(status >= 500) AS e, AVG(ms) AS avg, MAX(ms) AS max FROM request_log WHERE ${lastHourWhere}`, [since60])!;

  // Everyone here now, with or without an account: one row per browser that was active in the last 5 minutes and
  // either opened a page or is signed in (a lone API call without either is a script, not a person).
  const online = db.all<Record<string, string | number | null>>(
    `SELECT a.visitor_id, a.last, p.path, p.at AS opened_at, p.ip, p.ua, p.city, p.country, u.id AS user_id, u.name, u.email,
            (SELECT COUNT(*) FROM request_log x WHERE x.visitor_id = a.visitor_id AND x.kind = 'page' AND x.at >= ?) AS pages,
            (SELECT MIN(x.at) FROM request_log x WHERE x.visitor_id = a.visitor_id AND x.kind = 'page') AS first_at,
            (SELECT x.referrer FROM request_log x WHERE x.visitor_id = a.visitor_id AND x.kind = 'page' ORDER BY x.id LIMIT 1) AS source
     FROM (SELECT visitor_id, MAX(at) AS last, MAX(user_id) AS user_id FROM request_log WHERE internal = 0 AND visitor_id IS NOT NULL AND at >= ? GROUP BY visitor_id) a
     LEFT JOIN request_log p ON p.id = (SELECT MAX(x.id) FROM request_log x WHERE x.visitor_id = a.visitor_id AND x.kind = 'page')
     LEFT JOIN users u ON u.id = a.user_id
     WHERE p.id IS NOT NULL OR u.id IS NOT NULL
     ORDER BY a.last DESC`, [today, since5],
  ).map((r) => ({ visitorId: r.visitor_id as string, userId: (r.user_id as string | null) ?? null, name: (r.name as string | null) ?? null, email: (r.email as string | null) ?? null, path: (r.path as string | null) ?? null, openedAt: (r.opened_at as string | null) ?? null, firstAt: (r.first_at as string | null) ?? null, lastAt: r.last as string, pagesToday: num(r.pages), source: (r.source as string | null) ?? 'Direct', ip: r.ip as string | null, city: r.city as string | null, country: r.country as string | null, device: describeDevice(r.ua as string | null).label }));
  const signedIn5 = online.filter((o) => o.userId).length;
  const lastMinute = num(db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM request_log WHERE ${REAL} AND at >= ?`, [iso(now - 60_000)])!.n);

  const recent = db.all<Record<string, string | number | null>>(
    `SELECT r.id, r.at, r.kind, r.method, r.route, r.path, r.status, r.ms, r.ip, r.city, r.country, r.ua, r.visitor_id, u.name, u.email
     FROM request_log r LEFT JOIN users u ON u.id = r.user_id WHERE r.internal = 0 ORDER BY r.id DESC LIMIT 40`,
  ).map(requestRow);

  const running = db.all<Record<string, string | number | null>>(
    `SELECT p.id, p.depth, p.created_at, u.name, u.email, t.title, t.city_id FROM plan_runs p LEFT JOIN users u ON u.id = p.user_id LEFT JOIN trips t ON t.id = p.trip_id WHERE p.status = 'running' ORDER BY p.created_at`,
  ).map((r) => ({ id: r.id as string, depth: r.depth as string, startedAt: r.created_at as string, who: (r.name as string) ?? 'API key', email: r.email as string | null, trip: r.title as string | null, city: r.city_id as string | null }));

  const count = (sql: string, params: Array<string | number> = []) => num(db.one<{ n: number }>(sql, params)!.n);
  return {
    generatedAt: nowIso(),
    online: { people: online.length, signedIn: signedIn5, anonymous: online.length - signedIn5, list: online.slice(0, 200) },
    rpm: lastMinute,
    series,
    recent,
    lastHour: { requests: num(hourTotals.n), serverErrors: num(hourTotals.e), errorRate: hourTotals.n ? Math.round((num(hourTotals.e) / num(hourTotals.n)) * 1000) / 10 : 0, avgMs: oneDecimal(hourTotals.avg), maxMs: oneDecimal(hourTotals.max), p50Ms: percentile(db, lastHourWhere, [since60], 0.5), p95Ms: percentile(db, lastHourWhere, [since60], 0.95), p99Ms: percentile(db, lastHourWhere, [since60], 0.99) },
    planner: { ...pool.stats(), running },
    today: {
      since: today,
      visitors: count(`SELECT COUNT(DISTINCT visitor_id) AS n FROM request_log WHERE kind = 'page' AND at >= ?`, [today]),
      pageViews: count(`SELECT COUNT(*) AS n FROM request_log WHERE kind = 'page' AND at >= ?`, [today]),
      requests: count(`SELECT COUNT(*) AS n FROM request_log WHERE ${REAL} AND at >= ?`, [today]),
      signups: count('SELECT COUNT(*) AS n FROM users WHERE created_at >= ? AND deleted_at IS NULL', [today]),
      logins: count(`SELECT COUNT(*) AS n FROM audit_log WHERE action = 'account.signed_in' AND created_at >= ?`, [today]),
      plans: count("SELECT COUNT(*) AS n FROM plan_runs WHERE status = 'done' AND created_at >= ?", [today]),
      trips: count('SELECT COUNT(*) AS n FROM trips WHERE created_at >= ?', [today]),
      revenuePaise: count("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= ?", [today]),
      errors: count(`SELECT COUNT(*) AS n FROM request_log WHERE ${REAL} AND status >= 500 AND at >= ?`, [today]),
    },
  };
}

function requestRow(r: Record<string, string | number | null>) {
  return {
    id: num(r.id),
    at: r.at as string,
    kind: r.kind as 'api' | 'page',
    method: r.method as string,
    route: r.route as string,
    path: r.path as string,
    status: num(r.status),
    ms: num(r.ms),
    ip: (r.ip as string | null) ?? null,
    city: (r.city as string | null) ?? null,
    country: (r.country as string | null) ?? null,
    device: describeDevice(r.ua as string | null).label,
    visitorId: (r.visitor_id as string | null) ?? null,
    user: r.name ? { name: r.name as string, email: r.email as string } : null,
  };
}

/* ------------------------------------------------------------------------------------------
 * Overview: growth, funnel, revenue, where the product is used
 * ---------------------------------------------------------------------------------------- */

export function overview(db: Database, principal: Principal, daysInput: number) {
  requireAdmin(principal);
  const days = clamp(daysInput, 1, 365);
  const labels = dayLabels(days);
  const start = iso(Date.parse(istDayStart()) - (days - 1) * 86_400_000);
  const prevStart = iso(Date.parse(start) - days * 86_400_000);
  const count = (sql: string, params: Array<string | number> = []) => num(db.one<{ n: number }>(sql, params)!.n);

  const metric = (sql: (c: string) => string, column: string) => {
    const map = dailySeries(db, sql(column), days, [start]);
    return labels.map((day) => ({ day, value: map.get(day) ?? 0 }));
  };
  const series = {
    visitors: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(DISTINCT visitor_id) AS n FROM request_log WHERE kind = 'page' AND at >= ? GROUP BY day`, 'at'),
    pageViews: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(*) AS n FROM request_log WHERE kind = 'page' AND at >= ? GROUP BY day`, 'at'),
    requests: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(*) AS n FROM request_log WHERE ${REAL} AND at >= ? GROUP BY day`, 'at'),
    signups: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND created_at >= ? GROUP BY day`, 'created_at'),
    plans: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(*) AS n FROM plan_runs WHERE status = 'done' AND created_at >= ? GROUP BY day`, 'created_at'),
    trips: metric((c) => `SELECT ${istDay(c)} AS day, COUNT(*) AS n FROM trips WHERE created_at >= ? GROUP BY day`, 'created_at'),
    revenuePaise: metric((c) => `SELECT ${istDay(c)} AS day, SUM(amount_paise) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= ? GROUP BY day`, 'paid_at'),
  };

  const range = (sql: string) => ({ now: count(sql.replace('{A}', '?').replace('{B}', "'9999'"), [start]), before: count(sql.replace('{A}', '?').replace('{B}', '?'), [prevStart, start]) });
  const kpi = {
    visitors: range("SELECT COUNT(DISTINCT visitor_id) AS n FROM request_log WHERE kind = 'page' AND at >= {A} AND at < {B}"),
    signups: range('SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL AND created_at >= {A} AND created_at < {B}'),
    plans: range("SELECT COUNT(*) AS n FROM plan_runs WHERE status = 'done' AND created_at >= {A} AND created_at < {B}"),
    revenuePaise: range("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= {A} AND paid_at < {B}"),
  };

  const funnel = {
    visitors: kpi.visitors.now,
    signups: kpi.signups.now,
    planned: count("SELECT COUNT(DISTINCT user_id) AS n FROM plan_runs WHERE status = 'done' AND user_id IS NOT NULL AND created_at >= ?", [start]),
    paid: count("SELECT COUNT(DISTINCT workspace_id) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= ?", [start]),
  };

  const cities = db.all<{ city_id: string; trips: number; plans: number; avg_days: number }>(
    `SELECT t.city_id, COUNT(*) AS trips, COALESCE(SUM(t.latest_version > 0), 0) AS plans, AVG(t.days) AS avg_days FROM trips t WHERE t.created_at >= ? GROUP BY t.city_id ORDER BY trips DESC`, [start],
  ).map((r) => ({ cityId: r.city_id, trips: num(r.trips), planned: num(r.plans), avgDays: Math.round(num(r.avg_days) * 10) / 10 }));

  const planMix = db.all<{ plan_id: string; n: number }>("SELECT plan_id, COUNT(*) AS n FROM subscriptions WHERE plan_id = 'free' OR current_period_end > ? GROUP BY plan_id", [nowIso()]).map((r) => ({ plan: r.plan_id, workspaces: num(r.n) }));
  const depthMix = db.all<{ depth: string; n: number }>("SELECT depth, COUNT(*) AS n FROM plan_runs WHERE status = 'done' AND created_at >= ? GROUP BY depth", [start]).map((r) => ({ depth: r.depth, runs: num(r.n) }));
  const elapsed = db.one<{ avg: number; max: number }>("SELECT AVG(elapsed_ms) AS avg, MAX(elapsed_ms) AS max FROM plan_runs WHERE status = 'done' AND created_at >= ?", [start])!;

  return {
    days,
    since: start,
    totals: {
      users: count('SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL'),
      disabledUsers: count('SELECT COUNT(*) AS n FROM users WHERE disabled_at IS NOT NULL AND deleted_at IS NULL'),
      unverified: count('SELECT COUNT(*) AS n FROM users WHERE email_verified_at IS NULL AND deleted_at IS NULL'),
      workspaces: count('SELECT COUNT(*) AS n FROM workspaces'),
      suspendedWorkspaces: count("SELECT COUNT(*) AS n FROM workspaces WHERE state = 'suspended'"),
      agencies: count("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'agency'"),
      trips: count('SELECT COUNT(*) AS n FROM trips'),
      planRuns: count("SELECT COUNT(*) AS n FROM plan_runs WHERE status = 'done'"),
      activeKeys: count('SELECT COUNT(*) AS n FROM api_keys WHERE revoked_at IS NULL'),
      activeShares: count("SELECT COUNT(*) AS n FROM share_links WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)", [nowIso()]),
      revenuePaise: count("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay'"),
      demoRevenuePaise: count("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'demo'"),
      feedbackConsented: count('SELECT COUNT(*) AS n FROM feedback WHERE consent_model = 1'),
    },
    kpi,
    series,
    funnel,
    cities,
    planMix,
    depthMix,
    planTime: { avgMs: Math.round(num(elapsed.avg)), maxMs: num(elapsed.max) },
  };
}

/* ------------------------------------------------------------------------------------------
 * Users: who came, from where, what they did
 * ---------------------------------------------------------------------------------------- */

const USER_SORTS: Record<string, string> = {
  newest: 'u.created_at DESC',
  seen: 'COALESCE(u.last_seen_at, u.created_at) DESC',
  plans: 'plans DESC, u.created_at DESC',
  trips: 'trips DESC, u.created_at DESC',
  spend: 'spend DESC, u.created_at DESC',
};

export function users(db: Database, principal: Principal, opts: { q: string; sort: string; filter: string; page: number }) {
  requireAdmin(principal);
  const like = `%${opts.q.replace(/[%_]/g, '')}%`;
  const where = ['(u.name LIKE ? OR u.email LIKE ? OR COALESCE(u.last_ip, \'\') LIKE ? OR COALESCE(u.last_city, \'\') LIKE ? OR COALESCE(u.home_city, \'\') LIKE ?)'];
  const params: Array<string | number> = [like, like, like, like, like];
  const now = nowIso();
  if (opts.filter === 'active7d') {
    where.push('u.last_seen_at >= ?');
    params.push(iso(Date.now() - 7 * 86_400_000));
  } else if (opts.filter === 'disabled') where.push('u.disabled_at IS NOT NULL');
  else if (opts.filter === 'unverified') where.push('u.email_verified_at IS NULL');
  else if (opts.filter === 'new7d') {
    where.push('u.created_at >= ?');
    params.push(iso(Date.now() - 7 * 86_400_000));
  } else if (opts.filter === 'paid') where.push('spend > 0');
  else if (opts.filter === 'never-planned') where.push('plans = 0');
  const base = `
    SELECT u.id, u.name, u.email, u.created_at, u.email_verified_at, u.disabled_at, u.disabled_reason, u.home_city, u.last_seen_at, u.last_ip, u.last_country, u.last_city,
           u.signup_ip, u.signup_country, u.signup_city, u.signup_ref, u.signup_ua,
           (SELECT COUNT(*) FROM trips t WHERE t.created_by = u.id) AS trips,
           (SELECT COUNT(*) FROM plan_runs p WHERE p.user_id = u.id AND p.status = 'done') AS plans,
           (SELECT COALESCE(SUM(amount_paise), 0) FROM billing_orders o WHERE o.created_by = u.id AND o.status = 'paid' AND o.gateway = 'razorpay') AS spend,
           (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > '${now}') AS sessions,
           (SELECT COALESCE(s.plan_id, 'free') FROM workspaces w JOIN subscriptions s ON s.workspace_id = w.id WHERE w.owner_id = u.id AND w.kind = 'personal' LIMIT 1) AS plan
    FROM users u WHERE u.deleted_at IS NULL`;
  const pageSize = 50;
  const filtered = `SELECT * FROM (${base}) u WHERE ${where.join(' AND ')}`;
  const sort = USER_SORTS[opts.sort] ?? USER_SORTS.newest!;
  const totalRows = num(db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM (${filtered})`, params)!.n);
  const rows = db.all<Record<string, string | number | null>>(`${filtered} ORDER BY ${sort} LIMIT ${pageSize} OFFSET ?`, [...params, Math.max(0, opts.page) * pageSize]);
  return {
    total: totalRows,
    pageSize,
    items: rows.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      email: r.email as string,
      createdAt: r.created_at as string,
      verified: Boolean(r.email_verified_at),
      disabled: Boolean(r.disabled_at),
      disabledReason: (r.disabled_reason as string | null) ?? null,
      homeCity: (r.home_city as string | null) ?? null,
      lastSeenAt: (r.last_seen_at as string | null) ?? null,
      lastIp: (r.last_ip as string | null) ?? null,
      lastLocation: place(r.last_city as string | null, r.last_country as string | null),
      signupIp: (r.signup_ip as string | null) ?? null,
      signupLocation: place(r.signup_city as string | null, r.signup_country as string | null),
      source: (r.signup_ref as string | null) ?? 'Direct',
      device: describeDevice(r.signup_ua as string | null).label,
      trips: num(r.trips),
      plans: num(r.plans),
      spendPaise: num(r.spend),
      sessions: num(r.sessions),
      plan: (r.plan as string | null) ?? 'free',
    })),
  };
}

const place = (city: string | null, country: string | null) => [city, country].filter(Boolean).join(', ') || null;

export function userDetail(db: Database, principal: Principal, id: string) {
  requireAdmin(principal);
  const user = db.one<Record<string, string | number | null>>('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
  if (!user) throw new HttpError(404, 'User not found.');
  const now = nowIso();
  const workspaces = db.all<Record<string, string | number | null>>(
    `SELECT w.id, w.name, w.kind, w.state, m.role, COALESCE(s.plan_id, 'free') AS plan_id, s.current_period_end, COALESCE(c.deep_credits, 0) AS credits,
            (SELECT COUNT(*) FROM trips t WHERE t.workspace_id = w.id) AS trips, (SELECT COUNT(*) FROM memberships x WHERE x.workspace_id = w.id) AS members
     FROM memberships m JOIN workspaces w ON w.id = m.workspace_id LEFT JOIN subscriptions s ON s.workspace_id = w.id LEFT JOIN credits c ON c.workspace_id = w.id WHERE m.user_id = ? ORDER BY w.created_at`, [id],
  ).map((w) => ({ id: w.id as string, name: w.name as string, kind: w.kind as string, state: w.state as string, role: w.role as string, plan: w.plan_id as string, periodEnd: (w.current_period_end as string | null) ?? null, deepCredits: num(w.credits), trips: num(w.trips), members: num(w.members) }));
  const sessions = db.all<Record<string, string | null>>('SELECT id, user_agent, ip, created_at, last_seen_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC', [id, now])
    .map((s) => ({ id: s.id!, device: describeDevice(s.user_agent).label, ip: s.ip, createdAt: s.created_at!, lastSeenAt: s.last_seen_at! }));
  const trips = db.all<Record<string, string | number | null>>(
    `SELECT t.id, t.title, t.city_id, t.days, t.start_date, t.latest_version, t.summary_json, t.created_at, t.updated_at, t.archived_at, w.name AS workspace FROM trips t JOIN workspaces w ON w.id = t.workspace_id WHERE t.created_by = ? ORDER BY t.created_at DESC LIMIT 100`, [id],
  ).map((t) => ({ id: t.id as string, title: t.title as string, cityId: t.city_id as string, days: num(t.days), startDate: t.start_date as string, versions: num(t.latest_version), summary: parseJson<Record<string, unknown> | null>(t.summary_json as string | null, null), createdAt: t.created_at as string, updatedAt: t.updated_at as string, archived: Boolean(t.archived_at), workspace: t.workspace as string }));
  const runs = db.all<Record<string, string | number | null>>(
    `SELECT p.id, p.depth, p.source, p.status, p.created_at, p.elapsed_ms, t.title FROM plan_runs p LEFT JOIN trips t ON t.id = p.trip_id WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 50`, [id],
  ).map((r) => ({ id: r.id as string, depth: r.depth as string, source: r.source as string, status: r.status as string, at: r.created_at as string, elapsedMs: r.elapsed_ms === null ? null : num(r.elapsed_ms), trip: (r.title as string | null) ?? null }));
  const orders = db.all<Record<string, string | number | null>>('SELECT id, product, amount_paise, gateway, status, created_at, paid_at FROM billing_orders WHERE created_by = ? ORDER BY created_at DESC LIMIT 30', [id])
    .map((o) => ({ id: o.id as string, product: o.product as string, amountPaise: num(o.amount_paise), gateway: o.gateway as string, status: o.status as string, createdAt: o.created_at as string, paidAt: (o.paid_at as string | null) ?? null }));
  const keys = db.all<Record<string, string | null>>('SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, w.name AS workspace FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id WHERE k.created_by = ? AND k.revoked_at IS NULL', [id])
    .map((k) => ({ id: k.id!, name: k.name!, prefix: k.prefix!, createdAt: k.created_at!, lastUsedAt: k.last_used_at, workspace: k.workspace! }));
  const activity = db.all<Record<string, string | null>>('SELECT id, action, target, meta_json, ip, created_at FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT 60', [id])
    .map((a) => ({ id: num(a.id), action: a.action!, target: a.target, meta: parseJson(a.meta_json, null), ip: a.ip, at: a.created_at! }));
  const requests = db.all<Record<string, string | number | null>>(
    `SELECT r.id, r.at, r.kind, r.method, r.route, r.path, r.status, r.ms, r.ip, r.city, r.country, r.ua, NULL AS name, NULL AS email FROM request_log r WHERE r.user_id = ? AND r.internal = 0 ORDER BY r.id DESC LIMIT 100`, [id],
  ).map(requestRow);
  const ips = db.all<Record<string, string | number | null>>(
    `SELECT ip, COUNT(*) AS n, MAX(at) AS last, MAX(city) AS city, MAX(country) AS country FROM request_log WHERE user_id = ? AND ip IS NOT NULL GROUP BY ip ORDER BY last DESC LIMIT 10`, [id],
  ).map((r) => ({ ip: r.ip as string, requests: num(r.n), lastAt: r.last as string, location: place(r.city as string | null, r.country as string | null) }));
  const topRoutes = db.all<{ route: string; n: number }>(`SELECT route, COUNT(*) AS n FROM request_log WHERE user_id = ? AND internal = 0 GROUP BY route ORDER BY n DESC LIMIT 8`, [id]).map((r) => ({ route: r.route, requests: num(r.n) }));
  const totals = db.one<{ n: number; first: string | null; errors: number }>('SELECT COUNT(*) AS n, MIN(at) AS first, SUM(status >= 500) AS errors FROM request_log WHERE user_id = ? AND internal = 0', [id])!;
  return {
    user: {
      id: user.id as string, name: user.name as string, email: user.email as string, phone: (user.phone as string | null) ?? null, homeCity: (user.home_city as string | null) ?? null, bio: (user.bio as string | null) ?? null,
      createdAt: user.created_at as string, verified: Boolean(user.email_verified_at), marketingOptIn: Boolean(user.marketing_opt_in),
      disabled: Boolean(user.disabled_at), disabledAt: (user.disabled_at as string | null) ?? null, disabledReason: (user.disabled_reason as string | null) ?? null,
      lastSeenAt: (user.last_seen_at as string | null) ?? null, lastIp: (user.last_ip as string | null) ?? null, lastLocation: place(user.last_city as string | null, user.last_country as string | null),
      signupIp: (user.signup_ip as string | null) ?? null, signupLocation: place(user.signup_city as string | null, user.signup_country as string | null), signupDevice: describeDevice(user.signup_ua as string | null).label, source: (user.signup_ref as string | null) ?? 'Direct',
    },
    stats: { requests: num(totals.n), firstRequestAt: totals.first, serverErrors: num(totals.errors) },
    workspaces, sessions, trips, runs, orders, keys, activity, requests, ips, topRoutes,
  };
}

/* ------------------------------------------------------------------------------------------
 * Trips across the platform
 * ---------------------------------------------------------------------------------------- */

export function trips(db: Database, principal: Principal, opts: { q: string; cityId: string; page: number }) {
  requireAdmin(principal);
  const like = `%${opts.q.replace(/[%_]/g, '')}%`;
  const where = ['(t.title LIKE ? OR COALESCE(t.client_name, \'\') LIKE ? OR u.email LIKE ? OR u.name LIKE ?)'];
  const params: Array<string | number> = [like, like, like, like];
  if (opts.cityId) {
    where.push('t.city_id = ?');
    params.push(opts.cityId);
  }
  const from = `FROM trips t JOIN users u ON u.id = t.created_by JOIN workspaces w ON w.id = t.workspace_id WHERE ${where.join(' AND ')}`;
  const pageSize = 50;
  const total = num(db.one<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, params)!.n);
  const rows = db.all<Record<string, string | number | null>>(
    `SELECT t.id, t.title, t.client_name, t.city_id, t.days, t.start_date, t.latest_version, t.summary_json, t.created_at, t.updated_at, t.archived_at, u.id AS user_id, u.name AS user_name, u.email, w.name AS workspace, w.kind,
            (SELECT COUNT(*) FROM share_links s WHERE s.trip_id = t.id AND s.revoked_at IS NULL) AS shares, (SELECT COALESCE(SUM(views), 0) FROM share_links s WHERE s.trip_id = t.id) AS views,
            (SELECT COUNT(*) FROM feedback f WHERE f.trip_id = t.id) AS feedback
     ${from} ORDER BY t.created_at DESC LIMIT ${pageSize} OFFSET ?`, [...params, Math.max(0, opts.page) * pageSize],
  );
  const byCity = db.all<{ city_id: string; n: number }>('SELECT city_id, COUNT(*) AS n FROM trips GROUP BY city_id ORDER BY n DESC').map((r) => ({ cityId: r.city_id, trips: num(r.n) }));
  return {
    total, pageSize, byCity,
    items: rows.map((t) => ({
      id: t.id as string, title: t.title as string, clientName: (t.client_name as string | null) ?? null, cityId: t.city_id as string, days: num(t.days), startDate: t.start_date as string, versions: num(t.latest_version),
      summary: parseJson<Record<string, unknown> | null>(t.summary_json as string | null, null), createdAt: t.created_at as string, updatedAt: t.updated_at as string, archived: Boolean(t.archived_at),
      owner: { id: t.user_id as string, name: t.user_name as string, email: t.email as string }, workspace: t.workspace as string, workspaceKind: t.kind as string, shares: num(t.shares), shareViews: num(t.views), feedback: num(t.feedback),
    })),
  };
}

/* ------------------------------------------------------------------------------------------
 * Traffic
 * ---------------------------------------------------------------------------------------- */

/** The period asked for: a start and an end instant ("all" starts at the first record), or the last `hours`. */
function periodOf(db: Database, f: { hours: number; from: string; to: string }): { from: number; to: number } {
  const now = Date.now();
  const end = f.to ? Date.parse(f.to) : now + 1;
  const start = f.from === 'all' ? Date.parse(db.one<{ at: string | null }>('SELECT MIN(at) AS at FROM request_log')!.at ?? iso(now - 86_400_000)) : f.from ? Date.parse(f.from) : now - clamp(f.hours, 1, 24 * 90) * 3_600_000;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new HttpError(400, 'That period is not valid.');
  // Nothing is recorded in the future, and ten years back is further than any record.
  return { from: Math.max(start, now - 3650 * 86_400_000), to: Math.max(Math.min(end, now + 86_400_000), start + 1) };
}

export function traffic(db: Database, principal: Principal, f: { hours: number; from: string; to: string }) {
  requireAdmin(principal);
  const period = periodOf(db, f);
  const since = iso(period.from);
  const until = iso(period.to);
  const range = [since, until];
  const unit = unitFor(period.to - period.from - 1);
  const where = `${REAL} AND at >= ? AND at < ?`;
  const totals = db.one<{ n: number; e5: number; e4: number; avg: number; max: number; bytes: number; users: number; ips: number }>(
    `SELECT COUNT(*) AS n, SUM(status >= 500) AS e5, SUM(status >= 400 AND status < 500) AS e4, AVG(ms) AS avg, MAX(ms) AS max, SUM(bytes) AS bytes, COUNT(DISTINCT user_id) AS users, COUNT(DISTINCT ip) AS ips FROM request_log WHERE ${where}`, range,
  )!;
  const pages = db.one<{ views: number; visitors: number }>("SELECT COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS visitors FROM request_log WHERE kind = 'page' AND at >= ? AND at < ?", range)!;
  const series = trafficSeries(db, period.from, period.to, unit);
  const routes = db.all<Record<string, string | number>>(
    `SELECT route, COUNT(*) AS n, SUM(status >= 500) AS e5, SUM(status >= 400 AND status < 500) AS e4, AVG(ms) AS avg, MAX(ms) AS max FROM request_log WHERE ${where} GROUP BY route ORDER BY n DESC LIMIT 60`, range,
  ).map((r) => ({ route: r.route as string, requests: num(r.n), serverErrors: num(r.e5), clientErrors: num(r.e4), avgMs: Math.round(num(r.avg) * 10) / 10, maxMs: oneDecimal(r.max), p95Ms: percentile(db, `${where} AND route = ?`, [...range, r.route as string], 0.95) }));
  const statusClasses = db.all<{ c: number; n: number }>(`SELECT status / 100 AS c, COUNT(*) AS n FROM request_log WHERE ${where} GROUP BY c ORDER BY c`, range).map((r) => ({ class: `${num(r.c)}xx`, requests: num(r.n) }));
  const topPages = db.all<{ path: string; n: number; v: number }>("SELECT path, COUNT(*) AS n, COUNT(DISTINCT visitor_id) AS v FROM request_log WHERE kind = 'page' AND at >= ? AND at < ? GROUP BY path ORDER BY n DESC LIMIT 15", range).map((r) => ({ path: r.path, views: num(r.n), visitors: num(r.v) }));
  const referrers = db.all<{ r: string | null; v: number }>("SELECT COALESCE(referrer, 'Direct') AS r, COUNT(DISTINCT visitor_id) AS v FROM request_log WHERE kind = 'page' AND at >= ? AND at < ? GROUP BY r ORDER BY v DESC LIMIT 12", range).map((r) => ({ source: r.r ?? 'Direct', visitors: num(r.v) }));
  const countries = db.all<{ c: string | null; v: number; n: number }>("SELECT COALESCE(country, 'Unknown') AS c, COUNT(DISTINCT COALESCE(visitor_id, ip)) AS v, COUNT(*) AS n FROM request_log WHERE internal = 0 AND at >= ? AND at < ? GROUP BY c ORDER BY v DESC LIMIT 12", range).map((r) => ({ country: r.c ?? 'Unknown', people: num(r.v), requests: num(r.n) }));
  const cities = db.all<{ c: string; k: string | null; v: number }>("SELECT city AS c, MAX(country) AS k, COUNT(DISTINCT COALESCE(visitor_id, ip)) AS v FROM request_log WHERE internal = 0 AND city IS NOT NULL AND at >= ? AND at < ? GROUP BY city ORDER BY v DESC LIMIT 12", range).map((r) => ({ city: r.c, country: r.k, people: num(r.v) }));
  const uaRows = db.all<{ ua: string | null; v: number }>("SELECT ua, COUNT(DISTINCT COALESCE(visitor_id, ip)) AS v FROM request_log WHERE internal = 0 AND kind = 'page' AND at >= ? AND at < ? GROUP BY ua LIMIT 2000", range);
  const tally = (pick: (d: ReturnType<typeof describeDevice>) => string) => {
    const map = new Map<string, number>();
    for (const r of uaRows) {
      const key = pick(describeDevice(r.ua));
      map.set(key, (map.get(key) ?? 0) + num(r.v));
    }
    return [...map].map(([name, people]) => ({ name, people })).sort((a, b) => b.people - a.people);
  };
  const hourOfDay = Array.from({ length: 24 }, (_, hour) => ({ hour, requests: 0, visitors: 0 }));
  for (const r of db.all<{ h: string; n: number }>(`SELECT strftime('%H', datetime(at, ${IST})) AS h, COUNT(*) AS n FROM request_log WHERE ${where} GROUP BY h`, range)) hourOfDay[Number(r.h)]!.requests = num(r.n);
  for (const r of db.all<{ h: string; n: number }>(`SELECT strftime('%H', datetime(at, ${IST})) AS h, COUNT(DISTINCT visitor_id) AS n FROM request_log WHERE kind = 'page' AND at >= ? AND at < ? GROUP BY h`, range)) hourOfDay[Number(r.h)]!.visitors = num(r.n);
  const slowest = db.all<Record<string, string | number | null>>(
    'SELECT r.id, r.at, r.kind, r.method, r.route, r.path, r.status, r.ms, r.ip, r.city, r.country, r.ua, r.visitor_id, u.name, u.email FROM request_log r LEFT JOIN users u ON u.id = r.user_id WHERE r.kind = \'api\' AND r.internal = 0 AND r.at >= ? AND r.at < ? ORDER BY r.ms DESC LIMIT 10', range,
  ).map(requestRow);
  const topIps = db.all<Record<string, string | number | null>>(`SELECT ip, COUNT(*) AS n, SUM(status >= 400) AS bad, MAX(city) AS city, MAX(country) AS country, COUNT(DISTINCT user_id) AS users FROM request_log WHERE ${where} AND ip IS NOT NULL GROUP BY ip ORDER BY n DESC LIMIT 10`, range)
    .map((r) => ({ ip: r.ip as string, requests: num(r.n), failed: num(r.bad), users: num(r.users), location: place(r.city as string | null, r.country as string | null) }));
  const visits = db.all<Record<string, string | number | null>>(
    `SELECT r.id, r.at, r.visitor_id, r.path, r.referrer, r.ip, r.city, r.country, r.ua, u.id AS user_id, u.name FROM request_log r LEFT JOIN users u ON u.id = r.user_id
     WHERE r.kind = 'page' AND r.at >= ? AND r.at < ? ORDER BY r.id DESC LIMIT 300`, range,
  ).map((r) => ({ id: num(r.id), at: r.at as string, visitorId: r.visitor_id as string, userId: (r.user_id as string | null) ?? null, name: (r.name as string | null) ?? null, path: r.path as string, source: r.referrer as string | null, ip: r.ip as string | null, city: r.city as string | null, country: r.country as string | null, device: describeDevice(r.ua as string | null).label }));
  const kept = db.one<{ n: number; first: string | null; last: string | null }>('SELECT COUNT(*) AS n, MIN(at) AS first, MAX(at) AS last FROM request_log')!;
  const n = num(totals.n);
  return {
    unit, since, until, visits, saved: { records: num(kept.n), first: kept.first, last: kept.last },
    totals: { requests: n, serverErrors: num(totals.e5), clientErrors: num(totals.e4), errorRate: n ? Math.round((num(totals.e5) / n) * 1000) / 10 : 0, avgMs: Math.round(num(totals.avg) * 10) / 10, maxMs: oneDecimal(totals.max), p50Ms: percentile(db, where, range, 0.5), p95Ms: percentile(db, where, range, 0.95), p99Ms: percentile(db, where, range, 0.99), bytes: num(totals.bytes), users: num(totals.users), ips: num(totals.ips), pageViews: num(pages.views), visitors: num(pages.visitors) },
    series, routes, statusClasses, topPages, referrers, countries, cities, browsers: tally((d) => d.browser), systems: tally((d) => d.os), deviceKinds: tally((d) => d.kind), hourOfDay, slowest, topIps,
  };
}

export interface RequestFilter { userId: string; visitorId: string; route: string; ip: string; status: string; kind: string; includeInternal: boolean; before: number | null }

export function requests(db: Database, principal: Principal, f: RequestFilter) {
  requireAdmin(principal);
  const where: string[] = ['r.id < ?'];
  const params: Array<string | number> = [f.before ?? Number.MAX_SAFE_INTEGER];
  if (!f.includeInternal) where.push('r.internal = 0');
  if (f.userId) { where.push('r.user_id = ?'); params.push(f.userId); }
  if (f.visitorId) { where.push('r.visitor_id = ?'); params.push(f.visitorId); }
  if (f.route) { where.push('(r.route LIKE ? OR r.path LIKE ?)'); params.push(`%${f.route}%`, `%${f.route}%`); }
  if (f.ip) { where.push('r.ip = ?'); params.push(f.ip); }
  if (f.kind === 'api' || f.kind === 'page') { where.push('r.kind = ?'); params.push(f.kind); }
  if (f.status === 'errors') where.push('r.status >= 400');
  else if (f.status === 'server') where.push('r.status >= 500');
  const rows = db.all<Record<string, string | number | null>>(
    `SELECT r.id, r.at, r.kind, r.method, r.route, r.path, r.status, r.ms, r.ip, r.city, r.country, r.ua, r.visitor_id, u.name, u.email FROM request_log r LEFT JOIN users u ON u.id = r.user_id WHERE ${where.join(' AND ')} ORDER BY r.id DESC LIMIT 101`, params,
  );
  return { items: rows.slice(0, 100).map(requestRow), nextBefore: rows.length > 100 ? num(rows[99]!.id) : null };
}

/* ------------------------------------------------------------------------------------------
 * Revenue
 * ---------------------------------------------------------------------------------------- */

export function revenue(db: Database, principal: Principal, daysInput: number) {
  requireAdmin(principal);
  const days = clamp(daysInput, 1, 365);
  const start = iso(Date.parse(istDayStart()) - (days - 1) * 86_400_000);
  const labels = dayLabels(days);
  const map = dailySeries(db, `SELECT ${istDay('paid_at')} AS day, SUM(amount_paise) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= ? GROUP BY day`, days, [start]);
  const byProduct = db.all<{ product: string; n: number; paise: number }>("SELECT product, COUNT(*) AS n, SUM(amount_paise) AS paise FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at >= ? GROUP BY product ORDER BY paise DESC", [start]).map((r) => ({ product: r.product, orders: num(r.n), paise: num(r.paise) }));
  const totals = db.one<{ paid: number; paise: number; created: number }>("SELECT SUM(status = 'paid' AND gateway = 'razorpay') AS paid, COALESCE(SUM(CASE WHEN status = 'paid' AND gateway = 'razorpay' THEN amount_paise END), 0) AS paise, SUM(status = 'created') AS created FROM billing_orders WHERE created_at >= ?", [start])!;
  const demo = num(db.one<{ n: number }>("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'demo' AND created_at >= ?", [start])!.n);
  const orders = db.all<Record<string, string | number | null>>(
    `SELECT o.id, o.product, o.amount_paise, o.gateway, o.status, o.payment_id, o.created_at, o.paid_at, u.name, u.email, w.name AS workspace FROM billing_orders o JOIN users u ON u.id = o.created_by LEFT JOIN workspaces w ON w.id = o.workspace_id WHERE o.created_at >= ? ORDER BY o.created_at DESC LIMIT 200`, [start],
  ).map((o) => ({ id: o.id as string, product: o.product as string, amountPaise: num(o.amount_paise), gateway: o.gateway as string, status: o.status as string, paymentId: (o.payment_id as string | null) ?? null, createdAt: o.created_at as string, paidAt: (o.paid_at as string | null) ?? null, user: { name: o.name as string, email: o.email as string }, workspace: (o.workspace as string | null) ?? 'Deleted workspace' }));
  const subscribers = db.all<Record<string, string | number | null>>(
    `SELECT w.id, w.name, u.email, s.plan_id, s.billing_interval, s.current_period_end FROM subscriptions s JOIN workspaces w ON w.id = s.workspace_id JOIN users u ON u.id = w.owner_id WHERE s.plan_id != 'free' AND s.current_period_end > ? ORDER BY s.current_period_end`, [nowIso()],
  ).map((s) => ({ workspaceId: s.id as string, workspace: s.name as string, owner: s.email as string, plan: s.plan_id as string, interval: (s.billing_interval as string | null) ?? null, periodEnd: s.current_period_end as string }));
  return { days, series: labels.map((day) => ({ day, paise: map.get(day) ?? 0 })), totals: { paidOrders: num(totals.paid), paise: num(totals.paise), abandoned: num(totals.created), demoPaise: demo }, byProduct, orders, subscribers };
}

/* ------------------------------------------------------------------------------------------
 * Access: sessions, keys, share links, invitations, admins
 * ---------------------------------------------------------------------------------------- */

export function access(db: Database, principal: Principal, adminEmails: Set<string>) {
  requireAdmin(principal);
  const now = nowIso();
  const sessions = db.all<Record<string, string | null>>(
    `SELECT s.id, s.user_agent, s.ip, s.created_at, s.last_seen_at, u.id AS user_id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.revoked_at IS NULL AND s.expires_at > ? ORDER BY s.last_seen_at DESC LIMIT 200`, [now],
  ).map((s) => ({ id: s.id!, userId: s.user_id!, name: s.name!, email: s.email!, device: describeDevice(s.user_agent).label, ip: s.ip, createdAt: s.created_at!, lastSeenAt: s.last_seen_at! }));
  const keys = db.all<Record<string, string | null>>(
    `SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, w.id AS workspace_id, w.name AS workspace, u.name AS creator, u.email FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id JOIN users u ON u.id = k.created_by WHERE k.revoked_at IS NULL ORDER BY k.created_at DESC`,
  ).map((k) => ({ id: k.id!, name: k.name!, prefix: k.prefix!, createdAt: k.created_at!, lastUsedAt: k.last_used_at, workspace: k.workspace!, creator: k.creator!, creatorEmail: k.email! }));
  const shares = db.all<Record<string, string | number | null>>(
    `SELECT s.id, s.created_at, s.expires_at, s.views, t.title, t.city_id, u.name, u.email FROM share_links s JOIN trips t ON t.id = s.trip_id JOIN users u ON u.id = s.created_by WHERE s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > ?) ORDER BY s.views DESC, s.created_at DESC LIMIT 200`, [now],
  ).map((s) => ({ id: s.id as string, createdAt: s.created_at as string, expiresAt: (s.expires_at as string | null) ?? null, views: num(s.views), trip: s.title as string, cityId: s.city_id as string, creator: s.name as string, creatorEmail: s.email as string }));
  const invitations = db.all<Record<string, string | null>>(
    `SELECT i.id, i.email, i.role, i.created_at, i.expires_at, w.name AS workspace, u.email AS invited_by FROM invitations i JOIN workspaces w ON w.id = i.workspace_id JOIN users u ON u.id = i.invited_by WHERE i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ? ORDER BY i.created_at DESC`, [now],
  ).map((i) => ({ id: i.id!, email: i.email!, role: i.role!, createdAt: i.created_at!, expiresAt: i.expires_at!, workspace: i.workspace!, invitedBy: i.invited_by! }));
  const disabled = db.all<Record<string, string | null>>('SELECT id, name, email, disabled_at, disabled_reason FROM users WHERE disabled_at IS NOT NULL AND deleted_at IS NULL ORDER BY disabled_at DESC').map((u) => ({ id: u.id!, name: u.name!, email: u.email!, disabledAt: u.disabled_at!, reason: u.disabled_reason }));
  const suspended = db.all<Record<string, string | null>>("SELECT w.id, w.name, u.email FROM workspaces w JOIN users u ON u.id = w.owner_id WHERE w.state = 'suspended'").map((w) => ({ id: w.id!, name: w.name!, owner: w.email! }));
  const granted = db.all<Record<string, string | null>>(
    `SELECT u.id, u.name, u.email, a.granted_at, g.email AS granted_by FROM platform_admins a JOIN users u ON u.id = a.user_id JOIN users g ON g.id = a.granted_by WHERE u.deleted_at IS NULL ORDER BY a.granted_at DESC`,
  ).map((a) => ({ userId: a.id!, name: a.name!, email: a.email!, grantedAt: a.granted_at!, grantedBy: a.granted_by!, root: false }));
  const roots = [...adminEmails].map((email) => {
    const user = db.one<{ id: string; name: string }>('SELECT id, name FROM users WHERE email = ? AND deleted_at IS NULL', [email]);
    return { userId: user?.id ?? null, name: user?.name ?? '(not signed up yet)', email, grantedAt: null, grantedBy: null, root: true };
  });
  return { sessions, keys, shares, invitations, disabled, suspended, platformAdmins: [...roots, ...granted], canManageAdmins: isRootAdmin(principal.user.email) };
}

export function auditFeed(db: Database, principal: Principal, opts: { before: number | null; action: string; userId: string }) {
  requireAdmin(principal);
  const where = ['a.id < ?'];
  const params: Array<string | number> = [opts.before ?? Number.MAX_SAFE_INTEGER];
  if (opts.action) { where.push('a.action LIKE ?'); params.push(`${opts.action.replace(/[%_]/g, '')}%`); }
  if (opts.userId) { where.push('a.user_id = ?'); params.push(opts.userId); }
  const rows = db.all<Record<string, string | number | null>>(
    `SELECT a.id, a.action, a.target, a.meta_json, a.ip, a.created_at, u.name, u.email, w.name AS workspace FROM audit_log a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN workspaces w ON w.id = a.workspace_id WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT 101`, params,
  );
  return {
    items: rows.slice(0, 100).map((a) => ({ id: num(a.id), action: a.action as string, target: (a.target as string | null) ?? null, meta: parseJson(a.meta_json as string | null, null), ip: (a.ip as string | null) ?? null, at: a.created_at as string, actor: a.name ? { name: a.name as string, email: a.email as string } : null, workspace: (a.workspace as string | null) ?? null })),
    nextBefore: rows.length > 100 ? num(rows[99]!.id) : null,
  };
}

export function workspaces(db: Database, principal: Principal, query: string) {
  requireAdmin(principal);
  const like = `%${query.replace(/[%_]/g, '')}%`;
  return db.all<Record<string, string | number | null>>(
    `SELECT w.id, w.name, w.kind, w.state, w.created_at, u.email AS owner_email, COALESCE(s.plan_id, 'free') AS plan_id, s.current_period_end, COALESCE(c.deep_credits, 0) AS credits,
      (SELECT COUNT(*) FROM trips t WHERE t.workspace_id = w.id) AS trips, (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) AS members,
      (SELECT COUNT(*) FROM plan_runs p WHERE p.workspace_id = w.id AND p.status = 'done') AS plans
     FROM workspaces w JOIN users u ON u.id = w.owner_id LEFT JOIN subscriptions s ON s.workspace_id = w.id LEFT JOIN credits c ON c.workspace_id = w.id
     WHERE w.name LIKE ? OR u.email LIKE ? ORDER BY w.created_at DESC LIMIT 100`, [like, like],
  ).map((r) => ({ id: r.id as string, name: r.name as string, kind: r.kind as string, state: r.state as string, createdAt: r.created_at as string, ownerEmail: r.owner_email as string, plan: r.plan_id as string, periodEnd: (r.current_period_end as string | null) ?? null, deepCredits: num(r.credits), trips: num(r.trips), members: num(r.members), plans: num(r.plans) }));
}

export function outbox(db: Database, principal: Principal) {
  requireAdmin(principal);
  return db.all<{ id: string; to_email: string; subject: string; body: string; created_at: string }>('SELECT * FROM outbox ORDER BY created_at DESC LIMIT 50').map((m) => ({ id: m.id, to: m.to_email, subject: m.subject, body: m.body, at: m.created_at }));
}

/* ------------------------------------------------------------------------------------------
 * Actions: revoke and grant access. All audited under the operator's name.
 * ---------------------------------------------------------------------------------------- */

function target(db: Database, id: string) {
  const user = db.one<{ id: string; email: string; name: string }>('SELECT id, email, name FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
  if (!user) throw new HttpError(404, 'User not found.');
  return user;
}

const log = (db: Database, p: Principal, action: string, targetId: string, meta: unknown, ip: string, workspaceId: string | null = null) =>
  audit(db, { workspaceId, userId: p.user.id, action: `admin.${action}`, target: targetId, meta, ip });

export function setUserDisabled(db: Database, p: Principal, userId: string, disabled: boolean, reason: string | null, ip: string, adminEmails: Set<string>) {
  requireAdmin(p);
  const user = target(db, userId);
  if (disabled && (user.id === p.user.id || adminEmails.has(user.email.toLowerCase()) || db.one('SELECT 1 AS found FROM platform_admins WHERE user_id = ?', [userId]))) throw new HttpError(400, 'Platform admins cannot be disabled. Remove their operator access first.');
  db.tx(() => {
    db.run('UPDATE users SET disabled_at = ?, disabled_reason = ? WHERE id = ?', [disabled ? nowIso() : null, disabled ? reason : null, userId]);
    let sessions = 0;
    let keys = 0;
    if (disabled) {
      sessions = db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId]).changes;
      keys = db.run('UPDATE api_keys SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL', [nowIso(), userId]).changes;
    }
    log(db, p, disabled ? 'user_disabled' : 'user_enabled', userId, { email: user.email, reason, sessionsRevoked: sessions, keysRevoked: keys }, ip);
  });
}

export function revokeUserSessions(db: Database, p: Principal, userId: string, ip: string) {
  requireAdmin(p);
  const user = target(db, userId);
  const revoked = db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId]).changes;
  log(db, p, 'sessions_revoked', userId, { email: user.email, revoked }, ip);
  return { revoked };
}

export function adminRevokeSession(db: Database, p: Principal, sessionId: string, ip: string) {
  requireAdmin(p);
  const row = db.one<{ user_id: string }>('SELECT user_id FROM sessions WHERE id = ? AND revoked_at IS NULL', [sessionId]);
  if (!row) throw new HttpError(404, 'Session not found.');
  revokeSession(db, sessionId);
  log(db, p, 'session_revoked', sessionId, { userId: row.user_id }, ip);
}

export function adminRevokeKey(db: Database, p: Principal, keyId: string, ip: string) {
  requireAdmin(p);
  const key = db.one<{ workspace_id: string; name: string }>('SELECT workspace_id, name FROM api_keys WHERE id = ? AND revoked_at IS NULL', [keyId]);
  if (!key) throw new HttpError(404, 'Key not found.');
  db.run('UPDATE api_keys SET revoked_at = ? WHERE id = ?', [nowIso(), keyId]);
  log(db, p, 'api_key_revoked', keyId, { name: key.name }, ip, key.workspace_id);
}

export function adminRevokeShare(db: Database, p: Principal, linkId: string, ip: string) {
  requireAdmin(p);
  const link = db.one<{ trip_id: string }>('SELECT trip_id FROM share_links WHERE id = ? AND revoked_at IS NULL', [linkId]);
  if (!link) throw new HttpError(404, 'Share link not found.');
  db.run('UPDATE share_links SET revoked_at = ? WHERE id = ?', [nowIso(), linkId]);
  log(db, p, 'share_revoked', linkId, { tripId: link.trip_id }, ip);
}

export function adminRevokeInvitation(db: Database, p: Principal, id: string, ip: string) {
  requireAdmin(p);
  const changed = db.run('UPDATE invitations SET revoked_at = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL', [nowIso(), id]).changes;
  if (!changed) throw new HttpError(404, 'Invitation not found.');
  log(db, p, 'invitation_revoked', id, {}, ip);
}

export function adminGrantCredits(db: Database, p: Principal, workspaceId: string, credits: number, ip: string) {
  requireAdmin(p);
  if (!db.one('SELECT 1 AS found FROM workspaces WHERE id = ?', [workspaceId])) throw new HttpError(404, 'Workspace not found.');
  const amount = clamp(credits, -1000, 1000);
  if (amount === 0) throw new HttpError(400, 'Enter a number of deep-plan credits other than zero.');
  db.tx(() => {
    db.run('INSERT INTO credits (workspace_id, deep_credits) VALUES (?, 0) ON CONFLICT(workspace_id) DO NOTHING', [workspaceId]);
    const current = num(db.one<{ deep_credits: number }>('SELECT deep_credits FROM credits WHERE workspace_id = ?', [workspaceId])!.deep_credits);
    if (current + amount < 0) throw new HttpError(400, `The workspace only has ${current} credits.`);
    db.run('UPDATE credits SET deep_credits = ? WHERE workspace_id = ?', [current + amount, workspaceId]);
    log(db, p, 'credits_granted', workspaceId, { amount, balance: current + amount }, ip, workspaceId);
  });
}

/** Gives a workspace a plan for N days without a payment (support, pilots, partnerships). */
export function adminSetPlan(db: Database, p: Principal, workspaceId: string, planId: PlanId, days: number, ip: string) {
  requireAdmin(p);
  if (!db.one('SELECT 1 AS found FROM workspaces WHERE id = ?', [workspaceId])) throw new HttpError(404, 'Workspace not found.');
  if (!PLANS[planId]) throw new HttpError(400, 'Unknown plan.');
  const now = nowIso();
  if (planId === 'free') {
    db.run("UPDATE subscriptions SET plan_id = 'free', billing_interval = NULL, current_period_start = NULL, current_period_end = NULL, updated_at = ? WHERE workspace_id = ?", [now, workspaceId]);
  } else {
    const length = clamp(days, 1, 366);
    db.run(
      `INSERT INTO subscriptions (workspace_id, plan_id, billing_interval, current_period_start, current_period_end, updated_at) VALUES (?, ?, 'month', ?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET plan_id = excluded.plan_id, billing_interval = 'month', current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`,
      [workspaceId, planId, now, addDaysIso(length), now],
    );
  }
  log(db, p, 'plan_set', workspaceId, { planId, days: planId === 'free' ? 0 : clamp(days, 1, 366), expires: entitlementOf(db, workspaceId).periodEnd }, ip, workspaceId);
}

export function adminSetWorkspaceState(db: Database, p: Principal, workspaceId: string, state: 'active' | 'suspended', ip: string) {
  requireAdmin(p);
  const changed = db.run('UPDATE workspaces SET state = ? WHERE id = ?', [state, workspaceId]).changes;
  if (!changed) throw new HttpError(404, 'Workspace not found.');
  log(db, p, state === 'suspended' ? 'workspace_suspended' : 'workspace_restored', workspaceId, {}, ip, workspaceId);
}

export function adminVerifyEmail(db: Database, p: Principal, userId: string, ip: string) {
  requireAdmin(p);
  const user = target(db, userId);
  db.run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?', [nowIso(), userId]);
  log(db, p, 'email_verified', userId, { email: user.email }, ip);
}

export function adminSendReset(db: Database, p: Principal, userId: string, ip: string) {
  requireAdmin(p);
  const user = target(db, userId);
  requestPasswordReset(db, user.email, ip);
  log(db, p, 'reset_sent', userId, { email: user.email }, ip);
}

export function adminMessage(db: Database, p: Principal, userId: string, subject: string, body: string, ip: string) {
  requireAdmin(p);
  const user = target(db, userId);
  sendMail(db, user.email, subject, body);
  log(db, p, 'message_sent', userId, { subject }, ip);
}

/** Only root admins (named in the environment) can add or remove other operators. */
export function grantAdmin(db: Database, p: Principal, email: string, ip: string) {
  requireAdmin(p);
  if (!isRootAdmin(p.user.email)) throw new HttpError(403, 'Only the owner admins named in RAAHGIR_ADMIN_EMAILS can add operators.', 'forbidden');
  const user = db.one<{ id: string; email: string }>('SELECT id, email FROM users WHERE email = ? AND deleted_at IS NULL', [email.trim().toLowerCase()]);
  if (!user) throw new HttpError(404, 'No account with that email. They need to sign up first.');
  if (isRootAdmin(user.email)) throw new HttpError(400, 'That person is already an owner admin.');
  db.run('INSERT INTO platform_admins (user_id, granted_by, granted_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING', [user.id, p.user.id, nowIso()]);
  log(db, p, 'admin_granted', user.id, { email: user.email }, ip);
}

export function revokeAdmin(db: Database, p: Principal, userId: string, ip: string) {
  requireAdmin(p);
  if (!isRootAdmin(p.user.email)) throw new HttpError(403, 'Only the owner admins named in RAAHGIR_ADMIN_EMAILS can remove operators.', 'forbidden');
  const changed = db.run('DELETE FROM platform_admins WHERE user_id = ?', [userId]).changes;
  if (!changed) throw new HttpError(404, 'That person is not an added operator.');
  log(db, p, 'admin_revoked', userId, {}, ip);
}

/* ------------------------------------------------------------------------------------------
 * Export (CSV). Cells starting with = + - @ are prefixed so a spreadsheet never runs them.
 * ---------------------------------------------------------------------------------------- */

const cell = (value: unknown) => {
  let text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function exportCsv(db: Database, p: Principal, kind: string, hoursInput: number, ip: string, period?: { from: string; to: string }): { filename: string; body: string } {
  requireAdmin(p);
  const since = iso(Date.now() - clamp(hoursInput, 1, 24 * 365) * 3_600_000);
  let rows: Array<Record<string, unknown>>;
  if (kind === 'users') rows = db.all('SELECT id, name, email, phone, home_city, created_at, email_verified_at, disabled_at, signup_ip, signup_country, signup_city, signup_ref, last_seen_at, last_ip, last_country, last_city FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC');
  else if (kind === 'requests') {
    // Every column that is kept, for the period on screen: times both in IST and UTC, to the millisecond.
    const { from, to } = period?.from ? periodOf(db, { hours: 1, ...period }) : { from: Date.parse(since), to: Date.now() + 1 };
    rows = db.all(`SELECT strftime('%Y-%m-%d %H:%M:%f', at, ${IST}) AS time_ist, at, kind, visitor_id, user_id, method, route, path, status, ms, bytes, ip, country, region, city, referrer, ua, internal FROM request_log WHERE at >= ? AND at < ? ORDER BY id DESC LIMIT 100000`, [iso(from), iso(to)]);
  }
  else if (kind === 'trips') rows = db.all('SELECT t.id, t.title, t.client_name, t.city_id, t.days, t.start_date, t.latest_version, t.created_at, u.email AS owner FROM trips t JOIN users u ON u.id = t.created_by ORDER BY t.created_at DESC');
  else if (kind === 'orders') rows = db.all('SELECT o.id, o.product, o.amount_paise, o.currency, o.gateway, o.status, o.payment_id, o.created_at, o.paid_at, u.email FROM billing_orders o JOIN users u ON u.id = o.created_by ORDER BY o.created_at DESC');
  else if (kind === 'audit') rows = db.all('SELECT a.id, a.created_at, a.action, a.target, a.meta_json, a.ip, u.email AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.created_at >= ? ORDER BY a.id DESC LIMIT 100000', [since]);
  else throw new HttpError(400, 'Unknown export.');
  log(db, p, 'exported', kind, { rows: rows.length }, ip);
  const columns = rows[0] ? Object.keys(rows[0]) : ['empty'];
  const body = [columns.join(','), ...rows.map((row) => columns.map((c) => cell(row[c])).join(','))].join('\n');
  return { filename: `raahgir-${kind}-${nowIso().slice(0, 10)}.csv`, body };
}

