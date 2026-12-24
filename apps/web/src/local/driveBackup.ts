import { backupBlob, backupFileName, MAX_BACKUP_BYTES, readBackup } from './backup';
import type { LocalBackupPayload } from './idb';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim();
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const MARKER = 'apexcoach-snapshot';
export const driveConfigured = Boolean(CLIENT_ID);

interface OAuthResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: OAuthResponse) => void;
    error_callback: () => void;
  }): { requestAccessToken(options: { prompt: string }): void };
}

type GoogleWindow = Window & { google?: { accounts?: { oauth2?: GoogleOAuth } } };
let loading: Promise<GoogleOAuth> | undefined;
let credential: { token: string; expiresAt: number } | undefined;

function googleOAuth() {
  return (window as GoogleWindow).google?.accounts?.oauth2;
}

export function loadDriveAuthorization(): Promise<GoogleOAuth> {
  if (!CLIENT_ID) return Promise.reject(new Error('云端备份尚未配置'));
  const available = googleOAuth();
  if (available) return Promise.resolve(available);
  if (loading) return loading;
  loading = new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const oauth = googleOAuth();
      if (oauth) resolve(oauth);
      else reject(new Error('无法加载 Google 授权'));
    };
    script.onerror = () => reject(new Error('无法连接 Google，请检查网络后重试'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function authorizeDrive(): Promise<string> {
  if (credential && credential.expiresAt > Date.now()) return Promise.resolve(credential.token);
  const oauth = googleOAuth();
  if (!CLIENT_ID || !oauth) return Promise.reject(new Error('Google 授权尚未就绪，请重试'));
  return new Promise((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      include_granted_scopes: false,
      callback: (response) => {
        if (response.error || !response.access_token || !response.scope?.split(/\s+/).includes(SCOPE)) {
          reject(new Error('Google Drive 授权未完成'));
          return;
        }
        credential = {
          token: response.access_token,
          expiresAt: Date.now() + Math.max(0, Number(response.expires_in ?? 0) - 30) * 1000,
        };
        resolve(credential.token);
      },
      error_callback: () => reject(new Error('Google 授权窗口已关闭或无法打开，请重试')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
}

function isDriveBackup(value: unknown): value is DriveBackup {
  if (!value || typeof value !== 'object') return false;
  const file = value as Partial<DriveBackup>;
  return typeof file.id === 'string' && typeof file.name === 'string'
    && typeof file.createdTime === 'string' && Number.isFinite(Date.parse(file.createdTime));
}

async function driveFetch(url: string, token: string, options?: RequestInit) {
  const headers = new Headers(options?.headers);
  headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    credential = undefined;
    throw new Error('Google Drive 授权已过期，请再试一次');
  }
  if (!response.ok) throw new Error('Google Drive 操作失败，请稍后重试');
  return response;
}

export async function listDriveBackups(token: string): Promise<DriveBackup[]> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `trashed = false and appProperties has { key='kind' and value='${MARKER}' }`,
    orderBy: 'createdTime desc',
    pageSize: '10',
    fields: 'files(id,name,createdTime)',
  });
  const response = await driveFetch(`${FILES}?${params}`, token);
  const result = await response.json();
  if (!Array.isArray(result.files) || !result.files.every(isDriveBackup)) {
    throw new Error('无法读取云端备份列表');
  }
  return result.files;
}

export async function uploadDriveBackup(token: string, snapshot: LocalBackupPayload): Promise<DriveBackup> {
  const file = backupBlob(snapshot);
  const metadata = JSON.stringify({
    name: backupFileName(snapshot.exported_at),
    mimeType: 'application/json',
    parents: ['appDataFolder'],
    appProperties: { kind: MARKER },
  });
  const fields = 'id,name,createdTime';
  let uploaded: Response;
  if (file.size <= 5 * 1024 * 1024) {
    const boundary = 'apexcoach_' + crypto.randomUUID();
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n`, file, `\r\n--${boundary}--\r\n`,
    ]);
    uploaded = await driveFetch(`${UPLOAD}?uploadType=multipart&fields=${fields}`, token, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
    });
  } else {
    const session = await driveFetch(`${UPLOAD}?uploadType=resumable&fields=${fields}`, token, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type,
        'X-Upload-Content-Length': String(file.size),
      },
      body: metadata,
    });
    const location = session.headers.get('Location');
    if (!location) throw new Error('无法开始上传，请稍后重试');
    const url = new URL(location, UPLOAD);
    if (url.origin !== new URL(UPLOAD).origin) throw new Error('无法验证上传地址');
    uploaded = await driveFetch(url.href, token, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  }
  const result: unknown = await uploaded.json();
  if (!isDriveBackup(result)) throw new Error('无法确认云端备份是否成功，请先查看备份列表');
  return result;
}

export async function downloadDriveBackup(token: string, file: DriveBackup) {
  const response = await driveFetch(`${FILES}/${encodeURIComponent(file.id)}?alt=media`, token);
  if (Number(response.headers.get('Content-Length')) > MAX_BACKUP_BYTES) throw new Error('备份文件超过 50 MB');
  return readBackup(await response.blob());
}
