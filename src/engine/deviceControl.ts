import { useEffect, useState } from 'react';
import {
  ControlDeviceMode,
  CustomControlsConfig,
  GamepadActionKey,
  KeyboardActionKey,
  MobileControlId,
} from '../types/career';

const STORAGE_KEY = 'legend_career_device_mode_v1';
const CHOSEN_KEY = 'legend_career_device_chosen_v1';
const CONTROLS_CFG_KEY = 'legend_career_controls_cfg_v1';

const modeListeners = new Set<(mode: ControlDeviceMode) => void>();
const cfgListeners = new Set<(cfg: CustomControlsConfig) => void>();

export const DEFAULT_CONTROLS_CONFIG: CustomControlsConfig = {
  keyboard: {
    moveUp: 'KeyW',
    moveDown: 'KeyS',
    moveLeft: 'KeyA',
    moveRight: 'KeyD',
    aimUp: 'ArrowUp',
    aimDown: 'ArrowDown',
    aimLeft: 'ArrowLeft',
    aimRight: 'ArrowRight',
    pass: 'Space',
    through: 'KeyK',
    shoot: 'KeyL',
    tackle: 'KeyE',
    roughTackle: 'KeyR',
    handball: 'KeyH',
    sprint: 'ShiftLeft',
    camera: 'KeyC',
  },
  gamepad: {
    pass: 0, // A / Cross
    shoot: 1, // B / Circle
    through: 3, // Y / Triangle
    tackle: 4, // LB / L1
    roughTackle: 6, // LT / L2
    handball: 8, // Share / Select
    sprint: 5, // RB / R1
    camera: 9, // Start / Options
  },
  mobileLayout: {
    moveStick: { xPct: 12, yPct: 68, scale: 1 },
    sprint: { xPct: 24, yPct: 83, scale: 1 },
    aimStick: { xPct: 88, yPct: 77, scale: 1 },
    shoot: { xPct: 75, yPct: 68, scale: 1.08 },
    pass: { xPct: 66, yPct: 79, scale: 1 },
    through: { xPct: 76, yPct: 84, scale: 0.96 },
    tackle: { xPct: 63, yPct: 64, scale: 0.94 },
    roughTackle: { xPct: 86, yPct: 54, scale: 0.9 },
    handball: { xPct: 74, yPct: 51, scale: 0.9 },
    camera: { xPct: 92, yPct: 24, scale: 0.9 },
  },
};

export function cloneDefaultControlsConfig(): CustomControlsConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONTROLS_CONFIG)) as CustomControlsConfig;
}

export function getSavedControlsConfig(): CustomControlsConfig {
  try {
    const raw = localStorage.getItem(CONTROLS_CFG_KEY);
    if (!raw) return cloneDefaultControlsConfig();
    const parsed = JSON.parse(raw) as Partial<CustomControlsConfig>;
    return {
      keyboard: { ...DEFAULT_CONTROLS_CONFIG.keyboard, ...(parsed.keyboard ?? {}) },
      gamepad: { ...DEFAULT_CONTROLS_CONFIG.gamepad, ...(parsed.gamepad ?? {}) },
      mobileLayout: {
        ...DEFAULT_CONTROLS_CONFIG.mobileLayout,
        ...(parsed.mobileLayout ?? {}),
      },
    };
  } catch {
    return cloneDefaultControlsConfig();
  }
}

export function saveControlsConfig(cfg: CustomControlsConfig): void {
  try {
    localStorage.setItem(CONTROLS_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage failures
  }
  cfgListeners.forEach((fn) => fn(cfg));
}

export function resetControlsConfig(): CustomControlsConfig {
  const fresh = cloneDefaultControlsConfig();
  saveControlsConfig(fresh);
  return fresh;
}

export function useControlsConfig(): [CustomControlsConfig, (cfg: CustomControlsConfig) => void] {
  const [cfg, setCfg] = useState<CustomControlsConfig>(() => getSavedControlsConfig());

  useEffect(() => {
    const onUpdate = (next: CustomControlsConfig) => setCfg(next);
    cfgListeners.add(onUpdate);
    return () => {
      cfgListeners.delete(onUpdate);
    };
  }, []);

  return [cfg, saveControlsConfig];
}

export const KEYBOARD_ACTION_LABELS: Record<KeyboardActionKey, string> = {
  moveUp: 'المشي للأمام',
  moveDown: 'المشي للخلف',
  moveLeft: 'المشي يسار',
  moveRight: 'المشي يمين',
  aimUp: 'توجيه التسديد/التمرير للأعلى',
  aimDown: 'توجيه التسديد/التمرير للأسفل',
  aimLeft: 'توجيه التسديد/التمرير يسار',
  aimRight: 'توجيه التسديد/التمرير يمين',
  pass: 'تمرير / طلب كرة',
  through: 'تمريرة بينية',
  shoot: 'تسديد (نقر أو ضغط مطول)',
  tackle: 'افتكاك نظيف',
  roughTackle: 'تكسير عنيف',
  handball: 'لمسة يد',
  sprint: 'ركض سريع (سبرنت)',
  camera: 'تبديل الكاميرا',
};

export const GAMEPAD_ACTION_LABELS: Record<GamepadActionKey, string> = {
  pass: 'تمرير / طلب كرة',
  shoot: 'تسديد',
  through: 'تمريرة بينية',
  tackle: 'افتكاك نظيف',
  roughTackle: 'تكسير عنيف',
  handball: 'لمسة يد',
  sprint: 'ركض سريع (سبرنت)',
  camera: 'تبديل الكاميرا',
};

export const MOBILE_CONTROL_LABELS: Record<MobileControlId, { label: string; color: string }> = {
  moveStick: { label: 'أسهم المشي', color: '#10b981' },
  aimStick: { label: 'التوجيه (بالضغط)', color: '#0ea5e9' },
  sprint: { label: 'سبرنت', color: '#f59e0b' },
  pass: { label: 'تمرير', color: '#0284c7' },
  shoot: { label: 'تسديد', color: '#059669' },
  through: { label: 'بينية', color: '#4f46e5' },
  tackle: { label: 'افتكاك', color: '#d97706' },
  roughTackle: { label: 'تكسير', color: '#e11d48' },
  handball: { label: 'يد', color: '#9333ea' },
  camera: { label: 'كاميرا', color: '#475569' },
};

export function formatKeyCodeLabel(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export const GAMEPAD_BUTTON_NAMES: Array<{ index: number; label: string }> = [
  { index: 0, label: '✕ / A (أسفل)' },
  { index: 1, label: '○ / B (يمين)' },
  { index: 2, label: '□ / X (يسار)' },
  { index: 3, label: '△ / Y (أعلى)' },
  { index: 4, label: 'L1 / LB' },
  { index: 5, label: 'R1 / RB' },
  { index: 6, label: 'L2 / LT' },
  { index: 7, label: 'R2 / RT' },
  { index: 8, label: 'Share / Back' },
  { index: 9, label: 'Options / Start' },
  { index: 10, label: 'L3 (ضغط العصا اليسرى)' },
  { index: 11, label: 'R3 (ضغط العصا اليمنى)' },
  { index: 12, label: 'D-Pad أعلى' },
  { index: 13, label: 'D-Pad أسفل' },
  { index: 14, label: 'D-Pad يسار' },
  { index: 15, label: 'D-Pad يمين' },
];

export function formatGamepadButtonLabel(idx: number): string {
  return GAMEPAD_BUTTON_NAMES.find((b) => b.index === idx)?.label ?? `زر ${idx}`;
}

export function getSavedDeviceMode(): ControlDeviceMode {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'mobile' || val === 'gamepad' || val === 'keyboard') {
      return val;
    }
    if (typeof window !== 'undefined' && 'ontouchstart' in window && window.innerWidth <= 920) {
      return 'mobile';
    }
  } catch {
    // ignore storage failures
  }
  return 'keyboard';
}

