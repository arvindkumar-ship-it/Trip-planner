import {
  approveReplan,
  CLASSIC_CIRCUIT,
  commitEdit,
  driveText,
  findCity,
  itineraryMap,
  previewReorder,
  ReplanError,
  restoreVersion,
  startHistory,
  type ItineraryHistory,
  type ItineraryVersion,
  type PacingOption,
  type ReplanChange,
  type ReplanProposal,
} from '@raahgir/catalog';
import type { Plan } from '@raahgir/engine';
import type { Database } from '../db';
import { planBodyOf, routeCitiesOf, type Budget, type DraftTrip } from '../draft';
import { HttpError } from '../http';
import type { PlanPool } from '../planPool';
import { parsePlanRequest } from '../requests';
import { newId, nowIso, parseJson } from '../util';
import { audit, requirePermission, type Principal } from './accounts';
import { checkTripLimits, entitlementOf, finishPlanRun, refundPlanRun, reservePlanRun } from './billing';
import { cityName, foldLine, icsText, loadTrip, type TripRow } from './trips';

/* ==========================================================================================
 * Multi-city itineraries: saved as versions, shared with the existing share links, and
 * exported as .ics. The history always comes from the catalog's own functions (startHistory,
 * approveReplan, restoreVersion, commitEdit), so a client can never hand the server a plan
 * to store. Every figure is an estimate and says so.
 * ======================================================================================== */

const ESTIMATE_NOTICE = 'Drive times, costs and tiredness are estimates from curated data. They are not live or measured.';

interface VersionRow {
  version: number;
  source: string;
  note: string;
  version_json: string;
  created_by: string | null;
  created_at: string;
}

function loadHistory(db: Database, tripId: string): ItineraryHistory {
  const rows = db.all<VersionRow>('SELECT version, version_json FROM itinerary_versions WHERE trip_id = ? ORDER BY version', [tripId]);
  return { versions: rows.map((row) => parseJson<ItineraryVersion>(row.version_json, null as unknown as ItineraryVersion)) };
}

/**
 * Saves a history. Append-only: the versions already stored must match the start of
 * `history`, and only the new ones are written. Saving the same history twice is a no-op.
 */
export function saveItinerary(db: Database, principal: Principal, tripId: string, history: ItineraryHistory, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const { versions } = history;
  if (versions.length === 0 || versions.some((entry, index) => entry.version !== index + 1)) {
    throw new HttpError(400, 'An itinerary needs its versions numbered 1, 2, 3 in order.');
  }
  return db.tx(() => {
    const saved = db.all<{ version: number; created_at: string }>('SELECT version, created_at FROM itinerary_versions WHERE trip_id = ? ORDER BY version', [row.id]);
    if (saved.length > versions.length || saved.some((entry, index) => versions[index]!.createdAt !== entry.created_at)) {
      throw new HttpError(409, 'This trip’s itinerary was changed somewhere else. Reload it before saving.');
    }
    const added = versions.slice(saved.length);
    for (const entry of added) {
      db.run('INSERT INTO itinerary_versions (id, trip_id, version, source, note, version_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
        newId('itv'),
        row.id,
        entry.version,
        entry.source,
        entry.note,
        JSON.stringify(entry),
        principal.apiKeyId ? null : principal.user.id,
        entry.createdAt,
      ]);
    }
    if (added.length > 0) {
      db.run('UPDATE trips SET updated_at = ? WHERE id = ?', [nowIso(), row.id]);
      audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.itinerary_saved', target: row.id, meta: { version: versions.length, added: added.length }, ip });
    }
    return { version: versions.length, added: added.length };
  });
}

