/**
 * All runtime configuration, read once from the environment.
 * Nothing secret has a default in production: the server refuses to start instead.
 */

const env = process.env;
const production = env.NODE_ENV === 'production';

type PaymentsMode = 'razorpay' | 'demo' | 'off';

function paymentsMode(): PaymentsMode {
  const asked = env.RAAHGIR_PAYMENTS as PaymentsMode | undefined;
  if (asked === 'razorpay' || asked === 'demo' || asked === 'off') return asked;
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) return 'razorpay';
  // Without gateway keys, development gets a clearly labelled demo checkout; production gets none.
  return production ? 'off' : 'demo';
}

export const config = {
  production,
  port: Number(env.PORT ?? 8787),
  /**
   * Public origin used in links (share pages, invites, password resets) and
   * accepted by the CSRF check. In development the app is the Vite server on
   * 5173 whatever PORT the API uses; in production this process serves both.
   */
  publicUrl: (env.RAAHGIR_PUBLIC_URL ?? (production ? `http://localhost:${env.PORT ?? 8787}` : 'http://localhost:5173')).replace(/\/$/, ''),
  dbPath: env.RAAHGIR_DB ?? (env.NODE_ENV === 'test' ? ':memory:' : 'raahgir.db'),
  /** Only trust X-Forwarded-For behind a proxy you control (Railway, Render, nginx). */
  trustProxy: env.TRUST_PROXY === '1',
  adminEmails: new Set(
    (env.RAAHGIR_ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  ),
  sessionDays: 30,
  /** "Sign in with Google": a free OAuth client from Google Cloud Console (no billing needed). Off until both are set. */
  google: {
    clientId: env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
  },
  payments: {
    mode: paymentsMode(),
    keyId: env.RAZORPAY_KEY_ID ?? '',
    keySecret: env.RAZORPAY_KEY_SECRET ?? '',
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? '',
  },
  /**
   * Free outside services for maps and live data. Every one has a free default or is off until a key is set;
   * without them the app falls back to its own estimates and says so ("typical", not "live").
   */
  geo: {
    /** OSRM for car routes. The public demo is for light use; self-host OSRM with the Geofabrik India extract for real traffic. */
    routingUrl: (env.ROUTING_URL ?? 'https://router.project-osrm.org').replace(/\/$/, ''),
    /** OSRM with the foot profile, for walks inside a fort or between stops. */
    walkingUrl: (env.ROUTING_FOOT_URL ?? 'https://routing.openstreetmap.de/routed-foot').replace(/\/$/, ''),
    /** openrouteservice: 2,000 free directions a day. Used instead of OSRM when a key is set. */
    orsKey: env.ORS_API_KEY ?? '',
    orsUrl: (env.ORS_BASE_URL ?? 'https://api.openrouteservice.org').replace(/\/$/, ''),
    /** open-meteo (free, non-commercial, 16-day forecast) or metno (MET Norway: free for commercial use with attribution). */
    weather: (env.WEATHER_PROVIDER === 'metno' ? 'metno' : 'open-meteo') as 'metno' | 'open-meteo',
    /** Live traffic, used only on the day of travel. Without a key the app uses a typical city traffic curve. */
    olaMapsKey: env.OLA_MAPS_API_KEY ?? '',
    tomtomKey: env.TOMTOM_API_KEY ?? '',
    /** LiteAPI hotel prices (free sandbox key). Without it the app shows an estimated nightly range. */
    liteApiKey: env.LITEAPI_KEY ?? '',
    /** BestTime.app live crowd forecasts for the top places. Off without a key; the app uses typical crowd curves. */
    bestTimeKey: env.BESTTIME_API_KEY_PRIVATE ?? '',
    /** Sent to Wikimedia, MET Norway and OSM services, which ask every client to identify itself. */
    userAgent: env.RAAHGIR_USER_AGENT ?? 'Raahgir/1.0 (https://github.com/arvindkumar-ship-it/Trip-planner)',
    /** Turn every outside call off (tests, offline development). */
    offline: env.RAAHGIR_OFFLINE === '1' || env.NODE_ENV === 'test',
  },
  /** Print outgoing mail (verification, resets, invites) to the console as well as the outbox table. */
  logMail: env.RAAHGIR_LOG_MAIL !== '0' && !production,
};

if (config.payments.mode === 'razorpay' && (!config.payments.keyId || !config.payments.keySecret)) {
  throw new Error('RAAHGIR_PAYMENTS=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
}
if (production && config.payments.mode === 'demo') {
  throw new Error('Demo payments cannot run in production. Set Razorpay keys or RAAHGIR_PAYMENTS=off.');
}
