import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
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
  OnlinePenaltyState,
  PenaltyCorner,
  PlayerAppearance,
  WeatherCondition,
} from '../../types/career';
import { soundFX } from '../../utils/audio';

const CORNERS: Array<{ id: PenaltyCorner; label: string; x: number; y: number }> = [
  { id: 'top_left', label: '↖ أعلى يسار', x: -2.85, y: 2.05 },
  { id: 'top_right', label: '↗ أعلى يمين', x: 2.85, y: 2.05 },
  { id: 'center', label: '● المنتصف', x: 0, y: 1.25 },
  { id: 'bottom_left', label: '↙ أسفل يسار', x: -2.9, y: 0.45 },
  { id: 'bottom_right', label: '↘ أسفل يمين', x: 2.9, y: 0.45 },
];

function getCornerCoords(c: PenaltyCorner): { x: number; y: number } {
  return CORNERS.find((item) => item.id === c) ?? { x: 0, y: 1.25 };
}

interface PenaltyShootout3DProps {
  mode: 'solo' | 'online';
  homeName: string;
  awayName: string;
  homeColor: string;
  awayColor: string;
  playerAppearance: PlayerAppearance;
  weather?: WeatherCondition;
  onSoloComplete?: (homePens: number, awayPens: number) => void;
  onlinePenalty?: OnlinePenaltyState | null;
  myAccountId?: string;
  isHost?: boolean;
  onOnlineKickCorner?: (corner: PenaltyCorner) => void;
  onOnlineDiveCorner?: (corner: PenaltyCorner) => void;
}

