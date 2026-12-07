import type { GasResponseEnvelope, UserProfile } from '../types/contract';

export const SESSION_TOKEN_KEY = 'sakuruma_session_token';
export const SESSION_USER_KEY = 'sakuruma_session_user';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedSession {
  token: string;
  user: UserProfile | null;
}

export function isValidUserProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== 'object') return false;
  const u = value as Record<string, unknown>;
  return (
    typeof u.user_id === 'string' &&
    u.user_id.length > 0 &&
    typeof u.email === 'string' &&
    typeof u.display_name === 'string' &&
    (u.role === 'ADMIN' || u.role === 'MEMBER') &&
    (u.status === 'ACTIVE' || u.status === 'DISABLED')
  );
}

export function readPersistedSession(
  primary: StorageLike | null,
  legacy?: StorageLike | null
): PersistedSession | null {
  let token: string | null = null;
  try {
    token = primary?.getItem(SESSION_TOKEN_KEY) ?? null;
    if (!token && legacy) {
      const legacyToken = legacy.getItem(SESSION_TOKEN_KEY);
      if (legacyToken) {
        token = legacyToken;
        primary?.setItem(SESSION_TOKEN_KEY, legacyToken);
        legacy.removeItem(SESSION_TOKEN_KEY);
      }
    }
  } catch {
    return null;
  }

  if (!token) return null;

  let user: UserProfile | null = null;
  try {
    const rawUser = primary?.getItem(SESSION_USER_KEY);
    if (rawUser) {
      const parsed: unknown = JSON.parse(rawUser);
      if (isValidUserProfile(parsed)) {
        user = parsed;
      } else {
        primary?.removeItem(SESSION_USER_KEY);
      }
    }
  } catch {
    try {
      primary?.removeItem(SESSION_USER_KEY);
    } catch {
      // Ignore restricted storage
    }
  }

  return { token, user };
}

export function writePersistedSession(
  primary: StorageLike | null,
  token: string | null,
  user?: UserProfile | null,
  legacy?: StorageLike | null
): void {
  try {
    if (token) {
      primary?.setItem(SESSION_TOKEN_KEY, token);
      if (user && isValidUserProfile(user)) {
        primary?.setItem(SESSION_USER_KEY, JSON.stringify(user));
      } else if (user === null) {
        primary?.removeItem(SESSION_USER_KEY);
      }
    } else {
      primary?.removeItem(SESSION_TOKEN_KEY);
      primary?.removeItem(SESSION_USER_KEY);
    }
    legacy?.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}

export function shouldClearSessionOnAuthError(res: Pick<GasResponseEnvelope, 'code' | 'meta'>): boolean {
  return res.code === 'FORBIDDEN' && res.meta?.sessionExpired === true;
}
