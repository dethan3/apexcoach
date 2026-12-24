import { useEffect, useRef, useState } from 'react';
import { CloudUpload, Download, History, Upload } from 'lucide-react';
import { backupBlob, backupFileName, readBackup } from '../local/backup';
import {
  authorizeDrive,
  downloadDriveBackup,
  driveConfigured,
  listDriveBackups,
  loadDriveAuthorization,
  uploadDriveBackup,
  type DriveBackup,
} from '../local/driveBackup';
import { exportLocalBackup, getLocalRestorePoint, hasLocalRestorePoint, replaceLocalData, type LocalBackupPayload } from '../local/idb';
import { showToast } from './Toast';

const LAST_BACKUP_KEY = 'apexcoach_last_cloud_backup';
const action = 'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-contrast/15 px-3 text-sm font-bold text-fg disabled:opacity-45';
const time = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function lastBackupDate() {
  try {
    const value = localStorage.getItem(LAST_BACKUP_KEY);
    return value && Number.isFinite(Date.parse(value)) ? value : null;
  } catch {
    return null;
  }
}

export function BackupPanel({ onRestored }: { onRestored: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [cloudState, setCloudState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [recent, setRecent] = useState<DriveBackup[] | null>(null);
  const [lastBackup, setLastBackup] = useState(lastBackupDate);
  const [restorePoint, setRestorePoint] = useState(false);
  const [preview, setPreview] = useState<LocalBackupPayload | null>(null);

  async function prepareCloud() {
    setCloudState('loading');
    try {
      await loadDriveAuthorization();
      setCloudState('ready');
    } catch {
      setCloudState('error');
    }
  }

  useEffect(() => {
    if (driveConfigured) void prepareCloud();
    void hasLocalRestorePoint().then(setRestorePoint).catch(() => {});
  }, []);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败，请稍后重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function backupToCloud() {
    const token = await authorizeDrive();
    const uploaded = await uploadDriveBackup(token, await exportLocalBackup());
    setLastBackup(uploaded.createdTime);
    try {
      localStorage.setItem(LAST_BACKUP_KEY, uploaded.createdTime);
    } catch {
      // The Drive copy is already saved.
    }
    setRecent((current) => current && [uploaded, ...current].sort((a, b) => b.createdTime.localeCompare(a.createdTime)).slice(0, 10));
    showToast('已备份到 Google Drive', 'success');
  }

  async function exportFile() {
    const snapshot = await exportLocalBackup();
    const url = URL.createObjectURL(backupBlob(snapshot));
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName(snapshot.exported_at);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (preview) {
    const { profiles, daily_logs, training_plans, workout_sessions } = preview.data;
    return (
      <section className="space-y-4" aria-labelledby="backup-preview">
        <div className="space-y-3 rounded-2xl bg-contrast/[0.07] p-4">
          <div>
            <h2 id="backup-preview" className="text-base font-black text-fg">恢复预览</h2>
            <p className="mt-1 text-sm text-muted">{time.format(new Date(preview.exported_at))}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['训练档案', profiles.length], ['训练记录', workout_sessions.length],
              ['晨起记录', daily_logs.length], ['训练方案', training_plans.length],
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl bg-raised p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-bold text-fg">{count}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-sm text-muted">恢复会替换当前设备上的记录。当前数据会保留为恢复前副本。</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={action} disabled={busy} onClick={() => setPreview(null)}>取消</button>
          <button type="button" className="volt-btn min-h-11 rounded-xl px-3 text-sm disabled:opacity-45" disabled={busy} onClick={() => void run(async () => {
            await replaceLocalData(preview);
            onRestored();
          })}>
            {busy ? '正在恢复…' : '确认恢复'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-5" aria-busy={busy}>
      <section className="space-y-3 rounded-2xl bg-contrast/[0.07] p-4">
        <div>
          <h2 className="text-sm font-black text-fg">Google Drive</h2>
          <p className="mt-1 text-xs text-muted" role="status">
            {!driveConfigured ? '云端备份尚未配置' : busy ? '正在处理备份…' : lastBackup ? `本机上次备份 · ${time.format(new Date(lastBackup))}` : '本机尚无云端备份记录'}
          </p>
        </div>
        {driveConfigured && cloudState === 'loading' && <p className="text-sm text-muted">正在连接 Google…</p>}
        {cloudState === 'error' && <button type="button" className={action} onClick={() => void prepareCloud()}>重新连接 Google</button>}
        {cloudState === 'ready' && (
          <div className="space-y-2">
            <button type="button" disabled={busy} className="volt-btn flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm disabled:opacity-45" onClick={() => void run(backupToCloud)}>
              <CloudUpload className="size-4" aria-hidden="true" />备份到云端
            </button>
            <button type="button" disabled={busy} className={`${action} w-full`} onClick={() => void run(async () => {
              setRecent(await listDriveBackups(await authorizeDrive()));
            })}>
              查看云端备份
            </button>
          </div>
        )}
        {recent && (
          recent.length ? (
            <ul className="divide-y divide-contrast/10">
              {recent.map((file) => (
                <li key={file.id}>
                  <button type="button" disabled={busy} className="flex min-h-11 w-full justify-between gap-3 py-2 text-left text-sm text-fg disabled:opacity-45" onClick={() => void run(async () => {
                    setPreview(await downloadDriveBackup(await authorizeDrive(), file));
                  })}>
                    <span>{time.format(new Date(file.createdTime))}</span>
                    <span className="text-xs text-muted">预览恢复</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">这个 Google 账号还没有备份。</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-black text-fg">本地备份</h2>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} className={action} onClick={() => void run(exportFile)}>
            <Download className="size-4" aria-hidden="true" />导出备份
          </button>
          <button type="button" disabled={busy} className={action} onClick={() => input.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />导入文件
          </button>
          <input
            ref={input}
            type="file"
            aria-label="选择备份文件"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void run(async () => { setPreview(await readBackup(file)); });
            }}
          />
        </div>
        {restorePoint && (
          <button type="button" disabled={busy} className={`${action} w-full`} onClick={() => void run(async () => {
            const snapshot = await getLocalRestorePoint();
            if (snapshot) setPreview(snapshot);
          })}>
            <History className="size-4" aria-hidden="true" />查看恢复前副本
          </button>
        )}
      </section>
    </div>
  );
}
