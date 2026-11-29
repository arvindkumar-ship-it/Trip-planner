import { config } from '../config';
import type { Database } from '../db';
import { HttpError } from '../http';
import { PLANS } from '../plans';
import { burnPasswordCheck, checkPasswordStrength, hashPassword, verifyPassword } from '../security';
import { addDaysIso, addMinutesIso, newId, newToken, normalizeEmail, nowIso, sha256 } from '../util';

/* ------------------------------------------------------------------------------------------
 * Types
 * ---------------------------------------------------------------------------------------- */

export type Role = 'owner' | 'admin' | 'planner' | 'viewer';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  phone: string | null;
  home_city: string | null;
  bio: string | null;
  default_vegetarian: number;
  marketing_opt_in: number;
  email_verified_at: string | null;
  created_at: string;
  deleted_at: string | null;
  disabled_at: string | null;
  disabled_reason: string | null;
  signup_ip: string | null;
  signup_ua: string | null;
  signup_country: string | null;
  signup_city: string | null;
  signup_ref: string | null;
  last_seen_at: string | null;
  last_ip: string | null;
  last_country: string | null;
  last_city: string | null;
  google_sub: string | null;
}

export interface WorkspaceRow {
  id: string;
  name: string;
  kind: 'personal' | 'agency';
  owner_id: string;
  state: 'active' | 'suspended';
  brand_name: string | null;
  brand_color: string | null;
  support_phone: string | null;
  created_at: string;
}

/** Who is making a request, in which workspace, with which role. */
export interface Principal {
  user: UserRow;
  workspace: WorkspaceRow;
  role: Role;
  sessionId: string | null;
  apiKeyId: string | null;
  isPlatformAdmin: boolean;
}

/* ------------------------------------------------------------------------------------------
 * Permissions: one table, checked on every route that changes or reads workspace data.
 * ---------------------------------------------------------------------------------------- */

const ALL: Role[] = ['owner', 'admin', 'planner', 'viewer'];
const EDITORS: Role[] = ['owner', 'admin', 'planner'];
const ADMINS: Role[] = ['owner', 'admin'];

const PERMISSIONS = {
  'trips.read': ALL,
  'trips.write': EDITORS,
  'family.write': EDITORS,
  'members.manage': ADMINS,
  'workspace.manage': ADMINS,
  'billing.manage': ADMINS,
  'keys.manage': ADMINS,
  'audit.read': ADMINS,
  'workspace.delete': ['owner'] as Role[],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(principal: Principal, permission: Permission): boolean {
  return PERMISSIONS[permission].includes(principal.role);
}

export function requirePermission(principal: Principal, permission: Permission): void {
  if (!can(principal, permission)) throw new HttpError(403, 'Your role in this workspace does not allow that.', 'forbidden');
  if (principal.workspace.state !== 'active' && permission !== 'trips.read') {
    throw new HttpError(403, 'This workspace is suspended. Contact support@raahgir.in.', 'workspace_suspended');
  }
}

/** Root admins come from RAAHGIR_ADMIN_EMAILS; others were granted access from the console. */
export const isRootAdmin = (email: string) => config.adminEmails.has(email.toLowerCase());
export const isPlatformAdmin = (db: Database, user: { id: string; email: string }) =>
  isRootAdmin(user.email) || Boolean(db.one('SELECT 1 AS found FROM platform_admins WHERE user_id = ?', [user.id]));

/* ------------------------------------------------------------------------------------------
 * Audit log and outgoing mail
 * ---------------------------------------------------------------------------------------- */

export function audit(
  db: Database,
  entry: { workspaceId: string | null; userId: string | null; action: string; target?: string | null; meta?: unknown; ip?: string | null },
): void {
  db.run('INSERT INTO audit_log (workspace_id, user_id, action, target, meta_json, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    entry.workspaceId,
    entry.userId,
    entry.action,
    entry.target ?? null,
    entry.meta === undefined ? null : JSON.stringify(entry.meta),
    entry.ip ?? null,
    nowIso(),
  ]);
}