/** The saved itinerary: every version in short, and one version in full (the latest unless asked). The planning request, with each traveller's tastes, stays on the server. */
export function getItinerary(db: Database, principal: Principal, tripId: string, version?: number) {
  requirePermission(principal, 'trips.read');
  const row = loadTrip(db, principal, tripId);
  const rows = db.all<VersionRow>('SELECT version, source, note, version_json, created_by, created_at FROM itinerary_versions WHERE trip_id = ? ORDER BY version DESC', [row.id]);
  if (rows.length === 0) throw new HttpError(404, 'This trip has no saved itinerary yet.');
  const chosen = version ? rows.find((entry) => entry.version === version) : rows[0];
  if (!chosen) throw new HttpError(404, 'That itinerary version does not exist.');
  const authors = new Map(db.all<{ id: string; name: string }>('SELECT id, name FROM users WHERE id IN (SELECT created_by FROM itinerary_versions WHERE trip_id = ?)', [row.id]).map((u) => [u.id, u.name]));

  const full = parseJson<ItineraryVersion>(chosen.version_json, null as unknown as ItineraryVersion);
  const { request: _request, ...shown } = full;
  const draft = parseJson<DraftTrip | null>(row.draft_json, null);
  return {
    tripId: row.id,
    latestVersion: rows[0]!.version,
    current: shown,
    /** Pins and routes for the map, with every minute an estimate. */
    map: itineraryMap(full),
    notice: ESTIMATE_NOTICE,
    versions: rows.map((entry) => {
      const parsed = parseJson<ItineraryVersion>(entry.version_json, null as unknown as ItineraryVersion);
      return {
        version: entry.version,
        source: entry.source,
        note: entry.note,
        createdAt: entry.created_at,
        createdBy: entry.created_by ? (authors.get(entry.created_by) ?? 'Deleted user') : 'API',
        summary: parsed.summary,
      };
    }),
    /** Who is travelling (key, first name, age band) and where they start from: the live trip day needs both. */
    travellers: (draft?.members ?? []).map((member) => ({ key: member.key, name: member.name, ageBand: member.ageBand })),
    origin: draft?.origin ?? null,
    budget: draft?.budget ?? null,
  };
}

/** Brings an older version back as a new one, at the traveller's request. It plans nothing, so it is quick. */
export function restoreItinerary(db: Database, principal: Principal, tripId: string, version: number, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const history = loadHistory(db, row.id);
  if (history.versions.length === 0) throw new HttpError(404, 'This trip has no saved itinerary yet.');
  try {
    return saveItinerary(db, principal, row.id, restoreVersion(history, version, nowIso()), ip);
  } catch (error) {
    if (error instanceof ReplanError) throw new HttpError(404, error.message);
    throw error;
  }
}

/* ==========================================================================================
 * Choosing and changing an itinerary through the app. The planner runs in the worker pool and
 * every result is kept on the server for a while, so what the traveller approves is exactly
 * what was planned: the browser sends a choice, never a plan. Options and replans spend one
 * plan from the month's allowance (refunded on failure); a reorder is quick and free.
 * ======================================================================================== */

const PENDING_MS = 30 * 60_000;
const PENDING_MAX = 200;
const pending = new Map<string, { tripId: string; workspaceId: string; expires: number; value: unknown }>();

function keep(principal: Principal, tripId: string, prefix: string, value: unknown): string {
  const now = Date.now();
  for (const [id, entry] of pending) if (entry.expires <= now) pending.delete(id);
  while (pending.size >= PENDING_MAX) pending.delete(pending.keys().next().value as string);
  const id = newId(prefix);
  pending.set(id, { tripId, workspaceId: principal.workspace.id, expires: now + PENDING_MS, value });
  return id;
}

function take<T>(principal: Principal, tripId: string, id: string): T {
  const entry = pending.get(id);
  if (!entry || entry.expires <= Date.now() || entry.tripId !== tripId || entry.workspaceId !== principal.workspace.id) {
    throw new HttpError(404, 'That choice has expired or was not found. Ask for it again.');
  }
  return entry.value as T;
}

const hasItinerary = (db: Database, tripId: string) => Boolean(db.one('SELECT 1 AS found FROM itinerary_versions WHERE trip_id = ?', [tripId]));

/** How the family's budget choice moves the estimate: rooms change most, meals a little. */
const BUDGET_SCALE: Record<Budget, { stay: [number, number]; food: [number, number] }> = {
  simple: { stay: [0.6, 0.85], food: [0.8, 0.9] },
  comfortable: { stay: [1, 1], food: [1, 1] },
  luxury: { stay: [2.2, 4], food: [1.6, 2.2] },
};
const round50 = (value: number) => Math.round(value / 50) * 50;

