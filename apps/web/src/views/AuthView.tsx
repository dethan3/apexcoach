import { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { api, type AuthUser } from '../api';

interface Props {
  open: boolean;
  initialMode?: 'login' | 'register';
  inviteCodeRequired: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  inviteCodeRequired,
  onClose,
  onAuthenticated,
}: Props) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
    }
  }, [open, initialMode]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await api.authLogin({ username: username.trim(), password });
        onAuthenticated(res.user);
      } else {
        const res = await api.authRegister({
          username: username.trim(),
          password,
          display_name: displayName.trim() || username.trim(),
          invite_code: inviteCode.trim() || undefined,
        });
        onAuthenticated(res.user);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="nike-hero relative w-full max-w-md p-6 sm:p-7"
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

        <div className="mb-5">
          <div className="text-xl font-black italic tracking-tight text-white">
            APEX<span className="text-[#CCFF00]">COACH</span>
          </div>
          <p className="mt-1 text-xs text-neutral-400">
            {mode === 'login' ? '登录以同步你的训练计划与数据' : '创建账号，开启个性化训练与复盘'}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-full bg-black/60 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-full py-2 text-xs font-bold transition ${
              mode === 'login' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-full py-2 text-xs font-bold transition ${
              mode === 'register' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
            }`}
          >
            注册
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-400">用户名</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="字母或数字"
              className="h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-medium text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-[#CCFF00]"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-neutral-400">昵称</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="怎么称呼你"
                className="h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-medium text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-[#CCFF00]"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-neutral-400">密码</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 6 位"
              className="h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-medium text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-[#CCFF00]"
            />
          </div>

          {mode === 'register' && inviteCodeRequired && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-neutral-400">
                <KeyRound className="h-3.5 w-3.5 text-[#CCFF00]" />
                <span>邀请码</span>
              </label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="输入邀请码"
                className="h-11 w-full rounded-2xl bg-[#2C2C2E] px-4 text-sm font-medium text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-[#CCFF00]"
              />
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-[#FA114F]/30 bg-[#FA114F]/10 px-4 py-2.5 text-xs font-medium text-[#FA114F]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="volt-btn mt-1 h-11 w-full rounded-full text-sm font-black disabled:opacity-50"
          >
            {submitting
              ? mode === 'login'
                ? '登录中...'
                : '注册中...'
              : mode === 'login'
                ? '登录'
                : '注册'}
          </button>
        </form>
      </div>
    </div>
  );
}
