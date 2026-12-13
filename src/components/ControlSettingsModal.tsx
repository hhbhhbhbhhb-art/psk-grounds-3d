import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Keyboard, RotateCcw, SlidersHorizontal, Smartphone, X } from 'lucide-react';
import {
  formatGamepadButtonLabel,
  formatKeyCodeLabel,
  GAMEPAD_ACTION_LABELS,
  GAMEPAD_BUTTON_NAMES,
  KEYBOARD_ACTION_LABELS,
  MOBILE_CONTROL_LABELS,
  resetControlsConfig,
  useControlsConfig,
  useDeviceMode,
} from '../engine/deviceControl';
import {
  GamepadActionKey,
  KeyboardActionKey,
  MobileControlId,
} from '../types/career';

interface ControlSettingsModalProps {
  onClose: () => void;
}

export default function ControlSettingsModal({ onClose }: ControlSettingsModalProps) {
  const [deviceMode, setDeviceMode] = useDeviceMode();
  const [cfg, saveCfg] = useControlsConfig();
  const [activeTab, setActiveTab] = useState<'mobile' | 'keyboard' | 'gamepad'>(() => deviceMode);
  const [listeningKey, setListeningKey] = useState<KeyboardActionKey | null>(null);
  const [listeningGamepad, setListeningGamepad] = useState<GamepadActionKey | null>(null);
  const [selectedMobileId, setSelectedMobileId] = useState<MobileControlId>('shoot');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingIdRef = useRef<MobileControlId | null>(null);

  // Keyboard rebind capture
  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKey(null);
        return;
      }
      saveCfg({
        ...cfg,
        keyboard: {
          ...cfg.keyboard,
          [listeningKey]: e.code,
        },
      });
      setListeningKey(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningKey, cfg, saveCfg]);

  // Gamepad live press capture
  useEffect(() => {
    if (!listeningGamepad) return;
    let rafId = 0;
    const prevPressed = new Set<number>();
    const initialPads = navigator.getGamepads?.() ?? [];
    for (const p of initialPads) {
      p?.buttons.forEach((b, idx) => {
        if (b.pressed) prevPressed.add(idx);
      });
    }

    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      for (const p of pads) {
        if (!p?.connected) continue;
        for (let idx = 0; idx < p.buttons.length; idx++) {
          if (p.buttons[idx]?.pressed && !prevPressed.has(idx)) {
            saveCfg({
              ...cfg,
              gamepad: {
                ...cfg.gamepad,
                [listeningGamepad]: idx,
              },
            });
            setListeningGamepad(null);
            return;
          }
        }
      }
      rafId = requestAnimationFrame(poll);
    };
    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [listeningGamepad, cfg, saveCfg]);

  const updateMobilePosFromPointer = (clientX: number, clientY: number) => {
    const id = draggingIdRef.current;
    const stage = stageRef.current;
    if (!id || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.round(Math.min(94, Math.max(6, ((clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.round(Math.min(92, Math.max(10, ((clientY - rect.top) / rect.height) * 100)));
    saveCfg({
      ...cfg,
      mobileLayout: {
        ...cfg.mobileLayout,
        [id]: {
          ...cfg.mobileLayout[id],
          xPct,
          yPct,
        },
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-3xl bg-[#0d1522] border border-slate-700 rounded-2xl p-4 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                إعدادات وتخصيص أزرار التحكم
              </h2>
              <p className="text-[11px] text-slate-400">
                غيّر أماكن أزرار الجوال أو خصص أزرار الكيبورد ويدة التحكم كما يناسبك
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector + Active Device Quick Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5 p-1 rounded-xl bg-[#080d14] border border-slate-800 w-full sm:w-auto">
            {(
              [
                { id: 'mobile', label: 'الجوال (الأماكن)', icon: Smartphone },
                { id: 'keyboard', label: 'الكيبورد', icon: Keyboard },
                { id: 'gamepad', label: 'يدة التحكم', icon: Gamepad2 },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setDeviceMode(t.id);
                  }}
                  className={`flex-1 sm:flex-none min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => resetControlsConfig()}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            إعادة للوضع الافتراضي
          </button>
        </div>

        {/* MOBILE DRAGGABLE LAYOUT EDITOR */}
        {activeTab === 'mobile' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-300 bg-[#080d14] border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <span>اسحب أي زر أو أسهم المشي في المعاينة التالية لتضعها في المكان المناسب لك أثناء اللعب بالعرض (التوجيه على الجوال بالضغط على الشاشة):</span>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">حجم ({MOBILE_CONTROL_LABELS[selectedMobileId].label}):</span>
                <input
                  type="range"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={cfg.mobileLayout[selectedMobileId].scale}
                  onChange={(e) => {
                    const nextScale = Number(e.target.value);
                    saveCfg({
                      ...cfg,
                      mobileLayout: {
                        ...cfg.mobileLayout,
                        [selectedMobileId]: {
                          ...cfg.mobileLayout[selectedMobileId],
                          scale: nextScale,
                        },
                      },
                    });
                  }}
                  className="w-24 accent-emerald-500"
                />
              </div>
            </div>

            <div
              ref={stageRef}
              onPointerMove={(e) => {
                if (!draggingIdRef.current) return;
                e.preventDefault();
                updateMobilePosFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                draggingIdRef.current = null;
              }}
              onPointerCancel={() => {
                draggingIdRef.current = null;
              }}
              className="relative w-full aspect-[16/9] rounded-2xl border-2 border-emerald-500/40 bg-gradient-to-b from-emerald-950/60 to-[#06120c] overflow-hidden select-none touch-none"
            >
              {/* Pitch visual reference lines */}
              <div className="absolute inset-3 border border-white/15 rounded-lg pointer-events-none" />
              <div className="absolute top-3 bottom-3 left-1/2 w-px bg-white/15 pointer-events-none" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full border border-white/15 pointer-events-none" />
              <div className="absolute top-2 left-1/2 -translate-x-1/2 text-[10px] text-slate-400 pointer-events-none">
                معاينة شاشة المباراة (اسحب الأزرار هنا)
              </div>

              {(Object.keys(cfg.mobileLayout) as MobileControlId[])
                .filter((id) => id !== 'aimStick')
                .map((id) => {
                  const pos = cfg.mobileLayout[id];
                  const meta = MOBILE_CONTROL_LABELS[id];
                  const isDpad = id === 'moveStick';
                  const isSelected = selectedMobileId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        draggingIdRef.current = id;
                        setSelectedMobileId(id);
                        stageRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                      style={{
                        left: `${pos.xPct}%`,
                        top: `${pos.yPct}%`,
                        transform: `translate(-50%, -50%) scale(${pos.scale})`,
                        backgroundColor: isDpad ? 'rgba(15,23,42,0.9)' : meta.color,
                        borderColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.45)',
                      }}
                      className={`absolute border-2 text-white font-extrabold shadow-xl cursor-grab active:cursor-grabbing flex items-center justify-center touch-none ${
                        isDpad ? 'w-16 h-16 rounded-2xl text-[9px]' : 'w-11 h-11 rounded-full text-[10px]'
                      }`}
                    >
                      {isDpad ? (
                        <div dir="ltr" className="grid grid-cols-3 gap-0.5 leading-none items-center justify-items-center">
                          <span />
                          <span>▲</span>
                          <span />
                          <span>◀</span>
                          <span className="text-[7px] text-emerald-300">مشي</span>
                          <span>▶</span>
                          <span />
                          <span>▼</span>
                          <span />
                        </div>
                      ) : (
                        meta.label
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* KEYBOARD REBIND EDITOR */}
        {activeTab === 'keyboard' && (
          <div className="space-y-2">
            {listeningKey && (
              <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-400 text-xs font-bold text-amber-200 text-center">
                اضغط الآن على أي زر في الكيبورد لتعيينه لوظيفة «{KEYBOARD_ACTION_LABELS[listeningKey]}» (أو Esc للإلغاء)
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Object.keys(KEYBOARD_ACTION_LABELS) as KeyboardActionKey[]).map((action) => {
                const isListening = listeningKey === action;
                return (
                  <div
                    key={action}
                    className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold text-slate-200">
                      {KEYBOARD_ACTION_LABELS[action]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setListeningKey(isListening ? null : action)}
                      className={`min-h-[38px] min-w-[84px] px-3 py-1.5 rounded-lg text-xs font-extrabold font-mono-num border transition-colors ${
                        isListening
                          ? 'bg-amber-500 text-slate-950 border-amber-300 animate-pulse'
                          : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
                      }`}
                    >
                      {isListening ? 'اضغط زراً...' : formatKeyCodeLabel(cfg.keyboard[action])}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* GAMEPAD REBIND EDITOR */}
        {activeTab === 'gamepad' && (
          <div className="space-y-3">
            {listeningGamepad && (
              <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-400 text-xs font-bold text-amber-200 text-center">
                اضغط الآن على الزر المطلوب في يدة التحكم لتعيينه لوظيفة «{GAMEPAD_ACTION_LABELS[listeningGamepad]}»
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.keys(GAMEPAD_ACTION_LABELS) as GamepadActionKey[]).map((action) => {
                const isListening = listeningGamepad === action;
                const currentIdx = cfg.gamepad[action];
                return (
                  <div
                    key={action}
                    className="p-3 rounded-xl bg-[#080d14] border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {GAMEPAD_ACTION_LABELS[action]}
                      </span>
                      <button
                        type="button"
                        onClick={() => setListeningGamepad(isListening ? null : action)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          isListening
                            ? 'bg-amber-500 text-slate-950 animate-pulse'
                            : 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/35'
                        }`}
                      >
                        {isListening ? 'اضغط باليد...' : 'تعيين بالضغط'}
                      </button>
                    </div>
                    <select
                      value={currentIdx}
                      onChange={(e) => {
                        saveCfg({
                          ...cfg,
                          gamepad: {
                            ...cfg.gamepad,
                            [action]: Number(e.target.value),
                          },
                        });
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0d1522] border border-slate-700 text-xs text-slate-200"
                    >
                      {GAMEPAD_BUTTON_NAMES.map((btn) => (
                        <option key={btn.index} value={btn.index}>
                          {btn.label}
                        </option>
                      ))}
                    </select>
                    <div className="text-[10px] text-slate-400">
                      المحدد: {formatGamepadButtonLabel(currentIdx)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
