import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CareerState, TrainingDrillType } from '../../types/career';
import { getClubById } from '../../engine/careerLogic';
import {
  animatePlayerRig,
  animateStadiumEnvironment,
  createPlayerModel,
  createSoccerBall,
  createStadiumEnvironment,
  PlayerRig,
} from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import { readGamepadSnapshot, tryUnlockOrientation, useDeviceMode } from '../../engine/deviceControl';
import {
  DeviceSwitcherCompact,
  VirtualJoystick,
} from '../DeviceControlSelector';
import { soundFX } from '../../utils/audio';

interface TrainingDrill3DProps {
  career: CareerState;
  drill: TrainingDrillType;
  onFinish: (scorePct: number) => void;
  onCancel: () => void;
}

const DRILL_META: Record<TrainingDrillType, { title: string; desc: string; targetLabel: string }> = {
  shooting: {
    title: 'تدريب التسديد وإنهاء الهجمات (مع الزملاء)',
    desc: 'تحرك بـ WASD ووجّه تسديدتك بالأسهم ←↑→↓ نحو الزوايا بعيداً عن الحارس.',
    targetLabel: 'الأهداف المسجلة',
  },
  passing: {
    title: 'تدريب الروندو والتمرير الجماعي',
    desc: 'وجّه تمريرتك بالأسهم ←↑→↓ واضغط Space لتمرير الكرة إلى زميلك وتجنب القاطع.',
    targetLabel: 'تمريرات ناجحة',
  },
  dribbling: {
    title: 'تدريب المراوغة وتجاوز المدافعين',
    desc: 'تحرك بـ WASD وراوغ بين الأقماع وتفادَ ضغط زملائك المدافعين للعبور عبر البوابات.',
    targetLabel: 'بوابات متجاوزة',
  },
  fitness: {
    title: 'تدريب اللياقة والعدو الجماعي',
    desc: 'انطلق بـ WASD + Shift ونافس زملاءك نحو نقاط التمركز المضيئة قبل انتهاء الوقت.',
    targetLabel: 'نقاط التمركز',
  },
  freekick: {
    title: 'تدريب الركلات الحرة وحائط الصد',
    desc: 'وجّه الركلة بالأسهم ←↑→↓ فوق أو حول حائط الصد لتسكن الشباك (L أو Space للتسديد).',
    targetLabel: 'ركلات مسجلة',
  },
  crossing: {
    title: 'تدريب العرضيات والهجوم المشترك',
    desc: 'وجّه العرضية بالأسهم ←↑→↓ واضغط Space ليرسلها المهاجم في الشباك!',
    targetLabel: 'عرضيات حاسمة',
  },
  defending: {
    title: 'تدريب الضغط وافتكاك الكرة (1 ضد 1)',
    desc: 'تحرك بـ WASD واقترب من زميلك المهاجم واضغط E أو Space لانتزاع الكرة.',
    targetLabel: 'افتكاكات ناجحة',
  },
};

