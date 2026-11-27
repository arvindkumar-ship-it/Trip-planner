import type { Database } from '../db';
import { HttpError } from '../http';
import { newToken, nowIso, sha256, newId, parseJson } from '../util';
import { audit, findUser, findWorkspace, membership, requirePermission, type Principal } from './accounts';
import { entitlementOf } from './billing';

/* ==========================================================================================
 * API keys for agencies: `rgk_<prefix>_<secret>`. Shown once, stored as SHA-256.
 * ======================================================================================== */

export function createApiKey(db: Database, principal: Principal, name: string, ip: string) {
  requirePermission(principal, 'keys.manage');
  if (!entitlementOf(db, principal.workspace.id).plan.limits.apiAccess) throw new HttpError(402, 'API access is part of the Agency plan.', 'upgrade_required');
  const active = Number(db.one<{ n: number }>('SELECT COUNT(*) AS n FROM api_keys WHERE workspace_id = ? AND revoked_at IS NULL', [principal.workspace.id])!.n);
  if (active >= 10) throw new HttpError(400, 'A workspace can have 10 active keys. Revoke one first.');
  const prefix = newToken().slice(0, 8).replace(/[-_]/g, 'x');
  const secret = `rgk_${prefix}_${newToken()}`;
  const id = newId('key');
  db.run('INSERT INTO api_keys (id, workspace_id, name, prefix, key_hash, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, principal.workspace.id, name, prefix, sha256(secret), principal.user.id, nowIso()]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'api_key.created', target: id, meta: { name, prefix }, ip });
  return { id, name, prefix, secret };
}

export function listApiKeys(db: Database, principal: Principal) {
  requirePermission(principal, 'keys.manage');
  return db
    .all<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; creator: string }>(
      `SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, u.name AS creator FROM api_keys k JOIN users u ON u.id = k.created_by
       WHERE k.workspace_id = ? AND k.revoked_at IS NULL ORDER BY k.created_at DESC`,
      [principal.workspace.id],
    )
    .map((key) => ({ id: key.id, name: key.name, prefix: key.prefix, createdAt: key.created_at, lastUsedAt: key.last_used_at, createdBy: key.creator }));
}

export function revokeApiKey(db: Database, principal: Principal, id: string, ip: string) {
  requirePermission(principal, 'keys.manage');
  const changed = db.run('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL', [nowIso(), id, principal.workspace.id]).changes;
  if (!changed) throw new HttpError(404, 'Key not found.');
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'api_key.revoked', target: id, ip });
}

/** A key acts as a planner in its workspace, on behalf of the person who created it. */
export function resolveApiKey(db: Database, secret: string): Principal | null {
  if (!/^rgk_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{20,}$/.test(secret)) return null;
  const key = db.one<{ id: string; workspace_id: string; created_by: string; last_used_at: string | null }>(
    'SELECT id, workspace_id, created_by, last_used_at FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL',
    [sha256(secret)],
  );
  if (!key) return null;
  const user = findUser(db, key.created_by);
  const workspace = findWorkspace(db, key.workspace_id);
  // A key dies with its creator's membership: removing someone from the agency stops their keys.
  if (!user || !workspace || !membership(db, workspace.id, user.id)) return null;
  if (!entitlementOf(db, workspace.id).plan.limits.apiAccess) throw new HttpError(402, 'API access is part of the Agency plan. This workspace’s plan has lapsed.', 'upgrade_required');
  if (!key.last_used_at || Date.parse(key.last_used_at) < Date.now() - 60_000) db.run('UPDATE api_keys SET last_used_at = ? WHERE id = ?', [nowIso(), key.id]);
  return { user, workspace, role: 'planner', sessionId: null, apiKeyId: key.id, isPlatformAdmin: false };
}

/* ==========================================================================================
 * Audit log
 * ======================================================================================== */

export function listAudit(db: Database, principal: Principal, before: number | null) {
  requirePermission(principal, 'audit.read');
  const rows = db.all<{ id: number; action: string; target: string | null; meta_json: string | null; ip: string | null; created_at: string; actor: string | null }>(
    `SELECT a.id, a.action, a.target, a.meta_json, a.ip, a.created_at, u.name AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.workspace_id = ? AND a.id < ? ORDER BY a.id DESC LIMIT 50`,
    [principal.workspace.id, before ?? Number.MAX_SAFE_INTEGER],
  );
  return {
    entries: rows.map((row) => ({ id: Number(row.id), action: row.action, target: row.target, meta: parseJson(row.meta_json, null), ip: row.ip, at: row.created_at, actor: row.actor ?? 'System' })),
    nextBefore: rows.length === 50 ? Number(rows.at(-1)!.id) : null,
  };
}