export function hasChosenDeviceBefore(): boolean {
  try {
    return localStorage.getItem(CHOSEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function setSavedDeviceMode(mode: ControlDeviceMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
    localStorage.setItem(CHOSEN_KEY, '1');
  } catch {
    // ignore storage failures
  }
  modeListeners.forEach((fn) => fn(mode));
}

export function markDeviceChosen(mode: ControlDeviceMode): void {
  setSavedDeviceMode(mode);
}

export function useDeviceMode(): [ControlDeviceMode, (mode: ControlDeviceMode) => void] {
  const [mode, setMode] = useState<ControlDeviceMode>(() => getSavedDeviceMode());

  useEffect(() => {
    const onUpdate = (next: ControlDeviceMode) => setMode(next);
    modeListeners.add(onUpdate);
    return () => {
      modeListeners.delete(onUpdate);
    };
  }, []);

  return [mode, setSavedDeviceMode];
}

export function tryLockLandscape(): void {
  try {
    const orient = screen?.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
    if (orient && typeof orient.lock === 'function') {
      orient.lock('landscape').catch(() => {
        // Browsers require fullscreen/PWA for hard orientation lock; overlay handles fallback
      });
    }
  } catch {
    // ignore
  }
}

export function tryUnlockOrientation(): void {
  try {
    const orient = screen?.orientation as { unlock?: () => void } | undefined;
    if (orient && typeof orient.unlock === 'function') {
      orient.unlock();
    }
  } catch {
    // ignore
  }
}

export interface GamepadSnapshot {
  connected: boolean;
  name: string;
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  sprint: boolean;
  pass: boolean;
  through: boolean;
  shoot: boolean;
  tackle: boolean;
  roughTackle: boolean;
  handball: boolean;
  cameraToggle: boolean;
}

export function readGamepadSnapshot(cfg?: CustomControlsConfig): GamepadSnapshot {
  const empty: GamepadSnapshot = {
    connected: false,
    name: '',
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    sprint: false,
    pass: false,
    through: false,
    shoot: false,
    tackle: false,
    roughTackle: false,
    handball: false,
    cameraToggle: false,
  };

  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return empty;
  }

  const pads = navigator.getGamepads();
  let pad: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i]?.connected) {
      pad = pads[i];
      break;
    }
  }
  if (!pad) return empty;

  const g = cfg?.gamepad ?? getSavedControlsConfig().gamepad;
  const dz = (v: number, threshold = 0.18) => (Math.abs(v) < threshold ? 0 : v);
  const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);

  let moveX = dz(pad.axes[0] ?? 0);
  let moveZ = dz(pad.axes[1] ?? 0);
  if (btn(14)) moveX = -1;
  if (btn(15)) moveX = 1;
  if (btn(12)) moveZ = -1;
  if (btn(13)) moveZ = 1;

  const aimX = dz(pad.axes[2] ?? 0, 0.22);
  const aimZ = dz(pad.axes[3] ?? 0, 0.22);

  return {
    connected: true,
    name: pad.id || 'Controller',
    moveX,
    moveZ,
    aimX,
    aimZ,
    sprint: btn(g.sprint) || (g.sprint === 5 && btn(7)),
    pass: btn(g.pass),
    through: btn(g.through),
    shoot: btn(g.shoot),
    tackle: btn(g.tackle),
    roughTackle: btn(g.roughTackle),
    handball: btn(g.handball),
    cameraToggle: btn(g.camera),
  };
}
