import { useEffect, useState } from 'react';
import { Check, Lock, User, X } from 'lucide-react';
import { api, type AuthUser } from '../api';
import { showToast } from './Toast';

interface Props {
  open: boolean;
  user: AuthUser;
  onClose: () => void;
  onUserUpdated?: (user: AuthUser) => void;
}

export function AccountSettingsModal({ open, user, onClose, onUserUpdated }: Props) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [savingName, setSavingName] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (open) {
      setDisplayName(user.display_name);
      setError(null);
      setSuccess(false);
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    if (newPassword.length < 6) {
      setError('新密码至少需要 6 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }
    setSaving(true);
    try {
      await api.authChangePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '修改失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="apple-card relative w-full max-w-md p-6 shadow-2xl"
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

        <h2 className="text-lg font-extrabold text-white">账号与安全</h2>
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-sm font-black text-black">
            {(displayName || user.username).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-white">{user.display_name}</div>
            <div className="truncate text-xs text-neutral-400">@{user.username}</div>
          </div>
        </div>

        <form onSubmit={handleSaveDisplayName} className="mt-5 space-y-2.5">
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
              placeholder="输入新昵称"
              className="h-11 flex-1 rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none focus:border-[#CCFF00]"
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-3 border-t border-white/[0.08] pt-5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-300">
            <Lock className="h-3.5 w-3.5 text-neutral-400" />
            <span>修改密码</span>
          </div>

          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="当前密码"
            className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none focus:border-[#CCFF00]"
          />
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="新密码（至少 6 位）"
            className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none focus:border-[#CCFF00]"
          />
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="确认新密码"
            className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none focus:border-[#CCFF00]"
          />

          {error && (
            <div className="rounded-xl border border-[#FA114F]/30 bg-[#FA114F]/10 px-3.5 py-2 text-xs text-[#FA114F]">
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#CCFF00]/30 bg-[#CCFF00]/10 px-3.5 py-2 text-xs font-semibold text-[#CCFF00]">
              <Check className="h-3.5 w-3.5" />
              <span>密码已更新</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="volt-btn mt-1 h-11 w-full rounded-full text-sm font-black disabled:opacity-50"
          >
            {saving ? '保存中...' : '更新密码'}
          </button>
        </form>
      </div>
    </div>
  );
}
