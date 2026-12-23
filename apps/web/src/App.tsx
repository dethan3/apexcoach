import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  Dumbbell,
  Fingerprint,
  Home,
  Lock,
  Moon,
  Sparkles,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { api, type AuthUser } from './api';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { AppLockScreen } from './components/AppLockScreen';
import { InstallPwaButton } from './components/InstallPwaButton';
import { ToastHost } from './components/Toast';
import { getAppLockConfig } from './local/applock';
import { CoachView } from './views/CoachView';
import { LandingView } from './views/LandingView';
import { MeView } from './views/MeView';
import { PlansView } from './views/PlansView';
import { ProfileView } from './views/ProfileView';
import { ReviewsView } from './views/ReviewsView';
import { SummaryView } from './views/SummaryView';
import { TodayView } from './views/TodayView';
import { WikiView } from './views/WikiView';

type GuestTab = 'home' | 'wiki';
type MemberTab = 'summary' | 'today' | 'plans' | 'coach' | 'reviews' | 'wiki' | 'profile' | 'me';

const GUEST_NAV_ITEMS: Array<{
  id: GuestTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'wiki', label: '百科', icon: BookOpen },
];

const BASE_MEMBER_NAV_ITEMS: Array<{
  id: Exclude<MemberTab, 'profile' | 'me' | 'reviews'>;
  label: string;
  icon: typeof Dumbbell;
}> = [
  { id: 'summary', label: '摘要', icon: Activity },
  { id: 'today', label: '训练', icon: Dumbbell },
  { id: 'plans', label: '规划', icon: Calendar },
  { id: 'wiki', label: '百科', icon: BookOpen },
];

