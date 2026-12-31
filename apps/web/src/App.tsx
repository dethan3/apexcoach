import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  ChevronLeft,
  Dumbbell,
  Home,
  UserRound,
  WifiOff,
} from 'lucide-react';
import { api, type AuthUser } from './api';
import type { ThemePreference } from './components/AccountSettingsModal';
import { AppLockScreen } from './components/AppLockScreen';
import { FloatingVideoPlayer } from './components/FloatingVideoPlayer';
import { ToastHost } from './components/Toast';
import { WorkoutRestDock } from './components/WorkoutRestTimer';
import { useRestTimer } from './hooks/useRestTimer';
import { getAppLockConfig } from './local/applock';
import { SummaryView } from './views/SummaryView';
import { TodayView } from './views/TodayView';

const AccountSettingsModal = lazy(() =>
  import('./components/AccountSettingsModal').then((m) => ({ default: m.AccountSettingsModal })),
);
const ProfileCreationSheet = lazy(() =>
  import('./components/ProfileCreationSheet').then((m) => ({ default: m.ProfileCreationSheet })),
);
const FatLossChallengeView = lazy(() =>
  import('./views/FatLossChallengeView').then((m) => ({ default: m.FatLossChallengeView })),
);
const LandingView = lazy(() =>
  import('./views/LandingView').then((m) => ({ default: m.LandingView })),
);
const MorningLogView = lazy(() =>
  import('./views/MorningLogView').then((m) => ({ default: m.MorningLogView })),
);
const PlansView = lazy(() =>
  import('./views/PlansView').then((m) => ({ default: m.PlansView })),
);
const ProfileView = lazy(() =>
  import('./views/ProfileView').then((m) => ({ default: m.ProfileView })),
);
const ReviewsView = lazy(() =>
  import('./views/ReviewsView').then((m) => ({ default: m.ReviewsView })),
);
const WikiView = lazy(() =>
  import('./views/WikiView').then((m) => ({ default: m.WikiView })),
);

function ViewFallback() {
  return (
    <div className="space-y-4">
      <div className="h-36 animate-pulse rounded-[28px] bg-raised" />
      <div className="h-48 animate-pulse rounded-[24px] bg-raised" />
    </div>
  );
}

const PAGE_TITLES = {
  summary: '摘要',
  today: '训练',
  plans: '规划',
  reviews: '历史与复盘',
  morning: '晨起记录',
  wiki: '动作百科',
  profile: '训练档案',
  settings: '个人中心',
  challenge: '年前减脂大作战',
};

type Page = keyof typeof PAGE_TITLES;
type MainTab = 'summary' | 'today' | 'plans';
type AppRoute = { page: Page; depth: number; backgroundTab?: MainTab; preserveWorkout?: true; challengeSignup?: true };

const MAIN_TABS: Array<{ id: MainTab; icon: typeof Dumbbell }> = [
  { id: 'summary', icon: Activity },
  { id: 'today', icon: Dumbbell },
  { id: 'plans', icon: Calendar },
];

const INTRO_COMPLETED_KEY = 'apexcoach_intro_completed';

function isMainTab(page: Page): page is MainTab {
  return MAIN_TABS.some((tab) => tab.id === page);
}

function canOpenPage(page: Page, hasProfile: boolean): boolean {
  return hasProfile || page === 'profile' || page === 'settings' || page === 'challenge' || isMainTab(page);
}

function getContentPage(route: AppRoute): Page {
  return route.backgroundTab ?? route.page;
}

function readRoute(state: unknown, hasProfile: boolean): AppRoute {
  const route = (state as { apexCoach?: AppRoute } | null)?.apexCoach;
  if (
    route &&
    Object.hasOwn(PAGE_TITLES, route.page) &&
    canOpenPage(route.page, hasProfile) &&
    Number.isSafeInteger(route.depth) &&
    route.depth >= 0
  ) {
    if (route.page === 'settings' || (route.page === 'profile' && !hasProfile)) {
      if (route.depth === 0) return { page: 'summary', depth: 0 };
      const tab = route.backgroundTab;
      return { ...route, backgroundTab: tab && isMainTab(tab) ? tab : 'summary' };
    }
    if (route.page === 'profile' && route.backgroundTab) return { page: 'summary', depth: 0 };
    return route;
  }
  return { page: 'summary', depth: 0 };
}

