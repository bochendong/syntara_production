import { browserApp, setBrowserAccount } from './browser-runtime';
import { requestBrowserAuthUser } from './browser-auth-session';
import { invoke } from '@tauri-apps/api/core';

import {
  getNativeCurrentUser,
  logoutNativeDevice,
  refreshNativeDeviceAuth,
  type NativeDeviceTokenPair,
  type NativeDeviceUser,
} from './platform-api-client';
import { registerNativePlatformTokenProvider } from './platform-auth-token';
import { clearLoginIntent } from '../lib/login-intent';

const DEVICE_ID_STORAGE_KEY = 'syntara.native.device-id.v1';
const AUTH_CHANGED_EVENT = 'syntara-native-auth-changed';
const REFRESH_EARLY_MS = 60_000;
const VALID_USER_ROLES = {
  USER: true,
  STUDENT: true,
  TEACHER: true,
  TEACHING_ASSISTANT: true,
  ADMIN: true,
} satisfies Record<NativeDeviceUser['role'], true>;

export type NativeAuthSession =
  | (NativeDeviceTokenPair & { savedAt: string })
  | { browser: true; user: NativeDeviceUser; savedAt: string };

let cachedSession: NativeAuthSession | null | undefined;
let loadPromise: Promise<NativeAuthSession | null> | null = null;
let refreshPromise: Promise<NativeAuthSession | null> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isValidUser(value: unknown): value is NativeDeviceUser {
  if (!value || typeof value !== 'object') return false;
  const user = value as Partial<NativeDeviceUser>;
  return (
    typeof user.id === 'string' &&
    (user.name === null || typeof user.name === 'string') &&
    (user.email === null || typeof user.email === 'string') &&
    (user.image === null || typeof user.image === 'string') &&
    typeof user.role === 'string' &&
    Object.hasOwn(VALID_USER_ROLES, user.role)
  );
}

function isValidSession(value: unknown): value is NativeDeviceTokenPair & { savedAt: string } {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<NativeDeviceTokenPair & { savedAt: string }>;
  return (
    session.status === 'authorized' &&
    typeof session.accessToken === 'string' &&
    session.accessToken.startsWith('snt_acc_') &&
    typeof session.refreshToken === 'string' &&
    session.refreshToken.startsWith('snt_ref_') &&
    typeof session.accessTokenExpiresAt === 'string' &&
    Number.isFinite(Date.parse(session.accessTokenExpiresAt)) &&
    typeof session.refreshTokenExpiresAt === 'string' &&
    Number.isFinite(Date.parse(session.refreshTokenExpiresAt)) &&
    typeof session.sessionId === 'string' &&
    typeof session.savedAt === 'string' &&
    isValidUser(session.user)
  );
}

function emitAuthChanged(session: NativeAuthSession | null) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<NativeAuthSession | null>(AUTH_CHANGED_EVENT, { detail: session }),
  );
}

async function persistSession(session: NativeDeviceTokenPair & { savedAt: string }): Promise<void> {
  await invoke('save_native_auth_session', { session: JSON.stringify(session) });
  setBrowserAccount(session.user.id);
  cachedSession = session;
  emitAuthChanged(session);
}

export function getNativeDeviceIdentity(): { deviceId: string; deviceName: string } {
  let deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
  }
  const appleMobile =
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return {
    deviceId,
    deviceName: appleMobile ? 'Syntara iPad App' : 'Syntara Mac App',
  };
}

export async function loadNativeAuthSession(): Promise<NativeAuthSession | null> {
  if (cachedSession !== undefined) return cachedSession;
  if (loadPromise) return loadPromise;
  if (browserApp) {
    loadPromise = requestBrowserAuthUser()
      .then((user) => {
        if (user === null) return null;
        if (!isValidUser(user)) throw new Error('账号数据无效。');
        setBrowserAccount(user.id);
        cachedSession = { browser: true, user, savedAt: new Date().toISOString() };
        return cachedSession;
      })
      .finally(() => {
        loadPromise = null;
      });
    return loadPromise;
  }
  if (!isTauriRuntime()) return null;

  loadPromise = invoke<string | null>('load_native_auth_session')
    .then(async (serialized) => {
      if (!serialized) {
        cachedSession = null;
        return null;
      }
      try {
        const parsed: unknown = JSON.parse(serialized);
        if (isValidSession(parsed)) {
          setBrowserAccount(parsed.user.id);
          cachedSession = parsed;
          return parsed;
        }
      } catch {
        // Invalid or obsolete Keychain payloads are removed below.
      }
      await invoke('clear_native_auth_session');
      cachedSession = null;
      return null;
    })
    .finally(() => {
      loadPromise = null;
    });
  return loadPromise;
}

