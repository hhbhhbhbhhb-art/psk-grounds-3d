import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ControlSettingsButton,
  DeviceSwitcherCompact,
  MobileLandscapeGuard,
  VirtualJoystick,
} from '../DeviceControlSelector';
import { getClubById } from '../../engine/careerLogic';
import {
  formatKeyCodeLabel,
  readGamepadSnapshot,
  tryLockLandscape,
  useControlsConfig,
  useDeviceMode,
} from '../../engine/deviceControl';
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
import { CareerRival, CareerState, ChildMember, Club, WeatherCondition } from '../../types/career';
import { soundFX } from '../../utils/audio';
import PenaltyShootout3D from './PenaltyShootout3D';

interface ManagerLineupPlayer {
  id: string;
  name: string;
  pos: string;
  num: number;
  ovr: number;
  role: 'gk' | 'def' | 'mid' | 'fwd';
  isSon?: boolean;
}

interface Match3DProps {
  career: CareerState;
  opponent: Club;
  rival?: CareerRival | null;
  homeTeamOverride?: Club;
  competitionLabel?: string;
  isNationalTeam?: boolean;
  isManagerMode?: boolean;
  isFamilyMatch?: boolean;
  kidsTeammates?: ChildMember[];
  weather?: WeatherCondition;
  isKnockout?: boolean;
  onMatchComplete: (result: {
    playerScore: number;
    opponentScore: number;
    playerGoals: number;
    playerAssists: number;
    matchRating: number;
    minutesPlayed: number;
    injuryWeeks?: number;
    yellowCards?: number;
  }) => void;
}

interface BotActor {
  rig: PlayerRig;
  team: 'home' | 'away';
  role: 'gk' | 'def' | 'mid' | 'fwd';
  num: number;
  homePos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  kickCooldown: number;
  kickAnim: number;
  isUser?: boolean;
  injured?: boolean;
}

const PITCH_W = 54;
const PITCH_L = 84;
const HALF_W = PITCH_W / 2;
const HALF_L = PITCH_L / 2;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _prevBallPos = new THREE.Vector3();

