import { useEffect, useState } from 'react';
import { Check, ChevronRight, Fingerprint, KeyRound, Lock, ShieldCheck, ShieldOff } from 'lucide-react';
import {
  AUTO_LOCK_OPTIONS,
  clearFailedPinAttempts,
  hashPin,
  isBiometricSupported,
  isValidPin,
  registerBiometricCredential,
  saveAppLockConfig,
  type AppLockConfig,
  verifyBiometricCredential,
  verifyPin,
} from '../local/applock';
import { showToast } from './Toast';

interface Props {
  displayName: string;
  lockCfg: AppLockConfig;
  onChange: (next: AppLockConfig) => void;
  onLockNow?: () => void;
  onCloseModal?: () => void;
}

type ActiveAction = 'none' | 'disable' | 'change_pin';

export function AppLockSettingsPanel({
  displayName,
  lockCfg,
  onChange,
  onLockNow,
  onCloseModal,
}: Props) {
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<ActiveAction>('none');

  useEffect(() => {
    isBiometricSupported()
      .then(setBioAvailable)
      .catch(() => setBioAvailable(false));
  }, []);

  function resetInputs() {
    setPinInput('');
    setPinConfirm('');
    setCurrentPinInput('');
    setAction('none');
  }

  async function verifyCurrentIdentity(): Promise<boolean> {
    if (!lockCfg.pinHash) return false;
    const trimmed = currentPinInput.trim();
    if (!trimmed) {
      showToast('请输入当前解锁码进行验证', 'error');
      return false;
    }
    const ok = await verifyPin(trimmed, lockCfg.pinHash);
    if (!ok) {
      showToast('当前解锁码不正确', 'error');
      setCurrentPinInput('');
      return false;
    }
    return true;
  }

  async function handleEnableLock(withBiometric: boolean) {
    const trimmed = pinInput.trim();
    if (!isValidPin(trimmed)) {
      showToast('请设置 4–6 位纯数字解锁码', 'error');
      return;
    }
    if (trimmed !== pinConfirm.trim()) {
      showToast('两次输入的解锁码不一致', 'error');
      return;
    }
    setBusy(true);
    try {
      const pinHash = await hashPin(trimmed);
      let credId: string | null = null;
      if (withBiometric) {
        credId = await registerBiometricCredential(displayName);
      }
      const next: AppLockConfig = {
        enabled: true,
        pinHash,
        webauthnCredId: credId,
        autoLockMinutes: lockCfg.autoLockMinutes,
      };
      saveAppLockConfig(next);
      clearFailedPinAttempts();
      onChange(next);
      resetInputs();
      showToast(
        credId ? '已开启指纹 / 面容锁 + 解锁码保护' : '已开启本地解锁码保护',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '开启失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleBindBiometricOnly() {
    setBusy(true);
    try {
      const credId = await registerBiometricCredential(displayName);
      const next: AppLockConfig = { ...lockCfg, webauthnCredId: credId };
      saveAppLockConfig(next);
      onChange(next);
      showToast('已绑定本机指纹 / 面容解锁', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '绑定失败或已取消', 'error');
    } finally {
      setBusy(false);
    }
  }

  function handleAutoLockChange(minutes: number) {
    const next: AppLockConfig = { ...lockCfg, autoLockMinutes: minutes };
    saveAppLockConfig(next);
    onChange(next);
    showToast('自动锁定时间已更新', 'success');
  }

  async function handleConfirmDisableWithPin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const ok = await verifyCurrentIdentity();
      if (!ok) return;
      const next: AppLockConfig = {
        enabled: false,
        pinHash: null,
        webauthnCredId: null,
        autoLockMinutes: lockCfg.autoLockMinutes,
      };
      saveAppLockConfig(next);
      clearFailedPinAttempts();
      onChange(next);
      resetInputs();
      showToast('已验证并关闭应用锁', 'info');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDisableWithBiometric() {
    if (!lockCfg.webauthnCredId) return;
    setBusy(true);
    try {
      const ok = await verifyBiometricCredential(lockCfg.webauthnCredId);
      if (!ok) {
        showToast('生物识别验证未通过', 'error');
        return;
      }
      const next: AppLockConfig = {
        enabled: false,
        pinHash: null,
        webauthnCredId: null,
        autoLockMinutes: lockCfg.autoLockMinutes,
      };
      saveAppLockConfig(next);
      clearFailedPinAttempts();
      onChange(next);
      resetInputs();
      showToast('已验证并关闭应用锁', 'info');
    } catch {
      showToast('生物识别已取消，可改用当前解锁码验证', 'info');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmChangePin(e: React.FormEvent) {
    e.preventDefault();
    const newPin = pinInput.trim();
    if (!isValidPin(newPin)) {
      showToast('新解锁码须为 4–6 位纯数字', 'error');
      return;
    }
    if (newPin !== pinConfirm.trim()) {
      showToast('两次输入的新解锁码不一致', 'error');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifyCurrentIdentity();
      if (!ok) return;
      const pinHash = await hashPin(newPin);
      const next: AppLockConfig = { ...lockCfg, pinHash };
      saveAppLockConfig(next);
      clearFailedPinAttempts();
      onChange(next);
      resetInputs();
      showToast('解锁码已更新', 'success');
    } finally {
      setBusy(false);
    }
  }

  if (!lockCfg.enabled) {
    return (
      <section className="space-y-6">
        <div className="space-y-2">
          <div className="px-1 text-[13px] font-semibold text-muted">设置解锁码</div>
          <div className="space-y-3 rounded-[18px] bg-raised p-4">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="输入 4–6 位数字解锁码"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-accent"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
              placeholder="再次输入以确认"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-accent"
            />
          </div>
          <p className="px-1 text-[12px] text-muted">
            修改或关闭均需验证，支持切后台自动锁定
          </p>
        </div>

        <div className="space-y-2.5">
          {bioAvailable && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleEnableLock(true)}
              className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] disabled:opacity-50"
            >
              <Fingerprint className="size-4" />
              <span>开启指纹 / 面容锁</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => handleEnableLock(false)}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] disabled:opacity-50 ${
              bioAvailable ? 'bg-raised font-semibold text-fg' : 'volt-btn'
            }`}
          >
            <Lock className="size-4" />
            <span>仅开启数字解锁码</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Status Banner */}
      <div className="flex items-center gap-3.5 rounded-[18px] bg-raised px-4 py-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#CCFF00]/15 text-accent">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-fg">应用锁已开启</div>
          <div className="mt-0.5 text-[13px] text-muted">
            {lockCfg.webauthnCredId ? '支持指纹 / 面容与解锁码' : '使用 4–6 位数字解锁码保护'}
          </div>
        </div>
      </div>

      {/* Vertical spacious Auto-Lock Options */}
      {action === 'none' && (
        <>
          <div>
            <div className="mb-2 px-1 text-[13px] font-semibold text-muted">切后台自动锁定</div>
            <div
              role="radiogroup"
              aria-label="切后台自动锁定时间"
              className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised"
            >
              {AUTO_LOCK_OPTIONS.map((opt) => {
                const active = lockCfg.autoLockMinutes === opt.minutes;
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleAutoLockChange(opt.minutes)}
                    className="flex min-h-[50px] w-full items-center justify-between px-4 text-left text-[15px] transition active:bg-contrast/[0.06]"
                  >
                    <span className={active ? 'font-semibold text-fg' : 'text-subtle'}>
                      {opt.label}
                    </span>
                    {active && <Check className="size-4 text-accent" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vertical spacious Security Actions */}
          <div>
            <div className="mb-2 px-1 text-[13px] font-semibold text-muted">安全操作</div>
            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {!lockCfg.webauthnCredId && bioAvailable && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBindBiometricOnly}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06] disabled:opacity-50"
                >
                  <Fingerprint className="size-4 text-accent" aria-hidden="true" />
                  <span className="flex-1">绑定本机指纹 / 面容</span>
                  <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                </button>
              )}
              {onLockNow && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseModal?.();
                    onLockNow();
                  }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06]"
                >
                  <Lock className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1">立即锁定</span>
                  <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setAction('change_pin')}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-fg transition active:bg-contrast/[0.06]"
              >
                <KeyRound className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">修改解锁码</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setAction('disable')}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-danger transition active:bg-contrast/[0.06]"
              >
                <ShieldOff className="size-4" aria-hidden="true" />
                <span className="flex-1">关闭应用锁</span>
                <ChevronRight className="size-4 text-faint" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Verify Identity to Disable Lock */}
      {action === 'disable' && (
        <form onSubmit={handleConfirmDisableWithPin} className="space-y-4">
          <div className="space-y-3 rounded-[18px] bg-raised p-4">
            <div className="text-[14px] font-semibold text-fg">验证当前身份以关闭应用锁</div>
            {lockCfg.webauthnCredId && (
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDisableWithBiometric}
                className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[14px] disabled:opacity-50"
              >
                <Fingerprint className="size-4" aria-hidden="true" />
                <span>使用指纹 / 面容验证并关闭</span>
              </button>
            )}
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={currentPinInput}
              onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="输入当前 4–6 位解锁码"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-danger"
            />
          </div>
          <div className="space-y-2.5">
            <button
              type="submit"
              disabled={busy || currentPinInput.length < 4}
              className="min-h-12 w-full rounded-full bg-[#FF453A] text-[15px] font-semibold text-white disabled:opacity-45"
            >
              {busy ? '验证中...' : '验证并关闭应用锁'}
            </button>
            <button
              type="button"
              onClick={resetInputs}
              className="min-h-12 w-full rounded-full bg-raised text-[15px] font-medium text-fg"
            >
              取消
            </button>
          </div>
        </form>
      )}

      {/* Verify Current PIN & Set New PIN */}
      {action === 'change_pin' && (
        <form onSubmit={handleConfirmChangePin} className="space-y-4">
          <div className="space-y-3 rounded-[18px] bg-raised p-4">
            <div className="text-[14px] font-semibold text-fg">修改解锁码</div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={currentPinInput}
              onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="输入当前解锁码"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-accent"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="输入新的 4–6 位解锁码"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-accent"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
              placeholder="再次输入新解锁码"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] font-semibold text-fg outline-none focus:ring-1 focus:ring-accent"
            />
          </div>
          <div className="space-y-2.5">
            <button
              type="submit"
              disabled={busy || currentPinInput.length < 4 || pinInput.length < 4}
              className="volt-btn min-h-12 w-full rounded-full text-[15px] disabled:opacity-45"
            >
              {busy ? '保存中...' : '保存新解锁码'}
            </button>
            <button
              type="button"
              onClick={resetInputs}
              className="min-h-12 w-full rounded-full bg-raised text-[15px] font-medium text-fg"
            >
              取消
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
