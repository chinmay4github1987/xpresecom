import { ApiError, logout, me, refresh, type TokenPair, type UserProfile } from "./api/auth";

/**
 * The signed-in session lives in sessionStorage: it survives page navigation and reloads,
 * and ends when the tab closes. Moves to an httpOnly cookie behind a BFF route in Phase 1b.
 */
const KEY = "xpresecom.session";

type Session = Pick<TokenPair, "accessToken" | "refreshToken">;

export function saveSession(tokens: Session): void {
  sessionStorage.setItem(KEY, JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }));
}

export function readSession(): Session | null {
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    sessionStorage.removeItem(KEY);
    return null;
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
}

/** The signed-in user's profile, refreshing the 15-minute access token once if it has expired. Null when signed out. */
export async function loadProfile(fetchImpl: typeof fetch = fetch): Promise<UserProfile | null> {
  const session = readSession();
  if (!session) return null;
  try {
    return await me(session.accessToken, fetchImpl);
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 401)) throw err;
  }
  try {
    const tokens = await refresh(session.refreshToken, fetchImpl);
    saveSession(tokens);
    return await me(tokens.accessToken, fetchImpl);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearSession();
      return null;
    }
    throw err;
  }
}

export async function signOut(fetchImpl: typeof fetch = fetch): Promise<void> {
  const session = readSession();
  clearSession();
  // Best effort: the local session is gone either way; revoking the refresh token server-side is a bonus.
  if (session) await logout(session.accessToken, session.refreshToken, fetchImpl).catch(() => undefined);
}
