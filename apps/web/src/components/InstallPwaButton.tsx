import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X } from 'lucide-react';
import { showToast } from './Toast';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallPwaButtonProps {
  variant?: 'pill' | 'menu' | 'full';
  onAction?: () => void;
}

const INSTALLED_STORAGE_KEY = 'apexcoach_pwa_installed';

// Keep latest beforeinstallprompt globally so remounting mobile menu never loses it
let cachedPrompt: BeforeInstallPromptEvent | null = null;
const promptSubscribers = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cachedPrompt = e as BeforeInstallPromptEvent;
    try {
      // Browser fired beforeinstallprompt => app is not currently installed
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
    } catch {
      // ignore
    }
    for (const fn of promptSubscribers) fn();
  });
  window.addEventListener('appinstalled', () => {
    cachedPrompt = null;
    try {
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    for (const fn of promptSubscribers) fn();
    showToast('ApexCoach 已成功安装到桌面', 'success');
  });
}

export function InstallPwaButton({ variant = 'pill', onAction }: InstallPwaButtonProps = {}) {
  const [, setTick] = useState(0);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    ) {
      return true;
    }
    try {
      return localStorage.getItem(INSTALLED_STORAGE_KEY) === '1' && !cachedPrompt;
    } catch {
      return false;
    }
  });
  const [guideOpen, setGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const checkInstalled = async () => {
      if (
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true
      ) {
        setIsInstalled(true);
        return;
      }
      const nav = navigator as Navigator & {
        getInstalledRelatedApps?: () => Promise<Array<{ id?: string; url?: string }>>;
      };
      if (typeof nav.getInstalledRelatedApps === 'function') {
        try {
          const apps = await nav.getInstalledRelatedApps();
          if (apps.length > 0) {
            setIsInstalled(true);
            return;
          }
        } catch {
          // ignore unsupported context
        }
      }
    };
    void checkInstalled();

    const notify = () => {
      if (cachedPrompt) setIsInstalled(false);
      setTick((t) => t + 1);
    };
    promptSubscribers.add(notify);
    const onInstalled = () => setIsInstalled(true);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      promptSubscribers.delete(notify);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isAndroid = /android/i.test(navigator.userAgent);

  async function handleInstall() {
    if (cachedPrompt) {
      setInstalling(true);
      try {
        await cachedPrompt.prompt();
        const choice = await cachedPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          cachedPrompt = null;
          showToast('正在安装 ApexCoach，请稍候...', 'success');
          onAction?.();
        } else {
          // User dismissed native dialog: keep button usable & inform clearly
          cachedPrompt = null;
          showToast('已取消安装，随时可再次点击查看安装指引', 'info');
        }
      } catch {
        setGuideOpen(true);
      } finally {
        setInstalling(false);
      }
      return;
    }
    // Native prompt not available (iOS, or already dismissed once, or HTTP localhost):
    // open clear manual installation guide instead of silently disappearing
    setGuideOpen(true);
  }

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          disabled={installing}
          onClick={handleInstall}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-neutral-200 transition hover:bg-white/[0.08] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5 text-neutral-400" />
          <span>{installing ? '等待确认...' : '安装到桌面'}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={installing}
          onClick={handleInstall}
          className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-[#CCFF00] hover:text-black disabled:opacity-50 ${
            variant === 'full' ? 'w-full py-2.5' : 'py-1.5'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          <span>{installing ? '等待确认...' : '安装到桌面'}</span>
        </button>
      )}

      {guideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center"
            onClick={() => setGuideOpen(false)}
          >
            <div
              className="apple-card w-full max-w-sm p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-white">
                  <Smartphone className="h-4 w-4 text-[#CCFF00]" />
                  <span>安装 ApexCoach 到桌面</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label="关闭"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-neutral-300">
                {isIos ? (
                  <p>
                    1. 点击 Safari 底部的 <strong>分享</strong> 按钮（向上箭头图标）。
                    <br />
                    2. 向下滑找到并点击 <strong>「添加到主屏幕」</strong>。
                    <br />
                    3. 点击右上角 <strong>添加</strong>，即可像原生 App 一样全屏运行。
                  </p>
                ) : isAndroid ? (
                  <p>
                    1. 点击浏览器右上角 <strong>⋮ 菜单</strong>。
                    <br />
                    2. 选择 <strong>「安装应用」</strong> 或 <strong>「添加到主屏幕」</strong>。
                    <br />
                    3. 在系统弹窗中点 <strong>安装</strong> 确认即可。
                  </p>
                ) : (
                  <p>
                    当前浏览器未自动弹出安装确认框，你可以手动安装：
                    <br />
                    1. 点击 Chrome / Edge <strong>地址栏最右侧的安装图标</strong>（电脑带向下箭头）。
                    <br />
                    2. 或点击右上角 <strong>⋮ 菜单 → 投放、保存和分享 → 安装 ApexCoach</strong>。
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setGuideOpen(false);
                  onAction?.();
                }}
                className="volt-btn mt-5 w-full rounded-full py-2.5 text-xs font-black"
              >
                我知道了
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