export default function Match3D({
  career,
  opponent,
  rival = null,
  homeTeamOverride,
  competitionLabel,
  isNationalTeam = false,
  isManagerMode = false,
  isFamilyMatch = false,
  kidsTeammates = [],
  weather = 'clear',
  isKnockout = false,
  onMatchComplete,
}: Match3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [deviceMode] = useDeviceMode();
  const deviceModeRef = useRef(deviceMode);
  deviceModeRef.current = deviceMode;

  const [controlsCfg] = useControlsConfig();
  const controlsCfgRef = useRef(controlsCfg);
  controlsCfgRef.current = controlsCfg;

  const [penaltyMode, setPenaltyMode] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);

  const homeClub = homeTeamOverride ?? getClubById(career.contract.clubId);

  // Starting lineup decision based on managerTrust, fitness, and squadRole
  const initialStartOnBench =
    !isManagerMode &&
    !isFamilyMatch &&
    !isNationalTeam &&
    (career.managerTrust < 46 ||
      career.fitness < 44 ||
      (career.contract.squadRole === 'prospect' && career.week % 3 === 0));

  const [matchPhase, setMatchPhase] = useState<'pre_match' | 'playing'>('pre_match');
  const matchPhaseRef = useRef(matchPhase);
  matchPhaseRef.current = matchPhase;

  const [userOnBench, setUserOnBench] = useState(initialStartOnBench);
  const userOnBenchRef = useRef(userOnBench);
  userOnBenchRef.current = userOnBench;

  const [userSubbedOff, setUserSubbedOff] = useState(false);
  const userSubbedOffRef = useRef(userSubbedOff);
  userSubbedOffRef.current = userSubbedOff;

  const [subReasonBanner, setSubReasonBanner] = useState<string | null>(null);
  const [fastForward, setFastForward] = useState(false);
  const fastForwardRef = useRef(fastForward);
  fastForwardRef.current = fastForward;

  const [homeGoals, setHomeGoals] = useState(0);
  const [awayGoals, setAwayGoals] = useState(0);
  const [matchMinute, setMatchMinute] = useState(0);
  const [playerGoals, setPlayerGoals] = useState(0);
  const [playerAssists, setPlayerAssists] = useState(0);
  const [passesDone, setPassesDone] = useState(0);
  const [shotsTaken, setShotsTaken] = useState(0);
  const [tacklesWon, setTacklesWon] = useState(0);
  const [yellowCards, setYellowCards] = useState(0);
  const [redCard, setRedCard] = useState(false);
  const [injuryWeeks, setInjuryWeeks] = useState(0);
  const [rating, setRating] = useState(6.5);
  const [ratingEvent, setRatingEvent] = useState<string | null>(null);
  const [stamina, setStamina] = useState(Math.round(career.fitness));
  const [shootCharge, setShootCharge] = useState(0);
  const [cameraMode, setCameraMode] = useState<'broadcast' | 'pro' | 'tactical'>(
    isManagerMode ? 'tactical' : 'pro'
  );
  const [mentality, setMentality] = useState<'defensive' | 'balanced' | 'attacking'>(
    career.managerState?.mentality === 'attacking' || career.managerState?.mentality === 'gegenpress'
      ? 'attacking'
      : career.managerState?.mentality === 'defensive'
        ? 'defensive'
        : 'balanced'
  );
  const [managerPressActive, setManagerPressActive] = useState(false);
  const [managerFormation, setManagerFormation] = useState<'4-3-3' | '4-2-3-1' | '3-5-2' | '4-4-2'>(
    career.managerState?.formation ?? '4-3-3'
  );
  const [managerLineup, setManagerLineup] = useState<{
    starters: ManagerLineupPlayer[];
    bench: ManagerLineupPlayer[];
  }>(() => {
    const ownedSq = career.clubOwnership?.squad;
    const roleMap = (pos: string): 'gk' | 'def' | 'mid' | 'fwd' =>
      pos === 'GK' ? 'gk' : ['CB', 'LB', 'RB'].includes(pos) ? 'def' : ['CDM', 'CM', 'CAM'].includes(pos) ? 'mid' : 'fwd';
    if (ownedSq && ownedSq.length >= 7) {
      const sList = ownedSq.filter((p) => p.starter).slice(0, 7);
      const bList = ownedSq.filter((p) => !sList.includes(p)).slice(0, 6);
      const mapItem = (p: (typeof ownedSq)[number]): ManagerLineupPlayer => ({
        id: p.id,
        name: p.name,
        pos: p.pos,
        num: p.jerseyNumber,
        ovr: p.ovr,
        role: roleMap(p.pos),
        isSon: p.isSon,
      });
      return { starters: sList.map(mapItem), bench: bList.map(mapItem) };
    }
    const baseStarters: ManagerLineupPlayer[] = [
      { id: 'ms_1', name: 'سالم الحارس', pos: 'GK', num: 1, ovr: homeClub.ovr, role: 'gk' },
      { id: 'ms_2', name: 'مازن الصخرة', pos: 'CB', num: 4, ovr: homeClub.ovr, role: 'def' },
      { id: 'ms_3', name: 'فهد الظهير', pos: 'CB', num: 5, ovr: homeClub.ovr - 1, role: 'def' },
      { id: 'ms_4', name: 'خالد المايسترو', pos: 'CM', num: 8, ovr: homeClub.ovr + 1, role: 'mid' },
      { id: 'ms_5', name: 'نواف القاطع', pos: 'CDM', num: 6, ovr: homeClub.ovr - 1, role: 'mid' },
      { id: 'ms_6', name: 'تياغو السريع', pos: 'LW', num: 11, ovr: homeClub.ovr + 2, role: 'fwd' },
      { id: 'ms_7', name: 'بندر الهداف', pos: 'ST', num: 9, ovr: homeClub.ovr + 2, role: 'fwd' },
    ];
    const extraSigned = (career.managerState?.signedPlayers ?? []).map((sp, i) => ({
      id: sp.id,
      name: sp.name,
      pos: sp.pos,
      num: 17 + i,
      ovr: sp.ovr,
      role: roleMap(sp.pos),
      isSon: sp.id.startsWith('son_sq_'),
    }));
    const baseBench: ManagerLineupPlayer[] = [
      ...extraSigned,
      { id: 'mb_1', name: 'جواد القناص', pos: 'ST', num: 19, ovr: homeClub.ovr - 1, role: 'fwd' },
      { id: 'mb_2', name: 'رامي صانع اللعب', pos: 'CAM', num: 10, ovr: homeClub.ovr, role: 'mid' },
      { id: 'mb_3', name: 'سلطان المدافع', pos: 'CB', num: 22, ovr: homeClub.ovr - 2, role: 'def' },
    ];
    return { starters: baseStarters, bench: baseBench.slice(0, 6) };
  });
  const [selectedBenchId, setSelectedBenchId] = useState<string | null>(null);
  const [subDrawerOpen, setSubDrawerOpen] = useState(false);
  const [subsMadeCount, setSubsMadeCount] = useState(0);

  const [goalBanner, setGoalBanner] = useState<string | null>(null);
  const [halfTimePaused, setHalfTimePaused] = useState(false);
  const [halfTimeTalkPicked, setHalfTimeTalkPicked] = useState<string | null>(null);
  const [matchEnded, setMatchEnded] = useState(false);
  const [hudOpen, setHudOpen] = useState(true);

  // Focus Mode (In-match Penalties & Final-Minute Clutch Shots)
  const [focusShot, setFocusShot] = useState<{
    kind: 'penalty' | 'clutch';
    pressureLabel: string;
  } | null>(null);
  const [focusCursor, setFocusCursor] = useState(50); // 0..100 horizontal accuracy
  const [focusPower, setFocusPower] = useState(72); // 30..100 power
  const focusShotRef = useRef(focusShot);
  focusShotRef.current = focusShot;

  // Referee Tension & Cards Quick Choice
  const [refDecision, setRefDecision] = useState<{
    reason: string;
    severe: boolean;
    yellowRiskPct: number;
  } | null>(null);
  const refDecisionRef = useRef(refDecision);
  refDecisionRef.current = refDecision;

  const halfTimeRef = useRef(false);
  halfTimeRef.current = halfTimePaused;

  const controlsRef = useRef({
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    sprint: false,
    cameraMode: (isManagerMode ? 'tactical' : 'pro') as 'broadcast' | 'pro' | 'tactical',
    mentality: 'balanced' as 'defensive' | 'balanced' | 'attacking',
    pass: () => {},
    throughPass: () => {},
    shoot: (_p: number) => {},
    tackle: () => {},
    roughTackle: () => {},
    handball: () => {},
    applyHalfTimeBoost: (_kind: 'press' | 'pass' | 'defend') => {},
    managerOrder: (_order: 'pass' | 'shoot' | 'press' | 'attack' | 'defend') => {},
    applyLiveSub: (_starterNum: number, _inPlayer: ManagerLineupPlayer) => {},
    resolveFocusShot: (_aimNorm: number, _pwr: number) => {},
    cancelFocusShot: () => {},
    resolveRefReaction: (_choice: 'calm' | 'protest') => {},
    gkDive: (_dir: -1 | 0 | 1) => {},
  });

  const isGkPos = !isManagerMode && career.profile.primaryPosition === 'GK';

  controlsRef.current.cameraMode = cameraMode;
  controlsRef.current.mentality = mentality;

  const statsRef = useRef({
    homeGoals: 0,
    awayGoals: 0,
    playerGoals: 0,
    playerAssists: 0,
    passesDone: 0,
    shotsTaken: 0,
    tacklesWon: 0,
    yellowCards: 0,
    redCard: false,
    injuryWeeks: 0,
    rating: 6.5,
    minutesActive: initialStartOnBench ? 0 : 90,
    enteredMinute: initialStartOnBench ? 54 : 0,
    exitedMinute: 90,
  });

  useEffect(() => {
    if (deviceMode === 'mobile') {
      tryLockLandscape();
    }
  }, [deviceMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const weatherFX = applySceneWeatherAtmosphere(scene, weather);
    setupEnvironment(scene);

    const camera = new THREE.PerspectiveCamera(
      52,
      (container.clientWidth || 1000) / (container.clientHeight || 600),
      0.1,
      280
    );
    camera.position.set(0, 16, 28);

    const hemi = new THREE.HemisphereLight(
      weather === 'night' ? '#93c5fd' : '#bae6fd',
      '#0f172a',
      weather === 'night' ? 0.55 : 0.85
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      '#fffbeb',
      weather === 'night' ? 0.95 : weather === 'rain' ? 1.25 : 1.9
    );
    sun.position.set(28, 42, 24);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const homePrimary = homeClub.primaryColor;
    const homeSecondary = homeClub.secondaryColor;

    const stadium = createStadiumEnvironment({
      pitchWidth: PITCH_W,
      pitchLength: PITCH_L,
      homeColor: homePrimary,
      awayColor: opponent.primaryColor,
      maxAniso,
      crowdCount: 520,
      weather,
    });
    scene.add(stadium);

    const ball = createSoccerBall(maxAniso);
    ball.position.set(0, 0.24, 0);
    scene.add(ball);

    const passTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      })
    );
    passTargetRing.rotation.x = -Math.PI / 2;
    passTargetRing.position.y = 0.03;
    passTargetRing.visible = false;
    scene.add(passTargetRing);

    const shootAimReticleMat = new THREE.MeshBasicMaterial({
      color: '#10b981',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const shootAimReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 24),
      shootAimReticleMat
    );
    shootAimReticle.position.set(0, 1.0, -HALF_L + 2.25);
    shootAimReticle.visible = false;
    scene.add(shootAimReticle);

    const aimGuideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.05, 0),
      new THREE.Vector3(0, 0.05, -1),
    ]);
    const aimGuideMat = new THREE.LineBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.65,
    });
    const aimGuideLine = new THREE.Line(aimGuideGeo, aimGuideMat);
    aimGuideLine.visible = false;
    scene.add(aimGuideLine);

    const actors: BotActor[] = [];

    const primaryPos = career.profile.primaryPosition;
    const userRole: BotActor['role'] =
      primaryPos === 'GK'
        ? 'gk'
        : primaryPos === 'CB' || primaryPos === 'LB' || primaryPos === 'RB'
          ? 'def'
          : primaryPos === 'CDM' || primaryPos === 'CM' || primaryPos === 'CAM'
            ? 'mid'
            : 'fwd';

    const userDefX = primaryPos === 'LB' ? -13 : primaryPos === 'RB' ? 13 : -6;
    const userDefZ = primaryPos === 'CB' ? 23 : 20;
    const userMidX = primaryPos === 'CM' ? 0 : primaryPos === 'CDM' ? 0 : -5;
    const userMidZ = primaryPos === 'CDM' ? 13 : primaryPos === 'CAM' ? 3 : 8;
    const userFwdX = primaryPos === 'LW' ? -11 : primaryPos === 'RW' ? 11 : 2;
    const userFwdZ = primaryPos === 'ST' ? -2 : -3;

    const userSlotIdx =
      userRole === 'gk' ? 0 : userRole === 'def' ? 1 : userRole === 'mid' ? 3 : 6;

    const homeFormation: { role: BotActor['role']; x: number; z: number; num: number; isUser?: boolean }[] = [
      {
        role: 'gk',
        x: 0,
        z: HALF_L - 4,
        num: userSlotIdx === 0 && !initialStartOnBench ? career.contract.jerseyNumber : 1,
        isUser: !isManagerMode && !initialStartOnBench && userSlotIdx === 0,
      },
      {
        role: 'def',
        x: userSlotIdx === 1 ? userDefX : -10,
        z: userSlotIdx === 1 ? userDefZ : 22,
        num: userSlotIdx === 1 && !initialStartOnBench ? career.contract.jerseyNumber : 4,
        isUser: !isManagerMode && !initialStartOnBench && userSlotIdx === 1,
      },
      { role: 'def', x: 10, z: 22, num: 5 },
      {
        role: 'mid',
        x: userSlotIdx === 3 ? userMidX : -11,
        z: userSlotIdx === 3 ? userMidZ : 8,
        num: userSlotIdx === 3 && !initialStartOnBench ? career.contract.jerseyNumber : 8,
        isUser: !isManagerMode && !initialStartOnBench && userSlotIdx === 3,
      },
      { role: 'mid', x: 11, z: 8, num: 6 },
      { role: 'fwd', x: -7, z: -4, num: 11 },
      {
        role: 'fwd',
        x: userSlotIdx === 6 ? userFwdX : 5,
        z: userSlotIdx === 6 ? userFwdZ : -2,
        num: userSlotIdx === 6 && !initialStartOnBench ? career.contract.jerseyNumber : 9,
        isUser: !isManagerMode && !initialStartOnBench && userSlotIdx === 6,
      },
    ];

    homeFormation.forEach((slot, idx) => {
      const kidTeammate =
        isFamilyMatch && !slot.isUser && idx > 0 && kidsTeammates.length > 0
          ? kidsTeammates[(idx - 1) % kidsTeammates.length]
          : null;
      const mgrStarter = isManagerMode ? managerLineup.starters[idx] : undefined;
      const jerseyNum = mgrStarter ? mgrStarter.num : slot.num;
      const rig = createPlayerModel({
        appearance: slot.isUser
          ? career.profile.appearance
          : kidTeammate
            ? {
                skinTone: career.profile.appearance.skinTone,
                hairStyle: kidTeammate.gender === 'boy' ? 'short' : 'long',
                hairColor: career.profile.appearance.hairColor,
                facialHair: 'none',
                bootColor: '#facc15',
              }
            : {
                skinTone: '#d9a47c',
                hairStyle: jerseyNum % 2 === 0 ? 'short' : 'fade',
                hairColor: '#18181b',
                facialHair: 'stubble',
                bootColor: mgrStarter?.isSon ? '#facc15' : '#10b981',
              },
        primaryColor: slot.role === 'gk' ? '#f59e0b' : homePrimary,
        secondaryColor: homeSecondary,
        jerseyNumber: jerseyNum,
        heightCm: slot.isUser ? career.profile.heightCm : kidTeammate ? 156 : 179,
        maxAniso,
        highlightRingColor: slot.isUser ? '#10b981' : mgrStarter?.isSon || kidTeammate ? '#facc15' : undefined,
      });
      if (kidTeammate) {
        const kidScale = THREE.MathUtils.clamp(0.58 + kidTeammate.age * 0.028, 0.58, 0.96);
        rig.root.scale.setScalar(kidScale);
      }
      rig.root.position.set(slot.x, 0, slot.z);
      scene.add(rig.root);
      actors.push({
        rig,
        team: 'home',
        role: slot.role,
        num: jerseyNum,
        homePos: new THREE.Vector3(slot.x, 0, slot.z),
        pos: rig.root.position,
        vel: new THREE.Vector3(),
        kickCooldown: 0,
        kickAnim: 0,
        isUser: slot.isUser,
      });
    });

    // If starting from bench, spawn user rig on the touchline bench with true role ready to sub in
    let benchUserActor: BotActor | null = null;
    if (!isManagerMode && initialStartOnBench) {
      const targetHomeSlot = homeFormation[userSlotIdx];
      const userRig = createPlayerModel({
        appearance: career.profile.appearance,
        primaryColor: userRole === 'gk' ? '#f59e0b' : homePrimary,
        secondaryColor: homeSecondary,
        jerseyNumber: career.contract.jerseyNumber,
        heightCm: career.profile.heightCm,
        maxAniso,
        highlightRingColor: '#f59e0b',
      });
      userRig.root.position.set(-HALF_W - 1.3, 0, 8);
      userRig.root.rotation.y = Math.PI / 2;
      scene.add(userRig.root);
      benchUserActor = {
        rig: userRig,
        team: 'home',
        role: userRole,
        num: career.contract.jerseyNumber,
        homePos: new THREE.Vector3(targetHomeSlot.x, 0, targetHomeSlot.z),
        pos: userRig.root.position,
        vel: new THREE.Vector3(),
        kickCooldown: 0,
        kickAnim: 0,
        isUser: true,
      };
    }

    const awayPrimary =
      opponent.primaryColor === homePrimary ? '#e11d48' : opponent.primaryColor;
    const awayFormation: { role: BotActor['role']; x: number; z: number; num: number }[] = [
      { role: 'gk', x: 0, z: -HALF_L + 4, num: 1 },
      { role: 'def', x: -10, z: -22, num: 3 },
      { role: 'def', x: 10, z: -22, num: 2 },
      { role: 'mid', x: -11, z: -8, num: 8 },
      { role: 'mid', x: 11, z: -8, num: 14 },
      { role: 'fwd', x: -7, z: 5, num: 9 },
      { role: 'fwd', x: 7, z: 5, num: 10 },
    ];

    awayFormation.forEach((slot) => {
      const rig = createPlayerModel({
        appearance: {
          skinTone: slot.num % 3 === 0 ? '#8b5737' : '#f2c8a8',
          hairStyle: slot.num % 2 === 0 ? 'curly' : 'short',
          hairColor: '#27272a',
          facialHair: 'none',
          bootColor: '#38bdf8',
        },
        primaryColor: slot.role === 'gk' ? '#84cc16' : awayPrimary,
        secondaryColor: opponent.secondaryColor,
        jerseyNumber: slot.num,
        maxAniso,
      });
      rig.root.position.set(slot.x, 0, slot.z);
      rig.root.rotation.y = Math.PI;
      scene.add(rig.root);
      actors.push({
        rig,
        team: 'away',
        role: slot.role,
        num: slot.num,
        homePos: new THREE.Vector3(slot.x, 0, slot.z),
        pos: rig.root.position,
        vel: new THREE.Vector3(),
        kickCooldown: 0,
        kickAnim: 0,
      });
    });

    let userActor: BotActor | null = actors.find((a) => a.isUser) ?? null;

    const ballVel = new THREE.Vector3(0, 0, 0);
    let lastTouchActor: BotActor | null = null;
    let prevTouchActor: BotActor | null = null;
    let ownerActor: BotActor | null = null;
    let goalFreezeTimer = 0;
    let matchClockSec = 0;
    const TOTAL_MATCH_REAL_SEC = 108;
    let halfTimeDone = false;
    let ended = false;
    let userStamina = career.fitness;
    let celebrateTimer = 0;
    let teamPassingBoost = 0;
    let oppAttackDampen = 1;
    let botSub1Done = false;
    let botSub2Done = false;
    let userSubInDone = !initialStartOnBench;
    let userAutoSubOffChecked = false;
    let oppInjuryCheckTimer = 0;
    let userSpeedInjuryMult = 1;
    let teamAdrenalineTimer = 0;
    let refTension = 0; // 0..3 increases strictness on protests
    let clutchFocusUsed = false;
    let penaltyCooldown = 0;
    let focusSlowMoTimer = 0;
    let gkDiveTimer = 0;
    let gkDiveDir: -1 | 0 | 1 = 0;

    const diffFactor =
      career.difficulty === 'easy' ? 0.74 : career.difficulty === 'medium' ? 1.0 : 1.26;
    const oppSkillBoost = THREE.MathUtils.clamp((opponent.ovr - 65) / 30, -0.15, 0.35);
    const botSpeedScale = (0.86 + oppSkillBoost * 0.25) * diffFactor;

    const toastEvent = (msg: string, dur = 1800) => {
      setRatingEvent(msg);
      window.setTimeout(() => {
        setRatingEvent((cur) => (cur === msg ? null : cur));
      }, dur);
    };

    const showBannerTemp = (msg: string, dur = 2600) => {
      setSubReasonBanner(msg);
      window.setTimeout(() => {
        setSubReasonBanner((cur) => (cur === msg ? null : cur));
      }, dur);
    };

    const resetKickoff = () => {
      ball.position.set(0, 0.24, 0);
      ballVel.set(0, 0, 0);
      ownerActor = null;
      actors.forEach((a) => {
        if (a.injured || (a.isUser && (statsRef.current.redCard || userSubbedOffRef.current))) return;
        a.pos.copy(a.homePos);
        a.vel.set(0, 0, 0);
        a.kickCooldown = 0.5;
      });
    };

    const bumpRating = (delta: number, label?: string) => {
      statsRef.current.rating = Number(
        THREE.MathUtils.clamp(statsRef.current.rating + delta, 3.8, 10.0).toFixed(1)
      );
      setRating(statsRef.current.rating);
      if (label && !isManagerMode) {
        const sign = delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1);
        toastEvent(`${sign} ${label}`, 1600);
      }
    };

    const triggerUserSentOffOrSubbed = (reasonText: string, isRed = false, injWks = 0) => {
      if (!userActor || userSubbedOffRef.current) return;
      userSubbedOffRef.current = true;
      setUserSubbedOff(true);
      if (isRed) {
        statsRef.current.redCard = true;
        setRedCard(true);
      }
      if (injWks > 0) {
        statsRef.current.injuryWeeks = injWks;
        setInjuryWeeks(injWks);
      }
      statsRef.current.exitedMinute = Math.max(10, lastMinuteSent || 60);
      if (ownerActor === userActor) ownerActor = null;
      userActor.isUser = false;
      userActor.pos.set(-HALF_W - 1.5, 0, 10);
      userActor.vel.set(0, 0, 0);
      // Remove from active field actors if red card (10 men) else swap in bench striker
      const idx = actors.indexOf(userActor);
      if (idx !== -1) {
        if (isRed) {
          actors.splice(idx, 1);
        } else {
          // Coach brings on a fresh AI forward #21
          userActor.pos.copy(userActor.homePos);
          userActor.num = 21;
        }
      }
      userActor = null;
      showBannerTemp(reasonText, 4200);
      setFastForward(true);
    };

    const issueCardToUser = (directRed: boolean, reason: string) => {
      if (statsRef.current.redCard) return;
      soundFX.playWhistle(false);
      if (directRed || statsRef.current.yellowCards >= 1) {
        statsRef.current.yellowCards = Math.min(2, statsRef.current.yellowCards + (directRed ? 0 : 1));
        setYellowCards(statsRef.current.yellowCards);
        bumpRating(-1.2, directRed ? 'طرد مباشر 🟥' : 'صفراء ثانية = طرد 🟥');
        triggerUserSentOffOrSubbed(
          `🟥 بطاقة حمراء! ${reason} — تم طردك وإكمال المباراة بـ 10 لاعبين`,
          true
        );
      } else {
        statsRef.current.yellowCards += 1;
        setYellowCards(statsRef.current.yellowCards);
        bumpRating(-0.4, `بطاقة صفراء 🟨 (${reason})`);
        showBannerTemp(`🟨 بطاقة صفراء: ${reason}`, 2800);
      }
    };

    let managerHighPressTimer = 0;
    let managerBoostTimer = 0;

    controlsRef.current.applyHalfTimeBoost = (kind) => {
      if (kind === 'press') {
        setMentality('attacking');
        managerHighPressTimer = 18;
        managerBoostTimer = 18;
        userStamina = Math.min(100, userStamina + 8);
        setStamina(Math.round(userStamina));
        setHalfTimeTalkPicked('حفزت الفريق على الضغط العالي واستعادة الكرة سريعاً!');
      } else if (kind === 'pass') {
        teamPassingBoost = 0.25;
        managerBoostTimer = 16;
        bumpRating(0.2, 'خطة تكتيكية ذكية');
        setHalfTimeTalkPicked('اتفقت مع اللاعبين على التمرير السريع وبناء اللعب في العمق!');
      } else {
        setMentality('defensive');
        oppAttackDampen = 0.82;
        setHalfTimeTalkPicked('تم الاتفاق على إغلاق المساحات وتأمين الدفاع!');
      }
    };

    controlsRef.current.managerOrder = (order) => {
      if (!isManagerMode || matchPhaseRef.current !== 'playing' || ended) return;
      soundFX.playWhistle(false);
      if (order === 'attack') {
        setMentality('attacking');
        managerBoostTimer = 10;
        showBannerTemp('📣 توجيه المدرب: تقدم وهجوم شامل!', 1800);
      } else if (order === 'defend') {
        setMentality('defensive');
        oppAttackDampen = 0.84;
        showBannerTemp('🛡️ توجيه المدرب: تراجع وتأمين الدفاع!', 1800);
      } else if (order === 'press') {
        managerHighPressTimer = 11;
        setManagerPressActive(true);
        window.setTimeout(() => setManagerPressActive(false), 11000);
        showBannerTemp('🔥 توجيه المدرب: ضغط عالٍ على حامل الكرة!', 1800);
      } else if (order === 'pass') {
        if (ownerActor && ownerActor.team === 'home') {
          const mate = findBestPassTarget(ownerActor);
          if (mate) {
            kickBall(ownerActor, mate.pos.x - ownerActor.pos.x, mate.pos.z - ownerActor.pos.z, 19.5, 0.5);
            showBannerTemp(`⚽ أمر التمرير: مرر #${ownerActor.num} إلى #${mate.num}!`, 1400);
          } else {
            showBannerTemp('📣 مرروا الكرة بسرعة!', 1200);
          }
        } else {
          teamPassingBoost = Math.max(teamPassingBoost, 0.22);
          showBannerTemp('📣 استعدوا للتمرير السريع فور استلام الكرة!', 1400);
        }
      } else if (order === 'shoot') {
        if (ownerActor && ownerActor.team === 'home') {
          const aimX = (Math.random() - 0.5) * 5.2;
          kickBall(ownerActor, aimX - ownerActor.pos.x, -HALF_L + 2 - ownerActor.pos.z, 27, 2.3);
          showBannerTemp(`🎯 تسديدة بأمر المدرب من #${ownerActor.num}!`, 1600);
        } else {
          showBannerTemp('🎯 تقدموا وسددوا على المرمى!', 1200);
        }
      }
    };

    controlsRef.current.applyLiveSub = (starterNum, inPlayer) => {
      const target = actors.find((a) => a.team === 'home' && a.num === starterNum && !a.isUser);
      if (target) {
        target.num = inPlayer.num;
        target.kickCooldown = 0.2;
      }
      soundFX.playChime();
      showBannerTemp(`🔄 تبديل فني: دخول ${inPlayer.name} (#${inPlayer.num})`, 2600);
    };

    const triggerRefReactionPrompt = (reason: string, severe: boolean) => {
      if (statsRef.current.redCard || refDecisionRef.current) return;
      soundFX.playWhistle(false);
      const baseRisk =
        career.difficulty === 'hard' ? 76 : career.difficulty === 'medium' ? 58 : 42;
      const risk = Math.min(96, baseRisk + (severe ? 16 : 0) + refTension * 14);
      setRefDecision({ reason, severe, yellowRiskPct: risk });
    };

    controlsRef.current.resolveRefReaction = (choice) => {
      const dec = refDecisionRef.current;
      if (!dec) return;
      setRefDecision(null);

      if (choice === 'calm') {
        refTension = Math.max(0, refTension - 1);
        if (dec.severe) {
          issueCardToUser(false, `${dec.reason} (تخفيف لهدوئك)`);
        } else {
          bumpRating(0.1, 'انضباط واحترام للحكم');
          showBannerTemp(`⚖️ اكتفى الحكم بتحذير شفهي بعد هدوئك (${dec.reason})`, 2600);
        }
      } else {
        refTension = Math.min(3, refTension + 1);
        teamAdrenalineTimer = 14;
        bumpRating(0.1, 'حماس وغضب تحفيزي للفريق 🔥');
        if (Math.random() * 100 < dec.yellowRiskPct) {
          issueCardToUser(false, `الاعتراض على الحكم (${dec.reason})`);
        } else {
          showBannerTemp('🔥 اعتراض قوي رفع حماس اللاعبين دون بطاقة!', 2600);
        }
      }
    };

    const startFocusShotMode = (kind: 'penalty' | 'clutch') => {
      if (!userActor || focusShotRef.current || statsRef.current.redCard) return;
      if (kind === 'penalty') {
        soundFX.playWhistle(false);
        const penZ = -HALF_L + 11.2;
        ball.position.set(0, 0.24, penZ);
        ballVel.set(0, 0, 0);
        ownerActor = userActor;
        userActor.pos.set(0, 0, penZ + 2.0);
        userActor.vel.set(0, 0, 0);
        userActor.rig.root.rotation.y = Math.PI;
        actors.forEach((a) => {
          if (a === userActor) return;
          if (a.role === 'gk' && a.team === 'away') {
            a.pos.set(0, 0, -HALF_L + 3.0);
          } else if (a.role !== 'gk') {
            a.pos.set(a.homePos.x, 0, Math.max(-HALF_L + 18, a.pos.z));
            a.vel.set(0, 0, 0);
          }
        });
      }
      setFocusShot({
        kind,
        pressureLabel:
          kind === 'penalty'
            ? 'ركلة جزاء حاسمة — اختر التوقيت الدقيق!'
            : 'لحظة الحسم في الدقائق الأخيرة — ركز وسدد!',
      });
    };

    controlsRef.current.resolveFocusShot = (aimNorm, pwrNorm) => {
      const cur = focusShotRef.current;
      if (!cur || !userActor) return;
      setFocusShot(null);
      focusSlowMoTimer = 1.15;
      const clampedAimX = THREE.MathUtils.clamp((aimNorm - 0.5) * 6.9, -3.45, 3.45);
      const powerVal = THREE.MathUtils.clamp(pwrNorm / 100, 0.35, 1.0);
      statsRef.current.shotsTaken += 1;
      setShotsTaken(statsRef.current.shotsTaken);
      userShotFeedbackTimer = 1.8;

      const goalZ = -HALF_L + 2.2;
      const dx = clampedAimX - ball.position.x;
      const dz = goalZ - ball.position.z;
      const horizDist = Math.max(2, Math.hypot(dx, dz));
      const spd = 25 + powerVal * 12;
      const tFlight = Math.min(1.5, horizDist / (spd * 0.92));
      const targetY = 0.65 + powerVal * 1.25;
      const loftVy = THREE.MathUtils.clamp(
        (targetY - ball.position.y + 0.5 * 13.5 * tFlight * tFlight) / Math.max(0.18, tFlight),
        1.1,
        6.8
      );
      kickBall(userActor, dx, dz, spd, loftVy);
    };

    controlsRef.current.cancelFocusShot = () => {
      setFocusShot(null);
    };

    const findBestPassTarget = (passer: BotActor): BotActor | null => {
      let best: BotActor | null = null;
      let bestScore = -Infinity;
      const forwardDir = passer.team === 'home' ? -1 : 1;
      actors.forEach((cand) => {
        if (cand === passer || cand.team !== passer.team || cand.role === 'gk' || cand.injured) return;
        const dist = cand.pos.distanceTo(passer.pos);
        if (dist < 3 || dist > 38) return;
        const forwardGain = (cand.pos.z - passer.pos.z) * forwardDir;
        const score = forwardGain * 1.4 - dist * 0.4 + (cand.isUser ? 8 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      });
      return best;
    };

    const kickBall = (
      actor: BotActor,
      dirX: number,
      dirZ: number,
      speed: number,
      loft = 0.8
    ) => {
      ownerActor = null;
      actor.kickCooldown = 0.45;
      actor.kickAnim = 0.28;
      if (lastTouchActor !== actor) {
        prevTouchActor = lastTouchActor;
        lastTouchActor = actor;
      }
      _v1.set(dirX, 0, dirZ).normalize();
      ballVel.set(_v1.x * speed, loft, _v1.z * speed);
      actor.rig.root.rotation.y = Math.atan2(_v1.x, _v1.z);
      soundFX.playKick(THREE.MathUtils.clamp(speed / 28, 0.4, 1));
    };

    const keys: Record<string, boolean> = {};
    let charging = false;
    let chargeVal = 0.35;
    let userShotFeedbackTimer = 0;

    const getAimInput = (): { x: number; z: number; active: boolean } => {
      const kb = controlsCfgRef.current.keyboard;
      let ax = controlsRef.current.aimX;
      let az = controlsRef.current.aimZ;
      if (keys[kb.aimLeft]) ax -= 1;
      if (keys[kb.aimRight]) ax += 1;
      if (keys[kb.aimUp]) az -= 1;
      if (keys[kb.aimDown]) az += 1;
      return { x: ax, z: az, active: Math.abs(ax) > 0.1 || Math.abs(az) > 0.1 };
    };

    const findBestPassTargetByAim = (
      passer: BotActor,
      aim: { x: number; z: number; active: boolean }
    ): BotActor | null => {
      if (!aim.active) return findBestPassTarget(passer);
      const len = Math.hypot(aim.x, aim.z) || 1;
      const ux = aim.x / len;
      const uz = aim.z / len;
      let best: BotActor | null = null;
      let bestScore = -Infinity;
      actors.forEach((cand) => {
        if (cand === passer || cand.team !== passer.team || cand.role === 'gk' || cand.injured) return;
        const dx = cand.pos.x - passer.pos.x;
        const dz = cand.pos.z - passer.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2 || dist > 45) return;
        const dot = (dx / dist) * ux + (dz / dist) * uz;
        if (dot < 0.25) return;
        const score = dot * 32 - dist * 0.32;
        if (score > bestScore) {
          bestScore = score;
          best = cand;
        }
      });
      return best;
    };

    const isUserControllable = () =>
      Boolean(
        userActor &&
          !userOnBenchRef.current &&
          !userSubbedOffRef.current &&
          !ended &&
          goalFreezeTimer <= 0 &&
          !halfTimeRef.current &&
          matchPhaseRef.current === 'playing'
      );

    controlsRef.current.pass = () => {
      if (!isUserControllable() || !userActor) return;
      if (ownerActor === userActor) {
        const aim = getAimInput();
        const target = findBestPassTargetByAim(userActor, aim);
        statsRef.current.passesDone += 1;
        setPassesDone(statsRef.current.passesDone);
        if (target) {
          const dx = target.pos.x - ball.position.x + target.vel.x * 0.35;
          const dz = target.pos.z - ball.position.z + target.vel.z * 0.35;
          kickBall(userActor, dx, dz, 18.5 + teamPassingBoost * 5, 0.4);
          bumpRating(0.1, 'تمريرة ناجحة');
        } else if (aim.active) {
          kickBall(userActor, aim.x, aim.z, 18.5, 0.4);
        } else {
          const yaw = userActor.rig.root.rotation.y;
          kickBall(userActor, Math.sin(yaw), Math.cos(yaw), 17, 0.3);
        }
      } else if (ownerActor && ownerActor.team === 'home') {
        const dx = userActor.pos.x - ball.position.x;
        const dz = userActor.pos.z - ball.position.z;
        kickBall(ownerActor, dx, dz, 19, 0.4);
      } else {
        controlsRef.current.tackle();
      }
    };

    controlsRef.current.throughPass = () => {
      if (!isUserControllable() || !userActor || ownerActor !== userActor) return;
      const aim = getAimInput();
      const target = findBestPassTargetByAim(userActor, aim);
      statsRef.current.passesDone += 1;
      setPassesDone(statsRef.current.passesDone);
      if (target) {
        const dx = target.pos.x - ball.position.x + (aim.active ? aim.x * 4.5 : 0);
        const dz = target.pos.z - ball.position.z + (aim.active ? aim.z * 4.5 : -5);
        kickBall(userActor, dx, dz, 21.5, 1.2);
        bumpRating(0.2, 'تمريرة بينية خطيرة');
      } else if (aim.active) {
        kickBall(userActor, aim.x, aim.z, 21.5, 1.2);
      }
    };

    const computeUserAimX = (): number => {
      const aim = getAimInput();
      if (Math.abs(aim.x) > 0.08) {
        return THREE.MathUtils.clamp(aim.x, -1, 1) * 3.22;
      }
      const facingHint = userActor ? Math.sin(userActor.rig.root.rotation.y) * 1.45 : 0;
      return THREE.MathUtils.clamp(facingHint, -1.9, 1.9);
    };

    const executeShot = (power: number, explicitAimX?: number) => {
      if (!isUserControllable() || !userActor) return;
      const distToBall = userActor.pos.distanceTo(ball.position);
      const canStrike = ownerActor === userActor || (!ownerActor && distToBall <= 2.5);
      if (!canStrike) return;

      statsRef.current.shotsTaken += 1;
      setShotsTaken(statsRef.current.shotsTaken);
      userShotFeedbackTimer = 1.6;

      if (ownerActor === userActor && userActor.role === 'gk') {
        const partner = findBestPassTarget(userActor);
        if (partner) {
          kickBall(userActor, partner.pos.x - userActor.pos.x, partner.pos.z - userActor.pos.z, 23, 1.9);
        } else {
          kickBall(userActor, (Math.random() - 0.5) * 0.4, -1, 25, 2.3);
        }
        toastEvent('توزيع الكرة من الحارس 🧤', 1200);
        return;
      }

      const goalZ = -HALF_L + 2.2;
      const aim = getAimInput();
      const baseAimX =
        explicitAimX !== undefined ? THREE.MathUtils.clamp(explicitAimX, -3.55, 3.55) : computeUserAimX();
      const maxDispersion = Math.max(0.18, (92 - career.attributes.shooting) * 0.025);
      const targetX = baseAimX + (Math.random() - 0.5) * 2 * maxDispersion;

      const dx = targetX - ball.position.x;
      const dz = goalZ - ball.position.z;
      const horizDist = Math.max(2, Math.hypot(dx, dz));

      const clampedPower = THREE.MathUtils.clamp(power, 0.25, 1.0);
      const spd = 23 + clampedPower * 12;
      const tFlight = Math.min(1.65, horizDist / (spd * 0.92));
      const heightAdj = aim.z < -0.15 ? 0.65 : aim.z > 0.15 ? -0.45 : 0;
      const overPowerRise = clampedPower > 0.88 ? (clampedPower - 0.88) * 9.5 : 0;
      const desiredTargetY = Math.max(
        0.28,
        (horizDist < 10 ? 0.5 + clampedPower * 0.85 : 0.72 + clampedPower * 1.1) + heightAdj + overPowerRise
      );
      const loftVy = THREE.MathUtils.clamp(
        (desiredTargetY - ball.position.y + 0.5 * 13.5 * tFlight * tFlight) / Math.max(0.18, tFlight),
        1.05,
        7.1
      );

      kickBall(userActor, dx, dz, spd, loftVy);
    };

    controlsRef.current.shoot = (power: number) => {
      executeShot(power);
    };

    controlsRef.current.gkDive = (dir: -1 | 0 | 1) => {
      if (!isUserControllable() || !userActor || userActor.role !== 'gk' || gkDiveTimer > 0) return;
      gkDiveDir = dir;
      gkDiveTimer = 0.48;
      userActor.kickAnim = 0.35;
      if (dir !== 0) {
        userActor.vel.x = dir * 12.2;
      } else {
        userActor.vel.z = -5.5;
      }
      soundFX.playKick(0.35);
    };

    controlsRef.current.tackle = () => {
      if (!isUserControllable() || !userActor || userActor.kickCooldown > 0) return;
      if (userActor.role === 'gk') {
        controlsRef.current.gkDive(0);
        return;
      }
      userActor.kickAnim = 0.25;
      userActor.kickCooldown = 0.5;
      const sweepRadius = userActor.role === 'def' ? 2.65 : 2.35;
      if (userActor.pos.distanceTo(ball.position) < sweepRadius) {
        ownerActor = userActor;
        lastTouchActor = userActor;
        statsRef.current.tacklesWon += 1;
        setTacklesWon(statsRef.current.tacklesWon);
        const defBoxClear = userActor.role === 'def' && userActor.pos.z > 12;
        bumpRating(defBoxClear ? 0.45 : 0.3, defBoxClear ? 'تدخل دفاعي حاسم 🛡️' : 'افتكاك نظيف للكرة');
        soundFX.playKick(0.5);
      }
    };

    // Rough Tackle ("تكسير") -> high chance of foul, yellow/red card, & opponent injury!
    controlsRef.current.roughTackle = () => {
      if (!isUserControllable() || !userActor || userActor.kickCooldown > 0) return;
      userActor.kickAnim = 0.32;
      userActor.kickCooldown = 0.75;
      const yaw = userActor.rig.root.rotation.y;
      userActor.pos.x = THREE.MathUtils.clamp(userActor.pos.x + Math.sin(yaw) * 1.35, -HALF_W + 1, HALF_W - 1);
      userActor.pos.z = THREE.MathUtils.clamp(userActor.pos.z + Math.cos(yaw) * 1.35, -HALF_L + 1, HALF_L - 1);

      const nearOpp = actors.find(
        (a) => a.team === 'away' && a.role !== 'gk' && a.pos.distanceTo(userActor!.pos) < 2.6
      );

      if (nearOpp) {
        soundFX.playKick(0.9);
        // Push opponent away
        nearOpp.vel.set(Math.sin(yaw) * 9, 0, Math.cos(yaw) * 9);
        nearOpp.kickCooldown = 1.2;

        // 28% chance opponent gets injured & stretched off
        const injuredOpp = Math.random() < 0.28;
        if (injuredOpp) {
          nearOpp.injured = true;
          nearOpp.pos.set(HALF_W + 1.4, 0, 0);
          showBannerTemp(`🚑 إصابة لاعب ${opponent.shortName} #${nearOpp.num} واضطرارهم للتبديل!`, 3200);
        }

        const foulRoll = Math.random();
        if (foulRoll < (injuredOpp ? 0.94 : 0.74)) {
          ownerActor = nearOpp.injured ? null : nearOpp;
          if (!nearOpp.injured) {
            ball.position.set(nearOpp.pos.x, 0.24, nearOpp.pos.z - 0.5);
            ballVel.set(0, 0, 0);
          }
          const isDirectRed = injuredOpp && Math.random() < 0.38;
          if (isDirectRed) {
            issueCardToUser(true, 'تكسير عنيف جداً وتسبب بإصابة');
          } else {
            triggerRefReactionPrompt(
              injuredOpp ? 'تكسير عنيف تسبب بإصابة' : 'تدخل قوي على الخصم',
              injuredOpp
            );
          }
          return;
        }
      }

      if (userActor.pos.distanceTo(ball.position) < 2.65) {
        ownerActor = userActor;
        lastTouchActor = userActor;
        statsRef.current.tacklesWon += 1;
        setTacklesWon(statsRef.current.tacklesWon);
        toastEvent('تكسير قوي وانتزاع الكرة دون مخالفة!');
      }
    };

    // Deliberate Handball ("يد") -> Easy 80%, Medium 90%, Hard 99% caught!
    controlsRef.current.handball = () => {
      if (!isUserControllable() || !userActor || userActor.kickCooldown > 0) return;
      if (userActor.pos.distanceTo(ball.position) > 2.45) {
        toastEvent('اقترب من الكرة لاستخدام اليد', 1100);
        return;
      }

      userActor.kickCooldown = 0.85;
      const catchProb =
        career.difficulty === 'easy' ? 0.8 : career.difficulty === 'medium' ? 0.9 : 0.99;

      if (Math.random() < catchProb) {
        soundFX.playWhistle(false);
        ownerActor = null;
        ballVel.set(0, 0, 0);
        const oppKicker = actors.find((a) => a.team === 'away' && a.role !== 'gk');
        if (oppKicker) {
          ownerActor = oppKicker;
          ball.position.set(userActor.pos.x, 0.24, userActor.pos.z);
        }
        if (userActor.pos.z > HALF_L - 14) {
          showBannerTemp('⚠️ لمسة يد داخل منطقة الجزاء! ركلة جزاء للخصم!', 2800);
          if (Math.random() < 0.78) {
            statsRef.current.awayGoals += 1;
            setAwayGoals(statsRef.current.awayGoals);
            setGoalBanner(`هدف من ركلة جزاء لصالح ${opponent.shortName}!`);
            goalFreezeTimer = 2.0;
          }
        }
        triggerRefReactionPrompt('لمسة يد واضحة', false);
      } else {
        ownerActor = userActor;
        lastTouchActor = userActor;
        ballVel.set(0, 0, 0);
        soundFX.playChime();
        bumpRating(0.2, '🖐️ لمسة يد لم يرها الحكم!');
        showBannerTemp('🖐️ سيطرت على الكرة بيدك ولم يلاحظها الحكم!', 2200);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const kb = controlsCfgRef.current.keyboard;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;
      if (e.code === kb.pass || (kb.pass === 'Space' && e.code === 'KeyJ')) {
        e.preventDefault();
        if (userActor?.role === 'gk' && ownerActor !== userActor) {
          controlsRef.current.gkDive(0);
        } else {
          controlsRef.current.pass();
        }
      } else if (e.code === 'KeyQ' && userActor?.role === 'gk') {
        controlsRef.current.gkDive(-1);
      } else if (e.code === 'KeyE' && userActor?.role === 'gk') {
        controlsRef.current.gkDive(1);
      } else if (e.code === kb.through) {
        controlsRef.current.throughPass();
      } else if (e.code === kb.tackle) {
        controlsRef.current.tackle();
      } else if (e.code === kb.roughTackle) {
        controlsRef.current.roughTackle();
      } else if (e.code === kb.handball) {
        controlsRef.current.handball();
      } else if (e.code === kb.camera) {
        setCameraMode((prev) =>
          isManagerMode
            ? prev === 'tactical'
              ? 'broadcast'
              : 'tactical'
            : prev === 'pro'
              ? 'broadcast'
              : 'pro'
        );
      } else if (e.code === kb.shoot && !charging) {
        charging = true;
        chargeVal = 0.42;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const kb = controlsCfgRef.current.keyboard;
      keys[e.code] = false;
      if (e.code === kb.shoot && charging) {
        charging = false;
        setShootCharge(0);
        controlsRef.current.shoot(chargeVal);
      }
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), HALF_L - 2.2);
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    let matchCamYaw = 0;
    let matchCamPitch = 0.56;
    let matchCamDist = 21;
    let matchDragging = false;
    let matchDragMoved = false;
    let matchDragPtrId = -1;
    let matchLastX = 0;
    let matchLastY = 0;

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (e.button === 0 || e.pointerType === 'touch') {
        matchDragging = true;
        matchDragMoved = false;
        matchDragPtrId = e.pointerId;
        matchLastX = e.clientX;
        matchLastY = e.clientY;
      }
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!matchDragging || e.pointerId !== matchDragPtrId) return;
      const dx = e.clientX - matchLastX;
      const dy = e.clientY - matchLastY;
      if (Math.hypot(dx, dy) > 4) matchDragMoved = true;
      matchLastX = e.clientX;
      matchLastY = e.clientY;
      matchCamYaw -= dx * 0.0065;
      matchCamPitch = THREE.MathUtils.clamp(matchCamPitch + dy * 0.0055, 0.16, 1.15);
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      if (e.pointerId === matchDragPtrId) {
        const wasTap = !matchDragMoved;
        matchDragging = false;
        matchDragPtrId = -1;
        if (!wasTap) return;
      }
      if (isManagerMode || !isUserControllable() || !userActor) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const distToBall = userActor.pos.distanceTo(ball.position);
      if (ownerActor !== userActor && (ownerActor !== null || distToBall > 2.65)) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        if (hitPoint.z < ball.position.z - 1.5) {
          let aimX = hitPoint.x;
          if (raycaster.ray.intersectPlane(goalPlane, _v1)) {
            aimX = THREE.MathUtils.clamp(_v1.x, -3.55, 3.55);
          }
          executeShot(0.76, aimX);
        }
      }
    };

    const onCanvasWheel = (e: WheelEvent) => {
      matchCamDist = THREE.MathUtils.clamp(matchCamDist + e.deltaY * 0.012, 12, 34);
    };

    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);
    renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: true });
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

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;
    let lastMinuteSent = 0;
    let prevGpPass = false;
    let prevGpThrough = false;
    let prevGpTackle = false;
    let prevGpRough = false;
    let prevGpHand = false;
    let prevGpCam = false;
    let gpShootCharging = false;

    const tick = () => {
      if (!alive) return;
      const rawDt = Math.min(clock.getDelta(), 0.055);
      const elapsed = clock.elapsedTime;

      const modalPaused = Boolean(refDecisionRef.current);
      if (focusSlowMoTimer > 0) focusSlowMoTimer = Math.max(0, focusSlowMoTimer - rawDt);
      const timeScale = modalPaused
        ? 0
        : focusShotRef.current
          ? 0.22
          : focusSlowMoTimer > 0
            ? 0.48
            : 1.0;
      const dt = rawDt * timeScale;

      if (teamAdrenalineTimer > 0) teamAdrenalineTimer = Math.max(0, teamAdrenalineTimer - rawDt);
      if (penaltyCooldown > 0) penaltyCooldown = Math.max(0, penaltyCooldown - rawDt);

      // Oscillate Focus Shot Accuracy & Power meters smoothly in real-time
      if (focusShotRef.current) {
        const pressureFreq =
          career.difficulty === 'hard' ? 4.3 : career.difficulty === 'medium' ? 3.4 : 2.6;
        setFocusCursor(Math.round(50 + Math.sin(elapsed * pressureFreq) * 44));
        setFocusPower(Math.round(68 + Math.cos(elapsed * (pressureFreq * 0.8)) * 28));
      }

      animateStadiumEnvironment(stadium, elapsed, celebrateTimer > 0);
      weatherFX.update(rawDt);

      // Gamepad polling if active or connected
      let gpMoveX = 0;
      let gpMoveZ = 0;
      let gpSprint = false;
      if (deviceModeRef.current === 'gamepad') {
        const gp = readGamepadSnapshot(controlsCfgRef.current);
        if (gp.connected) {
          gpMoveX = gp.moveX;
          gpMoveZ = gp.moveZ;
          gpSprint = gp.sprint;
          controlsRef.current.aimX = gp.aimX;
          controlsRef.current.aimZ = gp.aimZ;
          if (gp.pass && !prevGpPass) controlsRef.current.pass();
          if (gp.through && !prevGpThrough) controlsRef.current.throughPass();
          if (gp.tackle && !prevGpTackle) controlsRef.current.tackle();
          if (gp.roughTackle && !prevGpRough) controlsRef.current.roughTackle();
          if (gp.handball && !prevGpHand) controlsRef.current.handball();
          if (gp.cameraToggle && !prevGpCam) {
            setCameraMode((prev) => (prev === 'pro' ? 'broadcast' : 'pro'));
          }
          if (gp.shoot && !gpShootCharging) {
            gpShootCharging = true;
            charging = true;
            chargeVal = 0.42;
          } else if (!gp.shoot && gpShootCharging) {
            gpShootCharging = false;
            charging = false;
            setShootCharge(0);
            controlsRef.current.shoot(chargeVal);
          }
          prevGpPass = gp.pass;
          prevGpThrough = gp.through;
          prevGpTackle = gp.tackle;
          prevGpRough = gp.roughTackle;
          prevGpHand = gp.handball;
          prevGpCam = gp.cameraToggle;
        }
      }

      if (matchPhaseRef.current === 'playing' && !ended && !halfTimeRef.current && !modalPaused) {
        if (goalFreezeTimer > 0) {
          goalFreezeTimer -= rawDt;
          celebrateTimer = Math.max(0, celebrateTimer - rawDt);
          if (goalFreezeTimer <= 0) {
            setGoalBanner(null);
            resetKickoff();
          }
        } else if (!focusShotRef.current) {
          const speedMult = fastForwardRef.current ? 5.5 : 1;
          matchClockSec += dt * speedMult;
          const min = Math.min(90, Math.floor((matchClockSec / TOTAL_MATCH_REAL_SEC) * 90));
          if (min !== lastMinuteSent) {
            lastMinuteSent = min;
            setMatchMinute(min);

            // Bench -> Bring user onto the pitch around minute 54' in their true role
            if (!userSubInDone && benchUserActor && min >= 54) {
              userSubInDone = true;
              const replaceTarget =
                actors.find((a) => a.team === 'home' && a.role === benchUserActor!.role) ??
                actors.find((a) => a.team === 'home' && a.role === 'fwd');
              if (replaceTarget) {
                replaceTarget.pos.set(-HALF_W - 1.5, 0, 14);
                const rIdx = actors.indexOf(replaceTarget);
                if (rIdx !== -1) actors.splice(rIdx, 1);
              }
              benchUserActor.pos.copy(benchUserActor.homePos);
              actors.push(benchUserActor);
              userActor = benchUserActor;
              userOnBenchRef.current = false;
              setUserOnBench(false);
              fastForwardRef.current = false;
              setFastForward(false);
              statsRef.current.enteredMinute = min;
              soundFX.playWhistle(false);
              showBannerTemp(`🔄 تبديل: دخول ${career.profile.fullName} #${career.contract.jerseyNumber} إلى أرض الملعب!`, 3400);
            }

            // Coach AI teammate substitutions
            if (!botSub1Done && min >= 62) {
              botSub1Done = true;
              const midBot = actors.find((a) => a.team === 'home' && a.role === 'mid' && !a.isUser);
              if (midBot) {
                midBot.kickCooldown = 0;
                showBannerTemp(`🔄 تبديل لـ ${homeClub.shortName}: خروج #${midBot.num} ودخول #18`, 2600);
              }
            }
            if (!botSub2Done && min >= 76) {
              botSub2Done = true;
              const oppBot = actors.find((a) => a.team === 'away' && a.role === 'mid');
              if (oppBot) {
                showBannerTemp(`🔄 تبديل لـ ${opponent.shortName}: خروج #${oppBot.num} ودخول #20`, 2600);
              }
            }

            // Coach subs YOU off if rating drops low or critically exhausted after 60'
            if (
              !isManagerMode &&
              !userAutoSubOffChecked &&
              userSubInDone &&
              !userSubbedOffRef.current &&
              min >= 60 &&
              (statsRef.current.rating < 5.7 || (userStamina < 24 && statsRef.current.yellowCards > 0))
            ) {
              userAutoSubOffChecked = true;
              triggerUserSentOffOrSubbed(
                `🔄 قرار فني من المدرب: تم استبدالك لإراحتك بسبب ${
                  statsRef.current.rating < 5.7 ? 'تراجع التقييم' : 'الإجهاد والإنذار'
                }`,
                false,
                0
              );
            }
          }

          if (!halfTimeDone && min >= 45) {
            halfTimeDone = true;
            setHalfTimePaused(true);
            userStamina = Math.min(100, userStamina + 14);
            setStamina(Math.round(userStamina));
            soundFX.playWhistle(false);
            resetKickoff();
          }
          if (matchClockSec >= TOTAL_MATCH_REAL_SEC) {
            ended = true;
            setFastForward(false);
            setMatchEnded(true);
            soundFX.playWhistle(true);
          }
        }
      }

      if (charging) {
        chargeVal = Math.min(1, chargeVal + dt * 1.35);
        setShootCharge(Math.round(chargeVal * 100));
      }

      if (userShotFeedbackTimer > 0) userShotFeedbackTimer = Math.max(0, userShotFeedbackTimer - dt);

      const userCanShootNow =
        isUserControllable() &&
        userActor &&
        (ownerActor === userActor || (!ownerActor && userActor.pos.distanceTo(ball.position) <= 2.65));

      if (isUserControllable() && userActor && ownerActor === userActor) {
        const aim = getAimInput();
        const pt = findBestPassTargetByAim(userActor, aim);
        if (pt) {
          passTargetRing.visible = true;
          passTargetRing.position.set(pt.pos.x, 0.03, pt.pos.z);
        } else if (aim.active) {
          const len = Math.hypot(aim.x, aim.z) || 1;
          passTargetRing.visible = true;
          passTargetRing.position.set(
            THREE.MathUtils.clamp(userActor.pos.x + (aim.x / len) * 10, -HALF_W + 2, HALF_W - 2),
            0.03,
            THREE.MathUtils.clamp(userActor.pos.z + (aim.z / len) * 10, -HALF_L + 2, HALF_L - 2)
          );
        } else {
          passTargetRing.visible = false;
        }
      } else {
        passTargetRing.visible = false;
      }

      if (userCanShootNow && ball.position.z < 18) {
        const aim = getAimInput();
        const previewAimX = computeUserAimX();
        const baseY = charging ? 0.8 + chargeVal * 0.85 : 1.05;
        const reticleY = THREE.MathUtils.clamp(
          baseY + (aim.z < -0.15 ? 0.65 : aim.z > 0.15 ? -0.48 : 0),
          0.35,
          2.15
        );
        shootAimReticle.visible = true;
        shootAimReticle.position.set(previewAimX, reticleY, -HALF_L + 2.25);
        const pulse = charging
          ? 1.15 + Math.sin(elapsed * 14) * 0.14
          : 1 + Math.sin(elapsed * 5) * 0.08;
        shootAimReticle.scale.setScalar(pulse);
        shootAimReticleMat.color.set(charging ? '#f59e0b' : '#10b981');

        const linePos = aimGuideGeo.attributes.position as THREE.BufferAttribute;
        linePos.setXYZ(0, ball.position.x, 0.06, ball.position.z);
        linePos.setXYZ(1, previewAimX, 0.06, -HALF_L + 2.2);
        linePos.needsUpdate = true;
        aimGuideLine.visible = true;
        aimGuideMat.color.set(charging ? '#fbbf24' : '#34d399');
      } else {
        shootAimReticle.visible = false;
        aimGuideLine.visible = false;
      }

      const mentOffset =
        controlsRef.current.mentality === 'attacking'
          ? -8
          : controlsRef.current.mentality === 'defensive'
            ? 8
            : 0;

      let closestHome: BotActor | null = null;
      let closestAway: BotActor | null = null;
      let minHomeDist = Infinity;
      let minAwayDist = Infinity;

      actors.forEach((a) => {
        if (a.kickCooldown > 0) a.kickCooldown = Math.max(0, a.kickCooldown - dt);
        if (a.kickAnim > 0) a.kickAnim = Math.max(0, a.kickAnim - dt);
        if (a.role === 'gk' || a.injured) return;
        const d = a.pos.distanceTo(ball.position);
        if (a.team === 'home' && !a.isUser && d < minHomeDist) {
          minHomeDist = d;
          closestHome = a;
        }
        if (a.team === 'away' && d < minAwayDist) {
          minAwayDist = d;
          closestAway = a;
        }
      });

      if (benchUserActor && userOnBenchRef.current) {
        animatePlayerRig(benchUserActor.rig, 0, elapsed, 0, false);
      }

      actors.forEach((actor) => {
        if (actor.injured) {
          animatePlayerRig(actor.rig, 0, elapsed, 0, false);
          return;
        }
        if (
          matchPhaseRef.current !== 'playing' ||
          ended ||
          goalFreezeTimer > 0 ||
          halfTimeRef.current
        ) {
          animatePlayerRig(actor.rig, 0, elapsed, 0, actor.isUser && celebrateTimer > 0);
          return;
        }

        if (actor.isUser) {
          if (focusShotRef.current) {
            animatePlayerRig(actor.rig, 0, elapsed, 0, false);
            return;
          }
          if (gkDiveTimer > 0) {
            gkDiveTimer = Math.max(0, gkDiveTimer - dt);
            actor.pos.addScaledVector(actor.vel, dt);
            actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -7.5, 7.5);
            actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, HALF_L - 16, HALF_L - 1.5);
            actor.rig.root.rotation.z = THREE.MathUtils.damp(
              actor.rig.root.rotation.z,
              gkDiveDir === 0 ? 0 : -gkDiveDir * 0.72,
              14,
              dt
            );
            actor.rig.root.position.y = gkDiveTimer > 0.14 ? Math.sin((gkDiveTimer / 0.48) * Math.PI) * 0.55 : 0;
            animatePlayerRig(actor.rig, 6, elapsed, 0.2);
            return;
          }
          actor.rig.root.rotation.z = THREE.MathUtils.damp(actor.rig.root.rotation.z, 0, 10, dt);
          actor.rig.root.position.y = 0;

          const kb = controlsCfgRef.current.keyboard;
          let mx = controlsRef.current.moveX + gpMoveX;
          let mz = controlsRef.current.moveZ + gpMoveZ;
          if (keys[kb.moveLeft]) mx -= 1;
          if (keys[kb.moveRight]) mx += 1;
          if (keys[kb.moveUp]) mz -= 1;
          if (keys[kb.moveDown]) mz += 1;

          const sprinting =
            (keys[kb.sprint] ||
              (kb.sprint === 'ShiftLeft' && keys['ShiftRight']) ||
              controlsRef.current.sprint ||
              gpSprint) &&
            userStamina > 12;
          const adrenalineBoost = teamAdrenalineTimer > 0 ? 1.09 : 1.0;
          const paceBase =
            (7.8 + (career.attributes.pace - 60) * 0.075 + (career.readiness - 70) * 0.025) *
            userSpeedInjuryMult *
            adrenalineBoost;
          const maxSpd = sprinting ? paceBase * 1.28 : paceBase;

          if (Math.abs(mx) > 0.06 || Math.abs(mz) > 0.06) {
            if (controlsRef.current.cameraMode === 'broadcast' && Math.abs(matchCamYaw) < 0.01) {
              _v1.set(mz, 0, -mx);
            } else {
              const cosY = Math.cos(matchCamYaw);
              const sinY = Math.sin(matchCamYaw);
              _v1.set(mx * cosY + mz * sinY, 0, -mx * sinY + mz * cosY);
            }
            if (_v1.length() > 1) _v1.normalize();
            actor.vel.x = THREE.MathUtils.damp(actor.vel.x, _v1.x * maxSpd, 13, dt);
            actor.vel.z = THREE.MathUtils.damp(actor.vel.z, _v1.z * maxSpd, 13, dt);
            const targetYaw = Math.atan2(_v1.x, _v1.z);
            let diffYaw = targetYaw - actor.rig.root.rotation.y;
            while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
            while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
            actor.rig.root.rotation.y += diffYaw * Math.min(1, dt * 13);
            if (sprinting) userStamina = Math.max(8, userStamina - dt * 4.2);
          } else {
            actor.vel.x = THREE.MathUtils.damp(actor.vel.x, 0, 12, dt);
            actor.vel.z = THREE.MathUtils.damp(actor.vel.z, 0, 12, dt);
            if (actor.role === 'gk') {
              actor.rig.root.rotation.y = THREE.MathUtils.damp(actor.rig.root.rotation.y, Math.PI, 8, dt);
            }
            userStamina = Math.min(100, userStamina + dt * 2.6);
          }
          setStamina(Math.round(userStamina));

          actor.pos.addScaledVector(actor.vel, dt);
          if (actor.role === 'gk') {
            actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -12, 12);
            actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, HALF_L - 17, HALF_L - 1.2);
          } else {
            actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -HALF_W + 0.8, HALF_W - 0.8);
            actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, -HALF_L + 0.8, HALF_L - 0.8);
          }
          animatePlayerRig(actor.rig, actor.vel.length(), elapsed, actor.kickAnim);

          // Trigger Final-Minute Clutch Focus Mode once when >= 83', close score, and near opponent goal!
          if (
            !clutchFocusUsed &&
            !isManagerMode &&
            actor.role !== 'gk' &&
            ownerActor === actor &&
            lastMinuteSent >= 83 &&
            Math.abs(statsRef.current.homeGoals - statsRef.current.awayGoals) <= 1 &&
            actor.pos.z < -17
          ) {
            clutchFocusUsed = true;
            startFocusShotMode('clutch');
          }
          return;
        }

        if (actor.role === 'gk') {
          const goalZ = actor.team === 'home' ? HALF_L - 4 : -HALF_L + 4;
          const gkMaxLateralSpd =
            career.difficulty === 'easy' ? 4.35 : career.difficulty === 'medium' ? 5.65 : 6.95;

          const shotComing =
            !ownerActor &&
            ((actor.team === 'away' && ballVel.z < -9) || (actor.team === 'home' && ballVel.z > 9));

          let targetX = THREE.MathUtils.clamp(ball.position.x * 0.54, -3.1, 3.1);
          if (shotComing) {
            const tGoal = Math.min(0.9, Math.abs(goalZ - ball.position.z) / Math.max(8, Math.abs(ballVel.z)));
            const predX = ball.position.x + ballVel.x * tGoal;
            const reactWeight =
              career.difficulty === 'easy' ? 0.65 : career.difficulty === 'medium' ? 0.82 : 0.95;
            targetX = THREE.MathUtils.clamp(THREE.MathUtils.lerp(targetX, predX, reactWeight), -3.25, 3.25);
          }

          const dx = targetX - actor.pos.x;
          const dz = goalZ - actor.pos.z;
          const desiredVx = THREE.MathUtils.clamp(dx * 3.8, -gkMaxLateralSpd, gkMaxLateralSpd);
          actor.vel.set(desiredVx, 0, dz * 3.2);
          actor.pos.addScaledVector(actor.vel, dt);
          actor.rig.root.rotation.y = actor.team === 'home' ? Math.PI : 0;

          if (ownerActor === actor) {
            const partner = findBestPassTarget(actor);
            if (partner) {
              kickBall(actor, partner.pos.x - actor.pos.x, partner.pos.z - actor.pos.z, 19, 1.2);
            } else {
              kickBall(actor, (Math.random() - 0.5) * 0.4, actor.team === 'home' ? -1 : 1, 21, 2.0);
            }
          }
          animatePlayerRig(actor.rig, actor.vel.length(), elapsed, actor.kickAnim);
          return;
        }

        const teamHasBall = ownerActor?.team === actor.team;
        if (managerHighPressTimer > 0) managerHighPressTimer = Math.max(0, managerHighPressTimer - dt * 0.14);
        if (managerBoostTimer > 0) managerBoostTimer = Math.max(0, managerBoostTimer - dt * 0.14);
        const pressingActive = actor.team === 'home' && managerHighPressTimer > 0;
        const isChaser =
          actor === closestHome ||
          actor === closestAway ||
          (pressingActive && actor.role === 'fwd' && !teamHasBall);
        const attackDir = actor.team === 'home' ? -1 : 1;
        const homeBoost = actor.team === 'home' && managerBoostTimer > 0 ? 1.12 : 1.0;

        if (ownerActor === actor) {
          const targetGoalZ = actor.team === 'home' ? -HALF_L + 2 : HALF_L - 2;
          const distToGoal = Math.abs(targetGoalZ - actor.pos.z);

          if (distToGoal < (actor.team === 'away' && userRole === 'gk' ? 24 : 19) && Math.random() < 0.08 * botSpeedScale * (actor.team === 'away' ? oppAttackDampen : 1.08)) {
            const aimX = (Math.random() - 0.5) * 5.2;
            kickBall(actor, aimX - actor.pos.x, targetGoalZ - actor.pos.z, 25, 2.5);
          } else if (Math.random() < 0.035 + (actor.team === 'home' ? teamPassingBoost * 0.1 : 0)) {
            const mate = findBestPassTarget(actor);
            if (mate) {
              kickBall(actor, mate.pos.x - actor.pos.x, mate.pos.z - actor.pos.z, 17.5, 0.5);
            }
          } else {
            _v2
              .set(Math.sin(elapsed + actor.homePos.x) * 4 - actor.pos.x * 0.1, 0, attackDir)
              .normalize();
            const spd = 6.8 * (actor.team === 'away' ? botSpeedScale * oppAttackDampen : homeBoost);
            actor.vel.copy(_v2).multiplyScalar(spd);
            actor.rig.root.rotation.y = Math.atan2(_v2.x, _v2.z);
          }
        } else if (isChaser && (!ownerActor || ownerActor.team !== actor.team)) {
          _v2.copy(ball.position).sub(actor.pos);
          _v2.y = 0;
          if (_v2.lengthSq() > 0.01) {
            _v2.normalize();
            const spd =
              (pressingActive ? 8.1 : 6.9) *
              (actor.team === 'away' ? botSpeedScale * oppAttackDampen : 1.04 * homeBoost);
            actor.vel.copy(_v2).multiplyScalar(spd);
            actor.rig.root.rotation.y = Math.atan2(_v2.x, _v2.z);
          }
        } else {
          const shiftZ =
            ball.position.z * 0.42 +
            (teamHasBall ? attackDir * 9 : -attackDir * 5) +
            (actor.team === 'home' ? mentOffset : 0);
          _v1.set(
            THREE.MathUtils.clamp(actor.homePos.x + ball.position.x * 0.25, -HALF_W + 3, HALF_W - 3),
            0,
            THREE.MathUtils.clamp(actor.homePos.z * 0.65 + shiftZ, -HALF_L + 6, HALF_L - 6)
          );
          _v2.copy(_v1).sub(actor.pos);
          _v2.y = 0;
          const d = _v2.length();
          if (d > 0.6) {
            _v2.normalize();
            const spd = Math.min(6.4, d * 2.2);
            actor.vel.copy(_v2).multiplyScalar(spd);
            actor.rig.root.rotation.y = Math.atan2(_v2.x, _v2.z);
          } else {
            actor.vel.multiplyScalar(0.8);
          }
        }

        actor.pos.addScaledVector(actor.vel, dt);
        actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -HALF_W + 0.8, HALF_W - 0.8);
        actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, -HALF_L + 0.8, HALF_L - 0.8);
        animatePlayerRig(actor.rig, actor.vel.length(), elapsed, actor.kickAnim);
      });

      if (matchPhaseRef.current === 'playing' && !ended && goalFreezeTimer <= 0 && !halfTimeRef.current) {
        oppInjuryCheckTimer = Math.max(0, oppInjuryCheckTimer - dt);

        if (ownerActor) {
          const yaw = ownerActor.rig.root.rotation.y;
          ball.position.x = ownerActor.pos.x + Math.sin(yaw) * 0.72;
          ball.position.z = ownerActor.pos.z + Math.cos(yaw) * 0.72;
          ball.position.y = 0.24;
          if (ownerActor.vel.length() > 0.3) ball.rotation.x += ownerActor.vel.length() * dt * 1.5;

          for (const other of actors) {
            if (other.injured) continue;
            if (other.team !== ownerActor.team && other.kickCooldown <= 0) {
              const stealRadius = other.role === 'gk' ? 1.45 : career.difficulty === 'hard' ? 1.18 : 1.02;
              if (other.pos.distanceTo(ball.position) < stealRadius) {
                if (ownerActor.isUser) {
                  // Penalty Kick check when fouled inside opponent box!
                  if (
                    other.role !== 'gk' &&
                    penaltyCooldown <= 0 &&
                    ownerActor.pos.z < -HALF_L + 15.5 &&
                    Math.abs(ownerActor.pos.x) < 15.5 &&
                    Math.random() < (career.difficulty === 'hard' ? 0.25 : 0.34)
                  ) {
                    penaltyCooldown = 28;
                    other.kickCooldown = 1.6;
                    startFocusShotMode('penalty');
                    break;
                  }
                  bumpRating(-0.1, 'فقدان الكرة');
                  if (oppInjuryCheckTimer <= 0 && userStamina < 62 && Math.random() < 0.085) {
                    oppInjuryCheckTimer = 18;
                    const sev = Math.random() < 0.35 ? 2 : 1;
                    statsRef.current.injuryWeeks = Math.max(statsRef.current.injuryWeeks, sev);
                    setInjuryWeeks(statsRef.current.injuryWeeks);
                    if (sev >= 2) {
                      triggerUserSentOffOrSubbed(
                        '🚑 إصابة قوية بعد تدخل مدافع الخصم! خرجت لتلقي العلاج (أسبوعان)',
                        false,
                        sev
                      );
                      break;
                    } else {
                      userSpeedInjuryMult = 0.78;
                      showBannerTemp('🩹 كدمة بسيطة بعد احتكاك قوي — انخفضت سرعتك!', 2600);
                    }
                  }
                }
                ownerActor.kickCooldown = 0.65;
                ownerActor = other;
                lastTouchActor = other;
                soundFX.playKick(0.4);
                break;
              }
            }
          }
        } else {
          _prevBallPos.copy(ball.position);
          ball.position.addScaledVector(ballVel, dt);
          ballVel.y -= 13.5 * dt;
          const ballTurfDamp = weather === 'rain' ? 0.994 : 0.988;
          ballVel.x *= ballTurfDamp;
          ballVel.z *= ballTurfDamp;
          if (ball.position.y <= 0.24) {
            ball.position.y = 0.24;
            ballVel.y = Math.abs(ballVel.y) > 1.3 ? -ballVel.y * 0.45 : 0;
          }
          ball.rotation.x += ballVel.z * dt * 1.4;
          ball.rotation.z -= ballVel.x * dt * 1.4;

          const ballSpeed = ballVel.length();
          for (const actor of actors) {
            if (actor.kickCooldown > 0 || actor.injured) continue;

            if (actor.role === 'gk') {
              const gkSkillReach = actor.isUser
                ? (gkDiveTimer > 0 ? 2.65 : 1.78) + Math.max(0, (career.attributes.goalkeeping - 60) * 0.014)
                : career.difficulty === 'easy'
                  ? 0.92
                  : career.difficulty === 'medium'
                    ? 1.12
                    : 1.28;
              const dX = Math.abs(ball.position.x - actor.pos.x);
              const dZ = Math.abs(ball.position.z - actor.pos.z);

              if (ballSpeed > 11.5) {
                if (dX < gkSkillReach && dZ < (actor.isUser ? 1.45 : 0.85) && ball.position.y < 2.4) {
                  actor.kickCooldown = 0.65;
                  actor.kickAnim = 0.28;
                  const offCenter = dX / Math.max(0.1, gkSkillReach);
                  if (ballSpeed > 27 && offCenter > 0.72 && !actor.isUser) {
                    ballVel.z = -ballVel.z * 0.44;
                    ballVel.x = (ball.position.x >= actor.pos.x ? 1 : -1) * (5 + Math.random() * 4);
                    ballVel.y = 2.1;
                  } else {
                    ownerActor = actor;
                    ballVel.set(0, 0, 0);
                  }
                  lastTouchActor = actor;
                  soundFX.playKick(0.75);
                  if (actor.isUser) {
                    statsRef.current.tacklesWon += 1;
                    setTacklesWon(statsRef.current.tacklesWon);
                    bumpRating(0.45, 'تصدّي بطولي 🧤!');
                    toastEvent('🧤 تصدّي رائع من الحارس!', 1600);
                  } else if (userShotFeedbackTimer > 0) {
                    userShotFeedbackTimer = 0;
                    toastEvent('تصدى الحارس!', 1200);
                  }
                  break;
                }
              } else if (actor.pos.distanceTo(ball.position) < (actor.isUser ? 1.85 : 1.3) && ball.position.y < 1.95) {
                ownerActor = actor;
                lastTouchActor = actor;
                ballVel.set(0, 0, 0);
                break;
              }
              continue;
            }

            const grabDist = ballSpeed > 18 ? 0.72 : 1.08;
            if (actor.pos.distanceTo(ball.position) < grabDist && ball.position.y < 1.65) {
              ownerActor = actor;
              if (lastTouchActor !== actor) {
                prevTouchActor = lastTouchActor;
                lastTouchActor = actor;
              }
              ballVel.set(0, 0, 0);
              break;
            }
          }

          const awayGoalZ = -HALF_L + 2.2;
          const homeGoalZ = HALF_L - 2.2;
          let scoredGoal = false;

          if (_prevBallPos.z > awayGoalZ && ball.position.z <= awayGoalZ) {
            const denom = ball.position.z - _prevBallPos.z;
            const t = denom !== 0 ? (awayGoalZ - _prevBallPos.z) / denom : 1;
            const crossX = THREE.MathUtils.lerp(_prevBallPos.x, ball.position.x, t);
            const crossY = THREE.MathUtils.lerp(_prevBallPos.y, ball.position.y, t);

            if (Math.abs(crossX) < 3.68 && crossY < 2.58) {
              scoredGoal = true;
              ball.position.set(crossX, Math.min(crossY, 2.2), awayGoalZ - 0.9);
              ballVel.set(0, 0, 0);
              statsRef.current.homeGoals += 1;
              setHomeGoals(statsRef.current.homeGoals);
              if (lastTouchActor?.isUser) {
                statsRef.current.playerGoals += 1;
                setPlayerGoals(statsRef.current.playerGoals);
                bumpRating(1.1, 'هدف حاسم!');
                celebrateTimer = 2.4;
              } else if (prevTouchActor?.isUser && lastTouchActor?.team === 'home') {
                statsRef.current.playerAssists += 1;
                setPlayerAssists(statsRef.current.playerAssists);
                bumpRating(0.7, 'تمريرة حاسمة!');
              } else {
                bumpRating(0.2, 'هدف للفريق');
              }
              setGoalBanner(`هدف لصالح ${isNationalTeam ? 'المنتخب الوطني' : homeClub.shortName}!`);
              soundFX.playGoalCheer();
              goalFreezeTimer = 2.4;
            } else if (
              (Math.abs(crossX) >= 3.68 && Math.abs(crossX) <= 3.98 && crossY < 2.75) ||
              (crossY >= 2.58 && crossY <= 2.82 && Math.abs(crossX) < 3.9)
            ) {
              ball.position.z = awayGoalZ + 0.35;
              ballVel.z = Math.abs(ballVel.z) * 0.52;
              ballVel.x += (crossX >= 0 ? 1 : -1) * 3.5;
              soundFX.playKick(0.9);
              if (userShotFeedbackTimer > 0) {
                userShotFeedbackTimer = 0;
                toastEvent('في العارضة!', 1300);
              }
            }
          } else if (_prevBallPos.z < homeGoalZ && ball.position.z >= homeGoalZ) {
            const denom = ball.position.z - _prevBallPos.z;
            const t = denom !== 0 ? (homeGoalZ - _prevBallPos.z) / denom : 1;
            const crossX = THREE.MathUtils.lerp(_prevBallPos.x, ball.position.x, t);
            const crossY = THREE.MathUtils.lerp(_prevBallPos.y, ball.position.y, t);

            if (Math.abs(crossX) < 3.68 && crossY < 2.58) {
              scoredGoal = true;
              ball.position.set(crossX, Math.min(crossY, 2.2), homeGoalZ + 0.9);
              ballVel.set(0, 0, 0);
              statsRef.current.awayGoals += 1;
              setAwayGoals(statsRef.current.awayGoals);
              bumpRating(-0.2, 'استقبال هدف');
              setGoalBanner(`هدف لصالح ${opponent.shortName}`);
              soundFX.playWhistle(false);
              goalFreezeTimer = 2.2;
            }
          }

          if (!scoredGoal) {
            if (Math.abs(ball.position.x) > HALF_W - 0.5) {
              ball.position.x = THREE.MathUtils.clamp(ball.position.x, -HALF_W + 0.6, HALF_W - 0.6);
              ballVel.x *= -0.6;
            }
            if (Math.abs(ball.position.z) > HALF_L - 1.5) {
              if (ball.position.z < -HALF_L + 1.5 && userShotFeedbackTimer > 0) {
                userShotFeedbackTimer = 0;
                toastEvent('خارج المرمى', 1100);
              }
              ball.position.z = THREE.MathUtils.clamp(ball.position.z, -HALF_L + 1.6, HALF_L - 1.6);
              ballVel.z *= -0.55;
            }
          }
        }
      }

      const focusX =
        userActor && controlsRef.current.cameraMode === 'pro'
          ? userActor.pos.x * 0.65 + ball.position.x * 0.35
          : ball.position.x * 0.55;
      const focusZ =
        userActor && controlsRef.current.cameraMode === 'pro'
          ? userActor.pos.z * 0.65 + ball.position.z * 0.35
          : ball.position.z * 0.7;

      if (focusShotRef.current && userActor) {
        // Dramatic behind-the-ball Focus Camera with gentle pressure sway
        const swayX = Math.sin(elapsed * 5.2) * 0.14;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, ball.position.x + swayX, 7, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.7, 7, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, ball.position.z + 5.8, 7, rawDt);
        camera.lookAt(0, 1.1, -HALF_L + 1.5);
      } else if (controlsRef.current.cameraMode === 'pro' && userActor?.role === 'gk') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, userActor.pos.x * 0.45, 5, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 7.6, 5, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, HALF_L + 4.8, 5, rawDt);
        camera.lookAt(ball.position.x * 0.55, 0.9, Math.min(24, ball.position.z - 2));
      } else if (controlsRef.current.cameraMode === 'pro') {
        const horizDist = Math.cos(matchCamPitch) * matchCamDist;
        const vertDist = Math.sin(matchCamPitch) * matchCamDist;
        const desiredX = focusX + Math.sin(matchCamYaw) * horizDist;
        const desiredZ = focusZ + Math.cos(matchCamYaw) * horizDist;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredX, 6, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.5 + vertDist, 6, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredZ, 6, rawDt);
        camera.lookAt(
          focusX - Math.sin(matchCamYaw) * 4,
          0.7,
          focusZ - Math.cos(matchCamYaw) * 4
        );
      } else if (controlsRef.current.cameraMode === 'tactical') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, 50, 4, rawDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 40, 4, rawDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, ball.position.z * 0.14, 4, rawDt);
        camera.lookAt(0, 0, ball.position.z * 0.1);
      } else {
        if (Math.abs(matchCamYaw) > 0.01) {
          const tvDist = 34;
          const horizDist = Math.cos(matchCamPitch) * tvDist;
          const vertDist = Math.sin(matchCamPitch) * tvDist;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, Math.sin(matchCamYaw) * horizDist, 5, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, 4 + vertDist, 5, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, focusZ + Math.cos(matchCamYaw) * horizDist, 5, rawDt);
          camera.lookAt(0, 0.5, focusZ);
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, 30, 4, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, 24, 4, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, focusZ + 8, 4, rawDt);
          camera.lookAt(0, 0.5, focusZ);
        }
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
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
      renderer.domElement.removeEventListener('wheel', onCanvasWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [career, opponent, isNationalTeam, isManagerMode, homeClub.primaryColor, homeClub.secondaryColor, initialStartOnBench, weather]);

  const finishNow = () => {
    const minsPlayed = isManagerMode
      ? 90
      : Math.max(15, statsRef.current.exitedMinute - statsRef.current.enteredMinute);
    onMatchComplete({
      playerScore: statsRef.current.homeGoals,
      opponentScore: statsRef.current.awayGoals,
      playerGoals: statsRef.current.playerGoals,
      playerAssists: statsRef.current.playerAssists,
      matchRating: statsRef.current.rating,
      minutesPlayed: Math.min(90, Math.max(12, matchMinute || minsPlayed)),
      injuryWeeks: statsRef.current.injuryWeeks > 0 ? statsRef.current.injuryWeeks : undefined,
      yellowCards: statsRef.current.yellowCards,
    });
  };

  const coachHalfTimeMsg =
    homeGoals > awayGoals
      ? `عمل رائع في الشوط الأول! حافظوا على التركيز وتمرير الكرة السريع نحو ${career.profile.fullName}.`
      : homeGoals === awayGoals
        ? `المباراة متقاربة (${homeGoals}-${awayGoals}). نحتاج ضغطاً أعلى واستغلال أنصاف الفرص في الشوط الثاني!`
        : `نحن متأخرون بالنتيجة، لكن لا وقت للاستسلام! ${
            rating < 6.0
              ? 'ارفع مستواك فوراً وإلا سأضطر لإجراء تبديل هجومي!'
              : 'استمروا في الهجوم وسنقلب النتيجة!'
          }`;

  return (
    <div className="relative w-full h-screen bg-[#07101c] overflow-hidden select-none">
      <MobileLandscapeGuard />
      <div ref={mountRef} className="w-full h-full" />

      {/* Top HUD Toggle */}
      <button
        type="button"
        onClick={() => setHudCollapsed((v) => !v)}
        className="pointer-events-auto fixed top-2.5 left-2.5 z-30 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 hover:bg-slate-800 border border-slate-600/70 text-[11px] font-extrabold text-slate-200 shadow-lg backdrop-blur-sm"
      >
        {hudCollapsed ? '👁️ إظهار الأعلى' : '👁️ إخفاء الأعلى'}
      </button>

      {/* Top Scoreboard HUD */}
      {!hudCollapsed && (
      <div className="absolute top-10 inset-x-4 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-3.5 py-2 flex items-center gap-3">
          {competitionLabel && (
            <>
              <span className="text-xs font-bold text-amber-400 whitespace-nowrap">
                {competitionLabel}
              </span>
              <div className="h-5 w-px bg-slate-700" />
            </>
          )}
          <div className="flex items-center gap-1.5">
            <span
              className="w-3 h-5 rounded-sm"
              style={{ backgroundColor: homeClub.primaryColor }}
            />
            <span className="font-bold text-xs sm:text-sm text-white">
              {isNationalTeam ? `منتخب ${homeClub.shortName}` : homeClub.shortName}
            </span>
          </div>
          <div className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono-num text-base sm:text-lg font-bold text-white">
            {homeGoals} - {awayGoals}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-xs sm:text-sm text-white">
              {isNationalTeam ? `منتخب ${opponent.shortName}` : opponent.shortName}
            </span>
            <span
              className="w-3 h-5 rounded-sm"
              style={{ backgroundColor: opponent.primaryColor }}
            />
          </div>
          <div className="h-5 w-px bg-slate-700" />
          <div className="font-mono-num text-sm sm:text-base font-bold text-emerald-400">
            {matchMinute}&apos;
          </div>
        </div>

        <div className="pointer-events-auto bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center gap-2 sm:gap-3 text-xs">
          <DeviceSwitcherCompact compact />
          <ControlSettingsButton compact />
          {!isManagerMode ? (
            <>
              <div>
                <span className="text-slate-400">التقييم: </span>
                <span className="font-mono-num font-bold text-amber-400 text-sm">
                  {rating.toFixed(1)}
                </span>
              </div>
              <div className="hidden sm:block">
                <span className="text-slate-400">أهداف/صناعة: </span>
                <span className="font-mono-num font-bold text-white">
                  {playerGoals} / {playerAssists}
                </span>
              </div>
              {yellowCards > 0 && !redCard && <span title="بطاقة صفراء">🟨</span>}
              {redCard && <span title="بطاقة حمراء">🟥</span>}
              {injuryWeeks > 0 && <span className="text-rose-400 font-bold">🩹</span>}
              <div className="hidden md:flex items-center gap-1.5">
                <span className="text-slate-400">اللياقة</span>
                <div className="w-14 h-2 bg-slate-800 rounded overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${stamina}%` }} />
                </div>
              </div>
            </>
          ) : (
            <div className="text-emerald-400 font-semibold">وضع المدير الفني (3D)</div>
          )}
          <button
            onClick={finishNow}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 whitespace-nowrap"
          >
            إنهاء
          </button>
        </div>
      </div>
      )}

      {/* Live Performance Event Toast */}
      {ratingEvent && !goalBanner && (
        <div className="pointer-events-none absolute top-16 left-4 px-3.5 py-1.5 rounded-lg bg-[#0b1320]/92 border border-emerald-500/40 text-xs font-bold text-emerald-300">
          {ratingEvent}
        </div>
      )}

      {/* Coach Sub / Foul / Handball Live Banner */}
      {subReasonBanner && !goalBanner && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-5 py-2 rounded-xl bg-[#0b1320]/95 border border-amber-400/60 text-xs sm:text-sm font-extrabold text-amber-300 shadow-xl text-center max-w-[90vw]">
          {subReasonBanner}
        </div>
      )}

      {/* Goal Celebration Banner */}
      {goalBanner && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 px-8 py-3 rounded-xl bg-emerald-600/95 border border-emerald-300/40 text-white font-display text-2xl font-extrabold shadow-2xl">
          {goalBanner}
        </div>
      )}

      {/* Bench / Subbed-off / Red Card Fast-Forward Control */}
      {matchPhase === 'playing' &&
        !matchEnded &&
        !halfTimePaused &&
        (userOnBench || userSubbedOff || redCard) && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-[#0b1320]/95 border border-amber-500/50 rounded-2xl px-5 py-3 flex items-center gap-4 shadow-2xl">
            <div className="text-xs">
              <div className="font-extrabold text-amber-300">
                {redCard
                  ? '🟥 تم طردك بالبطاقة الحمراء'
                  : userSubbedOff
                    ? '🔄 تم استبدالك من قبل المدرب'
                    : '🪑 أنت على دكة البدلاء — تجهز للدخول'}
              </div>
              <div className="text-[11px] text-slate-400">
                {userOnBench
                  ? 'سيتم إشراكك في الشوط الثاني (~الدقيقة 54)'
                  : 'يمكنك متابعة دقائق المباراة أو تسريعها للنهاية'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFastForward((v) => !v)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap ${
                fastForward
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {fastForward ? '⏸ السرعة العادية' : userOnBench ? '⏩ تسريع حتى نزولك' : '⏩ تسريع للنهاية'}
            </button>
          </div>
        )}

      {/* Active Gameplay Controls (Mobile Touch vs Keyboard/Gamepad Dock) */}
      {matchPhase === 'playing' &&
        !matchEnded &&
        !halfTimePaused &&
        !userOnBench &&
        !userSubbedOff &&
        !redCard &&
        !isManagerMode &&
        (deviceMode === 'mobile' ? (
          <div className="pointer-events-none fixed inset-0 z-30">
            {/* Draggable / Customizable Mobile Controls */}
            <div
              style={{
                left: `${controlsCfg.mobileLayout.moveStick.xPct}%`,
                top: `${Math.min(68, controlsCfg.mobileLayout.moveStick.yPct)}%`,
                transform: `translate(-50%, -50%) scale(${controlsCfg.mobileLayout.moveStick.scale})`,
              }}
              className="pointer-events-auto fixed"
            >
              <VirtualJoystick
                label="المشي"
                size={108}
                accent="emerald"
                onVector={(vx, vz) => {
                  controlsRef.current.moveX = vx;
                  controlsRef.current.moveZ = vz;
                }}
              />
            </div>

            <div
              style={{
                left: `${controlsCfg.mobileLayout.aimStick.xPct}%`,
                top: `${controlsCfg.mobileLayout.aimStick.yPct}%`,
                transform: `translate(-50%, -50%) scale(${controlsCfg.mobileLayout.aimStick.scale})`,
              }}
              className="pointer-events-auto fixed"
            >
              <VirtualJoystick
                label="التوجيه"
                size={92}
                accent="sky"
                onVector={(ax, az) => {
                  controlsRef.current.aimX = ax;
                  controlsRef.current.aimZ = az;
                }}
              />
            </div>

            {(
              [
                {
                  id: 'sprint',
                  label: 'سبرنت ⚡',
                  cls: 'w-14 h-12 rounded-full bg-amber-500/90 active:bg-amber-400 text-slate-950 text-[11px]',
                  onDown: () => {
                    controlsRef.current.sprint = true;
                  },
                  onUp: () => {
                    controlsRef.current.sprint = false;
                  },
                },
                {
                  id: 'shoot',
                  label: 'تسديد',
                  cls: 'w-16 h-14 rounded-full bg-emerald-600/95 active:bg-emerald-500 text-white text-xs border-2 border-emerald-300/60',
                  onDown: () => controlsRef.current.shoot(0.8),
                },
                {
                  id: 'pass',
                  label: 'تمرير',
                  cls: 'w-14 h-12 rounded-2xl bg-sky-600/95 active:bg-sky-500 text-white text-xs border border-sky-300/40',
                  onDown: () => controlsRef.current.pass(),
                },
                {
                  id: 'through',
                  label: 'بينية',
                  cls: 'w-14 h-12 rounded-2xl bg-indigo-600/95 active:bg-indigo-500 text-white text-xs border border-indigo-300/40',
                  onDown: () => controlsRef.current.throughPass(),
                },
                {
                  id: 'tackle',
                  label: 'افتكاك',
                  cls: 'w-14 h-11 rounded-2xl bg-amber-600/95 active:bg-amber-500 text-white text-[11px]',
                  onDown: () => controlsRef.current.tackle(),
                },
                {
                  id: 'roughTackle',
                  label: 'تكسير',
                  cls: 'w-14 h-11 rounded-2xl bg-rose-600/95 active:bg-rose-500 text-white text-[11px]',
                  onDown: () => controlsRef.current.roughTackle(),
                },
                {
                  id: 'handball',
                  label: 'يد 🖐️',
                  cls: 'w-13 h-11 rounded-2xl bg-purple-600/95 active:bg-purple-500 text-white text-[11px]',
                  onDown: () => controlsRef.current.handball(),
                },
                {
                  id: 'camera',
                  label: 'كاميرا',
                  cls: 'w-14 h-10 rounded-xl bg-slate-800/90 active:bg-slate-700 text-slate-200 text-[11px] border border-slate-600',
                  onDown: () => setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro')),
                },
              ] as const
            ).map((btn) => {
              const pos = controlsCfg.mobileLayout[btn.id];
              return (
                <button
                  key={btn.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    btn.onDown();
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if ('onUp' in btn && btn.onUp) btn.onUp();
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    if ('onUp' in btn && btn.onUp) btn.onUp();
                  }}
                  onPointerLeave={(e) => {
                    e.stopPropagation();
                    if ('onUp' in btn && btn.onUp) btn.onUp();
                  }}
                  style={{
                    left: `${pos.xPct}%`,
                    top: `${pos.yPct}%`,
                    transform: `translate(-50%, -50%) scale(${pos.scale})`,
                  }}
                  className={`pointer-events-auto fixed font-extrabold shadow-xl select-none touch-none flex items-center justify-center ${btn.cls}`}
                >
                  {btn.label}
                </button>
              );
            })}

            {isGkPos && (
              <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onPointerDown={() => controlsRef.current.gkDive(-1)}
                  className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold shadow-xl"
                >
                  🧤 يسار
                </button>
                <button
                  type="button"
                  onPointerDown={() => controlsRef.current.gkDive(0)}
                  className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold shadow-xl"
                >
                  🧤 التقاط
                </button>
                <button
                  type="button"
                  onPointerDown={() => controlsRef.current.gkDive(1)}
                  className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold shadow-xl"
                >
                  🧤 يمين
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[95vw]">
            <button
              onClick={() => setHudOpen((v) => !v)}
              className="px-3 py-1 rounded-t-lg bg-[#0b1320]/90 border border-b-0 border-slate-700 text-[11px] text-slate-300 hover:text-white"
            >
              {hudOpen ? '▾ إخفاء لوحة التحكم' : '▴ إظهار لوحة التحكم'}
            </button>

            {hudOpen && (
              <div className="bg-[#0b1320]/92 border border-slate-700/80 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-center gap-2">
                {shootCharge > 0 && (
                  <div className="w-16 h-2.5 bg-slate-800 rounded overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${shootCharge}%` }} />
                  </div>
                )}

                {isGkPos && (
                  <>
                    <button
                      onClick={() => controlsRef.current.gkDive(-1)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap"
                    >
                      🧤 تصدّي يسار (Q)
                    </button>
                    <button
                      onClick={() => controlsRef.current.gkDive(0)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold whitespace-nowrap"
                    >
                      🧤 قفز والتقاط
                    </button>
                    <button
                      onClick={() => controlsRef.current.gkDive(1)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap"
                    >
                      🧤 تصدّي يمين (E)
                    </button>
                  </>
                )}

                <button
                  onClick={() => controlsRef.current.pass()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  {isGkPos ? 'توزيع الكرة' : `تمرير (${formatKeyCodeLabel(controlsCfg.keyboard.pass)})`}
                </button>
                <button
                  onClick={() => controlsRef.current.throughPass()}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  بينية ({formatKeyCodeLabel(controlsCfg.keyboard.through)})
                </button>
                <button
                  onClick={() => controlsRef.current.shoot(0.76)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  {isGkPos ? 'تشتيت بعيد' : `تسديد (${formatKeyCodeLabel(controlsCfg.keyboard.shoot)})`}
                </button>
                <button
                  onClick={() => controlsRef.current.tackle()}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  افتكاك ({formatKeyCodeLabel(controlsCfg.keyboard.tackle)})
                </button>
                <button
                  onClick={() => controlsRef.current.roughTackle()}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  تكسير ({formatKeyCodeLabel(controlsCfg.keyboard.roughTackle)})
                </button>
                <button
                  onClick={() => controlsRef.current.handball()}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold whitespace-nowrap"
                >
                  لمسة يد ({formatKeyCodeLabel(controlsCfg.keyboard.handball)})
                </button>
                <button
                  onClick={() => setCameraMode((p) => (p === 'pro' ? 'broadcast' : 'pro'))}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs whitespace-nowrap"
                >
                  كاميرا ({formatKeyCodeLabel(controlsCfg.keyboard.camera)})
                </button>
              </div>
            )}
          </div>
        ))}

      {/* Manager Tactical & Live Touchline Commands Dock */}
      {matchPhase === 'playing' && !matchEnded && !halfTimePaused && isManagerMode && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[96vw]">
          {subDrawerOpen && (
            <div className="w-[92vw] max-w-lg bg-[#0b1320]/95 border border-emerald-500/60 rounded-2xl p-3 space-y-2 shadow-2xl">
              <div className="flex items-center justify-between text-xs font-extrabold text-emerald-300">
                <span>🔄 إجراء تبديل مباشر ({subsMadeCount}/5)</span>
                <button
                  type="button"
                  onClick={() => {
                    setSubDrawerOpen(false);
                    setSelectedBenchId(null);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                >
                  إغلاق
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                1. اختر البديل من الدكة، ثم اضغط على اللاعب المراد استبداله من الملعب:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {managerLineup.bench.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => setSelectedBenchId(bp.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      selectedBenchId === bp.id
                        ? 'bg-emerald-600 border-emerald-300 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-200'
                    }`}
                  >
                    #{bp.num} {bp.name} ({bp.pos} · {bp.ovr})
                  </button>
                ))}
              </div>
              {selectedBenchId && (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800">
                  {managerLineup.starters
                    .filter((s) => s.role !== 'gk')
                    .map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          const benchPlayer = managerLineup.bench.find((b) => b.id === selectedBenchId);
                          if (!benchPlayer) return;
                          controlsRef.current.applyLiveSub(st.num, benchPlayer);
                          setManagerLineup((prev) => ({
                            starters: prev.starters.map((x) => (x.id === st.id ? benchPlayer : x)),
                            bench: prev.bench.map((x) => (x.id === benchPlayer.id ? st : x)),
                          }));
                          setSubsMadeCount((c) => c + 1);
                          setSelectedBenchId(null);
                          setSubDrawerOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold"
                      >
                        استبدال #{st.num} {st.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          <div className="bg-[#0b1320]/95 border border-slate-700 rounded-2xl px-3 py-2 flex flex-wrap items-center justify-center gap-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => controlsRef.current.managerOrder('pass')}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
            >
              ⚽ مرر
            </button>
            <button
              type="button"
              onClick={() => controlsRef.current.managerOrder('shoot')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
            >
              🎯 سدد
            </button>
            <button
              type="button"
              onClick={() => controlsRef.current.managerOrder('attack')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                mentality === 'attacking' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-amber-300'
              }`}
            >
              ⬆️ تقدم / هجوم
            </button>
            <button
              type="button"
              onClick={() => controlsRef.current.managerOrder('defend')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                mentality === 'defensive' ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-indigo-300'
              }`}
            >
              🛡️ تراجع / دفاع
            </button>
            <button
              type="button"
              onClick={() => controlsRef.current.managerOrder('press')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                managerPressActive ? 'bg-rose-600 text-white' : 'bg-slate-800 text-rose-300'
              }`}
            >
              🔥 ضغط عالي
            </button>
            <button
              type="button"
              onClick={() => setSubDrawerOpen((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-emerald-950 border border-emerald-500/60 text-emerald-300 text-xs font-extrabold"
            >
              🔄 تبديل ({subsMadeCount}/5)
            </button>
            <button
              type="button"
              onClick={() => setCameraMode((p) => (p === 'tactical' ? 'broadcast' : 'tactical'))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold"
            >
              📷 {cameraMode === 'tactical' ? 'كاميرا التكتيك الكاملة ✓' : 'منظور البث'}
            </button>
          </div>
        </div>
      )}

      {/* FOCUS MODE HUD (Penalties & Final-Minute Clutch) */}
      {focusShot && !matchEnded && (
        <div className="absolute inset-x-4 bottom-8 flex flex-col items-center gap-3 z-40">
          <div className="w-full max-w-md bg-[#0b1320]/95 border-2 border-amber-400/70 rounded-2xl p-4 space-y-3 shadow-2xl">
            <div className="text-center">
              <div className="text-xs font-extrabold text-amber-400">
                {focusShot.kind === 'penalty' ? '⚽ ركلة جزاء — وضع التركيز' : '🔥 الدقائق الحاسمة — تباطؤ زمني'}
              </div>
              <div className="text-sm font-bold text-white mt-0.5">{focusShot.pressureLabel}</div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>زاوية التسديد (يسار / يمين)</span>
                <span className="font-mono-num text-emerald-300">{focusCursor}%</span>
              </div>
              <div className="h-3.5 rounded-full bg-slate-900 border border-slate-700 relative overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 w-3 bg-amber-400 rounded-full shadow"
                  style={{ left: `calc(${focusCursor}% - 6px)` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-slate-300 pt-1">
                <span>قوة التسديدة</span>
                <span className="font-mono-num text-sky-300">{focusPower}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-900 border border-slate-700 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${focusPower}%` }} />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => controlsRef.current.resolveFocusShot(focusCursor / 100, focusPower)}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
              >
                سدد الآن! ⚡
              </button>
              {focusShot.kind === 'clutch' && (
                <button
                  type="button"
                  onClick={() => controlsRef.current.cancelFocusShot()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
                >
                  متابعة اللعب
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REFEREE TENSION & CARD DECISION MODAL */}
      {refDecision && !matchEnded && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-40">
          <div className="w-full max-w-md bg-[#0d1522] border-2 border-amber-500/60 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="text-center space-y-1">
              <div className="text-xs font-extrabold text-amber-400">⚖️ صافرة الحكم — قرار سريع</div>
              <h3 className="text-lg font-extrabold text-white">{refDecision.reason}</h3>
              <p className="text-xs text-slate-300">
                الحكم يقترب منك بحزم! كيف تتصرف أمام قراره في هذه اللحظة المتوترة؟
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => controlsRef.current.resolveRefReaction('calm')}
                className="p-3.5 rounded-xl bg-[#080d14] hover:border-emerald-500 border border-slate-700 text-right space-y-0.5"
              >
                <div className="text-sm font-extrabold text-emerald-400">
                  التحلي بالهدوء وتقبل القرار
                </div>
                <div className="text-[11px] text-slate-300">
                  يخفف توتر الحكم ويقلل خطر البطاقة أو الطرد.
                </div>
              </button>
              <button
                type="button"
                onClick={() => controlsRef.current.resolveRefReaction('protest')}
                className="p-3.5 rounded-xl bg-[#080d14] hover:border-amber-500 border border-slate-700 text-right space-y-0.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-amber-400">الاعتراض بقوة وحماس 🔥</span>
                  <span className="text-[11px] font-mono-num text-rose-300">
                    خطر إنذار {refDecision.yellowRiskPct}%
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">
                  يرفع حماس وسرعة فريقك لفترة، لكنه قد يعرضك لبطاقة صفراء!
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRE-MATCH LOCKER ROOM BRIEFING */}
      {matchPhase === 'pre_match' && (
        <div className="absolute inset-0 bg-black/82 flex items-center justify-center p-4 z-30">
          <div className="w-full max-w-xl bg-[#0d1522] border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="text-xs font-bold text-emerald-400">
                  {isFamilyMatch
                    ? '⚽ مباراة عائلية ودية 3D مع الأبناء'
                    : 'غرفة تبديل الملابس — الاجتماع التكتيكي قبل المباراة'}
                </div>
                <h2 className="text-xl font-extrabold text-white mt-0.5">
                  {isNationalTeam ? `منتخب ${homeClub.shortName}` : homeClub.name} × {opponent.name}
                </h2>
              </div>
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                  initialStartOnBench
                    ? 'bg-amber-500/20 border border-amber-400/50 text-amber-300'
                    : 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                }`}
              >
                {isManagerMode
                  ? 'أنت المدير الفني 👔'
                  : isFamilyMatch
                    ? `بمشاركة ${kidsTeammates.length} من أبنائك`
                    : initialStartOnBench
                      ? 'التشكيلة: على دكة البدلاء 🪑'
                      : 'التشكيلة: لاعب أساسي ⚡'}
              </span>
            </div>

            {rival && !isFamilyMatch && (
              <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/45 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-amber-300">⚔️ مواجهة العدو اللدود المباشر</span>
                  <span className="text-slate-300 font-mono-num">
                    {career.profile.fullName} × {rival.name}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] bg-[#080d14] rounded-lg p-2">
                  <div>
                    <div className="text-emerald-400 font-bold font-mono-num">{career.ovr} OVR</div>
                    <div className="text-slate-400">تقييمك</div>
                    <div className="text-rose-400 font-bold font-mono-num">{rival.ovr} OVR</div>
                  </div>
                  <div>
                    <div className="text-emerald-400 font-bold font-mono-num">
                      {career.seasonStats?.goals ?? 0}
                    </div>
                    <div className="text-slate-400">أهداف الموسم</div>
                    <div className="text-rose-400 font-bold font-mono-num">{rival.seasonGoals}</div>
                  </div>
                  <div>
                    <div className="text-emerald-400 font-bold font-mono-num">
                      {career.seasonStats?.assists ?? 0}
                    </div>
                    <div className="text-slate-400">صناعة</div>
                    <div className="text-rose-400 font-bold font-mono-num">{rival.seasonAssists}</div>
                  </div>
                </div>
                <p className="text-[11px] text-amber-200 italic">{rival.latestQuote}</p>
              </div>
            )}

            {isManagerMode ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-sky-400">الخطة والتشكيلة الأساسية (اضغط لتبديل الأساسي بالبديل)</span>
                    <div className="flex gap-1">
                      {(['4-3-3', '4-2-3-1', '3-5-2', '4-4-2'] as const).map((fm) => (
                        <button
                          key={fm}
                          type="button"
                          onClick={() => setManagerFormation(fm)}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold ${
                            managerFormation === fm ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {fm}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-[11px] text-emerald-300 font-bold">الأساسيون في الملعب:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {managerLineup.starters.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          if (!selectedBenchId) return;
                          const bp = managerLineup.bench.find((b) => b.id === selectedBenchId);
                          if (!bp) return;
                          setManagerLineup((prev) => ({
                            starters: prev.starters.map((x) => (x.id === st.id ? bp : x)),
                            bench: prev.bench.map((x) => (x.id === bp.id ? st : x)),
                          }));
                          setSelectedBenchId(null);
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                          selectedBenchId
                            ? 'bg-amber-950/50 border-amber-400 text-amber-200'
                            : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      >
                        #{st.num} {st.name} ({st.pos})
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-amber-300 font-bold pt-1">دكة البدلاء (اختر بديلاً ثم اضغط على أساسي لاستبداله):</div>
                  <div className="flex flex-wrap gap-1.5">
                    {managerLineup.bench.map((bp) => (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => setSelectedBenchId((cur) => (cur === bp.id ? null : bp.id))}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                          selectedBenchId === bp.id
                            ? 'bg-emerald-600 border-emerald-300 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-300'
                        }`}
                      >
                        #{bp.num} {bp.name} ({bp.pos} · {bp.ovr})
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-sky-400">
                  {isFamilyMatch ? 'أجواء التحدي العائلي:' : 'توجيهات المدرب وخطة المباراة:'}
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {isFamilyMatch
                    ? `يوم رائع في الملعب! تشارك اليوم مع أبنائك (${kidsTeammates.map((k) => k.name).join('، ')}) لصناعة ذكريات كروية لا تُنسى.`
                    : initialStartOnBench
                      ? `اليوم قررت إبقاءك على دكة البدلاء نظراً ${
                          career.fitness < 44 ? 'لانخفاض لياقتك' : 'للتدوير وبناء الثقة'
                        }. ستنزل في الشوط الثاني لتصنع الفارق أمام دفاع ${opponent.shortName}!`
                      : `أعتمد عليك أساسياً اليوم أمام ${opponent.name} (قوة ${opponent.ovr}). نريد الضغط المبكر، وتبادل التمريرات السريعة مع خط الوسط، واستغلال زوايا المرمى.`}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-400">
                {isManagerMode ? 'خطابك التحفيزي للاعبين قبل النزول:' : 'اختر ردك للمدرب والزملاء:'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { label: isManagerMode ? '🔥 هجوم وضغط منذ البداية!' : 'سنقاتل من أجل الفوز!', m: 'attacking' as const },
                  { label: isManagerMode ? '🧠 التزموا بالخطة والتمرير' : 'سننفذ الخطة بانضباط', m: 'balanced' as const },
                  { label: isManagerMode ? '🛡️ أغلقوا المساحات بتركيز' : 'سنؤمن دفاعنا أولاً', m: 'defensive' as const },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setMentality(opt.m);
                      soundFX.playWhistle(false);
                      setMatchPhase('playing');
                    }}
                    className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition-colors"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HALF-TIME DRESSING ROOM (45') */}
      {halfTimePaused && !matchEnded && (
        <div className="absolute inset-0 bg-black/82 flex items-center justify-center p-4 z-30">
          <div className="w-full max-w-xl bg-[#0d1522] border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-amber-400 font-bold">غرفة تبديل الملابس — بين الشوطين (45&apos;)</div>
                <h3 className="text-lg font-extrabold text-white">
                  {isManagerMode ? 'توجيهاتك وتبديلاتك للشوط الثاني' : 'حوار المدرب وتخطيط الشوط الثاني'}
                </h3>
              </div>
              <div className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-700 font-mono-num text-xl font-extrabold text-white">
                {homeGoals} - {awayGoals}
              </div>
            </div>

            {!isManagerMode && (
              <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-emerald-400">كلمة المدرب للفريق:</div>
                <p className="text-sm text-slate-200 leading-relaxed">{coachHalfTimeMsg}</p>
              </div>
            )}

            {isManagerMode && (
              <div className="p-3.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-2">
                <div className="text-xs font-extrabold text-sky-400">تبديلات بين الشوطين ({subsMadeCount}/5):</div>
                <div className="flex flex-wrap gap-1.5">
                  {managerLineup.bench.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => setSelectedBenchId((cur) => (cur === bp.id ? null : bp.id))}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                        selectedBenchId === bp.id
                          ? 'bg-emerald-600 border-emerald-300 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      +{bp.name} (#{bp.num})
                    </button>
                  ))}
                </div>
                {selectedBenchId && (
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800">
                    {managerLineup.starters
                      .filter((s) => s.role !== 'gk')
                      .map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            const benchPlayer = managerLineup.bench.find((b) => b.id === selectedBenchId);
                            if (!benchPlayer) return;
                            controlsRef.current.applyLiveSub(st.num, benchPlayer);
                            setManagerLineup((prev) => ({
                              starters: prev.starters.map((x) => (x.id === st.id ? benchPlayer : x)),
                              bench: prev.bench.map((x) => (x.id === benchPlayer.id ? st : x)),
                            }));
                            setSubsMadeCount((c) => c + 1);
                            setSelectedBenchId(null);
                          }}
                          className="px-2 py-1 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold"
                        >
                          إخراج #{st.num} {st.name}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-800 text-xs text-center">
              <div>
                <div className="text-slate-400">تقييم الأداء</div>
                <div className="font-mono-num text-base font-bold text-amber-400">{rating.toFixed(1)}</div>
              </div>
              <div>
                <div className="text-slate-400">لياقة الفريق</div>
                <div className="font-mono-num text-base font-bold text-emerald-400">{stamina}%</div>
              </div>
              <div>
                <div className="text-slate-400">البطاقات</div>
                <div className="font-mono-num text-base font-bold text-white">
                  {yellowCards > 0 ? `${yellowCards} 🟨` : 'نظيف'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-300">
                {isManagerMode ? 'تعديل التعليمات التكتيكية للشوط الثاني:' : 'خطط مع زملائك للشوط الثاني:'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => controlsRef.current.applyHalfTimeBoost('press')}
                  className="p-2.5 rounded-xl bg-[#080d14] hover:border-emerald-500 border border-slate-700 text-xs font-bold text-emerald-300"
                >
                  🔥 حماس وضغط هجومي
                </button>
                <button
                  type="button"
                  onClick={() => controlsRef.current.applyHalfTimeBoost('pass')}
                  className="p-2.5 rounded-xl bg-[#080d14] hover:border-sky-500 border border-slate-700 text-xs font-bold text-sky-300"
                >
                  🎯 تمرير سريع في العمق
                </button>
                <button
                  type="button"
                  onClick={() => controlsRef.current.applyHalfTimeBoost('defend')}
                  className="p-2.5 rounded-xl bg-[#080d14] hover:border-amber-500 border border-slate-700 text-xs font-bold text-amber-300"
                >
                  🛡️ تأمين الدفاع والانضباط
                </button>
              </div>
              {halfTimeTalkPicked && (
                <div className="text-xs text-emerald-300 font-semibold text-center pt-1">
                  ✓ {halfTimeTalkPicked}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  setHalfTimeTalkPicked(null);
                  setHalfTimePaused(false);
                }}
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm"
              >
                النزول لبدء الشوط الثاني
              </button>
              <button
                onClick={finishNow}
                className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                {isManagerMode ? 'إنهاء واعتماد النتيجة' : 'استبدال وإنهاء'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Time Performance Summary & Post-Match Dressing Room */}
      {matchEnded && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-30">
          <div className="w-full max-w-lg bg-[#0f172a] border border-slate-700 rounded-2xl p-6 text-center space-y-5">
            <div className="text-xs text-emerald-400 font-semibold">
              {isManagerMode ? 'غرفة التبديلات — تقييم ما بعد المباراة' : 'صافرة النهاية — تقرير الأداء الفني'}
            </div>
            <div className="flex items-center justify-center gap-6 text-2xl font-extrabold text-white">
              <span>{isNationalTeam ? `منتخب ${career.profile.nationality}` : homeClub.shortName}</span>
              <span className="px-4 py-1.5 rounded-xl bg-slate-900 border border-slate-700 font-mono-num">
                {homeGoals} - {awayGoals}
              </span>
              <span>{opponent.shortName}</span>
            </div>

            {isManagerMode ? (
              <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2 text-right">
                <div className="text-xs font-extrabold text-amber-400">
                  تقرير المدرب الفني بعد المباراة:
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {homeGoals > awayGoals
                    ? `انتصار تكتيكي مستحق بخطة ${managerFormation}! نفّذ اللاعبون أوامرك على خط التماس وارتفعت ثقة الإدارة والجماهير.`
                    : homeGoals === awayGoals
                      ? `تعادل إيجابي بخطة ${managerFormation}. التبديلات (${subsMadeCount}) حافظت على توازن الفريق حتى الدقيقة الأخيرة.`
                      : `خسارة صعبة أمام ${opponent.shortName}. سيحتاج الفريق لتعديلات في التشكيلة والتدريبات خلال الأسبوع القادم.`}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs font-mono-num">
                  <div className="p-2 rounded bg-slate-900">
                    <div className="text-slate-400 text-[10px]">التبديلات</div>
                    <div className="font-bold text-emerald-400">{subsMadeCount}</div>
                  </div>
                  <div className="p-2 rounded bg-slate-900">
                    <div className="text-slate-400 text-[10px]">التقييم الفني</div>
                    <div className="font-bold text-amber-400">
                      {homeGoals > awayGoals ? 'A+' : homeGoals === awayGoals ? 'B' : 'C'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-900">
                    <div className="text-slate-400 text-[10px]">ثقة الغرفة</div>
                    <div className="font-bold text-sky-400">
                      {homeGoals >= awayGoals ? '+6%' : '-2%'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2 py-4 border-y border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-400">التقييم</div>
                  <div className="text-xl font-bold font-mono-num text-amber-400">
                    {rating.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">الأهداف</div>
                  <div className="text-xl font-bold font-mono-num text-white">{playerGoals}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">الصناعة</div>
                  <div className="text-xl font-bold font-mono-num text-emerald-400">
                    {playerAssists}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">البطاقات</div>
                  <div className="text-sm font-bold font-mono-num text-amber-300 mt-1">
                    {redCard ? '🟥' : yellowCards > 0 ? `${yellowCards} 🟨` : 'لا يوجد'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">الإصابة</div>
                  <div className="text-sm font-bold font-mono-num text-rose-400 mt-1">
                    {injuryWeeks > 0 ? `${injuryWeeks} أسبوع` : 'سليم'}
                  </div>
                </div>
              </div>
            )}

            {isKnockout && homeGoals === awayGoals ? (
              <button
                type="button"
                onClick={() => setPenaltyMode(true)}
                className="w-full min-h-[48px] py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base"
              >
                ⚽ التعادل حسمه بركلات الترجيح 3D الآن!
              </button>
            ) : (
              <button
                onClick={finishNow}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base"
              >
                اعتماد التقرير والعودة للمسيرة
              </button>
            )}
          </div>
        </div>
      )}

      {penaltyMode && (
        <div className="fixed inset-0 z-[60]">
          <PenaltyShootout3D
            mode="solo"
            homeName={isNationalTeam ? `منتخب ${homeClub.shortName}` : homeClub.shortName}
            awayName={isNationalTeam ? `منتخب ${opponent.shortName}` : opponent.shortName}
            homeColor={homeClub.primaryColor}
            awayColor={opponent.primaryColor}
            playerAppearance={career.profile.appearance}
            weather={weather}
            onSoloComplete={(hPens, aPens) => {
              const finalHome = statsRef.current.homeGoals + (hPens > aPens ? 1 : 0);
              const finalAway = statsRef.current.awayGoals + (aPens > hPens ? 1 : 0);
              onMatchComplete({
                playerScore: finalHome,
                opponentScore: finalAway,
                playerGoals: statsRef.current.playerGoals,
                playerAssists: statsRef.current.playerAssists,
                matchRating: statsRef.current.rating,
                minutesPlayed: 90,
                injuryWeeks: statsRef.current.injuryWeeks > 0 ? statsRef.current.injuryWeeks : undefined,
              });
            }}
          />
        </div>
      )}
    </div>
  );
}
