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
  if (!user || user.disabled_at || !workspace || !membership(db, workspace.id, user.id)) return null;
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