export function App() {
  const [route, setRoute] = useState<AppRoute>({ page: 'summary', depth: 0 });
  const routeRef = useRef(route);
  const [hasProfile, setHasProfile] = useState(false);
  const [trainingDataRevision, setTrainingDataRevision] = useState(0);
  const hasProfileRef = useRef(false);
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return localStorage.getItem(INTRO_COMPLETED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const pendingRootRef = useRef<MainTab | null>(null);
  const scrollPositions = useRef<Partial<Record<Page, number>>>({});
  const [plansIntent, setPlansIntent] = useState<{
    subTab?: 'training' | 'nutrition';
    macroMode?: 'training_day' | 'rest_day';
    planId?: string;
    nonce: number;
  }>({ nonce: 0 });
  const [todayIntent, setTodayIntent] = useState<{
    overrideRest?: boolean;
    dayIndex?: number;
    planId?: string;
    nonce: number;
  }>({ nonce: 0 });
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [booting, setBooting] = useState(true);
  const [localUser, setLocalUser] = useState<AuthUser | null>(null);
  const [locked, setLocked] = useState<boolean>(() => getAppLockConfig().enabled);
  const restTimer = useRestTimer(localUser?.user_id);
  const hiddenAtRef = useRef<number | null>(null);
  const [scrollMode, setScrollMode] = useState<'top' | 'compact' | 'hidden'>('top');
  const lastScrollYRef = useRef(0);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    try {
      const stored = localStorage.getItem('apexcoach_theme');
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      // Use the system appearance when storage is unavailable.
    }
    return 'system';
  });

  useEffect(() => {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const meta = document.querySelector('meta[name="theme-color"]');
    function applyTheme() {
      const appearance = theme === 'system' ? (colorScheme.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = appearance;
      meta?.setAttribute('content', appearance === 'light' ? '#F2F2F7' : '#000000');
    }
    applyTheme();

    try {
      localStorage.setItem('apexcoach_theme', theme);
    } catch {
      // The theme still applies in this session.
    }
    if (theme === 'system') {
      colorScheme.addEventListener('change', applyTheme);
      return () => colorScheme.removeEventListener('change', applyTheme);
    }
  }, [theme]);

  function showRoute(next: AppRoute) {
    scrollPositions.current[getContentPage(routeRef.current)] = window.scrollY;
    routeRef.current = next;
    setRoute(next);
  }

  function writeRoute(next: AppRoute, mode: 'push' | 'replace') {
    const state = { apexCoach: next };
    if (mode === 'push') window.history.pushState(state, '');
    else window.history.replaceState(state, '');
    showRoute(next);
  }

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';

    function handlePopState(event: PopStateEvent) {
      const pendingRoot = pendingRootRef.current;
      if (pendingRoot) {
        pendingRootRef.current = null;
        writeRoute({ page: pendingRoot, depth: 0 }, 'replace');
        return;
      }
      showRoute(readRoute(event.state, hasProfileRef.current));
    }

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useEffect(() => {
    Promise.all([api.authMe(), api.listProfiles()])
      .then(([me, profRes]) => {
        setLocalUser(me.user);
        hasProfileRef.current = profRes.profiles.some((profile) => profile.user_id === me.user.user_id);
        setHasProfile(hasProfileRef.current);
        writeRoute(readRoute(window.history.state, hasProfileRef.current), 'replace');
      })
      .finally(() => {
        setBooting(false);
      });

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onVisibilityChange = () => {
      const cfg = getAppLockConfig();
      if (!cfg.enabled || cfg.autoLockMinutes < 0) {
        hiddenAtRef.current = null;
        return;
      }
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAtRef.current !== null) {
        const elapsedMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (elapsedMs >= cfg.autoLockMinutes * 60_000) {
          setLocked(true);
        }
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const contentPage = getContentPage(route);
  const showWorkout = contentPage === 'today';
  const keepWorkoutMounted = showWorkout || ((contentPage === 'morning' || contentPage === 'challenge') && route.preserveWorkout === true);
  const introOpen = showIntro && !hasProfile;

  useLayoutEffect(() => {
    if (booting || introOpen) return;
    const target = scrollPositions.current[contentPage] ?? 0;
    const restoreScroll = () => {
      window.scrollTo({ top: target, behavior: 'instant' });
      lastScrollYRef.current = window.scrollY;
      setScrollMode(window.scrollY < 28 ? 'top' : 'compact');
    };

    restoreScroll();
    if (window.scrollY >= target) return;

    const main = document.querySelector('main');
    if (!main) return;
    const observer = new ResizeObserver(() => {
      restoreScroll();
      if (window.scrollY >= target) observer.disconnect();
    });
    observer.observe(main);
    const stop = window.setTimeout(() => observer.disconnect(), 500);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [contentPage, booting, introOpen]);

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

  function openSubpage(page: Page, challengeSignup = false) {
    const current = routeRef.current;
    if (pendingRootRef.current || current.page === page || !canOpenPage(page, hasProfileRef.current)) return;
    const replaceSettings = current.page === 'settings' && page !== 'challenge';
    const next: AppRoute = { page, depth: current.depth + (replaceSettings ? 0 : 1) };
    if (page === 'challenge' && challengeSignup) next.challengeSignup = true;
    if ((page === 'morning' || page === 'challenge') && (current.page === 'today' || current.preserveWorkout)) {
      next.preserveWorkout = true;
    }
    if (page === 'settings' || (page === 'profile' && !hasProfileRef.current)) {
      next.backgroundTab = current.backgroundTab ?? (isMainTab(current.page) ? current.page : 'summary');
    }
    writeRoute(next, replaceSettings ? 'replace' : 'push');
  }

  function goToMainTab(page: MainTab) {
    const current = routeRef.current;
    if (pendingRootRef.current || current.page === page) return;
    if (current.depth > 0) {
      pendingRootRef.current = page;
      window.history.go(-current.depth);
    } else {
      writeRoute({ page, depth: 0 }, 'replace');
    }
  }

  function goBack() {
    if (routeRef.current.depth > 0 && !pendingRootRef.current) window.history.back();
  }

  function finishIntro(openWizard = false) {
    try {
      localStorage.setItem(INTRO_COMPLETED_KEY, '1');
    } catch {
      // The intro remains dismissed for this session.
    }
    writeRoute({ page: 'summary', depth: 0 }, 'replace');
    setShowIntro(false);
    if (openWizard) {
      openSubpage('profile');
    }
  }

  function syncProfileState() {
    hasProfileRef.current = true;
    setHasProfile(true);
    api.authMe().then((me) => setLocalUser(me.user)).catch(() => {});
  }

  function handleProfileReady(planId: string) {
    const firstProfile = !hasProfileRef.current;
    syncProfileState();
    setTrainingDataRevision((revision) => revision + 1);
    if (firstProfile) {
      navigateMember('summary');
    } else {
      navigateMember('plans', { plansPlanId: planId });
    }
  }

  function navigateMember(
    next: Page,
    opts?: {
      plansSubTab?: 'training' | 'nutrition';
      plansMacroMode?: 'training_day' | 'rest_day';
      plansPlanId?: string;
      todayOverrideRest?: boolean;
      todayDayIndex?: number;
      todayPlanId?: string;
    },
  ) {
    if (next === 'plans') {
      setPlansIntent((p) => ({
        subTab: opts?.plansSubTab ?? 'training',
        macroMode: opts?.plansMacroMode,
        planId: opts?.plansPlanId,
        nonce: p.nonce + 1,
      }));
    }
    if (next === 'today' && (routeRef.current.page !== 'today' || opts?.todayPlanId)) {
      setTodayIntent((p) => ({
        overrideRest: opts?.todayOverrideRest,
        dayIndex: opts?.todayDayIndex,
        planId: opts?.todayPlanId,
        nonce: p.nonce + 1,
      }));
    }
    if (isMainTab(next)) {
      goToMainTab(next);
    } else {
      openSubpage(next);
    }
  }

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas text-fg">
        <img
          src="/pwa-icon.svg?v=2"
          alt="ApexCoach"
          className="h-12 w-12 animate-pulse rounded-2xl"
        />
        <div className="mt-4 text-lg font-black italic tracking-tight">
          APEX<span className="text-accent">COACH</span>
        </div>
        <div className="mt-2 h-1 w-24 overflow-hidden rounded-full bg-contrast/10">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-[#CCFF00]" />
        </div>
      </div>
    );
  }

  const lockCfg = getAppLockConfig();
  if (locked && lockCfg.enabled) {
    return <AppLockScreen config={lockCfg} onUnlocked={() => setLocked(false)} />;
  }

  if (introOpen) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
        <LandingView onFinish={finishIntro} />
      </Suspense>
    );
  }
  const isActiveWorkspace = localUser != null;
  const profileSheetOpen = route.page === 'profile' && Boolean(route.backgroundTab);
  const isSubpage = route.depth > 0 && !route.backgroundTab;
  const avatarInitial = (localUser?.display_name || localUser?.username || 'A').slice(0, 1).toUpperCase();
  const pageTitle = contentPage === 'profile' && !hasProfile ? '创建训练档案' : PAGE_TITLES[contentPage];
  const profileButton = (
    <button
      type="button"
      onClick={() => navigateMember('settings')}
      aria-label="个人中心"
      className={`flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-black transition active:scale-95 ${
        hasProfile
          ? 'bg-[#CCFF00] text-black'
          : 'border border-contrast/10 bg-contrast/[0.07] text-secondary'
      }`}
    >
      {localUser?.avatar_data_url
        ? <img src={localUser.avatar_data_url} alt="" className="size-full object-cover" />
        : hasProfile ? avatarInitial : <UserRound className="size-5" aria-hidden="true" />}
    </button>
  );

  return (
    <div className="min-h-screen bg-canvas text-fg">
      {/* Top Bar: iPhone Dynamic Island safe-pt + iOS Collapsing/Auto-Hide Header on mobile + Liquid Glass on desktop */}
      <header
        className={`safe-pt sticky top-0 z-30 transition-all duration-300 ease-out md:translate-y-0 md:opacity-100 ${
          isActiveWorkspace && !isSubpage
            ? scrollMode === 'hidden'
              ? '-translate-y-full opacity-0 md:liquid-glass-header'
              : scrollMode === 'compact'
                ? 'liquid-glass-header'
                : 'border-b border-transparent bg-transparent md:liquid-glass-header'
            : 'liquid-glass-header'
        }`}
      >
        {isSubpage && (
          <div className="mx-auto grid h-12 max-w-5xl grid-cols-[1fr_auto_1fr] items-center px-2 sm:px-4">
            <button
              type="button"
              onClick={goBack}
              aria-label="返回"
              className="flex size-11 items-center justify-center rounded-full text-fg transition active:bg-contrast/10"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <h1 className="text-[15px] font-extrabold tracking-tight text-fg">{pageTitle}</h1>
            {isActiveWorkspace && (
              <button
                type="button"
                onClick={() => navigateMember('summary')}
                aria-label="返回摘要"
                className="flex size-11 items-center justify-center justify-self-end rounded-full text-subtle transition active:bg-contrast/10"
              >
                <Home className="h-5 w-5" />
              </button>
            )}
          </div>
        )}

        {/* Mobile Native Main Workspace Header (Large Left Title -> Centered Title -> Auto-Hide + Top-Right Avatar) */}
        {isActiveWorkspace && !isSubpage && (
          <div className="relative flex h-14 items-center justify-between px-4 md:hidden">
            {/* Stage 1: Large Left Title at scroll top */}
            <div
              className={`flex items-center gap-2 transition-all duration-200 ${
                scrollMode === 'top'
                  ? 'translate-y-0 opacity-100'
                  : 'pointer-events-none -translate-y-1 opacity-0'
              }`}
            >
              <h1 className="text-[28px] font-bold tracking-tight text-fg">{pageTitle}</h1>
              {!online && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-success">
                  <WifiOff className="h-3 w-3" />
                  <span>离线</span>
                </span>
              )}
            </div>

            {/* Stage 2: Compact Centered Title on scroll */}
            <div
              className={`pointer-events-none absolute inset-x-14 text-center text-[15px] font-extrabold tracking-tight text-fg transition-all duration-200 ${
                scrollMode === 'compact'
                  ? 'translate-y-0 opacity-100'
                  : 'translate-y-1.5 opacity-0'
              }`}
            >
              {pageTitle}
            </div>

            {profileButton}
          </div>
        )}

        {!isSubpage && (
          <div
            className={`mx-auto items-center gap-2 px-4 py-3.5 sm:px-6 ${
              isActiveWorkspace ? 'hidden max-w-5xl justify-between md:flex' : 'flex max-w-lg'
            }`}
          >
            <div className="flex shrink-0 items-center gap-2.5">
              <img src="/pwa-icon.svg?v=2" alt="" className="h-8 w-8 rounded-xl" />
              <span className="text-lg font-black italic tracking-tight text-fg">
                APEX<span className="text-accent">COACH</span>
              </span>
            </div>
            {isActiveWorkspace && (
              <>
                <nav aria-label="主导航" className="flex items-center gap-1 rounded-full bg-surface p-1">
                  {MAIN_TABS.map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      aria-current={contentPage === id ? 'page' : undefined}
                      onClick={() => navigateMember(id)}
                      className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                        contentPage === id ? 'bg-[#CCFF00] text-black' : 'text-muted hover:text-fg'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{PAGE_TITLES[id]}</span>
                    </button>
                  ))}
                  {hasProfile && (
                    <button
                      type="button"
                      onClick={() => navigateMember('wiki')}
                      className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-muted transition hover:text-fg"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>百科</span>
                    </button>
                  )}
                </nav>
                {profileButton}
              </>
            )}
          </div>
        )}
      </header>

      <main
        key={keepWorkoutMounted ? 'today' : contentPage}
        className={`page-enter mx-auto max-w-5xl overflow-x-hidden px-4 sm:px-6 md:py-8 md:pb-20 ${
          isActiveWorkspace && !isSubpage ? 'py-5 pb-32' : 'py-4 pb-12'
        }`}
      >
        {isActiveWorkspace && localUser ? (
          <>
            {contentPage === 'summary' && (
              <SummaryView
                key={hasProfile ? 'with-profile' : 'without-profile'}
                userId={localUser.user_id}
                hasProfile={hasProfile}
                trainingDataRevision={trainingDataRevision}
                onStartWorkout={(opts) =>
                  navigateMember('today', {
                    todayOverrideRest: opts?.overrideRest,
                    todayDayIndex: opts?.dayIndex,
                    todayPlanId: opts?.planId,
                  })
                }
                onGoToPlans={(opts) =>
                  navigateMember('plans', {
                    plansSubTab: opts?.subTab,
                    plansMacroMode: opts?.macroMode,
                  })
                }
                onGoToReviews={() => navigateMember('reviews')}
                onGoToMorningLogs={hasProfile ? () => navigateMember('morning') : undefined}
                onGoToProfile={() => navigateMember('profile')}
                onOpenChallenge={() => navigateMember('challenge')}
              />
            )}
            {keepWorkoutMounted && (
              <div hidden={!showWorkout}>
                <TodayView
                  userId={localUser.user_id}
                  hasProfile={hasProfile}
                  intent={todayIntent}
                  visible={showWorkout}
                  trainingDataRevision={trainingDataRevision}
                  onGoToProfile={() => navigateMember('profile')}
                  onGoToChallenge={() => navigateMember('challenge')}
                  onGoToMorningLogs={() => navigateMember('morning')}
                  onGoToPlans={(opts) =>
                    navigateMember('plans', {
                      plansSubTab: opts?.subTab,
                      plansMacroMode: opts?.macroMode,
                    })
                  }
                />
              </div>
            )}
            <Suspense fallback={<ViewFallback />}>
              {contentPage === 'plans' && (
                <PlansView
                  userId={localUser.user_id}
                  hasProfile={hasProfile}
                  initialSubTab={plansIntent.subTab}
                  initialMacroMode={plansIntent.macroMode}
                  initialPlanId={plansIntent.planId}
                  intentNonce={plansIntent.nonce}
                  trainingDataRevision={trainingDataRevision}
                  onGoToProfile={(subTab) => {
                    setPlansIntent((intent) => ({ ...intent, subTab }));
                    navigateMember('profile');
                  }}
                  onOpenChallenge={() => navigateMember('challenge')}
                  onPlansChanged={() => setTrainingDataRevision((value) => value + 1)}
                />
              )}
              {contentPage === 'reviews' && <ReviewsView userId={localUser.user_id} />}
              {contentPage === 'morning' && <MorningLogView userId={localUser.user_id} onLogSaved={() => setTrainingDataRevision((value) => value + 1)} />}
              {contentPage === 'wiki' && <WikiView />}
              {contentPage === 'challenge' && (
                <FatLossChallengeView
                  userId={localUser.user_id}
                  hasProfile={hasProfile}
                  startSignup={route.challengeSignup === true}
                  onProfileReady={syncProfileState}
                  onProgressChanged={() => setTrainingDataRevision((value) => value + 1)}
                  onMorning={() => navigateMember('morning')}
                  onGoToToday={() => navigateMember('today')}
                />
              )}
              {contentPage === 'profile' && (
                <ProfileView
                  userId={localUser.user_id}
                  onProfileReady={handleProfileReady}
                  onChallengeSignup={() => openSubpage('challenge', true)}
                  onPlansChanged={() => setTrainingDataRevision((value) => value + 1)}
                />
              )}
            </Suspense>
          </>
        ) : null}
      </main>

      {isActiveWorkspace && !isSubpage && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-6 safe-pb-dock md:hidden">
          <nav aria-label="主导航" className="liquid-glass-dock pointer-events-auto w-full max-w-[256px] rounded-full p-1">
            <div className="grid grid-cols-3 gap-0.5">
              {MAIN_TABS.map(({ id, icon: Icon }) => {
                const active = contentPage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateMember(id)}
                    className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 transition-all duration-200 active:scale-90 ${
                      active ? 'liquid-glass-pill text-fg' : 'text-muted hover:text-fg'
                    }`}
                  >
                    <Icon className={`h-[17px] w-[17px] ${active ? 'stroke-[2.3]' : 'stroke-[1.7]'}`} />
                    <span className="text-[10px] font-bold tracking-tight">{PAGE_TITLES[id]}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      )}

      <Suspense fallback={null}>
        {route.page === 'settings' && localUser && (
          <AccountSettingsModal
            user={localUser}
            hasProfile={hasProfile}
            theme={theme}
            onSetTheme={setTheme}
            onProfileReady={handleProfileReady}
            onChallengeSignup={() => openSubpage('challenge', true)}
            onOpenChallenge={() => openSubpage('challenge')}
            onPlansChanged={() => setTrainingDataRevision((value) => value + 1)}
            onClose={goBack}
            onUserUpdated={setLocalUser}
            onLockNow={() => setLocked(true)}
            onDataRestored={() => window.location.reload()}
          />
        )}

        {profileSheetOpen && localUser && (
          <ProfileCreationSheet user={localUser} onClose={goBack} onProfileReady={handleProfileReady}
            onChallengeSignup={() => openSubpage('challenge', true)} />
        )}
      </Suspense>

      {/* Pop top Dynamic Island ONLY when user leaves the Training tab while resting */}
      {isActiveWorkspace && restTimer.isResting && contentPage !== 'today' && (
        <WorkoutRestDock
          seconds={restTimer.restSeconds}
          total={restTimer.restTotal}
          contextLabel={restTimer.contextLabel}
          onAdjust={restTimer.adjust}
          onSkip={restTimer.skip}
          onReturnToWorkout={() => navigateMember('today')}
        />
      )}

      <FloatingVideoPlayer />
      <ToastHost />
    </div>
  );
}