export default function PenaltyShootout3D({
  mode,
  homeName,
  awayName,
  homeColor,
  awayColor,
  playerAppearance,
  weather = 'night',
  onSoloComplete,
  onlinePenalty,
  myAccountId,
  isHost = false,
  onOnlineKickCorner,
  onOnlineDiveCorner,
}: PenaltyShootout3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [soloTurn, setSoloTurn] = useState<'player_kick' | 'player_save' | 'animating' | 'done'>(
    'player_kick'
  );
  const [soloHomeScore, setSoloHomeScore] = useState(0);
  const [soloAwayScore, setSoloAwayScore] = useState(0);
  const [soloHomeHistory, setSoloHomeHistory] = useState<boolean[]>([]);
  const [soloAwayHistory, setSoloAwayHistory] = useState<boolean[]>([]);
  const [soloBanner, setSoloBanner] = useState<string>('اختر زاوية التسديد ثم نفّذ الركلة!');
  const [selectedPower, setSelectedPower] = useState(78);

  const animTriggerRef = useRef<{
    active: boolean;
    progress: number;
    kickCorner: PenaltyCorner;
    diveCorner: PenaltyCorner;
    scored: boolean;
    kickingTeam: 'home' | 'away';
    onFinishAnim?: () => void;
  }>({
    active: false,
    progress: 0,
    kickCorner: 'center',
    diveCorner: 'center',
    scored: true,
    kickingTeam: 'home',
  });

  const lastOnlineOutcomeKeyRef = useRef<string>('');

  useEffect(() => {
    if (mode !== 'online' || !onlinePenalty?.lastOutcome) return;
    const o = onlinePenalty.lastOutcome;
    const key = `${onlinePenalty.homeHistory.length}_${onlinePenalty.awayHistory.length}_${o.shooterName}`;
    if (lastOnlineOutcomeKeyRef.current === key) return;
    lastOnlineOutcomeKeyRef.current = key;

    animTriggerRef.current = {
      active: true,
      progress: 0,
      kickCorner: o.kickCorner,
      diveCorner: o.diveCorner,
      scored: o.scored,
      kickingTeam: o.team,
    };
    if (o.scored) soundFX.playGoalCheer();
    else soundFX.playKick(0.9);
  }, [mode, onlinePenalty]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const weatherFX = applySceneWeatherAtmosphere(scene, weather);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 900) / Math.max(1, container.clientHeight || 550);
    const camera = new THREE.PerspectiveCamera(
      initAspect < 1 ? 64 : 48,
      initAspect,
      0.1,
      300
    );
    camera.position.set(0, 3.8, -14.8);
    camera.lookAt(0, 1.4, -33);

    const hemi = new THREE.HemisphereLight('#e0f2fe', '#14532d', weather === 'night' ? 0.55 : 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fffbeb', weather === 'night' ? 0.85 : 1.45);
    sun.position.set(22, 34, 14);
    sun.castShadow = !isSoftwareGl;
    scene.add(sun);

    const stadium = createStadiumEnvironment({
      pitchWidth: 48,
      pitchLength: 72,
      homeColor,
      awayColor,
      maxAniso,
      crowdCount: 420,
      weather,
    });
    scene.add(stadium);

    const ball = createSoccerBall(maxAniso);
    ball.position.set(0, 0.24, -22.2);
    scene.add(ball);

    const awayAppearance: PlayerAppearance = {
      skinTone: '#d99e74',
      hairStyle: 'short',
      hairColor: '#18181b',
      facialHair: 'stubble',
      bootColor: '#f59e0b',
    };

    const homeKickerRig: PlayerRig = createPlayerModel({
      appearance: playerAppearance,
      primaryColor: homeColor,
      secondaryColor: '#f8fafc',
      jerseyNumber: 10,
      maxAniso,
      highlightRingColor: '#10b981',
    });
    homeKickerRig.root.position.set(-1.3, 0, -18.5);
    homeKickerRig.root.rotation.y = Math.PI;
    scene.add(homeKickerRig.root);

    const awayKickerRig: PlayerRig = createPlayerModel({
      appearance: awayAppearance,
      primaryColor: awayColor === homeColor ? '#e11d48' : awayColor,
      secondaryColor: '#ffffff',
      jerseyNumber: 9,
      maxAniso,
      highlightRingColor: '#f43f5e',
    });
    awayKickerRig.root.position.set(-1.3, 0, -18.5);
    awayKickerRig.root.rotation.y = Math.PI;
    awayKickerRig.root.visible = false;
    scene.add(awayKickerRig.root);

    const awayGkRig: PlayerRig = createPlayerModel({
      appearance: awayAppearance,
      primaryColor: '#f59e0b',
      secondaryColor: '#0f172a',
      jerseyNumber: 1,
      maxAniso,
    });
    awayGkRig.root.position.set(0, 0, -33.2);
    scene.add(awayGkRig.root);

    const homeGkRig: PlayerRig = createPlayerModel({
      appearance: awayAppearance,
      primaryColor: '#10b981',
      secondaryColor: '#0f172a',
      jerseyNumber: 1,
      maxAniso,
    });
    homeGkRig.root.position.set(0, 0, -33.2);
    homeGkRig.root.visible = false;
    scene.add(homeGkRig.root);

    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: '#22c55e', side: THREE.DoubleSide })
    );
    reticle.position.set(0, 1.25, -33.5);
    scene.add(reticle);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      weatherFX.update(dt);
      animateStadiumEnvironment(
        stadium,
        elapsed,
        animTriggerRef.current.active && animTriggerRef.current.scored
      );

      const tr = animTriggerRef.current;
      const isHomeTurn = tr.active ? tr.kickingTeam === 'home' : true;
      homeKickerRig.root.visible = isHomeTurn;
      awayKickerRig.root.visible = !isHomeTurn;
      awayGkRig.root.visible = isHomeTurn;
      homeGkRig.root.visible = !isHomeTurn;

      const kickerRig = isHomeTurn ? homeKickerRig : awayKickerRig;
      const gkRig = isHomeTurn ? awayGkRig : homeGkRig;

      if (tr.active) {
        tr.progress += dt * 1.1;
        const p = Math.min(1, tr.progress);
        const kTarget = getCornerCoords(tr.kickCorner);
        const dTarget = getCornerCoords(tr.diveCorner);

        if (p < 0.36) {
          const rp = p / 0.36;
          kickerRig.root.position.set(-1.3 * (1 - rp), 0, -18.5 - rp * 3.1);
          kickerRig.root.rotation.y = Math.PI;
          animatePlayerRig(kickerRig, 7.5, elapsed, rp > 0.85 ? 0.25 : 0);
          ball.position.set(0, 0.24, -22.2);
          gkRig.root.position.set(Math.sin(elapsed * 5) * 0.25, 0, -33.2);
          gkRig.root.rotation.z = 0;
        } else {
          const fp = (p - 0.36) / 0.64;
          const endZ = tr.scored ? -34.5 : -33.0;
          const bx = THREE.MathUtils.lerp(0, kTarget.x, fp);
          const bz = THREE.MathUtils.lerp(-22.2, endZ, fp);
          const arc = Math.sin(fp * Math.PI) * 0.45;
          const by = THREE.MathUtils.lerp(0.24, kTarget.y, fp) + arc;
          ball.position.set(bx, Math.max(0.24, by), bz);
          ball.rotation.x -= dt * 18;

          const dp = Math.min(1, fp * 1.35);
          gkRig.root.position.x = THREE.MathUtils.lerp(0, dTarget.x * 0.92, dp);
          gkRig.root.position.y = Math.sin(dp * Math.PI) * (dTarget.y > 1.5 ? 0.72 : 0.28);
          gkRig.root.rotation.z = dTarget.x === 0 ? 0 : (dTarget.x > 0 ? -1.05 : 1.05) * dp;

          animatePlayerRig(kickerRig, 0.8, elapsed, Math.max(0, 0.25 - fp * 0.5));
        }

        camera.position.lerp(new THREE.Vector3(kTarget.x * 0.35, 3.2, -16.2), dt * 3);
        camera.lookAt(ball.position.x * 0.5, 1.3, -33);

        if (p >= 1) {
          tr.active = false;
          const cb = tr.onFinishAnim;
          tr.onFinishAnim = undefined;
          cb?.();
        }
      } else {
        kickerRig.root.position.set(-1.3, 0, -18.5);
        kickerRig.root.rotation.y = Math.PI;
        gkRig.root.position.set(Math.sin(elapsed * 2.6) * 0.35, 0, -33.2);
        gkRig.root.rotation.z = 0;
        ball.position.set(0, 0.24, -22.2);
        animatePlayerRig(kickerRig, 0, elapsed, 0);
        animatePlayerRig(gkRig, 1.2, elapsed, 0);
        camera.position.lerp(new THREE.Vector3(0, 3.8, -14.8), dt * 4);
        camera.lookAt(0, 1.4, -33);
      }

      reticle.scale.setScalar(1 + Math.sin(elapsed * 6) * 0.1);
      renderer.render(scene, camera);

      if (isSoftwareGl) frameId = afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const onResize = () => {
      if (!container) return;
      const aspect = (container.clientWidth || 900) / Math.max(1, container.clientHeight || 550);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 64 : 48;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 900, container.clientHeight || 550);
    };
    window.addEventListener('resize', onResize);

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [homeColor, awayColor, weather, playerAppearance]);

  const checkSoloFinished = (hHist: boolean[], aHist: boolean[], hScore: number, aScore: number): boolean => {
    const hCount = hHist.length;
    const aCount = aHist.length;
    if (hCount <= 5 && aCount <= 5) {
      const hRem = 5 - hCount;
      const aRem = 5 - aCount;
      if (hScore > aScore + aRem) return true;
      if (aScore > hScore + hRem) return true;
      if (hCount === 5 && aCount === 5 && hScore !== aScore) return true;
      return false;
    }
    return hCount === aCount && hScore !== aScore;
  };

  const handleSoloPlayerKick = (corner: PenaltyCorner) => {
    if (soloTurn !== 'player_kick' || animTriggerRef.current.active) return;
    const cornerList = CORNERS.map((c) => c.id);
    const aiDive = cornerList[Math.floor(Math.random() * cornerList.length)];
    const powerSweet = selectedPower >= 55 && selectedPower <= 92;
    const scored =
      aiDive !== corner
        ? selectedPower > 97
          ? false
          : true
        : !powerSweet
          ? false
          : Math.random() < 0.25;

    setSoloTurn('animating');
    setSoloBanner(scored ? 'جوووول رائع من نقطة الجزاء!' : 'تصدى الحارس للركلة!');
    if (scored) soundFX.playGoalCheer();
    else soundFX.playKick(0.9);

    animTriggerRef.current = {
      active: true,
      progress: 0,
      kickCorner: corner,
      diveCorner: aiDive,
      scored,
      kickingTeam: 'home',
      onFinishAnim: () => {
        const nextHScore = soloHomeScore + (scored ? 1 : 0);
        const nextHHist = [...soloHomeHistory, scored];
        setSoloHomeScore(nextHScore);
        setSoloHomeHistory(nextHHist);

        if (checkSoloFinished(nextHHist, soloAwayHistory, nextHScore, soloAwayScore)) {
          setSoloTurn('done');
          setSoloBanner(
            nextHScore > soloAwayScore
              ? `فاز ${homeName} بركلات الترجيح (${nextHScore} - ${soloAwayScore})!`
              : `فاز ${awayName} بركلات الترجيح (${nextHScore} - ${soloAwayScore})`
          );
        } else {
          setSoloTurn('player_save');
          setSoloBanner('دورك الآن كحارس مرمى: اختر زاوية الارتماء للتصدي!');
        }
      },
    };
  };

  const handleSoloPlayerDive = (diveCorner: PenaltyCorner) => {
    if (soloTurn !== 'player_save' || animTriggerRef.current.active) return;
    const cornerList = CORNERS.map((c) => c.id);
    const aiKick = cornerList[Math.floor(Math.random() * cornerList.length)];
    const saved = diveCorner === aiKick || (diveCorner === 'center' && aiKick === 'center');
    const scored = !saved;

    setSoloTurn('animating');
    setSoloBanner(saved ? '🧤 تصدٍ أسطوري منك!' : 'سجل الخصم الركلة!');
    if (scored) soundFX.playGoalCheer();
    else soundFX.playKick(0.9);

    animTriggerRef.current = {
      active: true,
      progress: 0,
      kickCorner: aiKick,
      diveCorner,
      scored,
      kickingTeam: 'away',
      onFinishAnim: () => {
        const nextAScore = soloAwayScore + (scored ? 1 : 0);
        const nextAHist = [...soloAwayHistory, scored];
        setSoloAwayScore(nextAScore);
        setSoloAwayHistory(nextAHist);

        if (checkSoloFinished(soloHomeHistory, nextAHist, soloHomeScore, nextAScore)) {
          setSoloTurn('done');
          setSoloBanner(
            soloHomeScore > nextAScore
              ? `فاز ${homeName} بركلات الترجيح (${soloHomeScore} - ${nextAScore})!`
              : `فاز ${awayName} بركلات الترجيح (${soloHomeScore} - ${nextAScore})`
          );
        } else {
          setSoloTurn('player_kick');
          setSoloBanner('دورك للتسديد: اختر الزاوية ونفّذ الركلة!');
        }
      },
    };
  };

  const displayHomeScore = mode === 'online' ? (onlinePenalty?.homeScore ?? 0) : soloHomeScore;
  const displayAwayScore = mode === 'online' ? (onlinePenalty?.awayScore ?? 0) : soloAwayScore;
  const displayHomeHist = mode === 'online' ? (onlinePenalty?.homeHistory ?? []) : soloHomeHistory;
  const displayAwayHist = mode === 'online' ? (onlinePenalty?.awayHistory ?? []) : soloAwayHistory;

  const isMyKickTurn =
    mode === 'online' &&
    onlinePenalty &&
    !onlinePenalty.winnerTeam &&
    ((onlinePenalty.shooterAccountId && onlinePenalty.shooterAccountId === myAccountId) ||
      (!onlinePenalty.shooterAccountId && isHost));

  const isMyDiveTurn =
    mode === 'online' &&
    onlinePenalty &&
    !onlinePenalty.winnerTeam &&
    ((onlinePenalty.keeperAccountId && onlinePenalty.keeperAccountId === myAccountId) ||
      (!onlinePenalty.keeperAccountId && isHost && !isMyKickTurn));

  return (
    <div className="relative w-full h-screen bg-[#060b12] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full" />

      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-[#0b1320]/92 border border-slate-700 rounded-2xl px-4 py-2.5 flex flex-col items-center gap-2 min-w-[290px] max-w-[94vw]">
        <div className="text-[11px] font-bold text-amber-400">⚽ ركلات الترجيح الحاسمة 3D</div>
        <div className="flex items-center gap-4 text-sm font-extrabold text-white">
          <span>{homeName}</span>
          <span className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono-num text-base">
            {displayHomeScore} - {displayAwayScore}
          </span>
          <span>{awayName}</span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="flex gap-1">
            {Array.from({ length: Math.max(5, displayHomeHist.length) }).map((_, i) => (
              <span
                key={i}
                className={`w-3 h-3 rounded-full border ${
                  displayHomeHist[i] === true
                    ? 'bg-emerald-500 border-emerald-300'
                    : displayHomeHist[i] === false
                      ? 'bg-rose-600 border-rose-300'
                      : 'bg-slate-800 border-slate-600'
                }`}
              />
            ))}
          </div>
          <span className="text-slate-500">|</span>
          <div className="flex gap-1">
            {Array.from({ length: Math.max(5, displayAwayHist.length) }).map((_, i) => (
              <span
                key={i}
                className={`w-3 h-3 rounded-full border ${
                  displayAwayHist[i] === true
                    ? 'bg-emerald-500 border-emerald-300'
                    : displayAwayHist[i] === false
                      ? 'bg-rose-600 border-rose-300'
                      : 'bg-slate-800 border-slate-600'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[94vw] max-w-xl bg-[#0b1320]/94 border border-slate-700 rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3 text-center">
        <div className="text-xs sm:text-sm font-extrabold text-white">
          {mode === 'online'
            ? onlinePenalty?.winnerTeam
              ? `انتهت ركلات الترجيح بفوز ${onlinePenalty.winnerTeam === 'home' ? homeName : awayName}!`
              : isMyKickTurn
                ? `دورك للتسديد (${onlinePenalty?.shooterName}): اختر الزاوية`
                : isMyDiveTurn
                  ? `دورك للحراسة (${onlinePenalty?.keeperName}): اختر زاوية الارتماء`
                  : `في انتظار تنفيذ الركلة (${onlinePenalty?.shooterName ?? ''} × ${onlinePenalty?.keeperName ?? ''})...`
            : soloBanner}
        </div>

        {mode === 'solo' && soloTurn === 'player_kick' && (
          <div className="flex items-center justify-center gap-3 text-xs">
            <span className="text-slate-400">قوة التسديد ({selectedPower}%):</span>
            <input
              type="range"
              min={35}
              max={100}
              value={selectedPower}
              onChange={(e) => setSelectedPower(Number(e.target.value))}
              className="w-36 accent-emerald-500"
            />
          </div>
        )}

        {((mode === 'solo' && (soloTurn === 'player_kick' || soloTurn === 'player_save')) ||
          (mode === 'online' && (isMyKickTurn || isMyDiveTurn))) && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {CORNERS.map((c) => {
              const alreadyPicked =
                mode === 'online' &&
                ((isMyKickTurn && onlinePenalty?.pendingKickCorner === c.id) ||
                  (isMyDiveTurn && onlinePenalty?.pendingDiveCorner === c.id));
              return (
                <button
                  key={c.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={() => {
                    if (mode === 'solo') {
                      if (soloTurn === 'player_kick') handleSoloPlayerKick(c.id);
                      else if (soloTurn === 'player_save') handleSoloPlayerDive(c.id);
                    } else if (mode === 'online') {
                      if (isMyKickTurn) onOnlineKickCorner?.(c.id);
                      else if (isMyDiveTurn) onOnlineDiveCorner?.(c.id);
                    }
                  }}
                  className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                    alreadyPicked
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : soloTurn === 'player_save' || isMyDiveTurn
                        ? 'bg-sky-600/25 hover:bg-sky-600 border-sky-400/50 text-white'
                        : 'bg-emerald-600/25 hover:bg-emerald-600 border-emerald-400/50 text-white'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        )}

        {mode === 'solo' && soloTurn === 'done' && (
          <button
            type="button"
            onClick={() => onSoloComplete?.(soloHomeScore, soloAwayScore)}
            className="w-full min-h-[46px] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold"
          >
            اعتماد نتيجة ركلات الترجيح والعودة للمسيرة
          </button>
        )}
      </div>
    </div>
  );
}
