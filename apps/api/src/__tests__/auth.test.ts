import { describe, expect, it } from 'vitest';
import { createSqliteRepositories } from '@apexcoach/db';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../auth.js';

describe('Auth Module: Password Hashing, Sessions & Multi-User Isolation', () => {
  it('hashes and verifies passwords with unique random salts', () => {
    const h1 = hashPassword('apex-secret-123');
    const h2 = hashPassword('apex-secret-123');
    expect(h1).not.toBe(h2);
    expect(verifyPassword('apex-secret-123', h1)).toBe(true);
    expect(verifyPassword('apex-secret-123', h2)).toBe(true);
    expect(verifyPassword('wrong-password', h1)).toBe(false);
    expect(verifyPassword('apex-secret-123', 'malformed-hash')).toBe(false);
  });

  it('creates isolated users, manages sessions, and purges expired sessions', () => {
    const { knowledge, auth } = createSqliteRepositories(':memory:');
    try {
      expect(auth.countUsers()).toBe(0);

      const now = new Date();
      const nowIso = now.toISOString();
      const futureIso = new Date(now.getTime() + 60_000).toISOString();
      const pastIso = new Date(now.getTime() - 60_000).toISOString();

      auth.createUser({
        user_id: 'u_admin',
        username: 'Evan',
        display_name: 'Evan',
        password_hash: hashPassword('pass1234'),
        role: 'admin',
        created_at: nowIso,
        last_login_at: nowIso,
      });

      auth.createUser({
        user_id: 'u_friend',
        username: 'friend01',
        display_name: '好友一号',
        password_hash: hashPassword('pass5678'),
        role: 'member',
        created_at: nowIso,
        last_login_at: null,
      });

      expect(auth.countUsers()).toBe(2);
      expect(auth.listUsers()).toHaveLength(2);
      // Case-insensitive lookup
      const admin = auth.getUserByUsername('evan');
      expect(admin?.user_id).toBe('u_admin');
      expect(admin?.role).toBe('admin');

      // Role promotion & demotion
      auth.updateRole('u_friend', 'admin');
      expect(auth.getUserById('u_friend')?.role).toBe('admin');
      auth.updateRole('u_friend', 'member');
      expect(auth.getUserById('u_friend')?.role).toBe('member');

      // Active session resolves user
      const validToken = generateSessionToken();
      const validHash = hashSessionToken(validToken);
      auth.createSession({
        token_hash: validHash,
        user_id: 'u_admin',
        expires_at: futureIso,
        created_at: nowIso,
      });

      // Expired session must not resolve
      const expiredHash = hashSessionToken(generateSessionToken());
      auth.createSession({
        token_hash: expiredHash,
        user_id: 'u_friend',
        expires_at: pastIso,
        created_at: pastIso,
      });

      const resolved = auth.getSessionWithUser(validHash, nowIso);
      expect(resolved?.user.user_id).toBe('u_admin');
      expect(auth.getSessionWithUser(expiredHash, nowIso)).toBeNull();

      // Purge expired sessions removes only expired ones
      const purged = auth.purgeExpiredSessions(nowIso);
      expect(purged).toBe(1);
      expect(auth.getSessionWithUser(validHash, nowIso)?.user.user_id).toBe('u_admin');

      // Sliding session renewal extends expiry
      const extendedIso = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
      auth.extendSession(validHash, extendedIso);
      expect(auth.getSessionWithUser(validHash, nowIso)?.session.expires_at).toBe(extendedIso);

      // Logout revokes session
      auth.deleteSession(validHash);
      expect(auth.getSessionWithUser(validHash, nowIso)).toBeNull();
    } finally {
      knowledge.close();
    }
  });
});
