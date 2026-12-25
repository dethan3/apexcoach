const LOCK_STORAGE_KEY = 'apexcoach_applock_v1';
const LOCKOUT_STORAGE_KEY = 'apexcoach_applock_attempts_v1';
const PBKDF2_ITERATIONS = 100_000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30_000;

export const AUTO_LOCK_OPTIONS = [
  { minutes: 0, label: '切后台立即锁定' },
  { minutes: 1, label: '离开 1 分钟后' },
  { minutes: 3, label: '离开 3 分钟后' },
  { minutes: 10, label: '离开 10 分钟后' },
  { minutes: -1, label: '仅重新打开时' },
] as const;

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string | null;
  webauthnCredId: string | null;
  /** Minutes in background before auto-relocking: 0 = immediate, -1 = cold start only */
  autoLockMinutes: number;
}

export interface LockoutState {
  failedAttempts: number;
  lockedUntil: number;
  remainingSec: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const str = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function getAppLockConfig(): AppLockConfig {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return { enabled: false, pinHash: null, webauthnCredId: null, autoLockMinutes: 3 };
    const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
    const autoLockMinutes =
      typeof parsed.autoLockMinutes === 'number' && Number.isFinite(parsed.autoLockMinutes)
        ? parsed.autoLockMinutes
        : 3;
    return {
      enabled: Boolean(parsed.enabled && parsed.pinHash),
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : null,
      webauthnCredId: typeof parsed.webauthnCredId === 'string' ? parsed.webauthnCredId : null,
      autoLockMinutes,
    };
  } catch {
    return { enabled: false, pinHash: null, webauthnCredId: null, autoLockMinutes: 3 };
  }
}

export function saveAppLockConfig(cfg: AppLockConfig): void {
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function getLockoutState(): LockoutState {
  try {
    const raw = localStorage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return { failedAttempts: 0, lockedUntil: 0, remainingSec: 0 };
    const parsed = JSON.parse(raw) as { failedAttempts?: number; lockedUntil?: number };
    const failedAttempts = Number(parsed.failedAttempts) || 0;
    const lockedUntil = Number(parsed.lockedUntil) || 0;
    const remainingSec = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
    return { failedAttempts, lockedUntil, remainingSec };
  } catch {
    return { failedAttempts: 0, lockedUntil: 0, remainingSec: 0 };
  }
}

export function recordFailedPinAttempt(): LockoutState {
  const prev = getLockoutState();
  const failedAttempts = prev.failedAttempts + 1;
  const lockedUntil =
    failedAttempts >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_DURATION_MS : 0;
  const next = { failedAttempts, lockedUntil };
  try {
    localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return {
    failedAttempts,
    lockedUntil,
    remainingSec: Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000)),
  };
}

export function clearFailedPinAttempts(): void {
  try {
    localStorage.removeItem(LOCKOUT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function derivePbkdf2(pin: string, salt: Uint8Array): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`apexcoach_pin:${pin}`),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBuffer, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return bytesToBase64Url(new Uint8Array(bits));
}

async function legacyHashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`apexcoach_pin:${pin}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return bytesToBase64Url(new Uint8Array(buf));
  }
  let h = 2166136261;
  for (const b of data) {
    h ^= b;
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export async function hashPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const derived = await derivePbkdf2(pin, salt);
    return `pbkdf2$${bytesToBase64Url(salt)}$${derived}`;
  }
  return legacyHashPin(pin);
}

export function isLegacyPinHash(expectedHash: string): boolean {
  return !expectedHash.startsWith('pbkdf2$');
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  if (expectedHash.startsWith('pbkdf2$')) {
    if (typeof crypto === 'undefined' || !crypto.subtle) return false;
    const parts = expectedHash.split('$');
    if (parts.length !== 3) return false;
    const salt = base64UrlToBytes(parts[1]!);
    const derived = await derivePbkdf2(pin, salt);
    return timingSafeEqual(derived, parts[2]!);
  }
  const actual = await legacyHashPin(pin);
  return timingSafeEqual(actual, expectedHash);
}

export async function isBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometricCredential(displayName: string): Promise<string> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('当前浏览器或网络环境不支持指纹/面容（需要 HTTPS 或本机环境）');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'ApexCoach' },
      user: {
        id: userId,
        name: 'local@apexcoach.app',
        displayName: displayName || 'ApexCoach 用户',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error('已取消生物识别绑定');
  return bytesToBase64Url(new Uint8Array(cred.rawId));
}

export async function verifyBiometricCredential(credIdBase64Url: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    return false;
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const credBytes = base64UrlToBytes(credIdBase64Url);
  const allowId = credBytes.buffer.slice(
    credBytes.byteOffset,
    credBytes.byteOffset + credBytes.byteLength,
  ) as ArrayBuffer;

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ id: allowId, type: 'public-key' }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  return Boolean(assertion);
}
