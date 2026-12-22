import { request } from './api';

/** Typed client for the operator's console (/api/admin/*). Server code: server/src/services/admin.ts. */

export interface RequestRow {
  id: number;
  at: string;
  kind: 'api' | 'page';
  method: string;
  route: string;
  path: string;
  status: number;
  ms: number;
  ip: string | null;
  city: string | null;
  country: string | null;
  device: string;
  visitorId?: string | null;
  user: { name: string; email: string } | null;
}

/** One step of time in a traffic chart. Times are UTC instants; steps start on IST minutes, hours and days. */
export interface TrafficPoint {
  at: string; until: string; visitors: number; newVisitors: number; pageViews: number; requests: number; errors: number; clientErrors: number;
  avgMs: number | null; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null; maxMs: number | null; signups: number; plans: number;
}

export interface LiveData {
  generatedAt: string;
  online: { people: number; signedIn: number; anonymous: number; list: Array<{ visitorId: string; userId: string | null; name: string | null; email: string | null; path: string | null; openedAt: string | null; firstAt: string | null; lastAt: string; pagesToday: number; source: string; ip: string | null; city: string | null; country: string | null; device: string }> };
  rpm: number;
  recent: RequestRow[];
  series: TrafficPoint[];
  lastHour: { requests: number; serverErrors: number; errorRate: number; avgMs: number; maxMs: number; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null };
  planner: { workers: number; idle: number; busy: number; queued: number; maxQueue: number; running: Array<{ id: string; depth: string; startedAt: string; who: string; email: string | null; trip: string | null; city: string | null }> };
  today: { since: string; visitors: number; pageViews: number; requests: number; signups: number; logins: number; plans: number; trips: number; revenuePaise: number; errors: number };
}

type Daily = Array<{ day: string; value: number }>;
interface Kpi { now: number; before: number }

export interface OverviewData {
  days: number;
  since: string;
  totals: { users: number; disabledUsers: number; unverified: number; workspaces: number; suspendedWorkspaces: number; agencies: number; trips: number; planRuns: number; activeKeys: number; activeShares: number; revenuePaise: number; demoRevenuePaise: number; feedbackConsented: number };
  kpi: { visitors: Kpi; signups: Kpi; plans: Kpi; revenuePaise: Kpi };
  series: { visitors: Daily; pageViews: Daily; requests: Daily; signups: Daily; plans: Daily; trips: Daily; revenuePaise: Daily };
  funnel: { visitors: number; signups: number; planned: number; paid: number };
  cities: Array<{ cityId: string; trips: number; planned: number; avgDays: number }>;
  planMix: Array<{ plan: string; workspaces: number }>;
  depthMix: Array<{ depth: string; runs: number }>;
  planTime: { avgMs: number; maxMs: number };
}

export interface UserRowData {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  verified: boolean;
  disabled: boolean;
  disabledReason: string | null;
  homeCity: string | null;
  lastSeenAt: string | null;
  lastIp: string | null;
  lastLocation: string | null;
  signupIp: string | null;
  signupLocation: string | null;
  source: string;
  device: string;
  trips: number;
  plans: number;
  spendPaise: number;
  sessions: number;
  plan: string;
}

export interface TripSummaryLite { stops?: number; splits?: number; averageFit?: number; lowestFit?: number; onTimePercent?: number; depth?: string }

export interface UserDetailData {
  user: {
    id: string; name: string; email: string; phone: string | null; homeCity: string | null; bio: string | null; createdAt: string; verified: boolean; marketingOptIn: boolean;
    disabled: boolean; disabledAt: string | null; disabledReason: string | null; lastSeenAt: string | null; lastIp: string | null; lastLocation: string | null;
    signupIp: string | null; signupLocation: string | null; signupDevice: string; source: string;
  };
  stats: { requests: number; firstRequestAt: string | null; serverErrors: number };
  workspaces: Array<{ id: string; name: string; kind: string; state: string; role: string; plan: string; periodEnd: string | null; deepCredits: number; trips: number; members: number }>;
  sessions: Array<{ id: string; device: string; ip: string | null; createdAt: string; lastSeenAt: string }>;
  trips: Array<{ id: string; title: string; cityId: string; days: number; startDate: string; versions: number; summary: TripSummaryLite | null; createdAt: string; updatedAt: string; archived: boolean; workspace: string }>;
  runs: Array<{ id: string; depth: string; source: string; status: string; at: string; elapsedMs: number | null; trip: string | null }>;
  orders: Array<{ id: string; product: string; amountPaise: number; gateway: string; status: string; createdAt: string; paidAt: string | null }>;
  keys: Array<{ id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; workspace: string }>;
  activity: Array<{ id: number; action: string; target: string | null; meta: unknown; ip: string | null; at: string }>;
  requests: RequestRow[];
  ips: Array<{ ip: string; requests: number; lastAt: string; location: string | null }>;
  topRoutes: Array<{ route: string; requests: number }>;
}