/**
 * Mail goes to an outbox table. Wire a provider (SES, Postmark, Resend) by
 * draining this table; until then, development prints each message.
 */
export function sendMail(db: Database, to: string, subject: string, body: string): void {
  db.run('INSERT INTO outbox (id, to_email, subject, body, created_at) VALUES (?, ?, ?, ?, ?)', [newId('mail'), to, subject, body, nowIso()]);
  if (config.logMail) console.log(`\n[mail] to ${to}: ${subject}\n${body}\n`);
}

/* ------------------------------------------------------------------------------------------
 * Users and their personal workspace
 * ---------------------------------------------------------------------------------------- */

export const findUserByEmail = (db: Database, email: string) =>
  db.one<UserRow>('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL', [normalizeEmail(email)]);

export const findUser = (db: Database, id: string) => db.one<UserRow>('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [id]);

export const findWorkspace = (db: Database, id: string) => db.one<WorkspaceRow>('SELECT * FROM workspaces WHERE id = ?', [id]);

function createWorkspace(db: Database, owner: UserRow, name: string, kind: WorkspaceRow['kind']): WorkspaceRow {
  const id = newId('ws');
  const now = nowIso();
  db.run('INSERT INTO workspaces (id, name, kind, owner_id, created_at) VALUES (?, ?, ?, ?, ?)', [id, name, kind, owner.id, now]);
  db.run('INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', [id, owner.id, 'owner', now]);
  db.run("INSERT INTO subscriptions (workspace_id, plan_id, updated_at) VALUES (?, 'free', ?)", [id, now]);
  db.run('INSERT INTO credits (workspace_id, deep_credits) VALUES (?, 0)', [id]);
  return findWorkspace(db, id)!;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  marketingOptIn: boolean;
  /** Set when signing up from an invitation link: the invite decides the first workspace. */
  inviteToken?: string;
}

export async function signup(db: Database, input: SignupInput, ip: string): Promise<{ user: UserRow; workspace: WorkspaceRow }> {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
  checkPasswordStrength(input.password, email);
  const passwordHash = await hashPassword(input.password);

  const result = db.tx(() => {
    if (db.one('SELECT 1 AS found FROM users WHERE email = ?', [email])) {
      throw new HttpError(409, 'An account with this email already exists. Sign in instead.', 'email_taken');
    }
    const id = newId('usr');
    db.run('INSERT INTO users (id, email, name, password_hash, marketing_opt_in, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      id,
      email,
      input.name,
      passwordHash,
      input.marketingOptIn ? 1 : 0,
      nowIso(),
    ]);
    const user = findUser(db, id)!;
    let workspace = createWorkspace(db, user, `${input.name.split(' ')[0]}'s trips`, 'personal');
    if (input.inviteToken) workspace = acceptInvitation(db, user, input.inviteToken, ip);
    audit(db, { workspaceId: workspace.id, userId: id, action: 'account.created', ip });
    return { user, workspace };
  });

  issueVerification(db, result.user);
  return result;
}

export async function authenticate(db: Database, email: string, password: string): Promise<UserRow> {
  const user = findUserByEmail(db, email);
  if (!user) {
    await burnPasswordCheck(password);
    throw new HttpError(401, 'That email and password do not match.', 'bad_credentials');
  }
  if (!(await verifyPassword(password, user.password_hash))) {
    throw new HttpError(401, 'That email and password do not match.', 'bad_credentials');
  }
  if (user.disabled_at) throw new HttpError(403, 'This account has been disabled. Contact support@raahgir.in.', 'account_disabled');
  return user;
}

/** Accounts made with Google have no password; '!' is never a valid scrypt hash, so password sign-in cannot match it. */
export const NO_PASSWORD = '!';
export const hasPassword = (user: Pick<UserRow, 'password_hash'>) => user.password_hash !== NO_PASSWORD;

/**
 * Finds or creates the account for a verified Google identity.
 *  1. Known Google id: that account.
 *  2. Same email already registered: link it. If that account never proved it owns the address, someone may have
 *     registered it with a password they know, so the password is wiped and every session ended before linking.
 *  3. Otherwise: a new account with its personal workspace, email already verified.
 */
