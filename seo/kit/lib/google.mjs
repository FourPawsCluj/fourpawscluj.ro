/**
 * Sign in to Google with a service account key (no npm packages: the token is signed with node:crypto).
 * One token per key file and scope, kept until 5 minutes before Google's expiry (a run can last longer than an hour). The key stays outside every repo.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SCOPES = {
  searchConsole: 'https://www.googleapis.com/auth/webmasters.readonly',
  analytics: 'https://www.googleapis.com/auth/analytics.readonly',
};

const REFRESH_BEFORE_MS = 5 * 60_000;
const tokens = new Map();

export async function token(keyFile, scope, fetchImpl = globalThis.fetch, now = Date.now) {
  const id = `${keyFile}|${scope}`;
  const kept = tokens.get(id);
  if (kept && now() < kept.expiresAt - REFRESH_BEFORE_MS) return kept.value;
  const key = JSON.parse(readFileSync(keyFile, 'utf8'));
  const iat = Math.floor(now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope, aud: key.token_uri, iat, exp: iat + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url');
  const res = await fetchImpl(key.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Google sign-in failed: HTTP ${res.status} ${await res.text()}`);
  const answer = await res.json();
  tokens.set(id, { value: answer.access_token, expiresAt: now() + (answer.expires_in || 3600) * 1000 });
  return answer.access_token;
}
