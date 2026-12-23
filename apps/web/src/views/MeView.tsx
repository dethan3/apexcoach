import { BookOpen, ChevronRight, KeyRound, LogOut, User } from 'lucide-react';
import type { AuthUser } from '../api';
import { InstallPwaButton } from '../components/InstallPwaButton';

interface Props {
  user: AuthUser;
  hasProfile: boolean | null;
  onGoToProfile: () => void;
  onGoToWiki: () => void;
  onOpenAccountSettings: () => void;
  onRequestLogout: () => void;
}

export function MeView({
  user,
  hasProfile,
  onGoToProfile,
  onGoToWiki,
  onOpenAccountSettings,
  onRequestLogout,
}: Props) {
  const initial = (user.display_name || user.username).slice(0, 1).toUpperCase();

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* User Identity Card */}
      <section className="apple-card flex items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-base font-black text-black">
            {initial}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-black text-white">{user.display_name}</h2>
            <p className="truncate text-xs text-neutral-400">@{user.username}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAccountSettings}
          className="shrink-0 rounded-full border border-white/12 px-3.5 py-1.5 text-xs font-bold text-neutral-200 transition hover:bg-white/10"
        >
          编辑资料
        </button>
      </section>

      {/* Main Feature Rows */}
      <section className="apple-card divide-y divide-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={onGoToProfile}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.04]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#CCFF00]/12 text-[#CCFF00]">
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
              <div className="mt-0.5 text-xs text-neutral-400">
                目标、训练场地、每周练休安排
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
        </button>

        <button
          type="button"
          onClick={onGoToWiki}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.04]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/12 text-emerald-400">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">动作百科与手册</div>
              <div className="mt-0.5 text-xs text-neutral-400">
                动作要领、痛感排障与 8 本专题知识手册
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
        </button>

        <button
          type="button"
          onClick={onOpenAccountSettings}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.04]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-neutral-300">
              <KeyRound className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">账号与密码</div>
              <div className="mt-0.5 text-xs text-neutral-400">修改显示昵称与登录密码</div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-500" />
        </button>
      </section>

      {/* PWA Install & Logout */}
      <div className="space-y-2.5 pt-1">
        <InstallPwaButton variant="full" />
        <button
          type="button"
          onClick={onRequestLogout}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] py-3 text-xs font-bold text-neutral-400 transition hover:bg-white/[0.07] hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出登录</span>
        </button>
      </div>
    </div>
  );
}
