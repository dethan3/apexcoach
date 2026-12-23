import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Dumbbell,
  Home,
  KeyRound,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  WifiOff,
} from 'lucide-react';
import { api, setUnauthorizedHandler, type AuthUser } from './api';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { InstallPwaButton } from './components/InstallPwaButton';
import { showToast, ToastHost } from './components/Toast';
import { AuthModal } from './views/AuthView';
import { CoachView } from './views/CoachView';
import { LandingView } from './views/LandingView';
import { MeView } from './views/MeView';
import { PlansView } from './views/PlansView';
import { ProfileView } from './views/ProfileView';
import { ReviewsView } from './views/ReviewsView';
import { TodayView } from './views/TodayView';
import { WikiView } from './views/WikiView';

type GuestTab = 'home' | 'wiki';
type MemberTab = 'today' | 'plans' | 'coach' | 'reviews' | 'wiki' | 'profile' | 'me';

const GUEST_NAV_ITEMS: Array<{
  id: GuestTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'wiki', label: '百科', icon: BookOpen },
];

const BASE_MEMBER_NAV_ITEMS: Array<{
  id: Exclude<MemberTab, 'profile' | 'me'>;
  label: string;
  icon: typeof Dumbbell;
}> = [
  { id: 'today', label: '训练', icon: Dumbbell },
  { id: 'plans', label: '规划', icon: Calendar },
  { id: 'reviews', label: '进度', icon: TrendingUp },
  { id: 'wiki', label: '百科', icon: BookOpen },
];

const TAB_LABELS: Record<MemberTab, string> = {
  today: '训练',
  plans: '规划',
  coach: '私教',
  reviews: '进度',
  wiki: '百科',
  profile: '档案',
  me: '我的',
};