export function signInWithGoogle(db: Database, profile: { sub: string; email: string; name: string }, ip: string): { user: UserRow; workspace: WorkspaceRow; created: boolean } {
  const result = db.tx(() => {
    let user = db.one<UserRow>('SELECT * FROM users WHERE google_sub = ? AND deleted_at IS NULL', [profile.sub]);
    let created = false;

    if (!user) {
      const byEmail = findUserByEmail(db, profile.email);
      if (byEmail) {
        if (byEmail.google_sub && byEmail.google_sub !== profile.sub) {
          throw new HttpError(409, 'This email is already linked to a different Google account.', 'google_conflict');
        }
        if (!byEmail.email_verified_at) {
          db.run('UPDATE users SET password_hash = ? WHERE id = ?', [NO_PASSWORD, byEmail.id]);
          revokeOtherSessions(db, byEmail.id, null);
        }
        db.run('UPDATE users SET google_sub = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?', [profile.sub, nowIso(), byEmail.id]);
        audit(db, { workspaceId: null, userId: byEmail.id, action: 'account.google_linked', ip });
        user = findUser(db, byEmail.id)!;
      } else {
        const id = newId('usr');
        db.run('INSERT INTO users (id, email, name, password_hash, google_sub, marketing_opt_in, email_verified_at, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)', [
          id,
          profile.email,
          profile.name,
          NO_PASSWORD,
          profile.sub,
          nowIso(),
          nowIso(),
        ]);
        user = findUser(db, id)!;
        const workspace = createWorkspace(db, user, `${profile.name.split(' ')[0]}'s trips`, 'personal');
        audit(db, { workspaceId: workspace.id, userId: id, action: 'account.created', meta: { via: 'google' }, ip });
        created = true;
      }
    }

    if (user.disabled_at) throw new HttpError(403, 'This account has been disabled. Contact support@raahgir.in.', 'account_disabled');
    const workspace = personalWorkspace(db, user.id);
    if (!workspace) throw new HttpError(403, 'This account has no workspace. Contact support.');
    audit(db, { workspaceId: null, userId: user.id, action: 'account.signed_in', meta: { via: 'google' }, ip });
    return { user, workspace, created };
  });
  return result;
}

export function personalWorkspace(db: Database, userId: string): WorkspaceRow | undefined {
  return db.one<WorkspaceRow>(
    `SELECT w.* FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
     WHERE m.user_id = ? ORDER BY (w.kind = 'personal' AND w.owner_id = ?) DESC, m.created_at LIMIT 1`,
    [userId, userId],
  );
}

export function membership(db: Database, workspaceId: string, userId: string): Role | null {
  const row = db.one<{ role: Role }>('SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?', [workspaceId, userId]);
  return row?.role ?? null;
}

/* ------------------------------------------------------------------------------------------
 * Sessions: opaque random tokens in an HttpOnly cookie, stored hashed, revocable.
 * ---------------------------------------------------------------------------------------- */

export function createSession(db: Database, userId: string, workspaceId: string, userAgent: string, ip: string): string {
  const token = newToken();
  const now = nowIso();
  db.run(
    'INSERT INTO sessions (id, user_id, token_hash, workspace_id, user_agent, ip, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [newId('ses'), userId, sha256(token), workspaceId, userAgent.slice(0, 300), ip, now, now, addDaysIso(config.sessionDays)],
  );
  return token;
}

interface SessionRow {
  id: string;
  user_id: string;
  workspace_id: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export function resolveSession(db: Database, token: string): Principal | null {
  const session = db.one<SessionRow>('SELECT * FROM sessions WHERE token_hash = ?', [sha256(token)]);
  if (!session || session.revoked_at || session.expires_at <= nowIso()) return null;
  const user = findUser(db, session.user_id);
  if (!user || user.disabled_at) return null;

  let workspace = findWorkspace(db, session.workspace_id);
  let role = workspace ? membership(db, workspace.id, user.id) : null;
  if (!workspace || !role) {
    // Removed from the workspace this session was in: fall back to their own.
    workspace = personalWorkspace(db, user.id);
    if (!workspace) return null;
    role = membership(db, workspace.id, user.id);
    if (!role) return null;
    db.run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [workspace.id, session.id]);
  }

