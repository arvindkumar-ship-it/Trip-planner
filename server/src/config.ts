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
  /** Print outgoing mail (verification, resets, invites) to the console as well as the outbox table. */
  logMail: env.RAAHGIR_LOG_MAIL !== '0' && !production,
};

if (config.payments.mode === 'razorpay' && (!config.payments.keyId || !config.payments.keySecret)) {
  throw new Error('RAAHGIR_PAYMENTS=razorpay needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
}
if (production && config.payments.mode === 'demo') {
  throw new Error('Demo payments cannot run in production. Set Razorpay keys or RAAHGIR_PAYMENTS=off.');
}
