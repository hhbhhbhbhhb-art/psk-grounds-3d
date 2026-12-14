import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getClubById } from '../../engine/careerLogic';
import {
  animatePlayerRig,
  animateStadiumEnvironment,
  applySceneWeatherAtmosphere,
  createPlayerModel,
  createSoccerBall,
  createStadiumEnvironment,
  PlayerRig,
} from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import {
  MysteryBoostType,
  OnlineActorSnapshot,
  OnlineMatchRule,
  OnlineMatchSnapshot,
  OnlineRoomState,
  PenaltyCorner,
} from '../../types/career';
import {
  formatKeyCodeLabel,
  readGamepadSnapshot,
  tryLockLandscape,
  useControlsConfig,
  useDeviceMode,
} from '../../engine/deviceControl';
import {
  ControlSettingsButton,
  DeviceSwitcherCompact,
  MobileLandscapeGuard,
  VirtualJoystick,
} from '../DeviceControlSelector';
import { soundFX } from '../../utils/audio';
import PenaltyShootout3D from './PenaltyShootout3D';

const MYSTERY_BOOST_HUD: Record<Exclude<MysteryBoostType, 'none'>, { label: string; color: string }> = {
  speed: { label: '⚡ سرعة خارقة', color: '#38bdf8' },
  shooting: { label: '🚀 تسديد صاروخي', color: '#f97316' },
  dribble: { label: '🪄 مغناطيس ومراوغة', color: '#a855f7' },
  double_goal: { label: '💎 الهدف = 2', color: '#eab308' },
  mega_goal: { label: '🔥 الهدف = 3', color: '#ef4444' },
};

const ONLINE_RULE_BADGE: Record<OnlineMatchRule, string> = {
  normal: 'مباراة عادية',
  standard: 'مباراة عادية',
  mystery_ball: 'الكرة الغامضة 🔮',
  no_rules: 'بدون قوانين 💥',
  headers_volleys: 'رأسيات وطائرات ✈️',
  long_range: 'تسديد بعيد ×2 🚀',
};

interface OnlineMatch3DProps {
  room: OnlineRoomState;
  match: OnlineMatchSnapshot;
  liveMatchRef?: { current: OnlineMatchSnapshot | null };
  myAccountId: string;
  isHost: boolean;
  onSendInput: (payload: {
    moveX: number;
    moveZ: number;
    sprint: boolean;
    aimX: number;
    aimZ: number;
    action?: 'pass' | 'through' | 'shoot' | 'tackle';
    power?: number;
  }) => void;
  onSendPenaltyKick?: (corner: PenaltyCorner) => void;
  onSendPenaltyDive?: (corner: PenaltyCorner) => void;
  onCloseMatch: () => void;
}

const PITCH_W = 54;
const PITCH_L = 84;
const HALF_L = PITCH_L / 2;

