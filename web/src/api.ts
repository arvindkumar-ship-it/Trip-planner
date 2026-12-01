import type { Category, DayAssessment, DayFlag, FatigueLevel, Plan, Tag } from '@raahgir/engine';
import { dislikedTags, likedTags, type DraftMember, type DraftTrip } from './draft';
import { markWarm } from './lib/wake';

/* ------------------------------------------------------------------------------------------
 * Types shared with the server's JSON
 * ---------------------------------------------------------------------------------------- */

export interface PlaceGuide {
  summary: string;
  famousFor: string;
  dontMiss: string[];
  bestTime: string;
  wear?: string;
  eat?: string[];
  familyNote?: string;
}

export interface PlaceCard {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  category: Category;
  tags: Tag[];
  description: string;
  ticketInr: number;
  stepFree: boolean;
  hours: string[];
  /** Minutes after midnight. */
  windows: Array<{ open: number; close: number }>;
  /** 0 = Sunday. */
  closedOn: number[];
  visitMinutes: number;
  effort: number;
  outdoor: number;
  /** Typical crowd 0..1 for each hour 0..23: a typical day, not a live count. */
  crowd: number[];
  popularity: number;
  trust: 'verified' | 'curated';
  guide: PlaceGuide | null;
  photoFile: string | null;
  nearbyFood?: Array<{ id: string; name: string; km: number; pureVeg: boolean }>;
}

export interface CitySummary {
  id: string;
  name: string;
  defaultBase: { name: string; lat: number; lng: number };
  places: PlaceCard[];
}

/* ---- Maps and live data from free outside services; every answer says where it came from ---- */

export interface RoadRoute {
  coordinates: Array<[number, number]>;
  km: number;
  minutes: number;
  basis: 'road' | 'straight';
  source: 'osrm' | 'openrouteservice' | 'none';
}

export interface TrafficEstimate {
  minutes: number;
  delayMinutes: number;
  basis: 'live' | 'typical';
  source: string;
  note: string;
}

export interface DayWeather {
  date: string;
  maxC: number;
  minC: number;
  rainChance: number;
  summary: string;
  basis: 'forecast' | 'typical';
}

export interface WeatherAnswer {
  days: DayWeather[];
  source: string;
  attribution: string | null;
}

export interface PlacePhoto {
  placeId: string;
  url: string;
  width: number;
  height: number;
  page: string;
  author: string;
  license: string;
  chosen: boolean;
}

export interface HotelAnswer {
  basis: 'live' | 'estimated';
  source: string;
  nights: number;
  rooms: number;
  nightlyInr: [number, number];
  offers: Array<{ id: string; name: string; stars: number | null; lat: number | null; lng: number | null; address: string | null; totalInr: number | null; perNightInr: number | null; refundable: boolean | null; photo: string | null }>;
  note: string;
}

export interface LivePosition {
  memberKey: string;
  name: string;
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  at: string;
}

export interface LiveStatus {
  live: boolean;
  until: string | null;
  positions: LivePosition[];
}

export interface Traveller {
  key: string;
  name: string;
  ageBand: string;
}

export interface Question {
  pair: [PlaceCard, PlaceCard] | null;
  topTags: Tag[];
}

export type Role = 'owner' | 'admin' | 'planner' | 'viewer';
export type PlanId = 'free' | 'yatri' | 'agency';

export interface PlanLimits {
  standardPlansPerMonth: number;
  deepPlansPerMonth: number;
  maxDays: number;
  maxTravellers: number;
  seats: number;
  savedTravellers: number;
  concurrentPlans: number;
  apiAccess: boolean;
  branding: boolean;
  calendarExport: boolean;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  pricePaise: { month: number; year: number };
  limits: PlanLimits;
  features: string[];
}

export interface Catalog {
  plans: PlanDefinition[];
  deepPack: { id: string; name: string; credits: number; pricePaise: number };
}

export interface Usage {
  period: string;
  standard: { used: number; limit: number };
  deep: { used: number; limit: number };
  deepCredits: number;
  seats: { used: number; limit: number };
  savedTravellers: { used: number; limit: number };
}

