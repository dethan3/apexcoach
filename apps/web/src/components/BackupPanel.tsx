import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CloudUpload, Download, History, Upload } from 'lucide-react';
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
import {
  exportLocalBackup,
  getLocalRestorePoint,
  hasLocalRestorePoint,
  replaceLocalData,
  type LocalBackupPayload,
} from '../local/idb';
import { showToast } from './Toast';

const LAST_BACKUP_KEY = 'apexcoach_last_cloud_backup';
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
    setRecent(
      (current) =>
        current &&
        [uploaded, ...current]
          .sort((a, b) => b.createdTime.localeCompare(a.createdTime))
          .slice(0, 10),
    );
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
      <section className="space-y-5" aria-labelledby="backup-preview">
        <div className="space-y-3 rounded-[18px] bg-raised p-4">
          <div>
            <h2 id="backup-preview" className="text-[16px] font-bold text-fg">
              恢复预览
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">
              {time.format(new Date(preview.exported_at))}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-2.5">
            {[
              ['训练档案', profiles.length],
              ['训练记录', workout_sessions.length],
              ['晨起记录', daily_logs.length],
              ['训练方案', training_plans.length],
            ].map(([label, count]) => (
              <div key={label} className="rounded-xl bg-surface p-3">
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd className="mt-1 text-[20px] font-bold text-fg tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="px-1 text-[13px] leading-relaxed text-muted">
          恢复会替换当前设备记录，同时自动保留一份恢复前副本以防误操作。
        </p>
        <div className="space-y-2.5">
          <button
            type="button"
            className="volt-btn min-h-12 w-full rounded-full text-[15px] disabled:opacity-45"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await replaceLocalData(preview);
                onRestored();
              })
            }
          >
            {busy ? '正在恢复…' : '确认恢复'}
          </button>
          <button
            type="button"
            className="min-h-12 w-full rounded-full bg-raised text-[15px] font-medium text-fg disabled:opacity-45"
            disabled={busy}
            onClick={() => setPreview(null)}
          >
            取消
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6" aria-busy={busy}>
      {/* Cloud Backup Section */}
      <div>
        <div className="mb-2 px-1 text-[13px] font-semibold text-muted">云端备份 · Google Drive</div>
        <section className="space-y-3 rounded-[18px] bg-raised p-4">
          <p className="text-[13px] text-muted" role="status">
            {!driveConfigured
              ? '当前站点未配置 Google Drive 云端备份'
              : busy
                ? '正在处理备份…'
                : lastBackup
                  ? `上次备份：${time.format(new Date(lastBackup))}`
                  : '尚无云端备份记录'}
          </p>
          {driveConfigured && cloudState === 'loading' && (
            <p className="text-[13px] text-muted">正在连接 Google…</p>
          )}
          {cloudState === 'error' && (
            <button
              type="button"
              onClick={() => void prepareCloud()}
              className="min-h-11 w-full rounded-full bg-surface text-[14px] font-semibold text-fg"
            >
              重新连接 Google
            </button>
          )}
          {cloudState === 'ready' && (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] disabled:opacity-45"
                onClick={() => void run(backupToCloud)}
              >
                <CloudUpload className="size-4" aria-hidden="true" />
                <span>立即备份到云端</span>
              </button>
              <button
                type="button"
                disabled={busy}
                className="min-h-11 w-full rounded-full bg-surface text-[14px] font-semibold text-fg disabled:opacity-45"
                onClick={() =>
                  void run(async () => {
                    setRecent(await listDriveBackups(await authorizeDrive()));
                  })
                }
              >
                查看云端历史备份
              </button>
            </div>
          )}
          {recent &&
            (recent.length ? (
              <ul className="divide-y divide-contrast/[0.06] border-t border-contrast/[0.06] pt-2">
                {recent.map((file) => (
                  <li key={file.id}>
                    <button
                      type="button"
                      disabled={busy}
                      className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-[14px] text-fg disabled:opacity-45"
                      onClick={() =>
                        void run(async () => {
                          setPreview(await downloadDriveBackup(await authorizeDrive(), file));
                        })
                      }
                    >
                      <span>{time.format(new Date(file.createdTime))}</span>
                      <span className="text-[13px] text-accent">预览</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted">这个 Google 账号还没有备份。</p>
            ))}
        </section>
      </div>

      {/* Local File Backup — Spacious vertical iOS Settings rows */}
      <div>
        <div className="mb-2 px-1 text-[13px] font-semibold text-muted">本地文件</div>
        <section className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(exportFile)}
            className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06] disabled:opacity-45"
          >
            <Download className="size-4 text-muted" aria-hidden="true" />
            <span className="flex-1">导出备份文件</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06] disabled:opacity-45"
          >
            <Upload className="size-4 text-muted" aria-hidden="true" />
            <span className="flex-1">从文件导入恢复</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
          {restorePoint && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const snapshot = await getLocalRestorePoint();
                  if (snapshot) setPreview(snapshot);
                })
              }
              className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06] disabled:opacity-45"
            >
              <History className="size-4 text-muted" aria-hidden="true" />
              <span className="flex-1">查看恢复前副本</span>
              <ChevronRight className="size-4 text-faint" aria-hidden="true" />
            </button>
          )}
        </section>
        <input
          ref={input}
          type="file"
          aria-label="选择备份文件"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file)
              void run(async () => {
                setPreview(await readBackup(file));
              });
          }}
        />
      </div>
    </div>
  );
}
