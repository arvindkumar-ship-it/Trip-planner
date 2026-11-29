import { findCity } from '@raahgir/catalog';
import type { Depth, Plan } from '@raahgir/engine';
import type { Database } from '../db';
import { planBodyOf, sanitizeDraft, sanitizeMember, type DraftMember, type DraftTrip } from '../draft';
import { HttpError } from '../http';
import type { PlanPool } from '../planPool';
import { parsePlanRequest } from '../requests';
import { addDaysIso, newId, newToken, nowIso, parseJson } from '../util';
import { audit, requirePermission, type Principal } from './accounts';
import { checkTripLimits, entitlementOf, finishPlanRun, refundPlanRun, reservePlanRun } from './billing';

/* ==========================================================================================
 * Trips and their plan versions
 * ======================================================================================== */

export interface TripRow {
  id: string;
  workspace_id: string;
  created_by: string;
  title: string;
  client_name: string | null;
  city_id: string;
  start_date: string;
  days: number;
  draft_json: string;
  latest_version: number;
  summary_json: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface TripSummary {
  stops: number;
  splits: number;
  averageFit: number;
  lowestFit: number;
  onTimePercent: number;
  depth: Depth;
  mustSeeMissing: number;
  travellers: string[];
}

function summarize(plan: Plan, draft: DraftTrip): TripSummary {
  const visits = plan.days.flatMap((day) => day.items.filter((item) => item.kind === 'visit'));
  const fits = plan.members.map((member) => member.fit);
  return {
    stops: visits.length,
    splits: visits.filter((visit) => visit.kind === 'visit' && visit.split).length,
    averageFit: Math.round(fits.reduce((a, b) => a + b, 0) / Math.max(1, fits.length)),
    lowestFit: Math.min(...fits),
    onTimePercent: Math.round(Math.min(...plan.days.map((day) => day.robustness.allStopsProbability)) * 100),
    depth: plan.depth,
    mustSeeMissing: plan.mustSeeMissing.length,
    travellers: draft.members.map((member) => member.name),
  };
}

export function cityName(cityId: string) {
  return findCity(cityId)?.name ?? cityId;
}

function tripCard(row: TripRow) {
  return {
    id: row.id,
    title: row.title,
    clientName: row.client_name,
    cityId: row.city_id,
    cityName: cityName(row.city_id),
    startDate: row.start_date,
    days: row.days,
    latestVersion: row.latest_version,
    summary: parseJson<TripSummary | null>(row.summary_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archived: Boolean(row.archived_at),
  };
}

export function loadTrip(db: Database, principal: Principal, tripId: string): TripRow {
  const row = db.one<TripRow>('SELECT * FROM trips WHERE id = ? AND workspace_id = ?', [tripId, principal.workspace.id]);
  // Same answer for "does not exist" and "belongs to someone else": ids are not an oracle.
  if (!row) throw new HttpError(404, 'Trip not found.');
  return row;
}

export function listTrips(db: Database, principal: Principal, options: { archived: boolean; query: string }) {
  requirePermission(principal, 'trips.read');
  const like = `%${options.query.replace(/[%_]/g, '')}%`;
  return db
    .all<TripRow>(
      `SELECT * FROM trips WHERE workspace_id = ? AND (archived_at IS NOT NULL) = ?
       AND (title LIKE ? OR IFNULL(client_name, '') LIKE ?) ORDER BY updated_at DESC LIMIT 200`,
      [principal.workspace.id, options.archived ? 1 : 0, like, like],
    )
    .map(tripCard);
}

function defaultTitle(draft: DraftTrip) {
  const date = new Date(`${draft.startDate}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${cityName(draft.cityId)} family trip, ${date}`;
}

export function createTrip(db: Database, principal: Principal, input: { title?: string; clientName?: string | null; draft: unknown }, ip: string) {
  requirePermission(principal, 'trips.write');
  const draft = sanitizeDraft(input.draft);
  const id = newId('trp');
  const now = nowIso();
  db.run('INSERT INTO trips (id, workspace_id, created_by, title, client_name, city_id, start_date, days, draft_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    id,
    principal.workspace.id,
    principal.user.id,
    input.title?.trim() || defaultTitle(draft),
    input.clientName?.trim() || null,
    draft.cityId,
    draft.startDate,
    draft.days,
    JSON.stringify(draft),
    now,
    now,
  ]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.created', target: id, ip });
  return tripCard(db.one<TripRow>('SELECT * FROM trips WHERE id = ?', [id])!);
}

export function getTrip(db: Database, principal: Principal, tripId: string, version?: number) {
  requirePermission(principal, 'trips.read');
  const row = loadTrip(db, principal, tripId);
  const versions = db.all<{ version: number; depth: string; created_at: string; created_by: string | null; plan_json: string; draft_json: string }>(
    'SELECT version, depth, created_at, created_by, plan_json, draft_json FROM plan_versions WHERE trip_id = ? ORDER BY version DESC',
    [row.id],
  );
  const chosen = version ? versions.find((entry) => entry.version === version) : versions[0];
  if (version && !chosen) throw new HttpError(404, 'That plan version does not exist.');
  const authors = new Map(db.all<{ id: string; name: string }>('SELECT id, name FROM users WHERE id IN (SELECT created_by FROM plan_versions WHERE trip_id = ?)', [row.id]).map((u) => [u.id, u.name]));

  return {
    trip: tripCard(row),
    draft: parseJson<DraftTrip>(row.draft_json, null as unknown as DraftTrip),
    plan: chosen ? parseJson<Plan | null>(chosen.plan_json, null) : null,
    /** The draft the shown plan was made from, so names and chips match even after edits. */
    planDraft: chosen ? parseJson<DraftTrip | null>(chosen.draft_json, null) : null,
    version: chosen?.version ?? null,
    versions: versions.map((entry) => {
      const plan = parseJson<Plan | null>(entry.plan_json, null);
      const draft = parseJson<DraftTrip | null>(entry.draft_json, null);
      return {
        version: entry.version,
        depth: entry.depth,
        createdAt: entry.created_at,
        createdBy: entry.created_by ? (authors.get(entry.created_by) ?? 'Deleted user') : 'API',
        summary: plan && draft ? summarize(plan, draft) : null,
      };
    }),
    shareLinks: listShareLinks(db, row.id),
    feedback: db
      .all<{ version: number; place_id: string; traveller_name: string; rating: number; note: string | null; consent_model: number }>(
        'SELECT version, place_id, traveller_name, rating, note, consent_model FROM feedback WHERE trip_id = ?',
        [row.id],
      )
      .map((f) => ({ version: f.version, placeId: f.place_id, traveller: f.traveller_name, rating: f.rating, note: f.note, consent: Boolean(f.consent_model) })),
  };
}

export function updateTrip(db: Database, principal: Principal, tripId: string, patch: { title?: string; clientName?: string | null; draft?: unknown }, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const draft = patch.draft === undefined ? null : sanitizeDraft(patch.draft);
  db.run('UPDATE trips SET title = ?, client_name = ?, city_id = ?, start_date = ?, days = ?, draft_json = ?, updated_at = ? WHERE id = ?', [
    patch.title?.trim() || row.title,
    patch.clientName === undefined ? row.client_name : patch.clientName?.trim() || null,
    draft?.cityId ?? row.city_id,
    draft?.startDate ?? row.start_date,
    draft?.days ?? row.days,
    draft ? JSON.stringify(draft) : row.draft_json,
    nowIso(),
    row.id,
  ]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.updated', target: row.id, meta: { draft: Boolean(draft) }, ip });
  return tripCard(db.one<TripRow>('SELECT * FROM trips WHERE id = ?', [row.id])!);
}

export function setArchived(db: Database, principal: Principal, tripId: string, archived: boolean, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  db.run('UPDATE trips SET archived_at = ?, updated_at = ? WHERE id = ?', [archived ? nowIso() : null, nowIso(), row.id]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: archived ? 'trip.archived' : 'trip.restored', target: row.id, ip });
}

export function deleteTrip(db: Database, principal: Principal, tripId: string, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  db.tx(() => {
    db.run('DELETE FROM trips WHERE id = ?', [row.id]);
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.deleted', target: row.id, meta: { title: row.title }, ip });
  });
}

export function duplicateTrip(db: Database, principal: Principal, tripId: string, ip: string) {
  const row = loadTrip(db, principal, tripId);
  return createTrip(db, principal, { title: `${row.title} (copy)`, clientName: row.client_name, draft: parseJson(row.draft_json, {}) }, ip);
}

/**
 * The paid action: reserve quota, run the planner off-thread, store the result
 * as a new version, and give the quota back if anything fails.
 */
export async function runPlan(db: Database, pool: PlanPool, principal: Principal, tripId: string, depth: Depth, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const draft = parseJson<DraftTrip | null>(row.draft_json, null);
  if (!draft) throw new HttpError(400, 'This trip has no saved details to plan from.');
  const city = findCity(draft.cityId);
  if (!city) throw new HttpError(400, 'This trip’s city is no longer available.');

  const { plan: entitlement } = entitlementOf(db, principal.workspace.id);
  checkTripLimits(entitlement, draft.days, draft.members.length, depth);
  const { trip, depth: parsedDepth } = parsePlanRequest(planBodyOf(draft, depth), city);

  const run = reservePlanRun(db, { workspaceId: principal.workspace.id, userId: principal.user.id, apiKeyId: principal.apiKeyId }, parsedDepth, row.id);
  const started = Date.now();
  let plan: Plan;
  try {
    plan = await pool.plan(trip, parsedDepth);
  } catch (error) {
    refundPlanRun(db, run.id);
    throw error;
  }

  const version = db.tx(() => {
    const next = Number(db.one<{ v: number }>('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM plan_versions WHERE trip_id = ?', [row.id])!.v);
    db.run('INSERT INTO plan_versions (id, trip_id, version, depth, draft_json, plan_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      newId('pv'),
      row.id,
      next,
      parsedDepth,
      JSON.stringify(draft),
      JSON.stringify(plan),
      principal.apiKeyId ? null : principal.user.id,
      nowIso(),
    ]);
    db.run('UPDATE trips SET latest_version = ?, summary_json = ?, updated_at = ? WHERE id = ?', [next, JSON.stringify(summarize(plan, draft)), nowIso(), row.id]);
    finishPlanRun(db, run.id, Date.now() - started);
    audit(db, {
      workspaceId: principal.workspace.id,
      userId: principal.user.id,
      action: 'trip.planned',
      target: row.id,
      meta: { version: next, depth: parsedDepth, source: run.source, viaApiKey: principal.apiKeyId },
      ip,
    });
    return next;
  });

  return { version, plan, source: run.source };
}

/* ==========================================================================================
 * Share links: read-only itinerary pages for the family WhatsApp group.
 * The token is a capability, stored as-is so it can be copied again; links
 * can be revoked or set to expire, and they never expose the account.
 * ======================================================================================== */

function listShareLinks(db: Database, tripId: string) {
  return db
    .all<{ id: string; token: string; created_at: string; expires_at: string | null; views: number }>(
      'SELECT id, token, created_at, expires_at, views FROM share_links WHERE trip_id = ? AND revoked_at IS NULL ORDER BY created_at DESC',
      [tripId],
    )
    .map((link) => ({ id: link.id, token: link.token, createdAt: link.created_at, expiresAt: link.expires_at, views: Number(link.views), expired: Boolean(link.expires_at && link.expires_at <= nowIso()) }));
}

export function createShareLink(db: Database, principal: Principal, tripId: string, expiresInDays: number | null, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const hasItinerary = Boolean(db.one('SELECT 1 AS found FROM itinerary_versions WHERE trip_id = ?', [row.id]));
  if (row.latest_version === 0 && !hasItinerary) throw new HttpError(400, 'Make a plan first, then share it.');
  const active = Number(db.one<{ n: number }>('SELECT COUNT(*) AS n FROM share_links WHERE trip_id = ? AND revoked_at IS NULL', [row.id])!.n);
  if (active >= 10) throw new HttpError(400, 'A trip can have up to 10 active links. Revoke an old one first.');
  const id = newId('shr');
  db.run('INSERT INTO share_links (id, trip_id, token, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    row.id,
    newToken().slice(0, 22),
    principal.user.id,
    nowIso(),
    expiresInDays ? addDaysIso(expiresInDays) : null,
  ]);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.shared', target: row.id, meta: { linkId: id, expiresInDays }, ip });
  return listShareLinks(db, row.id).find((link) => link.id === id)!;
}

export function revokeShareLink(db: Database, principal: Principal, tripId: string, linkId: string, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const changed = db.run('UPDATE share_links SET revoked_at = ? WHERE id = ? AND trip_id = ? AND revoked_at IS NULL', [nowIso(), linkId, row.id]).changes;
  if (!changed) throw new HttpError(404, 'Link not found.');
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.share_revoked', target: row.id, meta: { linkId }, ip });
}

export function sharedTrip(db: Database, token: string) {
  const link = db.one<{ id: string; trip_id: string; expires_at: string | null }>('SELECT id, trip_id, expires_at FROM share_links WHERE token = ? AND revoked_at IS NULL', [token]);
  if (!link || (link.expires_at && link.expires_at <= nowIso())) throw new HttpError(404, 'This link has expired or was turned off by the person who shared it.');
  const trip = db.one<TripRow>('SELECT * FROM trips WHERE id = ?', [link.trip_id]);
  const version = trip && db.one<{ plan_json: string; draft_json: string; version: number }>('SELECT plan_json, draft_json, version FROM plan_versions WHERE trip_id = ? AND version = ?', [trip.id, trip.latest_version]);
  if (!trip || !version) throw new HttpError(404, 'This trip has no plan to show yet.');
  const workspace = db.one<{ kind: string; name: string; brand_name: string | null; brand_color: string | null; support_phone: string | null; state: string }>(
    'SELECT kind, name, brand_name, brand_color, support_phone, state FROM workspaces WHERE id = ?',
    [trip.workspace_id],
  );
  if (!workspace || workspace.state !== 'active') throw new HttpError(404, 'This link is not available.');
  db.run('UPDATE share_links SET views = views + 1 WHERE id = ?', [link.id]);

  const branding = entitlementOf(db, trip.workspace_id).plan.limits.branding;
  const draft = parseJson<DraftTrip>(version.draft_json, null as unknown as DraftTrip);
  return {
    title: trip.title,
    cityId: trip.city_id,
    cityName: cityName(trip.city_id),
    plan: parseJson<Plan>(version.plan_json, null as unknown as Plan),
    // Only first names and age bands leave the account: no tolerances, tastes or answers.
    travellers: draft.members.map((member) => ({ name: member.name, ageBand: member.ageBand })),
    brand: branding ? { name: workspace.brand_name || workspace.name, color: workspace.brand_color, phone: workspace.support_phone } : null,
  };
}

/* ==========================================================================================
 * Feedback after the trip: "did Dadi enjoy Amber?", with consent to use it for tuning.
 * ======================================================================================== */

export function saveFeedback(
  db: Database,
  principal: Principal,
  tripId: string,
  entries: Array<{ version: number; placeId: string; traveller: string; rating: number; note: string | null; consent: boolean }>,
  ip: string,
) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  db.tx(() => {
    for (const entry of entries) {
      const version = db.one<{ plan_json: string }>('SELECT plan_json FROM plan_versions WHERE trip_id = ? AND version = ?', [row.id, entry.version]);
      if (!version) throw new HttpError(400, `Plan version ${entry.version} does not exist.`);
      const plan = parseJson<Plan | null>(version.plan_json, null);
      const inPlan = plan?.days.some((day) => day.items.some((item) => item.kind === 'visit' && (item.placeId === entry.placeId || item.split?.placeId === entry.placeId)));
      if (!inPlan) throw new HttpError(400, 'Feedback can only be given for stops in the plan.');
      db.run(
        `INSERT INTO feedback (id, trip_id, version, place_id, traveller_name, rating, note, consent_model, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(trip_id, version, place_id, traveller_name) DO UPDATE SET rating = excluded.rating, note = excluded.note, consent_model = excluded.consent_model`,
        [newId('fb'), row.id, entry.version, entry.placeId, entry.traveller, entry.rating, entry.note, entry.consent ? 1 : 0, principal.user.id, nowIso()],
      );
    }
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.feedback', target: row.id, meta: { entries: entries.length }, ip });
  });
}

