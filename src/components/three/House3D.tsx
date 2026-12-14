import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CareerState, PropertyItem } from '../../types/career';
import { FamilyActivityType, getClubById, getChildStage, sleepWithQuality } from '../../engine/careerLogic';
import { getInvitableGuests, InvitableGuest } from '../../engine/socialInvites';
import {
  animatePlayerRig,
  createLuxuryCarModel,
  createPlayerModel,
  PlayerRig,
} from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import {
  createFacadeTexture,
  createJerseyBackTexture,
  createSidewalkTexture,
  createTvBroadcastTexture,
} from '../../three/textures';
import { readGamepadSnapshot, tryUnlockOrientation, useDeviceMode } from '../../engine/deviceControl';
import {
  DeviceSwitcherCompact,
  VirtualJoystick,
} from '../DeviceControlSelector';
import { soundFX } from '../../utils/audio';
import { PhoneArcadeGames } from '../PhoneArcadeAndMaker';
import { getTotalWeeklyIncomeBreakdown } from '../../engine/careerLogic';
import {
  DirectoryPlayerEntry,
  askRealAiApi,
  fetchPhoneDirectoryApi,
  searchRealGoogleApi,
} from '../../engine/accountStorage';

export interface HouseVisitorConfig {
  ownerAccountId?: string;
  ownerName: string;
  clubId: string;
  jerseyNumber: number;
  houseTier: number;
  houseName: string;
  trophiesCount: number;
  carColorHex?: string;
  carName?: string;
  likesCount?: number;
  ratingAvg?: number;
  hostFamily?: {
    spouseName?: string;
    children?: Array<{ id: string; name: string; gender: 'boy' | 'girl'; age: number }>;
  };
}

interface House3DProps {
  career: CareerState;
  token?: string;
  myAccountId?: string;
  overrideHouse?: PropertyItem | null;
  visitorConfig?: HouseVisitorConfig | null;
  onExit: () => void;
  onOpenPhone?: () => void;
  onTrainSon?: () => void;
  onPlayerSleep?: () => void;
  onPlayWithKidsPitch?: () => void;
  onFamilyActivity?: (
    activity: FamilyActivityType,
    childId?: string
  ) => void;
  onBilliardOrArcadeReward?: (ovrDelta: number, moraleDelta: number) => void;
  onRateRemoteHouse?: (
    ownerAccountId: string,
    action: 'like' | 'rate',
    stars?: number
  ) => Promise<{ likesCount: number; ratingAvg: number } | null> | void;
  onUpdateCareer?: (updater: (prev: CareerState) => CareerState) => void;
}

type RoomPreset =
  | 'free'
  | 'tv'
  | 'trophies'
  | 'bedroom'
  | 'kidsroom'
  | 'boysroom'
  | 'girlsroom'
  | 'dining'
  | 'gameroom'
  | 'pool'
  | 'garage';
type NearZone =
  | 'none'
  | 'tv'
  | 'phone'
  | 'trophies'
  | 'gameroom'
  | 'billiard'
  | 'pingpong'
  | 'dining'
  | 'kidsroom'
  | 'boysroom'
  | 'girlsroom'
  | 'bed'
  | 'elevator'
  | 'pool';
type ActiveMiniGame = 'none' | 'billiard' | 'pingpong';

const _moveVec = new THREE.Vector3();
const _tempTarget = new THREE.Vector3();

const BILLIARD_POCKETS: [number, number][] = [
  [-1.24, -0.6],
  [0, -0.62],
  [1.24, -0.6],
  [-1.24, 0.6],
  [0, 0.62],
  [1.24, 0.6],
];

function buildBilliardTable(): {
  group: THREE.Group;
  cueBall: THREE.Mesh;
  targetBalls: THREE.Mesh[];
  cueStick: THREE.Mesh;
  aimGuide: THREE.Line;
} {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.42, metalness: 0.15 });
  const feltMat = new THREE.MeshStandardMaterial({ color: '#065f46', roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.5 });

  [
    [-1.25, -0.62],
    [1.25, -0.62],
    [-1.25, 0.62],
    [1.25, 0.62],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.78, 12), woodMat);
    leg.position.set(lx, 0.39, lz);
    leg.castShadow = true;
    g.add(leg);
  });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.18, 1.6), woodMat);
  frame.position.y = 0.82;
  frame.castShadow = true;
  const felt = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.04, 1.28), feltMat);
  felt.position.y = 0.91;
  felt.receiveShadow = true;
  g.add(frame, felt);

  BILLIARD_POCKETS.forEach(([px, pz]) => {
    const pocket = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12), darkMat);
    pocket.position.set(px, 0.92, pz);
    g.add(pocket);
  });

  const ballColors = ['#facc15', '#2563eb', '#dc2626', '#7c3aed', '#f97316', '#0f172a'];
  const targetBalls: THREE.Mesh[] = [];
  let bi = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col <= row; col++) {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 12, 12),
        new THREE.MeshPhysicalMaterial({
          color: ballColors[bi % ballColors.length],
          roughness: 0.14,
          clearcoat: 0.9,
        })
      );
      ball.position.set(0.45 + row * 0.078, 0.965, (col - row * 0.5) * 0.082);
      g.add(ball);
      targetBalls.push(ball);
      bi++;
    }
  }
  const cueBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 12, 12),
    new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.1, clearcoat: 0.9 })
  );
  cueBall.position.set(-0.68, 0.965, 0.0);

  const cueStick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.02, 1.35, 10),
    new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.35 })
  );
  cueStick.rotation.z = Math.PI / 2;
  cueStick.position.set(-1.42, 0.97, 0);

  const guideGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.68, 0.965, 0),
    new THREE.Vector3(0.2, 0.965, 0),
  ]);
  const aimGuide = new THREE.Line(
    guideGeo,
    new THREE.LineBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.78 })
  );

  g.add(cueBall, cueStick, aimGuide);
  return { group: g, cueBall, targetBalls, cueStick, aimGuide };
}

function buildPingPongTable(): {
  group: THREE.Group;
  pingBall: THREE.Mesh;
  paddle1: THREE.Mesh;
  paddle2: THREE.Mesh;
} {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.4 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.32 });
  const lineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });

  [
    [-1.1, -0.58],
    [1.1, -0.58],
    [-1.1, 0.58],
    [1.1, 0.58],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.76, 0.07), legMat);
    leg.position.set(lx, 0.38, lz);
    leg.castShadow = true;
    g.add(leg);
  });

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.06, 1.48), topMat);
  tableTop.position.y = 0.79;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  const centerLine = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.01, 0.03), lineMat);
  centerLine.position.y = 0.822;
  const net = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.16, 1.54),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.72 })
  );
  net.position.y = 0.9;

  const paddle1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.024, 14),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.6 })
  );
  paddle1.rotation.z = Math.PI / 2;
  paddle1.position.set(-1.12, 0.92, 0);

  const paddle2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.024, 14),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 })
  );
  paddle2.rotation.z = Math.PI / 2;
  paddle2.position.set(1.12, 0.92, 0);

  const pingBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#fb923c', roughness: 0.3 })
  );
  pingBall.position.set(0, 0.95, 0);
  g.add(tableTop, centerLine, net, paddle1, paddle2, pingBall);
  return { group: g, pingBall, paddle1, paddle2 };
}

function buildFoosballTable(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.45 });
  const pitchMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.75 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.18 });

  [
    [-0.65, -0.34],
    [0.65, -0.34],
    [-0.65, 0.34],
    [0.65, 0.34],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.08), bodyMat);
    leg.position.set(lx, 0.34, lz);
    leg.castShadow = true;
    g.add(leg);
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.82), bodyMat);
  box.position.y = 0.78;
  box.castShadow = true;
  const pitch = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.03, 0.68), pitchMat);
  pitch.position.y = 0.88;
  g.add(box, pitch);

  [-0.45, -0.15, 0.15, 0.45].forEach((rx, idx) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 8), chromeMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(rx, 0.94, 0);
    g.add(rod);
    const figColor = idx % 2 === 0 ? '#ef4444' : '#38bdf8';
    const figMat = new THREE.MeshStandardMaterial({ color: figColor, roughness: 0.45 });
    [-0.18, 0, 0.18].forEach((fz) => {
      const fig = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.05), figMat);
      fig.position.set(rx, 0.92, fz);
      g.add(fig);
    });
  });

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 8, 8),
    new THREE.MeshStandardMaterial({ color: '#ffffff' })
  );
  ball.position.set(0, 0.91, 0.02);
  g.add(ball);
  return g;
}

