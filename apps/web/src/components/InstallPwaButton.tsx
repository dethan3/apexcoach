import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallPwaButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
      return;
    }
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    });
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (isInstalled) return null;

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  async function handleInstall() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') setDeferredPrompt(null);
      return;
    }
    if (isIos) setShowIosTip(true);
  }

  if (!deferredPrompt && !isIos) return null;

  return (
    <>
      <button
        onClick={handleInstall}
        className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#CCFF00] hover:text-black"
      >
        <Download className="h-3.5 w-3.5" />
        <span>安装 App</span>
      </button>

      {showIosTip && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center">
          <div className="apple-card w-full max-w-sm p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-white">
                <Smartphone className="h-4 w-4 text-[#CCFF00]" />
                <span>添加到主屏幕</span>
              </div>
              <button onClick={() => setShowIosTip(false)} className="text-neutral-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-neutral-300">
              在 Safari 底部点击 <strong>分享</strong> → <strong>「添加到主屏幕」</strong>，即可像原生 Apple Fitness / Nike Training 一样全屏运行并支持离线缓存。
            </p>
          </div>
        </div>
      )}
    </>
  );
}