export interface Session {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    homeCity: string | null;
    bio: string | null;
    defaultVegetarian: boolean;
    marketingOptIn: boolean;
    emailVerified: boolean;
    /** False for accounts made with Google until they choose to set one. */
    hasPassword: boolean;
    googleLinked: boolean;
    createdAt: string;
    isPlatformAdmin: boolean;
  };
  workspace: {
    id: string;
    name: string;
    kind: 'personal' | 'agency';
    state: 'active' | 'suspended';
    role: Role;
    brandName: string | null;
    brandColor: string | null;
    supportPhone: string | null;
  };
  workspaces: Array<{ id: string; name: string; kind: 'personal' | 'agency'; role: Role; planId: PlanId }>;
  entitlement: { planId: PlanId; planName: string; interval: 'month' | 'year' | null; periodEnd: string | null; limits: PlanLimits };
  usage: Usage;
}

export interface TripSummary {
  stops: number;
  splits: number;
  averageFit: number;
  lowestFit: number;
  onTimePercent: number;
  depth: 'standard' | 'deep';
  mustSeeMissing: number;
  travellers: string[];
}

export interface TripCard {
  id: string;
  title: string;
  clientName: string | null;
  cityId: string;
  cityName: string;
  startDate: string;
  days: number;
  latestVersion: number;
  summary: TripSummary | null;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
}

export interface ShareLink {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string | null;
  views: number;
  expired: boolean;
}

export interface TripDetail {
  trip: TripCard;
  draft: DraftTrip;
  plan: Plan | null;
  planDraft: DraftTrip | null;
  version: number | null;
  versions: Array<{ version: number; depth: string; createdAt: string; createdBy: string; summary: TripSummary | null }>;
  shareLinks: ShareLink[];
  feedback: Array<{ version: number; placeId: string; traveller: string; rating: number; note: string | null; consent: boolean }>;
}

export interface SavedTraveller {
  id: string;
  relation: string | null;
  updatedAt: string;
  member: DraftMember;
}

export interface SharedTrip {
  title: string;
  cityId: string;
  cityName: string;
  plan: Plan;
  travellers: Array<{ name: string; ageBand: string }>;
  brand: { name: string; color: string | null; phone: string | null } | null;
}

export interface Order {
  gateway: 'razorpay' | 'demo';
  orderId: string;
  amountPaise: number;
  currency: string;
  label: string;
  keyId: string | null;
  prefill: { name: string; email: string; contact: string };
}

export interface BillingInfo {
  planId: PlanId;
  interval: 'month' | 'year' | null;
  periodEnd: string | null;
  usage: Usage;
  orders: Array<{ id: string; label: string; amountPaise: number; currency: string; gateway: string; paymentId: string; paidAt: string; invoiceNumber: string }>;
  canManage: boolean;
  payments: 'razorpay' | 'demo' | 'off';
  catalog: Catalog;
}

export interface Members {
  members: Array<{ userId: string; name: string; email: string; role: Role; joinedAt: string }>;
  invitations: Array<{ id: string; email: string; role: Role; createdAt: string; expiresAt: string }>;
}

export interface AuditEntry {
  id: number;
  action: string;
  target: string | null;
  meta: Record<string, unknown> | null;
  ip: string | null;
  at: string;
  actor: string;
}