export default function House3D({
  career,
  token,
  myAccountId,
  overrideHouse = null,
  visitorConfig = null,
  onExit,
  onOpenPhone,
  onTrainSon,
  onPlayerSleep,
  onPlayWithKidsPitch,
  onFamilyActivity,
  onBilliardOrArcadeReward,
  onRateRemoteHouse,
  onUpdateCareer,
}: House3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [deviceMode] = useDeviceMode();
  const [tvOpen, setTvOpen] = useState(false);
  const [trophyInspectorOpen, setTrophyInspectorOpen] = useState(false);
  const [gameRoomToast, setGameRoomToast] = useState<string | null>(null);
  const [sleepStage, setSleepStage] = useState<'none' | 'lying' | 'blackout'>('none');
  const [furnitureEditOpen, setFurnitureEditOpen] = useState(false);
  const [closetOpen, setClosetOpen] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [pcOpen, setPcOpen] = useState(false);
  const [pcApp, setPcApp] = useState<'desktop' | 'chrome' | 'ai' | 'steam' | 'business'>('desktop');
  const [pcChromeQuery, setPcChromeQuery] = useState('');
  const [pcChromeResults, setPcChromeResults] = useState<Array<{ title: string; url: string; snippet: string }>>([]);
  const [pcChromeLoading, setPcChromeLoading] = useState(false);
  const [pcAiPrompt, setPcAiPrompt] = useState('');
  const [pcAiMessages, setPcAiMessages] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([
    { role: 'ai', text: 'أهلاً بك في مساعد الذكاء الاصطناعي على جهازك PC! اسألني أي سؤال حقيقي.' },
  ]);
  const [pcAiLoading, setPcAiLoading] = useState(false);
  const [carriedChildId, setCarriedChildId] = useState<string | null>(null);
  const carriedChildIdRef = useRef<string | null>(null);
  carriedChildIdRef.current = carriedChildId;
  const [tvChannel, setTvChannel] = useState<'news' | 'analysis' | 'standings' | 'hodhod' | 'majid' | 'sports' | 'youtube' | 'netflix' | 'stctv' | 'playstation'>('youtube');
  const [activePsModel, setActivePsModel] = useState<string>('ps5');
  const [tvYtVideos, setTvYtVideos] = useState<Array<{ id: string; videoId: string; title: string; channel: string; published: string }>>([]);
  const [tvYtEmbedId, setTvYtEmbedId] = useState<string | null>(null);
  const [tvLocalVideoSrc, setTvLocalVideoSrc] = useState<string | null>(null);
  const [tvYtQuery, setTvYtQuery] = useState('');
  const [tvYtLoading, setTvYtLoading] = useState(false);

  const loadTvYouTube = (query: string) => {
    setTvYtLoading(true);
    fetch(`/api/media/youtube-search?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((d: { videos?: Array<{ id: string; videoId: string; title: string; channel: string; published: string }> }) => {
        const list = Array.isArray(d.videos) ? d.videos : [];
        setTvYtVideos(list);
        if (list[0]?.videoId) {
          setTvLocalVideoSrc(null);
          setTvYtEmbedId(list[0].videoId);
        }
      })
      .catch(() => setTvYtVideos([]))
      .finally(() => setTvYtLoading(false));
  };
  const [roomPreset, setRoomPreset] = useState<RoomPreset>('free');
  const [nearZone, setNearZone] = useState<NearZone>('none');
  const [isSwimmingUi, setIsSwimmingUi] = useState(false);
  const [activeFloor, setActiveFloor] = useState<1 | 2>(1);

  // Interactive Mini-Games State
  const [activeMiniGame, setActiveMiniGame] = useState<ActiveMiniGame>('none');
  const [billiardAimDeg, setBilliardAimDeg] = useState(0);
  const [billiardPower, setBilliardPower] = useState(72);
  const [billiardScore, setBilliardScore] = useState(0);
  const [billiardCanShoot, setBilliardCanShoot] = useState(true);
  const [pingPongRally, setPingPongRally] = useState(0);
  const [pingPongBest, setPingPongBest] = useState(0);
  const [pingPaddleSlider, setPingPaddleSlider] = useState(0);

  // Family Interactions State
  const [selectedChildId, setSelectedChildId] = useState<string>(
    () => career.family.children[0]?.id ?? ''
  );
  const [stubbornChildId, setStubbornChildId] = useState<string | null>(null);
  const [groundedChildIds, setGroundedChildIds] = useState<string[]>([]);
  const [partyEndsAt, setPartyEndsAt] = useState<number>(0);
  const partyEndsAtRef = useRef<number>(0);
  partyEndsAtRef.current = partyEndsAt;
  const partyActive = partyEndsAt > Date.now();
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [invitedGuests, setInvitedGuests] = useState<InvitableGuest[]>([]);
  const invitedGuestsRef = useRef<InvitableGuest[]>([]);
  invitedGuestsRef.current = invitedGuests;
  const [realPlayers, setRealPlayers] = useState<DirectoryPlayerEntry[]>([]);
  const houseWsRef = useRef<WebSocket | null>(null);
  const houseOccupantsRef = useRef<
    Array<{
      accountId: string;
      playerName: string;
      clubId: string;
      jerseyNumber: number;
      appearance: unknown;
      x: number;
      y: number;
      z: number;
      rotY: number;
    }>
  >([]);
  const playerPosSyncRef = useRef({ x: 0, y: 0, z: 5, rotY: Math.PI });

  useEffect(() => {
    if (!token || !inviteModalOpen) return;
    fetchPhoneDirectoryApi(token)
      .then((res) => setRealPlayers((res ?? []).filter((p) => p.accountId !== myAccountId)))
      .catch(() => {});
  }, [token, inviteModalOpen, myAccountId]);

  useEffect(() => {
    if (!token || token.startsWith('offline')) return;
    const hostAccId = visitorConfig?.ownerAccountId ?? myAccountId;
    if (!hostAccId) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    houseWsRef.current = ws;
    let timer = 0;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
      ws.send(
        JSON.stringify({
          type: 'house:join',
          hostAccountId: hostAccId,
          ...playerPosSyncRef.current,
        })
      );
      timer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'house:move',
              hostAccountId: hostAccId,
              ...playerPosSyncRef.current,
            })
          );
        }
      }, 180);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          occupants?: typeof houseOccupantsRef.current;
          message?: string;
          guestName?: string;
        };
        if (msg.type === 'house:state' && Array.isArray(msg.occupants)) {
          houseOccupantsRef.current = msg.occupants.filter((o) => o.accountId !== myAccountId);
        } else if (msg.type === 'house:invite_result' && msg.message) {
          showToast(msg.message);
        } else if (msg.type === 'house:guest_accepted' && msg.guestName) {
          showToast(`🏡 ${msg.guestName} قبل دعوتك ودخل بيتك الآن!`);
          soundFX.playChime();
        }
      } catch {
        // ignore
      }
    };
    return () => {
      window.clearInterval(timer);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'house:leave', hostAccountId: hostAccId }));
      }
      houseWsRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    };
  }, [token, myAccountId, visitorConfig?.ownerAccountId]);

  // Remote house likes / stars
  const [remoteLikes, setRemoteLikes] = useState<number>(visitorConfig?.likesCount ?? 0);
  const [remoteRating, setRemoteRating] = useState<number>(visitorConfig?.ratingAvg ?? 5.0);
  const [likedLocal, setLikedLocal] = useState(false);

  useEffect(() => {
    setRemoteLikes(visitorConfig?.likesCount ?? 0);
    setRemoteRating(visitorConfig?.ratingAvg ?? 5.0);
    setLikedLocal(false);
  }, [visitorConfig?.ownerAccountId, visitorConfig?.likesCount, visitorConfig?.ratingAvg]);

  useEffect(() => {
    if (career.family.children.length > 0 && !career.family.children.some((c) => c.id === selectedChildId)) {
      setSelectedChildId(career.family.children[0].id);
    }
  }, [career.family.children, selectedChildId]);

  useEffect(() => {
    tryUnlockOrientation();
  }, [deviceMode]);

  const ownHouse: PropertyItem =
    overrideHouse ??
    career.properties.find((p) => p.id === career.activeHouseId) ??
    career.properties[0];

  const isVisitor = Boolean(visitorConfig);
  const effectiveTier = visitorConfig ? visitorConfig.houseTier : ownHouse.tier;
  const effectiveHouseName = visitorConfig ? visitorConfig.houseName : ownHouse.name;
  const isStandalone = effectiveTier >= 2 || (!isVisitor && ownHouse.price > 0);
  const hasGameRoom = effectiveTier >= 2 || (!isVisitor && ownHouse.price >= 180000);
  const hasPool =
    effectiveTier >= 3 ||
    (!isVisitor && (ownHouse.price >= 450000 || ownHouse.buildType === 'luxury_mansion'));
  const isMultiFloor =
    Boolean(ownHouse.multiFloor) || effectiveTier >= 4 || (!isVisitor && ownHouse.price >= 950000);
  const hasKidsCorner = isStandalone && (isMultiFloor || career.family.children.length > 0);

  const ownCar = [...career.cars].reverse().find((c) => c.owned) ?? null;
  const displayCarColor = visitorConfig?.carColorHex ?? ownCar?.customColorHex ?? ownCar?.colorHex ?? null;
  const displayCarAccent = visitorConfig ? 'none' : ownCar?.customAccent ?? 'none';
  const displayCarName = visitorConfig?.carName ?? ownCar?.name ?? null;

  const moveRef = useRef({ x: 0, z: 0, preset: 'free' as RoomPreset, floor: 1 as 1 | 2 });
  moveRef.current.preset = roomPreset;
  moveRef.current.floor = activeFloor;

  const miniGameRef = useRef<{
    mode: ActiveMiniGame;
    billiardAimRad: number;
    billiardPower: number;
    shootRequest: boolean;
    resetRackRequest: boolean;
    pingPaddleTargetZ: number;
  }>({
    mode: 'none',
    billiardAimRad: 0,
    billiardPower: 0.72,
    shootRequest: false,
    resetRackRequest: false,
    pingPaddleTargetZ: 0,
  });
  miniGameRef.current.mode = activeMiniGame;
  miniGameRef.current.billiardAimRad = (billiardAimDeg * Math.PI) / 180;
  miniGameRef.current.billiardPower = billiardPower / 100;
  miniGameRef.current.pingPaddleTargetZ = pingPaddleSlider;

  const familyActionQueueRef = useRef<
    Array<{
      kind: 'meal' | 'call' | 'sit' | 'play' | 'sleep' | 'discipline' | 'ground' | 'unground' | 'home_game' | 'player_sleep';
      childId?: string;
    }>
  >([]);

  const careerRef = useRef(career);
  careerRef.current = career;

  const callbacksRef = useRef({
    onOpenPhone,
    onPlayerSleep,
    onPlayWithKidsPitch,
    onFamilyActivity,
    onBilliardOrArcadeReward,
  });
  callbacksRef.current = {
    onOpenPhone,
    onPlayerSleep,
    onPlayWithKidsPitch,
    onFamilyActivity,
    onBilliardOrArcadeReward,
  };

  const showToast = (msg: string, ms = 3200) => {
    setGameRoomToast(msg);
    window.setTimeout(() => {
      setGameRoomToast((cur) => (cur === msg ? null : cur));
    }, ms);
  };

  const triggerFamilyAction = (
    kind: 'meal' | 'call' | 'sit' | 'play' | 'sleep' | 'discipline' | 'ground' | 'unground' | 'home_game' | 'player_sleep',
    childId?: string
  ) => {
    familyActionQueueRef.current.push({ kind, childId });
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const curCareer = careerRef.current;
    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const club = getClubById(visitorConfig ? visitorConfig.clubId : curCareer.contract.clubId);
    const jerseyNum = visitorConfig ? visitorConfig.jerseyNumber : curCareer.contract.jerseyNumber;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isStandalone ? '#0a1424' : '#0c121e');
    scene.fog = new THREE.Fog(isStandalone ? '#0a1424' : '#0c121e', 26, 78);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 600);
    const camera = new THREE.PerspectiveCamera(initAspect < 1 ? 64 : 52, initAspect, 0.1, 130);
    camera.position.set(0, 3.4, 7.0);

    const hemi = new THREE.HemisphereLight('#fde68a', '#1e293b', 0.9);
    scene.add(hemi);

    const warmCeiling = new THREE.PointLight('#fff3d6', 32, 34, 1.35);
    warmCeiling.position.set(0, 4.6, 0);
    warmCeiling.castShadow = !isSoftwareGl;
    scene.add(warmCeiling);

    const accentLamp = new THREE.DirectionalLight('#bae6fd', 1.15);
    accentLamp.position.set(12, 11, 14);
    scene.add(accentLamp);

    const roomW =
      effectiveTier >= 4 ? 29 : effectiveTier === 3 ? 25.5 : effectiveTier === 2 ? 21.5 : 15;
    const roomD =
      effectiveTier >= 4 ? 22 : effectiveTier === 3 ? 19.5 : effectiveTier === 2 ? 16.5 : 12.5;

    const outerYard = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        color: isStandalone ? '#164e2b' : '#14202e',
        roughness: 0.94,
      })
    );
    outerYard.rotation.x = -Math.PI / 2;
    outerYard.position.y = -0.06;
    outerYard.receiveShadow = true;
    scene.add(outerYard);

    if (isStandalone) {
      const stoneDrive = new THREE.Mesh(
        new THREE.BoxGeometry(roomW + 6, 0.05, 11),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.82 })
      );
      stoneDrive.position.set(0, -0.03, roomD / 2 + 5.6);
      stoneDrive.receiveShadow = true;
      scene.add(stoneDrive);

      const roofTrim = new THREE.Mesh(
        new THREE.BoxGeometry(roomW + 0.8, 0.35, roomD + 0.8),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.35 })
      );
      roofTrim.position.set(0, isMultiFloor ? 9.95 : 4.95, 0);
      scene.add(roofTrim);

      for (let bx = -roomW / 2 - 2; bx <= roomW / 2 + 2; bx += 6) {
        const treeGroup = new THREE.Group();
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.22, 1.5, 8),
          new THREE.MeshStandardMaterial({ color: '#57361a', roughness: 0.9 })
        );
        trunk.position.y = 0.75;
        const crown = new THREE.Mesh(
          new THREE.ConeGeometry(1.1, 2.3, 8),
          new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.8 })
        );
        crown.position.y = 2.25;
        treeGroup.add(trunk, crown);
        treeGroup.position.set(bx, 0, -roomD / 2 - (hasPool ? 15.8 : 3.5));
        scene.add(treeGroup);
      }
    }

    const floorTex = createSidewalkTexture(maxAniso, 8, 6);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: effectiveTier >= 3 ? '#ded7cb' : effectiveTier === 2 ? '#c4b5a3' : '#6b4c35',
      roughness: effectiveTier >= 3 ? 0.22 : 0.5,
      metalness: effectiveTier >= 3 ? 0.08 : 0.02,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.16, roomD), floorMat);
    floor.position.y = -0.08;
    floor.receiveShadow = true;
    scene.add(floor);

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(isStandalone ? 8.2 : 6.2, 0.04, isStandalone ? 6.0 : 4.6),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.92 })
    );
    rug.position.set(0, 0.02, 0.5);
    rug.receiveShadow = true;
    scene.add(rug);

    // Helper: Indoor potted plant & warm floor lamp
    const addPlant = (px: number, py: number, pz: number) => {
      const pg = new THREE.Group();
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.2, 0.48, 12),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 })
      );
      pot.position.y = 0.24;
      const leaves = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.45, 1),
        new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.78 })
      );
      leaves.position.y = 0.78;
      leaves.castShadow = true;
      pg.add(pot, leaves);
      pg.position.set(px, py, pz);
      scene.add(pg);
    };
    const addFloorLamp = (lx: number, ly: number, lz: number) => {
      const lg = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.24, 0.06, 12),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7 })
      );
      base.position.y = 0.03;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 1.85, 8),
        new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.8 })
      );
      pole.position.y = 0.95;
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.3, 0.34, 14),
        new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 0.55 })
      );
      shade.position.y = 1.9;
      lg.add(base, pole, shade);
      lg.position.set(lx, ly, lz);
      scene.add(lg);
    };

    addPlant(-roomW / 2 + 0.9, 0, roomD / 2 - 0.9);
    addPlant(roomW / 2 - 0.9, 0, roomD / 2 - 0.9);
    if (isStandalone) {
      addPlant(-3.8, 0, -roomD / 2 + 1.0);
      addPlant(3.8, 0, -roomD / 2 + 1.0);
      addFloorLamp(-3.6, 0, 2.5);
      addFloorLamp(3.6, 0, 2.5);
    }

    const wallColorHex = effectiveTier >= 3 ? '#f3f1ec' : '#e2e8f0';
    const wallTex = createFacadeTexture(wallColorHex, maxAniso);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.82,
    });

    // Back wall: if hasPool, build real walk-through portal doorway at x in [-2.2, +2.2]!
    const doorHalfW = 2.2;
    if (hasPool) {
      const segW = (roomW - doorHalfW * 2) / 2;
      const backLeft = new THREE.Mesh(new THREE.BoxGeometry(segW, 4.8, 0.3), wallMat);
      backLeft.position.set(-(doorHalfW + segW / 2), 2.4, -roomD / 2);
      backLeft.receiveShadow = true;

      const backRight = new THREE.Mesh(new THREE.BoxGeometry(segW, 4.8, 0.3), wallMat);
      backRight.position.set(doorHalfW + segW / 2, 2.4, -roomD / 2);
      backRight.receiveShadow = true;

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2, 1.4, 0.3), wallMat);
      lintel.position.set(0, 4.1, -roomD / 2);

      // Doorway glass arch trim & glowing entry step
      const jambMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.65, roughness: 0.25 });
      const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 0.42), jambMat);
      jambL.position.set(-doorHalfW, 1.7, -roomD / 2);
      const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 0.42), jambMat);
      jambR.position.set(doorHalfW, 1.7, -roomD / 2);
      const stepPad = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.06, 1.4),
        new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#0369a1', emissiveIntensity: 0.35 })
      );
      stepPad.position.set(0, 0.02, -roomD / 2);
      scene.add(backLeft, backRight, lintel, jambL, jambR, stepPad);
    } else {
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, 4.8, 0.3), wallMat);
      backWall.position.set(0, 2.4, -roomD / 2);
      backWall.receiveShadow = true;
      scene.add(backWall);
    }

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.8, roomD), wallMat);
    leftWall.position.set(-roomW / 2, 2.4, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.8, roomD), wallMat);
    rightWall.position.set(roomW / 2, 2.4, 0);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      depthWrite: false,
    });
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(roomW - 2.4, 3.8, 0.08), glassMat);
    frontGlass.position.set(0, 2.1, roomD / 2);
    scene.add(leftWall, rightWall, frontGlass);

    if (isStandalone) {
      // Sleek architectural pillars framing the living room
      const partMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.72 });
      [-roomW * 0.2, roomW * 0.2].forEach((px) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.8, 0.32), partMat);
        pillar.position.set(px, 2.4, -roomD * 0.22);
        pillar.castShadow = true;
        scene.add(pillar);
      });
    }

    // Career Jerseys Gallery on Right Wall
    const clubHistory =
      !isVisitor && curCareer.careerClubIds && curCareer.careerClubIds.length > 0
        ? curCareer.careerClubIds.slice(-4)
        : [club.id];
    const galleryHeader = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.2, Math.max(1.8, clubHistory.length * 1.45)),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.35 })
    );
    galleryHeader.position.set(roomW / 2 - 0.22, 3.35, -0.4);
    scene.add(galleryHeader);

    clubHistory.forEach((cid, idx) => {
      const hClub = getClubById(cid);
      const zOffset = -((clubHistory.length - 1) * 1.35) / 2 + idx * 1.35 - 0.4;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 1.35, 1.05),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35 })
      );
      frame.position.set(roomW / 2 - 0.22, 2.35, zOffset);
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(0.88, 1.12),
        new THREE.MeshStandardMaterial({
          map: createJerseyBackTexture(hClub.primaryColor, hClub.secondaryColor, jerseyNum, maxAniso),
          roughness: 0.55,
        })
      );
      art.rotation.y = -Math.PI / 2;
      art.position.set(roomW / 2 - 0.28, 2.35, zOffset);
      scene.add(frame, art);
    });

    const deletedBase = new Set(curCareer.deletedBaseFurniture ?? []);
    // Living Room Sofa
    const sofaGroup = new THREE.Group();
    sofaGroup.visible = !deletedBase.has('base_sofa');
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.78 });
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(isStandalone ? 4.8 : 4.2, 0.55, 1.35), sofaMat);
    sofaBase.position.y = 0.28;
    sofaBase.castShadow = true;
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(isStandalone ? 4.8 : 4.2, 0.85, 0.28), sofaMat);
    sofaBack.position.set(0, 0.72, 0.54);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 1.35), sofaMat);
    armL.position.set(isStandalone ? -2.25 : -1.95, 0.45, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 1.35), sofaMat);
    armR.position.set(isStandalone ? 2.25 : 1.95, 0.45, 0);
    sofaGroup.add(sofaBase, sofaBack, armL, armR);
    sofaGroup.position.set(0, 0, 2.2);
    scene.add(sofaGroup);

    // Side Lounge Armchairs
    [-3.1, 3.1].forEach((ax) => {
      const chair = new THREE.Group();
      chair.visible = !deletedBase.has('base_armchairs');
      const cBase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 1.05), sofaMat);
      cBase.position.y = 0.25;
      cBase.castShadow = true;
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.78, 1.05), sofaMat);
      cBack.position.set(ax < 0 ? -0.4 : 0.4, 0.64, 0);
      chair.add(cBase, cBack);
      chair.position.set(ax, 0, 0.25);
      scene.add(chair);
    });

    // Coffee Table + Interactive 3D Smartphone
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.1, 1.15),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2, metalness: 0.4 })
    );
    tableTop.position.set(0, 0.45, 0.15);
    tableTop.castShadow = true;
    tableTop.visible = !deletedBase.has('base_coffee_table');
    scene.add(tableTop);

    const phoneGroup = new THREE.Group();
    const phoneBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.03, 0.42),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.8, roughness: 0.2 })
    );
    const phoneScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.36),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 1.2,
      })
    );
    phoneScreen.rotation.x = -Math.PI / 2;
    phoneScreen.position.y = 0.017;
    phoneGroup.add(phoneBody, phoneScreen);
    phoneGroup.position.set(0.45, 0.52, -0.45);
    phoneGroup.rotation.y = -0.35;
    phoneGroup.userData.interact = 'phone';
    scene.add(phoneGroup);

    // Wall-mounted Smart TV (offset beside pool portal if hasPool so doorway stays unobstructed!)
    const tvPosX = hasPool ? -4.8 : 0;
    const tvConsole = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.65, 0.7),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 })
    );
    tvConsole.position.set(tvPosX, 0.325, -roomD / 2 + 0.6);
    scene.add(tvConsole);

    const tvBezel = new THREE.Mesh(
      new THREE.BoxGeometry(3.9, 2.2, 0.12),
      new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.3, metalness: 0.6 })
    );
    tvBezel.position.set(tvPosX, 2.35, -roomD / 2 + 0.24);
    scene.add(tvBezel);

    const ownerDisplay = visitorConfig ? visitorConfig.ownerName : curCareer.profile.fullName;
    const latestNews = visitorConfig
      ? `في ضيافة النجم ${visitorConfig.ownerName}`
      : curCareer.news[0]?.headline ?? `متابعة أخبار ${club.leagueName}`;
    const tvTex = createTvBroadcastTexture(
      latestNews,
      `${ownerDisplay} · ${club.name}`,
      '#10b981',
      maxAniso
    );
    const tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(3.66, 1.98),
      new THREE.MeshStandardMaterial({
        map: tvTex,
        emissive: '#ffffff',
        emissiveMap: tvTex,
        emissiveIntensity: 0.75,
      })
    );
    tvScreen.position.set(tvPosX, 2.35, -roomD / 2 + 0.31);
    tvScreen.userData.interact = 'tv';
    scene.add(tvScreen);

    // --- 3D FAMILY DINING TABLE & KITCHENETTE WING ---
    const diningPos = new THREE.Vector3(-roomW * 0.27, 0, roomD * 0.25);
    const diningGroup = new THREE.Group();
    diningGroup.visible = !deletedBase.has('base_dining');
    diningGroup.position.copy(diningPos);
    const dWoodMat = new THREE.MeshStandardMaterial({ color: '#57361a', roughness: 0.45 });
    const dTableTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.1, 1.7), dWoodMat);
    dTableTop.position.y = 0.78;
    dTableTop.castShadow = true;
    dTableTop.userData.interact = 'dining';
    const dLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.75, 0.9), dWoodMat);
    dLeg.position.y = 0.375;
    diningGroup.add(dTableTop, dLeg);

    // Plates & Food centerpiece
    const plateMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 });
    const chairOffsets: [number, number][] = [
      [-1.0, -1.05],
      [0, -1.05],
      [1.0, -1.05],
      [-1.0, 1.05],
      [0, 1.05],
      [1.0, 1.05],
    ];
    chairOffsets.forEach(([cx, cz]) => {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.03, 12), plateMat);
      plate.position.set(cx, 0.84, cz * 0.55);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), sofaMat);
      seat.position.set(cx, 0.225, cz);
      seat.userData.interact = 'dining';
      diningGroup.add(plate, seat);
    });
    const centerBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.18, 0.14, 14),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35 })
    );
    centerBowl.position.set(0, 0.88, 0);
    diningGroup.add(centerBowl);
    scene.add(diningGroup);

    // Sleek Modern Kitchenette Bar behind Dining Area
    if (isStandalone) {
      const kGroup = new THREE.Group();
      kGroup.position.set(-roomW * 0.28, 0, roomD * 0.41);
      const kBase = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 0.92, 0.9),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
      );
      kBase.position.y = 0.46;
      kBase.castShadow = true;
      const kTop = new THREE.Mesh(
        new THREE.BoxGeometry(4.3, 0.08, 1.02),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.2, metalness: 0.1 })
      );
      kTop.position.y = 0.95;
      const coffeeMaker = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.44, 0.34),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.75, roughness: 0.25 })
      );
      coffeeMaker.position.set(-1.3, 1.2, 0);
      kGroup.add(kBase, kTop, coffeeMaker);
      [-1.0, 0, 1.0].forEach((sx) => {
        const stool = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.16, 0.65, 12),
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 })
        );
        stool.position.set(sx, 0.325, -0.78);
        kGroup.add(stool);
      });
      scene.add(kGroup);
    }

    // --- MULTI-FLOOR MANSION (SECOND FLOOR + STAIRCASE + INTERACTIVE ELEVATOR) ---
    const FLOOR2_Y = 5.2;
    const stairPos = new THREE.Vector3(roomW * 0.24, 0, roomD * 0.22);
    const elevatorPos = new THREE.Vector3(roomW * 0.39, 0, roomD * 0.22);
    const elevatorClickables: THREE.Object3D[] = [];
    if (isMultiFloor) {
      const upperFloorMat = new THREE.MeshStandardMaterial({
        color: '#e7e5e4',
        roughness: 0.25,
        metalness: 0.08,
      });
      // Full closed Upper Floor 2 slab (no giant hole in the middle!)
      const fullFloor2Slab = new THREE.Mesh(
        new THREE.BoxGeometry(roomW - 0.3, 0.22, roomD - 0.3),
        upperFloorMat
      );
      fullFloor2Slab.position.set(0, FLOOR2_Y - 0.11, 0);
      fullFloor2Slab.receiveShadow = true;
      scene.add(fullFloor2Slab);

      // Interior Partition Walls & Framed Doorways on Floor 2 (Boys Room, Girls Room, Upper Lounge)
      const intWallMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.78 });
      const doorFrameMat = new THREE.MeshStandardMaterial({ color: '#57361a', roughness: 0.5 });

      const addPartitionWithDoor = (
        wx: number,
        wz: number,
        length: number,
        alongZ: boolean
      ) => {
        const doorW = 2.0;
        const sideLen = Math.max(0.5, (length - doorW) / 2);
        const wallH = 4.4;
        if (alongZ) {
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, wallH, sideLen), intWallMat);
          w1.position.set(wx, FLOOR2_Y + wallH / 2, wz - (doorW / 2 + sideLen / 2));
          const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, wallH, sideLen), intWallMat);
          w2.position.set(wx, FLOOR2_Y + wallH / 2, wz + (doorW / 2 + sideLen / 2));
          const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.4, doorW), intWallMat);
          lintel.position.set(wx, FLOOR2_Y + wallH - 0.7, wz);
          const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.0, 0.12), doorFrameMat);
          frameL.position.set(wx, FLOOR2_Y + 1.5, wz - doorW / 2);
          const frameR = frameL.clone();
          frameR.position.set(wx, FLOOR2_Y + 1.5, wz + doorW / 2);
          scene.add(w1, w2, lintel, frameL, frameR);
        } else {
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(sideLen, wallH, 0.22), intWallMat);
          w1.position.set(wx - (doorW / 2 + sideLen / 2), FLOOR2_Y + wallH / 2, wz);
          const w2 = new THREE.Mesh(new THREE.BoxGeometry(sideLen, wallH, 0.22), intWallMat);
          w2.position.set(wx + (doorW / 2 + sideLen / 2), FLOOR2_Y + wallH / 2, wz);
          const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, 1.4, 0.22), intWallMat);
          lintel.position.set(wx, FLOOR2_Y + wallH - 0.7, wz);
          const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.0, 0.28), doorFrameMat);
          frameL.position.set(wx - doorW / 2, FLOOR2_Y + 1.5, wz);
          const frameR = frameL.clone();
          frameR.position.set(wx + doorW / 2, FLOOR2_Y + 1.5, wz);
          scene.add(w1, w2, lintel, frameL, frameR);
        }
      };

      // Partition separating Boys' Room (South-West) & Girls' Room (South-East)
      addPartitionWithDoor(-roomW * 0.12, roomD * 0.26, roomD * 0.44, true);
      addPartitionWithDoor(roomW * 0.12, roomD * 0.26, roomD * 0.44, true);
      // Front corridor wall separating Kids' Rooms from Upper Hallway
      addPartitionWithDoor(-roomW * 0.31, roomD * 0.04, roomW * 0.36, false);
      addPartitionWithDoor(roomW * 0.31, roomD * 0.04, roomW * 0.36, false);

      // Center Upper Hallway Study Desk, Bookshelf & Runner Carpet (fills middle of Floor 2)
      const centerRug = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.03, 4.6),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 })
      );
      centerRug.position.set(0, FLOOR2_Y + 0.015, 0.2);
      const studyDesk = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.78, 0.95),
        new THREE.MeshStandardMaterial({ color: '#57361a', roughness: 0.45 })
      );
      studyDesk.position.set(0, FLOOR2_Y + 0.39, 1.8);
      const studyChair = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.9, 0.65),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 })
      );
      studyChair.position.set(0, FLOOR2_Y + 0.45, 0.9);
      scene.add(centerRug, studyDesk, studyChair);

      // Upper perimeter walls & panoramic balcony glass
      const upLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.7, roomD), wallMat);
      upLeftWall.position.set(-roomW / 2, FLOOR2_Y + 2.35, 0);
      const upRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.7, roomD), wallMat);
      upRightWall.position.set(roomW / 2, FLOOR2_Y + 2.35, 0);
      const upBackWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, 4.7, 0.3), wallMat);
      upBackWall.position.set(0, FLOOR2_Y + 2.35, -roomD / 2);
      const upFrontGlass = new THREE.Mesh(new THREE.BoxGeometry(roomW - 2.4, 3.8, 0.08), glassMat);
      upFrontGlass.position.set(0, FLOOR2_Y + 2.0, roomD / 2);
      const upCeilingLight = new THREE.PointLight('#fef3c7', 26, 32, 1.3);
      upCeilingLight.position.set(0, FLOOR2_Y + 4.2, 0);
      scene.add(upLeftWall, upRightWall, upBackWall, upFrontGlass, upCeilingLight);

      // Central 3D Marble Staircase leading up to Floor 2
      const stairGroup = new THREE.Group();
      const stepMat = new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.3 });
      const stepsCount = 14;
      for (let s = 0; s < stepsCount; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.45), stepMat);
        step.position.set(stairPos.x, 0.18 + s * (FLOOR2_Y / stepsCount), stairPos.z + (s - stepsCount / 2) * 0.38);
        step.castShadow = true;
        stairGroup.add(step);
      }
      const railMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.85, roughness: 0.2 });
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 6.2), railMat);
      rail.position.set(stairPos.x + 1.05, FLOOR2_Y * 0.56, stairPos.z - 0.15);
      rail.rotation.x = -0.68;
      stairGroup.add(rail);
      scene.add(stairGroup);

      // Interactive 3D Glass Elevator Shaft (connects Floor 1 & Floor 2)
      const elevGroup = new THREE.Group();
      elevGroup.position.copy(elevatorPos);
      const shaftFrame = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, FLOOR2_Y + 4.5, 2.2),
        new THREE.MeshPhysicalMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.22,
          roughness: 0.08,
          depthWrite: false,
        })
      );
      shaftFrame.position.y = (FLOOR2_Y + 4.5) / 2;
      const elevBtn1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.6, 0.16),
        new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#38bdf8', emissiveIntensity: 0.9 })
      );
      elevBtn1.position.set(-1.18, 1.35, 0.85);
      elevBtn1.userData.interact = 'elevator';
      const elevBtn2 = elevBtn1.clone();
      elevBtn2.position.set(-1.18, FLOOR2_Y + 1.35, 0.85);
      elevBtn2.userData.interact = 'elevator';
      const elevPad1 = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.12, 1.9),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.3 })
      );
      elevPad1.position.y = 0.06;
      elevPad1.userData.interact = 'elevator';
      const elevPad2 = elevPad1.clone();
      elevPad2.position.y = FLOOR2_Y + 0.06;
      elevPad2.userData.interact = 'elevator';
      elevGroup.add(shaftFrame, elevBtn1, elevBtn2, elevPad1, elevPad2);
      elevatorClickables.push(elevBtn1, elevBtn2, elevPad1, elevPad2);
      scene.add(elevGroup);

      // Upper VIP Lounge Carpet, Sofa & Golden Chandelier
      const vipUpperRug = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.04, 4.4),
        new THREE.MeshStandardMaterial({ color: '#312e81', roughness: 0.88 })
      );
      vipUpperRug.position.set(0, FLOOR2_Y + 0.02, -roomD * 0.32);
      const vipSofa = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.55, 1.15),
        new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.75 })
      );
      vipSofa.position.set(0, FLOOR2_Y + 0.28, -roomD * 0.38);
      const vipTable = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.42, 0.9),
        new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.55, roughness: 0.1 })
      );
      vipTable.position.set(0, FLOOR2_Y + 0.21, -roomD * 0.28);
      const chandelier = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.07, 10, 24),
        new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#f59e0b', emissiveIntensity: 0.8, metalness: 0.85 })
      );
      chandelier.rotation.x = Math.PI / 2;
      chandelier.position.set(0, FLOOR2_Y + 3.6, -roomD * 0.32);
      scene.add(vipUpperRug, vipSofa, vipTable, chandelier);
      addPlant(-3.4, FLOOR2_Y, -roomD * 0.36);
      addPlant(3.4, FLOOR2_Y, -roomD * 0.36);
    }

    // --- SEPARATE BOYS' ROOM & GIRLS' ROOM ---
    const kidsBaseY = isMultiFloor ? FLOOR2_Y : 0;
    const boysCount = curCareer.family.children.filter((c) => c.gender === 'boy').length;
    const girlsCount = curCareer.family.children.filter((c) => c.gender === 'girl').length;
    const boysRoomPos = isMultiFloor
      ? new THREE.Vector3(-roomW * 0.31, FLOOR2_Y, roomD * 0.28)
      : new THREE.Vector3(roomW * 0.22, 0, roomD * 0.28);
    const girlsRoomPos = isMultiFloor
      ? new THREE.Vector3(roomW * 0.31, FLOOR2_Y, roomD * 0.28)
      : new THREE.Vector3(roomW * 0.35, 0, roomD * 0.28);
    const kidsRoomPos = boysRoomPos.clone();
    const hasKidsCorner = isStandalone || isMultiFloor || curCareer.family.children.length > 0;
    const kidsClickables: THREE.Object3D[] = [];
    if (hasKidsCorner) {
      // Boys' Room (Blue athletic wing with dynamic bed count)
      const boysGroup = new THREE.Group();
      boysGroup.position.copy(boysRoomPos);
      const boysCarpet = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.03, 3.6),
        new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.9 })
      );
      boysCarpet.position.y = 0.015;
      boysCarpet.userData.interact = 'boysroom';
      boysGroup.add(boysCarpet);
      const boysBeds = Math.min(4, Math.max(1, boysCount));
      for (let bi = 0; bi < boysBeds; bi++) {
        const bx = -1.1 + (bi % 2) * 1.45;
        const bz = bi < 2 ? -0.45 : 0.95;
        const kBedFrame = new THREE.Mesh(
          new THREE.BoxGeometry(1.05, 0.36, 1.55),
          new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
        );
        kBedFrame.position.set(bx, 0.18, bz);
        kBedFrame.userData.interact = 'boysroom';
        const kDuvet = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.12, 1.0),
          new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.85 })
        );
        kDuvet.position.set(bx, 0.42, bz + 0.2);
        kDuvet.userData.interact = 'boysroom';
        const kPillow = new THREE.Mesh(
          new THREE.BoxGeometry(0.65, 0.12, 0.35),
          new THREE.MeshStandardMaterial({ color: '#bfdbfe', roughness: 0.8 })
        );
        kPillow.position.set(bx, 0.42, bz - 0.52);
        boysGroup.add(kBedFrame, kDuvet, kPillow);
        kidsClickables.push(kBedFrame, kDuvet);
      }
      const toyBall = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.18, 1),
        new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 })
      );
      toyBall.position.set(0, 0.2, 0.35);
      boysGroup.add(toyBall);
      scene.add(boysGroup);

      // Girls' Room (Pink/Rose cozy wing with dynamic bed count)
      const girlsGroup = new THREE.Group();
      girlsGroup.position.copy(girlsRoomPos);
      const girlsCarpet = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.03, 3.6),
        new THREE.MeshStandardMaterial({ color: '#db2777', roughness: 0.9 })
      );
      girlsCarpet.position.y = 0.015;
      girlsCarpet.userData.interact = 'girlsroom';
      girlsGroup.add(girlsCarpet);
      const girlsBeds = Math.min(4, Math.max(1, girlsCount));
      for (let gi = 0; gi < girlsBeds; gi++) {
        const gx = -1.1 + (gi % 2) * 1.45;
        const gz = gi < 2 ? -0.45 : 0.95;
        const gBedFrame = new THREE.Mesh(
          new THREE.BoxGeometry(1.05, 0.36, 1.55),
          new THREE.MeshStandardMaterial({ color: '#fff1f2', roughness: 0.5 })
        );
        gBedFrame.position.set(gx, 0.18, gz);
        gBedFrame.userData.interact = 'girlsroom';
        const gDuvet = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.12, 1.0),
          new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.85 })
        );
        gDuvet.position.set(gx, 0.42, gz + 0.2);
        gDuvet.userData.interact = 'girlsroom';
        const gPillow = new THREE.Mesh(
          new THREE.BoxGeometry(0.65, 0.12, 0.35),
          new THREE.MeshStandardMaterial({ color: '#fbcfe8', roughness: 0.8 })
        );
        gPillow.position.set(gx, 0.42, gz - 0.52);
        girlsGroup.add(gBedFrame, gDuvet, gPillow);
        kidsClickables.push(gBedFrame, gDuvet);
      }
      const vanityTable = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.72, 0.48),
        new THREE.MeshStandardMaterial({ color: '#fdf2f8', roughness: 0.4 })
      );
      vanityTable.position.set(0.9, 0.36, -1.2);
      girlsGroup.add(vanityTable);
      scene.add(girlsGroup);
    }

    // --- 3D TROPHY & LEGACY WING (West Hallway, clear of Bedroom) ---
    const trophyRoomGroup = new THREE.Group();
    const wingX = -roomW / 2 + 0.95;
    trophyRoomGroup.position.set(wingX, 0, 1.6);

    const vipCarpet = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.03, 6.2),
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.85 })
    );
    vipCarpet.position.set(0.35, 0.015, 0);
    trophyRoomGroup.add(vipCarpet);

    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.22,
      metalness: 0.45,
    });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 5.8), plinthMat);
    shelf.position.set(-0.2, 0.525, 0);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    shelf.userData.interact = 'trophies';
    trophyRoomGroup.add(shelf);

    const backboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 2.4, 5.8),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
    );
    backboard.position.set(-0.62, 2.2, 0);
    backboard.userData.interact = 'trophies';
    trophyRoomGroup.add(backboard);

    const trimStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.06, 5.82),
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#d97706',
        emissiveIntensity: 0.85,
        metalness: 0.8,
        roughness: 0.2,
      })
    );
    trimStrip.position.set(-0.2, 1.06, 0);
    trophyRoomGroup.add(trimStrip);

    const trophySpot = new THREE.PointLight('#fde047', 12, 10, 1.6);
    trophySpot.position.set(0.9, 3.1, 0);
    trophyRoomGroup.add(trophySpot);

    const goldMat = new THREE.MeshPhysicalMaterial({
      color: '#facc15',
      metalness: 0.95,
      roughness: 0.14,
      clearcoat: 0.85,
    });
    const silverMat = new THREE.MeshPhysicalMaterial({
      color: '#e2e8f0',
      metalness: 0.92,
      roughness: 0.16,
      clearcoat: 0.75,
    });

    const cupPoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.18, 0),
      new THREE.Vector2(0.08, 0.18),
      new THREE.Vector2(0.24, 0.42),
      new THREE.Vector2(0.26, 0.62),
      new THREE.Vector2(0.18, 0.62),
      new THREE.Vector2(0.16, 0.44),
      new THREE.Vector2(0, 0.35),
    ];
    const cupGeo = new THREE.LatheGeometry(cupPoints, 20);
    const pedGeo = new THREE.BoxGeometry(0.42, 0.14, 0.42);
    const ballGeo = new THREE.IcosahedronGeometry(0.22, 1);

    const trophyCountToShow = visitorConfig
      ? Math.min(6, visitorConfig.trophiesCount)
      : curCareer.trophies.length;
    const displayItems = visitorConfig
      ? Array.from({ length: trophyCountToShow }, (_, i) => ({
          type: i === 0 ? 'league' : 'cup',
        }))
      : curCareer.trophies.slice(0, 6);

    if (displayItems.length === 0) {
      const starterBase = new THREE.Mesh(pedGeo, plinthMat);
      starterBase.position.set(-0.18, 1.15, 0);
      const starterCup = new THREE.Mesh(cupGeo, silverMat);
      starterCup.scale.setScalar(0.55);
      starterCup.position.set(-0.18, 1.22, 0);
      starterCup.userData.interact = 'trophies';
      trophyRoomGroup.add(starterBase, starterCup);
    } else {
      displayItems.forEach((tr, i) => {
        const zSlot = -((displayItems.length - 1) * 0.86) / 2 + i * 0.86;
        const itemGroup = new THREE.Group();
        itemGroup.position.set(-0.18, 1.09, zSlot);
        const base = new THREE.Mesh(pedGeo, plinthMat);
        base.position.y = 0.07;
        itemGroup.add(base);
        if (tr.type === 'individual') {
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.26, 12), plinthMat);
          stem.position.y = 0.25;
          const orb = new THREE.Mesh(ballGeo, goldMat);
          orb.position.y = 0.54;
          orb.userData.interact = 'trophies';
          itemGroup.add(stem, orb);
        } else {
          const cup = new THREE.Mesh(cupGeo, tr.type === 'cup' ? silverMat : goldMat);
          cup.position.y = 0.14;
          cup.scale.setScalar(
            tr.type === 'international' || tr.type === 'continental' ? 1.15 : 0.95
          );
          cup.userData.interact = 'trophies';
          itemGroup.add(cup);
        }
        trophyRoomGroup.add(itemGroup);
      });
    }

    const wingJerseyFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.15, 0.95),
      new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.35 })
    );
    wingJerseyFrame.position.set(-0.55, 2.55, 0);
    const wingJerseyArt = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.95),
      new THREE.MeshStandardMaterial({
        map: createJerseyBackTexture(club.primaryColor, club.secondaryColor, jerseyNum, maxAniso),
        roughness: 0.55,
      })
    );
    wingJerseyArt.rotation.y = Math.PI / 2;
    wingJerseyArt.position.set(-0.5, 2.55, 0);
    trophyRoomGroup.add(wingJerseyFrame, wingJerseyArt);
    scene.add(trophyRoomGroup);

    // --- MASTER BEDROOM WING (Interactive Sleep Bed!) ---
    const bedroomPos = new THREE.Vector3(-roomW * 0.34, 0, -roomD * 0.28);
    const bedClickables: THREE.Object3D[] = [];
    if (isStandalone) {
      const bedroomGroup = new THREE.Group();
      bedroomGroup.position.copy(bedroomPos);
      const bedRug = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.03, 3.8),
        new THREE.MeshStandardMaterial({ color: '#312e81', roughness: 0.9 })
      );
      bedRug.position.y = 0.015;
      const bedFrame = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.48, 2.8),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 })
      );
      bedFrame.position.y = 0.24;
      bedFrame.castShadow = true;
      bedFrame.userData.interact = 'bed';
      const mattress = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.24, 2.65),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78 })
      );
      mattress.position.y = 0.56;
      mattress.userData.interact = 'bed';
      const duvet = new THREE.Mesh(
        new THREE.BoxGeometry(2.42, 0.14, 1.8),
        new THREE.MeshStandardMaterial({ color: club.primaryColor, roughness: 0.85 })
      );
      duvet.position.set(0, 0.64, 0.42);
      duvet.userData.interact = 'bed';
      const headboard = new THREE.Mesh(
        new THREE.BoxGeometry(2.7, 1.25, 0.18),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 })
      );
      headboard.position.set(0, 0.78, -1.35);
      [-0.55, 0.55].forEach((px) => {
        const pillow = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.16, 0.48),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 })
        );
        pillow.position.set(px, 0.72, -0.95);
        bedroomGroup.add(pillow);
      });
      const wardrobe = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 2.4, 2.3),
        new THREE.MeshStandardMaterial({ color: '#3f2e21', roughness: 0.5 })
      );
      wardrobe.position.set(-2.2, 1.2, 0.2);
      wardrobe.castShadow = true;
      wardrobe.visible = !deletedBase.has('base_wardrobe');
      [-1.7, 1.7].forEach((nx) => {
        const nightstand = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.52, 0.5),
          new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 })
        );
        nightstand.position.set(nx, 0.26, -1.1);
        const lampShade = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.2, 0.24, 12),
          new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 0.6 })
        );
        lampShade.position.set(nx, 0.68, -1.1);
        bedroomGroup.add(nightstand, lampShade);
      });
      bedroomGroup.add(bedRug, bedFrame, mattress, duvet, headboard, wardrobe);
      bedClickables.push(bedFrame, mattress, duvet);
      scene.add(bedroomGroup);
    }

    // --- HOME GYM / FITNESS CORNER (Fills South-East Ground Floor cleanly) ---
    if (isStandalone) {
      const gymGroup = new THREE.Group();
      gymGroup.position.set(roomW * 0.08, 0, roomD * 0.34);
      const gymMat = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.03, 2.4),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 })
      );
      gymMat.position.y = 0.015;
      const treadmillBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.16, 1.9),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4 })
      );
      treadmillBase.position.set(-0.8, 0.08, 0);
      const treadmillConsole = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 1.15, 0.22),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5 })
      );
      treadmillConsole.position.set(-0.8, 0.65, -0.82);
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.8, 0.55),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 })
      );
      rack.position.set(0.85, 0.4, -0.5);
      gymGroup.add(gymMat, treadmillBase, treadmillConsole, rack);
      scene.add(gymGroup);
    }

    // --- GAME ROOM WING (Playable Billiard + Ping-Pong + Foosball!) ---
    const gameRoomPos = new THREE.Vector3(roomW * 0.34, 0, -roomD * 0.22);
    const gameRoomClickables: THREE.Object3D[] = [];
    let billiardRefs: ReturnType<typeof buildBilliardTable> | null = null;
    let pingPongRefs: ReturnType<typeof buildPingPongTable> | null = null;
    const billiardWorldPos = new THREE.Vector3(gameRoomPos.x - 0.9, 0, gameRoomPos.z - 1.7);
    const pingPongWorldPos = new THREE.Vector3(gameRoomPos.x + 0.75, 0, gameRoomPos.z + 1.85);

    if (hasGameRoom) {
      const gameRoomGroup = new THREE.Group();
      gameRoomGroup.position.copy(gameRoomPos);

      const gameFloorMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.68 });
      const gameCarpet = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.035, 7.6), gameFloorMat);
      gameCarpet.position.y = 0.018;
      gameRoomGroup.add(gameCarpet);

      const neonStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.14, 7.2),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 1.4,
        })
      );
      neonStrip.position.set(3.0, 3.2, 0);
      const gameSpot = new THREE.PointLight('#38bdf8', 16, 12, 1.4);
      gameSpot.position.set(0, 3.4, 0);
      gameRoomGroup.add(neonStrip, gameSpot);

      billiardRefs = buildBilliardTable();
      billiardRefs.group.position.set(-0.9, 0, -1.7);
      billiardRefs.group.traverse((o) => {
        o.userData.interact = 'billiard';
      });

      pingPongRefs = buildPingPongTable();
      pingPongRefs.group.position.set(0.75, 0, 1.85);
      pingPongRefs.group.rotation.y = Math.PI / 2;
      pingPongRefs.group.traverse((o) => {
        o.userData.interact = 'pingpong';
      });

      const foosball = buildFoosballTable();
      foosball.position.set(-1.75, 0, 1.9);
      foosball.traverse((o) => {
        o.userData.interact = 'gameroom';
      });

      gameRoomGroup.add(billiardRefs.group, pingPongRefs.group, foosball);
      gameRoomClickables.push(billiardRefs.group, pingPongRefs.group, foosball);
      scene.add(gameRoomGroup);
    }

    // --- ENLARGED OUTDOOR SWIMMING POOL DECK WITH WALK-IN PORTAL & SWIM RIPPLES ---
    const poolCenter = new THREE.Vector3(0, 0, -roomD / 2 - 7.5);
    let poolWaterMesh: THREE.Mesh | null = null;
    let swimRippleMesh: THREE.Mesh | null = null;
    if (hasPool) {
      const poolDeckGroup = new THREE.Group();
      poolDeckGroup.position.copy(poolCenter);

      const patio = new THREE.Mesh(
        new THREE.BoxGeometry(21.5, 0.12, 14.0),
        new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.72 })
      );
      patio.position.y = -0.02;
      patio.receiveShadow = true;
      poolDeckGroup.add(patio);

      // Connecting stone walkway from back door portal directly to pool deck
      const walkway = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 0.08, 3.2),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 })
      );
      walkway.position.set(0, 0.0, 6.2);
      poolDeckGroup.add(walkway);

      const rimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
      const basinBottom = new THREE.Mesh(
        new THREE.BoxGeometry(14.2, 0.1, 7.4),
        new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.4 })
      );
      basinBottom.position.y = 0.01;

      const waterGeo = new THREE.PlaneGeometry(14.0, 7.2, 24, 16);
      const waterMat = new THREE.MeshPhysicalMaterial({
        color: '#06b6d4',
        emissive: '#0284c7',
        emissiveIntensity: 0.38,
        roughness: 0.08,
        metalness: 0.12,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      });
      poolWaterMesh = new THREE.Mesh(waterGeo, waterMat);
      poolWaterMesh.rotation.x = -Math.PI / 2;
      poolWaterMesh.position.y = 0.15;
      poolDeckGroup.add(basinBottom, poolWaterMesh);

      const rimN = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.22, 0.48), rimMat);
      rimN.position.set(0, 0.11, -3.84);
      const rimS = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.22, 0.48), rimMat);
      rimS.position.set(0, 0.11, 3.84);
      const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 8.1), rimMat);
      rimW.position.set(-7.26, 0.11, 0);
      const rimE = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 8.1), rimMat);
      rimE.position.set(7.26, 0.11, 0);
      poolDeckGroup.add(rimN, rimS, rimW, rimE);

      // Easy Entry Pool Steps at South Edge
      const stepMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.45 });
      const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.55), stepMat);
      step1.position.set(0, 0.1, 3.3);
      poolDeckGroup.add(step1);

      const ladderMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.15 });
      [-0.28, 0.28].forEach((lx) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), ladderMat);
        rail.position.set(6.8, 0.55, lx);
        poolDeckGroup.add(rail);
      });

      [-8.7, 8.7].forEach((cx) => {
        const lounger = new THREE.Group();
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.25, 2.2),
          new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 })
        );
        base.position.y = 0.25;
        const back = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.22, 0.72),
          new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.75 })
        );
        back.position.set(0, 0.5, 0.74);
        back.rotation.x = -0.45;
        lounger.add(base, back);
        lounger.position.set(cx, 0, 0);
        poolDeckGroup.add(lounger);
      });

      const umbrellaPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8),
        ladderMat
      );
      umbrellaPole.position.set(-8.7, 1.3, 2.1);
      const umbrellaTop = new THREE.Mesh(
        new THREE.ConeGeometry(1.65, 0.65, 12),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.7 })
      );
      umbrellaTop.position.set(-8.7, 2.65, 2.1);
      poolDeckGroup.add(umbrellaPole, umbrellaTop);

      const poolGlow = new THREE.PointLight('#22d3ee', 26, 22, 1.35);
      poolGlow.position.set(0, 2.4, 0);
      poolDeckGroup.add(poolGlow);

      scene.add(poolDeckGroup);

      // Animated Water Ripple Ring around swimmer
      swimRippleMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.76, 24),
        new THREE.MeshBasicMaterial({
          color: '#e0f2fe',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
        })
      );
      swimRippleMesh.rotation.x = -Math.PI / 2;
      swimRippleMesh.visible = false;
      scene.add(swimRippleMesh);
    }

    if (displayCarColor) {
      const carModel = createLuxuryCarModel(displayCarColor, displayCarAccent);
      carModel.position.set(0, 0, roomD / 2 + 4.4);
      carModel.rotation.y = Math.PI * 0.22;
      scene.add(carModel);
    }

    // --- AUTONOMOUS SPOUSE & CHILDREN ACTORS ---
    type SpouseActor = {
      rig: ReturnType<typeof createPlayerModel>;
      target: THREE.Vector3;
      mode: 'idle' | 'meal';
    };
    let spouseActor: SpouseActor | null = null;
    const hostSpouseName = isVisitor ? visitorConfig?.hostFamily?.spouseName : curCareer.family.spouseName;
    const hostChildrenList = isVisitor ? (visitorConfig?.hostFamily?.children ?? []) : curCareer.family.children;
    if (hostSpouseName || (!isVisitor && curCareer.family.maritalStatus === 'married')) {
      const sRig = createPlayerModel({
        appearance: {
          skinTone: '#e8be9e',
          hairStyle: 'long',
          hairColor: '#27272a',
          facialHair: 'none',
          bootColor: '#f43f5e',
        },
        primaryColor: '#ec4899',
        secondaryColor: '#f8fafc',
        jerseyNumber: 1,
        heightCm: 168,
        maxAniso,
      });
      sRig.root.position.set(3.2, 0, 0.2);
      sRig.root.rotation.y = -0.6;
      scene.add(sRig.root);
      spouseActor = {
        rig: sRig,
        target: new THREE.Vector3(3.2, 0, 0.2),
        mode: 'idle',
      };
    }

    type ChildActor = {
      id: string;
      name: string;
      gender: 'boy' | 'girl';
      obedience: number;
      rig: ReturnType<typeof createPlayerModel>;
      mode: 'roam' | 'called' | 'sit' | 'play' | 'sleep' | 'stubborn' | 'discipline' | 'grounded';
      target: THREE.Vector3;
      waitTimer: number;
      stubbornUntil: number;
      animSeed: number;
    };
    const childActors: ChildActor[] = [];
    if (hostChildrenList.length > 0) {
      hostChildrenList.forEach((child, idx) => {
        const cRig = createPlayerModel({
          appearance: {
            skinTone: curCareer.profile.appearance.skinTone,
            hairStyle: child.gender === 'boy' ? 'short' : 'long',
            hairColor: curCareer.profile.appearance.hairColor,
            facialHair: 'none',
            bootColor: child.gender === 'boy' ? '#10b981' : '#ec4899',
          },
          primaryColor: child.gender === 'boy' ? club.primaryColor : '#ec4899',
          secondaryColor: club.secondaryColor,
          jerseyNumber: curCareer.contract.jerseyNumber,
          heightCm: Math.min(176, 110 + child.age * 4),
          maxAniso,
        });
        const scale = THREE.MathUtils.clamp(0.45 + child.age * 0.036, 0.45, 0.96);
        cRig.root.scale.setScalar(scale);
        cRig.root.position.set(-2.6 + idx * 1.15, 0, -1.4);
        cRig.root.rotation.y = 0.5;
        scene.add(cRig.root);
        childActors.push({
          id: child.id,
          name: child.name,
          gender: child.gender,
          obedience: (child as { obedience?: number }).obedience ?? 75,
          rig: cRig,
          mode: 'roam',
          target: new THREE.Vector3(-2.6 + idx * 1.15, 0, -1.4),
          waitTimer: 1.5 + idx * 0.8,
          stubbornUntil: 0,
          animSeed: idx + 1,
        });
      });
    }

    const playerRig = createPlayerModel({
      appearance: curCareer.profile.appearance,
      primaryColor: curCareer.equippedOutfitColor || '#0f172a',
      secondaryColor: '#334155',
      jerseyNumber: curCareer.contract.jerseyNumber,
      heightCm: curCareer.profile.heightCm,
      maxAniso,
      outfitName: curCareer.equippedOutfitName,
    });
    if (curCareer.equippedWatch) {
      const watchBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.09, 10),
        new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.85, roughness: 0.2 })
      );
      watchBand.position.set(0, -0.34, 0);
      playerRig.rightArm.add(watchBand);
    }

    // Render Custom Purchased Furniture & Gaming PC Setup (Desk + Chair + Monitor)
    (curCareer.houseFurniture ?? []).forEach((item) => {
      const fg = new THREE.Group();
      fg.position.set(item.x, 0, item.z);
      fg.rotation.y = item.rotY;
      if (item.kind === 'gaming_pc_setup' || item.kind === 'gaming_desk') {
        const deskTop = new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 0.08, 0.85),
          new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.3 })
        );
        deskTop.position.y = 0.76;
        const mon = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.52, 0.06),
          new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.9 })
        );
        mon.position.set(0, 1.15, -0.22);
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, 0.52, 0.45),
          new THREE.MeshStandardMaterial({ color: '#1e293b', emissive: '#a855f7', emissiveIntensity: 0.5 })
        );
        tower.position.set(0.62, 1.04, -0.1);
        const chairSeat = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.1, 0.56),
          new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 })
        );
        chairSeat.position.set(0, 0.46, 0.68);
        const chairBack = new THREE.Mesh(
          new THREE.BoxGeometry(0.54, 0.72, 0.1),
          new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 })
        );
        chairBack.position.set(0, 0.85, 0.94);
        fg.add(deskTop, mon, tower, chairSeat, chairBack);
      } else if (item.kind === 'sofa_lux') {
        const s = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, 0.65, 1.05),
          new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.7 })
        );
        s.position.y = 0.32;
        fg.add(s);
      } else if (item.kind === 'extra_tv') {
        const tv = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 1.05, 0.12),
          new THREE.MeshStandardMaterial({ color: '#0284c7', emissive: '#0369a1', emissiveIntensity: 0.6 })
        );
        tv.position.y = 1.25;
        fg.add(tv);
      } else if (item.kind === 'rug_persian') {
        const rug = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 0.03, 2.2),
          new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.95 })
        );
        rug.position.y = 0.02;
        fg.add(rug);
      } else {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 0.9, 0.9),
          new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 })
        );
        box.position.y = 0.45;
        fg.add(box);
      }
      scene.add(fg);
    });
    playerRig.root.position.set(0, 0, 3.2);
    playerRig.root.rotation.y = Math.PI;
    scene.add(playerRig.root);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const clickables: THREE.Object3D[] = [
      tvScreen,
      phoneBody,
      phoneScreen,
      shelf,
      backboard,
      dTableTop,
      ...kidsClickables,
      ...bedClickables,
      ...elevatorClickables,
      ...gameRoomClickables,
    ];
    const onCanvasClick = (e: MouseEvent) => {
      if (miniGameRef.current.mode !== 'none') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, true);
      if (hits.length > 0) {
        const target = hits[0].object.userData.interact;
        if (target === 'tv') {
          setActiveFloor(1);
          setRoomPreset('tv');
          setTvOpen(true);
          soundFX.playChime();
        } else if (target === 'phone') {
          callbacksRef.current.onOpenPhone?.();
        } else if (target === 'trophies') {
          setActiveFloor(1);
          setRoomPreset('trophies');
          setTrophyInspectorOpen(true);
          soundFX.playChime();
        } else if (target === 'bed' && !isVisitor) {
          setActiveFloor(1);
          setRoomPreset('bedroom');
          triggerFamilyAction('player_sleep');
        } else if (target === 'elevator' && isMultiFloor) {
          const nextFloor: 1 | 2 = moveRef.current.floor === 1 ? 2 : 1;
          setActiveFloor(nextFloor);
          setRoomPreset('free');
          soundFX.playChime();
          showToast(nextFloor === 2 ? '🛗 صعدت بالمصعد إلى الطابق الثاني!' : '🛗 نزلت بالمصعد إلى الطابق الأرضي!');
        } else if (target === 'billiard' && hasGameRoom) {
          setActiveFloor(1);
          setRoomPreset('gameroom');
          setActiveMiniGame('billiard');
          soundFX.playChime();
        } else if (target === 'pingpong' && hasGameRoom) {
          setActiveFloor(1);
          setRoomPreset('gameroom');
          setActiveMiniGame('pingpong');
          soundFX.playChime();
        } else if (target === 'gameroom' && hasGameRoom) {
          setActiveFloor(1);
          setRoomPreset('gameroom');
          setActiveMiniGame('billiard');
          soundFX.playChime();
        } else if (target === 'dining' && !isVisitor) {
          setActiveFloor(1);
          setRoomPreset('dining');
          triggerFamilyAction('meal');
        } else if ((target === 'kidsroom' || target === 'boysroom' || target === 'girlsroom') && !isVisitor) {
          if (isMultiFloor) setActiveFloor(2);
          setRoomPreset(target === 'boysroom' ? 'boysroom' : target === 'girlsroom' ? 'girlsroom' : 'kidsroom');
          triggerFamilyAction('sleep');
        }
      }
    };
    renderer.domElement.addEventListener('click', onCanvasClick);

    let camYaw = 0;
    let camPitch = 0.42;
    let camDist = 6.8;
    let draggingCam = false;
    let activePtrId: number | null = null;
    let lastPtrX = 0;
    let lastPtrY = 0;
    const hCanvasEl = renderer.domElement;
    hCanvasEl.style.touchAction = 'none';
    const onHPointerDown = (e: PointerEvent) => {
      if (e.target !== hCanvasEl || miniGameRef.current.mode !== 'none') return;
      draggingCam = true;
      activePtrId = e.pointerId;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };
    const onHPointerMove = (e: PointerEvent) => {
      if (!draggingCam || (activePtrId !== null && e.pointerId !== activePtrId)) return;
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        if (moveRef.current.preset !== 'free') setRoomPreset('free');
      }
      camYaw -= dx * 0.007;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.08, 1.15);
    };
    const onHPointerUp = (e: PointerEvent) => {
      if (activePtrId !== null && e.pointerId !== activePtrId) return;
      draggingCam = false;
      activePtrId = null;
    };
    const onHWheel = (e: WheelEvent) => {
      camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.006, 3.2, 14);
    };
    hCanvasEl.addEventListener('pointerdown', onHPointerDown);
    window.addEventListener('pointermove', onHPointerMove);
    window.addEventListener('pointerup', onHPointerUp);
    window.addEventListener('pointercancel', onHPointerUp);
    hCanvasEl.addEventListener('wheel', onHWheel, { passive: true });

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (miniGameRef.current.mode === 'billiard') {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          setBilliardAimDeg((d) => d - 4);
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          setBilliardAimDeg((d) => d + 4);
        } else if (e.code === 'Space') {
          miniGameRef.current.shootRequest = true;
        } else if (e.code === 'Escape') {
          setActiveMiniGame('none');
        }
        return;
      }
      if (miniGameRef.current.mode === 'pingpong') {
        if (e.code === 'Escape') setActiveMiniGame('none');
        return;
      }

      if (e.code === 'KeyE') {
        const pFloorPos = playerRig.root.position;
        if (isMultiFloor && Math.hypot(pFloorPos.x - elevatorPos.x, pFloorPos.z - elevatorPos.z) < 2.8) {
          const nextFloor: 1 | 2 = moveRef.current.floor === 1 ? 2 : 1;
          setActiveFloor(nextFloor);
          setRoomPreset('free');
          soundFX.playChime();
          showToast(nextFloor === 2 ? '🛗 صعدت للطابق الثاني!' : '🛗 نزلت للطابق الأرضي!');
        } else if (!isVisitor && isStandalone && pFloorPos.distanceTo(bedroomPos) < 3.6) {
          triggerFamilyAction('player_sleep');
        } else if (pFloorPos.distanceTo(tvConsole.position) < 4.5) {
          setTvOpen((v) => !v);
          soundFX.playChime();
        } else if (pFloorPos.distanceTo(trophyRoomGroup.position) < 4.2) {
          setTrophyInspectorOpen((v) => !v);
          soundFX.playChime();
        } else if (hasGameRoom && pFloorPos.distanceTo(billiardWorldPos) < 3.6) {
          setRoomPreset('gameroom');
          setActiveMiniGame('billiard');
          soundFX.playChime();
        } else if (hasGameRoom && pFloorPos.distanceTo(pingPongWorldPos) < 3.6) {
          setRoomPreset('gameroom');
          setActiveMiniGame('pingpong');
          soundFX.playChime();
        } else if (hasGameRoom && pFloorPos.distanceTo(gameRoomPos) < 5.0) {
          setRoomPreset('gameroom');
          setActiveMiniGame('billiard');
          soundFX.playChime();
        } else if (!isVisitor && pFloorPos.distanceTo(diningPos) < 4.2) {
          triggerFamilyAction('meal');
        }
      } else if (e.code === 'KeyF') {
        callbacksRef.current.onOpenPhone?.();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const aspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 600);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 64 : 52;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 1000, container.clientHeight || 600);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    // --- Billiard Physics State ---
    type BBall = {
      mesh: THREE.Mesh;
      x: number;
      z: number;
      vx: number;
      vz: number;
      pocketed: boolean;
      isCue: boolean;
    };
    const billiardBalls: BBall[] = [];
    const resetBilliardRack = () => {
      if (!billiardRefs) return;
      billiardBalls.length = 0;
      billiardBalls.push({
        mesh: billiardRefs.cueBall,
        x: -0.68,
        z: 0,
        vx: 0,
        vz: 0,
        pocketed: false,
        isCue: true,
      });
      billiardRefs.cueBall.visible = true;
      billiardRefs.cueBall.position.set(-0.68, 0.965, 0);

      let bi = 0;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col <= row; col++) {
          const mesh = billiardRefs.targetBalls[bi];
          if (mesh) {
            const bx = 0.45 + row * 0.078;
            const bz = (col - row * 0.5) * 0.082;
            mesh.visible = true;
            mesh.position.set(bx, 0.965, bz);
            billiardBalls.push({ mesh, x: bx, z: bz, vx: 0, vz: 0, pocketed: false, isCue: false });
          }
          bi++;
        }
      }
      setBilliardCanShoot(true);
    };
    resetBilliardRack();

    // --- Ping Pong Physics State ---
    const ppState = {
      bx: 0,
      bz: 0,
      vx: 1.75,
      vz: 0.45,
      paddle1Z: 0,
      paddle2Z: 0,
      rally: 0,
    };

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;
    let curVelX = 0;
    let curVelZ = 0;
    let swimFlagPrev = false;

    const minZWalk = hasPool ? -roomD / 2 - 13.5 : -roomD / 2 + 1.4;
    const prevPad = { interact: false, phone: false };

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.055);
      const elapsed = clock.elapsedTime;

      if (poolWaterMesh) {
        poolWaterMesh.position.y = 0.15 + Math.sin(elapsed * 2.4) * 0.015;
      }

      // --- Process Family Command Queue ---
      while (familyActionQueueRef.current.length > 0) {
        const cmd = familyActionQueueRef.current.shift()!;
        if (cmd.kind === 'player_sleep') {
          callbacksRef.current.onPlayerSleep?.();
          showToast('💤 نمت على سريرك الخاص! تمت استعادة لياقتك إلى 100%');
          soundFX.playChime();
        } else if (cmd.kind === 'meal') {
          if (spouseActor) {
            spouseActor.mode = 'meal';
            spouseActor.target.set(diningPos.x + 1.1, 0, diningPos.z + 1.15);
          }
          childActors.forEach((ch, idx) => {
            ch.mode = 'sit';
            ch.target.set(diningPos.x - 1.0 + (idx % 3) * 1.0, 0, diningPos.z - 1.05);
          });
          setStubbornChildId(null);
          callbacksRef.current.onFamilyActivity?.('meal');
          showToast('🍽️ اجتمعت العائلة حول طاولة الطعام! (+سعادة ومودة)');
          soundFX.playChime();
        } else if (cmd.kind === 'home_game') {
          childActors.forEach((ch, idx) => {
            ch.mode = 'play';
            ch.target.set(
              (hasGameRoom ? gameRoomPos.x : 0) + ((idx % 3) - 1) * 0.95,
              0,
              (hasGameRoom ? gameRoomPos.z : -0.5) + 0.65
            );
          });
          callbacksRef.current.onFamilyActivity?.('home_game');
          showToast('🎱🏓 لعبت مع أبنائك في غرفة الألعاب! (+سعادة ومعنويات)');
          soundFX.playChime();
        } else if (cmd.kind === 'call') {
          const ch = childActors.find((c) => c.id === cmd.childId) ?? childActors[0];
          if (ch) {
            if (ch.mode === 'grounded') {
              showToast(`🔒 ${ch.name} محبوس في غرفته حالياً ولا يستطيع الخروج!`);
            } else if (Math.random() < (ch.obedience < 60 ? 0.5 : 0.3)) {
              ch.mode = 'stubborn';
              ch.stubbornUntil = elapsed + 9;
              setStubbornChildId(ch.id);
              showToast(`😤 ${ch.name} عاند ورفض المجيء إليك! ("ما أبي أجي!")`);
            } else {
              ch.mode = 'called';
              ch.target.set(
                playerRig.root.position.x + 0.9,
                playerRig.root.position.y > 2.5 ? FLOOR2_Y : 0,
                playerRig.root.position.z + 0.5
              );
              showToast(`📣 ناديت ${ch.name} وهو قادم إليك الآن!`);
              soundFX.playChime();
            }
          }
        } else if (cmd.kind === 'ground') {
          const ch = childActors.find((c) => c.id === cmd.childId) ?? childActors[0];
          if (ch) {
            ch.mode = 'grounded';
            ch.obedience = Math.min(100, ch.obedience + 12);
            const targetRoom = ch.gender === 'boy' ? boysRoomPos : girlsRoomPos;
            ch.target.set(targetRoom.x, kidsBaseY, targetRoom.z + 0.25);
            setStubbornChildId((cur) => (cur === ch.id ? null : cur));
            setGroundedChildIds((prev) => (prev.includes(ch.id) ? prev : [...prev, ch.id]));
            callbacksRef.current.onFamilyActivity?.('discipline', ch.id);
            showToast(`🔒 حبست ${ch.name} في غرفته عقاباً له حتى يتأدب!`);
            soundFX.playChime();
          }
        } else if (cmd.kind === 'unground') {
          const ch = childActors.find((c) => c.id === cmd.childId) ?? childActors[0];
          if (ch) {
            ch.mode = 'roam';
            setGroundedChildIds((prev) => prev.filter((id) => id !== ch.id));
            showToast(`🔓 فككت الحبس عن ${ch.name} وسمحت له بالخروج من غرفته.`);
            soundFX.playChime();
          }
        } else if (cmd.kind === 'discipline') {
          const ch = childActors.find((c) => c.id === cmd.childId) ?? childActors[0];
          if (ch) {
            ch.mode = 'discipline';
            ch.stubbornUntil = elapsed + 1.5;
            ch.obedience = Math.min(100, ch.obedience + 10);
            const targetRoom = ch.gender === 'boy' ? boysRoomPos : girlsRoomPos;
            ch.target.set(targetRoom.x, kidsBaseY, targetRoom.z + 0.3);
            setStubbornChildId(null);
            callbacksRef.current.onFamilyActivity?.('discipline', ch.id);
            showToast(`⭐ وجّهت ${ch.name} بأسلوب تربوي، وارتفع انضباطه!`);
            soundFX.playChime();
          }
        } else if (cmd.kind === 'sit' || cmd.kind === 'play' || cmd.kind === 'sleep') {
          const targets =
            cmd.childId && cmd.kind !== 'sleep'
              ? childActors.filter((c) => c.id === cmd.childId)
              : childActors;
          const anyStubborn = targets.some((ch) => {
            if (ch.mode === 'grounded') {
              showToast(`🔒 ${ch.name} محبوس في غرفته حالياً!`);
              return true;
            }
            const refuseChance = ch.obedience < 60 ? 0.55 : 0.35;
            if (Math.random() < refuseChance) {
              ch.mode = 'stubborn';
              ch.stubbornUntil = elapsed + 9.0;
              setStubbornChildId(ch.id);
              showToast(`⚠️ ${ch.name} عاند ورفض تنفيذ الأمر! يمكنك تأديبه أو حبسه في غرفته.`);
              return true;
            }
            return false;
          });
          if (!anyStubborn) {
            let boySlot = 0;
            let girlSlot = 0;
            targets.forEach((ch, idx) => {
              if (cmd.kind === 'sit') {
                ch.mode = 'sit';
                ch.target.set(diningPos.x - 0.8 + (idx % 3) * 0.9, 0, diningPos.z + 1.05);
              } else if (cmd.kind === 'play') {
                ch.mode = 'play';
                ch.target.set(
                  (hasGameRoom ? gameRoomPos.x : 0) + ((idx % 3) - 1) * 1.0,
                  0,
                  (hasGameRoom ? gameRoomPos.z : -1.0) + 0.5
                );
              } else {
                ch.mode = 'sleep';
                if (ch.gender === 'boy') {
                  const slotX = -1.1 + (boySlot % 2) * 1.45;
                  const slotZ = boySlot < 2 ? -0.45 : 0.95;
                  boySlot++;
                  ch.target.set(boysRoomPos.x + slotX, kidsBaseY, boysRoomPos.z + slotZ);
                } else {
                  const slotX = -1.1 + (girlSlot % 2) * 1.45;
                  const slotZ = girlSlot < 2 ? -0.45 : 0.95;
                  girlSlot++;
                  ch.target.set(girlsRoomPos.x + slotX, kidsBaseY, girlsRoomPos.z + slotZ);
                }
              }
            });
            if (cmd.kind === 'sleep') {
              callbacksRef.current.onFamilyActivity?.('sleep', cmd.childId);
              showToast('🛏️ نام الأولاد في غرفتهم والبنات في غرفتهم بهدوء!');
            } else if (cmd.kind === 'sit') {
              showToast('🪑 جلس الأبناء في مكانهم بنظام.');
            } else {
              showToast('🎮 انطلق الأبناء للعب والمرح!');
            }
            soundFX.playChime();
          }
        }
      }

      // --- House Party Disco Lights & Celebration ---
      if (Date.now() < partyEndsAtRef.current) {
        const partyColors = ['#f472b6', '#38bdf8', '#facc15', '#a855f7', '#34d399'];
        const cIdx = Math.floor(elapsed * 4) % partyColors.length;
        warmCeiling.color.set(partyColors[cIdx]);
        warmCeiling.intensity = 38 + Math.sin(elapsed * 10) * 14;
        if (spouseActor) {
          spouseActor.rig.root.position.y = Math.abs(Math.sin(elapsed * 7)) * 0.28;
        }
      } else {
        warmCeiling.color.set('#fff3d6');
        warmCeiling.intensity = 32;
        if (spouseActor && spouseActor.rig.root.position.y > 0.01) {
          spouseActor.rig.root.position.y = 0;
        }
      }

      // --- Update Autonomous Spouse & Children Movement ---
      if (spouseActor) {
        const sDist = spouseActor.rig.root.position.distanceTo(spouseActor.target);
        if (sDist > 0.25) {
          _tempTarget.copy(spouseActor.target).sub(spouseActor.rig.root.position);
          _tempTarget.y = 0;
          _tempTarget.normalize();
          spouseActor.rig.root.position.addScaledVector(_tempTarget, dt * 2.4);
          spouseActor.rig.root.rotation.y = Math.atan2(_tempTarget.x, _tempTarget.z);
          animatePlayerRig(spouseActor.rig, 2.4, elapsed, 4);
        } else {
          animatePlayerRig(spouseActor.rig, 0, elapsed, 4);
        }
      }

      childActors.forEach((ch) => {
        if (carriedChildIdRef.current === ch.id) {
          const rot = playerRig.root.rotation.y;
          ch.rig.root.position.set(
            playerRig.root.position.x + Math.sin(rot) * 0.42,
            playerRig.root.position.y + 0.72,
            playerRig.root.position.z + Math.cos(rot) * 0.42
          );
          ch.rig.root.rotation.y = rot;
          animatePlayerRig(ch.rig, 0, elapsed, ch.animSeed);
          return;
        }
        if (ch.mode === 'grounded') {
          const ownRoom = ch.gender === 'boy' ? boysRoomPos : girlsRoomPos;
          ch.target.set(ownRoom.x, kidsBaseY, ownRoom.z + 0.25);
        }
        if (ch.mode === 'stubborn') {
          if (elapsed > ch.stubbornUntil) {
            ch.mode = 'roam';
          } else {
            ch.rig.root.rotation.y = Math.sin(elapsed * 8) * 0.35;
            animatePlayerRig(ch.rig, 0, elapsed, ch.animSeed);
            return;
          }
        }
        if (ch.mode === 'discipline' && elapsed > ch.stubbornUntil) {
          ch.mode = 'sleep';
        }
        if (ch.mode === 'called') {
          ch.target.set(
            playerRig.root.position.x + 0.85,
            playerRig.root.position.y > 2.5 ? FLOOR2_Y : 0,
            playerRig.root.position.z + 0.45
          );
        }

        const cDistXZ = Math.hypot(
          ch.target.x - ch.rig.root.position.x,
          ch.target.z - ch.rig.root.position.z
        );
        ch.rig.root.position.y = THREE.MathUtils.damp(ch.rig.root.position.y, ch.target.y, 7, dt);
        if (cDistXZ > 0.25) {
          _tempTarget.set(ch.target.x - ch.rig.root.position.x, 0, ch.target.z - ch.rig.root.position.z);
          _tempTarget.normalize();
          const spd = ch.mode === 'called' ? 3.5 : 2.1;
          ch.rig.root.position.addScaledVector(_tempTarget, dt * spd);
          ch.rig.root.rotation.y = Math.atan2(_tempTarget.x, _tempTarget.z);
          animatePlayerRig(ch.rig, spd, elapsed, ch.animSeed);
        } else {
          animatePlayerRig(ch.rig, 0, elapsed, ch.animSeed);
          if (ch.mode === 'roam') {
            ch.waitTimer -= dt;
            if (ch.waitTimer <= 0) {
              ch.waitTimer = 2.5 + Math.random() * 3.5;
              const ownRoom = ch.gender === 'boy' ? boysRoomPos : girlsRoomPos;
              const roamSpots = [
                new THREE.Vector3(-2.5, 0, 0.5),
                new THREE.Vector3(2.2, 0, -0.4),
                ownRoom.clone(),
                new THREE.Vector3(diningPos.x + 0.8, 0, diningPos.z),
              ];
              ch.target.copy(roamSpots[Math.floor(Math.random() * roamSpots.length)]);
            }
          }
        }
      });

      // --- Billiard Playable Physics ---
      if (miniGameRef.current.mode === 'billiard' && billiardRefs) {
        if (miniGameRef.current.resetRackRequest) {
          miniGameRef.current.resetRackRequest = false;
          resetBilliardRack();
        }
        const cue = billiardBalls[0];
        if (miniGameRef.current.shootRequest && cue && !cue.pocketed) {
          miniGameRef.current.shootRequest = false;
          const allStopped = billiardBalls.every((b) => Math.hypot(b.vx, b.vz) < 0.04);
          if (allStopped) {
            const pwr = THREE.MathUtils.clamp(miniGameRef.current.billiardPower, 0.2, 1.0);
            const ang = miniGameRef.current.billiardAimRad;
            cue.vx = Math.cos(ang) * (1.2 + pwr * 2.5);
            cue.vz = Math.sin(ang) * (1.2 + pwr * 2.5);
            setBilliardCanShoot(false);
            soundFX.playKick();
          }
        }

        let anyMoving = false;
        const r = 0.036;
        for (let i = 0; i < billiardBalls.length; i++) {
          const b = billiardBalls[i];
          if (b.pocketed) continue;
          b.x += b.vx * dt;
          b.z += b.vz * dt;
          b.vx *= Math.pow(0.42, dt);
          b.vz *= Math.pow(0.42, dt);
          if (Math.hypot(b.vx, b.vz) < 0.025) {
            b.vx = 0;
            b.vz = 0;
          } else {
            anyMoving = true;
          }
          // Cushion bounce
          if (b.x < -1.23) {
            b.x = -1.23;
            b.vx = Math.abs(b.vx) * 0.88;
          } else if (b.x > 1.23) {
            b.x = 1.23;
            b.vx = -Math.abs(b.vx) * 0.88;
          }
          if (b.z < -0.58) {
            b.z = -0.58;
            b.vz = Math.abs(b.vz) * 0.88;
          } else if (b.z > 0.58) {
            b.z = 0.58;
            b.vz = -Math.abs(b.vz) * 0.88;
          }

          // Pocket detection
          for (const [px, pz] of BILLIARD_POCKETS) {
            if (Math.hypot(b.x - px, b.z - pz) < 0.088) {
              if (b.isCue) {
                b.x = -0.68;
                b.z = 0;
                b.vx = 0;
                b.vz = 0;
              } else {
                b.pocketed = true;
                b.mesh.visible = false;
                b.vx = 0;
                b.vz = 0;
                setBilliardScore((s) => s + 1);
                callbacksRef.current.onBilliardOrArcadeReward?.(3, 2);
                soundFX.playChime();
                showToast('🎱 كرة في الجيب! +3 خبرة OVR و +2 معنويات');
              }
              break;
            }
          }
          b.mesh.position.set(b.x, 0.965, b.z);
        }

        // Elastic ball-to-ball collisions
        for (let i = 0; i < billiardBalls.length; i++) {
          const a = billiardBalls[i];
          if (a.pocketed) continue;
          for (let j = i + 1; j < billiardBalls.length; j++) {
            const b = billiardBalls[j];
            if (b.pocketed) continue;
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const dist = Math.hypot(dx, dz);
            const minD = r * 2;
            if (dist > 0.0001 && dist < minD) {
              const nx = dx / dist;
              const nz = dz / dist;
              const overlap = (minD - dist) * 0.5;
              a.x -= nx * overlap;
              a.z -= nz * overlap;
              b.x += nx * overlap;
              b.z += nz * overlap;
              const dvx = a.vx - b.vx;
              const dvz = a.vz - b.vz;
              const dot = dvx * nx + dvz * nz;
              if (dot > 0) {
                a.vx -= dot * nx * 0.95;
                a.vz -= dot * nz * 0.95;
                b.vx += dot * nx * 0.95;
                b.vz += dot * nz * 0.95;
              }
            }
          }
        }

        if (!anyMoving && cue) {
          setBilliardCanShoot(true);
          const ang = miniGameRef.current.billiardAimRad;
          billiardRefs.cueStick.visible = true;
          billiardRefs.aimGuide.visible = true;
          const stickDist = 0.78 + miniGameRef.current.billiardPower * 0.18;
          billiardRefs.cueStick.position.set(
            cue.x - Math.cos(ang) * stickDist,
            0.97,
            cue.z - Math.sin(ang) * stickDist
          );
          billiardRefs.cueStick.rotation.set(0, -ang, Math.PI / 2);

          const guidePos = billiardRefs.aimGuide.geometry.getAttribute('position') as THREE.BufferAttribute;
          guidePos.setXYZ(0, cue.x, 0.965, cue.z);
          guidePos.setXYZ(1, cue.x + Math.cos(ang) * 0.9, 0.965, cue.z + Math.sin(ang) * 0.9);
          guidePos.needsUpdate = true;
        } else {
          billiardRefs.cueStick.visible = false;
          billiardRefs.aimGuide.visible = false;
        }

        // Camera overhead-angled view over Billiard Table
        camera.position.x = THREE.MathUtils.damp(camera.position.x, billiardWorldPos.x - 1.9, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.75, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, billiardWorldPos.z + 1.45, 5, dt);
        camera.lookAt(billiardWorldPos.x, 0.95, billiardWorldPos.z);

        renderer.render(scene, camera);
        if (isSoftwareGl) frameId = afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      // --- Ping Pong Playable Physics ---
      if (miniGameRef.current.mode === 'pingpong' && pingPongRefs) {
        let pSteer = miniGameRef.current.pingPaddleTargetZ;
        if (keys['KeyA'] || keys['ArrowLeft']) pSteer -= 0.025;
        if (keys['KeyD'] || keys['ArrowRight']) pSteer += 0.025;
        ppState.paddle1Z = THREE.MathUtils.clamp(
          Math.abs(pSteer) > 0.001 ? pSteer : ppState.paddle1Z,
          -0.58,
          0.58
        );
        if (keys['KeyA'] || keys['ArrowLeft'] || keys['KeyD'] || keys['ArrowRight']) {
          ppState.paddle1Z = THREE.MathUtils.clamp(
            ppState.paddle1Z + ((keys['KeyD'] || keys['ArrowRight'] ? 1 : -1) * dt * 1.4),
            -0.58,
            0.58
          );
        } else {
          ppState.paddle1Z = THREE.MathUtils.damp(
            ppState.paddle1Z,
            miniGameRef.current.pingPaddleTargetZ,
            10,
            dt
          );
        }

        ppState.paddle2Z = THREE.MathUtils.damp(ppState.paddle2Z, ppState.bz * 0.88, 5.5, dt);
        ppState.bx += ppState.vx * dt;
        ppState.bz += ppState.vz * dt;

        if (ppState.bz < -0.66) {
          ppState.bz = -0.66;
          ppState.vz = Math.abs(ppState.vz);
        } else if (ppState.bz > 0.66) {
          ppState.bz = 0.66;
          ppState.vz = -Math.abs(ppState.vz);
        }

        // Player Paddle 1 collision at x <= -1.04
        if (ppState.bx <= -1.02 && ppState.vx < 0) {
          if (Math.abs(ppState.bz - ppState.paddle1Z) < 0.24) {
            ppState.vx = Math.min(3.3, Math.abs(ppState.vx) + 0.14);
            ppState.vz = (ppState.bz - ppState.paddle1Z) * 2.8 + (Math.random() - 0.5) * 0.35;
            ppState.rally += 1;
            setPingPongRally(ppState.rally);
            setPingPongBest((b) => Math.max(b, ppState.rally));
            soundFX.playKick();
            if (ppState.rally % 5 === 0) {
              callbacksRef.current.onBilliardOrArcadeReward?.(4, 3);
              showToast(`🏓 سلسلة رائعة (${ppState.rally})! +4 خبرة OVR و +3 معنويات`);
            }
          } else if (ppState.bx < -1.32) {
            ppState.bx = 0;
            ppState.bz = 0;
            ppState.vx = 1.7;
            ppState.vz = 0.35;
            ppState.rally = 0;
            setPingPongRally(0);
          }
        }

        // AI Paddle 2 collision at x >= 1.02
        if (ppState.bx >= 1.02 && ppState.vx > 0) {
          if (Math.abs(ppState.bz - ppState.paddle2Z) < 0.28) {
            ppState.vx = -Math.min(3.3, Math.abs(ppState.vx) + 0.08);
            ppState.vz = (ppState.bz - ppState.paddle2Z) * 2.1;
            soundFX.playKick();
          } else if (ppState.bx > 1.32) {
            ppState.bx = 0;
            ppState.bz = 0;
            ppState.vx = -1.7;
            ppState.vz = -0.35;
          }
        }

        const arcY = 0.85 + Math.abs(Math.cos((ppState.bx / 1.1) * Math.PI * 0.5)) * 0.18;
        pingPongRefs.pingBall.position.set(ppState.bx, arcY, ppState.bz);
        pingPongRefs.paddle1.position.z = ppState.paddle1Z;
        pingPongRefs.paddle2.position.z = ppState.paddle2Z;

        camera.position.x = THREE.MathUtils.damp(camera.position.x, pingPongWorldPos.x, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.35, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, pingPongWorldPos.z + 2.55, 5, dt);
        camera.lookAt(pingPongWorldPos.x, 0.9, pingPongWorldPos.z);

        renderer.render(scene, camera);
        if (isSoftwareGl) frameId = afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      // --- Regular Free-Roam Controls ---
      const gpNow = readGamepadSnapshot();
      if (gpNow.connected) {
        if (gpNow.pass && !prevPad.interact && playerRig.root.position.distanceTo(tvConsole.position) < 4.5) {
          setTvOpen((v) => !v);
          soundFX.playChime();
        }
        if (gpNow.through && !prevPad.phone) {
          callbacksRef.current.onOpenPhone?.();
        }
      }
      prevPad.interact = gpNow.pass;
      prevPad.phone = gpNow.through;

      let mx = moveRef.current.x + gpNow.moveX;
      let mz = moveRef.current.z + gpNow.moveZ;
      if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
      if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) mz += 1;

      if (Math.abs(mx) > 0.08 || Math.abs(mz) > 0.08) {
        _moveVec.set(mx, 0, mz);
        if (_moveVec.length() > 1) _moveVec.normalize();
        const targetSpeed = swimFlagPrev ? 3.9 : 5.4;
        curVelX = THREE.MathUtils.damp(curVelX, _moveVec.x * targetSpeed, 12, dt);
        curVelZ = THREE.MathUtils.damp(curVelZ, _moveVec.z * targetSpeed, 12, dt);
        if (moveRef.current.preset !== 'free') setRoomPreset('free');
      } else {
        curVelX = THREE.MathUtils.damp(curVelX, 0, 14, dt);
        curVelZ = THREE.MathUtils.damp(curVelZ, 0, 14, dt);
      }

      const speed = Math.hypot(curVelX, curVelZ);
      if (speed > 0.06) {
        let nextX = playerRig.root.position.x + curVelX * dt;
        let nextZ = playerRig.root.position.z + curVelZ * dt;
        const backBoundary = -roomD / 2;

        if (hasPool) {
          const onDeck = nextZ < backBoundary - 0.45;
          if (onDeck) {
            nextX = THREE.MathUtils.clamp(nextX, -9.8, 9.8);
          } else {
            nextX = THREE.MathUtils.clamp(nextX, -roomW / 2 + 1.4, roomW / 2 - 1.2);
          }
          // Wall doorway collision check at backWall
          const tryingThroughWall =
            (playerRig.root.position.z >= backBoundary && nextZ < backBoundary + 0.35) ||
            (playerRig.root.position.z <= backBoundary && nextZ > backBoundary - 0.35);
          if (tryingThroughWall && Math.abs(nextX) > 1.85) {
            nextZ = playerRig.root.position.z;
          }
        } else {
          nextX = THREE.MathUtils.clamp(nextX, -roomW / 2 + 1.6, roomW / 2 - 1.2);
        }

        playerRig.root.position.x = nextX;
        playerRig.root.position.z = THREE.MathUtils.clamp(nextZ, minZWalk, roomD / 2 - 1.1);

        const targetYaw = Math.atan2(curVelX, curVelZ);
        let diff = targetYaw - playerRig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerRig.root.rotation.y += diff * Math.min(1, dt * 12);
      }

      const floorBaseY = isMultiFloor && moveRef.current.floor === 2 ? FLOOR2_Y : 0;

      // --- Real Swimming State in Enlarged Pool ---
      const inWater =
        hasPool &&
        floorBaseY < 1 &&
        Math.abs(playerRig.root.position.x - poolCenter.x) < 6.8 &&
        Math.abs(playerRig.root.position.z - poolCenter.z) < 3.45;

      if (inWater !== swimFlagPrev) {
        swimFlagPrev = inWater;
        setIsSwimmingUi(inWater);
        if (inWater) soundFX.playWaterSplash();
      }
      if (inWater && speed > 0.8) {
        soundFX.playWaterSplash();
      } else if (!inWater && speed > 1.4) {
        soundFX.playFootstep();
      }

      playerRig.root.position.y = THREE.MathUtils.damp(
        playerRig.root.position.y,
        inWater ? -0.45 : floorBaseY,
        8,
        dt
      );
      playerRig.root.rotation.x = THREE.MathUtils.damp(
        playerRig.root.rotation.x,
        inWater ? 1.22 : 0,
        8,
        dt
      );

      if (inWater) {
        const swimPhase = elapsed * (speed > 0.3 ? 7.5 : 3.2);
        playerRig.leftArm.rotation.x = -Math.PI * 0.65 + Math.sin(swimPhase) * 0.9;
        playerRig.rightArm.rotation.x = -Math.PI * 0.65 - Math.sin(swimPhase) * 0.9;
        playerRig.leftLeg.rotation.x = Math.sin(swimPhase * 1.4) * 0.45;
        playerRig.rightLeg.rotation.x = -Math.sin(swimPhase * 1.4) * 0.45;
        if (swimRippleMesh) {
          swimRippleMesh.visible = true;
          swimRippleMesh.position.set(playerRig.root.position.x, 0.165, playerRig.root.position.z);
          const s = 0.85 + Math.sin(elapsed * 4.5) * 0.28;
          swimRippleMesh.scale.set(s, s, 1);
        }
      } else {
        if (swimRippleMesh) swimRippleMesh.visible = false;
        animatePlayerRig(playerRig, speed, elapsed, 0);
      }

      // Spawn & animate invited friends / teammates / coach inside House living room
      const houseGuestSpots: [number, number][] = [
        [-2.4, 2.2],
        [2.4, 2.2],
        [-3.2, 0.4],
        [3.2, 0.4],
        [0, 3.6],
        [-1.4, -1.0],
        [1.4, -1.0],
      ];
      // Sync own position & render live online house occupants (host & guests)
      playerPosSyncRef.current = {
        x: playerRig.root.position.x,
        y: playerRig.root.position.y,
        z: playerRig.root.position.z,
        rotY: playerRig.root.rotation.y,
      };
      const occRigHost = scene as THREE.Scene & { __onlineOccupantRigs?: Map<string, PlayerRig> };
      if (!occRigHost.__onlineOccupantRigs) occRigHost.__onlineOccupantRigs = new Map();
      const occList = houseOccupantsRef.current;
      const occIds = new Set(occList.map((o) => o.accountId));
      for (const [oid, orig] of occRigHost.__onlineOccupantRigs.entries()) {
        if (!occIds.has(oid)) {
          scene.remove(orig.root);
          occRigHost.__onlineOccupantRigs.delete(oid);
        }
      }
      occList.forEach((occ, idx) => {
        let orig = occRigHost.__onlineOccupantRigs!.get(occ.accountId);
        if (!orig) {
          const oClub = getClubById(occ.clubId);
          orig = createPlayerModel({
            appearance: (occ.appearance as CareerState['profile']['appearance']) ?? curCareer.profile.appearance,
            primaryColor: oClub.primaryColor,
            secondaryColor: oClub.secondaryColor,
            jerseyNumber: occ.jerseyNumber || 10,
            heightCm: 178,
            maxAniso,
          });
          orig.root.position.set(occ.x, occ.y, occ.z);
          scene.add(orig.root);
          occRigHost.__onlineOccupantRigs!.set(occ.accountId, orig);
        }
        const distOcc = Math.hypot(occ.x - orig.root.position.x, occ.z - orig.root.position.z);
        orig.root.position.x = THREE.MathUtils.damp(orig.root.position.x, occ.x, 9, dt);
        orig.root.position.y = THREE.MathUtils.damp(orig.root.position.y, occ.y, 9, dt);
        orig.root.position.z = THREE.MathUtils.damp(orig.root.position.z, occ.z, 9, dt);
        orig.root.rotation.y = occ.rotY;
        animatePlayerRig(orig, distOcc > 0.08 ? 2.4 : 0, elapsed, idx + 8);
      });

      const hostRigMap = (scene as THREE.Scene & { __houseGuestRigs?: Map<string, PlayerRig> });
      if (!hostRigMap.__houseGuestRigs) hostRigMap.__houseGuestRigs = new Map();
      invitedGuestsRef.current.forEach((g, idx) => {
        let rig = hostRigMap.__houseGuestRigs!.get(g.id);
        if (!rig) {
          rig = createPlayerModel({
            appearance: {
              skinTone: g.skinTone,
              hairStyle: 'short',
              hairColor: g.hairColor,
              facialHair: g.category === 'coach' ? 'beard' : 'none',
              bootColor: '#0f172a',
            },
            primaryColor: g.primaryColor,
            secondaryColor: g.secondaryColor,
            jerseyNumber: g.jerseyNumber,
            heightCm: 178,
            maxAniso: renderer.capabilities.getMaxAnisotropy(),
            highlightRingColor: g.category === 'coach' ? '#facc15' : '#38bdf8',
          });
          const [gx, gz] = houseGuestSpots[idx % houseGuestSpots.length];
          rig.root.position.set(gx, 0, gz);
          rig.root.rotation.y = Math.atan2(-gx, -gz);
          scene.add(rig.root);
          hostRigMap.__houseGuestRigs!.set(g.id, rig);
        }
        animatePlayerRig(rig, 0.2, elapsed + idx, 0);
      });

      // Proximity hints
      const distPhone = playerRig.root.position.distanceTo(phoneGroup.position);
      const distTv = playerRig.root.position.distanceTo(tvConsole.position);
      const distTrophies = playerRig.root.position.distanceTo(trophyRoomGroup.position);
      const distBed = !isVisitor && isStandalone ? playerRig.root.position.distanceTo(bedroomPos) : 999;
      const distElev = isMultiFloor
        ? Math.hypot(playerRig.root.position.x - elevatorPos.x, playerRig.root.position.z - elevatorPos.z)
        : 999;
      const distBilliard = hasGameRoom ? playerRig.root.position.distanceTo(billiardWorldPos) : 999;
      const distPingPong = hasGameRoom ? playerRig.root.position.distanceTo(pingPongWorldPos) : 999;
      const distGameRoom = hasGameRoom ? playerRig.root.position.distanceTo(gameRoomPos) : 999;
      const distDining = !isVisitor ? playerRig.root.position.distanceTo(diningPos) : 999;
      const distBoysRoom = !isVisitor && hasKidsCorner ? playerRig.root.position.distanceTo(boysRoomPos) : 999;
      const distGirlsRoom = !isVisitor && hasKidsCorner ? playerRig.root.position.distanceTo(girlsRoomPos) : 999;
      const distPool = hasPool ? playerRig.root.position.distanceTo(poolCenter) : 999;

      if (isMultiFloor && distElev < 2.6) setNearZone('elevator');
      else if (!isVisitor && distBed < 3.4 && floorBaseY < 1) setNearZone('bed');
      else if (!isVisitor && distPhone < 2.4 && floorBaseY < 1) setNearZone('phone');
      else if (distTv < 4.5 && floorBaseY < 1) setNearZone('tv');
      else if (distTrophies < 4.2 && floorBaseY < 1) setNearZone('trophies');
      else if (distBilliard < 3.4 && floorBaseY < 1) setNearZone('billiard');
      else if (distPingPong < 3.4 && floorBaseY < 1) setNearZone('pingpong');
      else if (distGameRoom < 4.5 && floorBaseY < 1) setNearZone('gameroom');
      else if (distDining < 3.5 && floorBaseY < 1) setNearZone('dining');
      else if (distBoysRoom < 3.2) setNearZone('boysroom');
      else if (distGirlsRoom < 3.2) setNearZone('girlsroom');
      else if (distPool < 8.5 && floorBaseY < 1) setNearZone('pool');
      else setNearZone('none');

      const p = moveRef.current.preset;
      if (p === 'tv') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, tvPosX, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.2, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, 1.5, 4, dt);
        camera.lookAt(tvPosX, 2.2, -roomD / 2);
      } else if (p === 'trophies') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, wingX + 3.9, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.2, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, -0.35, 4.5, dt);
        camera.lookAt(wingX - 0.3, 1.75, -0.4);
      } else if (p === 'bedroom' && isStandalone) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, bedroomPos.x + 2.8, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.6, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, bedroomPos.z + 3.8, 4, dt);
        camera.lookAt(bedroomPos.x, 0.9, bedroomPos.z);
      } else if (p === 'dining') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, diningPos.x + 3.2, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.7, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, diningPos.z + 3.4, 4, dt);
        camera.lookAt(diningPos.x, 0.85, diningPos.z);
      } else if (p === 'boysroom' && hasKidsCorner) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, boysRoomPos.x + 2.8, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, boysRoomPos.y + 2.7, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, boysRoomPos.z + 3.0, 4, dt);
        camera.lookAt(boysRoomPos.x, boysRoomPos.y + 0.6, boysRoomPos.z);
      } else if (p === 'girlsroom' && hasKidsCorner) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, girlsRoomPos.x - 2.8, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, girlsRoomPos.y + 2.7, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, girlsRoomPos.z + 3.0, 4, dt);
        camera.lookAt(girlsRoomPos.x, girlsRoomPos.y + 0.6, girlsRoomPos.z);
      } else if (p === 'kidsroom' && hasKidsCorner) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, kidsRoomPos.x - 3.0, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, kidsRoomPos.y + 2.6, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, kidsRoomPos.z + 3.2, 4, dt);
        camera.lookAt(kidsRoomPos.x, kidsRoomPos.y + 0.6, kidsRoomPos.z);
      } else if (p === 'gameroom' && hasGameRoom) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, gameRoomPos.x - 3.6, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 3.0, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, gameRoomPos.z + 3.8, 4, dt);
        camera.lookAt(gameRoomPos.x - 0.3, 0.9, gameRoomPos.z);
      } else if (p === 'pool' && hasPool) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, 5.2, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.8, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, poolCenter.z + 8.5, 4, dt);
        camera.lookAt(poolCenter.x, 0.4, poolCenter.z);
      } else if (p === 'garage') {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, 3.8, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 2.3, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, roomD / 2 + 0.5, 4, dt);
        camera.lookAt(0, 0.8, roomD / 2 + 4.4);
      } else {
        const hDist = Math.cos(camPitch) * camDist;
        const vDist = Math.sin(camPitch) * camDist;
        const targetX = playerRig.root.position.x + Math.sin(camYaw) * hDist;
        const targetY = floorBaseY + 1.35 + vDist;
        const targetZ = playerRig.root.position.z + Math.cos(camYaw) * hDist;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 8, dt);
        camera.lookAt(playerRig.root.position.x, floorBaseY + 1.15, playerRig.root.position.z);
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
      hCanvasEl.removeEventListener('pointerdown', onHPointerDown);
      window.removeEventListener('pointermove', onHPointerMove);
      window.removeEventListener('pointerup', onHPointerUp);
      window.removeEventListener('pointercancel', onHPointerUp);
      hCanvasEl.removeEventListener('wheel', onHWheel);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [
    ownHouse.id,
    effectiveTier,
    isStandalone,
    hasGameRoom,
    hasPool,
    isVisitor,
    displayCarColor,
    displayCarAccent,
    visitorConfig?.ownerName,
    visitorConfig?.clubId,
    visitorConfig?.jerseyNumber,
    curCareerRefresherKey(career),
  ]);

  const club = getClubById(visitorConfig ? visitorConfig.clubId : career.contract.clubId);
  const ownerDisplay = visitorConfig ? visitorConfig.ownerName : career.profile.fullName;
  const jerseyNum = visitorConfig ? visitorConfig.jerseyNumber : career.contract.jerseyNumber;
  const sortedTable = [...career.standings].sort((a, b) => b.points - a.points);
  const youthChildren = career.family.children.filter((c) => c.age >= 6);
  const representedClubs = (
    !isVisitor && career.careerClubIds && career.careerClubIds.length > 0
      ? career.careerClubIds
      : [club.id]
  ).map((id) => getClubById(id));
  const selectedChild =
    career.family.children.find((c) => c.id === selectedChildId) ?? career.family.children[0] ?? null;

  return (
    <div className="relative w-full h-screen bg-[#0c121e] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full cursor-pointer" />

      <button
        type="button"
        onClick={() => setHudCollapsed((v) => !v)}
        className="pointer-events-auto fixed top-2.5 left-2.5 z-40 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 hover:bg-slate-800 border border-slate-600/70 text-[11px] font-extrabold text-slate-200 shadow-lg backdrop-blur-sm"
      >
        {hudCollapsed ? '👁️ إظهار الأزرار' : '👁️ إخفاء الأزرار'}
      </button>

      {/* Top Info Bar */}
      {!hudCollapsed && (
      <div className="absolute top-10 sm:top-12 inset-x-2.5 sm:inset-x-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-[#0b1320]/95 border border-slate-700 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 space-y-1">
          <div className="text-[11px] sm:text-xs text-emerald-400 font-semibold">
            {isVisitor
              ? `زيارة منزل اللاعب: ${visitorConfig?.ownerName}`
              : isStandalone
                ? 'منزلك المستقل ثلاثي الأبعاد'
                : 'سكنك الأولي ثلاثي الأبعاد'}
          </div>
          <div className="text-sm sm:text-base font-bold text-white truncate">{effectiveHouseName}</div>
          <div className="text-[11px] sm:text-xs text-slate-400 truncate">
            {hasPool
              ? 'يضم مسبح مفتوح + غرفة ألعاب قابلة للعب + غرف العائلة'
              : hasGameRoom
                ? 'يضم غرفة ألعاب + غرفة نوم مستقلة'
                : 'مسكن أولي'}
            {displayCarName ? ` · السيارة: ${displayCarName}` : ''}
          </div>
          {isVisitor && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-bold text-amber-300 font-mono-num">
                ⭐ {remoteRating.toFixed(1)} · ❤️ {remoteLikes} إعجاب
              </span>
              {visitorConfig?.ownerAccountId && onRateRemoteHouse && (
                <>
                  <button
                    type="button"
                    disabled={likedLocal}
                    onClick={async () => {
                      if (!visitorConfig.ownerAccountId) return;
                      const res = await onRateRemoteHouse(visitorConfig.ownerAccountId, 'like');
                      setLikedLocal(true);
                      if (res) {
                        setRemoteLikes(res.likesCount);
                        setRemoteRating(res.ratingAvg);
                      } else {
                        setRemoteLikes((v) => v + 1);
                      }
                      showToast('❤️ أعجبت بمنزل النجم!');
                    }}
                    className="px-2 py-0.5 rounded bg-rose-600/80 disabled:bg-slate-800 text-white text-[10px] font-bold"
                  >
                    {likedLocal ? 'تم الإعجاب ✓' : '❤️ إعجاب'}
                  </button>
                  {[3, 4, 5].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        if (!visitorConfig.ownerAccountId) return;
                        const res = await onRateRemoteHouse(
                          visitorConfig.ownerAccountId,
                          'rate',
                          st
                        );
                        if (res) {
                          setRemoteLikes(res.likesCount);
                          setRemoteRating(res.ratingAvg);
                        }
                        showToast(`⭐ قيّمت المنزل بـ ${st} نجوم!`);
                      }}
                      className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-500/50 text-amber-200 text-[10px] font-bold"
                    >
                      {st}★
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          <DeviceSwitcherCompact compact />
          {isMultiFloor && (
            <button
              type="button"
              onClick={() => {
                const next: 1 | 2 = activeFloor === 1 ? 2 : 1;
                setActiveFloor(next);
                setRoomPreset('free');
                soundFX.playChime();
                showToast(next === 2 ? '🛗 الطابق الثاني (أجنحة النوم العائلية)' : '🛗 الطابق الأرضي');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-600/90 hover:bg-amber-500 text-white text-xs font-bold whitespace-nowrap"
            >
              {activeFloor === 1 ? '🛗 اصعد للطابق 2' : '🛗 انزل للطابق 1'}
            </button>
          )}
          {!isVisitor && isStandalone && (onPlayerSleep || onUpdateCareer) && (
            <button
              type="button"
              onClick={() => {
                setActiveFloor(1);
                setRoomPreset('bedroom');
                setSleepStage('lying');
                window.setTimeout(() => {
                  setSleepStage('blackout');
                  window.setTimeout(() => {
                    setSleepStage('none');
                    if (onUpdateCareer) {
                      const isLate = Math.random() < 0.35;
                      onUpdateCareer((prev) => sleepWithQuality(prev, isLate));
                    } else {
                      onPlayerSleep?.();
                    }
                    soundFX.playChime();
                  }, 1700);
                }, 1500);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold whitespace-nowrap"
            >
              🛏️ نوم / راحة
            </button>
          )}
          {!isVisitor && onUpdateCareer && (
            <button
              type="button"
              onClick={() => setClosetOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-pink-600/85 hover:bg-pink-500 text-white text-xs font-bold whitespace-nowrap"
            >
              👔 فتح الدولاب
            </button>
          )}
          {!isVisitor && (career.electronicsOwned ?? []).includes('gaming_pc') && (
            <button
              type="button"
              onClick={() => setPcOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-sky-600/85 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap"
            >
              💻 تشغيل البيسي
            </button>
          )}
          {!isVisitor && onUpdateCareer && (
            <button
              type="button"
              onClick={() => setFurnitureEditOpen((v) => !v)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                furnitureEditOpen ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              🪑 ترتيب الأثاث ({(career.houseFurniture ?? []).length})
            </button>
          )}
          {!isVisitor && onOpenPhone && (
            <button
              onClick={onOpenPhone}
              className="min-h-[38px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              الجوال ({career.agentMessages.filter((m) => !m.read).length})
            </button>
          )}
          <button
            onClick={onExit}
            className="min-h-[38px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#0b1320]/95 border border-slate-700 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
          >
            {isVisitor ? 'العودة للساحة 3D' : 'عودة للمسيرة'}
          </button>
        </div>
      </div>
      )}

      {/* Swimming Badge / Proximity Hint / Action Toast */}
      {(gameRoomToast || isSwimmingUi || (nearZone !== 'none' && !tvOpen && !trophyInspectorOpen && activeMiniGame === 'none')) && (
        <div className="pointer-events-none absolute top-32 sm:top-24 left-1/2 -translate-x-1/2 w-[92vw] max-w-md text-center px-4 py-2 rounded-xl bg-[#0b1320]/95 border border-emerald-500/50 text-[11px] sm:text-xs font-bold text-emerald-300">
          {gameRoomToast ??
            (isSwimmingUi
              ? '🏊 تسبح الآن في المسبح الخاص! استمتع بحرية الحركة داخل المياه'
              : nearZone === 'elevator'
                ? '🛗 المصعد الكهربائي 3D — اضغط [E] أو انقر للانتقال بين الطابقين'
                : nearZone === 'bed'
                  ? '🛏️ سريرك الرئيسي — اضغط [E] أو انقر السرير للنوم واستعادة اللياقة 100%'
                  : nearZone === 'boysroom'
                    ? '👦 غرفة الأولاد المستقلة — انقر للراحة أو تنويم الأولاد'
                    : nearZone === 'girlsroom'
                      ? '👧 غرفة البنات المستقلة — انقر للراحة أو تنويم البنات'
                      : nearZone === 'tv'
                        ? 'أنت أمام التلفاز الذكي — اضغط [E] أو انقر الشاشة لمشاهدة التحليلات'
                        : nearZone === 'phone'
                          ? 'الهاتف الجوال على الطاولة — اضغط [F] أو انقر الهاتف لفتح تطبيقاتك'
                          : nearZone === 'billiard'
                            ? '🎱 طاولة البلياردو الاحترافية — اضغط [E] أو انقر الطاولة لبدء اللعب!'
                            : nearZone === 'pingpong'
                              ? '🏓 طاولة تنس الطاولة — اضغط [E] أو انقر الطاولة لبدء التحدي!'
                              : nearZone === 'gameroom'
                                ? 'غرفة الألعاب — انقر البلياردو أو تنس الطاولة أو اختر من الشريط بالأسفل'
                                : nearZone === 'dining'
                                  ? '🍽️ طاولة الطعام العائلية — اضغط [E] لتجمع العائلة للأكل'
                                  : nearZone === 'kidsroom'
                                    ? '🛏️ غرف الأبناء — انقر السرير أو استخدم أزرار العائلة لتنويم الأبناء'
                                    : nearZone === 'pool'
                                      ? '🏊 المسبح الخارجي الخاص — امشِ نحو الماء للسباحة فوراً!'
                                      : 'أنت في غرفة الجوائز 3D — اضغط [E] أو انقر الخزانة لاستعراض الكؤوس')}
        </div>
      )}

      {/* Playable Billiards Mini-Game Controls HUD */}
      {activeMiniGame === 'billiard' && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-lg bg-[#0b1320]/95 border-2 border-emerald-500/60 rounded-2xl p-3.5 space-y-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-emerald-300">🎱 البلياردو التفاعلي 3D</div>
              <div className="text-[11px] text-slate-400">
                الكرات المُسجلة: <strong className="text-amber-300 font-mono-num">{billiardScore}</strong>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => (miniGameRef.current.resetRackRequest = true)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                إعادة الرص
              </button>
              <button
                type="button"
                onClick={() => setActiveMiniGame('none')}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                خروج
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <div className="flex justify-between text-slate-300">
                <span>زاوية التصويب</span>
                <span className="font-mono-num text-amber-300">{billiardAimDeg}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={billiardAimDeg}
                onChange={(e) => setBilliardAimDeg(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-slate-300">
                <span>قوة الضربة</span>
                <span className="font-mono-num text-sky-300">{billiardPower}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={billiardPower}
                onChange={(e) => setBilliardPower(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={!billiardCanShoot}
            onClick={() => (miniGameRef.current.shootRequest = true)}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-sm"
          >
            {billiardCanShoot ? '🎱 اضرب الكرة (Space)' : 'الكرات تتحرك...'}
          </button>
        </div>
      )}

      {/* Playable Ping-Pong Mini-Game Controls HUD */}
      {activeMiniGame === 'pingpong' && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[94vw] max-w-md bg-[#0b1320]/95 border-2 border-sky-500/60 rounded-2xl p-3.5 space-y-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-sky-300">🏓 تنس الطاولة التفاعلي 3D</div>
              <div className="text-[11px] text-slate-300 font-mono-num">
                السلسلة الحالية: <strong className="text-emerald-300">{pingPongRally}</strong> · أفضل سلسلة:{' '}
                <strong className="text-amber-300">{pingPongBest}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveMiniGame('none')}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              خروج
            </button>
          </div>
          <label className="block space-y-1 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>حرّك المضرب (أو بالأسهم ← → / A D)</span>
            </div>
            <input
              type="range"
              min={-0.58}
              max={0.58}
              step={0.02}
              value={pingPaddleSlider}
              onChange={(e) => setPingPaddleSlider(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
          </label>
        </div>
      )}

      {/* Interactive Family Control Panel in House3D (for Married Players) */}
      {!hudCollapsed &&
        !isVisitor &&
        career.family.maritalStatus === 'married' &&
        !tvOpen &&
        !trophyInspectorOpen &&
        activeMiniGame === 'none' && (
          <div className="absolute top-28 right-2.5 sm:right-4 bg-[#0b1320]/95 border border-rose-500/40 rounded-xl p-2.5 sm:p-3 max-w-[270px] space-y-2 z-20">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold text-rose-300">
                👨‍👩‍👧‍👦 تفاعلات العائلة ({career.family.spouseName})
              </div>
              <span className="text-[10px] font-mono-num text-emerald-300">
                سعادة {career.family.happiness}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActiveFloor(1);
                  setRoomPreset('dining');
                  triggerFamilyAction('meal');
                }}
                className="px-2 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[10px] font-bold hover:bg-amber-500/30"
              >
                🍽️ جلوس للأكل
              </button>
              <button
                type="button"
                onClick={() => {
                  const end = Date.now() + 25000;
                  setPartyEndsAt(end);
                  soundFX.playChime();
                  onFamilyActivity?.('home_game');
                  setGameRoomToast('🎉 بدأت حفلة البيت/القصر! أضواء وموسيقى + زيادة سعادة العائلة!');
                  window.setTimeout(() => setPartyEndsAt((cur) => (cur === end ? 0 : cur)), 25500);
                }}
                className={`px-2 py-1.5 rounded-lg border text-[10px] font-extrabold col-span-2 ${
                  partyActive
                    ? 'bg-fuchsia-600 border-fuchsia-400 text-white animate-pulse'
                    : 'bg-fuchsia-500/20 border-fuchsia-500/40 text-fuchsia-200 hover:bg-fuchsia-500/30'
                }`}
              >
                {partyActive ? '🪩 الحفلة شغالة الآن! 🎶' : '🎉 إقامة حفلة وتجمع في البيت'}
              </button>
              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="px-2 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-200 hover:bg-sky-500/30 text-[10px] font-extrabold col-span-2"
              >
                👥 دعوة أصدقاء / زملاء / مدرب للبيت ({invitedGuests.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isMultiFloor) setActiveFloor(2);
                  setRoomPreset('boysroom');
                  triggerFamilyAction('sleep', selectedChild?.id);
                }}
                disabled={career.family.children.length === 0}
                className="px-2 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 disabled:opacity-40 text-[10px] font-bold hover:bg-indigo-500/30"
              >
                🛏️ تنويم الأولاد/البنات
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveFloor(1);
                  setRoomPreset('gameroom');
                  triggerFamilyAction('home_game');
                }}
                disabled={career.family.children.length === 0}
                className="px-2 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 disabled:opacity-40 text-[10px] font-bold hover:bg-emerald-500/30"
              >
                🎱 لعب مع الأبناء
              </button>
              {onPlayWithKidsPitch && (
                <button
                  type="button"
                  onClick={onPlayWithKidsPitch}
                  disabled={career.family.children.length === 0}
                  className="px-2 py-1.5 rounded-lg bg-sky-600/85 hover:bg-sky-500 disabled:opacity-40 text-white text-[10px] font-bold"
                >
                  ⚽ الملعب مع الأبناء
                </button>
              )}
            </div>

            {career.family.children.length > 0 && selectedChild && (
              <div className="space-y-1.5 pt-1 border-t border-slate-800">
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                  {career.family.children.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChildId(ch.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        ch.id === selectedChild.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ch.gender === 'boy' ? '👦' : '👧'} {ch.name} ({getChildStage(ch.age) === 'toddler' ? 'طفل' : getChildStage(ch.age) === 'child' ? 'صبي' : 'شاب'} {ch.age}س)
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => triggerFamilyAction('call', selectedChild.id)}
                    className="px-1.5 py-1 rounded bg-sky-600/80 hover:bg-sky-500 text-white text-[10px] font-bold"
                  >
                    📣 نداء
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerFamilyAction('sit', selectedChild.id)}
                    className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold"
                  >
                    🪑 اجلس
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerFamilyAction('play', selectedChild.id)}
                    className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold"
                  >
                    🎮 العب
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => triggerFamilyAction('discipline', selectedChild.id)}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-extrabold ${
                    stubbornChildId === selectedChild.id
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-amber-600/25 border border-amber-500/40 text-amber-200 hover:bg-amber-600/40'
                  }`}
                >
                  ⭐ تأديب وتوجيه {selectedChild.name} (انضباط {selectedChild.obedience ?? 75}%)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerFamilyAction(
                      groundedChildIds.includes(selectedChild.id) ? 'unground' : 'ground',
                      selectedChild.id
                    )
                  }
                  className={`w-full py-1.5 rounded-lg text-[10px] font-extrabold ${
                    groundedChildIds.includes(selectedChild.id)
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-rose-900/70 hover:bg-rose-800 border border-rose-500/50 text-rose-200'
                  }`}
                >
                  {groundedChildIds.includes(selectedChild.id)
                    ? `🔓 فك الحبس عن ${selectedChild.name}`
                    : `🔒 حبسه في غرفته`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (carriedChildId === selectedChild.id) {
                      setCarriedChildId(null);
                      showToast(`⬇️ أنزلت ${selectedChild.name}.`);
                    } else {
                      setCarriedChildId(selectedChild.id);
                      showToast(`🤱 شلت ${selectedChild.name} وهو معك الآن أينما مشيت!`);
                    }
                  }}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-extrabold ${
                    carriedChildId === selectedChild.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-sky-900/60 hover:bg-sky-800 border border-sky-500/40 text-sky-200'
                  }`}
                >
                  {carriedChildId === selectedChild.id
                    ? `⬇️ إنزال ${selectedChild.name}`
                    : `🤱 شيل ${selectedChild.name} وأخذه معي`}
                </button>
              </div>
            )}
          </div>
        )}

      {/* Youth Son Heritage Quick Card */}
      {!isVisitor && youthChildren.length > 0 && !tvOpen && !trophyInspectorOpen && activeMiniGame === 'none' && (
        <div className="hidden md:block absolute top-28 left-4 bg-[#0b1320]/95 border border-indigo-500/40 rounded-xl px-3.5 py-2.5 max-w-[230px] space-y-1">
          <div className="text-[11px] text-indigo-300 font-bold">إرث الموهبة داخل المنزل</div>
          {youthChildren.map((ch) => (
            <div key={ch.id} className="text-xs text-slate-200">
              {ch.name} ({ch.age}س) · تقييم {ch.youthRating} · شغف {ch.footballPassion}%
            </div>
          ))}
        </div>
      )}

      {/* Bottom Interactive Dock or Mobile Virtual Joystick */}
      {activeMiniGame === 'none' &&
        (deviceMode === 'mobile' ? (
          <div className="pointer-events-none fixed inset-x-2.5 sm:inset-x-4 bottom-2.5 sm:bottom-3 flex items-end justify-between gap-2 z-30">
            <div className="pointer-events-auto shrink-0">
              <VirtualJoystick
                label="تحرك بالمنزل"
                size={84}
                onVector={(x, z) => {
                  moveRef.current.x = x;
                  moveRef.current.z = z;
                }}
              />
            </div>
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto grid grid-cols-2 sm:flex sm:flex-wrap justify-end gap-1.5 max-w-[66vw]"
            >
              <button
                type="button"
                onClick={() => setRoomPreset('free')}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                  roomPreset === 'free' ? 'bg-emerald-600 text-white' : 'bg-[#0b1320]/95 border border-slate-700 text-slate-200'
                }`}
              >
                تجول حر
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoomPreset('tv');
                  setTvOpen(true);
                  soundFX.playChime();
                }}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500 text-slate-950"
              >
                التلفاز
              </button>
              {hasGameRoom && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveMiniGame('billiard')}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-700 text-white"
                  >
                    🎱 بلياردو
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMiniGame('pingpong')}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-sky-600 text-white"
                  >
                    🏓 تنس طاولة
                  </button>
                </>
              )}
              {hasPool && (
                <button
                  type="button"
                  onClick={() => setRoomPreset('pool')}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                    roomPreset === 'pool' ? 'bg-cyan-500 text-slate-950' : 'bg-[#0b1320]/95 border border-cyan-500/40 text-cyan-200'
                  }`}
                >
                  المسبح
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRoomPreset('trophies');
                  setTrophyInspectorOpen(true);
                  soundFX.playChime();
                }}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-amber-600/25 border border-amber-500/50 text-amber-200"
              >
                الجوائز ({visitorConfig ? visitorConfig.trophiesCount : career.trophies.length})
              </button>
              {!isVisitor && onTrainSon && career.family.children.some((c) => c.age >= 6) && (
                <button
                  type="button"
                  onClick={onTrainSon}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-indigo-600 text-white"
                >
                  تدريب الابن
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[96vw]">
            {!isVisitor && career.family.children.length > 0 && (
              <div className="rounded-xl bg-pink-950/90 border border-pink-400/50 px-3.5 py-2 text-xs text-pink-100 flex items-center justify-between gap-3 backdrop-blur-md shadow-lg">
                <div>
                  <span className="font-extrabold text-pink-300">
                    🧸 طلب من {career.family.children[0].name}:{' '}
                  </span>
                  <span className="text-[11px] text-slate-200">
                    «بابا، تشتري لي لعبة جديدة من متجر الألعاب؟»
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onFamilyActivity?.('home_game', career.family.children[0].id);
                    soundFX.playChime();
                    showToast('🎁 أهديت ابنك لعبة ولعبت معه! (+سعادة العائلة)');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-500 text-white font-bold shrink-0"
                >
                  لعب / هدية
                </button>
              </div>
            )}
            <div className="bg-[#0b1320]/95 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => setRoomPreset('free')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                roomPreset === 'free' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              تجول حر
            </button>
            <button
              onClick={() => {
                setRoomPreset('tv');
                setTvOpen(true);
                soundFX.playChime();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                tvOpen ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              التلفاز ({deviceMode === 'gamepad' ? 'A' : 'E'})
            </button>
            <button
              onClick={() => setRoomPreset('dining')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                roomPreset === 'dining' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              طاولة الطعام
            </button>
            {isStandalone && (
              <button
                onClick={() => {
                  setActiveFloor(1);
                  setRoomPreset('bedroom');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  roomPreset === 'bedroom' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                غرفة النوم
              </button>
            )}
            {hasKidsCorner && (
              <>
                <button
                  onClick={() => {
                    if (isMultiFloor) setActiveFloor(2);
                    setRoomPreset('boysroom');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    roomPreset === 'boysroom' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  👦 غرفة الأولاد
                </button>
                <button
                  onClick={() => {
                    if (isMultiFloor) setActiveFloor(2);
                    setRoomPreset('girlsroom');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    roomPreset === 'girlsroom' ? 'bg-pink-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  👧 غرفة البنات
                </button>
              </>
            )}
            {hasGameRoom && (
              <>
                <button
                  onClick={() => setActiveMiniGame('billiard')}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-600 text-white"
                >
                  🎱 لعب البلياردو
                </button>
                <button
                  onClick={() => setActiveMiniGame('pingpong')}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white"
                >
                  🏓 لعب تنس الطاولة
                </button>
              </>
            )}
            {hasPool && (
              <button
                onClick={() => {
                  setActiveFloor(1);
                  setRoomPreset('pool');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  roomPreset === 'pool' ? 'bg-cyan-500 text-slate-950' : 'bg-cyan-600/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-600/30'
                }`}
              >
                المسبح الخارجي (سباحة)
              </button>
            )}
            {!isVisitor && onOpenPhone && (
              <button
                onClick={onOpenPhone}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-700 hover:bg-sky-600 text-white"
              >
                فتح الجوال ({deviceMode === 'gamepad' ? 'Y' : 'F'})
              </button>
            )}
            <button
              onClick={() => {
                setActiveFloor(1);
                setRoomPreset('trophies');
                setTrophyInspectorOpen(true);
                soundFX.playChime();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                roomPreset === 'trophies'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-amber-600/20 border border-amber-500/40 text-amber-200 hover:bg-amber-600/30'
              }`}
            >
              الجوائز ({visitorConfig ? visitorConfig.trophiesCount : career.trophies.length})
            </button>
            {displayCarColor && (
              <button
                onClick={() => {
                  setActiveFloor(1);
                  setRoomPreset('garage');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  roomPreset === 'garage' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                السيارة
              </button>
            )}
            {!isVisitor && career.family.children.some((c) => c.age >= 6) && onTrainSon && (
              <button
                onClick={onTrainSon}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                متابعة موهبة ابنك
              </button>
            )}
            {!isVisitor && career.family.children.length > 0 && onPlayWithKidsPitch && (
              <button
                onClick={onPlayWithKidsPitch}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                ⚽ العب مع أبنائي في الملعب
              </button>
            )}
            </div>
          </div>
        ))}

      {/* Trophy Room Inspector Modal */}
      {trophyInspectorOpen && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-40">
          <div className="w-full max-w-2xl bg-[#091220] border-2 border-amber-500/45 rounded-2xl overflow-hidden shadow-2xl">
            <div className="bg-slate-900 px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-amber-400">جناح المجد والبطولات 3D</div>
                <h3 className="text-base font-extrabold text-white">
                  غرفة الجوائز والقمصان — {ownerDisplay}
                </h3>
              </div>
              <button
                onClick={() => setTrophyInspectorOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="p-5 max-h-[65vh] overflow-y-auto space-y-5">
              <div>
                <div className="text-xs font-bold text-slate-400 mb-2">
                  الكؤوس والجوائز الفردية المعروضة ({visitorConfig ? visitorConfig.trophiesCount : career.trophies.length})
                </div>
                {isVisitor ? (
                  <div className="p-4 rounded-xl bg-slate-900/70 border border-amber-500/35 text-xs text-amber-200 text-center">
                    يملك {visitorConfig?.ownerName} عدد {visitorConfig?.trophiesCount} بطولة وجائزة في خزانة منزله!
                  </div>
                ) : career.trophies.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-400 text-center">
                    لا توجد كؤوس بعد — الفوز بالدوري أو الكأس أو الجوائز الفردية سيضيف مجسمات ذهبية هنا تلقائياً!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {career.trophies.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-xl bg-[#0d1522] border border-amber-500/35 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-extrabold text-amber-300">{t.title}</div>
                          <div className="text-[11px] text-slate-400">{t.clubName}</div>
                        </div>
                        <span className="text-xs font-mono-num text-slate-300">م{t.season}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-bold text-slate-400 mb-2">
                  القمصان المعلّقة ({representedClubs.length})
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {representedClubs.map((rc) => (
                    <div
                      key={rc.id}
                      className="px-3.5 py-2 rounded-xl bg-[#0d1522] border border-slate-700 flex items-center gap-2"
                    >
                      <span
                        className="w-4 h-5 rounded-sm border border-white/20"
                        style={{ backgroundColor: rc.primaryColor }}
                      />
                      <span className="text-xs font-bold text-white">
                        {rc.name} #{jerseyNum}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Smart TV Broadcast Modal */}
      {tvOpen && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-40">
          <div className="w-full max-w-2xl bg-[#091220] border-2 border-slate-700 rounded-2xl overflow-hidden shadow-2xl">
            <div className="bg-slate-900 px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded bg-red-600 text-white font-extrabold text-xs">
                  Smart TV 📺
                </span>
                <span className="font-bold text-white text-xs sm:text-sm">التلفزيون الذكي</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'youtube', label: '▶️ يوتيوب' },
                    { id: 'netflix', label: '🎬 نتفليكس' },
                    { id: 'stctv', label: '📺 STC TV' },
                    { id: 'hodhod', label: '🐤 هدهد' },
                    { id: 'majid', label: '🌟 ماجد' },
                    { id: 'sports', label: '⚽ الرياضية' },
                    { id: 'news', label: '📰 الأخبار' },
                    { id: 'analysis', label: '📊 مستواك' },
                    { id: 'standings', label: '🏆 الدوري' },
                  ] as const
                ).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setTvChannel(ch.id);
                      if (ch.id === 'hodhod') loadTvYouTube('قناة هدهد للأطفال');
                      else if (ch.id === 'majid') loadTvYouTube('قناة ماجد للأطفال');
                      else if (ch.id === 'sports') loadTvYouTube('القناة الرياضية السعودية ملخصات أهداف');
                      else if (ch.id === 'netflix') loadTvYouTube('أفلام وثائقية كرة قدم');
                      else if (ch.id === 'stctv') loadTvYouTube('مسلسل حرب الجزر باور');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      tvChannel === ch.id ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
                {(['ps5', 'ps4', 'ps3', 'ps2', 'ps1'] as const)
                  .filter((ps) => (career.electronicsOwned ?? []).includes(ps))
                  .map((ps) => (
                    <button
                      key={ps}
                      type="button"
                      onClick={() => {
                        setActivePsModel(ps);
                        setTvChannel('playstation');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                        tvChannel === 'playstation' && activePsModel === ps
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-950/70 border border-indigo-500/40 text-indigo-200'
                      }`}
                    >
                      🎮 {ps.toUpperCase()}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setTvOpen(false)}
                  className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold"
                >
                  إغلاق
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 max-h-[70vh] overflow-y-auto space-y-4">
              {tvChannel === 'playstation' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 flex items-center justify-between text-xs">
                    <span className="font-extrabold text-indigo-200">
                      🎮 جهاز {activePsModel.toUpperCase()} متصل بالتلفزيون — العب FC / FIFA مباشرة!
                    </span>
                  </div>
                  <PhoneArcadeGames
                    highScore={career.phoneState?.miniGameHighScore ?? 0}
                    onNewHighScore={(s) =>
                      onUpdateCareer?.((prev) => ({
                        ...prev,
                        phoneState: {
                          ...(prev.phoneState ?? { installedApps: ['dialer', 'whatsapp'] }),
                          miniGameHighScore: Math.max(s, prev.phoneState?.miniGameHighScore ?? 0),
                        },
                      }))
                    }
                  />
                </div>
              )}
              {tvChannel === 'stctv' && (
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '🏝️ حرب الجزر - باور (مجاني)', q: 'مسلسل حرب الجزر باور' },
                    { label: '🎬 مسلسلات STC TV المجانية', q: 'مسلسلات عربية مجانية' },
                    { label: '⚽ وثائقيات رياضية', q: 'وثائقي كرة قدم' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => loadTvYouTube(item.q)}
                      className="px-2.5 py-1 rounded-lg bg-purple-600/30 border border-purple-400/40 text-purple-200 text-[11px] font-bold"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
              {(tvChannel === 'youtube' || tvChannel === 'netflix' || tvChannel === 'stctv' || tvChannel === 'hodhod' || tvChannel === 'majid' || tvChannel === 'sports') && (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (tvYtQuery.trim()) loadTvYouTube(tvYtQuery.trim());
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={tvYtQuery}
                      onChange={(e) => setTvYtQuery(e.target.value)}
                      placeholder="ابحث في يوتيوب التلفزيون (أفلام كرتون، أهداف، غانم)..."
                      className="flex-1 px-3 py-2 rounded-xl bg-black border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={tvYtLoading}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold"
                    >
                      {tvYtLoading ? '...' : 'بحث'}
                    </button>
                  </form>

                  {tvLocalVideoSrc && (
                    <video
                      src={tvLocalVideoSrc}
                      controls
                      autoPlay
                      playsInline
                      className="w-full rounded-xl max-h-64 bg-black border border-white/15"
                    />
                  )}

                  {tvYtEmbedId && !tvLocalVideoSrc && (
                    <iframe
                      src={`https://www.youtube.com/embed/${tvYtEmbedId}?autoplay=1`}
                      title="Smart TV Player"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-60 rounded-xl bg-black border border-white/15"
                    />
                  )}

                  {tvChannel === 'youtube' && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-amber-300">🎬 حلقات غانم بوريال</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {[
                          { title: 'غانم بوريال — الحلقة 8', src: '/videos/ghanim-ep08.mp4' },
                          { title: 'غانم بوريال — الحلقة 9', src: '/videos/ghanim-ep09.mp4' },
                          { title: 'غانم بوريال — الحلقة 10', src: '/videos/ghanim-ep10.mp4' },
                          { title: 'غانم بوريال — الحلقة 11', src: '/videos/ghanim-ep11.mp4' },
                          { title: 'غانم بوريال — الحلقة 12', src: '/videos/ghanim-ep12.mp4' },
                        ].map((ep) => (
                          <button
                            key={ep.src}
                            type="button"
                            onClick={() => {
                              setTvYtEmbedId(null);
                              setTvLocalVideoSrc(ep.src);
                            }}
                            className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-red-500 text-right text-[11px] font-bold text-white"
                          >
                            ▶ {ep.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {tvYtVideos.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {tvYtVideos.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setTvLocalVideoSrc(null);
                            setTvYtEmbedId(v.videoId);
                          }}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-emerald-500 text-right"
                        >
                          <img
                            src={`https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`}
                            alt={v.title}
                            className="w-24 aspect-video rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-white line-clamp-2">{v.title}</div>
                            <div className="text-[9px] text-slate-400 mt-0.5">{v.channel}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {tvChannel === 'news' && (
                <div className="space-y-3">
                  <h3 className="text-lg font-bold text-white">نشرة الأخبار الرياضية العاجلة</h3>
                  {career.news.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1"
                    >
                      <div className="text-[11px] text-emerald-400">
                        {item.outlet} · الموسم {item.season} الأسبوع {item.week}
                      </div>
                      <div className="font-bold text-white text-sm">{item.headline}</div>
                      <p className="text-xs text-slate-300">{item.summary}</p>
                    </div>
                  ))}
                </div>
              )}

              {tvChannel === 'analysis' && (
                <div className="space-y-4">
                  <h3 className="text-lg font-bold text-white">
                    استوديو التحليل الفني — {ownerDisplay}
                  </h3>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                      <div className="text-xs text-slate-400">التقييم العام</div>
                      <div className="text-2xl font-bold font-mono-num text-emerald-400">
                        {career.ovr}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                      <div className="text-xs text-slate-400">متوسط التقييم</div>
                      <div className="text-2xl font-bold font-mono-num text-amber-400">
                        {career.avgRating.toFixed(1)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-center">
                      <div className="text-xs text-slate-400">مساهمات الأهداف</div>
                      <div className="text-2xl font-bold font-mono-num text-white">
                        {career.totalGoals + career.totalAssists}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tvChannel === 'standings' && (
                <div>
                  <h3 className="text-base font-bold text-white mb-3">ترتيب {club.leagueName}</h3>
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-800">
                        <th className="py-2">#</th>
                        <th className="py-2">النادي</th>
                        <th className="py-2">لعب</th>
                        <th className="py-2">فاز</th>
                        <th className="py-2">له/عليه</th>
                        <th className="py-2">نقاط</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedTable.map((row, idx) => (
                        <tr
                          key={row.clubId}
                          className={`border-b border-slate-800/60 ${
                            row.clubId === club.id
                              ? 'bg-emerald-950/40 text-emerald-300 font-bold'
                              : 'text-slate-200'
                          }`}
                        >
                          <td className="py-2 font-mono-num">{idx + 1}</td>
                          <td className="py-2">{row.clubName}</td>
                          <td className="py-2 font-mono-num">{row.played}</td>
                          <td className="py-2 font-mono-num">{row.won}</td>
                          <td className="py-2 font-mono-num">
                            {row.gf}:{row.ga}
                          </td>
                          <td className="py-2 font-mono-num font-bold">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invite Friends / Teammates / Coach Modal inside House */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0b1320] border-2 border-sky-500/60 rounded-2xl p-4 space-y-3 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-sky-300">🏡 دعوة ضيوف إلى منزلك</h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="space-y-2 overflow-y-auto flex-1">
              {token && realPlayers.length > 0 && (
                <div className="space-y-1.5 pb-2 border-b border-slate-800">
                  <div className="text-[11px] font-extrabold text-emerald-300">
                    🟢 دعوة لاعب حقيقي لبيتك (يرى بيتك وعائلتك وتشوفه):
                  </div>
                  {realPlayers.map((rp) => (
                    <div
                      key={rp.accountId}
                      className="p-2.5 rounded-xl bg-[#080d14] border border-emerald-500/30 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-extrabold text-white">{rp.name}</div>
                        <div className="text-[10px] text-slate-400">لاعب حقيقي · {rp.clubName}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (houseWsRef.current?.readyState === WebSocket.OPEN) {
                            houseWsRef.current.send(
                              JSON.stringify({ type: 'house:invite_real', toAccountId: rp.accountId })
                            );
                          } else {
                            showToast('🔴 غير متصل بالخادم حالياً.');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                      >
                        دعوة لبيتي
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-[11px] font-extrabold text-sky-300">أصدقاء وزملاء الفريق والمدرب:</div>
              {getInvitableGuests(career).map((g) => {
                const already = invitedGuests.some((x) => x.id === g.id);
                return (
                  <div
                    key={g.id}
                    className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-extrabold text-white">{g.name}</div>
                      <div className="text-[10px] text-slate-400">{g.roleLabel}</div>
                    </div>
                    <button
                      type="button"
                      disabled={already}
                      onClick={() => {
                        setInvitedGuests((prev) => (prev.some((x) => x.id === g.id) ? prev : [...prev, g]));
                        soundFX.playChime();
                        setGameRoomToast(`🏡 وصل ${g.name} إلى بيتك للزيارة!`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                        already
                          ? 'bg-emerald-700/40 text-emerald-300'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {already ? 'في البيت ✓' : 'دعوة للبيت'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {/* 3-Stage Sleep Overlay (lying open-eyed -> black screen -> wake) */}
      {sleepStage !== 'none' && (
        <div
          className={`fixed inset-0 z-[70] flex flex-col items-center justify-center p-6 transition-colors duration-700 ${
            sleepStage === 'blackout' ? 'bg-black' : 'bg-slate-950/75 backdrop-blur-sm'
          }`}
        >
          {sleepStage === 'lying' ? (
            <div className="p-6 rounded-2xl bg-[#0b1320] border border-indigo-500/40 text-center space-y-2 max-w-sm">
              <div className="text-3xl">👁️🛏️</div>
              <div className="text-sm font-extrabold text-white">مستلقي على السرير وعينيك مفتوحتان...</div>
              <div className="text-xs text-slate-400">تستعد للنوم والراحة في غرفتك</div>
            </div>
          ) : (
            <div className="text-center space-y-2">
              <div className="text-3xl">💤</div>
              <div className="text-sm font-bold text-slate-300">نوم عميق...</div>
            </div>
          )}
        </div>
      )}

      {/* 3D Wedding Ceremony Overlay */}
      {career.pendingWedding && !isVisitor && (
        <div className="fixed inset-0 z-[65] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-gradient-to-b from-amber-950/90 to-[#0b1320] border-2 border-amber-400 rounded-2xl p-6 text-center space-y-3 shadow-2xl">
            <div className="text-4xl">💍🎉🏛️</div>
            <h3 className="text-lg font-extrabold text-amber-300">حفل الزفاف 3D — ألف مبروك!</h3>
            <p className="text-xs text-slate-200">
              تم عقد القران على <strong className="text-white">{career.pendingWedding.spouseName}</strong> في{' '}
              <strong className="text-amber-300">{career.pendingWedding.hallLabel}</strong>!
            </p>
            <div className="p-3 rounded-xl bg-black/40 border border-amber-500/30 text-xs space-y-1 text-slate-300">
              <div>المهر والوليمة والقاعة: <strong className="text-emerald-400">${career.pendingWedding.totalCost.toLocaleString()}</strong></div>
              <div>الحضور: العائلة وزملاء الفريق والأصدقاء 🥂</div>
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateCareer?.((prev) => ({ ...prev, pendingWedding: null }));
                soundFX.playChime();
                setGameRoomToast('💐 بارك الله لكما وبارك عليكما وجمع بينكما في خير!');
              }}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
            >
              إتمام الحفل والعودة للمنزل 🎊
            </button>
          </div>
        </div>
      )}

      {/* Furniture Arrangement Mode (Add/Spawn Center, Move, Rotate, Delete ANY Base or Purchased Item) */}
      {furnitureEditOpen && onUpdateCareer && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-[420px] z-[55] bg-[#0b1320]/95 border-2 border-amber-500/50 rounded-2xl p-4 space-y-3 shadow-2xl max-h-[75vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="text-xs font-extrabold text-amber-300">🪑 ترتيب وحذف وإضافة أثاث المنزل</div>
            <button
              type="button"
              onClick={() => setFurnitureEditOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold"
            >
              تم
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-rose-300">حذف أو إرجاع الأثاث الأساسي في البيت:</div>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'base_sofa', label: '🛋️ الكنب الأساسي' },
                { id: 'base_armchairs', label: '🪑 كراسي الصالة' },
                { id: 'base_coffee_table', label: '🪵 طاولة القهوة' },
                { id: 'base_dining', label: '🍽️ طاولة الطعام' },
                { id: 'base_wardrobe', label: '👔 الدولاب' },
              ].map((bf) => {
                const deleted = (career.deletedBaseFurniture ?? []).includes(bf.id);
                return (
                  <button
                    key={bf.id}
                    type="button"
                    onClick={() =>
                      onUpdateCareer((prev) => {
                        const cur = prev.deletedBaseFurniture ?? [];
                        return {
                          ...prev,
                          deletedBaseFurniture: cur.includes(bf.id)
                            ? cur.filter((x) => x !== bf.id)
                            : [...cur, bf.id],
                        };
                      })
                    }
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border ${
                      deleted
                        ? 'bg-emerald-900/40 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                    }`}
                  >
                    {deleted ? `↩️ إرجاع ${bf.label}` : `🗑️ حذف ${bf.label}`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-sky-300">إضافة قطعة سريعة في منتصف البيت (0, 0):</div>
            <div className="flex flex-wrap gap-1">
              {[
                { kind: 'sofa_lux', name: 'كنب صالة' },
                { kind: 'rug_persian', name: 'سجادة فاخرة' },
                { kind: 'gaming_desk', name: 'طاولة ألعاب' },
              ].map((q) => (
                <button
                  key={q.kind}
                  type="button"
                  onClick={() =>
                    onUpdateCareer((prev) => ({
                      ...prev,
                      houseFurniture: [
                        ...(prev.houseFurniture ?? []),
                        { id: `furn_${Date.now()}`, kind: q.kind, name: q.name, x: 0, z: 0, rotY: 0 },
                      ],
                    }))
                  }
                  className="px-2 py-1 rounded bg-sky-600/25 border border-sky-500/40 text-sky-200 text-[10px] font-bold"
                >
                  + وضع {q.name} بالمنتصف
                </button>
              ))}
            </div>
          </div>

          {(career.houseFurniture ?? []).length === 0 ? (
            <div className="text-xs text-slate-400">
              لم تضع أثاثاً مخصصاً بعد. اشترِ من معرض الأثاث أو أضف قطعة أعلاه!
            </div>
          ) : (
            <div className="space-y-2">
              {(career.houseFurniture ?? []).map((item) => (
                <div key={item.id} className="p-2.5 rounded-xl bg-[#080d14] border border-slate-800 space-y-1.5">
                  <div className="flex justify-between items-center text-xs font-bold text-white">
                    <span>{item.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-sky-400 font-mono-num text-[10px]">
                        X:{item.x.toFixed(1)} Z:{item.z.toFixed(1)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCareer((prev) => ({
                            ...prev,
                            houseFurniture: (prev.houseFurniture ?? []).filter((f) => f.id !== item.id),
                          }))
                        }
                        className="px-1.5 py-0.5 rounded bg-rose-600/80 text-white text-[10px]"
                      >
                        🗑️ حذف
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: 'يمين →', dx: 1, dz: 0, dr: 0 },
                      { label: '← يسار', dx: -1, dz: 0, dr: 0 },
                      { label: 'أمام ↑', dx: 0, dz: -1, dr: 0 },
                      { label: 'خلف ↓', dx: 0, dz: 1, dr: 0 },
                      { label: '↻ تدوير', dx: 0, dz: 0, dr: Math.PI / 4 },
                      { label: '🎯 للمنتصف', dx: 99, dz: 99, dr: 0 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() =>
                          onUpdateCareer((prev) => ({
                            ...prev,
                            houseFurniture: (prev.houseFurniture ?? []).map((f) =>
                              f.id === item.id
                                ? {
                                    ...f,
                                    x: btn.dx === 99 ? 0 : Math.max(-10, Math.min(10, f.x + btn.dx)),
                                    z: btn.dz === 99 ? 0 : Math.max(-10, Math.min(10, f.z + btn.dz)),
                                    rotY: f.rotY + btn.dr,
                                  }
                                : f
                            ),
                          }))
                        }
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[10px] font-bold text-slate-200"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Wardrobe / Closet Dressing Screen (Player in Center, Bought Clothes on Left & Right) */}
      {closetOpen && onUpdateCareer && (
        <div className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-[#0b1320] border-2 border-pink-500/50 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-pink-300">👔 دولاب الملابس — اختر إطلالتك</h3>
              <button
                type="button"
                onClick={() => setClosetOpen(false)}
                className="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3 items-center">
              {/* Left Rack */}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {(career.wardrobe ?? []).filter((_, idx) => idx % 2 === 0).map((cl) => (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => {
                      onUpdateCareer((prev) => ({
                        ...prev,
                        equippedOutfitColor: cl.color,
                        equippedOutfitName: cl.name,
                      }));
                      soundFX.playChime();
                      showToast(`👔 ارتديت ${cl.name}!`);
                    }}
                    className={`w-full p-2.5 rounded-xl border text-right text-xs ${
                      career.equippedOutfitName === cl.name
                        ? 'bg-pink-600/30 border-pink-400 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="inline-block w-3 h-3 rounded-full ml-1.5 border border-white/40" style={{ backgroundColor: cl.color }} />
                    {cl.name}
                  </button>
                ))}
              </div>

              {/* Center Player Avatar Display */}
              <div className="p-4 rounded-2xl bg-gradient-to-b from-slate-900 to-[#080d14] border border-pink-500/30 text-center space-y-2">
                <div
                  className="mx-auto w-20 h-28 rounded-2xl border-2 border-white/25 flex flex-col items-center justify-center shadow-inner"
                  style={{ backgroundColor: career.equippedOutfitColor || '#0f172a' }}
                >
                  <div className="text-2xl">🧑</div>
                  <div className="text-[10px] font-extrabold text-white mt-1">
                    {career.profile.fullName}
                  </div>
                </div>
                <div className="text-xs font-bold text-pink-200">
                  {career.equippedOutfitName ?? 'الزي الافتراضي'}
                </div>
                {(career.electronicsOwned ?? []).includes('smartwatch') && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCareer((prev) => ({ ...prev, equippedWatch: !prev.equippedWatch }))
                    }
                    className={`w-full py-1.5 rounded-lg text-[10px] font-extrabold ${
                      career.equippedWatch ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-amber-300'
                    }`}
                  >
                    {career.equippedWatch ? '⌚ تلبس الساعة الذكية ✓' : '⌚ ارتداء الساعة الذكية'}
                  </button>
                )}
              </div>

              {/* Right Rack */}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {(career.wardrobe ?? []).filter((_, idx) => idx % 2 === 1).map((cl) => (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => {
                      onUpdateCareer((prev) => ({
                        ...prev,
                        equippedOutfitColor: cl.color,
                        equippedOutfitName: cl.name,
                      }));
                      soundFX.playChime();
                      showToast(`👔 ارتديت ${cl.name}!`);
                    }}
                    className={`w-full p-2.5 rounded-xl border text-right text-xs ${
                      career.equippedOutfitName === cl.name
                        ? 'bg-pink-600/30 border-pink-400 text-white'
                        : 'bg-[#080d14] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="inline-block w-3 h-3 rounded-full ml-1.5 border border-white/40" style={{ backgroundColor: cl.color }} />
                    {cl.name}
                  </button>
                ))}
              </div>
            </div>
            {(career.wardrobe ?? []).length === 0 && (
              <div className="text-center text-xs text-slate-400">
                دولابك فارغ حالياً! اذهب لمتجر الملابس في الساحة المفتوحة لشراء ملابس جديدة.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Real Windows-style Gaming PC Desktop OS (Chrome, AI, Steam, Business) */}
      {pcOpen && (
        <div className="fixed inset-0 z-[65] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="w-full max-w-4xl h-[86vh] bg-gradient-to-br from-[#0c192c] via-[#091220] to-[#111827] border-2 border-sky-500/60 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
            {/* Top Window Bar */}
            <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-sky-300">🖥️ PSK OS Pro — Gaming PC</span>
                {pcApp !== 'desktop' && (
                  <button
                    type="button"
                    onClick={() => setPcApp('desktop')}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 font-bold"
                  >
                    سطح المكتب
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPcOpen(false)}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                إغلاق ✕
              </button>
            </div>

            {/* Desktop / Active App Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {pcApp === 'desktop' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { id: 'chrome' as const, icon: '🌐', title: 'Google Chrome', sub: 'بحث ويب حقيقي', bg: 'from-sky-600/30 to-blue-900/30 border-sky-500/40' },
                    { id: 'ai' as const, icon: '🤖', title: 'الذكاء الاصطناعي', sub: 'مساعد AI حقيقي', bg: 'from-purple-600/30 to-indigo-900/30 border-purple-500/40' },
                    { id: 'steam' as const, icon: '🎮', title: 'Steam', sub: 'ألعاب PC و FC', bg: 'from-slate-700/40 to-slate-900/60 border-slate-500/40' },
                    { id: 'business' as const, icon: '💼', title: 'إدارة الأعمال', sub: 'الأندية والاستثمارات', bg: 'from-emerald-600/30 to-teal-900/30 border-emerald-500/40' },
                  ].map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setPcApp(app.id)}
                      className={`p-5 rounded-2xl bg-gradient-to-br ${app.bg} border hover:scale-[1.02] transition text-center space-y-2`}
                    >
                      <div className="text-4xl">{app.icon}</div>
                      <div className="text-sm font-extrabold text-white">{app.title}</div>
                      <div className="text-[11px] text-slate-300">{app.sub}</div>
                    </button>
                  ))}
                </div>
              )}

              {pcApp === 'chrome' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 bg-slate-900 p-2 rounded-xl border border-slate-700">
                    <span className="text-lg">🌐</span>
                    <input
                      type="text"
                      value={pcChromeQuery}
                      onChange={(e) => setPcChromeQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && pcChromeQuery.trim()) {
                          setPcChromeLoading(true);
                          searchRealGoogleApi(pcChromeQuery.trim())
                            .then((res) => setPcChromeResults(res.results ?? []))
                            .catch(() => setPcChromeResults([]))
                            .finally(() => setPcChromeLoading(false));
                        }
                      }}
                      placeholder="ابحث في Google Chrome الحقيقي..."
                      className="flex-1 bg-transparent text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={pcChromeLoading || !pcChromeQuery.trim()}
                      onClick={() => {
                        if (!pcChromeQuery.trim()) return;
                        setPcChromeLoading(true);
                        searchRealGoogleApi(pcChromeQuery.trim())
                          .then((res) => setPcChromeResults(res.results ?? []))
                          .catch(() => setPcChromeResults([]))
                          .finally(() => setPcChromeLoading(false));
                      }}
                      className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
                    >
                      {pcChromeLoading ? 'جاري البحث...' : 'بحث Google'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {[
                      { label: 'يوتيوب', url: 'https://www.youtube.com' },
                      { label: 'كووورة', url: 'https://www.kooora.com' },
                      { label: 'ويكيبيديا', url: 'https://ar.wikipedia.org' },
                    ].map((bm) => (
                      <a
                        key={bm.label}
                        href={bm.url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold"
                      >
                        🔗 {bm.label}
                      </a>
                    ))}
                  </div>
                  <div className="space-y-2.5">
                    {pcChromeResults.map((r, i) => (
                      <a
                        key={i}
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block p-3.5 rounded-xl bg-[#080d14] border border-slate-800 hover:border-sky-500/50 space-y-1"
                      >
                        <div className="text-xs font-extrabold text-sky-400">{r.title}</div>
                        <div className="text-[10px] text-emerald-400 truncate">{r.url}</div>
                        <div className="text-[11px] text-slate-300">{r.snippet}</div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {pcApp === 'ai' && (
                <div className="flex flex-col h-full space-y-3">
                  <div className="flex-1 space-y-2 overflow-y-auto max-h-[52vh] p-2 rounded-xl bg-[#080d14] border border-slate-800">
                    {pcAiMessages.map((m, i) => (
                      <div
                        key={i}
                        className={`p-3 rounded-xl text-xs whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-sky-600/25 border border-sky-500/40 text-white mr-8'
                            : 'bg-purple-950/35 border border-purple-500/35 text-slate-100 ml-8'
                        }`}
                      >
                        <div className="text-[10px] font-bold opacity-70 mb-1">
                          {m.role === 'user' ? 'أنت' : '🤖 الذكاء الاصطناعي'}
                        </div>
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={pcAiPrompt}
                      onChange={(e) => setPcAiPrompt(e.target.value)}
                      placeholder="اسأل الذكاء الاصطناعي الحقيقي..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={pcAiLoading || !pcAiPrompt.trim()}
                      onClick={() => {
                        if (!token || !pcAiPrompt.trim()) return;
                        const q = pcAiPrompt.trim();
                        setPcAiPrompt('');
                        setPcAiMessages((prev) => [...prev, { role: 'user', text: q }]);
                        setPcAiLoading(true);
                        askRealAiApi(q, career.profile.fullName, token)
                          .then((res) =>
                            setPcAiMessages((prev) => [
                              ...prev,
                              { role: 'ai', text: res.reply || 'تم استلام ردك!' },
                            ])
                          )
                          .catch(() =>
                            setPcAiMessages((prev) => [
                              ...prev,
                              { role: 'ai', text: 'تعذر الاتصال بالذكاء الاصطناعي حالياً.' },
                            ])
                          )
                          .finally(() => setPcAiLoading(false));
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold"
                    >
                      {pcAiLoading ? '...' : 'إرسال'}
                    </button>
                  </div>
                </div>
              )}

              {pcApp === 'steam' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-700 flex items-center justify-between text-xs">
                    <span className="font-extrabold text-sky-300">🎮 مكتبة ألعاب Steam (FC / FIFA 2D وركلات الترجيح والمغامرة)</span>
                  </div>
                  <PhoneArcadeGames
                    highScore={career.phoneState?.miniGameHighScore ?? 0}
                    onNewHighScore={(s) =>
                      onUpdateCareer?.((prev) => ({
                        ...prev,
                        phoneState: {
                          ...(prev.phoneState ?? { installedApps: ['dialer', 'whatsapp'] }),
                          miniGameHighScore: Math.max(s, prev.phoneState?.miniGameHighScore ?? 0),
                        },
                      }))
                    }
                  />
                </div>
              )}

              {pcApp === 'business' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#080d14] border border-slate-800 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">الدخل العام الأسبوعي:</span>
                      <strong className="text-emerald-400 font-mono-num">
                        +${getTotalWeeklyIncomeBreakdown(career).total.toLocaleString()}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">الأندية المملوكة:</span>
                      <strong className="text-amber-300">{career.ownedClubs?.length ?? (career.clubOwnership ? 1 : 0)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">الاستثمارات في الشركات:</span>
                      <strong className="text-sky-300">{career.companyInvestments?.length ?? 0}</strong>
                    </div>
                  </div>
                  {onUpdateCareer && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCareer((prev) => ({
                          ...prev,
                          bankBalance: prev.bankBalance + 3500,
                          fame: Math.min(100, prev.fame + 1),
                        }));
                        soundFX.playChime();
                        showToast('💻 أنهيت جلسة عمل وبث مباشر على البيسي! +$3,500');
                      }}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
                    >
                      💼 العمل وإدارة المشاريع الآن (+$3,500)
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Windows-style Bottom Taskbar */}
            <div className="px-4 py-2 bg-slate-950/95 border-t border-slate-800 flex items-center gap-2 overflow-x-auto">
              {[
                { id: 'desktop' as const, label: '🪟 ابدأ' },
                { id: 'chrome' as const, label: '🌐 Chrome' },
                { id: 'ai' as const, label: '🤖 AI' },
                { id: 'steam' as const, label: '🎮 Steam' },
                { id: 'business' as const, label: '💼 الأعمال' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPcApp(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    pcApp === t.id ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function curCareerRefresherKey(career: CareerState): string {
  return [
    career.id,
    career.contract.clubId,
    career.contract.jerseyNumber,
    career.family.maritalStatus,
    career.family.children.map((c) => `${c.id}:${c.age}`).join(','),
    career.trophies.length,
    (career.houseFurniture ?? []).map((f) => `${f.id}:${f.x}:${f.z}:${f.rotY}`).join(','),
    (career.deletedBaseFurniture ?? []).join(','),
    career.equippedOutfitColor ?? '',
    career.equippedWatch ? '1' : '0',
  ].join('|');
}
