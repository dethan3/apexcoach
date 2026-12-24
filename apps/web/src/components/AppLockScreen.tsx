import { useEffect, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import {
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

  async function tryBiometric() {
    if (!config.webauthnCredId) return;
    setVerifyingBio(true);
    setError(null);
    try {
      const ok = await verifyBiometricCredential(config.webauthnCredId);
      if (ok) onUnlocked();
    } catch {
      setError('生物识别未通过，请重试或输入 4 位解锁码');
    } finally {
      setVerifyingBio(false);
    }
  }

  useEffect(() => {
    if (config.webauthnCredId) {
      tryBiometric();
    }
  }, []);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config.pinHash) return;
    setError(null);
    const ok = await verifyPin(pin.trim(), config.pinHash);
    if (ok) {
      onUnlocked();
    } else {
      setError('解锁码不正确，请重试');
      setPin('');
    }
  }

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
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="输入 4 位备用解锁码"
            className="h-11 w-full rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-4 text-center text-base font-extrabold tracking-[0.35em] text-fg outline-none focus:border-accent"
          />
          {error && <div className="text-xs font-medium text-danger">{error}</div>}
          <button
            type="submit"
            disabled={pin.length < 4}
            className="w-full rounded-full border border-contrast/15 py-2.5 text-xs font-bold text-fg transition hover:bg-contrast/10 disabled:opacity-40"
          >
            使用解锁码进入
          </button>
        </form>
      </div>
    </div>
  );
}
