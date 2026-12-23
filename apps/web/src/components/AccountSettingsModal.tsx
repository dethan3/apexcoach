import { useEffect, useRef, useState } from 'react';
import { Download, Fingerprint, Lock, ShieldCheck, Upload, User, X } from 'lucide-react';
import { api, type AuthUser } from '../api';
import {
  getAppLockConfig,
  hashPin,
  isBiometricSupported,
  registerBiometricCredential,
  saveAppLockConfig,
  type AppLockConfig,
} from '../local/applock';
import { exportLocalBackup, importLocalBackup, type LocalBackupPayload } from '../local/idb';
import { showToast } from './Toast';

interface Props {
  open: boolean;
  user: AuthUser;
  onClose: () => void;
  onUserUpdated?: (user: AuthUser) => void;
  onLockNow?: () => void;
  onDataRestored?: () => void;
}

export function AccountSettingsModal({
  open,
  user,
  onClose,
  onUserUpdated,
  onLockNow,
  onDataRestored,
}: Props) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [savingName, setSavingName] = useState(false);

  const [lockCfg, setLockCfg] = useState<AppLockConfig>(() => getAppLockConfig());
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [settingLock, setSettingLock] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(user.display_name);
      setLockCfg(getAppLockConfig());
      setPinInput('');
      setPinConfirm('');
      isBiometricSupported().then(setBioAvailable).catch(() => setBioAvailable(false));
    }
  }, [open, user.display_name]);

  if (!open) return null;

  async function handleSaveDisplayName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      showToast('昵称不能为空', 'error');
      return;
    }
    setSavingName(true);
    try {
      const res = await api.authUpdateProfile({ display_name: trimmed });
      onUserUpdated?.(res.user);
      showToast('昵称已更新', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '修改昵称失败', 'error');
    } finally {
      setSavingName(false);
    }
  }

  async function handleEnableLock(withBiometric: boolean) {
    if (pinInput.trim().length < 4) {
      showToast('请先设置 4–6 位数字备用解锁码', 'error');
      return;
    }
    if (pinInput.trim() !== pinConfirm.trim()) {
      showToast('两次输入的解锁码不一致', 'error');
      return;
    }
    setSettingLock(true);
    try {
      const pinHash = await hashPin(pinInput.trim());
      let credId: string | null = null;
      if (withBiometric) {
        credId = await registerBiometricCredential(user.display_name);
      }
      const next: AppLockConfig = {
        enabled: true,
        pinHash,
        webauthnCredId: credId,
      };
      saveAppLockConfig(next);
      setLockCfg(next);
      setPinInput('');
      setPinConfirm('');
      showToast(
        credId ? '已开启指纹 / 面容锁 + 备用解锁码' : '已开启本地解锁码保护',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '开启失败，请重试', 'error');
    } finally {
      setSettingLock(false);
    }
  }

  async function handleBindBiometricOnly() {
    setSettingLock(true);
    try {
      const credId = await registerBiometricCredential(user.display_name);
      const next: AppLockConfig = { ...lockCfg, webauthnCredId: credId };
      saveAppLockConfig(next);
      setLockCfg(next);
      showToast('已绑定本机指纹 / 面容解锁', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '绑定失败或已取消', 'error');
    } finally {
      setSettingLock(false);
    }
  }

  function handleDisableLock() {
    const next: AppLockConfig = { enabled: false, pinHash: null, webauthnCredId: null };
    saveAppLockConfig(next);
    setLockCfg(next);
    showToast('已关闭应用锁', 'info');
  }

  async function handleExportBackup() {
    setExporting(true);
    try {
      const payload = await exportLocalBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apexcoach-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('备份文件已导出，可保存到微信文件传输助手或网盘', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LocalBackupPayload;
      const stats = await importLocalBackup(parsed);
      showToast(
        `恢复成功：${stats.plans} 份课表、${stats.sessions} 次训练、${stats.logs} 条打卡`,
        'success',
      );
      onDataRestored?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败，请确认文件格式', 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="apple-card subtle-scroll relative max-h-[88vh] w-full max-w-md overflow-y-auto rounded-b-none p-6 shadow-2xl sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-neutral-400 transition hover:bg-white/15 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-lg font-extrabold text-white">安全锁与数据备份</h2>
        <p className="mt-1 text-xs text-neutral-400">
          所有数据安全保存在你的本机设备中，支持指纹/面容锁和一键导出迁移。
        </p>

        {/* Display Name */}
        <form onSubmit={handleSaveDisplayName} className="mt-5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-300">
            <User className="h-3.5 w-3.5 text-neutral-400" />
            <span>显示昵称</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              required
              maxLength={32}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="输入昵称"
              className="h-10 flex-1 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-white outline-none focus:border-[#CCFF00]"
            />
            <button
              type="submit"
              disabled={savingName || displayName.trim() === user.display_name}
              className="rounded-2xl bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
            >
              {savingName ? '保存中...' : '保存'}
            </button>
          </div>
        </form>

        {/* Biometric & PIN App Lock */}
        <div className="mt-5 space-y-3 border-t border-white/[0.08] pt-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-200">
              <Fingerprint className="h-4 w-4 text-[#CCFF00]" />
              <span>指纹 / 面容应用锁</span>
            </div>
            {lockCfg.enabled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#CCFF00]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#CCFF00]">
                <ShieldCheck className="h-3 w-3" />
                <span>{lockCfg.webauthnCredId ? '指纹/面容 + PIN' : '已开启 PIN'}</span>
              </span>
            )}
          </div>

          {lockCfg.enabled ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {!lockCfg.webauthnCredId && bioAvailable && (
                  <button
                    type="button"
                    disabled={settingLock}
                    onClick={handleBindBiometricOnly}
                    className="volt-btn flex-1 rounded-full py-2 text-xs font-black"
                  >
                    绑定本机指纹 / 面容
                  </button>
                )}
                {onLockNow && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="flex-1 rounded-full border border-white/15 py-2 text-xs font-bold text-white hover:bg-white/10"
                  >
                    立即锁定
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDisableLock}
                  className="rounded-full border border-[#FA114F]/30 px-4 py-2 text-xs font-bold text-[#FA114F] hover:bg-[#FA114F]/10"
                >
                  关闭锁
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="设置 4 位解锁码"
                  className="h-10 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-bold text-white outline-none focus:border-[#CCFF00]"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value)}
                  placeholder="确认解锁码"
                  className="h-10 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-bold text-white outline-none focus:border-[#CCFF00]"
                />
              </div>
              <div className="flex gap-2">
                {bioAvailable && (
                  <button
                    type="button"
                    disabled={settingLock}
                    onClick={() => handleEnableLock(true)}
                    className="volt-btn flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-black disabled:opacity-50"
                  >
                    <Fingerprint className="h-3.5 w-3.5" />
                    <span>开启指纹 / 面容锁</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={settingLock}
                  onClick={() => handleEnableLock(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold disabled:opacity-50 ${
                    bioAvailable
                      ? 'border border-white/15 px-4 text-white hover:bg-white/10'
                      : 'volt-btn w-full font-black'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>仅开启 PIN 锁</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Local JSON Backup & Restore */}
        <div className="mt-5 space-y-2.5 border-t border-white/[0.08] pt-5">
          <div className="text-xs font-bold text-neutral-200">本地数据备份与迁移</div>
          <p className="text-[11px] leading-relaxed text-neutral-400">
            换手机或清理浏览器缓存前，导出 JSON 备份文件即可完整保留所有课表与打卡记录。
          </p>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportBackup}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.04] py-2.5 text-xs font-bold text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-[#CCFF00]" />
              <span>{exporting ? '导出中...' : '导出备份'}</span>
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.04] py-2.5 text-xs font-bold text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
              <span>{importing ? '恢复中...' : '导入恢复'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
