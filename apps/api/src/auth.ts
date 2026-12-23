import crypto from 'node:crypto';
import type { Context } from 'hono';
import type { AuthRepository, AuthUserRecord } from '@apexcoach/db';

export const SESSION_COOKIE_NAME = 'apexcoach_session';

export interface PublicAuthUser {
  user_id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'member';
  created_at: string;
  last_login_at: string | null;
}

export function toPublicAuthUser(user: AuthUserRecord): PublicAuthUser {
  return {
    user_id: user.user_id,
    username: user.username,
    display_name: user.display_name,
    role: user.role,
    created_at: user.created_at,
    last_login_at: user.last_login_at,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getSessionMaxAgeSeconds(): number {
  const days = Number(process.env.AUTH_SESSION_DAYS || 365);
  const clampedDays = Number.isFinite(days) && days >= 1 ? Math.min(3650, days) : 365;
  return Math.round(clampedDays * 24 * 60 * 60);
}

export function getInviteCode(): string {
  return (process.env.AUTH_INVITE_CODE || '').trim();
}

export function extractSessionToken(c: Context): string | null {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieHeader = c.req.header('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(idx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function isHttpsRequest(c: Context): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0]?.trim().toLowerCase() === 'https';
  return c.req.url.startsWith('https://');
}

export function setSessionCookie(c: Context, token: string, maxAgeSec: number): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(c)) {
    attrs.push('Secure');
  }
  c.header('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(c: Context): void {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(c)) {
    attrs.push('Secure');
  }
  c.header('Set-Cookie', attrs.join('; '));
}

export function issueSession(
  c: Context,
  authRepo: AuthRepository,
  userId: string,
): { token: string; expiresAt: string } {
  const now = new Date();
  const maxAgeSec = getSessionMaxAgeSeconds();
  const expiresAt = new Date(now.getTime() + maxAgeSec * 1000).toISOString();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  authRepo.purgeExpiredSessions(now.toISOString());
  authRepo.createSession({
    token_hash: tokenHash,
    user_id: userId,
    expires_at: expiresAt,
    created_at: now.toISOString(),
  });
  setSessionCookie(c, token, maxAgeSec);
  return { token, expiresAt };
}

export function authenticateRequest(
  c: Context,
  authRepo: AuthRepository,
): { user: AuthUserRecord; tokenHash: string } | null {
  const token = extractSessionToken(c);
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const found = authRepo.getSessionWithUser(tokenHash, now.toISOString());
  if (!found) return null;

  // Sliding session renewal: if remaining lifetime < half of maxAge, auto-extend
  const maxAgeSec = getSessionMaxAgeSeconds();
  const remainingMs = Date.parse(found.session.expires_at) - now.getTime();
  if (Number.isFinite(remainingMs) && remainingMs < (maxAgeSec * 1000) / 2) {
    const newExpiresAt = new Date(now.getTime() + maxAgeSec * 1000).toISOString();
    authRepo.extendSession(tokenHash, newExpiresAt);
    setSessionCookie(c, token, maxAgeSec);
  }

  return { user: found.user, tokenHash };
}