export interface DeviceSession {
  id: string;
  device: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

/* ------------------------------------------------------------------------------------------
 * Transport
 * ---------------------------------------------------------------------------------------- */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Fired when any call finds the session gone, so the app can send the person to sign in. */
/* ------------------------------------------------------------------------------------------
 * Multi-city itinerary (Stage 6 and 7). Every minute and rupee here is an estimate.
 * ---------------------------------------------------------------------------------------- */

export type Pace = 'relaxed' | 'balanced' | 'fast';

export interface ItineraryOption {
  pace: Pace;
  label: string;
  bases: number;
  nightsPerBase: { min: number; max: number };
  route: Array<{ cityId: string; cityName: string; nights: number }>;
  activitiesPerDay: number;
  intercityMinutes: number;
  localTravelMinutes: number;
  fatigue: { level: FatigueLevel; score: number; basis: 'estimated' };
  budget: { lowInr: number; highInr: number; excludes: string; basis: 'estimated'; level?: Budget; breakdown?: Record<'stay' | 'food' | 'transport' | 'tickets', [number, number]> };
  /** The day's hours under this option, and how many rest breaks and visits it has in all. */
  hours?: { start: string; end: string };
  restBreaks?: number;
  visits?: number;
  bestFor: string;
  tradeOffs: string[];
  issues: Array<{ severity: 'block' | 'warn'; message: string }>;
  /** The option's own map, so the three routes can be drawn before choosing. */
  map: ItineraryMapData;
}

export interface ItineraryImpact {
  lines: string[];
}

export interface ItineraryAlternative {
  id: string;
  title: string;
  why: string;
  impact: ItineraryImpact;
}

export interface ItineraryProposal {
  proposalId: string;
  baseVersion: number;
  alternatives: ItineraryAlternative[];
}

export type ReplanChange = { kind: 'too-packed' } | { kind: 'late-start'; date: string; delayMinutes: number } | { kind: 'skip-city'; cityId: string };

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapSplit {
  memberIds: string[];
  names: string[];
  activity: string;
  placeId?: string;
  at?: LatLng & { name: string };
  why: string;
}

export interface MapStop extends LatLng {
  id: string;
  name: string;
  rest: boolean;
  start: string;
  end: string;
  travelMinutes: number;
  category?: Category;
  split?: MapSplit;
}

export interface MapSegment {
  from: LatLng;
  to: LatLng;
  minutes: number;
  kind: 'drive' | 'local';
}

export interface MapDayData {
  dayNumber: number;
  date: string;
  cityId: string;
  cityName: string;
  stops: MapStop[];
  segments: MapSegment[];
  assessment: DayAssessment | null;
  editable: boolean;
  /** Part of the group on a route of its own: they leave after one stop and meet the others at a later one. */
  branch?: MapBranch;
}

export interface MapBranch {
  memberIds: string[];
  names: string[];
  leaveStopId: string;
  rejoinStopId: string;
  stops: Array<LatLng & { id: string; name: string; start: string; end: string }>;
  arriveAtRejoin: string;
  why: string;
}

export interface MapPinData extends LatLng {
  id: string;
  roles: Array<'pickup' | 'drop' | 'stay' | 'activity'>;
  name: string;
  days: number[];
}

export interface ItineraryMapData {
  members: Array<{ id: string; name: string }>;
  pins: MapPinData[];
  days: MapDayData[];
  basis: 'estimated';
}

export interface ItinerarySummary {
  cities: string[];
  travelMinutes: number;
  fatigue: { level: FatigueLevel; score: number };
  budgetInr: { low: number; high: number };
}

export interface ItineraryDetail {
  tripId: string;
  latestVersion: number;
  current: {
    version: number;
    source: 'initial' | 'replan' | 'restore' | 'edit';
    note: string;
    createdAt: string;
    route: Array<{ cityId: string; nights: number }>;
    summary: ItinerarySummary;
  };
  map: ItineraryMapData;
  notice: string;
  versions: Array<{ version: number; source: string; note: string; createdAt: string; createdBy: string; summary: ItinerarySummary }>;
  travellers: Traveller[];
  origin: string | null;
  budget: Budget | null;
}

export type Budget = 'simple' | 'comfortable' | 'luxury';

/** Planning that runs in the background on the server: started once, then asked for until done. */
export type PlanJob<T> =
  | { status: 'running'; jobId: string; elapsedMs: number }
  | { status: 'done'; jobId: string; elapsedMs: number; result: T }
  | { status: 'failed'; jobId: string; elapsedMs: number; error: { message: string; status: number; code?: string } };

/**
 * Starts a background plan and waits for it, asking every two seconds. Network hiccups while
 * waiting (a phone changing towers) are retried; only the server's own "failed" ends the wait.
 */
export async function waitForJob<T>(start: () => Promise<PlanJob<T>>, read: (jobId: string) => Promise<PlanJob<T>>, signal?: { cancelled: boolean }): Promise<T> {
  let job = await start();
  let misses = 0;
  while (job.status === 'running') {
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    if (signal?.cancelled) throw new ApiError('Cancelled.', 0, 'cancelled');
    try {
      job = await read(job.jobId);
      misses = 0;
    } catch (error) {
      // A lost job (the server restarted) is started again; a passing network error is waited out.
      if (error instanceof ApiError && error.status === 404) job = await start();
      else if (++misses > 10) throw error;
    }
  }
  if (job.status === 'failed') throw new ApiError(job.error.message, job.error.status, job.error.code);
  return job.result;
}

export interface SharedItinerary {
  title: string;
  route: Array<{ cityId: string; cityName: string; nights: number }>;
  note: string;
  summary: ItinerarySummary;
  map: ItineraryMapData;
  notice: string;
  travellers: Traveller[];
  brand: { name: string; color: string | null; phone: string | null } | null;
}

export interface ItineraryPreview {
  baseVersion: number;
  date: string;
  impact: ItineraryImpact;
  map: ItineraryMapData;
  notice: string;
}

export const SESSION_EXPIRED_EVENT = 'raahgir:session-expired';

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      // The custom header is the CSRF defence: cross-site pages cannot send it.
      headers: { 'x-raahgir-csrf': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach Raahgir. Check your connection and try again.', 0);
  }
  // Any answer from the server itself (not a proxy's 502/503/504 while it boots) means it is awake.
  if (response.status < 502 || response.status > 504) markWarm();
  const payload = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!response.ok) {
    if (response.status === 401 && payload.code === 'unauthenticated') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    throw new ApiError(payload.error ?? `Request failed (${response.status}).`, response.status, payload.code);
  }
  return payload as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body);
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
const del = <T>(path: string) => request<T>('DELETE', path);