/* ==========================================================================================
 * Platform admin (RAAHGIR_ADMIN_EMAILS): the operator's view of the business.
 * ======================================================================================== */

function requireAdmin(principal: Principal) {
  if (!principal.isPlatformAdmin) throw new HttpError(404, 'Not found.');
}

export function adminOverview(db: Database, principal: Principal) {
  requireAdmin(principal);
  const count = (sql: string, params: Array<string | number> = []) => Number(db.one<{ n: number }>(sql, params)!.n);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const planMix = db.all<{ plan_id: string; n: number }>(
    "SELECT plan_id, COUNT(*) AS n FROM subscriptions WHERE plan_id = 'free' OR current_period_end > ? GROUP BY plan_id",
    [nowIso()],
  );
  const daily = db.all<{ day: string; runs: number }>("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS runs FROM plan_runs WHERE created_at > ? AND status = 'done' GROUP BY day ORDER BY day", [since]);
  return {
    users: count('SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL'),
    newUsers30d: count('SELECT COUNT(*) AS n FROM users WHERE created_at > ? AND deleted_at IS NULL', [since]),
    workspaces: count('SELECT COUNT(*) AS n FROM workspaces'),
    agencies: count("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'agency'"),
    trips: count('SELECT COUNT(*) AS n FROM trips'),
    plans30d: count("SELECT COUNT(*) AS n FROM plan_runs WHERE created_at > ? AND status = 'done'", [since]),
    deepPlans30d: count("SELECT COUNT(*) AS n FROM plan_runs WHERE created_at > ? AND status = 'done' AND depth = 'deep'", [since]),
    revenue30dPaise: count("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'razorpay' AND paid_at > ?", [since]),
    demoRevenue30dPaise: count("SELECT COALESCE(SUM(amount_paise), 0) AS n FROM billing_orders WHERE status = 'paid' AND gateway = 'demo' AND paid_at > ?", [since]),
    feedbackConsented: count('SELECT COUNT(*) AS n FROM feedback WHERE consent_model = 1'),
    planMix: planMix.map((row) => ({ plan: row.plan_id, workspaces: Number(row.n) })),
    dailyPlans: daily.map((row) => ({ day: row.day, runs: Number(row.runs) })),
  };
}

export function adminWorkspaces(db: Database, principal: Principal, query: string) {
  requireAdmin(principal);
  const like = `%${query.replace(/[%_]/g, '')}%`;
  return db
    .all<{ id: string; name: string; kind: string; state: string; created_at: string; owner_email: string; plan_id: string; trips: number; members: number }>(
      `SELECT w.id, w.name, w.kind, w.state, w.created_at, u.email AS owner_email, COALESCE(s.plan_id, 'free') AS plan_id,
        (SELECT COUNT(*) FROM trips t WHERE t.workspace_id = w.id) AS trips,
        (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) AS members
       FROM workspaces w JOIN users u ON u.id = w.owner_id LEFT JOIN subscriptions s ON s.workspace_id = w.id
       WHERE w.name LIKE ? OR u.email LIKE ? ORDER BY w.created_at DESC LIMIT 100`,
      [like, like],
    )
    .map((row) => ({ id: row.id, name: row.name, kind: row.kind, state: row.state, createdAt: row.created_at, ownerEmail: row.owner_email, plan: row.plan_id, trips: Number(row.trips), members: Number(row.members) }));
}

export function adminSetWorkspaceState(db: Database, principal: Principal, workspaceId: string, state: 'active' | 'suspended', ip: string) {
  requireAdmin(principal);
  const changed = db.run('UPDATE workspaces SET state = ? WHERE id = ?', [state, workspaceId]).changes;
  if (!changed) throw new HttpError(404, 'Workspace not found.');
  audit(db, { workspaceId, userId: principal.user.id, action: state === 'suspended' ? 'admin.workspace_suspended' : 'admin.workspace_restored', ip });
}

export function adminOutbox(db: Database, principal: Principal) {
  requireAdmin(principal);
  return db.all<{ id: string; to_email: string; subject: string; body: string; created_at: string }>('SELECT * FROM outbox ORDER BY created_at DESC LIMIT 50').map((m) => ({
    id: m.id,
    to: m.to_email,
    subject: m.subject,
    body: m.body,
    at: m.created_at,
  }));
}