  // Sliding expiry, written at most every 10 minutes to keep reads cheap.
  if (Date.parse(session.last_seen_at) < Date.now() - 10 * 60_000) {
    db.run('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?', [nowIso(), addDaysIso(config.sessionDays), session.id]);
  }
  return { user, workspace, role, sessionId: session.id, apiKeyId: null, isPlatformAdmin: isPlatformAdmin(db, user) };
}

export function revokeSession(db: Database, sessionId: string) {
  db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [nowIso(), sessionId]);
}

export function revokeOtherSessions(db: Database, userId: string, keepSessionId: string | null): number {
  return db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?', [nowIso(), userId, keepSessionId]).changes;
}

export function listSessions(db: Database, userId: string, currentId: string | null) {
  return db
    .all<{ id: string; user_agent: string; ip: string; created_at: string; last_seen_at: string }>(
      'SELECT id, user_agent, ip, created_at, last_seen_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC',
      [userId, nowIso()],
    )
    .map((row) => ({ id: row.id, device: describeDevice(row.user_agent), ip: row.ip, createdAt: row.created_at, lastSeenAt: row.last_seen_at, current: row.id === currentId }));
}

function describeDevice(userAgent: string): string {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Chrome\//.test(userAgent) ? 'Chrome' : /Firefox\//.test(userAgent) ? 'Firefox' : /Safari\//.test(userAgent) ? 'Safari' : 'Browser';
  const os = /Android/.test(userAgent) ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Windows/.test(userAgent) ? 'Windows' : /Mac OS/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : 'device';
  return `${browser} on ${os}`;
}

export function switchWorkspace(db: Database, principal: Principal, workspaceId: string): void {
  if (!principal.sessionId) throw new HttpError(400, 'Only browser sessions can switch workspace.');
  if (!membership(db, workspaceId, principal.user.id)) throw new HttpError(404, 'Workspace not found.');
  db.run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [workspaceId, principal.sessionId]);
}

/* ------------------------------------------------------------------------------------------
 * Profile, password, recovery, verification
 * ---------------------------------------------------------------------------------------- */

export interface ProfilePatch {
  name?: string;
  phone?: string | null;
  homeCity?: string | null;
  bio?: string | null;
  defaultVegetarian?: boolean;
  marketingOptIn?: boolean;
}

export function updateProfile(db: Database, userId: string, patch: ProfilePatch): void {
  const columns: Array<[string, string | number | null]> = [];
  if (patch.name !== undefined) columns.push(['name', patch.name]);
  if (patch.phone !== undefined) columns.push(['phone', patch.phone]);
  if (patch.homeCity !== undefined) columns.push(['home_city', patch.homeCity]);
  if (patch.bio !== undefined) columns.push(['bio', patch.bio]);
  if (patch.defaultVegetarian !== undefined) columns.push(['default_vegetarian', patch.defaultVegetarian ? 1 : 0]);
  if (patch.marketingOptIn !== undefined) columns.push(['marketing_opt_in', patch.marketingOptIn ? 1 : 0]);
  if (columns.length === 0) return;
  db.run(`UPDATE users SET ${columns.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`, [...columns.map(([, value]) => value), userId]);
}

export async function changePassword(db: Database, principal: Principal, current: string, next: string, ip: string): Promise<number> {
  // A Google-only account has no password yet: being signed in is proof enough to set its first one.
  if (hasPassword(principal.user) && !(await verifyPassword(current, principal.user.password_hash))) throw new HttpError(400, 'Your current password is not right.');
  checkPasswordStrength(next, principal.user.email);
  const hash = await hashPassword(next);
  return db.tx(() => {
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, principal.user.id]);
    const revoked = revokeOtherSessions(db, principal.user.id, principal.sessionId);
    audit(db, { workspaceId: null, userId: principal.user.id, action: 'account.password_changed', meta: { revokedSessions: revoked }, ip });
    return revoked;
  });
}

