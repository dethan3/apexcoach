import { useEffect, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import {
  clearFailedPinAttempts,
  getLockoutState,
  hashPin,
  isLegacyPinHash,
  recordFailedPinAttempt,
  saveAppLockConfig,
  type AppLockConfig,
  verifyBiometricCredential,
  verifyPin,
} from '../local/applock';

interface Props {
  config: AppLockConfig;
  onUnlocked: () => void;
}

export function AppLockScreen({ config, onUnlocked }: Props) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifyingBio, setVerifyingBio] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [cooldownSec, setCooldownSec] = useState<number>(() => getLockoutState().remainingSec);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = getLockoutState().remainingSec;
      setCooldownSec(remaining);
      if (remaining <= 0) setError(null);
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function tryBiometric() {
    if (!config.webauthnCredId) return;
    setVerifyingBio(true);
    setError(null);
    try {
      const ok = await verifyBiometricCredential(config.webauthnCredId);
      if (ok) {
        clearFailedPinAttempts();
        onUnlocked();
      }
    } catch {
      setError('生物识别未通过，请重试或输入解锁码');
    } finally {
      setVerifyingBio(false);
    }
  }

  useEffect(() => {
    if (config.webauthnCredId) {
      void tryBiometric();
    }
  }, []);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config.pinHash || verifyingPin) return;
    const currentLockout = getLockoutState();
    if (currentLockout.remainingSec > 0) {
      setCooldownSec(currentLockout.remainingSec);
      return;
    }

    setError(null);
    setVerifyingPin(true);
    try {
      const trimmed = pin.trim();
      const ok = await verifyPin(trimmed, config.pinHash);
      if (ok) {
        clearFailedPinAttempts();
        // Transparently upgrade legacy unsalted hash to salted PBKDF2
        if (isLegacyPinHash(config.pinHash)) {
          const upgraded = await hashPin(trimmed);
          saveAppLockConfig({ ...config, pinHash: upgraded });
        }
        onUnlocked();
      } else {
        const next = recordFailedPinAttempt();
        setPin('');
        if (next.remainingSec > 0) {
          setCooldownSec(next.remainingSec);
          setError(`连续输错多次，请 ${next.remainingSec} 秒后再试`);
        } else {
          setError(`解锁码不正确（还可尝试 ${Math.max(1, 5 - next.failedAttempts)} 次）`);
        }
      }
    } finally {
      setVerifyingPin(false);
    }
  }

  const isLockedOut = cooldownSec > 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-canvas px-6 text-fg">
      <div className="apple-card w-full max-w-xs space-y-5 p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#CCFF00]/15 text-accent">
          {config.webauthnCredId ? (
            <Fingerprint className="h-7 w-7" />
          ) : (
            <Lock className="h-6 w-6" />
          )}
        </div>
        <div>
          <h2 className="text-lg font-black text-fg">ApexCoach 已锁定</h2>
          <p className="mt-1 text-xs text-muted">验证身份后继续查看你的训练与身体数据</p>
        </div>

        {config.webauthnCredId && (
          <button
            type="button"
            disabled={verifyingBio}
            onClick={tryBiometric}
            className="volt-btn flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-black disabled:opacity-50"
          >
            <Fingerprint className="h-4 w-4" />
            <span>{verifyingBio ? '正在验证...' : '指纹 / 面容解锁'}</span>
          </button>
        )}

        <form onSubmit={handlePinSubmit} className="space-y-3 pt-1">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            disabled={isLockedOut || verifyingPin}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="输入 4–6 位解锁码"
            className="h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-center text-base font-extrabold tracking-[0.35em] text-fg outline-none focus:border-accent disabled:opacity-50"
          />
          {isLockedOut ? (
            <div className="text-xs font-medium text-warning tabular-nums">
              连续输错多次，请 {cooldownSec} 秒后再试
            </div>
          ) : (
            error && <div className="text-xs font-medium text-danger">{error}</div>
          )}
          <button
            type="submit"
            disabled={pin.length < 4 || isLockedOut || verifyingPin}
            className="w-full rounded-full border border-contrast/15 py-2.5 text-xs font-bold text-fg transition hover:bg-contrast/10 disabled:opacity-40"
          >
            {verifyingPin ? '正在验证...' : '使用解锁码进入'}
          </button>
        </form>
      </div>
    </div>
  );
}