/* ==========================================================================================
 * Calendar export (.ics): every stop on every phone, in IST, split lanes included.
 * ======================================================================================== */

export const icsText = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function foldLine(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 74) {
    let cut = 74;
    while (Buffer.byteLength(rest.slice(0, cut)) > 74) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

export function calendarOf(db: Database, principal: Principal, tripId: string): string {
  requirePermission(principal, 'trips.read');
  if (!entitlementOf(db, principal.workspace.id).plan.limits.calendarExport) {
    throw new HttpError(402, 'Calendar export is part of Yatri and Agency.', 'upgrade_required');
  }
  const row = loadTrip(db, principal, tripId);
  const version = db.one<{ plan_json: string; draft_json: string }>('SELECT plan_json, draft_json FROM plan_versions WHERE trip_id = ? AND version = ?', [row.id, row.latest_version]);
  if (!version) throw new HttpError(400, 'Make a plan first.');
  const plan = parseJson<Plan>(version.plan_json, null as unknown as Plan);
  const draft = parseJson<DraftTrip>(version.draft_json, null as unknown as DraftTrip);
  const nameOf = (memberId: string) => draft.members[Number(memberId.slice(1))]?.name ?? memberId;
  const stamp = nowIso().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const local = (date: string, clock: string) => `${date.replace(/-/g, '')}T${clock.replace(':', '')}00`;

  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Raahgir//Family trip planner//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(row.title)}`];
  lines.push('BEGIN:VTIMEZONE', 'TZID:Asia/Kolkata', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0530', 'TZOFFSETTO:+0530', 'TZNAME:IST', 'END:STANDARD', 'END:VTIMEZONE');
  plan.days.forEach((day, dayIndex) => {
    day.items.forEach((item, itemIndex) => {
      const summary = item.kind === 'rest' ? 'Rest at base' : item.name;
      const details =
        item.kind === 'rest'
          ? item.reasons.join('\n')
          : [
              `${item.area}`,
              ...item.reasons,
              item.split ? `\nSplit: ${item.split.memberIds.map(nameOf).join(', ')}: ${item.split.activity}. ${item.split.why}` : '',
              item.travelMinutes ? `\n${item.travelMinutes} min on the road before this stop.` : '',
            ]
              .filter(Boolean)
              .join('\n');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${row.id}-v${row.latest_version}-d${dayIndex}-${itemIndex}@raahgir.in`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Kolkata:${local(day.date, item.start)}`,
        `DTEND;TZID=Asia/Kolkata:${local(day.date, item.end)}`,
        `SUMMARY:${icsText(summary)}`,
        `DESCRIPTION:${icsText(details)}`,
        ...(item.kind === 'visit' ? [`LOCATION:${icsText(`${item.name}, ${item.area}, ${cityName(plan.cityId)}`)}`] : []),
        'END:VEVENT',
      );
    });
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/* ==========================================================================================
 * Family profiles: travellers saved once, reused on every trip.
 * ======================================================================================== */

interface TravellerRow {
  id: string;
  name: string;
  relation: string | null;
  age_band: string;
  mobility: string;
  pace: string;
  vegetarian: number;
  heat_tolerance: number;
  crowd_tolerance: number;
  feelings_json: string;
  comparisons_json: string;
  updated_at: string;
}

function travellerOut(row: TravellerRow) {
  return {
    id: row.id,
    relation: row.relation,
    updatedAt: row.updated_at,
    member: {
      key: row.id,
      name: row.name,
      ageBand: row.age_band,
      mobility: row.mobility,
      pace: row.pace,
      vegetarian: Boolean(row.vegetarian),
      heatTolerance: Number(row.heat_tolerance),
      crowdTolerance: Number(row.crowd_tolerance),
      feelings: parseJson(row.feelings_json, {}),
      comparisons: parseJson(row.comparisons_json, []),
    } as DraftMember,
  };
}

export function listTravellers(db: Database, principal: Principal) {
  requirePermission(principal, 'trips.read');
  return db.all<TravellerRow>('SELECT * FROM travellers WHERE workspace_id = ? ORDER BY name COLLATE NOCASE', [principal.workspace.id]).map(travellerOut);
}

export function saveTraveller(db: Database, principal: Principal, input: { id?: string; relation?: string | null; member: unknown }, ip: string) {
  requirePermission(principal, 'family.write');
  const member = sanitizeMember(input.member, 'member');
  const relation = input.relation?.trim().slice(0, 40) || null;
  const now = nowIso();
  const values = [member.name, relation, member.ageBand, member.mobility, member.pace, member.vegetarian ? 1 : 0, member.heatTolerance, member.crowdTolerance, JSON.stringify(member.feelings), JSON.stringify(member.comparisons)];

  return db.tx(() => {
    if (input.id) {
      const changed = db.run(
        `UPDATE travellers SET name = ?, relation = ?, age_band = ?, mobility = ?, pace = ?, vegetarian = ?, heat_tolerance = ?, crowd_tolerance = ?,
         feelings_json = ?, comparisons_json = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
        [...values, now, input.id, principal.workspace.id],
      ).changes;
      if (!changed) throw new HttpError(404, 'Traveller not found.');
      return travellerOut(db.one<TravellerRow>('SELECT * FROM travellers WHERE id = ?', [input.id])!);
    }
    const { plan } = entitlementOf(db, principal.workspace.id);
    const count = Number(db.one<{ n: number }>('SELECT COUNT(*) AS n FROM travellers WHERE workspace_id = ?', [principal.workspace.id])!.n);
    if (count >= plan.limits.savedTravellers) throw new HttpError(402, `${plan.name} saves up to ${plan.limits.savedTravellers} travellers.`, 'upgrade_required');
    const id = newId('trv');
    db.run(
      `INSERT INTO travellers (id, workspace_id, name, relation, age_band, mobility, pace, vegetarian, heat_tolerance, crowd_tolerance, feelings_json, comparisons_json, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, principal.workspace.id, ...values, principal.user.id, now, now],
    );
    audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'traveller.saved', target: id, ip });
    return travellerOut(db.one<TravellerRow>('SELECT * FROM travellers WHERE id = ?', [id])!);
  });
}

export function deleteTraveller(db: Database, principal: Principal, id: string, ip: string) {
  requirePermission(principal, 'family.write');
  const changed = db.run('DELETE FROM travellers WHERE id = ? AND workspace_id = ?', [id, principal.workspace.id]).changes;
  if (!changed) throw new HttpError(404, 'Traveller not found.');
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'traveller.deleted', target: id, ip });
}