function issueToken(db: Database, userId: string, purpose: 'reset' | 'verify', minutes: number): string {
  const token = newToken();
  db.run('INSERT INTO one_time_tokens (token_hash, purpose, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)', [
    sha256(token),
    purpose,
    userId,
    nowIso(),
    addMinutesIso(minutes),
  ]);
  return token;
}

function consumeToken(db: Database, token: string, purpose: 'reset' | 'verify'): string {
  const row = db.one<{ user_id: string }>(
    'UPDATE one_time_tokens SET used_at = ? WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id',
    [nowIso(), sha256(token), purpose, nowIso()],
  );
  if (!row) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.', 'token_invalid');
  return row.user_id;
}

export function issueVerification(db: Database, user: UserRow) {
  const token = issueToken(db, user.id, 'verify', 60 * 24 * 3);
  sendMail(db, user.email, 'Confirm your email for Raahgir', `Namaste ${user.name},\n\nConfirm your email: ${config.publicUrl}/verify-email?token=${token}\n\nThe link works for 3 days.`);
}

export function verifyEmail(db: Database, token: string) {
  const userId = consumeToken(db, token, 'verify');
  db.run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?', [nowIso(), userId]);
}

/** Always answers the same way, so it cannot be used to discover which emails have accounts. */
export function requestPasswordReset(db: Database, email: string, ip: string) {
  const user = findUserByEmail(db, email);
  if (!user) return;
  const token = issueToken(db, user.id, 'reset', 60);
  sendMail(db, user.email, 'Reset your Raahgir password', `Someone asked to reset your password.\n\nReset it here (valid for 1 hour): ${config.publicUrl}/reset-password?token=${token}\n\nIf it was not you, ignore this message. Your password stays the same.`);
  audit(db, { workspaceId: null, userId: user.id, action: 'account.reset_requested', ip });
}

export async function resetPassword(db: Database, token: string, password: string, ip: string) {
  const hashPreview = sha256(token);
  const pending = db.one<{ user_id: string }>("SELECT user_id FROM one_time_tokens WHERE token_hash = ? AND purpose = 'reset'", [hashPreview]);
  const user = pending ? findUser(db, pending.user_id) : undefined;
  if (!user) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.', 'token_invalid');
  checkPasswordStrength(password, user.email);
  const hash = await hashPassword(password);
  db.tx(() => {
    consumeToken(db, token, 'reset');
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, user.id]);
    revokeOtherSessions(db, user.id, null);
    audit(db, { workspaceId: null, userId: user.id, action: 'account.password_reset', ip });
  });
}

/* ------------------------------------------------------------------------------------------
 * Workspaces, members and invitations
 * ---------------------------------------------------------------------------------------- */

export function listMyWorkspaces(db: Database, userId: string) {
  return db.all<{ id: string; name: string; kind: string; role: Role; plan_id: string }>(
    `SELECT w.id, w.name, w.kind, m.role, s.plan_id FROM memberships m
     JOIN workspaces w ON w.id = m.workspace_id LEFT JOIN subscriptions s ON s.workspace_id = w.id
     WHERE m.user_id = ? ORDER BY w.kind = 'personal' DESC, w.created_at`,
    [userId],
  );
}

export function createAgency(db: Database, principal: Principal, name: string, ip: string): WorkspaceRow {
  const owned = db.one<{ n: number }>("SELECT COUNT(*) AS n FROM workspaces WHERE owner_id = ? AND kind = 'agency'", [principal.user.id])!;
  if (Number(owned.n) >= 3) throw new HttpError(400, 'You can own up to three agency workspaces.');
  return db.tx(() => {
    const workspace = createWorkspace(db, principal.user, name, 'agency');
    audit(db, { workspaceId: workspace.id, userId: principal.user.id, action: 'workspace.created', meta: { kind: 'agency' }, ip });
    return workspace;
  });
}

