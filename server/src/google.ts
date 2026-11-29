import { createHash, randomBytes } from 'node:crypto';
import { config } from './config';
import { HttpError } from './http';

/**
 * "Sign in with Google" as the standard OAuth 2.0 authorization-code flow with
 * PKCE, run entirely on the server. The browser only ever follows redirects, so
 * no Google script is loaded and the page CSP does not change.
 *
 * Free: creating an OAuth client in Google Cloud Console needs no billing
 * account. Scopes are openid, email and profile (non-sensitive), so the consent
 * screen can be set to "In production" without Google's verification review and
 * then any Google account may sign in (the 100 test-user cap applies only while
 * it is in "Testing").
 */

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const googleEnabled = () => Boolean(config.google.clientId && config.google.clientSecret);

/** Must match, character for character, an "Authorized redirect URI" in Google Cloud Console. */
export const googleRedirectUri = () => `${config.publicUrl}/api/auth/google/callback`;

const b64url = (buffer: Buffer) => buffer.toString('base64url');

export interface OAuthStart {
  url: string;
  /** Kept in a short-lived HttpOnly cookie and compared on the way back. */
  state: string;
  verifier: string;
}

export function startGoogleFlow(): OAuthStart {
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return { url: url.toString(), state, verifier };
}

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

/**
 * Swaps the one-time code for tokens and reads the ID token. The token comes
 * straight from Google's token endpoint over TLS in answer to our own request
 * (with our client secret and PKCE verifier), so it is not re-verified by
 * signature; its audience, issuer, expiry and verified-email claim are checked.
 */
export async function exchangeCode(code: string, verifier: string): Promise<GoogleProfile> {
  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        redirect_uri: googleRedirectUri(),
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Google. Please try again.', 'google_unreachable');
  }
  const json = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
  if (!response.ok || !json.id_token) {
    console.error('[google] token exchange failed:', response.status, json.error, json.error_description);
    throw new HttpError(400, 'Google sign-in could not be completed. Please try again.', 'google_failed');
  }
  return profileFromIdToken(json.id_token);
}

export function profileFromIdToken(idToken: string): GoogleProfile {
  const bad = () => new HttpError(400, 'Google sign-in could not be completed. Please try again.', 'google_failed');
  const payload = idToken.split('.')[1];
  if (!payload) throw bad();
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw bad();
  }
  const issuerOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  const audienceOk = claims.aud === config.google.clientId;
  const fresh = typeof claims.exp === 'number' && claims.exp * 1000 > Date.now();
  if (!issuerOk || !audienceOk || !fresh) throw bad();
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email) throw bad();
  // An unverified address could belong to someone else: never sign in or link on it.
  if (claims.email_verified !== true) throw new HttpError(403, 'Your Google account’s email address is not verified.', 'google_unverified');
  const email = claims.email.trim().toLowerCase();
  const name = (typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : email.split('@')[0]!).slice(0, 60);
  return { sub: claims.sub, email, name };
}
