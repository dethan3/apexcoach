import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Activity, BookOpen, Check, ChevronRight, Download, Fingerprint, Flame, Lock, Monitor, Moon, ShieldCheck, Sun, Upload, User, type LucideIcon } from 'lucide-react';
import type { AuthUser } from '../api';
import {
  getAppLockConfig,
  hashPin,
  isBiometricSupported,
  registerBiometricCredential,
  saveAppLockConfig,
  type AppLockConfig,
} from '../local/applock';
import { ProfileView } from '../views/ProfileView';
import { CHALLENGE_TITLE } from '../local/fatLossChallenge';
import { WikiView } from '../views/WikiView';
import { BackupPanel } from './BackupPanel';
import { BottomSheet } from './BottomSheet';
import { InstallPwaButton } from './InstallPwaButton';
import { PersonalProfileForm } from './PersonalProfileForm';
import { showToast } from './Toast';
import { WorkoutHeatmap } from './WorkoutHeatmap';

export type ThemePreference = 'system' | 'dark' | 'light';

const THEME_OPTIONS = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
] as const;

const SETTINGS_TITLES = {
  theme: '外观主题',
  identity: '个人资料',
  lock: '应用锁',
  backup: '备份与同步',
  profile: '训练档案',
  wiki: '动作百科与手册',
  install: '安装应用',
};

type SettingsPanel = keyof typeof SETTINGS_TITLES;

