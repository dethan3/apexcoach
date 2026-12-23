import { BookOpen, ChevronRight, Fingerprint, Home, Lock, Moon, Sun, User } from 'lucide-react';
import type { AuthUser } from '../api';
import { InstallPwaButton } from '../components/InstallPwaButton';
import { WorkoutHeatmap } from '../components/WorkoutHeatmap';
import { getAppLockConfig } from '../local/applock';

interface Props {
  user: AuthUser;
  hasProfile: boolean | null;
  theme: 'dark' | 'light';
  onSetTheme: (theme: 'dark' | 'light') => void;
  onGoToProfile: () => void;
  onGoToWiki: () => void;
  onOpenAccountSettings: () => void;
  onLockNow?: () => void;
  onBackToLanding: () => void;
}

export function MeView({
  user,
  hasProfile,
  theme,
  onSetTheme,
  onGoToProfile,
  onGoToWiki,
  onOpenAccountSettings,
  onLockNow,
  onBackToLanding,
}: Props) {
  const initial = (user.display_name || user.username).slice(0, 1).toUpperCase();
  const lockEnabled = getAppLockConfig().enabled;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      {/* Clean Identity Header (tap to edit nickname/security, no redundant Settings button) */}
      <button
        type="button"
        onClick={onOpenAccountSettings}
        className="flex w-full items-center justify-between gap-4 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-4 text-left transition active:scale-[0.99] sm:apple-card sm:p-5"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-lg font-black text-black">
            {initial}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-black text-white">{user.display_name}</h2>
            <p className="mt-0.5 truncate text-xs text-neutral-400">
              本机离线存储 · 点此修改昵称
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
      </button>

      {/* Compact GitHub-style Workout Heatmap */}
      <WorkoutHeatmap userId={user.user_id} />

      {/* Group 1: Training & Knowledge */}
      <section className="space-y-1.5">
        <div className="px-2 text-[11px] font-bold text-neutral-500">训练与知识</div>
        <div className="divide-y divide-white/[0.06] overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.03] sm:apple-card">
          <button
            type="button"
            onClick={onGoToProfile}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#CCFF00]/15 text-[#CCFF00]">
                <User className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <span>训练档案</span>
                  {hasProfile === false && (
                    <span className="rounded-full bg-[#CCFF00]/15 px-2 py-0.5 text-[10px] font-bold text-[#CCFF00]">
                      未设置
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-neutral-400">目标、训练场地与每周练休安排</div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
          </button>

          <button
            type="button"
            onClick={onGoToWiki}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-400">
                <BookOpen className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">动作百科与手册</div>
                <div className="text-[11px] text-neutral-400">
                  232 张动作康复卡与 8 本专题知识手册
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
          </button>
        </div>
      </section>

      {/* Group 2: Preferences & Privacy */}
      <section className="space-y-1.5">
        <div className="px-2 text-[11px] font-bold text-neutral-500">偏好与安全</div>
        <div className="divide-y divide-white/[0.06] overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.03] sm:apple-card">
          {/* Inline Theme Switcher */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-neutral-200">
                {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </div>
              <div className="text-sm font-bold text-white">外观主题</div>
            </div>
            <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => onSetTheme('dark')}
                className={`rounded-full px-3 py-1 transition ${
                  theme === 'dark' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
                }`}
              >
                深色
              </button>
              <button
                type="button"
                onClick={() => onSetTheme('light')}
                className={`rounded-full px-3 py-1 transition ${
                  theme === 'light'
                    ? 'bg-[#CCFF00] text-black'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                浅色
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAccountSettings}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-neutral-200">
                <Fingerprint className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <span>安全锁与数据备份</span>
                  {lockEnabled && (
                    <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      已开启
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-neutral-400">
                  指纹/面容锁、导出 JSON 备份与迁移恢复
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
          </button>
        </div>
      </section>

      {/* Bottom Utility Actions */}
      <div className="space-y-2.5 pt-1">
        <InstallPwaButton variant="full" />
        {lockEnabled && onLockNow && (
          <button
            type="button"
            onClick={onLockNow}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] py-3 text-xs font-bold text-neutral-200 transition hover:bg-white/[0.07]"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>立即锁定应用</span>
          </button>
        )}
        <button
          type="button"
          onClick={onBackToLanding}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.02] py-3 text-xs font-semibold text-neutral-400 transition hover:bg-white/[0.06] hover:text-white"
        >
          <Home className="h-3.5 w-3.5" />
          <span>查看产品介绍页</span>
        </button>
      </div>
    </div>
  );
}