export interface TripsData {
  total: number;
  pageSize: number;
  byCity: Array<{ cityId: string; trips: number }>;
  items: Array<{
    id: string; title: string; clientName: string | null; cityId: string; days: number; startDate: string; versions: number; summary: TripSummaryLite | null; createdAt: string; updatedAt: string; archived: boolean;
    owner: { id: string; name: string; email: string }; workspace: string; workspaceKind: string; shares: number; shareViews: number; feedback: number;
  }>;
}

export interface TrafficData {
  unit: 'second' | 'minute' | 'hour' | 'day' | 'month';
  since: string;
  until: string;
  /** Everything ever recorded, whatever the period. */
  saved: { records: number; first: string | null; last: string | null };
  /** Page views in the period, newest first, at most 300. */
  visits: Array<{ id: number; at: string; visitorId: string; userId: string | null; name: string | null; path: string; source: string | null; ip: string | null; city: string | null; country: string | null; device: string }>;
  totals: { requests: number; serverErrors: number; clientErrors: number; errorRate: number; avgMs: number; maxMs: number; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null; bytes: number; users: number; ips: number; pageViews: number; visitors: number };
  series: TrafficPoint[];
  routes: Array<{ route: string; requests: number; serverErrors: number; clientErrors: number; avgMs: number; p95Ms: number | null; maxMs: number }>;
  statusClasses: Array<{ class: string; requests: number }>;
  topPages: Array<{ path: string; views: number; visitors: number }>;
  referrers: Array<{ source: string; visitors: number }>;
  countries: Array<{ country: string; people: number; requests: number }>;
  cities: Array<{ city: string; country: string | null; people: number }>;
  browsers: Array<{ name: string; people: number }>;
  systems: Array<{ name: string; people: number }>;
  deviceKinds: Array<{ name: string; people: number }>;
  hourOfDay: Array<{ hour: number; requests: number; visitors: number }>;
  slowest: RequestRow[];
  topIps: Array<{ ip: string; requests: number; failed: number; users: number; location: string | null }>;
}

export interface RevenueData {
  days: number;
  series: Array<{ day: string; paise: number }>;
  totals: { paidOrders: number; paise: number; abandoned: number; demoPaise: number };
  byProduct: Array<{ product: string; orders: number; paise: number }>;
  orders: Array<{ id: string; product: string; amountPaise: number; gateway: string; status: string; paymentId: string | null; createdAt: string; paidAt: string | null; user: { name: string; email: string }; workspace: string }>;
  subscribers: Array<{ workspaceId: string; workspace: string; owner: string; plan: string; interval: string | null; periodEnd: string }>;
}

export interface AccessData {
  sessions: Array<{ id: string; userId: string; name: string; email: string; device: string; ip: string | null; createdAt: string; lastSeenAt: string }>;
  keys: Array<{ id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; workspace: string; creator: string; creatorEmail: string }>;
  shares: Array<{ id: string; createdAt: string; expiresAt: string | null; views: number; trip: string; cityId: string; creator: string; creatorEmail: string }>;
  invitations: Array<{ id: string; email: string; role: string; createdAt: string; expiresAt: string; workspace: string; invitedBy: string }>;
  disabled: Array<{ id: string; name: string; email: string; disabledAt: string; reason: string | null }>;
  suspended: Array<{ id: string; name: string; owner: string }>;
  platformAdmins: Array<{ userId: string | null; name: string; email: string; grantedAt: string | null; grantedBy: string | null; root: boolean }>;
  canManageAdmins: boolean;
}