function budgetFor(option: PacingOption, budget: Budget) {
  const scale = BUDGET_SCALE[budget];
  const { stay, food, transport, tickets } = option.budget.breakdown;
  const scaled = {
    stay: [round50(stay[0] * scale.stay[0]), round50(stay[1] * scale.stay[1])] as [number, number],
    food: [round50(food[0] * scale.food[0]), round50(food[1] * scale.food[1])] as [number, number],
    transport,
    tickets,
  };
  return {
    ...option.budget,
    level: budget,
    lowInr: scaled.stay[0] + scaled.food[0] + transport[0] + tickets[0],
    highInr: scaled.stay[1] + scaled.food[1] + transport[1] + tickets[1],
    breakdown: scaled,
  };
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function optionCard(option: PacingOption, budget: Budget = 'comfortable') {
  const days = option.plan.legs.flatMap((leg) => [...(leg.transfer?.plan?.days ?? []), ...(leg.plan?.days ?? [])]);
  return {
    /** The day's hours and rest breaks: what really differs between Relaxed and Fast. */
    hours: { start: clock(option.request.dayStart), end: clock(option.request.dayEnd) },
    restBreaks: days.reduce((sum, day) => sum + day.items.filter((item) => item.kind === 'rest').length, 0),
    visits: days.reduce((sum, day) => sum + day.items.filter((item) => item.kind === 'visit').length, 0),
    pace: option.pace,
    label: option.label,
    bases: option.bases,
    nightsPerBase: option.nightsPerBase,
    route: option.route.map((base) => ({ cityId: base.cityId, cityName: cityName(base.cityId), nights: base.nights })),
    activitiesPerDay: option.activitiesPerDay,
    intercityMinutes: option.intercityMinutes,
    localTravelMinutes: option.localTravelMinutes,
    fatigue: option.fatigue,
    budget: budgetFor(option, budget),
    bestFor: option.bestFor,
    tradeOffs: option.tradeOffs,
    issues: option.issues,
  };
}

/**
 * The engine request for a draft over several cities. It is checked against the start city,
 * then the must-sees in the other cities go back in so each base plans its own (the
 * multi-city planner keeps only the ones in that base's city).
 */
function multiCityRequest(draft: DraftTrip, city: NonNullable<ReturnType<typeof findCity>>) {
  const { trip } = parsePlanRequest(planBodyOf(draft, 'standard'), city);
  trip.mustSee = [...new Set([...trip.mustSee, ...draft.mustSee])];
  trip.exclude = [...new Set([...trip.exclude, ...draft.exclude])];
  trip.members.forEach((member, index) => {
    member.mustSee = [...new Set([...(member.mustSee ?? []), ...(draft.members[index]?.mustSee ?? [])])];
  });
  return trip;
}

/** The longest trip someone can preview before making an account, as with a single-city try. */
/** Long enough to see a two- or three-city route before signing up (two nights a city). */
export const PREVIEW_MAX_DAYS = 7;

/**
 * "See your three routes" before signing up: the same options a trip gets, for a draft that is not
 * saved anywhere. Choosing one needs an account; the app keeps the draft and asks again after signup.
 */
export async function previewOptions(pool: PlanPool, draft: DraftTrip) {
  const city = findCity(draft.cityId);
  if (!city) throw new HttpError(400, 'draft.cityId is not a city Raahgir plans yet.');
  if (draft.days > PREVIEW_MAX_DAYS) throw new HttpError(402, `Trying without an account plans up to ${PREVIEW_MAX_DAYS} days. Create a free account for more.`, 'signup_required');
  const options = await pool.options(multiCityRequest(draft, city), routeCitiesOf(draft, CLASSIC_CIRCUIT), 'standard', Boolean(draft.cityIds?.length), true);
  return { options: options.map((option) => ({ ...optionCard(option, draft.budget), map: itineraryMap(startHistory(option, nowIso()).versions[0]!) })) };
}

/** Runs the planner for a trip's chosen cities and keeps the three options until one is chosen. */
export async function planOptions(db: Database, pool: PlanPool, principal: Principal, tripId: string, cityIds: string[] | undefined, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  if (hasItinerary(db, row.id)) throw new HttpError(409, 'This trip already has an itinerary. Use a replan to change it.');
  const draft = parseJson<DraftTrip | null>(row.draft_json, null);
  const city = draft && findCity(draft.cityId);
  if (!draft || !city) throw new HttpError(400, 'This trip has no saved details to plan from.');
  const ids = cityIds ?? routeCitiesOf(draft, CLASSIC_CIRCUIT);
  for (const id of ids) if (!findCity(id)) throw new HttpError(400, `${id} is not a city Raahgir plans yet.`);

  checkTripLimits(entitlementOf(db, principal.workspace.id).plan, draft.days, draft.members.length, 'standard');
  const trip = multiCityRequest(draft, city);

  const run = reservePlanRun(db, { workspaceId: principal.workspace.id, userId: principal.user.id, apiKeyId: principal.apiKeyId }, 'standard', row.id);
  const started = Date.now();
  let options: PacingOption[];
  try {
    // Cities the family named are kept in every option; otherwise the options differ in how many they see.
    options = await pool.options(trip, ids, 'standard', Boolean(cityIds?.length || draft.cityIds?.length));
  } catch (error) {
    refundPlanRun(db, run.id);
    throw error;
  }
  finishPlanRun(db, run.id, Date.now() - started);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.options', target: row.id, meta: { cities: ids, source: run.source }, ip });
  return {
    optionsId: keep(principal, row.id, 'opt', options),
    // Each option carries its map so the three routes can be drawn side by side before choosing.
    options: options.map((option) => ({ ...optionCard(option, draft.budget), map: itineraryMap(startHistory(option, nowIso()).versions[0]!) })),
  };
}

/** Makes the chosen option version 1 of the trip's itinerary. */
export function startItinerary(db: Database, principal: Principal, tripId: string, optionsId: string, pace: string, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  if (hasItinerary(db, row.id)) throw new HttpError(409, 'This trip already has an itinerary. Use a replan to change it.');
  const option = take<PacingOption[]>(principal, row.id, optionsId).find((entry) => entry.pace === pace);
  if (!option) throw new HttpError(400, 'Choose Relaxed, Balanced or Fast.');
  const saved = saveItinerary(db, principal, row.id, startHistory(option, nowIso()), ip);
  pending.delete(optionsId);
  return saved;
}

/** At the traveller's request only: builds 2 to 3 alternatives. Nothing is saved until one is approved. */
export async function requestItineraryReplan(db: Database, pool: PlanPool, principal: Principal, tripId: string, change: ReplanChange, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const history = loadHistory(db, row.id);
  if (history.versions.length === 0) throw new HttpError(404, 'This trip has no saved itinerary yet.');

  const run = reservePlanRun(db, { workspaceId: principal.workspace.id, userId: principal.user.id, apiKeyId: principal.apiKeyId }, 'standard', row.id);
  const started = Date.now();
  let proposal: ReplanProposal;
  try {
    proposal = await pool.replan(history, change, 'standard');
  } catch (error) {
    refundPlanRun(db, run.id);
    throw error;
  }
  finishPlanRun(db, run.id, Date.now() - started);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.replan_requested', target: row.id, meta: { change: change.kind, source: run.source }, ip });
  return {
    proposalId: keep(principal, row.id, 'rpl', proposal),
    baseVersion: proposal.baseVersion,
    change: proposal.change,
    alternatives: proposal.alternatives.map(({ id, title, why, impact }) => ({ id, title, why, impact })),
  };
}

/** The only way a replan changes the trip: the chosen alternative becomes a new version. */
export function approveItineraryReplan(db: Database, principal: Principal, tripId: string, proposalId: string, alternativeId: string, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const proposal = take<ReplanProposal>(principal, row.id, proposalId);
  let next: ItineraryHistory;
  try {
    next = approveReplan(loadHistory(db, row.id), proposal, alternativeId, nowIso());
  } catch (error) {
    if (error instanceof ReplanError) throw new HttpError(409, error.message);
    throw error;
  }
  const saved = saveItinerary(db, principal, row.id, next, ip);
  pending.delete(proposalId);
  return saved;
}

export function rejectItineraryReplan(db: Database, principal: Principal, tripId: string, proposalId: string, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  take<ReplanProposal>(principal, row.id, proposalId);
  pending.delete(proposalId);
  audit(db, { workspaceId: principal.workspace.id, userId: principal.user.id, action: 'trip.replan_rejected', target: row.id, ip });
}

/**
 * A traveller's own new order for one day. Without `commit` it only shows the day and what it
 * would change; with `commit` (and the version the preview was made on) it adds a version.
 */
export function reorderItinerary(db: Database, principal: Principal, tripId: string, input: { date: string; order: string[]; commit: boolean; baseVersion?: number }, ip: string) {
  requirePermission(principal, 'trips.write');
  const row = loadTrip(db, principal, tripId);
  const history = loadHistory(db, row.id);
  if (history.versions.length === 0) throw new HttpError(404, 'This trip has no saved itinerary yet.');
  let proposal;
  try {
    proposal = previewReorder(history, input.date, input.order);
  } catch (error) {
    if (error instanceof ReplanError) throw new HttpError(400, error.message);
    throw error;
  }
  if (!input.commit) {
    const shown: ItineraryVersion = { ...proposal.version, version: proposal.baseVersion + 1, createdAt: nowIso(), source: 'edit' };
    return { baseVersion: proposal.baseVersion, date: proposal.date, day: proposal.day, impact: proposal.impact, map: itineraryMap(shown), notice: ESTIMATE_NOTICE };
  }
  if (input.baseVersion !== proposal.baseVersion) throw new HttpError(409, 'The itinerary changed after this preview was made. Reorder again.');
  return saveItinerary(db, principal, row.id, commitEdit(history, proposal, nowIso()), ip);
}

/* ==========================================================================================
 * Share: the existing share links (create, revoke, expire, count views) also open the saved
 * itinerary. Only first names and age bands leave the account, as with a single-city plan.
 * ======================================================================================== */

function liveShareLink(db: Database, token: string) {
  const link = db.one<{ id: string; trip_id: string; expires_at: string | null }>('SELECT id, trip_id, expires_at FROM share_links WHERE token = ? AND revoked_at IS NULL', [token]);
  if (!link || (link.expires_at && link.expires_at <= nowIso())) throw new HttpError(404, 'This link has expired or was turned off by the person who shared it.');
  return link;
}

/** The trip a share link opens, for live sharing on the trip day. */
export function tripOfShareToken(db: Database, token: string): { tripId: string; memberKeys: Map<string, string> } {
  const link = liveShareLink(db, token);
  const trip = db.one<TripRow>('SELECT * FROM trips WHERE id = ?', [link.trip_id]);
  if (!trip) throw new HttpError(404, 'This link is not available.');
  const draft = parseJson<DraftTrip | null>(trip.draft_json, null);
  return { tripId: trip.id, memberKeys: new Map((draft?.members ?? []).map((member) => [member.key, member.name])) };
}

export function sharedItinerary(db: Database, token: string) {
  const link = liveShareLink(db, token);
  const trip = db.one<TripRow>('SELECT * FROM trips WHERE id = ?', [link.trip_id]);
  const history = trip ? loadHistory(db, trip.id) : { versions: [] };
  const current = history.versions[history.versions.length - 1];
  if (!trip || !current) throw new HttpError(404, 'This trip has no itinerary to show yet.');
  const workspace = db.one<{ kind: string; name: string; brand_name: string | null; brand_color: string | null; support_phone: string | null; state: string }>(
    'SELECT kind, name, brand_name, brand_color, support_phone, state FROM workspaces WHERE id = ?',
    [trip.workspace_id],
  );
  if (!workspace || workspace.state !== 'active') throw new HttpError(404, 'This link is not available.');
  db.run('UPDATE share_links SET views = views + 1 WHERE id = ?', [link.id]);

  const branding = entitlementOf(db, trip.workspace_id).plan.limits.branding;
  const draft = parseJson<DraftTrip>(trip.draft_json, null as unknown as DraftTrip);
  return {
    title: trip.title,
    route: current.route.map((base) => ({ cityId: base.cityId, cityName: cityName(base.cityId), nights: base.nights })),
    note: current.note,
    plan: current.plan,
    summary: current.summary,
    map: itineraryMap(current),
    notice: ESTIMATE_NOTICE,
    travellers: draft.members.map((member) => ({ key: member.key, name: member.name, ageBand: member.ageBand })),
    brand: branding ? { name: workspace.brand_name || workspace.name, color: workspace.brand_color, phone: workspace.support_phone } : null,
  };
}

/* ==========================================================================================
 * Calendar export (.ics) of the latest version: the drives between cities, every stop, and
 * one all-day line per base, in IST, in the same format as the single-city export.
 * ======================================================================================== */

const dateOnly = (date: string) => date.replace(/-/g, '');
const dayAfter = (date: string) => dateOnly(new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
const localTime = (date: string, clock: string) => `${dateOnly(date)}T${clock.replace(':', '')}00`;

export function itineraryCalendar(db: Database, principal: Principal, tripId: string): string {
  requirePermission(principal, 'trips.read');
  if (!entitlementOf(db, principal.workspace.id).plan.limits.calendarExport) {
    throw new HttpError(402, 'Calendar export is part of Yatri and Agency.', 'upgrade_required');
  }
  const row = loadTrip(db, principal, tripId);
  const history = loadHistory(db, row.id);
  const current = history.versions[history.versions.length - 1];
  if (!current) throw new HttpError(400, 'Save an itinerary first.');

  const stamp = nowIso().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const uid = (suffix: string) => `${row.id}-itin-v${current.version}-${suffix}@raahgir.in`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Raahgir//Family trip planner//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsText(row.title)}`,
    `X-WR-CALDESC:${icsText(ESTIMATE_NOTICE)}`,
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Kolkata',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0530',
    'TZOFFSETTO:+0530',
    'TZNAME:IST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  const stops = (plan: Plan, tag: string) => {
    const nameOf = (memberId: string) => plan.members.find((member) => member.memberId === memberId)?.name ?? memberId;
    plan.days.forEach((day, dayIndex) => {
      day.items.forEach((item, itemIndex) => {
        const details =
          item.kind === 'rest'
            ? item.reasons.join('\n')
            : [
                `${item.area}`,
                ...item.reasons,
                item.split ? `\nSplit: ${item.split.memberIds.map(nameOf).join(', ')}: ${item.split.activity}. ${item.split.why}` : '',
                item.travelMinutes ? `\n${item.travelMinutes} min on the road before this stop (estimated).` : '',
              ]
                .filter(Boolean)
                .join('\n');
        lines.push(
          'BEGIN:VEVENT',
          `UID:${uid(`${tag}-d${dayIndex}-${itemIndex}`)}`,
          `DTSTAMP:${stamp}`,
          `DTSTART;TZID=Asia/Kolkata:${localTime(day.date, item.start)}`,
          `DTEND;TZID=Asia/Kolkata:${localTime(day.date, item.end)}`,
          `SUMMARY:${icsText(item.kind === 'rest' ? 'Rest at base' : item.name)}`,
          `DESCRIPTION:${icsText(details)}`,
          ...(item.kind === 'visit' ? [`LOCATION:${icsText(`${item.name}, ${item.area}, ${cityName(plan.cityId)}`)}`] : []),
          'END:VEVENT',
        );
      });
    });
  };

  current.plan.legs.forEach((leg, legIndex) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid(`l${legIndex}-stay`)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateOnly(leg.startDate)}`,
      `DTEND;VALUE=DATE:${dayAfter(leg.endDate)}`,
      `SUMMARY:${icsText(`Base: ${leg.cityName}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
    const { transfer } = leg;
    if (transfer) {
      const via = transfer.drive.via.length > 0 ? ` through ${transfer.drive.via.map(cityName).join(' and ')}` : '';
      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid(`l${legIndex}-drive`)}`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Kolkata:${localTime(transfer.date, transfer.leaveAt)}`,
        `DTEND;TZID=Asia/Kolkata:${localTime(transfer.date, transfer.arriveAt)}`,
        `SUMMARY:${icsText(`Drive: ${cityName(transfer.fromCityId)} to ${leg.cityName}`)}`,
        `DESCRIPTION:${icsText(`About ${driveText(transfer.drive.minutes)} by road, ${transfer.drive.km} km${via}. Estimated from curated road times, not live traffic.`)}`,
        `LOCATION:${icsText(`${leg.cityName}, Rajasthan`)}`,
        'END:VEVENT',
      );
      if (transfer.plan) stops(transfer.plan, `l${legIndex}-a`);
    }
    if (leg.plan) stops(leg.plan, `l${legIndex}`);
  });

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
