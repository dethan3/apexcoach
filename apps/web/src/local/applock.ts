const LOCK_STORAGE_KEY = 'apexcoach_applock_v1';

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string | null;
  webauthnCredId: string | null;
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

export function getAppLockConfig(): AppLockConfig {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return { enabled: false, pinHash: null, webauthnCredId: null };
    const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
    return {
      enabled: Boolean(parsed.enabled && parsed.pinHash),
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : null,
      webauthnCredId: typeof parsed.webauthnCredId === 'string' ? parsed.webauthnCredId : null,
    };
  } catch {
    return { enabled: false, pinHash: null, webauthnCredId: null };
  }
}

export function saveAppLockConfig(cfg: AppLockConfig): void {
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`apexcoach_pin:${pin}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return bytesToBase64Url(new Uint8Array(buf));
  }
  // Fallback for non-secure HTTP dev contexts
  let h = 2166136261;
  for (const b of data) {
    h ^= b;
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  const actual = await hashPin(pin);
  return actual === expectedHash;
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