export function App() {
  const [guestTab, setGuestTab] = useState<GuestTab>('home');
  const [memberTab, setMemberTab] = useState<MemberTab>('summary');
  const [prevMemberTab, setPrevMemberTab] = useState<MemberTab>('summary');
  const [plansIntent, setPlansIntent] = useState<{
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
    nonce: number;
  }>({ nonce: 0 });
  const [todayIntent, setTodayIntent] = useState<{
    overrideRest?: boolean;
    dayIndex?: number;
    nonce: number;
  }>({ nonce: 0 });
  const isPoppingHistoryRef = useRef(false);

  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [booting, setBooting] = useState(true);
  const [localUser, setLocalUser] = useState<AuthUser | null>(null);
  const [enteredApp, setEnteredApp] = useState<boolean>(false);
  const [locked, setLocked] = useState<boolean>(() => getAppLockConfig().enabled);
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [scrollMode, setScrollMode] = useState<'top' | 'compact' | 'hidden'>('top');
  const lastScrollYRef = useRef(0);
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
    Promise.all([api.authMe(), api.listProfiles(), api.getHealth().catch(() => null)])
      .then(([me, profRes, h]) => {
        setLocalUser(me.user);
        const profileExists = profRes.profiles.length > 0;
        setHasProfile(profileExists);
        // Profiled users automatically land straight in the training workspace;
        // unprofiled users start on the Landing page until they tap Quick Start.
        setEnteredApp(profileExists);
        if (h) setHealth(h);
      })
      .finally(() => {
        setBooting(false);
      });

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Scroll to top on tab switch & sync browser/mobile back-gesture history
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setScrollMode('top');
    lastScrollYRef.current = 0;
  }, [memberTab, guestTab, enteredApp]);

  // 3-stage iOS mobile header choreography:
  // top (<28px): large left title -> compact (28-160px): centered Liquid Glass title -> deep scroll down (>160px): auto-hide; scroll up restores compact
  useEffect(() => {
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const y = window.scrollY;
        const prev = lastScrollYRef.current;
        lastScrollYRef.current = y;
        if (y < 28) {
          setScrollMode('top');
        } else if (y > 160 && y > prev + 4) {
          setScrollMode('hidden');
        } else if (y < prev - 4 || y <= 160) {
          setScrollMode('compact');
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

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

  function enterApp(initialTab: MemberTab = 'summary') {
    setEnteredApp(true);
    setMemberTab(initialTab);
  }

  function backToLanding() {
    setAccountMenuOpen(false);
    setEnteredApp(false);
    setGuestTab('home');
  }

  function navigateMember(
    next: MemberTab,
    opts?: {
      plansSubTab?: 'training' | 'nutrition';
      plansMacroMode?: 'training_day' | 'rest_day';
      todayOverrideRest?: boolean;
      todayDayIndex?: number;
    },
  ) {
    if (opts?.plansSubTab || opts?.plansMacroMode) {
      setPlansIntent((p) => ({
        subTab: opts.plansSubTab,
        macroMode: opts.plansMacroMode,
        nonce: p.nonce + 1,
      }));
    }
    if (opts?.todayOverrideRest || opts?.todayDayIndex !== undefined) {
      setTodayIntent((p) => ({
        overrideRest: opts.todayOverrideRest,
        dayIndex: opts.todayDayIndex,
        nonce: p.nonce + 1,
      }));
    }
    if (next !== memberTab) {
      const isSub = (t: MemberTab) =>
        t === 'me' || t === 'profile' || t === 'wiki' || t === 'reviews';
      if (next === 'me' || next === 'reviews') {
        setPrevMemberTab(isSub(memberTab) ? 'summary' : memberTab);
      } else if (next === 'profile' || next === 'wiki') {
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

  if (booting) {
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

  const lockCfg = getAppLockConfig();
  if (locked && lockCfg.enabled) {
    return <AppLockScreen config={lockCfg} onUnlocked={() => setLocked(false)} />;
  }

  const isActiveWorkspace = enteredApp && localUser != null;
  const isMobileSubpage =
    isActiveWorkspace &&
    (memberTab === 'me' ||
      memberTab === 'profile' ||
      memberTab === 'wiki' ||
      memberTab === 'reviews');
  const avatarInitial = localUser
    ? (localUser.display_name || localUser.username).slice(0, 1).toUpperCase()
    : 'A';

  const llmEnabled = Boolean(health?.llm_configured);
  const memberNavItems: Array<{
    id: Exclude<MemberTab, 'profile' | 'me' | 'reviews'>;
    label: string;
    icon: typeof Dumbbell;
  }> = llmEnabled
    ? [
        BASE_MEMBER_NAV_ITEMS[0]!,
        BASE_MEMBER_NAV_ITEMS[1]!,
        BASE_MEMBER_NAV_ITEMS[2]!,
        { id: 'coach', label: '私教', icon: Sparkles },
        BASE_MEMBER_NAV_ITEMS[3]!,
      ]
    : BASE_MEMBER_NAV_ITEMS;

  // Apple Health / Fitness style: 3 core bottom tabs (Summary | Workout | Plan), Me in top-right avatar
  const mobileMemberNavItems: Array<{
    id: Exclude<MemberTab, 'profile' | 'wiki' | 'me' | 'reviews'>;
    label: string;
    icon: typeof Dumbbell;
  }> = llmEnabled
    ? [
        { id: 'summary', label: '摘要', icon: Activity },
        { id: 'today', label: '训练', icon: Dumbbell },
        { id: 'plans', label: '规划', icon: Calendar },
        { id: 'coach', label: '私教', icon: Sparkles },
      ]
    : [
        { id: 'summary', label: '摘要', icon: Activity },
        { id: 'today', label: '训练', icon: Dumbbell },
        { id: 'plans', label: '规划', icon: Calendar },
      ];

  const mobilePageTitle =
    memberTab === 'summary'
      ? '摘要'
      : memberTab === 'today'
        ? '训练'
        : memberTab === 'plans'
          ? '规划'
          : memberTab === 'coach'
            ? '私教'
            : memberTab === 'reviews'
              ? '历史与复盘'
              : memberTab === 'me'
                ? '我的'
                : memberTab === 'profile'
                  ? '训练档案'
                  : '动作百科';

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Top Bar: iPhone Dynamic Island safe-pt + iOS Collapsing/Auto-Hide Header on mobile + Liquid Glass on desktop */}
      <header
        className={`safe-pt sticky top-0 z-30 transition-all duration-300 ease-out md:translate-y-0 md:opacity-100 ${
          isActiveWorkspace && !isMobileSubpage
            ? scrollMode === 'hidden'
              ? '-translate-y-full opacity-0 md:liquid-glass-header'
              : scrollMode === 'compact'
                ? 'liquid-glass-header'
                : 'border-b border-transparent bg-transparent md:liquid-glass-header'
            : 'liquid-glass-header'
        }`}
      >
        {/* Mobile Native Subpage Nav Bar (Me / Profile / Wiki) */}
        {isMobileSubpage && (
          <div className="flex h-12 items-center justify-between px-2 pt-0.5 md:hidden">
            <button
              type="button"
              onClick={() => navigateMember(prevMemberTab)}
              aria-label="返回"
              className="flex h-10 w-10 items-center justify-center rounded-full text-white transition active:scale-90 active:bg-white/10"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <div className="text-[15px] font-extrabold tracking-tight text-white">
              {mobilePageTitle}
            </div>
            <div className="h-10 w-10" />
          </div>
        )}

        {/* Mobile Native Main Workspace Header (Large Left Title -> Centered Title -> Auto-Hide + Top-Right Avatar) */}
        {isActiveWorkspace && !isMobileSubpage && (
          <div className="relative flex h-14 items-center justify-between px-4 md:hidden">
            {/* Stage 1: Large Left Title at scroll top */}
            <div
              className={`flex items-center gap-2 transition-all duration-200 ${
                scrollMode === 'top'
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none -translate-y-1 opacity-0'
              }`}
            >
              <h1 className="text-2xl font-black tracking-tight text-white">{mobilePageTitle}</h1>
              {!online && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  <WifiOff className="h-3 w-3" />
                  <span>离线</span>
                </span>
              )}
            </div>

            {/* Stage 2: Compact Centered Title on scroll */}
            <div
              className={`pointer-events-none absolute inset-x-14 text-center text-[15px] font-extrabold tracking-tight text-white transition-all duration-200 ${
                scrollMode === 'compact'
                  ? 'translate-y-0 opacity-100'
                  : 'translate-y-1.5 opacity-0'
              }`}
            >
              {mobilePageTitle}
            </div>

            {/* Top-Right Profile Avatar (Apple Fitness / Health style) */}
            <button
              type="button"
              onClick={() => navigateMember('me')}
              aria-label="个人中心"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-xs font-black text-black shadow-md shadow-[#CCFF00]/20 transition active:scale-90"
            >
              {avatarInitial}
            </button>
          </div>
        )}

        {/* Desktop Header + Mobile Guest Landing Header */}
        <div
          className={`mx-auto max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6 ${
            isActiveWorkspace ? 'hidden md:flex' : 'flex'
          }`}
        >
          <button
            type="button"
            onClick={() => (isActiveWorkspace ? navigateMember('summary') : navigateGuest('home'))}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <img src="/pwa-icon.svg?v=2" alt="ApexCoach" className="h-8 w-8 rounded-xl" />
            <div className="flex items-center gap-2 leading-none">
              <span className="text-lg font-black italic tracking-tight text-white">
                APEX<span className="text-[#CCFF00]">COACH</span>
              </span>
              {!online && (
                <span
                  title="当前离线（本地数据仍可正常使用）"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400"
                >
                  <WifiOff className="h-3 w-3" />
                  <span>离线可用</span>
                </span>
              )}
            </div>
          </button>

          {/* Desktop Pill Navigation */}
          <nav className="hidden items-center gap-1 rounded-full bg-[#1C1C1E] p-1 md:flex">
            {isActiveWorkspace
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
            {isActiveWorkspace && localUser ? (
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  aria-label="个人菜单"
                  title={localUser.display_name}
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-black transition ${
                    accountMenuOpen || memberTab === 'profile'
                      ? 'bg-[#CCFF00] text-black ring-2 ring-[#CCFF00]/40'
                      : 'bg-white/12 text-white hover:bg-white/20'
                  }`}
                >
                  {avatarInitial}
                </button>

                {accountMenuOpen && (
                  <div className="apple-card absolute right-0 mt-2 w-56 overflow-hidden p-1.5 shadow-2xl">
                    <div className="border-b border-white/[0.08] px-3 py-2.5">
                      <div className="truncate text-sm font-bold text-white">
                        {localUser.display_name}
                      </div>
                      <div className="truncate text-[11px] text-neutral-400">
                        本机离线存储 · 隐私保护
                      </div>
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigateMember('me');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-200 transition hover:bg-white/[0.08]"
                      >
                        <Activity className="h-3.5 w-3.5 text-neutral-400" />
                        <span>个人中心与训练足迹</span>
                      </button>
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
                        <Fingerprint className="h-3.5 w-3.5 text-neutral-400" />
                        <span>安全锁与数据备份</span>
                      </button>
                      <InstallPwaButton variant="menu" />
                    </div>

                    <div className="border-t border-white/[0.08] pt-1">
                      {lockCfg.enabled && (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setLocked(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-300 transition hover:bg-white/[0.08] hover:text-white"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>立即锁定</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={backToLanding}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-400 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        <Home className="h-3.5 w-3.5" />
                        <span>查看介绍页</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => enterApp(hasProfile ? 'summary' : 'profile')}
                className="volt-btn rounded-full px-4 py-1.5 text-xs font-black"
              >
                {hasProfile ? '进入应用' : '快速开始'}
              </button>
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
      <main
        key={isActiveWorkspace ? `m-${memberTab}` : `g-${guestTab}`}
        className={`page-enter mx-auto max-w-5xl overflow-x-hidden px-4 sm:px-6 md:py-8 md:pb-20 ${
          isMobileSubpage ? 'py-4 pb-12' : 'py-5 pb-32'
        }`}
      >
        {isActiveWorkspace && localUser ? (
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
            {memberTab === 'summary' && (
              <SummaryView
                userId={localUser.user_id}
                onStartWorkout={(opts) =>
                  navigateMember('today', {
                    todayOverrideRest: opts?.overrideRest,
                    todayDayIndex: opts?.dayIndex,
                  })
                }
                onGoToPlans={(opts) =>
                  navigateMember('plans', {
                    plansSubTab: opts?.subTab,
                    plansMacroMode: opts?.macroMode,
                  })
                }
                onGoToReviews={() => navigateMember('reviews')}
                onGoToProfile={() => navigateMember('profile')}
              />
            )}
            {memberTab === 'today' && (
              <TodayView
                userId={localUser.user_id}
                intent={todayIntent}
                onGoToProfile={() => navigateMember('profile')}
                onGoToSummary={() => navigateMember('summary')}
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
                userId={localUser.user_id}
                initialSubTab={plansIntent.subTab}
                initialMacroMode={plansIntent.macroMode}
                intentNonce={plansIntent.nonce}
                onGoToProfile={() => navigateMember('profile')}
              />
            )}
            {memberTab === 'coach' && llmEnabled && <CoachView userId={localUser.user_id} />}
            {memberTab === 'reviews' && <ReviewsView userId={localUser.user_id} />}
            {memberTab === 'wiki' && <WikiView />}
            {memberTab === 'profile' && (
              <ProfileView
                userId={localUser.user_id}
                defaultDisplayName={localUser.display_name}
                onProfileReady={() => {
                  setHasProfile(true);
                  api.authMe().then((me) => setLocalUser(me.user)).catch(() => {});
                  navigateMember('plans', { plansSubTab: 'training' });
                }}
              />
            )}
            {memberTab === 'me' && (
              <MeView
                user={localUser}
                hasProfile={hasProfile}
                theme={theme}
                onSetTheme={(t) => setTheme(t)}
                onGoToProfile={() => navigateMember('profile')}
                onGoToWiki={() => navigateMember('wiki')}
                onOpenAccountSettings={() => setAccountSettingsOpen(true)}
                onLockNow={() => setLocked(true)}
                onBackToLanding={backToLanding}
              />
            )}
          </>
        ) : (
          <>
            {guestTab === 'home' && (
              <LandingView
                stats={health?.stats}
                onStart={() => enterApp(hasProfile ? 'summary' : 'profile')}
                onExploreWiki={() => navigateGuest('wiki')}
              />
            )}
            {guestTab === 'wiki' && <WikiView />}
          </>
        )}
      </main>

      {/* Mobile Floating Liquid Glass Dock (Compact, neutral translucent glass, hidden on pushed subpages) */}
      {!isMobileSubpage && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-6 safe-pb-dock md:hidden">
          <nav className="liquid-glass-dock pointer-events-auto w-full max-w-[256px] rounded-full p-1">
            {isActiveWorkspace ? (
              <div className={`grid gap-0.5 ${llmEnabled ? 'grid-cols-4' : 'grid-cols-3'}`}>
                {mobileMemberNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = memberTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigateMember(item.id)}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 transition-all duration-200 active:scale-90 ${
                        active
                          ? 'liquid-glass-pill text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Icon className={`h-[17px] w-[17px] ${active ? 'stroke-[2.3]' : 'stroke-[1.7]'}`} />
                      <span className="text-[10px] font-bold tracking-tight">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-0.5">
                {GUEST_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = guestTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigateGuest(item.id)}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 transition-all duration-200 active:scale-90 ${
                        active
                          ? 'liquid-glass-pill text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Icon className={`h-[17px] w-[17px] ${active ? 'stroke-[2.3]' : 'stroke-[1.7]'}`} />
                      <span className="text-[10px] font-bold tracking-tight">{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => enterApp(hasProfile ? 'summary' : 'profile')}
                  className="flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-neutral-400 transition-all duration-200 active:scale-90 hover:text-white"
                >
                  <User className="h-[17px] w-[17px] stroke-[1.7]" />
                  <span className="text-[10px] font-bold tracking-tight">我的</span>
                </button>
              </div>
            )}
          </nav>
        </div>
      )}

      {localUser && (
        <AccountSettingsModal
          open={accountSettingsOpen}
          user={localUser}
          onClose={() => setAccountSettingsOpen(false)}
          onUserUpdated={(updated) => setLocalUser(updated)}
          onLockNow={() => setLocked(true)}
          onDataRestored={() => window.location.reload()}
        />
      )}

      <ToastHost />
    </div>
  );
}