export async function bootstrapNativeLocalTestSession(): Promise<NativeAuthSession | null> {
  if (!isTauriRuntime()) return null;
  const pair = await invoke<NativeDeviceTokenPair | null>('native_local_test_login');
  if (!pair) return null;
  const session = { ...pair, savedAt: new Date().toISOString() };
  if (!isValidSession(session)) throw new Error('本地测试服务返回了无效的账号会话。');
  await persistSession(session);
  return session;
}

export async function saveNativeAuthSession(
  tokenPair: NativeDeviceTokenPair,
): Promise<NativeAuthSession> {
  const session = {
    ...tokenPair,
    savedAt: new Date().toISOString(),
  };
  await persistSession(session);
  return session;
}

export async function clearNativeAuthSession(): Promise<void> {
  cachedSession = null;
  loadPromise = null;
  refreshPromise = null;
  if (isTauriRuntime()) {
    await invoke('clear_native_auth_session');
  }
  emitAuthChanged(null);
}

export async function getNativeAccessToken(): Promise<string | undefined> {
  const session = await loadNativeAuthSession();
  if (!session || 'browser' in session) return undefined;

  const now = Date.now();
  if (Date.parse(session.refreshTokenExpiresAt) <= now) {
    await clearNativeAuthSession();
    return undefined;
  }
  if (Date.parse(session.accessTokenExpiresAt) > now + REFRESH_EARLY_MS) {
    return session.accessToken;
  }

  if (!refreshPromise) {
    refreshPromise = refreshNativeDeviceAuth(session.refreshToken)
      .then(saveNativeAuthSession)
      .catch(async () => {
        await clearNativeAuthSession();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  const refreshed = await refreshPromise;
  return refreshed && !('browser' in refreshed) ? refreshed.accessToken : undefined;
}

export async function validateNativeAuthSession(): Promise<NativeAuthSession | null> {
  if (browserApp) return loadNativeAuthSession();
  const token = await getNativeAccessToken();
  if (!token) return null;
  try {
    const current = await getNativeCurrentUser(token);
    const session = await loadNativeAuthSession();
    if (!session) return null;
    if (current.user.id !== session.user.id) {
      const updated = { ...session, user: current.user, savedAt: new Date().toISOString() };
      if (!('browser' in updated)) await persistSession(updated);
      return updated;
    }
    return session;
  } catch {
    await clearNativeAuthSession();
    return null;
  }
}

export async function logoutNativeAuthSession(): Promise<void> {
  clearLoginIntent();
  if (browserApp) {
    const csrf = await fetch('/api/auth/csrf', { credentials: 'same-origin' }).then((r) =>
      r.json(),
    );
    const response = await fetch('/api/auth/signout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Auth-Return-Redirect': '1',
      },
      body: new URLSearchParams({ csrfToken: csrf.csrfToken, callbackUrl: '/test', json: 'true' }),
    });
    if (!response.ok) throw new Error('退出登录失败，请重试。');
    await clearNativeAuthSession();
    window.location.replace('/test');
    return;
  }
  const session = await loadNativeAuthSession();
  if (session && !('browser' in session)) {
    try {
      await logoutNativeDevice(session.accessToken);
    } catch {
      // Local logout must still succeed if the network or remote session is unavailable.
    }
  }
  await clearNativeAuthSession();
}

export function subscribeNativeAuth(
  listener: (session: NativeAuthSession | null) => void,
): () => void {
  const handler = (event: Event) => {
    listener((event as CustomEvent<NativeAuthSession | null>).detail);
  };
  window.addEventListener(AUTH_CHANGED_EVENT, handler);
  return () => window.removeEventListener(AUTH_CHANGED_EVENT, handler);
}

registerNativePlatformTokenProvider(getNativeAccessToken);
