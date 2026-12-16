import React, {useState} from 'react';
import {Check, Copy, Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWA';
import {SalimBrandEmblem} from './BrandEmblem';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'login' | 'card';
  onAfterClick?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onAfterClick,
}) => {
  const {isInstallable, isInstalled, isIOS, isInIframe, install} = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Hide install button once app is running in standalone installed mode
  if (isInstalled) {
    return null;
  }

  const directAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : '/';

  const handleInstallClick = async () => {
    onAfterClick?.();
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setCopiedUrl(false);
    setShowGuideModal(true);
  };

  const handleCopyDirectUrl = async () => {
    try {
      await navigator.clipboard.writeText(directAppUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 3000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const buttonNode = (() => {
    if (variant === 'login') {
      return (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title="تثبيت تطبيق سليم للنقل مباشرة على جهازك"
          className="w-full h-10 rounded-lg border border-[#1D4ED8]/30 bg-blue-50 hover:bg-blue-100 text-[#0F2744] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Download className="w-4 h-4 text-[#1D4ED8]" />
          <span>
            {isInstallable
              ? 'تثبيت التطبيق مباشرة على هذا الجهاز (بنقرة واحدة)'
              : 'تثبيت «سليم للنقل» كتطبيق على الجوال أو الكمبيوتر'}
          </span>
        </button>
      );
    }

    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          title="تثبيت التطبيق مباشرة على الجهاز"
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-bold transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isInstallable ? 'تثبيت التطبيق الآن' : 'تثبيت كتطبيق'}</span>
        </button>
      );
    }

    if (variant === 'card') {
      return (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isInstallable ? 'تثبيت التطبيق الآن' : 'أيقونة تثبيت التطبيق'}</span>
        </button>
      );
    }

    // Default: 'header'
    return (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        title="تثبيت النظام مباشرة كتطبيق على الجهاز أو الهاتف"
        className="h-9 px-2.5 sm:px-3 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">
          {isInstallable ? 'تثبيت التطبيق الآن' : 'تثبيت كتطبيق'}
        </span>
        <span className="sm:hidden">تثبيت</span>
      </button>
    );
  })();

  return (
    <>
      {buttonNode}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          dir="rtl"
        >
          <div className="bg-white rounded-xl border border-slate-300 max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-3">
                <SalimBrandEmblem size={44} variant="inverse" />
                <div>
                  <h3 className="font-display font-bold text-base text-[#0F2744]">
                    تثبيت تطبيق «سليم للنقل» مباشرة
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    يعمل كتطبيق مستقل على الشاشة الرئيسية مع حفظ البيانات محلياً
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="font-bold text-[#0F2744] inline-flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>التثبيت المباشر على الآيفون والآيباد (Safari):</span>
                </div>
                <p>1. اضغط على أيقونة <strong>المشاركة (Share)</strong> في شريط المتصفح.</p>
                <p>2. اختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم اضغط «إضافة».</p>
              </div>
            ) : isInIframe ? (
              <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5">
                  <div className="font-bold text-amber-950 inline-flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>ملاحظة من المتصفح داخل نافذة المعاينة:</span>
                  </div>
                  <p className="text-amber-900">
                    أيقونة التثبيت المباشر موجودة هنا داخل النظام، لكن المتصفح يمنع تثبيت التطبيقات من داخل نوافذ العرض المدمجة لأسباب أمنية.
                  </p>
                  <p className="text-amber-900">
                    بمجرد فتح رابط التطبيق نفسه مباشرة في متصفح Chrome أو Edge أو الهاتف، يعمل زر <strong>«تثبيت التطبيق الآن»</strong> بنقرة واحدة فوراً دون أي مواقع أخرى.
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600">
                    رابط التطبيق المباشر (افتحه في المتصفح للتثبيت الفوري):
                  </div>
                  <div className="font-mono-num text-[11px] bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-800 break-all select-all" dir="ltr">
                    {directAppUrl}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDirectUrl()}
                    className="w-full py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? 'تم نسخ رابط التطبيق المباشر' : 'نسخ رابط التطبيق المباشر'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-700 leading-relaxed space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="font-bold text-[#0F2744]">
                  خطوة التثبيت من متصفحك مباشرة (دون الانتقال لأي موقع):
                </p>
                <p>
                  • <strong>على الكمبيوتر (Chrome / Edge):</strong> اضغط أيقونة التثبيت في يمين شريط العنوان بالأعلى، أو افتح قائمة المتصفح (⋮) واختر <strong>«تثبيت سليم للنقل» (Install app)</strong>.
                </p>
                <p>
                  • <strong>على الأندرويد (Chrome):</strong> افتح قائمة المتصفح (⋮) بالأعلى واختر <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-md bg-[#0F2744] hover:bg-[#16365D] text-white text-xs font-semibold"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
};
