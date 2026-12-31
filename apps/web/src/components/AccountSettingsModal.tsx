import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Flame,
  Lock,
  Monitor,
  Moon,
  Sun,
  Upload,
  User,
  type LucideIcon,
} from 'lucide-react';
import type { AuthUser } from '../api';
import { getAppLockConfig, type AppLockConfig } from '../local/applock';
import { CHALLENGE_TITLE } from '../local/fatLossChallenge';
import { ProfileView } from '../views/ProfileView';
import { WikiView } from '../views/WikiView';
import { AppLockSettingsPanel } from './AppLockSettingsPanel';
import { BackupPanel } from './BackupPanel';
import { BottomSheet } from './BottomSheet';
import { InstallPwaButton } from './InstallPwaButton';
import { PersonalProfileForm } from './PersonalProfileForm';
import { WorkoutHeatmap } from './WorkoutHeatmap';

export type ThemePreference = 'system' | 'dark' | 'light';

const THEME_OPTIONS = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
] as const;

const SETTINGS_TITLES = {
  identity: '个人资料',
  lock: '应用锁',
  backup: '备份与同步',
  profile: '训练档案',
  wiki: '动作百科与手册',
  install: '安装应用',
};

type SettingsPanel = keyof typeof SETTINGS_TITLES;

function SettingsRow({
  icon: Icon,
  label,
  value,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] transition active:bg-contrast/[0.06]"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-contrast/[0.08] text-secondary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="flex-1 font-medium text-fg">{label}</span>
      {value && <span className="max-w-[40%] truncate text-[13px] text-muted">{value}</span>}
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </button>
  );
}

interface Props {
  user: AuthUser;
  hasProfile: boolean;
  theme: ThemePreference;
  onSetTheme: (theme: ThemePreference) => void;
  onProfileReady: (planId: string) => void;
  onChallengeSignup: () => void;
  onOpenChallenge: () => void;
  onPlansChanged: () => void;
  onClose: () => void;
  onUserUpdated?: (user: AuthUser) => void;
  onLockNow?: () => void;
  onDataRestored?: () => void;
}