function SettingsRow({ icon: Icon, label, value, onClick }: {
  icon: LucideIcon;
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition active:bg-contrast/10"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-contrast/10 text-secondary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="flex-1 font-bold text-fg">{label}</span>
      {value && <span className="max-w-[40%] truncate text-xs text-muted">{value}</span>}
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
  const contentRef = useRef<HTMLDivElement>(null);

  const [lockCfg, setLockCfg] = useState<AppLockConfig>(() => getAppLockConfig());
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [settingLock, setSettingLock] = useState(false);

  const scrollToTop = useCallback(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useLayoutEffect(scrollToTop, [panel, scrollToTop]);

  useEffect(() => {
    if (panel === 'lock') {
      isBiometricSupported().then(setBioAvailable).catch(() => setBioAvailable(false));
    }
  }, [panel]);

  const returnToList = useCallback(() => {
    setPinInput('');
    setPinConfirm('');
    setPanel(null);
  }, []);

  async function handleEnableLock(withBiometric: boolean) {
    if (pinInput.trim().length < 4) {
      showToast('请先设置 4–6 位数字备用解锁码', 'error');
      return;
    }
    if (pinInput.trim() !== pinConfirm.trim()) {
      showToast('两次输入的解锁码不一致', 'error');
      return;
    }
    setSettingLock(true);
    try {
      const pinHash = await hashPin(pinInput.trim());
      let credId: string | null = null;
      if (withBiometric) {
        credId = await registerBiometricCredential(user.display_name);
      }
      const next: AppLockConfig = {
        enabled: true,
        pinHash,
        webauthnCredId: credId,
      };
      saveAppLockConfig(next);
      setLockCfg(next);
      setPinInput('');
      setPinConfirm('');
      showToast(
        credId ? '已开启指纹 / 面容锁 + 备用解锁码' : '已开启本地解锁码保护',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '开启失败，请重试', 'error');
    } finally {
      setSettingLock(false);
    }
  }

  async function handleBindBiometricOnly() {
    setSettingLock(true);
    try {
      const credId = await registerBiometricCredential(user.display_name);
      const next: AppLockConfig = { ...lockCfg, webauthnCredId: credId };
      saveAppLockConfig(next);
      setLockCfg(next);
      showToast('已绑定本机指纹 / 面容解锁', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '绑定失败或已取消', 'error');
    } finally {
      setSettingLock(false);
    }
  }

  function handleDisableLock() {
    const next: AppLockConfig = { enabled: false, pinHash: null, webauthnCredId: null };
    saveAppLockConfig(next);
    setLockCfg(next);
    showToast('已关闭应用锁', 'info');
  }

  return (
    <BottomSheet
      title={panel === 'profile' && !hasProfile ? '创建训练档案' : panel ? SETTINGS_TITLES[panel] : '个人中心'}
      onClose={onClose}
      onBack={panel ? returnToList : undefined}
      closeOnLeft
      tall
      swipeToClose
    >
      <div ref={contentRef} className="subtle-scroll min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
        {panel === null ? (
          <>
            <section className="divide-y divide-contrast/10 rounded-2xl bg-contrast/[0.07]">
              <button type="button" onClick={() => setPanel('identity')} className="flex w-full items-center gap-3 rounded-t-2xl px-3 py-3 text-left transition active:bg-contrast/10">
                <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-contrast/10 text-accent">
                  {user.avatar_data_url ? <img src={user.avatar_data_url} alt="" className="size-full object-cover" /> : <User className="size-5" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-fg">{user.display_name}</span>
                  <span className="block text-xs text-muted">个人资料</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
              </button>
              <SettingsRow icon={User} label={hasProfile ? '训练档案' : '创建训练档案'} onClick={() => setPanel('profile')} />
              <SettingsRow icon={Flame} label={CHALLENGE_TITLE} onClick={onOpenChallenge} />
            </section>

            {hasProfile && (
              <section className="divide-y divide-contrast/10 rounded-2xl bg-contrast/[0.07]">
                <details
                  open={activityOpen}
                  onToggle={(event) => setActivityOpen(event.currentTarget.open)}
                  className="group"
                >
                  <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg px-3 text-sm transition active:bg-contrast/10 [&::-webkit-details-marker]:hidden">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-contrast/10 text-secondary">
                      <Activity className="size-4" aria-hidden="true" />
                    </span>
                    <span className="flex-1 font-bold text-fg">训练足迹</span>
                    <ChevronRight className="size-4 shrink-0 text-faint group-open:rotate-90" aria-hidden="true" />
                  </summary>
                  {activityOpen && (
                    <div className="px-3 pb-3">
                      <WorkoutHeatmap userId={user.user_id} />
                    </div>
                  )}
                </details>
                <SettingsRow icon={BookOpen} label="动作百科与手册" onClick={() => setPanel('wiki')} />
              </section>
            )}

            <section aria-label="设置" className="divide-y divide-contrast/10 rounded-2xl bg-contrast/[0.07]">
              <SettingsRow icon={Monitor} label="外观主题" value={THEME_OPTIONS.find((option) => option.value === theme)?.label} onClick={() => setPanel('theme')} />
              <SettingsRow icon={Lock} label="应用锁" value={lockCfg.enabled ? '已开启' : '未开启'} onClick={() => setPanel('lock')} />
              <SettingsRow icon={Download} label="备份与同步" onClick={() => setPanel('backup')} />
              <SettingsRow icon={Upload} label="安装应用" onClick={() => setPanel('install')} />
            </section>
          </>
        ) : null}

        {panel === 'profile' && <ProfileView userId={user.user_id} onProfileReady={onProfileReady} onPanelChange={scrollToTop} onChallengeSignup={onChallengeSignup} onPlansChanged={onPlansChanged} />}
        {panel === 'wiki' && <WikiView embedded />}
        {panel === 'identity' && (
          <PersonalProfileForm user={user} onSaved={(updated) => {
            onUserUpdated?.(updated);
            returnToList();
          }} />
        )}

        {panel === 'theme' && (
          <div role="group" aria-label="外观主题" className="divide-y divide-contrast/10 rounded-2xl bg-contrast/[0.07] px-3">
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={theme === value}
                onClick={() => onSetTheme(value)}
                className="flex min-h-12 w-full items-center gap-3 text-left text-sm font-bold text-fg"
              >
                <Icon className="size-4 text-muted" aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {theme === value && <Check className="size-4 text-accent" aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}

        {panel === 'lock' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-secondary">
                <Fingerprint className="h-4 w-4 text-accent" />
                <span>指纹 / 面容应用锁</span>
              </div>
              {lockCfg.enabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#CCFF00]/15 px-2.5 py-0.5 text-[10px] font-bold text-accent">
                  <ShieldCheck className="h-3 w-3" />
                  <span>{lockCfg.webauthnCredId ? '指纹/面容 + PIN' : '已开启 PIN'}</span>
                </span>
              )}
            </div>

            {lockCfg.enabled ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {!lockCfg.webauthnCredId && bioAvailable && (
                    <button
                      type="button"
                      disabled={settingLock}
                      onClick={handleBindBiometricOnly}
                      className="volt-btn flex-1 rounded-full py-2 text-xs font-black"
                    >
                      绑定本机指纹 / 面容
                    </button>
                  )}
                  {onLockNow && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockNow();
                      }}
                      className="flex-1 rounded-full border border-contrast/15 py-2 text-xs font-bold text-fg hover:bg-contrast/10"
                    >
                      立即锁定
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDisableLock}
                    className="rounded-full border border-danger/30 px-4 py-2 text-xs font-bold text-danger hover:bg-[#FA114F]/10"
                  >
                    关闭锁
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="设置 4 位解锁码"
                    className="h-11 min-w-0 rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-3.5 text-base font-bold text-fg outline-none focus:border-accent"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinConfirm}
                    onChange={(e) => setPinConfirm(e.target.value)}
                    placeholder="确认解锁码"
                    className="h-11 min-w-0 rounded-2xl border border-contrast/10 bg-contrast/[0.04] px-3.5 text-base font-bold text-fg outline-none focus:border-accent"
                  />
                </div>
                <div className="flex gap-2">
                  {bioAvailable && (
                    <button
                      type="button"
                      disabled={settingLock}
                      onClick={() => handleEnableLock(true)}
                      className="volt-btn flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-black disabled:opacity-50"
                    >
                      <Fingerprint className="h-3.5 w-3.5" />
                      <span>开启指纹 / 面容锁</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={settingLock}
                    onClick={() => handleEnableLock(false)}
                    className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold disabled:opacity-50 ${
                      bioAvailable
                        ? 'border border-contrast/15 px-4 text-fg hover:bg-contrast/10'
                        : 'volt-btn w-full font-black'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>仅开启 PIN 锁</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {panel === 'backup' && <BackupPanel onRestored={() => onDataRestored?.()} />}

        {panel === 'install' && <InstallPwaButton variant="full" inlineGuide />}
      </div>
    </BottomSheet>
  );
}
