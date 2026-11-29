import type { Database } from './db';
import { addDaysIso, addMinutesIso, nowIso } from './util';

/**
 * Real delivery for the `outbox` table, through the Gmail API (HTTPS, so it
 * works on hosts that block SMTP). Everything the app mails (verification,
 * password reset, invites, payment receipts) already lands in `outbox`; this
 * drains it with retries and a daily cap. No new dependency.
 *
 * Env: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER
 * Optional: RAAHGIR_MAIL_FROM_NAME (default "Raahgir"), GMAIL_DAILY_LIMIT (default 450)
 * Without the four required values mail simply stays in the outbox.
 */

const env = process.env;
const gmail = {
  clientId: env.GMAIL_CLIENT_ID ?? '',
  clientSecret: env.GMAIL_CLIENT_SECRET ?? '',
  refreshToken: env.GMAIL_REFRESH_TOKEN ?? '',
  sender: env.GMAIL_SENDER ?? '',
  fromName: env.RAAHGIR_MAIL_FROM_NAME ?? 'Raahgir',
  dailyLimit: Number(env.GMAIL_DAILY_LIMIT ?? 450),
};

export const mailConfigured = Boolean(gmail.clientId && gmail.clientSecret && gmail.refreshToken && gmail.sender);

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const POLL_MS = 4000;
const BATCH = 10;
const MAX_ATTEMPTS = 5;
/** Minutes to wait after the 1st, 2nd, 3rd, 4th failure. */
const BACKOFF_MINUTES = [1, 5, 15, 60];
/** Verification links live 3 days; anything older is stale and never sent. */
const STALE_DAYS = 3;

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const encodedWord = (text: string) => `=?UTF-8?B?${b64(text)}?=`;

function buildMessage(to: string, subject: string, body: string): string {
  if (/[\r\n<>,;]/.test(to)) throw new Error('refusing to send: bad recipient');
  return [
    `From: ${encodedWord(gmail.fromName)} <${gmail.sender}>`,
    `To: ${to}`,
    `Subject: ${encodedWord(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(body).replace(/(.{76})/g, '$1\r\n'),
  ].join('\r\n');
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: gmail.clientId,
      client_secret: gmail.clientSecret,
      refresh_token: gmail.refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(`gmail token ${json.error ?? response.status}${json.error_description ? `: ${json.error_description}` : ''}`);
  }
  cachedToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

async function sendViaGmail(to: string, subject: string, body: string): Promise<void> {
  const raw = Buffer.from(buildMessage(to, subject, body), 'utf8').toString('base64url');
  const response = await fetch(SEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    if (response.status === 401) cachedToken = null;
    throw new Error(`gmail send ${response.status}: ${(await response.text().catch(() => '')).slice(0, 300)}`);
  }
}

/** Adds the delivery-tracking columns once. Rows from before this existed were never sent and are marked done, so old reset links are not mailed out late. */
function ensureColumns(db: Database): void {
  const columns = new Set(db.all<{ name: string }>('PRAGMA table_info(outbox)').map((column) => column.name));
  if (columns.has('sent_at')) return;
  db.tx(() => {
    db.raw.exec(
      'ALTER TABLE outbox ADD COLUMN sent_at TEXT; ALTER TABLE outbox ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0; ALTER TABLE outbox ADD COLUMN next_attempt_at TEXT; ALTER TABLE outbox ADD COLUMN last_error TEXT;',
    );
    db.run('UPDATE outbox SET sent_at = created_at');
  });
}

interface Pending {
  id: string;
  to_email: string;
  subject: string;
  body: string;
  attempts: number;
}

let draining = false;
let capLogged = false;

async function drain(db: Database): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    const now = nowIso();
    db.run("UPDATE outbox SET sent_at = ?, last_error = 'expired before it could be sent' WHERE sent_at IS NULL AND created_at < ?", [now, addDaysIso(-STALE_DAYS)]);

    const sentLastDay = Number(
      db.one<{ n: number }>('SELECT COUNT(*) AS n FROM outbox WHERE sent_at > ? AND last_error IS NULL', [addMinutesIso(-24 * 60)])?.n ?? 0,
    );
    const room = gmail.dailyLimit - sentLastDay;
    if (room <= 0) {
      if (!capLogged) console.warn(`[mailer] daily cap of ${gmail.dailyLimit} reached; mail waits in the outbox.`);
      capLogged = true;
      return;
    }
    capLogged = false;

    const rows = db.all<Pending>(
      'SELECT id, to_email, subject, body, attempts FROM outbox WHERE sent_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT ?',
      [now, Math.min(BATCH, room)],
    );
    for (const row of rows) {
      try {
        await sendViaGmail(row.to_email, row.subject, row.body);
        db.run('UPDATE outbox SET sent_at = ?, attempts = ?, last_error = NULL WHERE id = ?', [nowIso(), row.attempts + 1, row.id]);
      } catch (error) {
        const attempts = row.attempts + 1;
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 400);
        console.error(`[mailer] ${row.id} attempt ${attempts} failed: ${message}`);
        if (attempts >= MAX_ATTEMPTS) {
          db.run('UPDATE outbox SET sent_at = ?, attempts = ?, last_error = ? WHERE id = ?', [nowIso(), attempts, `gave up: ${message}`, row.id]);
        } else {
          const wait = BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length) - 1] ?? 60;
          db.run('UPDATE outbox SET attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?', [attempts, message, addMinutesIso(wait), row.id]);
        }
      }
    }
  } catch (error) {
    console.error('[mailer] drain failed:', error);
  } finally {
    draining = false;
  }
}

/** Starts the background sender. Returns a function that stops it. */
export function startMailer(db: Database): () => void {
  ensureColumns(db);
  if (!mailConfigured) {
    console.log('[mailer] GMAIL_* not set: mail stays in the outbox only.');
    return () => {};
  }
  console.log(`[mailer] Gmail API on, sender ${gmail.sender}, cap ${gmail.dailyLimit} per 24h`);
  const timer = setInterval(() => void drain(db), POLL_MS);
  timer.unref();
  void drain(db);
  return () => clearInterval(timer);
}

/** Exposed for tests. */
export const _internals = { drain, buildMessage };