export function updateWorkspace(db: Database, principal: Principal, patch: { name?: string; brandName?: string | null; brandColor?: string | null; supportPhone?: string | null }, ip: string) {
  requirePermission(principal, 'workspace.manage');
  const columns: Array<[string, string | null]> = [];
  if (patch.name !== undefined) columns.push(['name', patch.name]);
  if (patch.brandName !== undefined) columns.push(['brand_name', patch.brandName]);
  if (patch.brandColor !== undefined) columns.push(['brand_color', patch.brandColor]);
  if (patch.supportPhone !== undefined) columns.push(['support_phone', patch.supportPhone]);
  if (columns.length === 0) return;
  db.run(`UPDATE workspaces SET ${columns.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`, [...columns.map(([, value]) => value), principal.workspace.id]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'workspace.updated', meta: Object.fromEntries(columns), ip });
}

export function listMembers(db: Database, workspaceId: string) {
  const members = db.all<{ user_id: string; name: string; email: string; role: Role; created_at: string }>(
    `SELECT m.user_id, u.name, u.email, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'planner' THEN 2 ELSE 3 END, u.name`,
    [workspaceId],
  );
  const invitations = db.all<{ id: string; email: string; role: Role; created_at: string; expires_at: string }>(
    'SELECT id, email, role, created_at, expires_at FROM invitations WHERE workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC',
    [workspaceId, nowIso()],
  );
  return {
    members: members.map((m) => ({ userId: m.user_id, name: m.name, email: m.email, role: m.role, joinedAt: m.created_at })),
    invitations: invitations.map((i) => ({ id: i.id, email: i.email, role: i.role, createdAt: i.created_at, expiresAt: i.expires_at })),
  };
}

function seatsUsed(db: Database, workspaceId: string): number {
  const members = db.one<{ n: number }>('SELECT COUNT(*) AS n FROM memberships WHERE workspace_id = ?', [workspaceId])!;
  const pending = db.one<{ n: number }>('SELECT COUNT(*) AS n FROM invitations WHERE workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?', [workspaceId, nowIso()])!;
  return Number(members.n) + Number(pending.n);
}

export function invite(db: Database, principal: Principal, email: string, role: Exclude<Role, 'owner'>, seatLimit: number, ip: string): { inviteUrl: string } {
  requirePermission(principal, 'members.manage');
  if (role === 'admin' && principal.role !== 'owner') throw new HttpError(403, 'Only the owner can invite admins.');
  const normalized = normalizeEmail(email);
  const token = newToken();
  db.tx(() => {
    if (seatsUsed(db, principal.workspace.id) >= seatLimit) {
      throw new HttpError(402, `Your plan includes ${seatLimit} seat${seatLimit === 1 ? '' : 's'}. Upgrade to add more people.`, 'upgrade_required');
    }
    const existing = findUserByEmail(db, normalized);
    if (existing && membership(db, principal.workspace.id, existing.id)) throw new HttpError(409, 'That person is already in this workspace.');
    db.run("UPDATE invitations SET revoked_at = ? WHERE workspace_id = ? AND email = ? AND accepted_at IS NULL AND revoked_at IS NULL", [nowIso(), principal.workspace.id, normalized]);
    db.run('INSERT INTO invitations (id, workspace_id, email, role, token_hash, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      newId('inv'),
      principal.workspace.id,
      normalized,
      role,
      sha256(token),
      principal.user.id,
      nowIso(),
      addDaysIso(7),
    ]);
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'member.invited', target: normalized, meta: { role }, ip });
  });
  const inviteUrl = `${config.publicUrl}/invite?token=${token}`;
  sendMail(db, normalized, `${principal.user.name} invited you to ${principal.workspace.name} on Raahgir`, `Join ${principal.workspace.name} as ${role}: ${inviteUrl}\n\nThe invitation is valid for 7 days.`);
  return { inviteUrl };
}