interface MateActor {
  rig: PlayerRig;
  role: 'passer' | 'runner' | 'defender' | 'wall' | 'interceptor';
  basePos: THREE.Vector3;
  vel: THREE.Vector3;
  kickTimer: number;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _prevBall = new THREE.Vector3();

export default function TrainingDrill3D({
  career,
  drill,
  onFinish,
  onCancel,
}: TrainingDrill3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [timeLeft, setTimeLeft] = useState(38);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [hits, setHits] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [shootPower, setShootPower] = useState(0);
  const [deviceMode] = useDeviceMode();
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    tryUnlockOrientation();
  }, [deviceMode]);

  const actionRef = useRef<{
    moveX: number;
    moveZ: number;
    aimX: number;
    aimZ: number;
    sprint: boolean;
    kick: (isShoot: boolean, power?: number) => void;
    tackle: () => void;
  }>({
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    sprint: false,
    kick: () => {},
    tackle: () => {},
  });

  const hitsRef = useRef(0);
  const attemptsRef = useRef(0);
  const streakRef = useRef(0);
  const finishedRef = useRef(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const club = getClubById(career.contract.clubId);
    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#091321');
    scene.fog = new THREE.FogExp2('#091321', 0.0085);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 960) / Math.max(1, container.clientHeight || 560);
    const camera = new THREE.PerspectiveCamera(
      initAspect < 1 ? 66 : 50,
      initAspect,
      0.1,
      260
    );
    camera.position.set(0, 12, 18);

    const hemi = new THREE.HemisphereLight('#bae6fd', '#0f172a', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fffbeb', 1.85);
    keyLight.position.set(22, 36, 20);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -35;
    keyLight.shadow.camera.right = 35;
    keyLight.shadow.camera.top = 35;
    keyLight.shadow.camera.bottom = -35;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const stadium = createStadiumEnvironment({
      pitchWidth: 48,
      pitchLength: 74,
      homeColor: club.primaryColor,
      awayColor: '#334155',
      maxAniso,
      crowdCount: 160,
    });
    scene.add(stadium);

    const playerRig = createPlayerModel({
      appearance: career.profile.appearance,
      primaryColor: club.primaryColor,
      secondaryColor: club.secondaryColor,
      jerseyNumber: career.contract.jerseyNumber,
      heightCm: career.profile.heightCm,
      maxAniso,
      highlightRingColor: '#10b981',
    });
    playerRig.root.position.set(0, 0, -10);
    scene.add(playerRig.root);

    const ball = createSoccerBall(maxAniso);
    ball.position.set(0, 0.24, -11.2);
    scene.add(ball);

    const targetRingMat = new THREE.MeshBasicMaterial({
      color: '#10b981',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const targetMarker = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.5, 28), targetRingMat);
    targetMarker.rotation.x = -Math.PI / 2;
    targetMarker.position.y = 0.04;
    scene.add(targetMarker);

    const goalTargetMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.09, 10, 24),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#d97706',
        emissiveIntensity: 1.4,
      })
    );
    goalTargetMesh.visible = drill === 'shooting' || drill === 'freekick';
    scene.add(goalTargetMesh);

    const aimGuideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.06, 0),
      new THREE.Vector3(0, 0.06, -1),
    ]);
    const aimGuideMat = new THREE.LineBasicMaterial({
      color: drill === 'passing' || drill === 'crossing' ? '#38bdf8' : '#fbbf24',
      transparent: true,
      opacity: 0.78,
    });
    const aimGuideLine = new THREE.Line(aimGuideGeo, aimGuideMat);
    aimGuideLine.visible =
      drill === 'shooting' || drill === 'freekick' || drill === 'passing' || drill === 'crossing';
    scene.add(aimGuideLine);

    const gkRig = createPlayerModel({
      appearance: {
        skinTone: '#d9a47c',
        hairStyle: 'short',
        hairColor: '#18181b',
        facialHair: 'none',
        bootColor: '#ef4444',
      },
      primaryColor: '#eab308',
      secondaryColor: '#0f172a',
      jerseyNumber: 1,
      maxAniso,
    });
    gkRig.root.position.set(0, 0, -33.2);
    gkRig.root.visible = drill === 'shooting' || drill === 'freekick' || drill === 'crossing';
    scene.add(gkRig.root);

    // Spawn Squad Teammates so the entire training ground feels alive with club teammates
    const mates: MateActor[] = [];
    const spawnMate = (
      x: number,
      z: number,
      num: number,
      role: MateActor['role'],
      bibColor?: string,
      ringColor?: string
    ): MateActor => {
      const rig = createPlayerModel({
        appearance: {
          skinTone: num % 2 === 0 ? '#bc8157' : '#f2c8a8',
          hairStyle: num % 3 === 0 ? 'curly' : num % 2 === 0 ? 'fade' : 'short',
          hairColor: '#18181b',
          facialHair: num % 2 === 0 ? 'stubble' : 'none',
          bootColor: '#38bdf8',
        },
        primaryColor: bibColor ?? club.primaryColor,
        secondaryColor: club.secondaryColor,
        jerseyNumber: num,
        maxAniso,
        highlightRingColor: ringColor,
      });
      rig.root.position.set(x, 0, z);
      scene.add(rig.root);
      const mate: MateActor = {
        rig,
        role,
        basePos: new THREE.Vector3(x, 0, z),
        vel: new THREE.Vector3(),
        kickTimer: 0,
      };
      mates.push(mate);
      return mate;
    };

    if (drill === 'shooting') {
      spawnMate(-7.5, -14, 8, 'passer');
      spawnMate(6.5, -20, 10, 'runner');
      spawnMate(-2.5, -26, 4, 'defender', '#f97316');
    } else if (drill === 'passing') {
      spawnMate(-8, -19, 6, 'runner', club.primaryColor, '#38bdf8');
      spawnMate(0, -25, 10, 'runner', club.primaryColor, '#38bdf8');
      spawnMate(8, -19, 8, 'runner', club.primaryColor, '#38bdf8');
      spawnMate(0, -17, 5, 'interceptor', '#f97316');
    } else if (drill === 'dribbling') {
      spawnMate(-2.5, -21, 4, 'defender', '#f97316');
      spawnMate(2.5, -29, 5, 'defender', '#f97316');
      spawnMate(-9, -15, 7, 'runner');
    } else if (drill === 'fitness') {
      spawnMate(-3, -10, 11, 'runner');
      spawnMate(3, -10, 7, 'runner');
      spawnMate(0, -14, 8, 'runner');
    } else if (drill === 'freekick') {
      // 3-man defensive wall of teammates in orange training bibs
      spawnMate(-1.1, -24.5, 4, 'wall', '#f97316');
      spawnMate(0, -24.5, 5, 'wall', '#f97316');
      spawnMate(1.1, -24.5, 6, 'wall', '#f97316');
      spawnMate(9, -18, 10, 'runner');
    } else if (drill === 'crossing') {
      spawnMate(-2.5, -24, 9, 'runner', club.primaryColor, '#38bdf8');
      spawnMate(3.2, -26, 11, 'runner');
      spawnMate(0.2, -28, 4, 'defender', '#f97316');
    } else if (drill === 'defending') {
      spawnMate(0, -24, 9, 'runner', '#f97316');
      spawnMate(-8, -20, 8, 'passer');
      spawnMate(8, -20, 10, 'passer');
    }

    if (drill === 'dribbling') {
      const coneGeo = new THREE.ConeGeometry(0.32, 0.78, 12);
      const coneMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 });
      for (let i = 0; i < 6; i++) {
        const c = new THREE.Mesh(coneGeo, coneMat);
        c.position.set(i % 2 === 0 ? -3.2 : 3.2, 0.39, -14 - i * 3.8);
        c.castShadow = true;
        scene.add(c);
      }
    }

    const showToast = (msg: string) => {
      setFeedbackNote(msg);
      window.setTimeout(() => {
        setFeedbackNote((prev) => (prev === msg ? null : prev));
      }, 1500);
    };

    const registerHit = (label: string) => {
      hitsRef.current += 1;
      streakRef.current += 1;
      setHits(hitsRef.current);
      setStreak(streakRef.current);
      setBestStreak((prev) => Math.max(prev, streakRef.current));
      showToast(streakRef.current > 1 ? `${label} · سلسلة x${streakRef.current}` : label);
    };

    const resetStreak = () => {
      streakRef.current = 0;
      setStreak(0);
    };

    const keys: Record<string, boolean> = {};
    const ballVel = new THREE.Vector3();
    let kickTimer = 0;
    let charging = false;
    let chargeVal = 0.4;
    let hasBall = true;
    let remaining = 38;
    let lastWholeSec = 38;
    let gkSaveCooldown = 0;
    let activeReceiverIdx = 0;
    let crossingAssistedByMate = false;

    const placeNextTarget = () => {
      crossingAssistedByMate = false;
      if (drill === 'shooting') {
        targetMarker.visible = false;
        const cornerSign = Math.random() < 0.5 ? -1 : 1;
        goalTargetMesh.position.set(cornerSign * (2.2 + Math.random() * 1.15), 1.3, -34.2);
        const startX = (Math.random() - 0.5) * 8;
        playerRig.root.position.set(startX, 0, -18.5);
        // Teammate passer passes the ball smoothly into the player's path
        const passer = mates.find((m) => m.role === 'passer');
        if (passer) {
          passer.rig.root.position.set(startX - 5.5, 0, -14.5);
          passer.kickTimer = 0.28;
          hasBall = false;
          ball.position.set(passer.rig.root.position.x + 0.6, 0.24, passer.rig.root.position.z - 0.5);
          _vecA.set(startX - ball.position.x, 0, -19.5 - ball.position.z).normalize();
          ballVel.set(_vecA.x * 8.5, 0.3, _vecA.z * 8.5);
        } else {
          hasBall = true;
          ball.position.set(startX, 0.24, -19.5);
        }
      } else if (drill === 'freekick') {
        targetMarker.visible = false;
        hasBall = true;
        ballVel.set(0, 0, 0);
        const sideOffset = (Math.random() - 0.5) * 7;
        const fkZ = -15.5 - Math.random() * 2.5;
        playerRig.root.position.set(sideOffset, 0, fkZ + 1.3);
        playerRig.root.rotation.y = Math.PI;
        ball.position.set(sideOffset, 0.24, fkZ);
        // Align 3-man wall between ball and goal center
        const wallX = sideOffset * 0.55;
        const wallZ = fkZ - 8.2;
        const wallMates = mates.filter((m) => m.role === 'wall');
        wallMates.forEach((m, idx) => {
          m.rig.root.position.set(wallX + (idx - 1) * 0.88, 0, wallZ);
        });
        goalTargetMesh.position.set(sideOffset >= 0 ? -2.75 : 2.75, 1.5, -34.2);
      } else if (drill === 'passing') {
        targetMarker.visible = true;
        const runners = mates.filter((m) => m.role === 'runner');
        activeReceiverIdx = (activeReceiverIdx + 1) % Math.max(1, runners.length);
        const rec = runners[activeReceiverIdx];
        if (rec) {
          targetMarker.position.set(rec.rig.root.position.x, 0.04, rec.rig.root.position.z);
        }
      } else if (drill === 'crossing') {
        hasBall = true;
        ballVel.set(0, 0, 0);
        const onRightWing = Math.random() < 0.5;
        playerRig.root.position.set(onRightWing ? 13.5 : -13.5, 0, -17);
        playerRig.root.rotation.y = Math.PI;
        ball.position.set(playerRig.root.position.x, 0.24, playerRig.root.position.z - 0.9);
        const striker = mates.find((m) => m.role === 'runner');
        if (striker) {
          striker.rig.root.position.set(onRightWing ? -2.2 : 2.2, 0, -23);
          targetMarker.visible = true;
          targetMarker.position.set(striker.rig.root.position.x, 0.04, striker.rig.root.position.z);
        }
      } else if (drill === 'defending') {
        hasBall = false;
        targetMarker.visible = false;
        const attacker = mates.find((m) => m.role === 'runner');
        const laneX = (Math.random() - 0.5) * 9;
        if (attacker) {
          attacker.rig.root.position.set(laneX, 0, -27);
          ball.position.set(laneX, 0.24, -26.2);
        }
        playerRig.root.position.set(laneX * 0.5, 0, -16);
      } else if (drill === 'dribbling') {
        targetMarker.visible = true;
        const idx = hitsRef.current % 6;
        targetMarker.position.set(idx % 2 === 0 ? -1.4 : 1.4, 0.04, -14 - idx * 3.8);
      } else {
        targetMarker.visible = true;
        targetMarker.position.set((Math.random() - 0.5) * 20, 0.04, -8 - Math.random() * 20);
      }
    };
    placeNextTarget();

    const getArrowAim = (): { x: number; z: number; active: boolean } => {
      const gp = readGamepadSnapshot();
      let ax = actionRef.current.aimX + gp.aimX;
      let az = actionRef.current.aimZ + gp.aimZ;
      if (keys['ArrowLeft']) ax -= 1;
      if (keys['ArrowRight']) ax += 1;
      if (keys['ArrowUp']) az -= 1;
      if (keys['ArrowDown']) az += 1;
      return { x: ax, z: az, active: Math.abs(ax) > 0.08 || Math.abs(az) > 0.08 };
    };

    const getDrillAimX = (): number => {
      const aim = getArrowAim();
      if (aim.x !== 0) {
        return THREE.MathUtils.clamp(aim.x * 3.22, -3.35, 3.35);
      }
      // Neutral follows player facing toward goal (hold Left/Right arrows to pick corners)
      const yawHint = Math.sin(playerRig.root.rotation.y) * 1.45;
      return THREE.MathUtils.clamp(yawHint, -1.9, 1.9);
    };

    const getPassTargetPos = (): THREE.Vector3 => {
      const aim = getArrowAim();
      const runners = mates.filter((m) => m.role === 'runner');
      if (aim.active) {
        if (drill === 'crossing') {
          const baseMate = runners[0];
          const baseX = baseMate ? baseMate.rig.root.position.x : targetMarker.position.x;
          const baseZ = baseMate ? baseMate.rig.root.position.z : targetMarker.position.z;
          return _vecB.set(baseX + aim.x * 4.5, 0, baseZ + aim.z * 4.0);
        }
        const len = Math.hypot(aim.x, aim.z) || 1;
        const ux = aim.x / len;
        const uz = aim.z / len;
        let bestMate: MateActor | null = null;
        let bestScore = -Infinity;
        runners.forEach((m) => {
          const dx = m.rig.root.position.x - ball.position.x;
          const dz = m.rig.root.position.z - ball.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.5) return;
          const dot = (dx / dist) * ux + (dz / dist) * uz;
          if (dot >= 0.4 && dot * 30 - dist * 0.25 > bestScore) {
            bestScore = dot * 30 - dist * 0.25;
            bestMate = m;
          }
        });
        if (bestMate) {
          return _vecB.copy((bestMate as MateActor).rig.root.position);
        }
        return _vecB.set(ball.position.x + ux * 12, 0, ball.position.z + uz * 12);
      }
      const targetMate = runners[activeReceiverIdx] ?? runners[0];
      return _vecB.copy(targetMate ? targetMate.rig.root.position : targetMarker.position);
    };

    const triggerKick = (isShoot: boolean, customPower = 0.76, explicitAimX?: number) => {
      if (finishedRef.current || drill === 'defending') return;
      const dist = playerRig.root.position.distanceTo(ball.position);
      if (dist > 2.8) return;
      hasBall = false;
      kickTimer = 0.28;
      attemptsRef.current += 1;
      setAttempts(attemptsRef.current);

      const dir = _vecA;
      const aim = getArrowAim();
      if ((isShoot || drill === 'freekick') && (drill === 'shooting' || drill === 'freekick')) {
        const goalZ = -34.2;
        const baseAimX =
          explicitAimX !== undefined ? THREE.MathUtils.clamp(explicitAimX, -3.5, 3.5) : getDrillAimX();
        const maxDisp = Math.max(0.16, (90 - career.attributes.shooting) * 0.022);
        const targetX = baseAimX + (Math.random() - 0.5) * 2 * maxDisp;
        const dx = targetX - ball.position.x;
        const dz = goalZ - ball.position.z;
        const horizDist = Math.max(2, Math.hypot(dx, dz));
        dir.set(dx, 0, dz).normalize();

        const p = THREE.MathUtils.clamp(customPower, 0.3, 1.0);
        const spd = 23 + p * 11;
        const tFlight = Math.min(1.55, horizDist / (spd * 0.92));
        const heightAdj = aim.z < 0 ? 0.65 : aim.z > 0 ? -0.42 : 0;
        const overPowerRise = p > 0.88 ? (p - 0.88) * 9 : 0;
        const targetY = Math.max(
          0.3,
          (drill === 'freekick' ? 1.25 : 0.8) + p * 0.85 + heightAdj + overPowerRise
        );
        const vy = THREE.MathUtils.clamp(
          (targetY - ball.position.y + 0.5 * 14 * tFlight * tFlight) / Math.max(0.18, tFlight),
          1.05,
          7.0
        );
        ballVel.set(dir.x * spd, vy, dir.z * spd);
      } else if (drill === 'passing' || drill === 'crossing') {
        const aimPos = getPassTargetPos();
        dir.copy(aimPos).sub(ball.position);
        dir.y = 0;
        const distToMate = Math.max(2, dir.length());
        dir.normalize();
        const spd = drill === 'crossing' ? 18.5 : 17;
        const vy = drill === 'crossing' ? Math.min(4.2, distToMate * 0.14) : 0.45;
        ballVel.set(dir.x * spd, vy, dir.z * spd);
      } else {
        const yaw = playerRig.root.rotation.y;
        const kx = aim.active ? aim.x : Math.sin(yaw);
        const kz = aim.active ? aim.z : Math.cos(yaw);
        dir.set(kx, 0, kz).normalize();
        const spd = isShoot ? 23 : 16;
        ballVel.set(dir.x * spd, isShoot ? 2.6 : 0.55, dir.z * spd);
      }
      soundFX.playKick(customPower);
    };

    const triggerTackle = () => {
      if (finishedRef.current || kickTimer > 0) return;
      kickTimer = 0.28;
      attemptsRef.current += 1;
      setAttempts(attemptsRef.current);
      if (drill === 'defending') {
        const attacker = mates.find((m) => m.role === 'runner');
        if (playerRig.root.position.distanceTo(ball.position) < 2.45) {
          soundFX.playKick(0.7);
          registerHit('افتكاك نظيف للكرة!');
          placeNextTarget();
        } else if (attacker && playerRig.root.position.distanceTo(attacker.rig.root.position) < 2.3) {
          soundFX.playKick(0.6);
          registerHit('تغطية وضغط ناجح!');
          placeNextTarget();
        } else {
          showToast('اقترب أكثر من حامل الكرة!');
        }
      }
    };

    actionRef.current.kick = triggerKick;
    actionRef.current.tackle = triggerTackle;

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;
      if (e.code === 'Space' || e.code === 'KeyJ') {
        e.preventDefault();
        if (drill === 'defending') triggerTackle();
        else triggerKick(drill === 'shooting' || drill === 'freekick', 0.72);
      } else if (e.code === 'KeyE') {
        triggerTackle();
      } else if ((e.code === 'KeyL' || e.code === 'KeyK') && !charging) {
        charging = true;
        chargeVal = 0.42;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
      if ((e.code === 'KeyL' || e.code === 'KeyK') && charging) {
        charging = false;
        setShootPower(0);
        triggerKick(true, chargeVal);
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 34.2);
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const clickHit = new THREE.Vector3();

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (finishedRef.current || e.button !== 0) return;
      if (drill !== 'shooting' && drill !== 'freekick' && drill !== 'crossing') return;
      if (playerRig.root.position.distanceTo(ball.position) > 2.8) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (drill === 'crossing') {
        triggerKick(false, 0.75);
        return;
      }
      if (raycaster.ray.intersectPlane(groundPlane, clickHit) && clickHit.z < ball.position.z - 1) {
        let aimX = clickHit.x;
        if (raycaster.ray.intersectPlane(goalPlane, _vecA)) {
          aimX = THREE.MathUtils.clamp(_vecA.x, -3.45, 3.45);
        }
        triggerKick(true, 0.76, aimX);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const aspect = (container.clientWidth || 960) / Math.max(1, container.clientHeight || 560);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 66 : 50;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 960, container.clientHeight || 560);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const prevPad = { pass: false, shoot: false, tackle: false };
    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;
    let userVelX = 0;
    let userVelZ = 0;
    const diffAiScale =
      career.difficulty === 'easy' ? 0.76 : career.difficulty === 'medium' ? 1.0 : 1.26;

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.06);
      const elapsed = clock.elapsedTime;

      const gpNow = readGamepadSnapshot();
      if (gpNow.connected && !finishedRef.current) {
        if (gpNow.pass && !prevPad.pass) {
          if (drill === 'defending') triggerTackle();
          else triggerKick(drill === 'shooting' || drill === 'freekick', 0.72);
        }
        if (gpNow.tackle && !prevPad.tackle) triggerTackle();
        if (gpNow.shoot && !prevPad.shoot && !charging) {
          charging = true;
          chargeVal = 0.42;
        }
        if (!gpNow.shoot && prevPad.shoot && charging) {
          charging = false;
          setShootPower(0);
          triggerKick(true, chargeVal);
        }
      }
      prevPad.pass = gpNow.pass;
      prevPad.shoot = gpNow.shoot;
      prevPad.tackle = gpNow.tackle;

      if (!finishedRef.current) {
        remaining = Math.max(0, remaining - dt);
        const sec = Math.ceil(remaining);
        if (sec !== lastWholeSec) {
          lastWholeSec = sec;
          setTimeLeft(sec);
        }
        if (remaining <= 0) {
          finishedRef.current = true;
          setDone(true);
          soundFX.playWhistle(true);
        }
      }

      if (charging) {
        chargeVal = Math.min(1, chargeVal + dt * 1.4);
        setShootPower(Math.round(chargeVal * 100));
      }

      let mx = actionRef.current.moveX + gpNow.moveX;
      let mz = actionRef.current.moveZ + gpNow.moveZ;
      if (keys['KeyA']) mx -= 1;
      if (keys['KeyD']) mx += 1;
      if (keys['KeyW']) mz -= 1;
      if (keys['KeyS']) mz += 1;

      const sprinting =
        keys['ShiftLeft'] || keys['ShiftRight'] || actionRef.current.sprint || gpNow.sprint;
      const baseSpeed = 7.8 + (career.attributes.pace - 60) * 0.065;
      const maxSpeed = sprinting ? baseSpeed * 1.32 : baseSpeed;

      if ((Math.abs(mx) > 0.06 || Math.abs(mz) > 0.06) && !finishedRef.current && drill !== 'freekick') {
        _vecA.set(mx, 0, mz);
        if (_vecA.length() > 1) _vecA.normalize();
        userVelX = THREE.MathUtils.damp(userVelX, _vecA.x * maxSpeed, 14, dt);
        userVelZ = THREE.MathUtils.damp(userVelZ, _vecA.z * maxSpeed, 14, dt);
      } else {
        userVelX = THREE.MathUtils.damp(userVelX, 0, 12, dt);
        userVelZ = THREE.MathUtils.damp(userVelZ, 0, 12, dt);
      }

      const actualSpeed = Math.hypot(userVelX, userVelZ);
      if (actualSpeed > 0.08 && !finishedRef.current && drill !== 'freekick') {
        playerRig.root.position.x = THREE.MathUtils.clamp(
          playerRig.root.position.x + userVelX * dt,
          -21,
          21
        );
        playerRig.root.position.z = THREE.MathUtils.clamp(
          playerRig.root.position.z + userVelZ * dt,
          -34,
          12
        );
        const targetYaw = Math.atan2(userVelX, userVelZ);
        let dYaw = targetYaw - playerRig.root.rotation.y;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        playerRig.root.rotation.y += dYaw * Math.min(1, dt * 13);
      }

      if (kickTimer > 0) kickTimer = Math.max(0, kickTimer - dt);
      animatePlayerRig(playerRig, actualSpeed, elapsed, kickTimer, false);

      if (gkSaveCooldown > 0) gkSaveCooldown = Math.max(0, gkSaveCooldown - dt);

      // Animate Participating Teammates per Drill
      mates.forEach((m, idx) => {
        if (m.kickTimer > 0) m.kickTimer = Math.max(0, m.kickTimer - dt);
        let mateSpd = 0;
        if (m.role === 'wall') {
          m.rig.root.rotation.y = 0;
        } else if (drill === 'passing' && m.role === 'runner') {
          const offsetX = Math.sin(elapsed * 1.1 + idx * 2.1) * 3.5;
          const offsetZ = Math.cos(elapsed * 0.9 + idx * 1.4) * 2.5;
          const tx = m.basePos.x + offsetX;
          const tz = m.basePos.z + offsetZ;
          m.vel.set(tx - m.rig.root.position.x, 0, tz - m.rig.root.position.z);
          mateSpd = Math.min(4.8, m.vel.length() * 2);
          if (m.vel.lengthSq() > 0.02) {
            m.vel.normalize().multiplyScalar(mateSpd);
            m.rig.root.position.addScaledVector(m.vel, dt);
            m.rig.root.rotation.y = Math.atan2(m.vel.x, m.vel.z);
          }
          if (idx === activeReceiverIdx) {
            targetMarker.position.set(m.rig.root.position.x, 0.04, m.rig.root.position.z);
          }
        } else if (m.role === 'interceptor' || (drill === 'dribbling' && m.role === 'defender')) {
          const target = drill === 'dribbling' ? playerRig.root.position : ball.position;
          _vecA.copy(target).sub(m.rig.root.position);
          _vecA.y = 0;
          const dist = _vecA.length();
          const chaseSpd = (drill === 'dribbling' ? 3.3 : 3.0) * diffAiScale;
          if (dist > 0.5 && dist < 16) {
            _vecA.normalize();
            m.rig.root.position.addScaledVector(_vecA, chaseSpd * dt);
            m.rig.root.rotation.y = Math.atan2(_vecA.x, _vecA.z);
            mateSpd = chaseSpd;
          }
        } else if (drill === 'defending' && m.role === 'runner') {
          // Attacker teammate dribbles toward bottom end (+z) scaled by difficulty
          const wobbleX = Math.sin(elapsed * (2.0 * diffAiScale)) * 3.6;
          m.vel.set(wobbleX * 0.42, 0, 5.1 * diffAiScale);
          m.rig.root.position.addScaledVector(m.vel, dt);
          m.rig.root.rotation.y = Math.atan2(m.vel.x, m.vel.z);
          mateSpd = m.vel.length();
          ball.position.set(
            m.rig.root.position.x + Math.sin(m.rig.root.rotation.y) * 0.72,
            0.24,
            m.rig.root.position.z + Math.cos(m.rig.root.rotation.y) * 0.72
          );
          if (m.rig.root.position.z > -4) {
            resetStreak();
            showToast('تجاوزك المهاجم!');
            placeNextTarget();
          }
        } else if (drill === 'crossing' && m.role === 'runner') {
          const runZ = -22 - ((elapsed * 3.5 + idx * 3) % 9);
          m.rig.root.position.z = runZ;
          m.rig.root.rotation.y = Math.PI;
          mateSpd = 3.5;
          if (idx === 0) {
            targetMarker.position.set(m.rig.root.position.x, 0.04, m.rig.root.position.z);
          }
        } else if (drill === 'fitness' && m.role === 'runner') {
          _vecA.copy(targetMarker.position).sub(m.rig.root.position);
          _vecA.y = 0;
          if (_vecA.length() > 1.2) {
            _vecA.normalize();
            const mateRunSpd = (6.0 + (idx % 2) * 0.65) * diffAiScale;
            m.rig.root.position.addScaledVector(_vecA, mateRunSpd * dt);
            m.rig.root.rotation.y = Math.atan2(_vecA.x, _vecA.z);
            mateSpd = mateRunSpd;
          }
        } else {
          // Supporting squad drill jog
          const jogX = m.basePos.x + Math.sin(elapsed * 1.5 + idx) * 2.2;
          const dx = jogX - m.rig.root.position.x;
          m.rig.root.position.x = jogX;
          m.rig.root.rotation.y = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
          mateSpd = Math.abs(dx) * 8;
        }
        animatePlayerRig(m.rig, mateSpd, elapsed, m.kickTimer);
      });

      // Goalkeeper AI (sharper predictive dive in shooting/freekick)
      if (drill === 'shooting' || drill === 'freekick' || drill === 'crossing') {
        const gkSpeed =
          career.difficulty === 'hard' ? 3.8 : career.difficulty === 'medium' ? 3.05 : 2.35;
        let gkTargetX = Math.sin(elapsed * gkSpeed) * 2.55;
        if (!hasBall && ballVel.z < -8) {
          const tGoal = Math.min(0.85, Math.abs(-34.2 - ball.position.z) / Math.max(8, Math.abs(ballVel.z)));
          gkTargetX = THREE.MathUtils.clamp(ball.position.x + ballVel.x * tGoal, -3.2, 3.2);
        }
        const gkStep = THREE.MathUtils.clamp((gkTargetX - gkRig.root.position.x) * 4.2, -5.8, 5.8);
        gkRig.root.position.x += gkStep * dt;
        animatePlayerRig(gkRig, Math.abs(gkStep), elapsed, 0);
      }

      if (drill === 'shooting' || drill === 'freekick') {
        if ((hasBall || playerRig.root.position.distanceTo(ball.position) <= 2.6) && !finishedRef.current) {
          const aimX = getDrillAimX();
          const aim = getArrowAim();
          const aimY = aim.z < 0 ? 1.85 : aim.z > 0 ? 0.35 : 0.9;
          const linePos = aimGuideGeo.attributes.position as THREE.BufferAttribute;
          linePos.setXYZ(0, ball.position.x, 0.08, ball.position.z);
          linePos.setXYZ(1, aimX, aimY, -34.2);
          linePos.needsUpdate = true;
          aimGuideLine.visible = true;
        } else {
          aimGuideLine.visible = false;
        }
      } else if (drill === 'passing' || drill === 'crossing') {
        if (hasBall && !finishedRef.current) {
          const targetPos = getPassTargetPos();
          const linePos = aimGuideGeo.attributes.position as THREE.BufferAttribute;
          linePos.setXYZ(0, ball.position.x, 0.08, ball.position.z);
          linePos.setXYZ(1, targetPos.x, 0.08, targetPos.z);
          linePos.needsUpdate = true;
          aimGuideLine.visible = true;
        } else {
          aimGuideLine.visible = false;
        }
      }

      if (drill !== 'fitness' && drill !== 'defending') {
        if (!hasBall) {
          _prevBall.copy(ball.position);
          ball.position.addScaledVector(ballVel, dt);
          ballVel.y -= 14 * dt;
          ballVel.x *= 0.987;
          ballVel.z *= 0.987;
          if (ball.position.y <= 0.24) {
            ball.position.y = 0.24;
            ballVel.y = Math.abs(ballVel.y) > 1.2 ? -ballVel.y * 0.45 : 0;
          }
          ball.rotation.x += ballVel.z * dt * 1.5;
          ball.rotation.z -= ballVel.x * dt * 1.5;

          // Free kick wall deflection
          if (drill === 'freekick') {
            for (const m of mates) {
              if (
                m.role === 'wall' &&
                Math.abs(ball.position.x - m.rig.root.position.x) < 0.45 &&
                Math.abs(ball.position.z - m.rig.root.position.z) < 0.45 &&
                ball.position.y < 1.88
              ) {
                ballVel.z = Math.abs(ballVel.z) * 0.45;
                ballVel.x += (Math.random() - 0.5) * 4;
                resetStreak();
                showToast('اصطدمت بحائط الصد!');
                break;
              }
            }
          }

          if (drill === 'shooting' || drill === 'freekick' || drill === 'crossing') {
            const gkReach =
              career.difficulty === 'hard' ? 1.15 : career.difficulty === 'medium' ? 0.98 : 0.85;
            if (
              gkSaveCooldown <= 0 &&
              Math.abs(ball.position.z - gkRig.root.position.z) < 0.78 &&
              Math.abs(ball.position.x - gkRig.root.position.x) < gkReach &&
              ball.position.y < 2.25
            ) {
              gkSaveCooldown = 0.65;
              ballVel.z = Math.abs(ballVel.z) * 0.45 + 3;
              ballVel.x = (ball.position.x >= gkRig.root.position.x ? 1 : -1) * 5.5;
              resetStreak();
              showToast('تصدى لها الحارس!');
            }

            const goalZ = -34.2;
            let goalScored = false;
            if (_prevBall.z > goalZ && ball.position.z <= goalZ) {
              const denom = ball.position.z - _prevBall.z;
              const t = denom !== 0 ? (goalZ - _prevBall.z) / denom : 1;
              const crossX = THREE.MathUtils.lerp(_prevBall.x, ball.position.x, t);
              const crossY = THREE.MathUtils.lerp(_prevBall.y, ball.position.y, t);
              if (Math.abs(crossX) < 3.68 && crossY < 2.6) {
                goalScored = true;
                registerHit(crossingAssistedByMate ? 'هدف من عرضية رائعة!' : 'تسديدة في الشباك!');
                soundFX.playGoalCheer();
                ballVel.set(0, 0, 0);
                placeNextTarget();
              }
            }

            if (
              !goalScored &&
              (ball.position.z < -36.5 || ball.position.z > 14 || Math.abs(ball.position.x) > 23)
            ) {
              resetStreak();
              showToast('خارج المرمى');
              ballVel.set(0, 0, 0);
              placeNextTarget();
            }
          }

          if (drill === 'crossing' && !crossingAssistedByMate) {
            const striker = mates.find((m) => m.role === 'runner');
            if (striker && striker.rig.root.position.distanceTo(ball.position) < 2.3) {
              crossingAssistedByMate = true;
              striker.kickTimer = 0.28;
              const cornerX = Math.random() < 0.5 ? -2.8 : 2.8;
              _vecA.set(cornerX - ball.position.x, 0, -34.2 - ball.position.z).normalize();
              ballVel.set(_vecA.x * 26, 1.8, _vecA.z * 26);
              soundFX.playKick(0.85);
            }
          }

          if (drill === 'passing') {
            const interceptor = mates.find((m) => m.role === 'interceptor');
            if (interceptor && interceptor.rig.root.position.distanceTo(ball.position) < 0.95) {
              resetStreak();
              showToast('قطعها زميلك المدافع!');
              hasBall = true;
              ballVel.set(0, 0, 0);
            } else {
              const runners = mates.filter((m) => m.role === 'runner');
              const rec = runners[activeReceiverIdx];
              const targetX = rec ? rec.rig.root.position.x : targetMarker.position.x;
              const targetZ = rec ? rec.rig.root.position.z : targetMarker.position.z;
              const tDist = Math.hypot(ball.position.x - targetX, ball.position.z - targetZ);
              if (tDist < 2.15) {
                if (rec) rec.kickTimer = 0.25;
                registerHit('تمريرة متقنة لزميلك!');
                soundFX.playChime();
                hasBall = true;
                ballVel.set(0, 0, 0);
                placeNextTarget();
              } else if (ballVel.lengthSq() < 0.8) {
                resetStreak();
                hasBall = true;
              }
            }
          }

          if (
            drill !== 'freekick' &&
            playerRig.root.position.distanceTo(ball.position) < 1.25 &&
            ballVel.length() < 11
          ) {
            hasBall = true;
            ballVel.set(0, 0, 0);
          }
        } else {
          const yaw = playerRig.root.rotation.y;
          ball.position.x = playerRig.root.position.x + Math.sin(yaw) * 0.75;
          ball.position.z = playerRig.root.position.z + Math.cos(yaw) * 0.75;
          ball.position.y = 0.24;
          if (actualSpeed > 0.2) ball.rotation.x += actualSpeed * dt * 1.4;

          if (drill === 'dribbling') {
            for (const def of mates) {
              if (def.role === 'defender' && def.rig.root.position.distanceTo(ball.position) < 0.95) {
                resetStreak();
                showToast('انتبه لزميلك المدافع!');
                playerRig.root.position.z += 1.4;
                break;
              }
            }
          }
        }
      } else if (drill === 'fitness') {
        ball.visible = false;
      }

      if (drill === 'dribbling' || drill === 'fitness') {
        const distToTarget = Math.hypot(
          playerRig.root.position.x - targetMarker.position.x,
          playerRig.root.position.z - targetMarker.position.z
        );
        if (distToTarget < 1.8 && !finishedRef.current) {
          registerHit(drill === 'dribbling' ? 'مراوغة ناجحة!' : 'تمركز مثالي!');
          soundFX.playChime();
          placeNextTarget();
        }
      }

      const pulse = 1 + Math.sin(elapsed * 5) * 0.08;
      targetMarker.scale.set(pulse, pulse, 1);

      const targetCamX = playerRig.root.position.x * 0.75;
      const targetCamZ = playerRig.root.position.z + 13.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 9.2, 5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 5, dt);
      camera.lookAt(playerRig.root.position.x * 0.5, 0.8, playerRig.root.position.z - 6);

      animateStadiumEnvironment(stadium, elapsed, false);
      renderer.render(scene, camera);
      if (isSoftwareGl) frameId = afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [career, drill]);

  const targetGoal = drill === 'shooting' || drill === 'freekick' || drill === 'crossing' ? 5 : 7;
  const accuracyPct = attempts > 0 ? Math.min(100, Math.round((hits / attempts) * 100)) : hits > 0 ? 100 : 0;
  const scorePct = Math.min(100, Math.round((hits / targetGoal) * 85 + Math.min(15, bestStreak * 4)));
  const readinessGain = Math.round(12 + scorePct * 0.22);
  const meta = DRILL_META[drill];

  return (
    <div className="relative w-full h-screen bg-[#080d14] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Top HUD Toggle */}
      <button
        type="button"
        onClick={() => setHudCollapsed((v) => !v)}
        className="pointer-events-auto fixed top-2.5 left-2.5 z-30 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 hover:bg-slate-800 border border-slate-600/70 text-[11px] font-extrabold text-slate-200 shadow-lg backdrop-blur-sm"
      >
        {hudCollapsed ? '👁️ إظهار الأعلى' : '👁️ إخفاء الأعلى'}
      </button>

      {/* Top HUD */}
      {!hudCollapsed && (
      <div className="absolute top-10 sm:top-11 inset-x-2.5 sm:inset-x-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-3 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between sm:justify-start gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs text-emerald-400 font-semibold truncate">{meta.title}</div>
            <div className="text-xs sm:text-sm text-slate-200 hidden sm:block">{meta.desc}</div>
          </div>
          <div className="h-7 w-px bg-slate-700 shrink-0" />
          <div className="text-center shrink-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400">{meta.targetLabel}</div>
            <div className="text-base sm:text-xl font-bold font-mono-num text-white">{hits}</div>
          </div>
          <div className="text-center shrink-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400">سلسلة</div>
            <div className="text-base sm:text-xl font-bold font-mono-num text-emerald-400">x{streak}</div>
          </div>
          <div className="text-center shrink-0">
            <div className="text-[10px] sm:text-[11px] text-slate-400">الوقت</div>
            <div className="text-base sm:text-xl font-bold font-mono-num text-amber-400">{timeLeft}ث</div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center justify-end gap-1.5 sm:gap-2">
          <DeviceSwitcherCompact compact />
          <button
            onClick={onCancel}
            className="min-h-[38px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#0b1320]/90 border border-slate-700 text-xs sm:text-sm text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            إنهاء والعودة
          </button>
        </div>
      </div>
      )}

      {feedbackNote && !done && (
        <div className="pointer-events-none absolute top-28 sm:top-24 left-1/2 -translate-x-1/2 w-[90vw] max-w-sm text-center px-4 py-2 rounded-xl bg-emerald-600/95 border border-emerald-300/40 text-white font-bold text-xs sm:text-sm shadow-lg">
          {feedbackNote}
        </div>
      )}

      {/* Bottom Controls Dock */}
      {!done &&
        (deviceMode === 'mobile' ? (
          <div className="pointer-events-none fixed inset-x-2.5 sm:inset-x-4 bottom-2.5 sm:bottom-3 flex items-end justify-between gap-2 z-30">
            <div className="pointer-events-auto flex flex-col-reverse sm:flex-row items-center sm:items-end gap-2 touch-none">
              <VirtualJoystick
                label="تحرك"
                size={82}
                onVector={(x, z) => {
                  actionRef.current.moveX = x;
                  actionRef.current.moveZ = z;
                }}
              />
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  actionRef.current.sprint = true;
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  actionRef.current.sprint = false;
                }}
                onPointerCancel={() => {
                  actionRef.current.sprint = false;
                }}
                onPointerLeave={() => {
                  actionRef.current.sprint = false;
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-full bg-amber-500/90 text-slate-950 font-extrabold text-[11px] shadow-lg touch-none"
              >
                سرعة ⚡
              </button>
            </div>

            <div className="pointer-events-auto flex items-end gap-2 touch-none">
              <VirtualJoystick
                label="توجيه"
                size={72}
                accent="sky"
                onVector={(x, z) => {
                  actionRef.current.aimX = x;
                  actionRef.current.aimZ = z;
                }}
              />
              {drill === 'defending' ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    actionRef.current.tackle();
                  }}
                  className="min-h-[46px] px-4 py-3 rounded-2xl bg-amber-500 text-slate-950 text-xs sm:text-sm font-extrabold shadow-lg touch-none"
                >
                  افتكاك
                </button>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      actionRef.current.kick(true, 0.78);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-lg touch-none"
                  >
                    تسديد
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      actionRef.current.kick(false, 0.72);
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold shadow-lg touch-none"
                  >
                    {drill === 'crossing' ? 'عرضية' : 'تمرير'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-4 py-2.5 flex items-center gap-4 max-w-[94vw]">
            <div className="text-xs text-slate-300 hidden md:block">
              {deviceMode === 'gamepad' ? (
                <>
                  عصا يسار: <span className="text-white font-bold">مشي</span> · عصا يمين:{' '}
                  <span className="text-emerald-400 font-bold">توجيه</span> · RB/RT: سبرنت ·{' '}
                  {drill === 'defending' ? 'LB / A: افتكاك' : 'A: تمرير · B/X: تسديد'}
                </>
              ) : (
                <>
                  المشي: <span className="font-mono-num text-white">WASD</span> · توجيه التسديد والتمرير:{' '}
                  <span className="font-mono-num text-emerald-400">←↑→↓</span> · سبرنت:{' '}
                  <span className="font-mono-num text-white">Shift</span> ·{' '}
                  {drill === 'defending' ? 'افتكاك: E' : 'تمرير: Space · تسديد: L'}
                </>
              )}
            </div>

            {shootPower > 0 && (
              <div className="w-24 h-2.5 bg-slate-800 rounded overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${shootPower}%` }} />
              </div>
            )}

            {drill === 'defending' ? (
              <button
                onClick={() => actionRef.current.tackle()}
                className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold whitespace-nowrap"
              >
                افتكاك الكرة ({deviceMode === 'gamepad' ? 'LB' : 'E / Space'})
              </button>
            ) : (
              <>
                <button
                  onClick={() => actionRef.current.kick(false, 0.72)}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold whitespace-nowrap"
                >
                  {drill === 'crossing' ? 'إرسال عرضية' : 'تمرير'} ({deviceMode === 'gamepad' ? 'A' : 'Space'})
                </button>
                <button
                  onClick={() => actionRef.current.kick(true, 0.78)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold whitespace-nowrap"
                >
                  تسديد ({deviceMode === 'gamepad' ? 'B/X' : 'L / نقر'})
                </button>
              </>
            )}
          </div>
        ))}

      {/* Drill Complete Summary with Performance Breakdown */}
      {done && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0f172a] border border-slate-700 rounded-2xl p-6 text-center space-y-5">
            <div className="text-xs text-emerald-400 font-semibold">تقرير الأداء التدريبي</div>
            <h2 className="text-2xl font-bold text-white">{meta.title}</h2>
            <div className="grid grid-cols-4 gap-3 py-4 border-y border-slate-800">
              <div>
                <div className="text-[11px] text-slate-400">{meta.targetLabel}</div>
                <div className="text-xl font-bold font-mono-num text-white">{hits}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">الدقة</div>
                <div className="text-xl font-bold font-mono-num text-sky-400">{accuracyPct}%</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">أفضل سلسلة</div>
                <div className="text-xl font-bold font-mono-num text-amber-400">x{bestStreak}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">الجاهزية</div>
                <div className="text-xl font-bold font-mono-num text-emerald-400">+{readinessGain}%</div>
              </div>
            </div>
            <button
              onClick={() => onFinish(scorePct)}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
            >
              اعتماد النتيجة ({scorePct}%) والعودة للمعسكر
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
