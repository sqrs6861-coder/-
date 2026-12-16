import {useCallback, useEffect, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export const APP_BUILD_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.2';

// Module-level global PWA install store so `beforeinstallprompt` is NEVER missed
// even if it fires while the user is on the Login screen before LayoutShell mounts.
interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isInIframe: boolean;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isAppleMobile = /iphone|ipad|ipod/.test(ua);
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isAppleMobile || isIPadOS;
}

function detectIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const pwaStore: PWAInstallSnapshot = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  isIOS: detectIOS(),
  isInIframe: detectIframe(),
};

const pwaListeners = new Set<() => void>();
let globalListenersAttached = false;

function notifyPwaListeners() {
  pwaListeners.forEach((listener) => listener());
}

function ensureGlobalPwaListeners() {
  if (globalListenersAttached || typeof window === 'undefined') return;
  globalListenersAttached = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    pwaStore.deferredPrompt = e as BeforeInstallPromptEvent;
    notifyPwaListeners();
  });

  window.addEventListener('appinstalled', () => {
    pwaStore.isInstalled = true;
    pwaStore.deferredPrompt = null;
    notifyPwaListeners();
  });

  const media = window.matchMedia?.('(display-mode: standalone)');
  media?.addEventListener?.('change', () => {
    pwaStore.isInstalled = detectStandalone();
    notifyPwaListeners();
  });
}

// Attach immediately at module import time
ensureGlobalPwaListeners();

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PWAInstallSnapshot>(() => ({
    ...pwaStore,
    isInstalled: detectStandalone(),
    isIOS: detectIOS(),
    isInIframe: detectIframe(),
  }));

  useEffect(() => {
    ensureGlobalPwaListeners();
    const sync = () => {
      setSnapshot({
        deferredPrompt: pwaStore.deferredPrompt,
        isInstalled: pwaStore.isInstalled || detectStandalone(),
        isIOS: pwaStore.isIOS,
        isInIframe: pwaStore.isInIframe,
      });
    };
    sync();
    pwaListeners.add(sync);
    return () => {
      pwaListeners.delete(sync);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = pwaStore.deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const {outcome} = await promptEvent.userChoice;
      pwaStore.deferredPrompt = null;
      if (outcome === 'accepted') {
        pwaStore.isInstalled = true;
        notifyPwaListeners();
        return true;
      }
      notifyPwaListeners();
      return false;
    } catch {
      pwaStore.deferredPrompt = null;
      notifyPwaListeners();
      return false;
    }
  }, []);

  return {
    isInstallable: !!snapshot.deferredPrompt,
    isInstalled: snapshot.isInstalled,
    isIOS: snapshot.isIOS,
    isInIframe: snapshot.isInIframe,
    install,
  };
}

export function usePWAUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [updateStatusNote, setUpdateStatusNote] = useState<string>('');
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
        setUpdateStatusNote('يتوفر تحديث جديد جاهز للتطبيق');
      },
      onOfflineReady() {
        setOfflineReady(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        registrationRef.current = registration;
        setLastCheckedAt(new Date().toISOString());

        const interval = window.setInterval(() => {
          if (navigator.onLine && document.visibilityState === 'visible') {
            void registration.update().catch(() => {});
          }
        }, 15 * 60 * 1000);

        return () => window.clearInterval(interval);
      },
      onRegisterError() {
        setUpdateStatusNote('يعمل النظام محلياً بدون خدمة التحديث الخلفية');
      },
    });

    updateSWRef.current = updateSW;

    const checkOnResume = () => {
      if (navigator.onLine && document.visibilityState === 'visible' && registrationRef.current) {
        void registrationRef.current.update().catch(() => {});
      }
    };

    window.addEventListener('focus', checkOnResume);
    document.addEventListener('visibilitychange', checkOnResume);
    return () => {
      window.removeEventListener('focus', checkOnResume);
      document.removeEventListener('visibilitychange', checkOnResume);
    };
  }, []);

  const checkForUpdates = useCallback(async (): Promise<'updated' | 'up_to_date' | 'offline' | 'unsupported'> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUpdateStatusNote('أنت في وضع عدم الاتصال — يمكنك التحقق من التحديثات فور توفر الشبكة');
      return 'offline';
    }
    if (!('serviceWorker' in navigator)) {
      setLastCheckedAt(new Date().toISOString());
      setUpdateStatusNote('أحدث نسخة تعمل حالياً');
      return 'unsupported';
    }

    setCheckingUpdate(true);
    try {
      const reg = registrationRef.current || (await navigator.serviceWorker.getRegistration());
      if (reg) {
        registrationRef.current = reg;
        await reg.update();
        if (reg.waiting || reg.installing) {
          setNeedRefresh(true);
          setLastCheckedAt(new Date().toISOString());
          setUpdateStatusNote('تم العثور على تحديث جديد — اضغط «تطبيق التحديث الآن»');
          return 'updated';
        }
      }
      setLastCheckedAt(new Date().toISOString());
      setUpdateStatusNote('النسخة المثبتة محدثة بآخر التعديلات');
      return 'up_to_date';
    } catch {
      setLastCheckedAt(new Date().toISOString());
      setUpdateStatusNote('تعذر الاتصال بخادم التحديثات حالياً');
      return 'offline';
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    try {
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      }
      if (registrationRef.current?.waiting) {
        registrationRef.current.waiting.postMessage({type: 'SKIP_WAITING'});
      }
    } finally {
      window.location.reload();
    }
  }, []);

  return {
    appVersion: APP_BUILD_VERSION,
    needRefresh,
    offlineReady,
    checkingUpdate,
    lastCheckedAt,
    updateStatusNote,
    checkForUpdates,
    applyUpdate,
  };
}
