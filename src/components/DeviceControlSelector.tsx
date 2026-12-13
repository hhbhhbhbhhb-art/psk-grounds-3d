import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Keyboard, RotateCw, SlidersHorizontal, Smartphone } from 'lucide-react';
import { tryLockLandscape, useDeviceMode } from '../engine/deviceControl';
import { ControlDeviceMode } from '../types/career';
import ControlSettingsModal from './ControlSettingsModal';

export const DEVICE_LABELS: Record<ControlDeviceMode, { label: string; short: string; desc: string }> = {
  keyboard: {
    label: 'كيبورد وماوس (PC)',
    short: 'كيبورد',
    desc: 'WASD للمشي · الأسهم للتوجيه · أزرار قابلة للتخصيص بالكامل من الإعدادات',
  },
  mobile: {
    label: 'جوال / شاشة لمس',
    short: 'جوال',
    desc: 'عصا تحكم باللمس + أزرار مخصصة قابلة لتحريك أماكنها — بالعرض في المباريات وبالطول في باقي الشاشات',
  },
  gamepad: {
    label: 'يد تحكم (Controller)',
    short: 'يد تحكم',
    desc: 'عصا يسار للمشي · عصا يمين للتوجيه · تخصيص كامل لأزرار اليد',
  },
};

export function DevicePickerModal({
  onSelect,
  title = 'اختر جهاز اللعب وطريقة التحكم',
}: {
  onSelect: (mode: ControlDeviceMode) => void;
  title?: string;
}) {
  const [current] = useDeviceMode();

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#0d1522] border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="text-center space-y-1.5">
          <div className="text-xs font-bold text-emerald-400">تهيئة التحكم والجهاز</div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">{title}</h2>
          <p className="text-xs text-slate-400">
            يمكنك تغيير الجهاز وتخصيص أماكن وأزرار التحكم في أي وقت لاحق من الشريط العلوي.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              { id: 'keyboard', icon: Keyboard },
              { id: 'mobile', icon: Smartphone },
              { id: 'gamepad', icon: Gamepad2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = current === item.id;
            const info = DEVICE_LABELS[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                }}
                className={`p-4 rounded-xl border text-right flex flex-col justify-between gap-3 transition-all min-h-[44px] ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-400 shadow-lg'
                    : 'bg-[#080d14] border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-emerald-400">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="font-extrabold text-sm text-white">{info.label}</div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{info.desc}</p>
                </div>
                <span className="text-[11px] font-bold text-emerald-400">
                  {active ? '✓ محدد حالياً — متابعة' : 'اختيار هذا الجهاز ←'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function DeviceSwitcherCompact({ compact = false }: { compact?: boolean }) {
  const [deviceMode, setDeviceMode] = useDeviceMode();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const Icon =
    deviceMode === 'mobile' ? Smartphone : deviceMode === 'gamepad' ? Gamepad2 : Keyboard;

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((v) => !v)}
          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0d1522] border border-slate-700 hover:border-emerald-500/60 text-xs font-bold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          title="تغيير نوع الجهاز وتخصيص الأزرار"
        >
          <Icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{compact ? DEVICE_LABELS[deviceMode].short : `التحكم: ${DEVICE_LABELS[deviceMode].short}`}</span>
        </button>

        {open && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute left-0 top-full mt-2 w-64 z-50 rounded-xl bg-[#0b1320] border border-slate-700 shadow-2xl p-2 space-y-1"
          >
            <div className="px-2 py-1 text-[10px] text-slate-400 font-bold">
              تغيير جهاز اللعب فوراً
            </div>
            {(['keyboard', 'mobile', 'gamepad'] as const).map((m) => {
              const ItemIcon =
                m === 'mobile' ? Smartphone : m === 'gamepad' ? Gamepad2 : Keyboard;
              const active = deviceMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setDeviceMode(m);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[40px] px-2.5 py-2 rounded-lg text-right text-xs flex items-center gap-2 transition-colors ${
                    active
                      ? 'bg-emerald-600/25 text-emerald-300 font-bold'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <ItemIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{DEVICE_LABELS[m].label}</span>
                </button>
              );
            })}
            <div className="pt-1 mt-1 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-lg text-right text-xs font-bold text-amber-300 hover:bg-amber-500/15 flex items-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>تخصيص أماكن وأزرار التحكم</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {settingsOpen && <ControlSettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  );
}

export function ControlSettingsButton({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen(true)}
        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0d1522] border border-slate-700 hover:border-amber-500/60 text-amber-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
        title="تخصيص أماكن وأزرار التحكم"
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>الأزرار</span>}
      </button>
      {open && <ControlSettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function MobileLandscapeGuard({ forcePrompt = true }: { forcePrompt?: boolean }) {
  const [deviceMode, setDeviceMode] = useDeviceMode();
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const check = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    check();
    if (deviceMode === 'mobile') {
      tryLockLandscape();
    }
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, [deviceMode]);

  if (!forcePrompt || deviceMode !== 'mobile' || !isPortrait) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-[#060b12]/96 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-5">
      <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-400/50 flex items-center justify-center text-sky-400 animate-pulse">
        <RotateCw className="w-8 h-8" />
      </div>
      <div className="space-y-2 max-w-sm">
        <h3 className="text-xl font-extrabold text-white">اقلب الجوال بالعرض (الوضع الأفقي)</h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          تم تصميم شاشة المباريات والتدريبات على الجوال للعمل بالعرض لكي ترى الملعب بالكامل وتستخدم أزرار التحكم بسلاسة.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => tryLockLandscape()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
        >
          تثبيت الشاشة بالعرض
        </button>
        <button
          type="button"
          onClick={() => setDeviceMode('keyboard')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
        >
          تبديل إلى كيبورد
        </button>
      </div>
    </div>
  );
}

export function VirtualJoystick({
  label = 'تحرك',
  onVector,
  size = 104,
  accent = 'emerald',
}: {
  label?: string;
  onVector: (x: number, z: number) => void;
  size?: number;
  accent?: 'emerald' | 'sky';
}) {
  const dirsRef = useRef({ up: false, down: false, left: false, right: false });
  const [activeDirs, setActiveDirs] = useState({ up: false, down: false, left: false, right: false });

  const emit = (next: { up: boolean; down: boolean; left: boolean; right: boolean }) => {
    dirsRef.current = next;
    setActiveDirs(next);
    const x = (next.right ? 1 : 0) - (next.left ? 1 : 0);
    const z = (next.down ? 1 : 0) - (next.up ? 1 : 0);
    onVector(x, z);
  };

  const setDir = (dir: 'up' | 'down' | 'left' | 'right', pressed: boolean) => {
    if (dirsRef.current[dir] === pressed) return;
    emit({ ...dirsRef.current, [dir]: pressed });
  };

  const btnSize = Math.max(36, Math.round(size * 0.36));
  const accentRing = accent === 'sky' ? 'border-sky-400/60' : 'border-emerald-400/60';
  const activeBg = accent === 'sky' ? 'bg-sky-500 text-slate-950' : 'bg-emerald-500 text-slate-950';

  const renderArrowBtn = (dir: 'up' | 'down' | 'left' | 'right', icon: string) => (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        setDir(dir, true);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        setDir(dir, false);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        setDir(dir, false);
      }}
      onPointerLeave={(e) => {
        e.stopPropagation();
        setDir(dir, false);
      }}
      style={{ width: btnSize, height: btnSize }}
      className={`rounded-xl border ${accentRing} flex items-center justify-center text-sm font-extrabold shadow-lg select-none touch-none transition-colors ${
        activeDirs[dir] ? activeBg : 'bg-slate-950/85 text-white'
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div className="flex flex-col items-center gap-1 select-none touch-none">
      <div dir="ltr" className="grid grid-cols-3 gap-1 items-center justify-items-center">
        <div />
        {renderArrowBtn('up', '▲')}
        <div />
        {renderArrowBtn('left', '◀')}
        <div
          style={{ width: btnSize * 0.65, height: btnSize * 0.65 }}
          className="rounded-full bg-slate-900/60 border border-slate-700/60"
        />
        {renderArrowBtn('right', '▶')}
        <div />
        {renderArrowBtn('down', '▼')}
        <div />
      </div>
      <span className="text-[10px] font-bold text-slate-200 drop-shadow">{label}</span>
    </div>
  );
}