export function App() {
  const [guestTab, setGuestTab] = useState<GuestTab>('home');
  const [memberTab, setMemberTab] = useState<MemberTab>('today');
  const [prevMemberTab, setPrevMemberTab] = useState<MemberTab>('me');
  const [plansIntent, setPlansIntent] = useState<{
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
    nonce: number;
  }>({ nonce: 0 });
  const isPoppingHistoryRef = useRef(false);
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  const [inviteCodeRequired, setInviteCodeRequired] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('apexcoach_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('apexcoach_theme', theme);
    } catch {
      // ignore storage errors
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#F2F2F7' : '#000000');
    }
  }, [theme]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    if (accountMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      return () => document.removeEventListener('mousedown', handleOutsideClick);
    }
  }, [accountMenuOpen]);

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      setGuestTab('home');
      setAuthModalMode('login');
      setAuthModalOpen(true);
    });

    api
      .authMe()
      .then((res) => {
        setInviteCodeRequired(res.invite_code_required);
        setAuthUser(res.authenticated && res.user ? res.user : null);
      })
      .catch(() => {
        setAuthUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });

    api.getHealth().then(setHealth).catch(() => {});
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      setUnauthorizedHandler(null);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!authUser) {
      setHasProfile(null);
      return;
    }
    let cancelled = false;
    api
      .listProfiles()
      .then((res) => {
        if (!cancelled) {
          setHasProfile(res.profiles.length > 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasProfile(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authUser?.user_id]);

  // Scroll to top on tab switch & sync browser/mobile back-gesture history
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [memberTab, guestTab]);

  useEffect(() => {
    function handlePopState(e: PopStateEvent) {
      const st = e.state as { memberTab?: MemberTab; guestTab?: GuestTab } | null;
      if (!st) return;
      isPoppingHistoryRef.current = true;
      if (st.memberTab) setMemberTab(st.memberTab);
      if (st.guestTab) setGuestTab(st.guestTab);
      setTimeout(() => {
        isPoppingHistoryRef.current = false;
      }, 0);
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  function navigateMember(
    next: MemberTab,
    opts?: { plansSubTab?: 'training' | 'nutrition'; plansMacroMode?: 'training_day' | 'rest_day' },
  ) {
    if (opts?.plansSubTab || opts?.plansMacroMode) {
      setPlansIntent((p) => ({
        subTab: opts.plansSubTab,
        macroMode: opts.plansMacroMode,
        nonce: p.nonce + 1,
      }));
    }
    if (next !== memberTab) {
      if (next === 'profile' || next === 'wiki') {
        setPrevMemberTab(memberTab === 'profile' || memberTab === 'wiki' ? 'me' : memberTab);
      }
      if (!isPoppingHistoryRef.current) {
        try {
          window.history.pushState({ memberTab: next }, '');
        } catch {
          // ignore history errors
        }
      }
      setMemberTab(next);
    }
  }

  function navigateGuest(next: GuestTab) {
    if (next !== guestTab) {
      if (!isPoppingHistoryRef.current) {
        try {
          window.history.pushState({ guestTab: next }, '');
        } catch {
          // ignore history errors
        }
      }
      setGuestTab(next);
    }
  }

  function openAuth(mode: 'login' | 'register') {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }

  function requestLogout() {
    setAccountMenuOpen(false);
    setLogoutConfirmOpen(true);
  }

  async function handleConfirmLogout() {
    setLogoutConfirmOpen(false);
    try {
      await api.authLogout();
    } finally {
      setAuthUser(null);
      setGuestTab('home');
      setMemberTab('today');
      showToast('已退出登录', 'info');
    }
  }

  if (authChecking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-black text-white">
        <img
          src="/pwa-icon.svg?v=2"
          alt="ApexCoach"
          className="h-12 w-12 animate-pulse rounded-2xl"
        />
        <div className="mt-4 text-lg font-black italic tracking-tight">
          APEX<span className="text-[#CCFF00]">COACH</span>
        </div>
        <div className="mt-2 h-1 w-24 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-[#CCFF00]" />
        </div>
      </div>
    );
  }

  const avatarInitial = authUser
    ? (authUser.display_name || authUser.username).slice(0, 1).toUpperCase()
    : '';

  const llmEnabled = Boolean(health?.llm_configured);
  const memberNavItems: Array<{
    id: Exclude<MemberTab, 'profile' | 'me'>;
    label: string;
    icon: typeof Dumbbell;
  }> = llmEnabled
    ? [
        BASE_MEMBER_NAV_ITEMS[0]!,
        BASE_MEMBER_NAV_ITEMS[1]!,
        { id: 'coach', label: '私教', icon: Sparkles },
        BASE_MEMBER_NAV_ITEMS[2]!,
        BASE_MEMBER_NAV_ITEMS[3]!,
      ]
    : BASE_MEMBER_NAV_ITEMS;

  const mobileMemberNavItems: Array<{
    id: Exclude<MemberTab, 'profile' | 'wiki'>;
    label: string;
    icon: typeof Dumbbell;
  }> = llmEnabled
    ? [
        { id: 'today', label: '训练', icon: Dumbbell },
        { id: 'plans', label: '规划', icon: Calendar },
        { id: 'coach', label: '私教', icon: Sparkles },
        { id: 'reviews', label: '进度', icon: TrendingUp },
        { id: 'me', label: '我的', icon: User },
      ]
    : [
        { id: 'today', label: '训练', icon: Dumbbell },
        { id: 'plans', label: '规划', icon: Calendar },
        { id: 'reviews', label: '进度', icon: TrendingUp },
        { id: 'me', label: '我的', icon: User },
      ];

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-black/80 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => (authUser ? navigateMember('today') : navigateGuest('home'))}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <img src="/pwa-icon.svg?v=2" alt="ApexCoach" className="h-8 w-8 rounded-xl" />
            <div className="flex items-center gap-2 leading-none">
              <span className="text-lg font-black italic tracking-tight text-white">
                APEX<span className="text-[#CCFF00]">COACH</span>
              </span>
              {!online && (
                <span
                  title="当前离线"
                  className="inline-flex items-center gap-1 rounded-full bg-[#FF9F0A]/15 px-2 py-0.5 text-[10px] font-bold text-[#FF9F0A]"
                >
                  <WifiOff className="h-3 w-3" />
                  <span>离线</span>
                </span>
              )}
            </div>
          </button>

          {/* Desktop Pill Navigation */}
          <nav className="hidden items-center gap-1 rounded-full bg-[#1C1C1E] p-1 md:flex">
            {authUser
              ? memberNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = memberTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigateMember(item.id)}
                      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
                        active ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })
              : GUEST_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = guestTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigateGuest(item.id)}
                      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
                        active ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
          </nav>

          {/* Desktop Right Actions */}
          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
              aria-label="切换主题"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-neutral-300 transition hover:bg-white/15 hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {authUser ? (
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  aria-label="账号菜单"
                  title={authUser.display_name}
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-black transition ${
                    accountMenuOpen || memberTab === 'profile'
                      ? 'bg-[#CCFF00] text-black ring-2 ring-[#CCFF00]/40'
                      : 'bg-white/12 text-white hover:bg-white/20'
                  }`}
                >
                  {avatarInitial}
                </button>

                {accountMenuOpen && (
                  <div className="apple-card absolute right-0 mt-2 w-52 overflow-hidden p-1.5 shadow-2xl">
                    <div className="border-b border-white/[0.08] px-3 py-2.5">
                      <div className="truncate text-sm font-bold text-white">
                        {authUser.display_name}
                      </div>
                      <div className="truncate text-[11px] text-neutral-400">
                        @{authUser.username}
                      </div>
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigateMember('profile');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-200 transition hover:bg-white/[0.08]"
                      >
                        <User className="h-3.5 w-3.5 text-neutral-400" />
                        <span>训练档案</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setAccountSettingsOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-200 transition hover:bg-white/[0.08]"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-neutral-400" />
                        <span>账号与密码</span>
                      </button>
                      <InstallPwaButton variant="menu" />
                    </div>

                    <div className="border-t border-white/[0.08] pt-1">
                      <button
                        type="button"
                        onClick={requestLogout}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-400 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>退出登录</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button
                  onClick={() => openAuth('login')}
                  className="rounded-full bg-white/[0.08] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-white/15"
                >
                  登录
                </button>
                <button
                  onClick={() => openAuth('register')}
                  className="volt-btn rounded-full px-3.5 py-1.5 text-xs font-black"
                >
                  注册
                </button>
              </>
            )}
          </div>

          {/* Mobile Compact Actions */}
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="切换主题"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-neutral-200 transition active:scale-95"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl overflow-x-hidden px-4 py-6 pb-28 sm:px-6 md:py-8 md:pb-20">
        {authUser ? (
          <>
            {hasProfile === false && memberTab !== 'profile' && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CCFF00]/25 bg-[#CCFF00]/[0.06] px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs text-neutral-200 sm:text-sm">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#CCFF00]" />
                  <span>
                    <strong className="font-bold text-white">还没设置训练档案</strong>
                    <span className="ml-1.5 text-neutral-400">
                      花 1 分钟告诉我你的目标和器械，马上为你排课
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigateMember('profile')}
                  className="volt-btn inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-black transition active:scale-95"
                >
                  <span>去设置</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {memberTab === 'today' && (
              <TodayView
                userId={authUser.user_id}
                onGoToProfile={() => navigateMember('profile')}
                onGoToPlans={(opts) =>
                  navigateMember('plans', {
                    plansSubTab: opts?.subTab,
                    plansMacroMode: opts?.macroMode,
                  })
                }
              />
            )}
            {memberTab === 'plans' && (
              <PlansView
                userId={authUser.user_id}
                initialSubTab={plansIntent.subTab}
                initialMacroMode={plansIntent.macroMode}
                intentNonce={plansIntent.nonce}
                onGoToProfile={() => navigateMember('profile')}
              />
            )}
            {memberTab === 'coach' && llmEnabled && <CoachView userId={authUser.user_id} />}
            {memberTab === 'reviews' && <ReviewsView userId={authUser.user_id} />}
            {memberTab === 'wiki' && (
              <>
                <button
                  type="button"
                  onClick={() => navigateMember(prevMemberTab)}
                  className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-neutral-400 hover:text-white md:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回{TAB_LABELS[prevMemberTab]}</span>
                </button>
                <WikiView />
              </>
            )}
            {memberTab === 'profile' && (
              <>
                <button
                  type="button"
                  onClick={() => navigateMember(prevMemberTab)}
                  className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-neutral-400 hover:text-white md:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回{TAB_LABELS[prevMemberTab]}</span>
                </button>
                <ProfileView
                  userId={authUser.user_id}
                  defaultDisplayName={authUser.display_name}
                  onProfileReady={() => {
                    setHasProfile(true);
                    navigateMember('plans', { plansSubTab: 'training' });
                  }}
                />
              </>
            )}
            {memberTab === 'me' && (
              <MeView
                user={authUser}
                hasProfile={hasProfile}
                onGoToProfile={() => navigateMember('profile')}
                onGoToWiki={() => navigateMember('wiki')}
                onOpenAccountSettings={() => setAccountSettingsOpen(true)}
                onRequestLogout={requestLogout}
              />
            )}
          </>
        ) : (
          <>
            {guestTab === 'home' && (
              <LandingView
                stats={health?.stats}
                onLogin={() => openAuth('login')}
                onRegister={() => openAuth('register')}
                onExploreWiki={() => navigateGuest('wiki')}
              />
            )}
            {guestTab === 'wiki' && <WikiView />}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-black/85 backdrop-blur-2xl safe-pb md:hidden">
        {authUser ? (
          <div className={`grid px-2 pt-2 ${llmEnabled ? 'grid-cols-5' : 'grid-cols-4'}`}>
            {mobileMemberNavItems.map((item) => {
              const Icon = item.icon;
              const active =
                memberTab === item.id ||
                (item.id === 'me' && (memberTab === 'profile' || memberTab === 'wiki'));
              return (
                <button
                  key={item.id}
                  onClick={() => navigateMember(item.id)}
                  className={`flex flex-col items-center gap-1 py-1 transition active:scale-90 ${
                    active ? 'text-[#CCFF00]' : 'text-neutral-500'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.7]'}`} />
                  <span className="text-[10px] font-bold tracking-tight">{item.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-3 px-4 pt-2">
            {GUEST_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = guestTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateGuest(item.id)}
                  className={`flex flex-col items-center gap-1 py-1 transition active:scale-90 ${
                    active ? 'text-[#CCFF00]' : 'text-neutral-500'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.7]'}`} />
                  <span className="text-[10px] font-bold tracking-tight">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="flex flex-col items-center gap-1 py-1 text-neutral-500 transition active:scale-90 hover:text-white"
            >
              <User className="h-5 w-5 stroke-[1.7]" />
              <span className="text-[10px] font-bold tracking-tight">我的</span>
            </button>
          </div>
        )}
      </nav>

      {authUser && (
        <AccountSettingsModal
          open={accountSettingsOpen}
          user={authUser}
          onClose={() => setAccountSettingsOpen(false)}
          onUserUpdated={(updated) => setAuthUser(updated)}
        />
      )}

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        inviteCodeRequired={inviteCodeRequired}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setAuthUser(user);
          setMemberTab('today');
        }}
      />
      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="apple-card w-full max-w-xs p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-white">确认退出登录？</h3>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">
              已保存的课表与历史记录不会丢失；若当前训练页有尚未提交的组数，请先提交后再退出。
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="rounded-full border border-white/15 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="rounded-full bg-[#FA114F] py-2.5 text-xs font-bold text-white hover:opacity-90"
              >
                确认退出
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastHost />
    </div>
  );
}