export interface AuditData {
  items: Array<{ id: number; action: string; target: string | null; meta: unknown; ip: string | null; at: string; actor: { name: string; email: string } | null; workspace: string | null }>;
  nextBefore: number | null;
}

export interface WorkspaceRowData {
  id: string; name: string; kind: string; state: string; createdAt: string; ownerEmail: string; plan: string; periodEnd: string | null; deepCredits: number; trips: number; members: number; plans: number;
}

/** The last `hours`, or an exact period. from 'all' means since the first record. */
export type Period = { hours: number } | { from: string; to?: string };

export interface RequestFilters { userId?: string; visitorId?: string; route?: string; ip?: string; status?: string; kind?: string; internal?: boolean; before?: number | null }

const qs = (params: Record<string, string | number | boolean | null | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '' && value !== false) search.set(key, value === true ? '1' : String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
};

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body);
const del = <T>(path: string) => request<T>('DELETE', path);

export const adminApi = {
  live: () => get<LiveData>('/api/admin/live'),
  overview: (days: number) => get<OverviewData>(`/api/admin/overview${qs({ days })}`),
  traffic: (period: Period) => get<TrafficData>(`/api/admin/traffic${qs({ ...period })}`),
  requests: (f: RequestFilters) => get<{ items: RequestRow[]; nextBefore: number | null }>(`/api/admin/requests${qs({ ...f })}`),
  users: (f: { q: string; sort: string; filter: string; page: number }) => get<{ total: number; pageSize: number; items: UserRowData[] }>(`/api/admin/users${qs(f)}`),
  user: (id: string) => get<UserDetailData>(`/api/admin/users/${encodeURIComponent(id)}`),
  disableUser: (id: string, reason: string) => post(`/api/admin/users/${id}/disable`, { reason }),
  enableUser: (id: string) => post(`/api/admin/users/${id}/enable`),
  revokeUserSessions: (id: string) => post<{ revoked: number }>(`/api/admin/users/${id}/revoke-sessions`),
  verifyEmail: (id: string) => post(`/api/admin/users/${id}/verify-email`),
  sendReset: (id: string) => post(`/api/admin/users/${id}/send-reset`),
  message: (id: string, subject: string, body: string) => post(`/api/admin/users/${id}/message`, { subject, body }),
  trips: (f: { q: string; cityId: string; page: number }) => get<TripsData>(`/api/admin/trips${qs(f)}`),
  revenue: (days: number) => get<RevenueData>(`/api/admin/revenue${qs({ days })}`),
  access: () => get<AccessData>('/api/admin/access'),
  revokeSession: (id: string) => del(`/api/admin/sessions/${id}`),
  revokeKey: (id: string) => del(`/api/admin/api-keys/${id}`),
  revokeShare: (id: string) => del(`/api/admin/shares/${id}`),
  revokeInvitation: (id: string) => del(`/api/admin/invitations/${id}`),
  grantAdmin: (email: string) => post('/api/admin/admins', { email }),
  revokeAdmin: (userId: string) => del(`/api/admin/admins/${userId}`),
  audit: (f: { before?: number | null; action?: string; userId?: string }) => get<AuditData>(`/api/admin/audit${qs(f)}`),
  workspaces: (q: string) => get<WorkspaceRowData[]>(`/api/admin/workspaces${qs({ q })}`),
  setWorkspaceState: (id: string, state: 'active' | 'suspended') => post(`/api/admin/workspaces/${id}/state`, { state }),
  grantCredits: (id: string, credits: number) => post(`/api/admin/workspaces/${id}/credits`, { credits }),
  setPlan: (id: string, planId: string, days: number) => post(`/api/admin/workspaces/${id}/plan`, { planId, days }),
  outbox: () => get<Array<{ id: string; to: string; subject: string; body: string; at: string }>>('/api/admin/outbox'),
  exportRequests: (from: string, to: string) => `/api/admin/export${qs({ kind: 'requests', from, to })}`,
  exportUrl: (kind: 'users' | 'requests' | 'trips' | 'orders' | 'audit', hours = 24 * 30) => `/api/admin/export${qs({ kind, hours })}`,
};