export function AccountSettingsModal({
  user,
  hasProfile,
  theme,
  onSetTheme,
  onProfileReady,
  onChallengeSignup,
  onOpenChallenge,
  onPlansChanged,
  onClose,
  onUserUpdated,
  onLockNow,
  onDataRestored,
}: Props) {
  const [panel, setPanel] = useState<SettingsPanel | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const [lockCfg, setLockCfg] = useState<AppLockConfig>(() => getAppLockConfig());

  const scrollToTop = useCallback(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useLayoutEffect(scrollToTop, [panel, scrollToTop]);

  const returnToList = useCallback(() => {
    setPanel(null);
  }, []);

  const currentTheme = THEME_OPTIONS.find((option) => option.value === theme) ?? THEME_OPTIONS[0];
  const CurrentThemeIcon = currentTheme.icon;

  return (
    <BottomSheet
      title={
        panel === 'profile' && !hasProfile
          ? '创建训练档案'
          : panel
            ? SETTINGS_TITLES[panel]
            : '个人中心'
      }
      onClose={onClose}
      onBack={panel ? returnToList : undefined}
      closeOnLeft
      tall
      swipeToClose
    >
      <div
        ref={contentRef}
        className="subtle-scroll min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6"
      >
        {panel === null ? (
          <>
            <section className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              <button
                type="button"
                onClick={() => setPanel('identity')}
                className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition active:bg-contrast/[0.06]"
              >
                <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-accent">
                  {user.avatar_data_url ? (
                    <img src={user.avatar_data_url} alt="" className="size-full object-cover" />
                  ) : (
                    <User className="size-5" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold text-fg">
                    {user.display_name}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">个人资料</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
              </button>
              <SettingsRow
                icon={ClipboardList}
                label={hasProfile ? '训练档案' : '创建训练档案'}
                value={hasProfile ? '已配置' : '待创建'}
                onClick={() => setPanel('profile')}
              />
            </section>

            <section className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {hasProfile && (
                <>
                  <details
                    open={activityOpen}
                    onToggle={(event) => setActivityOpen(event.currentTarget.open)}
                    className="group"
                  >
                    <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 text-[15px] transition active:bg-contrast/[0.06] [&::-webkit-details-marker]:hidden">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-contrast/[0.08] text-secondary">
                        <Activity className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1 font-medium text-fg">训练足迹</span>
                      <ChevronDown
                        className="size-4 shrink-0 text-faint transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </summary>
                    {activityOpen && (
                      <div className="px-4 pb-4 pt-1">
                        <WorkoutHeatmap userId={user.user_id} />
                      </div>
                    )}
                  </details>
                  <SettingsRow
                    icon={BookOpen}
                    label="动作百科与手册"
                    onClick={() => setPanel('wiki')}
                  />
                </>
              )}
              <SettingsRow
                icon={Flame}
                label={CHALLENGE_TITLE}
                value="限时活动"
                onClick={onOpenChallenge}
              />
            </section>

            <div>
              <div className="mb-2 px-1 text-[13px] font-semibold text-muted">偏好与安全</div>
              <section
                aria-label="设置"
                className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised"
              >
                {/* Inline expandable Theme dropdown — saves a whole subpage */}
                <div>
                  <button
                    type="button"
                    aria-expanded={themeOpen}
                    onClick={() => setThemeOpen((open) => !open)}
                    className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] transition active:bg-contrast/[0.06]"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-contrast/[0.08] text-secondary">
                      <CurrentThemeIcon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 font-medium text-fg">外观主题</span>
                    <span className="text-[13px] text-muted">{currentTheme.label}</span>
                    <ChevronDown
                      className={`size-4 shrink-0 text-faint transition-transform duration-200 ${
                        themeOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {themeOpen && (
                    <div
                      role="group"
                      aria-label="外观主题选项"
                      className="divide-y divide-contrast/[0.05] border-t border-contrast/[0.06] bg-inset/60 pl-14 pr-4"
                    >
                      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                        const selected = theme === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              onSetTheme(value);
                              setThemeOpen(false);
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 text-left text-[14px] transition active:opacity-70"
                          >
                            <Icon
                              className={`size-4 ${selected ? 'text-accent' : 'text-muted'}`}
                              aria-hidden="true"
                            />
                            <span
                              className={`flex-1 ${selected ? 'font-semibold text-fg' : 'text-subtle'}`}
                            >
                              {label}
                            </span>
                            {selected && (
                              <Check className="size-4 text-accent" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <SettingsRow
                  icon={Lock}
                  label="应用锁"
                  value={lockCfg.enabled ? '已开启' : '未开启'}
                  onClick={() => setPanel('lock')}
                />
                <SettingsRow
                  icon={Download}
                  label="备份与同步"
                  onClick={() => setPanel('backup')}
                />
                <SettingsRow
                  icon={Upload}
                  label="安装应用"
                  onClick={() => setPanel('install')}
                />
              </section>
            </div>
          </>
        ) : null}

        {panel === 'profile' && (
          <ProfileView
            userId={user.user_id}
            onProfileReady={onProfileReady}
            onPanelChange={scrollToTop}
            onChallengeSignup={onChallengeSignup}
            onPlansChanged={onPlansChanged}
          />
        )}
        {panel === 'wiki' && <WikiView embedded />}
        {panel === 'identity' && (
          <PersonalProfileForm
            user={user}
            onSaved={(updated) => {
              onUserUpdated?.(updated);
              returnToList();
            }}
          />
        )}

        {panel === 'lock' && (
          <AppLockSettingsPanel
            displayName={user.display_name}
            lockCfg={lockCfg}
            onChange={setLockCfg}
            onLockNow={onLockNow}
            onCloseModal={onClose}
          />
        )}

        {panel === 'backup' && <BackupPanel onRestored={() => onDataRestored?.()} />}

        {panel === 'install' && <InstallPwaButton variant="full" inlineGuide />}
      </div>
    </BottomSheet>
  );
}