export function invitationPreview(db: Database, token: string) {
  const row = db.one<{ email: string; role: Role; workspace_name: string; inviter: string }>(
    `SELECT i.email, i.role, w.name AS workspace_name, u.name AS inviter FROM invitations i
     JOIN workspaces w ON w.id = i.workspace_id JOIN users u ON u.id = i.invited_by
     WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?`,
    [sha256(token), nowIso()],
  );
  if (!row) throw new HttpError(404, 'This invitation has expired or was withdrawn.', 'token_invalid');
  return { email: row.email, role: row.role, workspaceName: row.workspace_name, invitedBy: row.inviter, accountExists: Boolean(findUserByEmail(db, row.email)) };
}

export function acceptInvitation(db: Database, user: UserRow, token: string, ip: string): WorkspaceRow {
  return db.tx(() => {
    const invitation = db.one<{ id: string; workspace_id: string; email: string; role: Role }>(
      'SELECT id, workspace_id, email, role FROM invitations WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?',
      [sha256(token), nowIso()],
    );
    if (!invitation) throw new HttpError(404, 'This invitation has expired or was withdrawn.', 'token_invalid');
    if (normalizeEmail(invitation.email) !== normalizeEmail(user.email)) {
      throw new HttpError(403, `This invitation was sent to ${invitation.email}. Sign in with that email to accept it.`);
    }
    db.run('UPDATE invitations SET accepted_at = ? WHERE id = ?', [nowIso(), invitation.id]);
    db.run('INSERT OR IGNORE INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', [invitation.workspace_id, user.id, invitation.role, nowIso()]);
    // Accepting proves the person controls the address.
    db.run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?', [nowIso(), user.id]);
    audit(db, { workspaceId: invitation.workspace_id, userId: user.id, action: 'member.joined', meta: { role: invitation.role }, ip });
    return findWorkspace(db, invitation.workspace_id)!;
  });
}

export function revokeInvitation(db: Database, principal: Principal, invitationId: string, ip: string) {
  requirePermission(principal, 'members.manage');
  const changed = db.run('UPDATE invitations SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL', [
    nowIso(),
    invitationId,
    principal.workspace.id,
  ]).changes;
  if (!changed) throw new HttpError(404, 'Invitation not found.');
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'member.invite_revoked', target: invitationId, ip });
}

export function changeRole(db: Database, principal: Principal, userId: string, role: Exclude<Role, 'owner'>, ip: string) {
  requirePermission(principal, 'members.manage');
  const current = membership(db, principal.workspace.id, userId);
  if (!current) throw new HttpError(404, 'Member not found.');
  if (current === 'owner') throw new HttpError(400, 'The owner’s role cannot be changed. Transfer ownership first.');
  if ((current === 'admin' || role === 'admin') && principal.role !== 'owner') throw new HttpError(403, 'Only the owner can add or remove admins.');
  db.run('UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?', [role, principal.workspace.id, userId]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'member.role_changed', target: userId, meta: { from: current, to: role }, ip });
}

export function removeMember(db: Database, principal: Principal, userId: string, ip: string) {
  const leaving = userId === principal.user.id;
  if (!leaving) requirePermission(principal, 'members.manage');
  const current = membership(db, principal.workspace.id, userId);
  if (!current) throw new HttpError(404, 'Member not found.');
  if (current === 'owner') throw new HttpError(400, 'The owner cannot leave or be removed. Transfer ownership or delete the workspace.');
  if (current === 'admin' && !leaving && principal.role !== 'owner') throw new HttpError(403, 'Only the owner can remove an admin.');
  db.tx(() => {
    db.run('DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?', [principal.workspace.id, userId]);
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: leaving ? 'member.left' : 'member.removed', target: userId, ip });
  });
}

export function transferOwnership(db: Database, principal: Principal, userId: string, ip: string) {
  if (principal.role !== 'owner') throw new HttpError(403, 'Only the owner can transfer ownership.');
  if (principal.workspace.kind === 'personal') throw new HttpError(400, 'A personal workspace stays with its owner.');
  if (membership(db, principal.workspace.id, userId) !== 'admin') throw new HttpError(400, 'Make the person an admin first, then transfer ownership.');
  db.tx(() => {
    db.run("UPDATE memberships SET role = 'admin' WHERE workspace_id = ? AND user_id = ?", [principal.workspace.id, principal.user.id]);
    db.run("UPDATE memberships SET role = 'owner' WHERE workspace_id = ? AND user_id = ?", [principal.workspace.id, userId]);
    db.run('UPDATE workspaces SET owner_id = ? WHERE id = ?', [userId, principal.workspace.id]);
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'workspace.ownership_transferred', target: userId, ip });
  });
}