export default function OnlineMatch3D({
  room,
  match,
  liveMatchRef,
  myAccountId,
  isHost,
  onSendInput,
  onSendPenaltyKick,
  onSendPenaltyDive,
  onCloseMatch,
}: OnlineMatch3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const matchRef = useRef<OnlineMatchSnapshot>(match);
  matchRef.current = liveMatchRef?.current ?? match;

  const sendInputRef = useRef(onSendInput);
  sendInputRef.current = onSendInput;

  const [deviceMode] = useDeviceMode();
  const [controls] = useControlsConfig();
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  const [cameraMode, setCameraMode] = useState<'pro' | 'broadcast'>('pro');
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;

  const [hudOpen, setHudOpen] = useState(true);
  const prevBannerRef = useRef<string | null>(null);

  const touchCtrlRef = useRef({ moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, sprint: false });
  const myTeam = room.players.find((p) => p.accountId === myAccountId)?.team ?? 'home';
  const myTeamRef = useRef<'home' | 'away'>(myTeam);
  myTeamRef.current = myTeam;
  const activeWeather = match.weather ?? room.weather ?? 'clear';

  useEffect(() => {
    if (deviceMode === 'mobile') {
      tryLockLandscape();
    }
  }, [deviceMode]);

  useEffect(() => {
    if (match.banner && match.banner !== prevBannerRef.current) {
      if (match.banner.includes('هدف')) {
        soundFX.playGoalCheer();
      }
    }
    prevBannerRef.current = match.banner;
  }, [match.banner]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const homeClub = getClubById(room.clubId);
    const awayClub = getClubById(room.opponentId);
    const awayPrimary =
      awayClub.primaryColor === homeClub.primaryColor ? '#e11d48' : awayClub.primaryColor;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const isMobilePerf = window.innerWidth < 900 || deviceMode === 'mobile';
    if (isMobilePerf) {
      renderer.setPixelRatio(1);
    }
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07101c');
    scene.fog = new THREE.FogExp2('#07101c', 0.0068);
    if (!isMobilePerf) {
      setupEnvironment(scene);
    }

    const weatherFX = applySceneWeatherAtmosphere(scene, activeWeather);

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || 1000) / (container.clientHeight || 600),
      0.1,
      280
    );
    camera.position.set(0, 16, 28);

    const hemi = new THREE.HemisphereLight(
      activeWeather === 'night' ? '#93c5fd' : '#bae6fd',
      '#0f172a',
      activeWeather === 'night' ? 0.55 : activeWeather === 'rain' ? 0.65 : 0.9
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      activeWeather === 'night' ? '#e2e8f0' : '#fffbeb',
      activeWeather === 'night' ? 1.15 : activeWeather === 'rain' ? 1.3 : 1.9
    );
    sun.position.set(28, 42, 24);
    sun.castShadow = !isSoftwareGl && !isMobilePerf;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const stadium = createStadiumEnvironment({
      pitchWidth: PITCH_W,
      pitchLength: PITCH_L,
      homeColor: homeClub.primaryColor,
      awayColor: awayPrimary,
      maxAniso,
      crowdCount: isMobilePerf ? 80 : 220,
      weather: activeWeather,
    });
    scene.add(stadium);

    const ball = createSoccerBall(maxAniso);
    ball.position.set(0, 0.24, 0);
    scene.add(ball);

    const mysteryAuraMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    const mysteryAura = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.88, 28), mysteryAuraMat);
    mysteryAura.rotation.x = -Math.PI / 2;
    mysteryAura.position.set(0, 0.05, 0);
    mysteryAura.visible = false;
    scene.add(mysteryAura);

    const aimGuideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.06, 0),
      new THREE.Vector3(0, 0.06, -1),
    ]);
    const aimGuideMat = new THREE.LineBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.72,
    });
    const aimGuideLine = new THREE.Line(aimGuideGeo, aimGuideMat);
    aimGuideLine.visible = false;
    scene.add(aimGuideLine);

    const actorRigs = new Map<string, PlayerRig>();

    const ensureActorRig = (snap: OnlineActorSnapshot): PlayerRig => {
      const existing = actorRigs.get(snap.id);
      if (existing) return existing;

      const isMine = snap.accountId === myAccountId;
      const isFriend = Boolean(snap.accountId && !isMine);
      const isRival = isFriend && snap.team !== myTeamRef.current;
      const rig = createPlayerModel({
        appearance: snap.appearance ?? {
          skinTone: snap.num % 2 === 0 ? '#d9a47c' : '#8b5737',
          hairStyle: snap.num % 2 === 0 ? 'short' : 'fade',
          hairColor: '#18181b',
          facialHair: 'stubble',
          bootColor: isMine ? '#10b981' : isRival ? '#f43f5e' : '#38bdf8',
        },
        primaryColor:
          snap.role === 'gk'
            ? snap.team === 'home'
              ? '#f59e0b'
              : '#84cc16'
            : snap.team === 'home'
              ? homeClub.primaryColor
              : awayPrimary,
        secondaryColor:
          snap.team === 'home' ? homeClub.secondaryColor : awayClub.secondaryColor,
        jerseyNumber: snap.num,
        maxAniso,
        highlightRingColor: isMine ? '#10b981' : isRival ? '#f43f5e' : isFriend ? '#38bdf8' : undefined,
      });
      rig.root.position.set(snap.x, 0, snap.z);
      rig.root.rotation.y = snap.rotY;
      scene.add(rig.root);
      actorRigs.set(snap.id, rig);
      return rig;
    };

    matchRef.current.actors.forEach(ensureActorRig);

    const keys: Record<string, boolean> = {};
    let charging = false;
    let chargeVal = 0.45;
    const prevPad = {
      pass: false,
      through: false,
      shoot: false,
      tackle: false,
      cam: false,
    };

    const readInputs = () => {
      const cfg = controlsRef.current;
      const kb = cfg.keyboard;
      const gp = readGamepadSnapshot(cfg);
      let moveX = touchCtrlRef.current.moveX + gp.moveX;
      let moveZ = touchCtrlRef.current.moveZ + gp.moveZ;
      if (keys[kb.moveLeft] || keys['KeyA']) moveX -= 1;
      if (keys[kb.moveRight] || keys['KeyD']) moveX += 1;
      if (keys[kb.moveUp] || keys['KeyW']) moveZ -= 1;
      if (keys[kb.moveDown] || keys['KeyS']) moveZ += 1;

      let aimX = touchCtrlRef.current.aimX + gp.aimX;
      let aimZ = touchCtrlRef.current.aimZ + gp.aimZ;
      if (keys[kb.aimLeft] || keys['ArrowLeft']) aimX -= 1;
      if (keys[kb.aimRight] || keys['ArrowRight']) aimX += 1;
      if (keys[kb.aimUp] || keys['ArrowUp']) aimZ -= 1;
      if (keys[kb.aimDown] || keys['ArrowDown']) aimZ += 1;

      // In Pro camera, away team faces +Z so flip screen-relative axes naturally
      if (cameraModeRef.current === 'pro' && myTeamRef.current === 'away') {
        moveX = -moveX;
        moveZ = -moveZ;
        aimX = -aimX;
        aimZ = -aimZ;
      }

      const sprint = Boolean(
        keys[kb.sprint] ||
          keys['ShiftLeft'] ||
          keys['ShiftRight'] ||
          touchCtrlRef.current.sprint ||
          gp.sprint
      );
      return {
        moveX: THREE.MathUtils.clamp(moveX, -1, 1),
        moveZ: THREE.MathUtils.clamp(moveZ, -1, 1),
        sprint,
        aimX: THREE.MathUtils.clamp(aimX, -1, 1),
        aimZ: THREE.MathUtils.clamp(aimZ, -1, 1),
      };
    };

    const sendAction = (action: 'pass' | 'through' | 'shoot' | 'tackle', power?: number) => {
      const inp = readInputs();
      sendInputRef.current({ ...inp, action, power });
      soundFX.playKick(action === 'shoot' ? 0.85 : 0.55);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const kb = controlsRef.current.keyboard;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;
      if (e.code === kb.pass || e.code === 'Space' || e.code === 'KeyJ') {
        e.preventDefault();
        sendAction('pass');
      } else if (e.code === kb.through) {
        sendAction('through');
      } else if (e.code === kb.tackle || e.code === kb.roughTackle) {
        sendAction('tackle');
      } else if (e.code === kb.camera) {
        setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro'));
      } else if (e.code === kb.shoot && !charging) {
        charging = true;
        chargeVal = 0.48;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const kb = controlsRef.current.keyboard;
      keys[e.code] = false;
      if (e.code === kb.shoot && charging) {
        charging = false;
        sendAction('shoot', chargeVal);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = (container.clientWidth || 1000) / (container.clientHeight || 600);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 1000, container.clientHeight || 600);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);
    soundFX.playWhistle(false);

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;
    let lastSendTime = 0;

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.06);
      const elapsed = clock.elapsedTime;
      weatherFX.update(dt);

      if (charging) {
        chargeVal = Math.min(1, chargeVal + dt * 1.3);
      }

      const gpNow = readGamepadSnapshot(controlsRef.current);
      if (gpNow.connected && !matchRef.current.ended) {
        if (gpNow.pass && !prevPad.pass) sendAction('pass');
        if (gpNow.through && !prevPad.through) sendAction('through');
        if (gpNow.tackle && !prevPad.tackle) sendAction('tackle');
        if (gpNow.cameraToggle && !prevPad.cam) {
          setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro'));
        }
        if (gpNow.shoot && !prevPad.shoot && !charging) {
          charging = true;
          chargeVal = 0.48;
        }
        if (!gpNow.shoot && prevPad.shoot && charging) {
          charging = false;
          sendAction('shoot', chargeVal);
        }
      }
      prevPad.pass = gpNow.pass;
      prevPad.through = gpNow.through;
      prevPad.shoot = gpNow.shoot;
      prevPad.tackle = gpNow.tackle;
      prevPad.cam = gpNow.cameraToggle;

      if (elapsed - lastSendTime >= 0.08) {
        lastSendTime = elapsed;
        if (!matchRef.current.ended) {
          sendInputRef.current(readInputs());
        }
      }

      const cur = liveMatchRef?.current ?? matchRef.current;
      ball.position.x = THREE.MathUtils.damp(ball.position.x, cur.ball.x, 16, dt);
      ball.position.y = THREE.MathUtils.damp(ball.position.y, cur.ball.y, 16, dt);
      ball.position.z = THREE.MathUtils.damp(ball.position.z, cur.ball.z, 16, dt);

      if (cur.mysteryBoost && cur.mysteryBoost !== 'none') {
        mysteryAura.visible = true;
        mysteryAura.position.set(ball.position.x, 0.05, ball.position.z);
        mysteryAuraMat.color.set(MYSTERY_BOOST_HUD[cur.mysteryBoost].color);
        const s = 1 + Math.sin(elapsed * 8) * 0.16;
        mysteryAura.scale.set(s, s, 1);
      } else {
        mysteryAura.visible = false;
      }

      animateStadiumEnvironment(stadium, elapsed, Boolean(cur.banner?.includes('هدف')));

      let myActor: OnlineActorSnapshot | null = null;
      cur.actors.forEach((snap) => {
        if (snap.accountId === myAccountId) myActor = snap;
        const rig = ensureActorRig(snap);
        rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, snap.x, 14, dt);
        rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, snap.z, 14, dt);
        rig.root.rotation.y = snap.rotY;
        animatePlayerRig(rig, snap.speed, elapsed, snap.kickAnim);
      });

      const inp = readInputs();
      if (myActor && (inp.aimX !== 0 || inp.aimZ !== 0)) {
        const len = Math.hypot(inp.aimX, inp.aimZ) || 1;
        const linePos = aimGuideGeo.attributes.position as THREE.BufferAttribute;
        linePos.setXYZ(0, (myActor as OnlineActorSnapshot).x, 0.08, (myActor as OnlineActorSnapshot).z);
        linePos.setXYZ(
          1,
          (myActor as OnlineActorSnapshot).x + (inp.aimX / len) * 9,
          0.08,
          (myActor as OnlineActorSnapshot).z + (inp.aimZ / len) * 9
        );
        linePos.needsUpdate = true;
        aimGuideLine.visible = true;
      } else {
        aimGuideLine.visible = false;
      }

      const focusX =
        myActor && cameraModeRef.current === 'pro'
          ? (myActor as OnlineActorSnapshot).x * 0.65 + ball.position.x * 0.35
          : ball.position.x * 0.55;
      const focusZ =
        myActor && cameraModeRef.current === 'pro'
          ? (myActor as OnlineActorSnapshot).z * 0.65 + ball.position.z * 0.35
          : ball.position.z * 0.7;

      if (cameraModeRef.current === 'pro') {
        const zDir = myTeamRef.current === 'away' ? -1 : 1;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, focusX, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 12.5, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, focusZ + 17.5 * zDir, 5, dt);
        camera.lookAt(focusX, 0.7, focusZ - 6 * zDir);
      } else {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, 30, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 24, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, focusZ + 8, 4, dt);
        camera.lookAt(0, 0.5, focusZ);
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) frameId = afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [room.clubId, room.opponentId, myAccountId, activeWeather]);

  const homeClub = getClubById(room.clubId);
  const awayClub = getClubById(room.opponentId);

  const activeBoostInfo =
    match.mysteryBoost && match.mysteryBoost !== 'none'
      ? MYSTERY_BOOST_HUD[match.mysteryBoost]
      : null;
  const activeRule = match.rule ?? room.rule ?? 'standard';

  return (
    <div className="relative w-full h-screen bg-[#07101c] overflow-hidden select-none">
      <MobileLandscapeGuard />
      <div ref={mountRef} className="w-full h-full" />

      {/* Top HUD Collapse/Expand Toggle */}
      <button
        type="button"
        onClick={() => setHudOpen((v) => !v)}
        className="pointer-events-auto fixed top-2.5 left-2.5 z-30 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 hover:bg-slate-800 border border-slate-600/70 text-[11px] font-extrabold text-slate-200 shadow-lg backdrop-blur-sm"
      >
        {hudOpen ? '👁️ إخفاء الأعلى' : '👁️ إظهار الأعلى'}
      </button>

      {/* Top Scoreboard */}
      {hudOpen && (
      <div className="absolute top-10 inset-x-4 flex flex-wrap items-start justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-4 py-2 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-sky-400 whitespace-nowrap">
            {match.competitionLabel ?? `أونلاين · ${room.code}`}
          </span>
          {activeBoostInfo ? (
            <span
              className="px-2.5 py-0.5 rounded-md text-[11px] font-extrabold text-slate-950"
              style={{ backgroundColor: activeBoostInfo.color }}
            >
              {activeBoostInfo.label}
            </span>
          ) : (
            activeRule !== 'standard' && (
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[11px] font-bold">
                {ONLINE_RULE_BADGE[activeRule]}
              </span>
            )
          )}
          <div className="h-5 w-px bg-slate-700" />
          <div className="flex items-center gap-2">
            <span className="w-3 h-5 rounded-sm" style={{ backgroundColor: homeClub.primaryColor }} />
            <span className="font-bold text-sm text-white">{homeClub.shortName}</span>
          </div>
          <div className="px-3 py-1 rounded bg-slate-900 border border-slate-700 font-mono-num text-lg font-bold text-white">
            {match.homeGoals} - {match.awayGoals}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-white">{awayClub.shortName}</span>
            <span className="w-3 h-5 rounded-sm" style={{ backgroundColor: awayClub.primaryColor }} />
          </div>
          <div className="h-5 w-px bg-slate-700" />
          <div className="font-mono-num text-base font-bold text-emerald-400">{match.minute}&apos;</div>
        </div>

        <div className="pointer-events-auto bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-3 py-2 flex items-center gap-2 text-xs">
          <DeviceSwitcherCompact compact />
          <ControlSettingsButton compact />
          {room.players.map((p) => (
            <div key={p.accountId} className="hidden sm:flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  p.team === 'home' ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              <span className="font-bold text-white">{p.playerName}</span>
              <span className="font-mono-num text-amber-400">({p.goals})</span>
            </div>
          ))}
          {isHost && (
            <button
              onClick={onCloseMatch}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 whitespace-nowrap"
            >
              إنهاء
            </button>
          )}
        </div>
      </div>
      )}

      {match.banner && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 px-6 py-2.5 rounded-xl bg-emerald-600/95 border border-emerald-300/40 text-white font-display text-xl sm:text-2xl font-extrabold shadow-2xl text-center">
          {match.banner}
        </div>
      )}

      {/* Bottom Controls — Mobile Landscape Custom Touch Layout vs Rebindable Keyboard/Gamepad Dock */}
      {!match.ended &&
        !match.penaltyShootout &&
        (deviceMode === 'mobile' ? (
          <div className="pointer-events-none fixed inset-0 z-30 select-none">
            <div
              className="pointer-events-auto fixed -translate-x-1/2 -translate-y-1/2 touch-none"
              style={{
                left: `${controls.mobileLayout.moveStick.xPct}%`,
                top: `${controls.mobileLayout.moveStick.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.moveStick.scale})`,
              }}
            >
              <VirtualJoystick
                label="تحرك"
                size={104}
                onVector={(x, z) => {
                  touchCtrlRef.current.moveX = x;
                  touchCtrlRef.current.moveZ = z;
                }}
              />
            </div>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                touchCtrlRef.current.sprint = true;
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                touchCtrlRef.current.sprint = false;
              }}
              onPointerCancel={() => (touchCtrlRef.current.sprint = false)}
              onPointerLeave={() => (touchCtrlRef.current.sprint = false)}
              style={{
                left: `${controls.mobileLayout.sprint.xPct}%`,
                top: `${controls.mobileLayout.sprint.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.sprint.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[66px] min-h-[44px] px-3.5 py-2 rounded-full bg-amber-500 active:scale-95 text-slate-950 font-extrabold text-xs shadow-lg"
            >
              سرعة ⚡
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                soundFX.playKick(0.5);
                onSendInput({
                  moveX: touchCtrlRef.current.moveX,
                  moveZ: touchCtrlRef.current.moveZ,
                  sprint: touchCtrlRef.current.sprint,
                  aimX: touchCtrlRef.current.aimX,
                  aimZ: touchCtrlRef.current.aimZ,
                  action: 'pass',
                });
              }}
              style={{
                left: `${controls.mobileLayout.pass.xPct}%`,
                top: `${controls.mobileLayout.pass.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.pass.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[66px] min-h-[46px] px-4 py-2.5 rounded-xl bg-sky-600 active:bg-sky-400 text-white font-extrabold text-xs shadow-lg"
            >
              تمرير
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                soundFX.playKick(0.9);
                onSendInput({
                  moveX: touchCtrlRef.current.moveX,
                  moveZ: touchCtrlRef.current.moveZ,
                  sprint: touchCtrlRef.current.sprint,
                  aimX: touchCtrlRef.current.aimX,
                  aimZ: touchCtrlRef.current.aimZ,
                  action: 'shoot',
                  power: 0.8,
                });
              }}
              style={{
                left: `${controls.mobileLayout.shoot.xPct}%`,
                top: `${controls.mobileLayout.shoot.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.shoot.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[74px] min-h-[52px] px-4 py-3 rounded-2xl bg-emerald-600 active:bg-emerald-400 text-white font-extrabold text-sm shadow-xl border border-emerald-300/40"
            >
              تسديد
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                soundFX.playKick(0.6);
                onSendInput({
                  moveX: touchCtrlRef.current.moveX,
                  moveZ: touchCtrlRef.current.moveZ,
                  sprint: touchCtrlRef.current.sprint,
                  aimX: touchCtrlRef.current.aimX,
                  aimZ: touchCtrlRef.current.aimZ,
                  action: 'through',
                });
              }}
              style={{
                left: `${controls.mobileLayout.through.xPct}%`,
                top: `${controls.mobileLayout.through.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.through.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[64px] min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 active:bg-indigo-400 text-white font-bold text-xs shadow-lg"
            >
              بينية
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSendInput({
                  moveX: touchCtrlRef.current.moveX,
                  moveZ: touchCtrlRef.current.moveZ,
                  sprint: touchCtrlRef.current.sprint,
                  aimX: touchCtrlRef.current.aimX,
                  aimZ: touchCtrlRef.current.aimZ,
                  action: 'tackle',
                });
              }}
              style={{
                left: `${controls.mobileLayout.tackle.xPct}%`,
                top: `${controls.mobileLayout.tackle.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.tackle.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[64px] min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-600 active:bg-amber-400 text-white font-bold text-xs shadow-lg"
            >
              افتكاك
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro'));
              }}
              style={{
                left: `${controls.mobileLayout.camera.xPct}%`,
                top: `${controls.mobileLayout.camera.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controls.mobileLayout.camera.scale})`,
              }}
              className="pointer-events-auto fixed touch-none min-w-[54px] min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800/90 border border-slate-600 text-slate-200 font-bold text-[11px] shadow-lg"
            >
              كاميرا
            </button>
          </div>
        ) : (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[94vw]">
            <button
              onClick={() => setHudOpen((v) => !v)}
              className="px-3 py-1 rounded-t-lg bg-[#0b1320]/90 border border-b-0 border-slate-700 text-[11px] text-slate-300"
            >
              {hudOpen ? '▾ إخفاء التحكم' : '▴ إظهار التحكم'}
            </button>

            {hudOpen && (
              <div className="bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onSendInput({ moveX: 0, moveZ: 0, sprint: false, aimX: 0, aimZ: 0, action: 'pass' })}
                  className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
                >
                  تمرير ({deviceMode === 'gamepad' ? `زر ${controls.gamepad.pass}` : formatKeyCodeLabel(controls.keyboard.pass)})
                </button>
                <button
                  onClick={() => onSendInput({ moveX: 0, moveZ: 0, sprint: false, aimX: 0, aimZ: 0, action: 'through' })}
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  بينية ({deviceMode === 'gamepad' ? `زر ${controls.gamepad.through}` : formatKeyCodeLabel(controls.keyboard.through)})
                </button>
                <button
                  onClick={() => onSendInput({ moveX: 0, moveZ: 0, sprint: false, aimX: 0, aimZ: 0, action: 'shoot', power: 0.78 })}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  تسديد ({deviceMode === 'gamepad' ? `زر ${controls.gamepad.shoot}` : formatKeyCodeLabel(controls.keyboard.shoot)})
                </button>
                <button
                  onClick={() => onSendInput({ moveX: 0, moveZ: 0, sprint: false, aimX: 0, aimZ: 0, action: 'tackle' })}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  {activeRule === 'no_rules' ? 'تكسير عنيف 💥' : 'افتكاك'} ({deviceMode === 'gamepad' ? `زر ${controls.gamepad.tackle}` : formatKeyCodeLabel(controls.keyboard.tackle)})
                </button>
                <button
                  onClick={() => setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro'))}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs"
                >
                  كاميرا ({formatKeyCodeLabel(controls.keyboard.camera)})
                </button>
              </div>
            )}
          </div>
        ))}

      {/* Synchronized Interactive 3D Penalty Shootout */}
      {match.penaltyShootout && !match.ended && (
        <PenaltyShootout3D
          mode="online"
          homeName={homeClub.shortName}
          awayName={awayClub.shortName}
          homeColor={homeClub.primaryColor}
          awayColor={awayClub.primaryColor}
          playerAppearance={
            room.players.find((p) => p.accountId === myAccountId)?.appearance ?? {
              skinTone: '#d9a47c',
              hairStyle: 'short',
              hairColor: '#18181b',
              facialHair: 'stubble',
              bootColor: '#10b981',
            }
          }
          weather={activeWeather}
          onlinePenalty={match.penaltyShootout}
          myAccountId={myAccountId}
          isHost={isHost}
          onOnlineKickCorner={onSendPenaltyKick}
          onOnlineDiveCorner={onSendPenaltyDive}
        />
      )}

      {/* Match Ended Summary */}
      {match.ended && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0f172a] border border-slate-700 rounded-2xl p-6 text-center space-y-5">
            <div className="text-xs text-sky-400 font-semibold">
              {match.competitionLabel ?? 'نهاية المباراة الأونلاين'}
            </div>
            <div className="flex items-center justify-center gap-6 text-2xl font-extrabold text-white">
              <span>{homeClub.shortName}</span>
              <span className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-700 font-mono-num">
                {match.homeGoals} - {match.awayGoals}
              </span>
              <span>{awayClub.shortName}</span>
            </div>
            {match.penaltyHome !== undefined && match.penaltyAway !== undefined && (
              <div className="text-xs font-bold text-amber-300 font-mono-num">
                ركلات الترجيح: {match.penaltyHome} - {match.penaltyAway}
              </div>
            )}
            <div className="space-y-2 text-xs">
              {room.players.map((p) => (
                <div
                  key={p.accountId}
                  className="p-2.5 rounded-lg bg-[#080d14] border border-slate-800 flex items-center justify-between"
                >
                  <span className="font-bold text-white">{p.playerName}</span>
                  <span className="font-mono-num text-emerald-400">
                    {p.goals} أهداف · {p.assists} صناعة
                  </span>
                </div>
              ))}
            </div>
            {isHost ? (
              <button
                onClick={onCloseMatch}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                العودة لغرفة المهنة الأونلاين
              </button>
            ) : (
              <div className="text-xs text-slate-400">
                في انتظار قائد الغرفة للعودة إلى صالة المهنة الأونلاين...
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
