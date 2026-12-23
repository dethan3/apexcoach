import type Database from 'better-sqlite3';
import type { AuthRepository, AuthSessionRecord, AuthUserRecord } from '../interfaces.js';

export class SqliteAuthRepository implements AuthRepository {
  constructor(private readonly db: Database.Database) {}

  countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS c FROM auth_users').get() as { c: number };
    return Number(row?.c ?? 0);
  }

  listUsers(): AuthUserRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM auth_users ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapUserRow(r));
  }

  getUserById(userId: string): AuthUserRecord | null {
    const row = this.db
      .prepare('SELECT * FROM auth_users WHERE user_id = ?')
      .get(userId) as Record<string, unknown> | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  getUserByUsername(username: string): AuthUserRecord | null {
    const normalized = username.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM auth_users WHERE username = ?')
      .get(normalized) as Record<string, unknown> | undefined;
    return row ? this.mapUserRow(row) : null;
  }

  createUser(user: AuthUserRecord): void {
    this.db
      .prepare(
        `INSERT INTO auth_users (
          user_id, username, display_name, password_hash, role, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.user_id,
        user.username.trim().toLowerCase(),
        user.display_name.trim(),
        user.password_hash,
        user.role,
        user.created_at,
        user.last_login_at,
      );
  }

  updateRole(userId: string, role: 'admin' | 'member'): void {
    this.db.prepare('UPDATE auth_users SET role = ? WHERE user_id = ?').run(role, userId);
  }

  updateDisplayName(userId: string, displayName: string): void {
    this.db
      .prepare('UPDATE auth_users SET display_name = ? WHERE user_id = ?')
      .run(displayName.trim(), userId);
  }

  updateLastLogin(userId: string, isoTime: string): void {
    this.db
      .prepare('UPDATE auth_users SET last_login_at = ? WHERE user_id = ?')
      .run(isoTime, userId);
  }

  updatePasswordHash(userId: string, passwordHash: string): void {
    this.db
      .prepare('UPDATE auth_users SET password_hash = ? WHERE user_id = ?')
      .run(passwordHash, userId);
  }

  createSession(session: AuthSessionRecord): void {
    this.db
      .prepare(
        `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(session.token_hash, session.user_id, session.expires_at, session.created_at);
  }

  getSessionWithUser(
    tokenHash: string,
    nowIso: string,
  ): { session: AuthSessionRecord; user: AuthUserRecord } | null {
    const row = this.db
      .prepare(
        `SELECT s.token_hash, s.user_id AS s_user_id, s.expires_at, s.created_at AS s_created_at,
                u.user_id, u.username, u.display_name, u.password_hash, u.role, u.created_at, u.last_login_at
         FROM auth_sessions s
         JOIN auth_users u ON u.user_id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(tokenHash, nowIso) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      session: {
        token_hash: String(row.token_hash),
        user_id: String(row.s_user_id),
        expires_at: String(row.expires_at),
        created_at: String(row.s_created_at),
      },
      user: this.mapUserRow(row),
    };
  }

  extendSession(tokenHash: string, newExpiresAt: string): void {
    this.db
      .prepare('UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ?')
      .run(newExpiresAt, tokenHash);
  }

  deleteSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteSessionsForUser(userId: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userId);
  }

  purgeExpiredSessions(nowIso: string): number {
    const res = this.db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(nowIso);
    return Number(res.changes ?? 0);
  }

  private mapUserRow(r: Record<string, unknown>): AuthUserRecord {
    return {
      user_id: String(r.user_id),
      username: String(r.username),
      display_name: String(r.display_name),
      password_hash: String(r.password_hash),
      role: r.role === 'admin' ? 'admin' : 'member',
      created_at: String(r.created_at),
      last_login_at: r.last_login_at != null ? String(r.last_login_at) : null,
    };
  }
}