const profileOf = (member: DraftMember) => ({
  name: member.name,
  ageBand: member.ageBand,
  liked: likedTags(member),
  disliked: dislikedTags(member),
  comparisons: member.comparisons,
});

export const api = {
  /* Engine and public */
  cities: () => get<CitySummary[]>('/api/cities'),
  nextQuestion: (cityId: string, member: DraftMember) => post<Question>('/api/taste/next', { cityId, profile: profileOf(member) }),
  /** Anonymous "try it" planning: standard depth, short trips. */
  plan: (draft: DraftTrip) =>
    post<Plan>('/api/plans', {
      cityId: draft.cityId,
      startDate: draft.startDate,
      days: draft.days,
      dayStart: draft.dayStart,
      dayEnd: draft.dayEnd,
      mustSee: draft.mustSee,
      exclude: draft.exclude,
      depth: 'standard',
      members: draft.members.map((member) => ({
        ...profileOf(member),
        mobility: member.mobility,
        pace: member.pace,
        vegetarian: member.vegetarian,
        heatTolerance: member.heatTolerance,
        crowdTolerance: member.crowdTolerance,
        mustSee: member.mustSee ?? [],
      })),
    }),
  pricing: () => get<Catalog>('/api/pricing'),
  config: () => get<{ google: boolean; payments: 'razorpay' | 'demo' | 'off'; razorpayKeyId: string | null }>('/api/config'),
  shared: (token: string) => get<SharedTrip>(`/api/share/${encodeURIComponent(token)}`),

  /* Auth */
  signup: (input: { name: string; email: string; password: string; marketingOptIn: boolean; inviteToken?: string }) => post<Session>('/api/auth/signup', input),
  login: (email: string, password: string) => post<Session>('/api/auth/login', { email, password }),
  logout: () => post('/api/auth/logout'),
  forgot: (email: string) => post<{ message: string }>('/api/auth/forgot', { email }),
  reset: (token: string, password: string) => post('/api/auth/reset', { token, password }),
  verifyEmail: (token: string) => post('/api/auth/verify-email', { token }),
  invitation: (token: string) => get<{ email: string; role: Role; workspaceName: string; invitedBy: string; accountExists: boolean }>(`/api/invitations/${encodeURIComponent(token)}`),
  acceptInvitation: (token: string) => post<Session>(`/api/invitations/${encodeURIComponent(token)}/accept`),

  /* Me */
  me: () => get<Session>('/api/me'),
  updateMe: (patchBody: Partial<{ name: string; phone: string | null; homeCity: string | null; bio: string | null; defaultVegetarian: boolean; marketingOptIn: boolean }>) => patch<Session>('/api/me', patchBody),
  changePassword: (currentPassword: string | undefined, newPassword: string) => post<{ revokedSessions: number }>('/api/me/password', { currentPassword, newPassword }),
  resendVerification: () => post('/api/me/resend-verification'),
  sessions: () => get<DeviceSession[]>('/api/me/sessions'),
  revokeSession: (id: string) => del(`/api/me/sessions/${id}`),
  revokeOtherSessions: () => post<{ revoked: number }>('/api/me/sessions/revoke-others'),
  /** Password for accounts that have one; the account email for accounts that sign in with Google only. */
  deleteAccount: (confirmation: { password: string } | { confirmEmail: string }) => post('/api/me/delete', confirmation),

  /* Workspace */
  createAgency: (name: string) => post<Session>('/api/workspaces', { name }),
  switchWorkspace: (workspaceId: string) => post<Session>('/api/workspaces/switch', { workspaceId }),
  updateWorkspace: (body: Partial<{ name: string; brandName: string | null; brandColor: string | null; supportPhone: string | null }>) => patch<Session>('/api/workspace', body),
  deleteWorkspace: () => del<Session>('/api/workspace'),
  members: () => get<Members>('/api/workspace/members'),
  invite: (email: string, role: Exclude<Role, 'owner'>) => post<{ inviteUrl: string }>('/api/workspace/invitations', { email, role }),
  revokeInvitation: (id: string) => del(`/api/workspace/invitations/${id}`),
  changeRole: (userId: string, role: Exclude<Role, 'owner'>) => patch<Members>(`/api/workspace/members/${userId}`, { role }),
  removeMember: (userId: string) => del(`/api/workspace/members/${userId}`),
  transferOwnership: (userId: string) => post<Session>('/api/workspace/transfer', { userId }),
  audit: (before?: number) => get<{ entries: AuditEntry[]; nextBefore: number | null }>(`/api/workspace/audit${before ? `?before=${before}` : ''}`),
  apiKeys: () => get<Array<{ id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; createdBy: string }>>('/api/workspace/api-keys'),
  createApiKey: (name: string) => post<{ id: string; name: string; prefix: string; secret: string }>('/api/workspace/api-keys', { name }),
  revokeApiKey: (id: string) => del(`/api/workspace/api-keys/${id}`),

  /* Billing */
  billing: () => get<BillingInfo>('/api/billing'),
  createOrder: (product: string) => post<Order>('/api/billing/orders', { product }),
  verifyPayment: (orderId: string, paymentId: string, signature: string) => post<{ status: 'paid' | 'pending' }>('/api/billing/verify', { orderId, paymentId, signature }),
  completeDemoOrder: (orderId: string) => post<{ status: 'paid' }>('/api/billing/demo-complete', { orderId }),

  /* Trips */
  trips: (archived = false, q = '') => get<TripCard[]>(`/api/trips?archived=${archived ? 1 : 0}&q=${encodeURIComponent(q)}`),
  createTrip: (body: { title?: string; clientName?: string | null; draft: DraftTrip }) => post<TripCard>('/api/trips', body),
  trip: (id: string, version?: number) => get<TripDetail>(`/api/trips/${id}${version ? `?version=${version}` : ''}`),
  updateTrip: (id: string, body: { title?: string; clientName?: string | null; draft?: DraftTrip }) => patch<TripCard>(`/api/trips/${id}`, body),
  deleteTrip: (id: string) => del(`/api/trips/${id}`),
  archiveTrip: (id: string, archived: boolean) => post(`/api/trips/${id}/archive`, { archived }),
  duplicateTrip: (id: string) => post<TripCard>(`/api/trips/${id}/duplicate`),
  planTrip: (id: string, depth: 'standard' | 'deep') => post<{ version: number; source: 'allowance' | 'credit' }>(`/api/trips/${id}/plan`, { depth }),
  share: (id: string, expiresInDays: number | null) => post<ShareLink>(`/api/trips/${id}/share`, { expiresInDays }),
  revokeShare: (id: string, linkId: string) => del(`/api/trips/${id}/share/${linkId}`),
  saveFeedback: (id: string, entries: TripDetail['feedback']) => put(`/api/trips/${id}/feedback`, { entries }),

  /* Multi-city itinerary */
  itinerary: (id: string, version?: number) => get<ItineraryDetail>(`/api/trips/${id}/itinerary${version ? `?version=${version}` : ''}`),
  itineraryOptions: (id: string, cityIds?: string[]) => post<{ optionsId: string; options: ItineraryOption[] }>(`/api/trips/${id}/itinerary/options`, cityIds ? { cityIds } : {}),
  startItinerary: (id: string, optionsId: string, pace: Pace) => post<{ version: number }>(`/api/trips/${id}/itinerary`, { optionsId, pace }),
  previewReorder: (id: string, date: string, order: string[]) => post<ItineraryPreview>(`/api/trips/${id}/itinerary/reorder`, { date, order }),
  commitReorder: (id: string, date: string, order: string[], baseVersion: number) => post<{ version: number }>(`/api/trips/${id}/itinerary/reorder`, { date, order, commit: true, baseVersion }),
  itineraryReplan: (id: string, change: ReplanChange) => post<ItineraryProposal>(`/api/trips/${id}/itinerary/replan`, { change }),
  approveReplan: (id: string, proposalId: string, alternativeId: string) => post<{ version: number }>(`/api/trips/${id}/itinerary/replan/${proposalId}/approve`, { alternativeId }),
  rejectReplan: (id: string, proposalId: string) => post(`/api/trips/${id}/itinerary/replan/${proposalId}/reject`),
  restoreItinerary: (id: string, version: number) => post<{ version: number }>(`/api/trips/${id}/itinerary/restore`, { version }),

  /* Family */
  travellers: () => get<SavedTraveller[]>('/api/travellers'),
  saveTraveller: (member: DraftMember, relation: string | null, id?: string) =>
    id ? put<SavedTraveller>(`/api/travellers/${id}`, { member, relation }) : post<SavedTraveller>('/api/travellers', { member, relation }),
  deleteTraveller: (id: string) => del(`/api/travellers/${id}`),

  /* Maps, photos, weather, traffic, hotels: free services, each answer labelled with its basis */
  route: (points: LatLng[], profile: 'driving' | 'walking' = 'driving') => post<RoadRoute>('/api/geo/route', { points, profile }),
  weather: (point: LatLng, dates: string[], cityId?: string) =>
    get<WeatherAnswer>(`/api/geo/weather?lat=${point.lat}&lng=${point.lng}&dates=${dates.join(',')}${cityId ? `&cityId=${encodeURIComponent(cityId)}` : ''}`),
  traffic: (from: LatLng, to: LatLng, date: string, hour: number, minutes?: number, cityId?: string) =>
    get<TrafficEstimate>(
      `/api/geo/traffic?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}&date=${date}&hour=${hour}${minutes === undefined ? '' : `&minutes=${minutes}`}${cityId ? `&cityId=${encodeURIComponent(cityId)}` : ''}`,
    ),
  photos: (ids: string[], width = 1200) => get<{ photos: PlacePhoto[] }>(`/api/photos?ids=${ids.map(encodeURIComponent).join(',')}&w=${width}`),
  hotels: (cityId: string, checkin: string, checkout: string, adults: number, budget: Budget) =>
    get<HotelAnswer>(`/api/hotels?cityId=${encodeURIComponent(cityId)}&checkin=${checkin}&checkout=${checkout}&adults=${adults}&budget=${budget}`),
  /** Starts planning the three routes in the background; ask `optionsJob` until it is done. */
  itineraryOptionsStart: (id: string, cityIds?: string[]) => request<PlanJob<{ optionsId: string; options: ItineraryOption[] }>>('POST', `/api/trips/${id}/itinerary/options`, { async: true, ...(cityIds ? { cityIds } : {}) }),
  itineraryOptionsJob: (id: string, jobId: string) => get<PlanJob<{ optionsId: string; options: ItineraryOption[] }>>(`/api/trips/${id}/itinerary/options/${encodeURIComponent(jobId)}`),
  tryOptionsStart: (draft: DraftTrip) => request<PlanJob<{ options: ItineraryOption[] }>>('POST', '/api/try/options', { draft, async: true }),
  tryOptionsJob: (jobId: string) => get<PlanJob<{ options: ItineraryOption[] }>>(`/api/try/options/${encodeURIComponent(jobId)}`),
  /** The three routes for a draft that is not saved yet (no account needed). */
  tryOptions: (draft: DraftTrip) => post<{ options: ItineraryOption[] }>('/api/try/options', { draft }),
  sharedItinerary: (token: string) => get<SharedItinerary>(`/api/share/${encodeURIComponent(token)}/itinerary`),

  /* Live trip day */
  liveStatus: (tripId: string) => get<LiveStatus>(`/api/trips/${tripId}/live`),
  liveStart: (tripId: string) => post<LiveStatus>(`/api/trips/${tripId}/live/start`),
  liveStop: (tripId: string) => post<LiveStatus>(`/api/trips/${tripId}/live/stop`),
  liveReport: (tripId: string, position: { memberKey: string; lat: number; lng: number; accuracy: number; heading: number | null; speed: number | null }) => post(`/api/trips/${tripId}/live`, position),
  sharedLiveStatus: (token: string) => get<LiveStatus>(`/api/share/${encodeURIComponent(token)}/live`),
  sharedLiveReport: (token: string, position: { memberKey: string; lat: number; lng: number; accuracy: number; heading: number | null; speed: number | null }) => post(`/api/share/${encodeURIComponent(token)}/live`, position),

  /* Page views for the operator's traffic view. Failure is silent: analytics must never break the app. */
  track: (path: string, referrer: string) => post('/api/track', { path, referrer }).catch(() => undefined),
};
