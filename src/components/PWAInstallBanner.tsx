import { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../engine/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canPromptInstall, isInstalled, isIOS, isInIframe, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleClick = async () => {
    if (canPromptInstall) {
      const outcome = await promptInstall();
      if (outcome !== 'accepted') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`rounded-lg font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
        }`}
        title="تثبيت اللعبة على جهازك للعب بدون إنترنت"
      >
        <Download className="w-3.5 h-3.5" />
        {compact ? 'تثبيت' : 'تثبيت اللعبة'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0d1522] border border-slate-700 p-6 space-y-4 text-right shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 font-extrabold text-base">
                <Smartphone className="w-5 h-5" />
                تثبيت «مسيرة أسطورة 3D» للعب بدون نت
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              بعد تثبيت اللعبة كتطبيق على جهازك، يمكنك تشغيلها من الشاشة الرئيسية ولعب <strong>المسيرة الفردية 3D</strong> بالكامل بدون اتصال بالإنترنت.
            </p>

            {isInIframe && (
              <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
                أنت تفتح اللعبة الآن داخل نافذة معاينة. لتثبيتها على جهازك، انسخ الرابط التالي وافتحه مباشرة في متصفح Chrome أو Safari:
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-400">رابط التثبيت المباشر:</div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  dir="ltr"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-emerald-300 select-all focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'تم النسخ' : 'نسخ'}
                </button>
              </div>
            </div>

            {isIOS ? (
              <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs text-slate-200">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-sky-400" />
                  طريقة التثبيت على الآيفون / الآيباد (Safari):
                </div>
                <ol className="list-decimal pr-4 space-y-1 text-slate-300">
                  <li>افتح الرابط في متصفح <strong>Safari</strong>.</li>
                  <li>اضغط على زر <strong>المشاركة (المربع مع السهم للأعلى)</strong> أسفل الشاشة.</li>
                  <li>اختر <strong>«إضافة إلى الصفحة الرئيسية» (Add to Home Screen)</strong> ثم اضغط إضافة.</li>
                </ol>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs text-slate-200">
                <div className="font-bold text-white">طريقة التثبيت على الأندرويد والكمبيوتر:</div>
                <ol className="list-decimal pr-4 space-y-1 text-slate-300">
                  <li>افتح الرابط في متصفح <strong>Chrome</strong> أو <strong>Edge</strong>.</li>
                  <li>على الجوال: اضغط قائمة المتصفح <strong>⋮</strong> ثم <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</li>
                  <li>على الكمبيوتر: اضغط أيقونة التثبيت في شريط العنوان بالأعلى.</li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-xl bg-amber-950/95 border border-amber-500/50 text-amber-200 text-xs font-bold flex items-center gap-2 shadow-lg backdrop-blur-sm">
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>وضع بدون نت — اللعب الفردي يعمل ومحفوظ على جهازك</span>
    </div>
  );
}
