import { driveText, ReplanError, restoreVersion, type ItineraryHistory, type ItineraryVersion } from '@raahgir/catalog';
import type { Plan } from '@raahgir/engine';
import type { Database } from '../db';
import type { DraftTrip } from '../draft';
import { HttpError } from '../http';
import { newId, nowIso, parseJson } from '../util';
import { audit, requirePermission, type Principal } from './accounts';
import { entitlementOf } from './billing';
import { cityName, foldLine, icsText, loadTrip, type TripRow } from './trips';

/* ==========================================================================================
 * Multi-city itineraries: saved as versions, shared with the existing share links, and
 * exported as .ics. Nothing here plans or replans: the history comes from the catalog's
 * own functions (startHistory, approveReplan, restoreVersion), so a client can never
 * hand the server a plan to store. Every figure is an estimate and says so.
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
  return {
    tripId: row.id,
    latestVersion: rows[0]!.version,
    current: shown,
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
 * Share: the existing share links (create, revoke, expire, count views) also open the saved
 * itinerary. Only first names and age bands leave the account, as with a single-city plan.
 * ======================================================================================== */

export function sharedItinerary(db: Database, token: string) {
  const link = db.one<{ id: string; trip_id: string; expires_at: string | null }>('SELECT id, trip_id, expires_at FROM share_links WHERE token = ? AND revoked_at IS NULL', [token]);
  if (!link || (link.expires_at && link.expires_at <= nowIso())) throw new HttpError(404, 'This link has expired or was turned off by the person who shared it.');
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
    notice: ESTIMATE_NOTICE,
    travellers: draft.members.map((member) => ({ name: member.name, ageBand: member.ageBand })),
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
