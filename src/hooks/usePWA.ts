import {useCallback, useEffect, useRef, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export const APP_BUILD_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.2';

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
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const checkStandalone = () => {
      const standalone =
        media.matches ||
        (window.navigator as unknown as {standalone?: boolean}).standalone === true;
      setIsInstalled(standalone);
    };
    checkStandalone();

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    media.addEventListener?.('change', checkStandalone);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      media.removeEventListener?.('change', checkStandalone);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const {outcome} = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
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