export function deleteWorkspace(db: Database, principal: Principal, ip: string) {
  requirePermission(principal, 'workspace.delete');
  if (principal.workspace.kind === 'personal') throw new HttpError(400, 'Your personal workspace is removed when you delete your account.');
  db.tx(() => {
    audit(db, { workspaceId: null, userId: principal.user.id, action: 'workspace.deleted', target: principal.workspace.id, meta: { name: principal.workspace.name }, ip });
    db.run('DELETE FROM workspaces WHERE id = ?', [principal.workspace.id]);
  });
}

/* ------------------------------------------------------------------------------------------
 * Account export and deletion (DPDP Act 2023: access and erasure on request)
 * ---------------------------------------------------------------------------------------- */

export function exportAccount(db: Database, principal: Principal) {
  const user = principal.user;
  const workspaces = listMyWorkspaces(db, user.id);
  const ownedIds = workspaces.filter((w) => w.role === 'owner').map((w) => w.id);
  const inOwned = (sql: string) => (ownedIds.length === 0 ? [] : db.all(sql.replace('$IDS', ownedIds.map(() => '?').join(',')), ownedIds));
  return {
    exportedAt: nowIso(),
    profile: { id: user.id, email: user.email, name: user.name, phone: user.phone, homeCity: user.home_city, bio: user.bio, createdAt: user.created_at },
    workspaces,
    travellers: inOwned('SELECT * FROM travellers WHERE workspace_id IN ($IDS)'),
    trips: inOwned('SELECT id, workspace_id, title, client_name, city_id, start_date, days, draft_json, created_at FROM trips WHERE workspace_id IN ($IDS)'),
    feedback: db.all('SELECT * FROM feedback WHERE created_by = ?', [user.id]),
    payments: inOwned('SELECT id, product, amount_paise, currency, status, created_at, paid_at FROM billing_orders WHERE workspace_id IN ($IDS)'),
    sessions: listSessions(db, user.id, principal.sessionId),
  };
}

/** Confirms with the password, or by typing the account email for accounts that sign in with Google only. */
export async function deleteAccount(db: Database, principal: Principal, confirmation: string, ip: string) {
  if (hasPassword(principal.user)) {
    if (!(await verifyPassword(confirmation, principal.user.password_hash))) throw new HttpError(400, 'Your password is not right.');
  } else if (normalizeEmail(confirmation) !== normalizeEmail(principal.user.email)) {
    throw new HttpError(400, 'Type your account email exactly to confirm.');
  }
  const userId = principal.user.id;
  const sharedAgency = db.one<{ name: string }>(
    `SELECT w.name FROM workspaces w WHERE w.owner_id = ? AND w.kind = 'agency'
     AND (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id) > 1`,
    [userId],
  );
  if (sharedAgency) throw new HttpError(409, `You own ${sharedAgency.name}, which has other members. Transfer ownership or delete it first.`);
  db.tx(() => {
    db.run('DELETE FROM workspaces WHERE owner_id = ?', [userId]);
    db.run('DELETE FROM memberships WHERE user_id = ?', [userId]);
    db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId]);
    db.run('DELETE FROM one_time_tokens WHERE user_id = ?', [userId]);
    // The row stays so audit entries and foreign keys still resolve, without any personal data.
    db.run("UPDATE users SET email = ?, name = 'Deleted user', password_hash = '!', google_sub = NULL, phone = NULL, home_city = NULL, bio = NULL, deleted_at = ? WHERE id = ?", [
      `deleted+${userId}@raahgir.invalid`,
      nowIso(),
      userId,
    ]);
    audit(db, { workspaceId: null, userId, action: 'account.deleted', ip });
  });
}

/** The plan a workspace gets if its subscription has run out. */
export const FREE_PLAN = PLANS.free;
