import { useEffect, useState } from 'react';
import { BookOpen, Calendar, ClipboardCheck, Dumbbell, User, WifiOff } from 'lucide-react';
import { api } from './api';
import { CoachDrawer } from './components/CoachDrawer';
import { InstallPwaButton } from './components/InstallPwaButton';
import { PlansView } from './views/PlansView';
import { ProfileView } from './views/ProfileView';
import { ReviewsView } from './views/ReviewsView';
import { TodayView } from './views/TodayView';
import { WikiView } from './views/WikiView';

type NavTab = 'today' | 'plans' | 'reviews' | 'wiki' | 'profile';
const DEFAULT_USER_ID = 'default_user';

const NAV_ITEMS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof Dumbbell }> = [
  { id: 'today', label: '今日训练', shortLabel: '训练', icon: Dumbbell },
  { id: 'plans', label: '我的规划', shortLabel: '规划', icon: Calendar },
  { id: 'reviews', label: '成果检验', shortLabel: '检验', icon: ClipboardCheck },
  { id: 'wiki', label: '知识百科', shortLabel: '百科', icon: BookOpen },
  { id: 'profile', label: '学员档案', shortLabel: '档案', icon: User },
];

export function App() {
  const [tab, setTab] = useState<NavTab>('today');
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => {});
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Apple / Nike Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-black/80 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-icon.svg?v=2"
              alt="ApexCoach"
              className="h-9 w-9 rounded-xl"
            />
            <div className="leading-none">
              <div className="flex items-center gap-2">
                <span className="text-lg font-black italic tracking-tight text-white">
                  APEX<span className="text-[#CCFF00]">COACH</span>
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest text-neutral-500">
                {!online && <WifiOff className="h-3 w-3 text-[#FF9F0A]" />}
                <span>
                  {online
                    ? health
                      ? `${health.stats.cards} CARDS · ${health.stats.videos} VIDEOS`
                      : 'PERFORMANCE SYSTEM'
                    : 'OFFLINE CACHED'}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Pill Navigation */}
          <nav className="hidden items-center gap-1 rounded-full bg-[#1C1C1E] p-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-[#CCFF00] text-black'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <InstallPwaButton />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-6 pb-28 sm:px-6 md:py-8 md:pb-20">
        {tab === 'today' && (
          <TodayView
            userId={DEFAULT_USER_ID}
            onGoToProfile={() => setTab('profile')}
            onGoToPlans={() => setTab('plans')}
          />
        )}
        {tab === 'plans' && (
          <PlansView userId={DEFAULT_USER_ID} onGoToProfile={() => setTab('profile')} />
        )}
        {tab === 'reviews' && <ReviewsView userId={DEFAULT_USER_ID} />}
        {tab === 'wiki' && <WikiView />}
        {tab === 'profile' && (
          <ProfileView userId={DEFAULT_USER_ID} onProfileReady={() => setTab('plans')} />
        )}
      </main>

      {/* iOS Frosted Glass Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-black/85 backdrop-blur-2xl safe-pb md:hidden">
        <div className="grid grid-cols-5 px-2 pt-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center gap-1 py-1 transition active:scale-90 ${
                  active ? 'text-[#CCFF00]' : 'text-neutral-500'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : 'stroke-[1.7]'}`} />
                <span className="text-[10px] font-bold tracking-tight">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <CoachDrawer
        userId={DEFAULT_USER_ID}
        llmConfigured={Boolean(health?.llm_configured)}
      />
    </div>
  );
}
