import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Car,
  Compass,
  Fuel,
  GraduationCap,
  Home,
  MessageCircle,
  ShoppingBag,
  Smartphone,
  Sun,
  CloudRain,
  Swords,
  Trophy,
  Users,
  Utensils,
} from 'lucide-react';
import {
  FamilyActivityType,
  getClubById,
  getTotalWeeklyIncomeBreakdown,
  performPrayer,
} from '../../engine/careerLogic';
import { readGamepadSnapshot, tryUnlockOrientation, useDeviceMode } from '../../engine/deviceControl';
import { animatePlayerRig, createLuxuryCarModel, createPlayerModel } from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import {
  createAsphaltTexture,
  createGrassTexture,
  createSidewalkTexture,
} from '../../three/textures';
import { CareerState, GroundsRemotePlayer, PropertyItem } from '../../types/career';
import { soundFX } from '../../utils/audio';
import {
  GroundsChatMessage,
  IncomingGroundsChallenge,
  IncomingHouseInvite,
  pushGroundsChatMirror,
  syncGroundsPresenceMirror,
} from '../../services/realtimeGrounds';
import { DeviceSwitcherCompact, VirtualJoystick } from '../DeviceControlSelector';
import House3D, { HouseVisitorConfig } from './House3D';
import Shop3D, { EnterableShopKind } from './Shop3D';

interface Grounds3DProps {
  career: CareerState;
  token: string;
  onExit: () => void;
  onOpenPhone: () => void;
  onOpenOwnHouse: () => void;
  onBuyPhoneModel?: (model: 'standard' | 'pro' | 'ultra' | 'gold', cost: number) => boolean;
  onPlayerSleep?: () => void;
  onPlayWithKidsPitch?: () => void;
  onCollectSecret?: (secretId: string, rewardCash: number, rewardFame: number) => void;
  onJoinChallengeRoom?: (roomCode: string) => void;
  onBuyCar: (carId: string) => void;
  onCityPurchase: (update: {
    cost: number;
    fitnessDelta?: number;
    readinessDelta?: number;
    moraleDelta?: number;
    fameDelta?: number;
    ovrProgressDelta?: number;
  }) => boolean;
  onMiniPitchGoal: () => void;
  onFamilyActivity?: (
    activity: FamilyActivityType,
    childId?: string
  ) => void;
  onCompleteDailyMission?: () => void;
  onCustomizeCar?: (
    carId: string,
    colorHex: string,
    accent: 'none' | 'stripes' | 'spoiler'
  ) => void;
  onUpdateCarVitals?: (carId: string, fuel: number, condition: number) => void;
  onUpdateCareer?: (updater: (prev: CareerState) => CareerState) => void;
}

interface HousePlot {
  x: number;
  z: number;
  rotY: number;
}

const REMOTE_HOUSE_PLOTS: HousePlot[] = [
  { x: -34, z: 48, rotY: Math.PI },
  { x: 34, z: 48, rotY: Math.PI },
  { x: -56, z: 22, rotY: Math.PI / 2 },
  { x: 56, z: -24, rotY: -Math.PI / 2 },
  { x: -34, z: -48, rotY: 0 },
  { x: 34, z: -48, rotY: 0 },
];

const OWN_HOUSE_POS = new THREE.Vector3(18, 0, 56);
const PITCH_BALL_HOME = new THREE.Vector3(24, 0.24, 24);
const PITCH_GOAL_POS = new THREE.Vector3(24, 0, 15.2);
const DEALERSHIP_POS = new THREE.Vector3(-30, 0, 22);
const GROCERY_POS = new THREE.Vector3(-30, 0, -24);
const RESTAURANT_POS = new THREE.Vector3(30, 0, -24);
const MARKET_POS = new THREE.Vector3(-14, 0, -24);
const SCHOOL_POS = new THREE.Vector3(-42, 0, -28);
const FUEL_STATION_POS = new THREE.Vector3(42, 0, -14);
const PHONE_STORE_POS = new THREE.Vector3(-14, 0, 22);
const TOY_STORE_POS = new THREE.Vector3(14, 0, -24);
const ELECTRONICS_STORE_POS = new THREE.Vector3(-42, 0, 12);
const FURNITURE_STORE_POS = new THREE.Vector3(-42, 0, 26);
const CLOTHING_STORE_POS = new THREE.Vector3(-28, 0, -38);
const MOSQUE_POS = new THREE.Vector3(42, 0, 14);
const MOUNTAIN_PEAKS = [
  { x: -78, z: -62, radius: 22, height: 11.5 },
  { x: -88, z: -32, radius: 18, height: 8.5 },
];
function getMountainHeight(x: number, z: number): number {
  let maxH = 0;
  for (const m of MOUNTAIN_PEAKS) {
    const d = Math.hypot(x - m.x, z - m.z);
    if (d < m.radius) {
      const h = m.height * Math.pow(1 - d / m.radius, 1.35);
      if (h > maxH) maxH = h;
    }
  }
  return maxH;
}
const PLAZA_CENTER_POS = new THREE.Vector3(14, 0, 14);
const CORNICHE_POS = new THREE.Vector3(114, 0, 12);
const STADIUM_GATE_POS = new THREE.Vector3(64, 0, -54);
const RACE_START_POS = new THREE.Vector3(-18, 0, -68);

const LAND_PLOT_POSITIONS: Record<string, { x: number; z: number; rotY: number }> = {
  prop_land_1: { x: 22, z: -46, rotY: 0 },
  prop_land_2: { x: -20, z: 42, rotY: Math.PI },
  prop_land_3: { x: -48, z: 18, rotY: Math.PI / 2 },
  prop_land_4: { x: 48, z: 28, rotY: -Math.PI / 2 },
  prop_land_5: { x: 64, z: -18, rotY: -Math.PI / 2 },
  prop_land_6: { x: -64, z: -14, rotY: Math.PI / 2 },
};

const SECRET_COORDS: Array<{ id: string; x: number; z: number; label: string }> = [
  { id: 'sec_corniche', x: 118, z: 42, label: 'لؤلؤة الكورنيش' },
  { id: 'sec_stadium', x: 70, z: -60, label: 'توقيع الأساطير' },
  { id: 'sec_school', x: -52, z: -38, label: 'كأس المدرسة' },
  { id: 'sec_showroom', x: -38, z: 34, label: 'مفتاح السوبركار' },
  { id: 'sec_plaza', x: 14, z: -14, label: 'كرة الساحة الذهبية' },
  { id: 'sec_south', x: -28, z: 86, label: 'صندوق الأبطال' },
  { id: 'sec_north', x: 28, z: -86, label: 'شعار الدوري' },
  { id: 'sec_beach_n', x: 118, z: -38, label: 'كنز الشاطئ' },
];

const RACE_CHECKPOINTS: Array<[number, number]> = [
  [14, -68],
  [46, -50],
  [84, -14],
  [54, 46],
  [-44, 46],
  [-18, -68],
];

const STUNT_RAMPS: Array<{ x: number; z: number; rotY: number }> = [
  { x: 16, z: 36, rotY: 0 },
  { x: -38, z: -14, rotY: Math.PI / 2 },
  { x: 82, z: 22, rotY: Math.PI },
];

function getLandPlotPosition(propId: string, idx: number): { x: number; z: number; rotY: number } {
  if (LAND_PLOT_POSITIONS[propId]) return LAND_PLOT_POSITIONS[propId];
  const fallbacks = [
    { x: -42, z: 18, rotY: Math.PI / 2 },
    { x: 44, z: 26, rotY: -Math.PI / 2 },
    { x: 56, z: -18, rotY: -Math.PI / 2 },
    { x: -58, z: -14, rotY: Math.PI / 2 },
  ];
  return fallbacks[idx % fallbacks.length];
}

function makeBillboardTexture(title: string, sub: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#091220';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 240);
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 108);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(sub, 256, 168);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const _moveVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camDesired = new THREE.Vector3();

type ActiveStoreModal =
  | 'none'
  | 'dealership'
  | 'grocery'
  | 'restaurant'
  | 'market'
  | 'fuel_station'
  | 'phone_store'
  | 'toy_store'
  | 'stadium_press';

type NearInteractTarget =
  | { kind: 'none' }
  | { kind: 'dealership' }
  | { kind: 'grocery' }
  | { kind: 'restaurant' }
  | { kind: 'market' }
  | { kind: 'school' }
  | { kind: 'fuel_station' }
  | { kind: 'phone_store' }
  | { kind: 'toy_store' }
  | { kind: 'electronics_store' }
  | { kind: 'furniture_store' }
  | { kind: 'clothing_store' }
  | { kind: 'mosque' }
  | { kind: 'plaza' }
  | { kind: 'pitch' }
  | { kind: 'corniche' }
  | { kind: 'stadium_gate' }
  | { kind: 'race_start' }
  | { kind: 'own_house' }
  | { kind: 'owned_land'; prop: PropertyItem }
  | { kind: 'car' }
  | { kind: 'remote_car'; player: GroundsRemotePlayer }
  | { kind: 'remote_house'; player: GroundsRemotePlayer };

function buildExteriorHouseMesh(tier: number, accentHex: string): THREE.Group {
  const g = new THREE.Group();
  const scale = tier >= 4 ? 1.48 : tier === 3 ? 1.28 : tier === 2 ? 1.12 : 0.88;
  const w = 10 * scale;
  const d = 8 * scale;
  const h = tier >= 4 ? 5.6 : tier === 3 ? 4.8 : tier === 2 ? 4.0 : 3.3;

  const lawn = new THREE.Mesh(
    new THREE.BoxGeometry(w + 5.5, 0.08, d + 6.5),
    new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.92 })
  );
  lawn.position.y = 0.02;
  lawn.receiveShadow = true;
  g.add(lawn);

  const path = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.1, d / 2 + 3.2),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.8 })
  );
  path.position.set(0, 0.04, -d / 2 - 1.5);
  g.add(path);

  const wallMat = new THREE.MeshStandardMaterial({
    color: tier >= 4 ? '#0f172a' : '#f8fafc',
    roughness: tier >= 4 ? 0.35 : 0.7,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2 + 0.06;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const roofMat = new THREE.MeshStandardMaterial({
    color: tier >= 4 ? '#1e293b' : '#334155',
    roughness: 0.45,
    metalness: 0.25,
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.48, d + 0.8), roofMat);
  roof.position.y = h + 0.28;
  roof.castShadow = true;
  g.add(roof);

  // Pitched Architectural Roof Crown (White Cottage Blue-Gray Shingle Roof / Modern Navy Mansion Balconies)
  if (tier < 4) {
    const pitchedRoof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.64, 2.5, 4),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 })
    );
    pitchedRoof.position.y = h + 1.65;
    pitchedRoof.rotation.y = Math.PI / 4;
    pitchedRoof.castShadow = true;
    g.add(pitchedRoof);
  } else {
    // Modern Dark Navy & White Mansion with Glass Balconies (matches Image 15)
    [-w * 0.32, w * 0.32].forEach((bx) => {
      const balcFloor = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, 0.14, 1.4),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 })
      );
      balcFloor.position.set(bx, h * 0.55, -d / 2 - 0.68);
      const balcGlass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, 0.72, 0.08),
        new THREE.MeshPhysicalMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.45 })
      );
      balcGlass.position.set(bx, h * 0.55 + 0.42, -d / 2 - 1.32);
      g.add(balcFloor, balcGlass);
    });
  }

  const goldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.25, 0.16, d + 0.25),
    new THREE.MeshStandardMaterial({ color: tier >= 4 ? '#f8fafc' : '#cbd5e1', metalness: 0.3, roughness: 0.3 })
  );
  goldTrim.position.y = h + 0.04;
  g.add(goldTrim);

  // Front Landscaped Hedges
  [-w * 0.36, w * 0.36].forEach((hx) => {
    const hedge = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.65, 0.75),
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.85 })
    );
    hedge.position.set(hx, 0.35, -d / 2 - 0.55);
    g.add(hedge);
  });

  if (tier >= 2) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.44, h * 0.78, d * 0.65), wallMat);
    wing.position.set(w * 0.65, (h * 0.78) / 2 + 0.06, 0.4);
    wing.castShadow = true;
    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.3, d * 0.7), roofMat);
    wingRoof.position.set(w * 0.65, h * 0.78 + 0.2, 0.4);
    g.add(wing, wingRoof);
  }

  const doorMat = new THREE.MeshStandardMaterial({ color: tier >= 4 ? '#38bdf8' : '#2563eb', roughness: 0.4 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 0.16), doorMat);
  door.position.set(0, 1.22, -d / 2 - 0.04);
  g.add(door);

  const winMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    emissive: '#38bdf8',
    emissiveIntensity: 0.55,
    roughness: 0.15,
  });
  [-w * 0.28, w * 0.28].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.35, 0.12), winMat);
    win.position.set(wx, 2.1, -d / 2 - 0.04);
    g.add(win);
  });

  if (tier >= 4) {
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 });
    [-1.4, 1.4].forEach((px) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, h, 12), pillarMat);
      col.position.set(px, h / 2 + 0.06, -d / 2 - 0.85);
      col.castShadow = true;
      g.add(col);
    });
  }

  if (tier >= 3) {
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.18, 3.6),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
    );
    rim.position.set(-w * 0.65, 0.1, 0.8);
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(5.1, 2.9),
      new THREE.MeshStandardMaterial({
        color: '#06b6d4',
        emissive: '#0284c7',
        emissiveIntensity: 0.4,
        roughness: 0.12,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(-w * 0.65, 0.2, 0.8);
    g.add(rim, water);
  }

  return g;
}

function buildShopBuilding(
  w: number,
  h: number,
  d: number,
  bodyColor: string,
  awningColor: string
): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72 });
  const floorMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
  });

  // Walkable Interior Floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), floorMat);
  floor.position.y = 0.04;
  floor.receiveShadow = true;

  // Back, Left, Right Walls & Roof
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), wallMat);
  backWall.position.set(0, h / 2, -d / 2 + 0.125);
  backWall.castShadow = true;

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, d), wallMat);
  leftWall.position.set(-w / 2 + 0.125, h / 2, 0);
  leftWall.castShadow = true;

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, d), wallMat);
  rightWall.position.set(w / 2 - 0.125, h / 2, 0);
  rightWall.castShadow = true;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.34, d + 0.45), wallMat);
  roof.position.set(0, h - 0.14, 0);
  roof.castShadow = true;

  // Glowing Architectural Neon Roof Trim + Modern Front Columns
  const roofNeonTrim = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.52, 0.18, d + 0.52),
    new THREE.MeshStandardMaterial({ color: awningColor, emissive: awningColor, emissiveIntensity: 0.75, roughness: 0.25 })
  );
  roofNeonTrim.position.set(0, h + 0.06, 0);
  const colMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.25 });
  const doorW = 3.2;
  [-doorW / 2 - 0.18, doorW / 2 + 0.18].forEach((cx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.36), colMat);
    pillar.position.set(cx, h / 2, d / 2 - 0.04);
    g.add(pillar);
  });
  g.add(roofNeonTrim);

  // Front Wall with Wide Open Entrance Doorway (doorW = 3.2m) + Glass Storefront Windows
  const sideW = Math.max(1.2, (w - doorW) / 2);
  const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, 0.2), glassMat);
  frontLeft.position.set(-(doorW / 2 + sideW / 2), h / 2, d / 2 - 0.1);
  const frontRight = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, 0.2), glassMat);
  frontRight.position.set(doorW / 2 + sideW / 2, h / 2, d / 2 - 0.1);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, Math.max(0.8, h - 3.1), 0.25), wallMat);
  lintel.position.set(0, h - Math.max(0.8, h - 3.1) / 2, d / 2 - 0.1);

  // Interior Cashier Counter & Display Shelves
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.45, 0.95, 0.75),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 })
  );
  counter.position.set(0, 0.48, -d / 2 + 1.4);
  const shelfL = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 1.8, d * 0.52),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 })
  );
  shelfL.position.set(-w / 2 + 0.65, 0.9, -0.2);
  const shelfR = shelfL.clone();
  shelfR.position.set(w / 2 - 0.65, 0.9, -0.2);

  // Interior Ceiling Light Strip
  const lightStrip = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.55, 0.08, 0.4),
    new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.2 })
  );
  lightStrip.position.set(0, h - 0.32, 0);

  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.8, 0.35, 1.9),
    new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.55 })
  );
  awning.position.set(0, h * 0.78, d / 2 + 0.85);
  awning.castShadow = true;

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.72, 0.8, 0.24),
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: awningColor,
      emissiveIntensity: 0.55,
    })
  );
  sign.position.set(0, h + 0.55, d / 2 - 0.2);

  g.add(
    floor,
    backWall,
    leftWall,
    rightWall,
    roof,
    frontLeft,
    frontRight,
    lintel,
    counter,
    shelfL,
    shelfR,
    lightStrip,
    awning,
    sign
  );
  return g;
}

function buildFuelStationMesh(): THREE.Group {
  const g = new THREE.Group();
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(13, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 })
  );
  pad.position.y = 0.05;
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 0.45, 7.5),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4, metalness: 0.2 })
  );
  canopy.position.set(0, 4.3, 0);
  canopy.castShadow = true;
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(11.7, 0.18, 7.7),
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      emissive: '#eab308',
      emissiveIntensity: 0.7,
    })
  );
  trim.position.set(0, 4.55, 0);

  const colMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
  [
    [-4.2, -2.5],
    [4.2, -2.5],
    [-4.2, 2.5],
    [4.2, 2.5],
  ].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 10), colMat);
    col.position.set(cx, 2.1, cz);
    g.add(col);
  });

  // 2 Fuel Dispensers
  const pumpMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.35 });
  [-2.2, 2.2].forEach((px) => {
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.65, 0.55), pumpMat);
    pump.position.set(px, 0.88, 0);
    g.add(pump);
  });

  g.add(pad, canopy, trim);
  return g;
}

function buildLandPropertyMesh(prop: PropertyItem, accentHex: string): THREE.Group {
  if (prop.buildType === 'small_house') {
    return buildExteriorHouseMesh(2, accentHex);
  }
  if (prop.buildType === 'luxury_mansion') {
    return buildExteriorHouseMesh(4, accentHex);
  }

  const g = new THREE.Group();

  if (prop.buildType === 'commercial_shops') {
    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(16.5, 0.1, 11.5),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 })
    );
    plaza.position.y = 0.05;
    plaza.receiveShadow = true;
    g.add(plaza);

    const shopBody = new THREE.Mesh(
      new THREE.BoxGeometry(14.6, 4.4, 7.2),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 })
    );
    shopBody.position.set(0, 2.25, -0.6);
    shopBody.castShadow = true;
    shopBody.receiveShadow = true;
    g.add(shopBody);

    const roofSign = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 1.05, 0.4),
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        emissive: '#38bdf8',
        emissiveIntensity: 0.65,
      })
    );
    roofSign.position.set(0, 5.0, 2.8);
    g.add(roofSign);

    const storeColors = ['#0ea5e9', '#10b981', '#f59e0b'];
    [-4.5, 0, 4.5].forEach((sx, idx) => {
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(3.7, 2.5, 0.14),
        new THREE.MeshStandardMaterial({
          color: '#bae6fd',
          emissive: storeColors[idx],
          emissiveIntensity: 0.35,
          roughness: 0.15,
        })
      );
      glass.position.set(sx, 1.5, 3.05);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(4.1, 0.3, 1.6),
        new THREE.MeshStandardMaterial({ color: storeColors[idx], roughness: 0.5 })
      );
      awning.position.set(sx, 3.05, 3.6);
      awning.castShadow = true;
      g.add(glass, awning);
    });
    return g;
  }

  if (prop.buildType === 'restaurant') {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(15.5, 0.12, 12.0),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.8 })
    );
    deck.position.y = 0.06;
    deck.receiveShadow = true;
    g.add(deck);

    const restBldg = buildShopBuilding(11.8, 4.6, 7.6, '#881337', '#f59e0b');
    restBldg.position.set(0, 0.08, -1.2);
    g.add(restBldg);

    // Outdoor Cafe Patio Tables + Umbrellas
    const tableMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const umbMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.65 });
    [-3.6, 0, 3.6].forEach((tx) => {
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.15, 0.85, 12), tableMat);
      table.position.set(tx, 0.5, 4.1);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 8), tableMat);
      pole.position.set(tx, 1.4, 4.1);
      const umb = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.45, 10), umbMat);
      umb.position.set(tx, 2.5, 4.1);
      g.add(table, pole, umb);
    });
    return g;
  }

  if (prop.buildType === 'cafe') {
    const patio = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.1, 10.5),
      new THREE.MeshStandardMaterial({ color: '#44403c', roughness: 0.8 })
    );
    patio.position.y = 0.05;
    const cafeBldg = buildShopBuilding(10.5, 4.0, 6.2, '#78350f', '#fbbf24');
    cafeBldg.position.set(0, 0.08, -1.2);
    g.add(patio, cafeBldg);
    [-3.2, 0, 3.2].forEach((tx) => {
      const table = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.14, 0.78, 12),
        new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.45 })
      );
      table.position.set(tx, 0.45, 3.4);
      g.add(table);
    });
    return g;
  }

  if (prop.buildType === 'gym') {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(15.5, 0.1, 11.5),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.82 })
    );
    pad.position.y = 0.05;
    const gymBldg = buildShopBuilding(12.5, 4.9, 7.6, '#0f172a', '#10b981');
    gymBldg.position.set(0, 0.08, -0.5);
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 5.7, 3.2);
    g.add(pad, gymBldg, bar);
    return g;
  }

  if (prop.buildType === 'showroom') {
    const lot = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 0.1, 13.0),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.75 })
    );
    lot.position.y = 0.05;
    const glassHall = buildShopBuilding(14.0, 4.8, 7.5, '#0284c7', '#facc15');
    glassHall.position.set(0, 0.08, -1.2);
    const carA = createLuxuryCarModel('#dc2626', 'spoiler');
    carA.position.set(-3.4, 0.1, 4.2);
    carA.rotation.y = 0.25;
    const carB = createLuxuryCarModel('#f59e0b', 'stripes');
    carB.position.set(3.4, 0.1, 4.2);
    carB.rotation.y = -0.25;
    g.add(lot, glassHall, carA, carB);
    return g;
  }

  if (prop.buildType === 'private_pitch') {
    const baseLot = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 0.08, 13.5),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 })
    );
    baseLot.position.y = 0.04;
    const turf = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 0.12, 10.6),
      new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.88 })
    );
    turf.position.y = 0.07;
    turf.receiveShadow = true;
    const lineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
    const mid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 10.2), lineMat);
    mid.position.set(0, 0.14, 0);
    g.add(baseLot, turf, mid);

    // Miniature Goals at East & West ends
    const gPostMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4 });
    [-6.9, 6.9].forEach((gx) => {
      const gNet = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.8, 3.6),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', wireframe: true, transparent: true, opacity: 0.45 })
      );
      gNet.position.set(gx, 0.95, 0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.7), gPostMat);
      bar.position.set(gx, 1.85, 0);
      g.add(gNet, bar);
    });

    // Academy Clubhouse Booth & Floodlights
    const kiosk = buildShopBuilding(4.5, 2.9, 2.8, '#1e3a8a', '#10b981');
    kiosk.position.set(0, 0.08, -5.6);
    g.add(kiosk);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#facc15',
      emissiveIntensity: 1.4,
    });
    [
      [-7.8, -5.6],
      [7.8, -5.6],
      [-7.8, 5.6],
      [7.8, 5.6],
    ].forEach(([lx, lz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.2, 8), poleMat);
      pole.position.set(lx, 2.6, lz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 0.4), lampMat);
      lamp.position.set(lx, 5.25, lz);
      g.add(pole, lamp);
    });

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 12),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25 })
    );
    ball.position.set(0, 0.36, 0);
    g.add(ball);
    return g;
  }

  // Vacant Purchased Land ('none') with wooden fence + construction sign
  const dirt = new THREE.Mesh(
    new THREE.BoxGeometry(13.5, 0.08, 11.5),
    new THREE.MeshStandardMaterial({ color: '#78553a', roughness: 0.96 })
  );
  dirt.position.y = 0.04;
  dirt.receiveShadow = true;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 0.1, 6.5),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9 })
  );
  slab.position.y = 0.07;
  g.add(dirt, slab);

  const fenceMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85 });
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 0.22), fenceMat);
  signPost.position.set(0, 1.2, 4.8);
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.15, 0.16),
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      emissive: '#f59e0b',
      emissiveIntensity: 0.5,
    })
  );
  signBoard.position.set(0, 2.1, 4.85);
  g.add(signPost, signBoard);

  [
    [-6.2, -5.2],
    [6.2, -5.2],
    [-6.2, 5.2],
    [6.2, 5.2],
  ].forEach(([fx, fz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.1, 0.24), fenceMat);
    post.position.set(fx, 0.55, fz);
    g.add(post);
  });

  return g;
}

export default function Grounds3D({
  career,
  token,
  onExit,
  onOpenPhone,
  onOpenOwnHouse,
  onBuyPhoneModel,
  onPlayerSleep,
  onPlayWithKidsPitch,
  onCollectSecret,
  onJoinChallengeRoom,
  onBuyCar,
  onCityPurchase,
  onMiniPitchGoal,
  onFamilyActivity,
  onCompleteDailyMission,
  onCustomizeCar,
  onUpdateCarVitals,
  onUpdateCareer,
}: Grounds3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [deviceMode] = useDeviceMode();
  const [activeStore, setActiveStore] = useState<ActiveStoreModal>('none');
  const [nearTarget, setNearTarget] = useState<NearInteractTarget>({ kind: 'none' });
  const [inVehicle, setInVehicle] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [selectedCarId, setSelectedCarId] = useState<string | null>(() => {
    const owned = [...career.cars].reverse().find((c) => c.owned);
    return owned?.id ?? null;
  });
  const [carCategoryFilter, setCarCategoryFilter] = useState<'all' | 'eco' | 'family' | 'sport'>('all');
  const [familyInCar, setFamilyInCar] = useState(false);
  const [familyPickerOpen, setFamilyPickerOpen] = useState(false);
  const [selectedFamilyKeys, setSelectedFamilyKeys] = useState<string[]>(() => [
    'spouse',
    ...career.family.children.map((c) => c.id),
  ]);
  const selectedFamilyKeysRef = useRef<string[]>(selectedFamilyKeys);
  selectedFamilyKeysRef.current = selectedFamilyKeys;
  const [isSwimmingSea, setIsSwimmingSea] = useState(false);
  const isSwimmingSeaRef = useRef(false);

  // Open-World Dynamic Day/Night, Weather, Race, Districts, Chat & Multiplayer Modals
  const [timeMode, setTimeMode] = useState<'auto' | 'day' | 'sunset' | 'night'>('auto');
  const [isRaining, setIsRaining] = useState(false);
  const [districtLabel, setDistrictLabel] = useState('الحي التجاري');
  const [raceState, setRaceState] = useState<{ active: boolean; checkpoint: number; timeLeft: number }>({
    active: false,
    checkpoint: 0,
    timeLeft: 0,
  });
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<GroundsChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [selectedRemotePlayer, setSelectedRemotePlayer] = useState<GroundsRemotePlayer | null>(null);
  const [ridingWithAccountId, setRidingWithAccountId] = useState<string | null>(null);
  const ridingWithAccountIdRef = useRef<string | null>(null);
  ridingWithAccountIdRef.current = ridingWithAccountId;
  const [speechBubbles, setSpeechBubbles] = useState<Record<string, { text: string; expiresAt: number }>>({});
  const [bubbleTick, setBubbleTick] = useState(0);
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingGroundsChallenge | null>(null);
  const [incomingHouseInvite, setIncomingHouseInvite] = useState<IncomingHouseInvite | null>(null);
  const [incomingRestaurantInvite, setIncomingRestaurantInvite] = useState<IncomingHouseInvite | null>(null);
  const [quickPhoneBarOpen, setQuickPhoneBarOpen] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [quickPhoneTab, setQuickPhoneTab] = useState<'missions' | 'status' | 'online' | 'settings'>('missions');
  const [camSensitivity, setCamSensitivity] = useState<number>(1.0);
  const camSensitivityRef = useRef(1.0);
  camSensitivityRef.current = camSensitivity;
  const [juiceBanner, setJuiceBanner] = useState<string | null>(null);
  const [claimedQuickMissions, setClaimedQuickMissions] = useState<Record<string, boolean>>({});
  const [records, setRecords] = useState<{
    bestJumpSec: number;
    bestDriftSec: number;
    bestChallengeSec: number;
    cratesSmashed: number;
  }>(() => {
    try {
      const saved = localStorage.getItem(`psk_records_${career.id}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return { bestJumpSec: 0, bestDriftSec: 0, bestChallengeSec: 0, cratesSmashed: 0 };
  });
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const updateRecord = (patch: Partial<typeof records>) => {
    setRecords((prev) => {
      const next = {
        bestJumpSec: Math.max(prev.bestJumpSec, patch.bestJumpSec ?? 0),
        bestDriftSec: Math.max(prev.bestDriftSec, patch.bestDriftSec ?? 0),
        bestChallengeSec:
          patch.bestChallengeSec && (prev.bestChallengeSec === 0 || patch.bestChallengeSec < prev.bestChallengeSec)
            ? patch.bestChallengeSec
            : prev.bestChallengeSec,
        cratesSmashed: prev.cratesSmashed + (patch.cratesSmashed ?? 0),
      };
      try {
        localStorage.setItem(`psk_records_${career.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  const showJuice = (msg: string) => {
    setJuiceBanner(msg);
    window.setTimeout(() => setJuiceBanner((cur) => (cur === msg ? null : cur)), 3000);
  };
  const nitroHoldRef = useRef(false);
  const driftHoldRef = useRef(false);
  const pulseRequestRef = useRef(false);
  const superJumpRequestRef = useRef(false);
  const superDashRequestRef = useRef(false);
  const streetChallengeRequestRef = useRef(false);
  const [funMode, setFunMode] = useState(false);
  const funModeRef = useRef(false);
  funModeRef.current = funMode;
  const [isFoggy, setIsFoggy] = useState(false);
  const isFoggyRef = useRef(false);
  isFoggyRef.current = isFoggy;
  const cityJobStartReqRef = useRef(false);
  const cityJobCancelReqRef = useRef(false);
  const [cityJobUi, setCityJobUi] = useState<{
    active: boolean;
    title: string;
    targetName: string;
    timeLeft: number;
    reward: number;
    dist: number;
  } | null>(null);
  const [jobsDoneCount, setJobsDoneCount] = useState(0);
  const [streetChallengeUi, setStreetChallengeUi] = useState<{
    active: boolean;
    timeLeft: number;
    reward: number;
  }>({ active: false, timeLeft: 0, reward: 0 });

  const [remotePlayers, setRemotePlayers] = useState<GroundsRemotePlayer[]>([]);
  const [visitingGuest, setVisitingGuest] = useState<HouseVisitorConfig | null>(null);
  const [enteredShop, setEnteredShop] = useState<EnterableShopKind | null>(null);
  const [graphicsQuality, setGraphicsQuality] = useState<'low' | 'medium' | 'high'>('high');
  const graphicsQualityRef = useRef<'low' | 'medium' | 'high'>('high');
  graphicsQualityRef.current = graphicsQuality;
  const [customHousePreview, setCustomHousePreview] = useState<PropertyItem | null>(null);
  const [badgeAnchors, setBadgeAnchors] = useState<
    Array<{ id: string; label: string; sub: string; playerAccountId?: string }>
  >([]);

  const ownedLandProps = useMemo(
    () => career.properties.filter((p) => p.kind === 'land' && p.owned),
    [career.properties]
  );
  const landSignature = useMemo(
    () => ownedLandProps.map((p) => `${p.id}:${p.buildType}:${p.tier}`).join('|'),
    [ownedLandProps]
  );
  const ownedLandPropsRef = useRef<PropertyItem[]>(ownedLandProps);
  ownedLandPropsRef.current = ownedLandProps;
  const claimedLandBonusRef = useRef<Set<string>>(new Set());
  const collectedSecretsRef = useRef<Set<string>>(new Set(career.collectedSecrets ?? []));
  useEffect(() => {
    (career.collectedSecrets ?? []).forEach((s) => collectedSecretsRef.current.add(s));
  }, [career.collectedSecrets]);

  const timeModeRef = useRef(timeMode);
  timeModeRef.current = timeMode;
  const isRainingRef = useRef(isRaining);
  isRainingRef.current = isRaining;
  const raceStartRequestRef = useRef(false);
  const summonCarRequestRef = useRef(false);

  const badgeDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const remotePlayersRef = useRef<GroundsRemotePlayer[]>([]);
  remotePlayersRef.current = remotePlayers;

  const activeHouse =
    career.properties.find((p) => p.id === career.activeHouseId) ?? career.properties[0];
  const ownedCars = useMemo(() => career.cars.filter((c) => c.owned), [career.cars]);
  const activeCar = useMemo(() => {
    const found = ownedCars.find((c) => c.id === selectedCarId) ?? ownedCars[ownedCars.length - 1];
    return found ?? null;
  }, [ownedCars, selectedCarId]);

  const [fuelUi, setFuelUi] = useState<number>(activeCar?.fuel ?? 100);
  const [conditionUi, setConditionUi] = useState<number>(activeCar?.condition ?? 100);
  const fuelRef = useRef(activeCar?.fuel ?? 100);
  const conditionRef = useRef(activeCar?.condition ?? 100);
  useEffect(() => {
    const nextFuel = activeCar?.fuel ?? 100;
    const nextCond = activeCar?.condition ?? 100;
    fuelRef.current = nextFuel;
    conditionRef.current = nextCond;
    setFuelUi(Math.round(nextFuel));
    setConditionUi(Math.round(nextCond));
  }, [activeCar?.id, activeCar?.fuel, activeCar?.condition]);

  const inVehicleRef = useRef(false);
  inVehicleRef.current = inVehicle;
  const activeCarRef = useRef(activeCar);
  activeCarRef.current = activeCar;
  const familyInCarRef = useRef(false);
  familyInCarRef.current = familyInCar;
  const nearTargetRef = useRef<NearInteractTarget>({ kind: 'none' });
  nearTargetRef.current = nearTarget;

  const moveInputRef = useRef({ x: 0, z: 0 });
  const wsRef = useRef<WebSocket | null>(null);
  const actionTriggerRef = useRef({ shoot: false, toggleCar: false, interact: false });

  const callbacksRef = useRef({
    onOpenOwnHouse,
    onMiniPitchGoal,
    onCityPurchase,
    onFamilyActivity,
    onCompleteDailyMission,
    onUpdateCarVitals,
    onCollectSecret,
    onJoinChallengeRoom,
    onUpdateCareer,
  });
  callbacksRef.current = {
    onOpenOwnHouse,
    onMiniPitchGoal,
    onCityPurchase,
    onFamilyActivity,
    onCompleteDailyMission,
    onUpdateCarVitals,
    onCollectSecret,
    onJoinChallengeRoom,
    onUpdateCareer,
  };

  useEffect(() => {
    tryUnlockOrientation();
  }, [deviceMode]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  // Persistent WebSocket synchronization for The Grounds Open World
  const playerTransformRef = useRef({ x: 0, z: 12, rotY: Math.PI });
  useEffect(() => {
    if (!token) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let closed = false;
    let reconnectTimer = 0;

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
        ws.send(
          JSON.stringify({
            type: 'grounds:join',
            careerId: career.id,
            x: playerTransformRef.current.x,
            z: playerTransformRef.current.z,
            rotY: playerTransformRef.current.rotY,
            inVehicle: inVehicleRef.current,
            carColorHex:
              activeCarRef.current?.customColorHex ?? activeCarRef.current?.colorHex ?? '#0284c7',
            carName: activeCarRef.current?.name ?? 'سيارة تجربة',
          })
        );
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            players?: GroundsRemotePlayer[];
            message?: string;
            id?: string;
            senderAccountId?: string;
            senderName?: string;
            text?: string;
            timestamp?: number;
            challengeId?: string;
            fromAccountId?: string;
            fromName?: string;
            fromOvr?: number;
            clubId?: string;
            roomCode?: string;
            inviteId?: string;
            host?: GroundsRemotePlayer;
          };
          if (msg.type === 'grounds:state' && Array.isArray(msg.players)) {
            const others = msg.players.filter((p) => p.careerId !== career.id);
            setRemotePlayers(others);
          } else if (msg.type === 'grounds:gather' && msg.message) {
            showToast(msg.message);
            soundFX.playChime();
          } else if (msg.type === 'grounds:chat' && msg.text && msg.senderName) {
            const chatMsg: GroundsChatMessage = {
              id: msg.id ?? `gc_${Date.now()}`,
              senderAccountId: msg.senderAccountId ?? '',
              senderName: msg.senderName,
              text: msg.text,
              timestamp: msg.timestamp ?? Date.now(),
            };
            setChatMessages((prev) => [...prev, chatMsg].slice(-40));
            const bubbleKey = msg.senderAccountId || (msg.senderName === career.profile.fullName ? 'self' : '');
            if (bubbleKey) {
              setSpeechBubbles((prev) => ({
                ...prev,
                [bubbleKey]: { text: msg.text!, expiresAt: Date.now() + 7500 },
              }));
              window.setTimeout(() => setBubbleTick((t) => t + 1), 7600);
            }
          } else if (msg.type === 'grounds:challenge_incoming' && msg.fromAccountId && msg.fromName) {
            setIncomingChallenge({
              challengeId: msg.challengeId ?? '',
              fromAccountId: msg.fromAccountId,
              fromName: msg.fromName,
              fromOvr: msg.fromOvr ?? 75,
              clubId: msg.clubId ?? 'al_hilal',
            });
            soundFX.playChime();
          } else if (msg.type === 'grounds:challenge_started' && msg.roomCode) {
            showToast(`⚔️ بدأت المواجهة! جارٍ الدخول للغرفة ${msg.roomCode}...`);
            callbacksRef.current.onJoinChallengeRoom?.(msg.roomCode);
          } else if (msg.type === 'grounds:house_invite_incoming' && msg.host) {
            setIncomingHouseInvite({
              inviteId: msg.inviteId ?? '',
              host: msg.host,
            });
            soundFX.playChime();
          } else if (msg.type === 'grounds:house_invite_open' && msg.host) {
            const h = msg.host;
            setVisitingGuest({
              ownerAccountId: h.accountId,
              ownerName: h.playerName,
              clubId: h.clubId,
              jerseyNumber: 10,
              houseTier: h.houseTier,
              houseName: h.houseName,
              trophiesCount: h.trophiesCount,
              carColorHex: h.carColorHex,
              carName: h.carName,
              likesCount: h.houseLikes ?? 0,
              ratingAvg: h.houseRating ?? 5.0,
            });
          } else if (msg.type === 'grounds:restaurant_invite_incoming' && msg.host) {
            setIncomingRestaurantInvite({
              inviteId: msg.inviteId ?? '',
              host: msg.host,
            });
            soundFX.playChime();
          } else if (msg.type === 'grounds:restaurant_invite_open' && msg.host) {
            setEnteredShop('restaurant');
            showToast(`🍽️ دخلت مطعم النخبة مع ${msg.host.playerName}!`);
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(reconnectTimer);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'grounds:leave' }));
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [token, career.id]);

  // Keep badge anchor list synced with landmarks, owned built lands, online friends & their houses
  useEffect(() => {
    const anchors: Array<{ id: string; label: string; sub: string; playerAccountId?: string }> = [
      { id: 'self_player', label: career.profile.fullName, sub: '' },
      { id: 'own_house', label: `منزلك: ${activeHouse.name}`, sub: 'اضغط دخول' },
      { id: 'phone_store_bldg', label: '📱 متجر الجوالات الذكية', sub: 'شراء وترقية الجوال' },
      { id: 'toy_store_bldg', label: '🧸 متجر الألعاب والهدايا', sub: 'ألعاب وهدايا للأبناء' },
      { id: 'electronics_store_bldg', label: '💻 متجر الأجهزة الإلكترونية', sub: 'سوني 1-5، PC، لابتوب، ساعة' },
      { id: 'furniture_store_bldg', label: '🛋️ معرض الأثاث والأسرة', sub: 'كنب، طاولات، أسرة، ديكور' },
      { id: 'clothing_store_bldg', label: '👔 متجر الأزياء والملابس', sub: 'ثياب، بدل، أطقم للعائلة' },
      { id: 'mosque_bldg', label: '🕌 المسجد الكبير', sub: 'أداء الصلوات الخمس' },
      { id: 'dealership_bldg', label: '🚗 معرض السيارات الفاخرة', sub: 'شراء وتعديل السيارات' },
      { id: 'grocery_bldg', label: '🛒 البقالة', sub: 'مشروبات ومقاضي' },
      { id: 'restaurant_bldg', label: '🍽️ المطعم', sub: 'وجبات وطاقة' },
      { id: 'market_bldg', label: '🏬 المول التجاري', sub: 'تسوق وشهرة' },
      { id: 'school_bldg', label: '🏫 مدرسة الأبطال', sub: 'توصيل الأبناء' },
      { id: 'fuel_bldg', label: '⛽ محطة الوقود والصيانة', sub: 'وقود وتصليح' },
      { id: 'corniche_bldg', label: '🏖️ الكورنيش والشاطئ', sub: 'نزهة عائلية وسباحة' },
      { id: 'stadium_bldg', label: '🏟️ بوابة الملعب والصحافة', sub: 'مقابلات وجماهير' },
      { id: 'race_bldg', label: '🏁 سباق المدينة الزمني', sub: 'تحدي السيارات' },
    ];
    ownedLandProps.forEach((lp) => {
      const sub =
        lp.buildType === 'none'
          ? 'أرضك جاهزة للبناء من قائمة العقارات'
          : lp.buildType === 'private_pitch'
            ? `أكاديميتك الخاصة · +${lp.trainingBonus}% تدريب`
            : lp.buildType === 'commercial_shops'
              ? `مجمعك التجاري · +$${lp.weeklyIncome.toLocaleString()}/أسبوع`
              : lp.buildType === 'restaurant'
                ? `مطعمك الفاخر · +$${lp.weeklyIncome.toLocaleString()}/أسبوع`
                : lp.buildType === 'cafe'
                  ? `كافيه النجم · +$${lp.weeklyIncome.toLocaleString()}/أسبوع`
                  : lp.buildType === 'gym'
                    ? `نادي اللياقة · +$${lp.weeklyIncome.toLocaleString()}/أسبوع`
                    : lp.buildType === 'showroom'
                      ? `معرض السيارات · +$${lp.weeklyIncome.toLocaleString()}/أسبوع`
                      : 'منزلك المبني على الأرض · اضغط [E] للدخول';
      anchors.push({
        id: `land_${lp.id}`,
        label: `🏗️ ${lp.name}`,
        sub,
      });
    });
    remotePlayers.slice(0, REMOTE_HOUSE_PLOTS.length).forEach((rp) => {
      anchors.push({
        id: `rp_${rp.accountId}`,
        label: `${rp.playerName} (انقر للتفاعل)`,
        sub: rp.inVehicle ? `يقود سيارة · ${rp.ovr} OVR` : `${rp.ovr} OVR · ★${rp.fame ?? 20}`,
        playerAccountId: rp.accountId,
      });
      anchors.push({
        id: `house_${rp.accountId}`,
        label: `منزل ${rp.playerName}`,
        sub: `❤️${rp.houseLikes ?? 0} ★${(rp.houseRating ?? 5).toFixed(1)} · ${rp.houseName}`,
      });
    });
    setBadgeAnchors(anchors);
  }, [remotePlayers, activeHouse.name, ownedLandProps]);

  const activeHouseTier = activeHouse.tier;
  const activeCarColor = activeCar?.customColorHex ?? activeCar?.colorHex ?? '#0284c7';
  const activeCarAccent = activeCar?.customAccent ?? 'none';
  const careerClub = getClubById(career.contract.clubId);

  // Main Three.js Open-World City Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#7dd3fc');
    scene.fog = new THREE.Fog('#bae6fd', 115, 295);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 600);
    const camera = new THREE.PerspectiveCamera(initAspect < 1 ? 64 : 54, initAspect, 0.2, 420);
    camera.position.set(0, 6.5, 22);

    const hemi = new THREE.HemisphereLight('#fef9c3', '#1e3a2f', 0.95);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fffbeb', 1.45);
    sun.position.set(42, 65, 36);
    sun.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 240;
      sun.shadow.camera.left = -115;
      sun.shadow.camera.right = 115;
      sun.shadow.camera.top = 115;
      sun.shadow.camera.bottom = -115;
    }
    scene.add(sun);

    const grassTex = createGrassTexture(maxAniso, 48, 48);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(560, 560),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const asphaltTexNS = createAsphaltTexture(maxAniso, 1, 20);
    const asphaltTexEW = createAsphaltTexture(maxAniso, 1, 20);
    asphaltTexEW.rotation = Math.PI / 2;
    asphaltTexEW.center.set(0.5, 0.5);
    const roadMatNS = new THREE.MeshStandardMaterial({ map: asphaltTexNS, roughness: 0.85 });
    const roadMatEW = new THREE.MeshStandardMaterial({ map: asphaltTexEW, roughness: 0.85 });
    const curbTex = createSidewalkTexture(maxAniso, 3, 3);
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.75 });
    const laneDashMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.55 });
    const crosswalkMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 });

    // Main wide avenues (completely clear of obstacles!)
    const nsRoad = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.04, 260), roadMatNS);
    nsRoad.position.y = 0.02;
    nsRoad.receiveShadow = true;
    const ewRoad = new THREE.Mesh(new THREE.BoxGeometry(260, 0.04, 12.5), roadMatEW);
    ewRoad.position.y = 0.021;
    ewRoad.receiveShadow = true;
    scene.add(nsRoad, ewRoad);

    // Outer Ring Boulevard avenues at +/- 96
    const ringNorth = new THREE.Mesh(new THREE.BoxGeometry(204, 0.04, 11), roadMatEW);
    ringNorth.position.set(0, 0.02, -96);
    const ringSouth = new THREE.Mesh(new THREE.BoxGeometry(204, 0.04, 11), roadMatEW);
    ringSouth.position.set(0, 0.02, 96);
    const ringWest = new THREE.Mesh(new THREE.BoxGeometry(11, 0.04, 204), roadMatNS);
    ringWest.position.set(-96, 0.02, 0);
    const ringEast = new THREE.Mesh(new THREE.BoxGeometry(11, 0.04, 204), roadMatNS);
    ringEast.position.set(96, 0.02, 0);
    ringNorth.receiveShadow = true;
    ringSouth.receiveShadow = true;
    ringWest.receiveShadow = true;
    ringEast.receiveShadow = true;
    scene.add(ringNorth, ringSouth, ringWest, ringEast);

    // Dashed lane markings along main avenues (skipping central intersection)
    for (let d = -120; d <= 120; d += 8) {
      if (Math.abs(d) < 9) continue;
      const dashNS = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 3.6), laneDashMat);
      dashNS.position.set(0, 0.048, d);
      const dashEW = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.015, 0.24), laneDashMat);
      dashEW.position.set(d, 0.048, 0);
      scene.add(dashNS, dashEW);
    }

    // Crisp crosswalk stripes around the open central intersection
    [-4.2, -2.1, 0, 2.1, 4.2].forEach((offset) => {
      const cwN = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.015, 2.2), crosswalkMat);
      cwN.position.set(offset, 0.048, -7.8);
      const cwS = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.015, 2.2), crosswalkMat);
      cwS.position.set(offset, 0.048, 7.8);
      const cwW = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.015, 0.95), crosswalkMat);
      cwW.position.set(-7.8, 0.048, offset);
      const cwE = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.015, 0.95), crosswalkMat);
      cwE.position.set(7.8, 0.048, offset);
      scene.add(cwN, cwS, cwW, cwE);
    });

    // Scenic Plaza Park & Golden Ball Monument placed OFF the road at PLAZA_CENTER_POS (14, 0, 14)
    const plazaCircle = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 5.5, 0.06, 24),
      curbMat
    );
    plazaCircle.position.set(PLAZA_CENTER_POS.x, 0.03, PLAZA_CENTER_POS.z);
    plazaCircle.receiveShadow = true;
    scene.add(plazaCircle);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 1.7, 1.4, 16),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35 })
    );
    pedestal.position.set(PLAZA_CENTER_POS.x, 0.75, PLAZA_CENTER_POS.z);
    const monumentBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshPhysicalMaterial({ color: '#facc15', metalness: 0.9, roughness: 0.18 })
    );
    monumentBall.position.set(PLAZA_CENTER_POS.x, 2.65, PLAZA_CENTER_POS.z);
    scene.add(pedestal, monumentBall);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.4 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 1.4 });
    [-80, -48, -20, 20, 48, 80].forEach((offset) => {
      [
        [offset, 7.4],
        [offset, -7.4],
        [7.4, offset],
        [-7.4, offset],
      ].forEach(([lx, lz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.4, 8), poleMat);
        pole.position.set(lx, 2.2, lz);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), bulbMat);
        lamp.position.set(lx, 4.45, lz);
        scene.add(pole, lamp);
      });
    });

    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 18) {
      const r = 108 + ((Math.round(angle * 10) % 3) * 4);
      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      if (Math.abs(tx) < 10 || Math.abs(tz) < 10 || tx > 106) continue;
      if (Math.abs(Math.abs(tx) - 96) < 8 || Math.abs(Math.abs(tz) - 96) < 8) continue;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.35, 2.4, 7),
        new THREE.MeshStandardMaterial({ color: '#57361a', roughness: 0.9 })
      );
      trunk.position.set(tx, 1.2, tz);
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(1.9, 4.2, 8),
        new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.85 })
      );
      crown.position.set(tx, 4.2, tz);
      scene.add(trunk, crown);
    }

    // --- 1. THE GROUNDS MINI-PITCH (24, 22) ---
    const pitchPad = new THREE.Mesh(
      new THREE.BoxGeometry(15, 0.07, 19),
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.88 })
    );
    pitchPad.position.set(24, 0.035, 22);
    pitchPad.receiveShadow = true;
    scene.add(pitchPad);

    const whiteLineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const midLine = new THREE.Mesh(new THREE.BoxGeometry(14, 0.02, 0.14), whiteLineMat);
    midLine.position.set(24, 0.08, 22);
    scene.add(midLine);

    const goalGroup = new THREE.Group();
    goalGroup.position.copy(PITCH_GOAL_POS);
    const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.3 });
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 10), postMat);
    postL.position.set(-2.5, 1.15, 0);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 10), postMat);
    postR.position.set(2.5, 1.15, 0);
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.16, 10), postMat);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, 2.3, 0);
    const netMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 2.25, 1.4),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.35, wireframe: true })
    );
    netMesh.position.set(0, 1.12, -0.72);
    goalGroup.add(postL, postR, crossbar, netMesh);
    scene.add(goalGroup);

    const pitchBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 14),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25, clearcoat: 0.6 })
    );
    pitchBall.position.copy(PITCH_BALL_HOME);
    pitchBall.castShadow = true;
    scene.add(pitchBall);
    const ballVel = new THREE.Vector3();

    // --- 2. CAR DEALERSHIP (-25, 24) (White & Glass Showroom matching Image 14) ---
    const showroomBuilding = buildShopBuilding(12, 4.8, 8.5, '#f8fafc', '#0284c7');
    showroomBuilding.position.set(-25, 0, 24);
    const roofCarPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.7, 0.45, 20),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7, roughness: 0.25 })
    );
    roofCarPedestal.position.set(-25, 5.05, 24);
    const roofShowCar = createLuxuryCarModel('#ef4444', 'spoiler');
    roofShowCar.scale.setScalar(0.85);
    roofShowCar.position.set(-25, 5.3, 24);
    scene.add(showroomBuilding, roofCarPedestal, roofShowCar);

    const showcaseColors = ['#dc2626', '#f59e0b', '#0ea5e9'];
    const showcaseCars: THREE.Group[] = [];
    showcaseColors.forEach((hex, idx) => {
      const cModel = createLuxuryCarModel(hex, idx === 2 ? 'spoiler' : idx === 1 ? 'stripes' : 'none');
      cModel.position.set(-29 + idx * 4, 0.06, 30.2);
      cModel.rotation.y = Math.PI * 0.15;
      scene.add(cModel);
      showcaseCars.push(cModel);
    });

    // --- 3. SUPERMART / GROCERY, RESTAURANT, MALL, SCHOOL, AND FUEL STATION ---
    // Supermart / Grocery (White & Red Arch matching Image 12)
    const groceryBldg = buildShopBuilding(10.5, 4.3, 7.8, '#f1f5f9', '#dc2626');
    groceryBldg.position.copy(GROCERY_POS);
    const supermartSign = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 1.15, 0.28),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#991b1b', emissiveIntensity: 0.5 })
    );
    supermartSign.position.set(GROCERY_POS.x, 4.95, GROCERY_POS.z + 3.9);
    const groceryAwning = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.35, 1.4),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })
    );
    groceryAwning.position.set(GROCERY_POS.x, 3.1, GROCERY_POS.z + 4.3);
    scene.add(groceryBldg, supermartSign, groceryAwning);

    // Restaurant (Apricot Orange, Red/White Awning, Circular Fork&Spoon Emblem matching Image 4)
    const restBldg = buildShopBuilding(11, 4.4, 8, '#fb923c', '#ef4444');
    restBldg.position.copy(RESTAURANT_POS);
    const restAwning = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 0.28, 2.0),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.45 })
    );
    restAwning.position.set(RESTAURANT_POS.x, 2.95, RESTAURANT_POS.z + 4.6);
    restAwning.rotation.x = 0.2;
    const restEmblem = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.26, 20),
      new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#eab308', emissiveIntensity: 0.5 })
    );
    restEmblem.rotation.x = Math.PI / 2;
    restEmblem.position.set(RESTAURANT_POS.x, 4.9, RESTAURANT_POS.z + 4.05);
    [-2.8, 2.8].forEach((px) => {
      const patioTbl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.65, 0.08, 12),
        new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.4 })
      );
      patioTbl.position.set(RESTAURANT_POS.x + px, 0.72, RESTAURANT_POS.z + 5.6);
      const patioPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8),
        new THREE.MeshStandardMaterial({ color: '#475569' })
      );
      patioPole.position.set(RESTAURANT_POS.x + px, 1.0, RESTAURANT_POS.z + 5.6);
      const umbrella = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 0.45, 12),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.6 })
      );
      umbrella.position.set(RESTAURANT_POS.x + px, 2.05, RESTAURANT_POS.z + 5.6);
      scene.add(patioTbl, patioPole, umbrella);
    });
    scene.add(restBldg, restAwning, restEmblem);

    // Modern Curved Cream & Glass Mall (matching Image 9)
    const marketBldg = buildShopBuilding(13.5, 5.4, 8.8, '#f8fafc', '#38bdf8');
    marketBldg.position.copy(MARKET_POS);
    const mallAtrium = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 2.2, 7.6),
      new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.52, roughness: 0.08 })
    );
    mallAtrium.position.set(MARKET_POS.x, 6.4, MARKET_POS.z);
    scene.add(marketBldg, mallAtrium);

    // Brick & Red-Tile Pitched-Roof School with Bell Tower & Flag (matching Image 1)
    const schoolBldg = buildShopBuilding(14, 5.4, 9.5, '#d97706', '#b91c1c');
    schoolBldg.position.copy(SCHOOL_POS);
    const schoolRoof = new THREE.Mesh(
      new THREE.ConeGeometry(9.6, 2.8, 4),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.65 })
    );
    schoolRoof.position.set(SCHOOL_POS.x, 6.8, SCHOOL_POS.z);
    schoolRoof.rotation.y = Math.PI / 4;
    const clockTower = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 3.2, 2.6),
      new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.6 })
    );
    clockTower.position.set(SCHOOL_POS.x, 8.2, SCHOOL_POS.z);
    const towerCap = new THREE.Mesh(
      new THREE.ConeGeometry(2.0, 1.5, 4),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.6 })
    );
    towerCap.position.set(SCHOOL_POS.x, 10.5, SCHOOL_POS.z);
    towerCap.rotation.y = Math.PI / 4;
    const clockFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.72, 16),
      new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 0.5 })
    );
    clockFace.position.set(SCHOOL_POS.x, 8.3, SCHOOL_POS.z + 1.32);
    const schoolBus = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.65, 1.75),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 })
    );
    schoolBus.position.set(SCHOOL_POS.x + 5.5, 0.9, SCHOOL_POS.z + 6.5);
    const schoolYard = new THREE.Mesh(
      new THREE.BoxGeometry(17, 0.05, 14),
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 })
    );
    schoolYard.position.set(SCHOOL_POS.x, 0.025, SCHOOL_POS.z + 2.5);
    scene.add(schoolYard, schoolBldg, schoolRoof, clockTower, towerCap, clockFace, schoolBus);

    // Fuel & Repair Station (42, 0, -14)
    const fuelStationBldg = buildFuelStationMesh();
    fuelStationBldg.position.copy(FUEL_STATION_POS);
    scene.add(fuelStationBldg);

    // Phone Store (-18, 0, 14) with glowing 3D Smartphone Roof Display
    const phoneStoreBldg = buildShopBuilding(10, 4.4, 7.5, '#0f172a', '#0ea5e9');
    phoneStoreBldg.position.copy(PHONE_STORE_POS);
    const roofPhoneFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.5, 0.22),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.8, roughness: 0.2 })
    );
    roofPhoneFrame.position.set(PHONE_STORE_POS.x, 5.9, PHONE_STORE_POS.z);
    const roofPhoneScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 2.2),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.4 })
    );
    roofPhoneScreen.position.set(PHONE_STORE_POS.x, 5.9, PHONE_STORE_POS.z + 0.12);
    scene.add(phoneStoreBldg, roofPhoneFrame, roofPhoneScreen);

    // Toy / Games Store (matching Image 5: Orange-Red with Yellow Awning)
    const toyStoreBldg = buildShopBuilding(10, 4.4, 7.5, '#ea580c', '#facc15');
    toyStoreBldg.position.copy(TOY_STORE_POS);
    const roofGiftBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.5, 1.5),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 })
    );
    roofGiftBox.position.set(TOY_STORE_POS.x, 5.5, TOY_STORE_POS.z);
    scene.add(toyStoreBldg, roofGiftBox);

    // Electronics Store (-42, 0, 12) (Sleek Modern White/Silver Glass Showroom matching Image 13)
    const elecStoreBldg = buildShopBuilding(11, 4.6, 8, '#e2e8f0', '#38bdf8');
    elecStoreBldg.position.copy(ELECTRONICS_STORE_POS);
    const roofConsoleSign = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.2, 0.3),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.2 })
    );
    roofConsoleSign.position.set(ELECTRONICS_STORE_POS.x, 5.6, ELECTRONICS_STORE_POS.z);
    scene.add(elecStoreBldg, roofConsoleSign);

    // Furniture Store (-42, 0, 26) with Rooftop Sofa Display
    const furnStoreBldg = buildShopBuilding(11, 4.6, 8, '#d6d3d1', '#f59e0b');
    furnStoreBldg.position.copy(FURNITURE_STORE_POS);
    const roofSofa = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.9, 1.3),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.45 })
    );
    roofSofa.position.set(FURNITURE_STORE_POS.x, 5.2, FURNITURE_STORE_POS.z);
    scene.add(furnStoreBldg, roofSofa);

    // Clothing Store (-28, 0, -38) (Bright Red CLOTHING STORE Sign + Glass Front matching Image 10)
    const clothStoreBldg = buildShopBuilding(11, 4.6, 8, '#fb923c', '#dc2626');
    clothStoreBldg.position.copy(CLOTHING_STORE_POS);
    const clothRedSign = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 1.25, 0.32),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#991b1b', emissiveIntensity: 0.6 })
    );
    clothRedSign.position.set(CLOTHING_STORE_POS.x, 4.9, CLOTHING_STORE_POS.z + 4.05);
    [-2.0, 2.0].forEach((mx, mi) => {
      const mBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.38, 1.65, 10),
        new THREE.MeshStandardMaterial({ color: mi === 0 ? '#ec4899' : '#38bdf8', roughness: 0.4 })
      );
      mBody.position.set(CLOTHING_STORE_POS.x + mx, 0.9, CLOTHING_STORE_POS.z + 4.4);
      scene.add(mBody);
    });
    scene.add(clothStoreBldg, clothRedSign);

    // Mosque (42, 0, 14) with Turquoise Domes & White Minarets (matching Image 6)
    const mosqueGroup = new THREE.Group();
    mosqueGroup.position.copy(MOSQUE_POS);
    const mosqueBody = new THREE.Mesh(
      new THREE.BoxGeometry(11, 4.8, 10),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 })
    );
    mosqueBody.position.y = 2.4;
    mosqueBody.castShadow = true;
    const mosqueDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.28, metalness: 0.25 })
    );
    mosqueDome.position.y = 4.8;
    const mosqueArchGlow = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 3.0, 0.3),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.9 })
    );
    mosqueArchGlow.position.set(0, 1.5, 5.05);
    mosqueGroup.add(mosqueArchGlow);
    const minaret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.75, 10.5, 12),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45 })
    );
    minaret.position.set(4.5, 5.25, -3.5);
    const minaretCap = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 1.6, 12),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.6, roughness: 0.25 })
    );
    minaretCap.position.set(4.5, 11.2, -3.5);
    mosqueGroup.add(mosqueBody, mosqueDome, minaret, minaretCap);
    scene.add(mosqueGroup);

    // Climbable Mountains in West / North-West
    MOUNTAIN_PEAKS.forEach((pk) => {
      const mtn = new THREE.Mesh(
        new THREE.ConeGeometry(pk.radius, pk.height, 24, 6),
        new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.92 })
      );
      mtn.position.set(pk.x, pk.height / 2, pk.z);
      mtn.castShadow = !isSoftwareGl;
      mtn.receiveShadow = true;
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(pk.radius * 0.35, pk.height * 0.35, 18),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 })
      );
      cap.position.set(pk.x, pk.height * 0.83, pk.z);
      scene.add(mtn, cap);
    });

    // --- 3B. DISTRICT 4: CORNICHE WATERFRONT & SEA BEACH (East x = 110..170) ---
    const sandStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 280),
      new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.92 })
    );
    sandStrip.rotation.x = -Math.PI / 2;
    sandStrip.position.set(122, 0.02, 0);
    const seaWaterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(75, 300, 20, 24),
      new THREE.MeshPhysicalMaterial({
        color: '#0284c7',
        emissive: '#0369a1',
        emissiveIntensity: 0.35,
        roughness: 0.1,
        metalness: 0.15,
        clearcoat: 0.9,
      })
    );
    seaWaterMesh.rotation.x = -Math.PI / 2;
    seaWaterMesh.position.set(164, 0.015, 0);
    const boardwalk = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 0.12, 220),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.78 })
    );
    boardwalk.position.set(108, 0.06, 0);
    scene.add(sandStrip, seaWaterMesh, boardwalk);
    [-48, -16, 16, 48].forEach((bz) => {
      const umbPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8),
        new THREE.MeshStandardMaterial({ color: '#f8fafc' })
      );
      umbPole.position.set(116, 1.25, bz);
      const umbTop = new THREE.Mesh(
        new THREE.ConeGeometry(1.6, 0.65, 10),
        new THREE.MeshStandardMaterial({ color: bz > 0 ? '#0ea5e9' : '#f43f5e', roughness: 0.6 })
      );
      umbTop.position.set(116, 2.55, bz);
      scene.add(umbPole, umbTop);
    });

    // --- 3C. STADIUM ENTRANCE GATE + PRESS JOURNALISTS & FANS ---
    const stadiumArch = buildShopBuilding(15, 6.2, 6.5, '#0f172a', '#10b981');
    stadiumArch.position.copy(STADIUM_GATE_POS);
    scene.add(stadiumArch);
    const pressNpcA = createPlayerModel({
      appearance: { skinTone: '#d4a574', hairStyle: 'short', hairColor: '#111827', facialHair: 'stubble', bootColor: '#0f172a' },
      primaryColor: '#475569',
      secondaryColor: '#f8fafc',
      jerseyNumber: 1,
      heightCm: 175,
      maxAniso,
    });
    pressNpcA.root.position.set(STADIUM_GATE_POS.x - 3.2, 0, STADIUM_GATE_POS.z + 5.2);
    pressNpcA.root.rotation.y = 0.3;
    const fanNpcB = createPlayerModel({
      appearance: { skinTone: '#e8be9e', hairStyle: 'afro', hairColor: '#3f2e21', facialHair: 'none', bootColor: '#2563eb' },
      primaryColor: careerClub.primaryColor,
      secondaryColor: careerClub.secondaryColor,
      jerseyNumber: career.contract.jerseyNumber,
      heightCm: 170,
      maxAniso,
    });
    fanNpcB.root.position.set(STADIUM_GATE_POS.x + 2.8, 0, STADIUM_GATE_POS.z + 5.4);
    fanNpcB.root.rotation.y = -0.3;
    scene.add(pressNpcA.root, fanNpcB.root);

    // --- 3D. DYNAMIC CITY BILLBOARDS ---
    const billboardClubText = career.clubOwnership?.clubName
      ? `نادي ${career.clubOwnership.clubName}`
      : careerClub.name;
    const projectsDoneCount = ownedLandPropsRef.current.filter((p) => p.buildType !== 'none').length;
    const bbTex = makeBillboardTexture(
      `⭐ ${career.profile.fullName} · ${billboardClubText}`,
      `شعبية ${career.fame}% · مشاريع منجزة: ${projectsDoneCount} · OVR ${career.ovr}`,
      '#f59e0b'
    );
    [
      { x: -12, z: -12, ry: Math.PI / 4 },
      { x: 14, z: 12, ry: -Math.PI * 0.75 },
    ].forEach((bb) => {
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.34, 6.2, 10),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7 })
      );
      stand.position.set(bb.x, 3.1, bb.z);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 3.4, 0.28),
        new THREE.MeshStandardMaterial({ map: bbTex, emissive: '#ffffff', emissiveMap: bbTex, emissiveIntensity: 0.5 })
      );
      panel.position.set(bb.x, 6.4, bb.z);
      panel.rotation.y = bb.ry;
      scene.add(stand, panel);
    });

    // --- 3E. 5 PHYSICAL CAR STUNT RAMPS ---
    const allRamps = [
      ...STUNT_RAMPS,
      { x: -72, z: -48, rotY: Math.PI / 4 },
      { x: 72, z: 48, rotY: -Math.PI / 4 },
    ];
    const rampMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.55 });
    allRamps.forEach((rmp) => {
      const rampG = new THREE.Group();
      const slope = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 6.8), rampMat);
      slope.position.set(0, 0.95, 0);
      slope.rotation.x = -0.29;
      slope.castShadow = true;
      rampG.add(slope);
      rampG.position.set(rmp.x, 0, rmp.z);
      rampG.rotation.y = rmp.rotY;
      scene.add(rampG);
    });

    // --- 3E2. 16 BREAKABLE CRATES & BARRELS ---
    type BreakableProp = {
      mesh: THREE.Mesh;
      homeX: number;
      homeZ: number;
      vx: number;
      vy: number;
      vz: number;
      broken: boolean;
      respawnTimer: number;
    };
    const crateMat = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.6 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.45, metalness: 0.25 });
    const breakables: BreakableProp[] = [
      [12, 26], [14, 28], [16, 30], [-14, -26], [-16, -28], [-32, -16], [-34, -18],
      [44, 16], [46, 18], [62, -16], [64, -14], [-64, 34], [-62, 36], [32, 64], [34, 66], [88, 12],
    ].map(([bx, bz], idx) => {
      const isBarrel = idx % 2 === 1;
      const mesh = new THREE.Mesh(
        isBarrel ? new THREE.CylinderGeometry(0.45, 0.45, 1.05, 12) : new THREE.BoxGeometry(0.95, 0.95, 0.95),
        isBarrel ? barrelMat : crateMat
      );
      mesh.position.set(bx, 0.5, bz);
      mesh.castShadow = true;
      scene.add(mesh);
      return { mesh, homeX: bx, homeZ: bz, vx: 0, vy: 0, vz: 0, broken: false, respawnTimer: 0 };
    });

    // Energy Pulse Wave Ring + Street Challenge Target Ring
    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.visible = false;
    scene.add(pulseRing);
    let pulseScale = 0;

    const challengeRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.3, 12, 32),
      new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#eab308', emissiveIntensity: 1.4 })
    );
    challengeRing.position.set(0, 2.5, 0);
    challengeRing.visible = false;
    scene.add(challengeRing);
    let challengeActive = false;
    let challengeTimeLeft = 0;
    let challengeStartTime = 0;
    let challengeTargetX = 0;
    let challengeTargetZ = 0;
    let challengeReward = 1200;
    let airTime = 0;
    let driftTimer = 0;
    let playerVelY = 0;
    let playerAirY = 0;
    let camShake = 0;

    // --- 3F. 8 HIDDEN GOLDEN COLLECTIBLE TROPHIES ---
    const secretMeshes = new Map<string, THREE.Mesh>();
    const secretMat = new THREE.MeshPhysicalMaterial({
      color: '#facc15',
      emissive: '#d97706',
      emissiveIntensity: 0.85,
      metalness: 0.92,
      roughness: 0.14,
    });
    SECRET_COORDS.forEach((sec) => {
      if (collectedSecretsRef.current.has(sec.id)) return;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), secretMat);
      orb.position.set(sec.x, 1.15, sec.z);
      scene.add(orb);
      secretMeshes.set(sec.id, orb);
    });

    // Night-only Secret Crystal
    const nightSecretMat = new THREE.MeshPhysicalMaterial({
      color: '#c084fc',
      emissive: '#9333ea',
      emissiveIntensity: 1.4,
      metalness: 0.9,
      roughness: 0.12,
    });
    const nightSecretMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), nightSecretMat);
    nightSecretMesh.position.set(56, 1.35, -48);
    nightSecretMesh.visible = false;
    scene.add(nightSecretMesh);
    let nightSecretCollected = collectedSecretsRef.current.has('sec_night_moon');

    // Quick City Jobs 3D Beacon
    const jobBeaconGroup = new THREE.Group();
    const jobBeamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.34, side: THREE.DoubleSide })
    );
    jobBeamMesh.position.y = 9;
    const jobRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.18, 10, 28),
      new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#eab308', emissiveIntensity: 1.3 })
    );
    jobRingMesh.rotation.x = Math.PI / 2;
    jobRingMesh.position.y = 0.25;
    jobBeaconGroup.add(jobBeamMesh, jobRingMesh);
    jobBeaconGroup.visible = false;
    scene.add(jobBeaconGroup);

    const CITY_JOBS = [
      { title: '🛵 توصيل طلب مطعم VIP', targetName: 'القصر الملكي', x: 0, z: 48, duration: 45, reward: 8500 },
      { title: '🏟️ تجهيز معدات الملعب', targetName: 'ملعب PSK الرئيسي', x: 0, z: -34, duration: 40, reward: 6500 },
      { title: '📦 نقل بضائع السوق', targetName: 'السوق والمول', x: 38, z: -22, duration: 45, reward: 7500 },
      { title: '🏗️ متابعة مشروع استثماري', targetName: 'حي المشاريع', x: 28, z: 32, duration: 50, reward: 9500 },
    ];
    let activeCityJob: {
      title: string;
      targetName: string;
      x: number;
      z: number;
      timeLeft: number;
      reward: number;
    } | null = null;
    let cityJobIdx = 0;
    let cityJobUiTimer = 0;

    // --- 3G. TIMED STREET RACE CHECKPOINT RING & START ARCH ---
    const raceArch = buildShopBuilding(8.5, 4.4, 2.2, '#991b1b', '#facc15');
    raceArch.position.copy(RACE_START_POS);
    scene.add(raceArch);
    const raceRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.25, 10, 28),
      new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#16a34a', emissiveIntensity: 1.2 })
    );
    raceRing.position.set(RACE_CHECKPOINTS[0][0], 2.5, RACE_CHECKPOINTS[0][1]);
    raceRing.visible = false;
    scene.add(raceRing);

    // --- 3H. TRAFFIC LIGHTS + SMART NPC TRAFFIC CARS + PEDESTRIANS ---
    const trafficLightBulbs: Array<{ red: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }> = [];
    [
      [7.4, 7.4],
      [-7.4, -7.4],
    ].forEach(([tx, tz]) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.16, 4.8, 8),
        new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7 })
      );
      pole.position.set(tx, 2.4, tz);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 1.4, 0.6),
        new THREE.MeshStandardMaterial({ color: '#111827' })
      );
      box.position.set(tx, 4.4, tz);
      const redMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
      const greenMat = new THREE.MeshBasicMaterial({ color: '#22c55e' });
      const redOrb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), redMat);
      redOrb.position.set(tx, 4.75, tz);
      const greenOrb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), greenMat);
      greenOrb.position.set(tx, 4.1, tz);
      scene.add(pole, box, redOrb, greenOrb);
      trafficLightBulbs.push({ red: redMat, green: greenMat });
    });

    type TrafficCar = {
      mesh: THREE.Group;
      axis: 'ns' | 'ew';
      dir: 1 | -1;
      laneCoord: number;
      posCoord: number;
      speed: number;
    };
    const trafficCars: TrafficCar[] = [
      { mesh: createLuxuryCarModel('#64748b'), axis: 'ns', dir: 1, laneCoord: -2.6, posCoord: -54, speed: 9.5 },
      { mesh: createLuxuryCarModel('#0369a1'), axis: 'ns', dir: -1, laneCoord: 2.6, posCoord: 52, speed: 10.2 },
      { mesh: createLuxuryCarModel('#15803d'), axis: 'ns', dir: 1, laneCoord: -2.6, posCoord: 12, speed: 8.8 },
      { mesh: createLuxuryCarModel('#b45309'), axis: 'ew', dir: 1, laneCoord: 2.6, posCoord: -48, speed: 10.0 },
      { mesh: createLuxuryCarModel('#7e22ce'), axis: 'ew', dir: -1, laneCoord: -2.6, posCoord: 46, speed: 9.4 },
      { mesh: createLuxuryCarModel('#be123c'), axis: 'ew', dir: 1, laneCoord: 2.6, posCoord: 14, speed: 11.0 },
    ];
    trafficCars.forEach((tc) => {
      if (tc.axis === 'ns') {
        tc.mesh.position.set(tc.laneCoord, 0, tc.posCoord);
        tc.mesh.rotation.y = tc.dir > 0 ? 0 : Math.PI;
      } else {
        tc.mesh.position.set(tc.posCoord, 0, tc.laneCoord);
        tc.mesh.rotation.y = tc.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      scene.add(tc.mesh);
    });

    type SidewalkNpc = {
      rig: ReturnType<typeof createPlayerModel>;
      cx: number;
      cz: number;
      radius: number;
      phase: number;
      speed: number;
    };
    const npcPedestrians: SidewalkNpc[] = [
      { cx: 14, cz: 22, radius: 5, phase: 0, speed: 0.45 },
      { cx: -14, cz: -18, radius: 5, phase: 1.4, speed: 0.5 },
      { cx: 112, cz: 16, radius: 10, phase: 0.6, speed: 0.35 },
      { cx: 112, cz: -20, radius: 10, phase: 2.3, speed: 0.38 },
      { cx: -32, cz: 26, radius: 7, phase: 3.1, speed: 0.42 },
      { cx: 30, cz: -24, radius: 7, phase: 4.0, speed: 0.48 },
    ].map((cfg, idx) => {
      const rig = createPlayerModel({
        appearance: {
          skinTone: idx % 2 === 0 ? '#e8be9e' : '#8d5524',
          hairStyle: idx % 3 === 0 ? 'long' : 'short',
          hairColor: '#111827',
          facialHair: 'none',
          bootColor: '#0f172a',
        },
        primaryColor: ['#0284c7', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6'][idx],
        secondaryColor: '#f8fafc',
        jerseyNumber: idx + 2,
        heightCm: 172,
        maxAniso,
      });
      scene.add(rig.root);
      return { ...cfg, rig };
    });

    // --- 3I. RAIN PARTICLES SYSTEM ---
    const rainCount = 420;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 140;
      rainPositions[i * 3 + 1] = Math.random() * 28;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: '#bae6fd', size: 0.32, transparent: true, opacity: 0.72 })
    );
    rainPoints.visible = false;
    scene.add(rainPoints);

    // --- 4. PLAYER'S OWN SCALED HOUSE AT (0, 0, 48) ---
    const ownHouseMesh = buildExteriorHouseMesh(activeHouseTier, careerClub.primaryColor);
    ownHouseMesh.position.copy(OWN_HOUSE_POS);
    scene.add(ownHouseMesh);

    // --- 4B. PLAYER'S PURCHASED LANDS & BUILT DEVELOPMENTS ---
    const ownedLandsGroup = new THREE.Group();
    scene.add(ownedLandsGroup);
    ownedLandPropsRef.current.forEach((lp, idx) => {
      const pos = getLandPlotPosition(lp.id, idx);
      const lMesh = buildLandPropertyMesh(lp, careerClub.primaryColor);
      lMesh.position.set(pos.x, 0, pos.z);
      lMesh.rotation.y = pos.rotY;
      ownedLandsGroup.add(lMesh);
    });

    // --- 5. REMOTE PLAYERS' HOUSES GROUP ---
    const remoteHousesGroup = new THREE.Group();
    scene.add(remoteHousesGroup);
    const renderedHouseSigs = new Map<string, string>();
    const remoteHouseMeshes = new Map<string, THREE.Group>();

    // --- 6. PLAYER AVATAR & DRIVABLE CAR + HEADLIGHTS + FAMILY FOLLOWERS ---
    const playerRig = createPlayerModel({
      appearance: career.profile.appearance,
      primaryColor: career.equippedOutfitColor || careerClub.primaryColor,
      secondaryColor: careerClub.secondaryColor,
      jerseyNumber: career.contract.jerseyNumber,
      heightCm: career.profile.heightCm,
      maxAniso,
      outfitName: career.equippedOutfitName,
    });
    if (career.equippedWatch) {
      const watchBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.09, 10),
        new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.85, roughness: 0.2 })
      );
      watchBand.position.set(0, -0.34, 0);
      playerRig.rightArm.add(watchBand);
    }
    playerRig.root.position.set(playerTransformRef.current.x, 0, playerTransformRef.current.z);
    playerRig.root.rotation.y = playerTransformRef.current.rotY;
    scene.add(playerRig.root);

    const playerCarMesh = createLuxuryCarModel(activeCarColor, activeCarAccent);
    playerCarMesh.position.set(-14, 0, 10);
    playerCarMesh.rotation.y = Math.PI / 2;
    const carHeadlight = new THREE.PointLight('#fef08a', 0, 26, 1.4);
    carHeadlight.position.set(0, 1.1, 3.2);
    playerCarMesh.add(carHeadlight);
    scene.add(playerCarMesh);

    // Family Companion Mini Figures (follow player when riding together)
    const familyFollowers: Array<{ key: string; name: string; gender: 'spouse' | 'boy' | 'girl'; rig: ReturnType<typeof createPlayerModel> }> = [];
    if (career.family.maritalStatus === 'married') {
      const spFollow = createPlayerModel({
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
      spFollow.root.visible = false;
      scene.add(spFollow.root);
      familyFollowers.push({ key: 'spouse', name: career.family.spouseName ?? 'الزوجة', gender: 'spouse', rig: spFollow });

      [...career.family.children]
        .sort((a, b) => (a.id.startsWith('adopted_') ? -1 : b.id.startsWith('adopted_') ? 1 : 0))
        .slice(0, 6)
        .forEach((ch) => {
        const cFollow = createPlayerModel({
          appearance: {
            skinTone: career.profile.appearance.skinTone,
            hairStyle: ch.gender === 'boy' ? 'short' : 'long',
            hairColor: career.profile.appearance.hairColor,
            facialHair: 'none',
            bootColor: '#10b981',
          },
          primaryColor: careerClub.primaryColor,
          secondaryColor: careerClub.secondaryColor,
          jerseyNumber: career.contract.jerseyNumber,
          heightCm: 140,
          maxAniso,
        });
        cFollow.root.scale.setScalar(THREE.MathUtils.clamp(0.48 + ch.age * 0.032, 0.48, 0.9));
        cFollow.root.visible = false;
        scene.add(cFollow.root);
        familyFollowers.push({ key: ch.id, name: ch.name, gender: ch.gender, rig: cFollow });
      });
    }

    const remoteAvatarGroup = new THREE.Group();
    scene.add(remoteAvatarGroup);
    const remoteAvatars = new Map<
      string,
      {
        container: THREE.Group;
        walkRig: ReturnType<typeof createPlayerModel>;
        carMesh: THREE.Group;
        targetX: number;
        targetZ: number;
        targetRotY: number;
        inVehicle: boolean;
        familyRigs: ReturnType<typeof createPlayerModel>[];
      }
    >();

    const keys: Record<string, boolean> = {};
    let camYaw = 0;
    let camPitch = 0.38;
    let camDist = 11.5;
    let draggingCam = false;
    let activePointerId: number | null = null;
    let lastPtrX = 0;
    let lastPtrY = 0;

    const canvasEl = renderer.domElement;
    canvasEl.style.touchAction = 'none';
    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== canvasEl) return;
      draggingCam = true;
      activePointerId = e.pointerId;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingCam || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      const sens = camSensitivityRef.current;
      camYaw -= dx * 0.0065 * sens;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055 * sens, 0.1, 1.15);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      draggingCam = false;
      activePointerId = null;
    };
    const onWheel = (e: WheelEvent) => {
      camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.008, 4.5, 24);
    };
    canvasEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvasEl.addEventListener('wheel', onWheel, { passive: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      keys[e.code] = true;
      if (e.code === 'KeyQ') pulseRequestRef.current = true;
      if (e.code === 'Space' && !inVehicleRef.current) superJumpRequestRef.current = true;
      if (e.code === 'KeyE') {
        actionTriggerRef.current.interact = true;
      } else if (e.code === 'Space') {
        actionTriggerRef.current.shoot = true;
      } else if (e.code === 'KeyV') {
        actionTriggerRef.current.toggleCar = true;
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
      camera.fov = aspect < 1 ? 64 : 54;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 1000, container.clientHeight || 600);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;
    let walkVelX = 0;
    let walkVelZ = 0;
    let carSpeed = 0;
    let carVelY = 0;
    let carHeightY = 0;
    let collisionCooldown = 0;
    let lastNetSend = 0;
    let lastSpeedUi = 0;
    let lastVitalsSync = 0;
    let goalScoredCooldown = 0;
    let raceActive = false;
    let raceCpIndex = 0;
    let raceTimer = 0;
    let lastDistrictCheck = '';

    const projectToBadge = (id: string, wx: number, wy: number, wz: number) => {
      const el = badgeDomRefs.current.get(id);
      if (!el || !container) return;
      _projVec.set(wx, wy, wz);
      _projVec.project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        return;
      }
      const cw = container.clientWidth || 1000;
      const ch = container.clientHeight || 600;
      const sx = (_projVec.x * 0.5 + 0.5) * cw;
      const sy = (-_projVec.y * 0.5 + 0.5) * ch;
      el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
      el.style.opacity = '1';
    };

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.055);
      const elapsed = clock.elapsedTime;
      if (collisionCooldown > 0) collisionCooldown = Math.max(0, collisionCooldown - dt);

      // 1. Dynamic Day / Sunset / Night Lighting & Rain
      const modeNow = timeModeRef.current;
      const cyclePhase =
        modeNow === 'day'
          ? 0.25
          : modeNow === 'sunset'
            ? 0.62
            : modeNow === 'night'
              ? 0.92
              : (elapsed * 0.012) % 1;
      const isNight = cyclePhase > 0.72 || cyclePhase < 0.08;
      const isSunset = cyclePhase >= 0.52 && cyclePhase <= 0.72;
      const rainingNow = isRainingRef.current;
      const foggyNow = isFoggyRef.current;

      const targetSkyHex = rainingNow
        ? isNight
          ? '#0f172a'
          : '#475569'
        : foggyNow
          ? isNight
            ? '#1e293b'
            : '#94a3b8'
          : isNight
            ? '#0b132b'
            : isSunset
              ? '#fb923c'
              : '#7dd3fc';
      (scene.background as THREE.Color).lerp(new THREE.Color(targetSkyHex), dt * 1.8);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(scene.background as THREE.Color);
        scene.fog.near = rainingNow ? 30 : foggyNow ? 18 : 75;
        scene.fog.far = rainingNow ? 115 : foggyNow ? 86 : 195;
      }
      hemi.intensity = THREE.MathUtils.lerp(
        hemi.intensity,
        isNight ? 0.42 : isSunset ? 0.72 : rainingNow ? 0.65 : foggyNow ? 0.78 : 0.95,
        dt * 2
      );
      sun.intensity = THREE.MathUtils.lerp(
        sun.intensity,
        isNight ? 0.28 : isSunset ? 0.95 : rainingNow ? 0.68 : foggyNow ? 0.62 : 1.45,
        dt * 2
      );
      bulbMat.emissiveIntensity = isNight || rainingNow ? 2.2 : 0.45;
      carHeadlight.intensity = inVehicleRef.current && (isNight || rainingNow) ? 4.5 : 0;

      // Sea wave motion & Rain droplets
      seaWaterMesh.position.y = 0.015 + Math.sin(elapsed * 1.4) * 0.03;
      rainPoints.visible = rainingNow;
      if (rainingNow) {
        const posArr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let ry = posArr.getY(i) - dt * 26;
          if (ry < 0) ry = 26;
          posArr.setY(i, ry);
        }
        posArr.needsUpdate = true;
      }

      // 2. Traffic Lights (16s cycle) + Smart NPC Cars + Pedestrians
      const lightPhase = elapsed % 16;
      const nsGreen = lightPhase < 7.5;
      const ewGreen = lightPhase >= 8 && lightPhase < 15.5;
      trafficLightBulbs.forEach((tl, idx) => {
        const gOn = idx === 0 ? nsGreen : ewGreen;
        tl.green.color.set(gOn ? '#22c55e' : '#14532d');
        tl.red.color.set(gOn ? '#450a0a' : '#ef4444');
      });

      trafficCars.forEach((tc) => {
        const isGreen = tc.axis === 'ns' ? nsGreen : ewGreen;
        const approachingCenter =
          (tc.dir > 0 && tc.posCoord > -12 && tc.posCoord < -5.5) ||
          (tc.dir < 0 && tc.posCoord < 12 && tc.posCoord > 5.5);
        const moveStep = !isGreen && approachingCenter ? 0 : tc.speed * tc.dir * dt;
        tc.posCoord += moveStep;
        if (tc.posCoord > 118) tc.posCoord = -118;
        if (tc.posCoord < -118) tc.posCoord = 118;
        if (tc.axis === 'ns') {
          tc.mesh.position.set(tc.laneCoord, 0, tc.posCoord);
        } else {
          tc.mesh.position.set(tc.posCoord, 0, tc.laneCoord);
        }
      });

      npcPedestrians.forEach((npc, idx) => {
        const a = elapsed * npc.speed + npc.phase;
        const nx = npc.cx + Math.cos(a) * npc.radius;
        const nz = npc.cz + Math.sin(a) * npc.radius;
        npc.rig.root.position.set(nx, 0, nz);
        npc.rig.root.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
        animatePlayerRig(npc.rig, 2.2, elapsed, idx + 4);
      });

      monumentBall.rotation.y += dt * 0.7;
      showcaseCars.forEach((sc, i) => {
        sc.rotation.y = Math.PI * 0.15 + Math.sin(elapsed * 0.8 + i) * 0.14;
      });

      const gp = readGamepadSnapshot();
      let mx = moveInputRef.current.x + gp.moveX;
      let mz = moveInputRef.current.z + gp.moveZ;
      if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
      if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) mz += 1;
      const sprinting = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || gp.sprint);

      // Handle quick phone summon car & race start requests
      if (summonCarRequestRef.current) {
        summonCarRequestRef.current = false;
        playerCarMesh.position.set(
          THREE.MathUtils.clamp(playerRig.root.position.x + 3.4, -124, 124),
          0,
          THREE.MathUtils.clamp(playerRig.root.position.z + 2.2, -124, 124)
        );
        carHeightY = 0;
        carVelY = 0;
        soundFX.playTrafficHorn();
        showToast('🚗 تم استدعاء سيارتك أمامك مباشرة!');
      }
      if (raceStartRequestRef.current) {
        raceStartRequestRef.current = false;
        raceActive = true;
        raceCpIndex = 0;
        raceTimer = 48;
        raceRing.visible = true;
        raceRing.position.set(RACE_CHECKPOINTS[0][0], 2.5, RACE_CHECKPOINTS[0][1]);
        setRaceState({ active: true, checkpoint: 0, timeLeft: 48 });
        soundFX.playWhistle(false);
        showToast('🏁 انطلق السباق الزمني! اعبر الحلقات الخضراء خلال 48 ثانية!');
      }

      // Handle toggleCar action
      if (actionTriggerRef.current.toggleCar) {
        actionTriggerRef.current.toggleCar = false;
        if (ridingWithAccountIdRef.current) {
          const hostEntry = remoteAvatars.get(ridingWithAccountIdRef.current);
          ridingWithAccountIdRef.current = null;
          setRidingWithAccountId(null);
          if (hostEntry) {
            playerRig.root.position.set(hostEntry.container.position.x + 2.4, 0, hostEntry.container.position.z);
          }
          playerRig.root.visible = true;
          showToast('🚪 نزلت من سيارة خويك.');
        } else if (inVehicleRef.current) {
          inVehicleRef.current = false;
          setInVehicle(false);
          carSpeed = 0;
          carVelY = 0;
          carHeightY = 0;
          playerCarMesh.position.y = 0;
          setSpeedKmh(0);
          playerRig.root.position.set(
            playerCarMesh.position.x + 2.2,
            0,
            playerCarMesh.position.z
          );
          playerRig.root.visible = true;
          if (activeCarRef.current) {
            callbacksRef.current.onUpdateCarVitals?.(
              activeCarRef.current.id,
              fuelRef.current,
              conditionRef.current
            );
          }
        } else if (playerRig.root.position.distanceTo(playerCarMesh.position) < 6.0) {
          inVehicleRef.current = true;
          setInVehicle(true);
          playerRig.root.visible = false;
        }
      }

      // Driving vs Walking physics
      const nightMult = isNight ? 2 : 1;

      if (streetChallengeRequestRef.current) {
        streetChallengeRequestRef.current = false;
        const spots: [number, number][] = [
          [74, -48], [-74, 48], [86, 26], [-68, -58], [32, 82], [-32, -82],
        ];
        const pick = spots[Math.floor(Math.random() * spots.length)];
        challengeTargetX = pick[0];
        challengeTargetZ = pick[1];
        challengeActive = true;
        challengeTimeLeft = 28;
        challengeStartTime = elapsed;
        challengeReward = 1200 * nightMult;
        challengeRing.position.set(challengeTargetX, 2.5, challengeTargetZ);
        challengeRing.visible = true;
        setStreetChallengeUi({ active: true, timeLeft: 28, reward: challengeReward });
        soundFX.playWhistle(false);
        showJuice(`⚡ تحدي شوارع مفاجئ! اوصل للحلقة الذهبية خلال 28ث (+$${challengeReward.toLocaleString()})`);
      }

      if (challengeActive) {
        challengeTimeLeft = Math.max(0, challengeTimeLeft - dt);
        challengeRing.rotation.y = elapsed * 2.2;
        const curPos = inVehicleRef.current ? playerCarMesh.position : playerRig.root.position;
        if (Math.hypot(curPos.x - challengeTargetX, curPos.z - challengeTargetZ) < 5.5) {
          const usedSec = Number((elapsed - challengeStartTime).toFixed(1));
          challengeActive = false;
          challengeRing.visible = false;
          setStreetChallengeUi({ active: false, timeLeft: 0, reward: 0 });
          callbacksRef.current.onCityPurchase({ cost: -challengeReward, fameDelta: 3 });
          updateRecord({ bestChallengeSec: usedSec });
          soundFX.playGoalCheer();
          camShake = 0.35;
          showJuice(`🏆 فوز بتحدي الشوارع في ${usedSec}ث! +$${challengeReward.toLocaleString()}`);
        } else if (challengeTimeLeft <= 0) {
          challengeActive = false;
          challengeRing.visible = false;
          setStreetChallengeUi({ active: false, timeLeft: 0, reward: 0 });
          showToast('⏱️ انتهى وقت تحدي الشوارع! حاول مرة أخرى');
        } else if (Math.floor(challengeTimeLeft * 2) !== Math.floor((challengeTimeLeft + dt) * 2)) {
          setStreetChallengeUi({ active: true, timeLeft: Math.ceil(challengeTimeLeft), reward: challengeReward });
        }
      }

      if (inVehicleRef.current) {
        playerRig.root.visible = false;
        const throttle = -mz;
        const steer = -mx;
        const hasFuel = fuelRef.current > 0.5;
        const condFactor = conditionRef.current < 25 ? 0.65 : 1.0;
        const nitroOn = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || nitroHoldRef.current);
        const driftOn = Boolean(keys['Space'] || driftHoldRef.current);
        const baseTop = activeCarRef.current ? activeCarRef.current.topSpeedKmh * 0.095 : 19;
        const maxTop = hasFuel ? baseTop * condFactor * (nitroOn ? 1.48 : 1.0) : 3.2;

        camera.fov = THREE.MathUtils.lerp(camera.fov, nitroOn && Math.abs(carSpeed) > 8 ? 63 : 54, dt * 6);
        camera.updateProjectionMatrix();

        if (Math.abs(throttle) > 0.08) {
          carSpeed = THREE.MathUtils.damp(carSpeed, throttle * maxTop, nitroOn ? 7.0 : 4.5, dt);
        } else {
          carSpeed = THREE.MathUtils.damp(carSpeed, 0, 3.2, dt);
        }
        if (Math.abs(carSpeed) > 0.35 && Math.abs(steer) > 0.05) {
          const turnRate = driftOn ? 3.55 : 2.25;
          playerCarMesh.rotation.y += steer * turnRate * dt * (carSpeed >= 0 ? 1 : -1);
        }
        if (driftOn && Math.abs(carSpeed) > 6 && Math.abs(steer) > 0.15) {
          driftTimer += dt;
        } else {
          if (driftTimer >= 1.2) {
            const dReward = Math.min(700, Math.round(driftTimer * 130) * nightMult);
            const dSec = Number(driftTimer.toFixed(1));
            callbacksRef.current.onCityPurchase({ cost: -dReward, fameDelta: 1 });
            updateRecord({ bestDriftSec: dSec });
            soundFX.playChime();
            showJuice(`💨 درفت خرافي (${dSec}ث)! +$${dReward}`);
          }
          driftTimer = 0;
        }
        const wheelRig = playerCarMesh.userData.wheels as
          | Array<{ steerPivot: THREE.Group; spinPivot: THREE.Group; isFront: boolean }>
          | undefined;
        if (wheelRig) {
          wheelRig.forEach((w) => {
            w.spinPivot.rotation.x += (carSpeed * dt) / 0.34;
            if (w.isFront) {
              w.steerPivot.rotation.y = THREE.MathUtils.damp(w.steerPivot.rotation.y, steer * 0.42, 10, dt);
            }
          });
        }
        const fx = Math.sin(playerCarMesh.rotation.y);
        const fz = Math.cos(playerCarMesh.rotation.y);
        playerCarMesh.position.x = THREE.MathUtils.clamp(
          playerCarMesh.position.x + fx * carSpeed * dt,
          -124,
          124
        );
        playerCarMesh.position.z = THREE.MathUtils.clamp(
          playerCarMesh.position.z + fz * carSpeed * dt,
          -124,
          124
        );

        // Stunt Ramps jump physics + Air-time reward
        if (carHeightY === 0 && Math.abs(carSpeed) > 8.5) {
          for (const rmp of allRamps) {
            if (Math.hypot(playerCarMesh.position.x - rmp.x, playerCarMesh.position.z - rmp.z) < 3.8) {
              carVelY = activeCarRef.current?.id === 'car_booster' ? 11.4 : 9.6;
              carHeightY = 0.08;
              airTime = 0;
              soundFX.playChime();
              camShake = 0.25;
              break;
            }
          }
        }
        if (carHeightY > 0 || carVelY > 0) {
          airTime += dt;
          carVelY -= 21 * dt;
          carHeightY += carVelY * dt;
          if (carHeightY <= 0) {
            carHeightY = 0;
            carVelY = 0;
            if (airTime >= 0.55) {
              const jSec = Number(airTime.toFixed(2));
              const jReward = Math.min(950, Math.round(airTime * 340) * nightMult);
              callbacksRef.current.onCityPurchase({ cost: -jReward, fameDelta: 2 });
              updateRecord({ bestJumpSec: jSec });
              soundFX.playChime();
              camShake = 0.3;
              showJuice(`🚀 قفزة في الهواء (${jSec}ث)! +$${jReward}`);
            }
            airTime = 0;
          }
        }
        playerCarMesh.position.y = carHeightY;

        // Traffic collision check & fine
        if (collisionCooldown <= 0 && carHeightY < 0.7 && Math.abs(carSpeed) > 2.5) {
          for (const tc of trafficCars) {
            if (playerCarMesh.position.distanceTo(tc.mesh.position) < 2.85) {
              collisionCooldown = 2.4;
              carSpeed = -carSpeed * 0.45;
              conditionRef.current = Math.max(10, conditionRef.current - 6);
              soundFX.playTrafficHorn();
              callbacksRef.current.onCityPurchase({ cost: 150 });
              showToast('🚨 تصادم مروري! مخالفة $150 وانخفاض حالة السيارة');
              break;
            }
          }
        }

        if (Math.abs(carSpeed) > 1.5) {
          soundFX.playEngineHum(Math.min(1, Math.abs(carSpeed) / 22));
        }

        playerRig.root.position.copy(playerCarMesh.position);
        playerTransformRef.current = {
          x: playerCarMesh.position.x,
          z: playerCarMesh.position.z,
          rotY: playerCarMesh.rotation.y,
        };

        // Fuel consumption & Condition wear
        if (Math.abs(carSpeed) > 0.8 && activeCarRef.current) {
          fuelRef.current = Math.max(0, fuelRef.current - dt * 0.72);
          conditionRef.current = Math.max(10, conditionRef.current - dt * 0.16);
        }
        if (elapsed - lastSpeedUi > 0.18) {
          lastSpeedUi = elapsed;
          setSpeedKmh(Math.round(Math.abs(carSpeed) * 9.2));
          setFuelUi(Math.round(fuelRef.current));
          setConditionUi(Math.round(conditionRef.current));
        }
        if (elapsed - lastVitalsSync > 6.0 && activeCarRef.current) {
          lastVitalsSync = elapsed;
          callbacksRef.current.onUpdateCarVitals?.(
            activeCarRef.current.id,
            fuelRef.current,
            conditionRef.current
          );
        }
      } else {
        playerRig.root.visible = true;
        camera.fov = THREE.MathUtils.lerp(camera.fov, 54, dt * 6);
        camera.updateProjectionMatrix();

        if (superJumpRequestRef.current) {
          superJumpRequestRef.current = false;
          if (playerAirY === 0) {
            playerVelY = funModeRef.current ? 13.6 : 9.2;
            playerAirY = 0.05;
            soundFX.playKick(0.6);
          }
        }
        if (superDashRequestRef.current) {
          superDashRequestRef.current = false;
          const dashSpeed = funModeRef.current ? 28 : 19;
          walkVelX = Math.sin(playerRig.root.rotation.y) * dashSpeed;
          walkVelZ = Math.cos(playerRig.root.rotation.y) * dashSpeed;
          camShake = 0.14;
          soundFX.playKick(0.8);
        }
        if (playerAirY > 0 || playerVelY > 0) {
          playerVelY -= 22 * dt;
          playerAirY += playerVelY * dt;
          if (playerAirY <= 0) {
            playerAirY = 0;
            playerVelY = 0;
          }
        }
        const mtnGroundY = getMountainHeight(playerRig.root.position.x, playerRig.root.position.z);
        const inSea = playerRig.root.position.x > 128.5;
        if (inSea !== isSwimmingSeaRef.current) {
          isSwimmingSeaRef.current = inSea;
          setIsSwimmingSea(inSea);
          if (inSea) soundFX.playWaterSplash();
        }
        playerRig.root.position.y = inSea
          ? -0.35 + Math.sin(elapsed * 4.2) * 0.06
          : mtnGroundY + playerAirY;
        playerRig.root.rotation.x = inSea ? 0.68 : 0;
        if (Math.abs(mx) > 0.08 || Math.abs(mz) > 0.08) {
          const cosY = Math.cos(camYaw);
          const sinY = Math.sin(camYaw);
          _moveVec.set(mx * cosY + mz * sinY, 0, -mx * sinY + mz * cosY);
          if (_moveVec.length() > 1) _moveVec.normalize();
          const walkSpeed = sprinting ? 10.2 : 6.4;
          walkVelX = THREE.MathUtils.damp(walkVelX, _moveVec.x * walkSpeed, 12, dt);
          walkVelZ = THREE.MathUtils.damp(walkVelZ, _moveVec.z * walkSpeed, 12, dt);
        } else {
          walkVelX = THREE.MathUtils.damp(walkVelX, 0, 14, dt);
          walkVelZ = THREE.MathUtils.damp(walkVelZ, 0, 14, dt);
        }
        const spd = Math.hypot(walkVelX, walkVelZ);
        if (spd > 0.08) {
          playerRig.root.position.x = THREE.MathUtils.clamp(
            playerRig.root.position.x + walkVelX * dt,
            -126,
            162
          );
          playerRig.root.position.z = THREE.MathUtils.clamp(
            playerRig.root.position.z + walkVelZ * dt,
            -126,
            126
          );
          const targetYaw = Math.atan2(walkVelX, walkVelZ);
          let diff = targetYaw - playerRig.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          playerRig.root.rotation.y += diff * Math.min(1, dt * 12);
          if (playerRig.root.position.x > 122 && spd > 1.0) {
            soundFX.playWaterSplash();
          } else if (spd > 1.4) {
            soundFX.playFootstep(sprinting);
          }
        }
        animatePlayerRig(playerRig, spd, elapsed, 0);
        playerTransformRef.current = {
          x: playerRig.root.position.x,
          z: playerRig.root.position.z,
          rotY: playerRig.root.rotation.y,
        };
      }

      // 3. Hidden Collectible Secrets Pickup & Animation
      for (const [secId, orb] of secretMeshes.entries()) {
        orb.rotation.y += dt * 1.9;
        orb.position.y = 1.15 + Math.sin(elapsed * 2.6) * 0.2;
        if (
          Math.hypot(
            playerRig.root.position.x - orb.position.x,
            playerRig.root.position.z - orb.position.z
          ) < 2.6
        ) {
          scene.remove(orb);
          secretMeshes.delete(secId);
          collectedSecretsRef.current.add(secId);
          soundFX.playSecretCollect();
          callbacksRef.current.onCollectSecret?.(secId, 5000, 3);
          const secMeta = SECRET_COORDS.find((s) => s.id === secId);
          showToast(`🏆 عثرت على الكنز السري (${secMeta?.label ?? ''})! +$5,000 و +3 شهرة`);
        }
      }

      // 4. Timed Street Race Checkpoint Tracker
      if (raceActive) {
        const prevRounded = Math.ceil(raceTimer);
        raceTimer -= dt;
        const nextRounded = Math.max(0, Math.ceil(raceTimer));
        raceRing.rotation.y += dt * 2.2;
        if (raceTimer <= 0) {
          raceActive = false;
          raceRing.visible = false;
          setRaceState({ active: false, checkpoint: 0, timeLeft: 0 });
          showToast('⏱️ انتهى وقت السباق! حاول مجدداً من نقطة البداية.');
        } else {
          const [cpx, cpz] = RACE_CHECKPOINTS[raceCpIndex];
          if (Math.hypot(playerRig.root.position.x - cpx, playerRig.root.position.z - cpz) < 6.0) {
            raceCpIndex += 1;
            soundFX.playChime();
            if (raceCpIndex >= RACE_CHECKPOINTS.length) {
              raceActive = false;
              raceRing.visible = false;
              setRaceState({ active: false, checkpoint: 0, timeLeft: 0 });
              callbacksRef.current.onCityPurchase({ cost: -8500, fameDelta: 4 });
              soundFX.playGoalCheer();
              showToast('🏆 أنهيت سباق الشوارع بالمركز الأول! +$8,500 و +4 شهرة');
            } else {
              const [nx, nz] = RACE_CHECKPOINTS[raceCpIndex];
              raceRing.position.set(nx, 2.5, nz);
              setRaceState({ active: true, checkpoint: raceCpIndex, timeLeft: nextRounded });
            }
          } else if (nextRounded !== prevRounded) {
            setRaceState({ active: true, checkpoint: raceCpIndex, timeLeft: nextRounded });
          }
        }
      }

      // 5. Dynamic District Name Detector
      const pxNow = playerRig.root.position.x;
      const pzNow = playerRig.root.position.z;
      const nextDist =
        pxNow > 58
          ? 'الكورنيش والشاطئ'
          : pxNow > 18 && pzNow < -12
            ? 'حي الملعب والأكاديمية'
            : pzNow > 28
              ? 'الحي السكني الفاخر'
              : 'الحي التجاري ووسط المدينة';
      if (nextDist !== lastDistrictCheck) {
        lastDistrictCheck = nextDist;
        setDistrictLabel(nextDist);
      }

      // Family Companion Visibility & Follow Logic
      const showCompanions = familyInCarRef.current && !inVehicleRef.current;
      let visibleIdx = 0;
      familyFollowers.forEach((ff) => {
        const picked = showCompanions && selectedFamilyKeysRef.current.includes(ff.key);
        ff.rig.root.visible = picked;
        if (picked) {
          const offsetX = -Math.sin(playerRig.root.rotation.y) * (1.4 + visibleIdx * 1.1) + (visibleIdx % 2 === 1 ? 0.65 : -0.45);
          const offsetZ = -Math.cos(playerRig.root.rotation.y) * (1.4 + visibleIdx * 1.1);
          ff.rig.root.position.x = THREE.MathUtils.damp(ff.rig.root.position.x, playerRig.root.position.x + offsetX, 6, dt);
          ff.rig.root.position.z = THREE.MathUtils.damp(ff.rig.root.position.z, playerRig.root.position.z + offsetZ, 6, dt);
          ff.rig.root.rotation.y = playerRig.root.rotation.y;
          animatePlayerRig(ff.rig, Math.hypot(walkVelX, walkVelZ), elapsed, visibleIdx + 2);
          visibleIdx++;
        }
      });

      // Mini-Pitch Ball Physics & Goal Scoring
      if (goalScoredCooldown > 0) {
        goalScoredCooldown = Math.max(0, goalScoredCooldown - dt);
        if (goalScoredCooldown === 0) {
          pitchBall.position.copy(PITCH_BALL_HOME);
          ballVel.set(0, 0, 0);
        }
      } else {
        if (actionTriggerRef.current.shoot) {
          actionTriggerRef.current.shoot = false;
          if (!inVehicleRef.current && playerRig.root.position.distanceTo(pitchBall.position) < 3.5) {
            const dx = PITCH_GOAL_POS.x - pitchBall.position.x + (Math.random() - 0.5) * 1.1;
            const dz = PITCH_GOAL_POS.z - pitchBall.position.z;
            const len = Math.max(0.1, Math.hypot(dx, dz));
            ballVel.set((dx / len) * 16.5, 2.2, (dz / len) * 16.5);
            soundFX.playKick();
          }
        }
        if (!inVehicleRef.current && playerRig.root.position.distanceTo(pitchBall.position) < 0.9) {
          const dx = pitchBall.position.x - playerRig.root.position.x;
          const dz = pitchBall.position.z - playerRig.root.position.z;
          const len = Math.max(0.1, Math.hypot(dx, dz));
          ballVel.x = (dx / len) * 6.5;
          ballVel.z = (dz / len) * 6.5;
        }
        pitchBall.position.addScaledVector(ballVel, dt);
        ballVel.multiplyScalar(Math.pow(0.28, dt));
        if (pitchBall.position.y > 0.24) {
          ballVel.y -= 9.8 * dt;
          pitchBall.position.y = Math.max(0.24, pitchBall.position.y);
        }
        if (
          Math.abs(pitchBall.position.x - PITCH_GOAL_POS.x) < 2.35 &&
          pitchBall.position.z <= PITCH_GOAL_POS.z + 0.2 &&
          pitchBall.position.z >= PITCH_GOAL_POS.z - 1.8
        ) {
          goalScoredCooldown = 1.6;
          soundFX.playGoalCheer();
          callbacksRef.current.onMiniPitchGoal();
          showToast('⚽ هدف رائع في ملعب الساحة! +$1,500 و +6 خبرة OVR');
        }
      }

      // Sync Online Players & Their Houses
      const rpList = remotePlayersRef.current.slice(0, REMOTE_HOUSE_PLOTS.length);
      const activeIds = new Set<string>();
      rpList.forEach((rp, idx) => {
        activeIds.add(rp.accountId);
        let entry = remoteAvatars.get(rp.accountId);
        if (!entry) {
          const rClub = getClubById(rp.clubId);
          const containerG = new THREE.Group();
          const walkRig = createPlayerModel({
            appearance: rp.appearance,
            primaryColor: rClub.primaryColor,
            secondaryColor: rClub.secondaryColor,
            jerseyNumber: 10,
            heightCm: 178,
            maxAniso,
          });
          const carMesh = createLuxuryCarModel(rp.carColorHex || '#0284c7');
          carMesh.visible = false;
          containerG.add(walkRig.root, carMesh);
          containerG.position.set(rp.x, 0, rp.z);
          remoteAvatarGroup.add(containerG);
          entry = {
            container: containerG,
            walkRig,
            carMesh,
            targetX: rp.x,
            targetZ: rp.z,
            targetRotY: rp.rotY,
            inVehicle: rp.inVehicle,
            familyRigs: [],
          };
          remoteAvatars.set(rp.accountId, entry);
        }
        entry.targetX = rp.x;
        entry.targetZ = rp.z;
        entry.targetRotY = rp.rotY;
        entry.inVehicle = rp.inVehicle;
        entry.container.position.x = THREE.MathUtils.damp(entry.container.position.x, entry.targetX, 9, dt);
        entry.container.position.z = THREE.MathUtils.damp(entry.container.position.z, entry.targetZ, 9, dt);
        entry.walkRig.root.visible = !entry.inVehicle;
        entry.carMesh.visible = entry.inVehicle;
        const activeChild = entry.inVehicle ? entry.carMesh : entry.walkRig.root;
        activeChild.rotation.y = entry.targetRotY;
        if (!entry.inVehicle) {
          animatePlayerRig(entry.walkRig, 1.5, elapsed, idx);
        }
        const comps = rp.familyCompanions ?? [];
        while (entry.familyRigs.length < comps.length) {
          const fc = comps[entry.familyRigs.length];
          const fr = createPlayerModel({
            appearance: {
              skinTone: rp.appearance?.skinTone ?? '#d8a074',
              hairStyle: fc.gender === 'boy' ? 'short' : 'long',
              hairColor: rp.appearance?.hairColor ?? '#1c1917',
              facialHair: 'none',
              bootColor: '#10b981',
            },
            primaryColor: fc.gender === 'spouse' ? '#ec4899' : '#38bdf8',
            secondaryColor: '#f8fafc',
            jerseyNumber: 7,
            heightCm: fc.gender === 'spouse' ? 168 : 132,
            maxAniso,
          });
          if (fc.gender !== 'spouse') fr.root.scale.setScalar(0.68);
          entry.container.add(fr.root);
          entry.familyRigs.push(fr);
        }
        entry.familyRigs.forEach((fr, fi) => {
          const visible = !entry.inVehicle && fi < comps.length;
          fr.root.visible = visible;
          if (visible) {
            fr.root.position.set(
              -Math.sin(entry.targetRotY) * (1.3 + fi * 0.95) + (fi % 2 === 0 ? -0.45 : 0.45),
              0,
              -Math.cos(entry.targetRotY) * (1.3 + fi * 0.95)
            );
            fr.root.rotation.y = entry.targetRotY;
            animatePlayerRig(fr, 1.2, elapsed, fi + 3);
          }
        });
        projectToBadge(
          `rp_${rp.accountId}`,
          entry.container.position.x,
          2.6,
          entry.container.position.z
        );

        const plot = REMOTE_HOUSE_PLOTS[idx];
        const sig = `${rp.houseTier}_${rp.clubId}`;
        if (renderedHouseSigs.get(rp.accountId) !== sig) {
          const oldH = remoteHouseMeshes.get(rp.accountId);
          if (oldH) remoteHousesGroup.remove(oldH);
          const rClub = getClubById(rp.clubId);
          const hMesh = buildExteriorHouseMesh(rp.houseTier, rClub.primaryColor);
          hMesh.position.set(plot.x, 0, plot.z);
          hMesh.rotation.y = plot.rotY;
          remoteHousesGroup.add(hMesh);
          remoteHouseMeshes.set(rp.accountId, hMesh);
          renderedHouseSigs.set(rp.accountId, sig);
        }
        projectToBadge(`house_${rp.accountId}`, plot.x, 6.8, plot.z);
      });

      for (const [id, entry] of remoteAvatars.entries()) {
        if (!activeIds.has(id)) {
          remoteAvatarGroup.remove(entry.container);
          remoteAvatars.delete(id);
          const oldH = remoteHouseMeshes.get(id);
          if (oldH) remoteHousesGroup.remove(oldH);
          remoteHouseMeshes.delete(id);
          renderedHouseSigs.delete(id);
        }
      }

      // Sync passenger riding inside a friend's car
      if (ridingWithAccountIdRef.current) {
        const hostEntry = remoteAvatars.get(ridingWithAccountIdRef.current);
        const hostRp = remotePlayersRef.current.find((r) => r.accountId === ridingWithAccountIdRef.current);
        if (!hostEntry || !hostRp || !hostRp.inVehicle) {
          ridingWithAccountIdRef.current = null;
          setRidingWithAccountId(null);
          playerRig.root.visible = true;
          showToast('🚪 نزل خويك من السيارة، وعدت للمشي.');
        } else {
          playerRig.root.visible = false;
          playerRig.root.position.set(hostEntry.container.position.x, 0, hostEntry.container.position.z);
          playerTransformRef.current = {
            x: hostEntry.container.position.x,
            z: hostEntry.container.position.z,
            rotY: hostEntry.carMesh.rotation.y,
          };
        }
      }

      const selfPos = inVehicleRef.current ? playerCarMesh.position : playerRig.root.position;
      projectToBadge('self_player', selfPos.x, inVehicleRef.current || ridingWithAccountIdRef.current ? 3.1 : 2.6, selfPos.z);
      projectToBadge('own_house', OWN_HOUSE_POS.x, 7.2, OWN_HOUSE_POS.z);
      projectToBadge('phone_store_bldg', PHONE_STORE_POS.x, 7.6, PHONE_STORE_POS.z);
      projectToBadge('toy_store_bldg', TOY_STORE_POS.x, 7.2, TOY_STORE_POS.z);
      projectToBadge('electronics_store_bldg', ELECTRONICS_STORE_POS.x, 7.2, ELECTRONICS_STORE_POS.z);
      projectToBadge('furniture_store_bldg', FURNITURE_STORE_POS.x, 7.2, FURNITURE_STORE_POS.z);
      projectToBadge('clothing_store_bldg', CLOTHING_STORE_POS.x, 7.2, CLOTHING_STORE_POS.z);
      projectToBadge('mosque_bldg', MOSQUE_POS.x, 8.2, MOSQUE_POS.z);
      projectToBadge('dealership_bldg', DEALERSHIP_POS.x, 6.2, DEALERSHIP_POS.z);
      projectToBadge('grocery_bldg', GROCERY_POS.x, 5.8, GROCERY_POS.z);
      projectToBadge('restaurant_bldg', RESTAURANT_POS.x, 5.8, RESTAURANT_POS.z);
      projectToBadge('market_bldg', MARKET_POS.x, 6.4, MARKET_POS.z);
      projectToBadge('school_bldg', SCHOOL_POS.x, 7.0, SCHOOL_POS.z);
      projectToBadge('fuel_bldg', FUEL_STATION_POS.x, 6.4, FUEL_STATION_POS.z);
      projectToBadge('corniche_bldg', CORNICHE_POS.x, 4.5, CORNICHE_POS.z);
      projectToBadge('stadium_bldg', STADIUM_GATE_POS.x, 7.5, STADIUM_GATE_POS.z);
      projectToBadge('race_bldg', RACE_START_POS.x, 5.8, RACE_START_POS.z);
      ownedLandPropsRef.current.forEach((lp, idx) => {
        const pos = getLandPlotPosition(lp.id, idx);
        projectToBadge(`land_${lp.id}`, pos.x, 6.8, pos.z);
      });

      // Proximity Detection
      const pPos = playerRig.root.position;
      let nextNear: NearInteractTarget = { kind: 'none' };
      if (!inVehicleRef.current && !ridingWithAccountIdRef.current) {
        for (const rp of rpList) {
          if (rp.inVehicle) {
            const entry = remoteAvatars.get(rp.accountId);
            if (entry && pPos.distanceTo(entry.container.position) < 5.2) {
              nextNear = { kind: 'remote_car', player: rp };
              break;
            }
          }
        }
      }
      if (nextNear.kind === 'none' && !inVehicleRef.current && !ridingWithAccountIdRef.current && pPos.distanceTo(playerCarMesh.position) < 5.2) {
        nextNear = { kind: 'car' };
      } else if (pPos.distanceTo(DEALERSHIP_POS) < 8.5) {
        nextNear = { kind: 'dealership' };
      } else if (pPos.distanceTo(SCHOOL_POS) < 10.5) {
        nextNear = { kind: 'school' };
      } else if (pPos.distanceTo(FUEL_STATION_POS) < 9.5) {
        nextNear = { kind: 'fuel_station' };
      } else if (pPos.distanceTo(CORNICHE_POS) < 11.5) {
        nextNear = { kind: 'corniche' };
      } else if (pPos.distanceTo(STADIUM_GATE_POS) < 10.5) {
        nextNear = { kind: 'stadium_gate' };
      } else if (pPos.distanceTo(RACE_START_POS) < 7.5) {
        nextNear = { kind: 'race_start' };
      } else if (pPos.distanceTo(GROCERY_POS) < 7.2) {
        nextNear = { kind: 'grocery' };
      } else if (pPos.distanceTo(PHONE_STORE_POS) < 7.2) {
        nextNear = { kind: 'phone_store' };
      } else if (pPos.distanceTo(TOY_STORE_POS) < 7.2) {
        nextNear = { kind: 'toy_store' };
      } else if (pPos.distanceTo(ELECTRONICS_STORE_POS) < 7.8) {
        nextNear = { kind: 'electronics_store' };
      } else if (pPos.distanceTo(FURNITURE_STORE_POS) < 7.8) {
        nextNear = { kind: 'furniture_store' };
      } else if (pPos.distanceTo(CLOTHING_STORE_POS) < 7.8) {
        nextNear = { kind: 'clothing_store' };
      } else if (pPos.distanceTo(MOSQUE_POS) < 8.5) {
        nextNear = { kind: 'mosque' };
      } else if (pPos.distanceTo(RESTAURANT_POS) < 7.5) {
        nextNear = { kind: 'restaurant' };
      } else if (pPos.distanceTo(MARKET_POS) < 8.5) {
        nextNear = { kind: 'market' };
      } else if (pPos.distanceTo(pitchBall.position) < 4.5) {
        nextNear = { kind: 'pitch' };
      } else if (pPos.distanceTo(PLAZA_CENTER_POS) < 7.5) {
        nextNear = { kind: 'plaza' };
      } else if (pPos.distanceTo(OWN_HOUSE_POS) < 8.5) {
        nextNear = { kind: 'own_house' };
      } else {
        for (let i = 0; i < ownedLandPropsRef.current.length; i++) {
          const lp = ownedLandPropsRef.current[i];
          const pos = getLandPlotPosition(lp.id, i);
          if (Math.hypot(pPos.x - pos.x, pPos.z - pos.z) < 9.6) {
            nextNear = { kind: 'owned_land', prop: lp };
            break;
          }
        }
        if (nextNear.kind === 'none') {
          for (let i = 0; i < rpList.length; i++) {
            const plot = REMOTE_HOUSE_PLOTS[i];
            if (Math.hypot(pPos.x - plot.x, pPos.z - plot.z) < 8.8) {
              nextNear = { kind: 'remote_house', player: rpList[i] };
              break;
            }
          }
        }
      }
      if (
        nextNear.kind !== nearTargetRef.current.kind ||
        (nextNear.kind === 'owned_land' &&
          nearTargetRef.current.kind === 'owned_land' &&
          nextNear.prop.id !== nearTargetRef.current.prop.id)
      ) {
        setNearTarget(nextNear);
      }

      if (actionTriggerRef.current.interact) {
        actionTriggerRef.current.interact = false;
        const nt = nextNear;
        if (nt.kind === 'car') {
          actionTriggerRef.current.toggleCar = true;
        } else if (nt.kind === 'remote_car') {
          inVehicleRef.current = false;
          setInVehicle(false);
          ridingWithAccountIdRef.current = nt.player.accountId;
          setRidingWithAccountId(nt.player.accountId);
          playerRig.root.visible = false;
          soundFX.playChime();
          showToast(`🚗 ركبت مع ${nt.player.playerName} في سيارته!`);
        } else if (nt.kind === 'dealership') {
          setEnteredShop('dealership');
        } else if (nt.kind === 'grocery') {
          setEnteredShop('grocery');
        } else if (nt.kind === 'phone_store') {
          setEnteredShop('phone_store');
        } else if (nt.kind === 'toy_store') {
          setEnteredShop('toy_store');
        } else if (nt.kind === 'electronics_store') {
          setEnteredShop('electronics_store');
        } else if (nt.kind === 'furniture_store') {
          setEnteredShop('furniture_store');
        } else if (nt.kind === 'clothing_store') {
          setEnteredShop('clothing_store');
        } else if (nt.kind === 'mosque') {
          if (!career.profile.isMuslim) {
            showToast('🕌 هذا المسجد لأداء الصلوات للاعبين المسلمين.');
          } else {
            const allP: Array<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'> = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
            const nextP = allP.find((p) => Array.isArray(career.prayersToday) || !career.prayersToday?.[p]);
            if (!nextP) {
              showToast('🕌 أتممت جميع الصلوات الخمس اليوم، تقبل الله!');
            } else {
              callbacksRef.current.onUpdateCareer?.((prev) => performPrayer(prev, nextP));
              soundFX.playChime();
              showToast(`🕌 أدّيت صلاة اليوم بنجاح (+سعادة وانضباط)!`);
            }
          }
        } else if (nt.kind === 'restaurant') {
          setEnteredShop('restaurant');
        } else if (nt.kind === 'market') {
          setEnteredShop('market');
        } else if (nt.kind === 'fuel_station') {
          setActiveStore('fuel_station');
        } else if (nt.kind === 'stadium_gate') {
          setActiveStore('stadium_press');
        } else if (nt.kind === 'race_start') {
          raceStartRequestRef.current = true;
        } else if (nt.kind === 'corniche') {
          if (career.family.maritalStatus === 'married') {
            callbacksRef.current.onFamilyActivity?.('picnic');
          } else {
            callbacksRef.current.onCityPurchase({ cost: 0, fitnessDelta: 15, moraleDelta: 5 });
          }
          soundFX.playWaterSplash();
          showToast('🏖️ استمتعت مع عائلتك على شاطئ الكورنيش! (+سعادة ولياقة)');
        } else if (nt.kind === 'school') {
          callbacksRef.current.onFamilyActivity?.('school');
          callbacksRef.current.onCompleteDailyMission?.();
          setFamilyInCar(false);
          soundFX.playChime();
          showToast('🏫 تم توصيل الأبناء إلى مدرسة الأبطال بنجاح! (+سعادة العائلة)');
        } else if (nt.kind === 'plaza') {
          callbacksRef.current.onCompleteDailyMission?.();
          soundFX.playChime();
          showToast('🏆 احتفلت مع الجماهير في الساحة الوسطى!');
        } else if (nt.kind === 'own_house') {
          callbacksRef.current.onOpenOwnHouse();
        } else if (nt.kind === 'owned_land') {
          const lp = nt.prop;
          if (lp.buildType === 'small_house' || lp.buildType === 'luxury_mansion') {
            if (lp.id === career.activeHouseId) {
              callbacksRef.current.onOpenOwnHouse();
            } else {
              setCustomHousePreview(lp);
            }
          } else if (lp.buildType === 'none') {
            showToast('🏗️ أرضك جاهزة للبناء! اختر نوع المشروع من تبويب العقارات والأراضي في المسيرة.');
          } else if (lp.buildType === 'commercial_shops' || lp.buildType === 'showroom') {
            if (!claimedLandBonusRef.current.has(lp.id)) {
              claimedLandBonusRef.current.add(lp.id);
              callbacksRef.current.onCityPurchase({ cost: 0, moraleDelta: 4, fameDelta: 2 });
            }
            soundFX.playChime();
            showToast(`🏢 تفقّدت ${lp.name} — دخل أسبوعي +$${lp.weeklyIncome.toLocaleString()}!`);
          } else if (lp.buildType === 'restaurant' || lp.buildType === 'cafe') {
            if (!claimedLandBonusRef.current.has(lp.id)) {
              claimedLandBonusRef.current.add(lp.id);
              callbacksRef.current.onCityPurchase({ cost: 0, fitnessDelta: 25, moraleDelta: 4 });
              showToast(`☕ ضيافة VIP مجانية في ${lp.name}! +25% طاقة و +4 معنويات`);
            } else {
              showToast(`☕ ${lp.name} يعمل بأقصى طاقة (+$${lp.weeklyIncome.toLocaleString()}/أسبوع)!`);
            }
            soundFX.playChime();
          } else if (lp.buildType === 'private_pitch' || lp.buildType === 'gym') {
            if (!claimedLandBonusRef.current.has(lp.id)) {
              claimedLandBonusRef.current.add(lp.id);
              callbacksRef.current.onCityPurchase({ cost: 0, readinessDelta: 14, ovrProgressDelta: 8 });
              showToast(`🏋️ تمرين خاص في ${lp.name}! +14% جاهزية و +8 خبرة OVR`);
            } else {
              showToast(`🏋️ مشروعك الرياضي يمنحك +${lp.trainingBonus}% تسريع بالتدريبات!`);
            }
            soundFX.playChime();
          }
        } else if (nt.kind === 'remote_house') {
          const rp = nt.player;
          setVisitingGuest({
            ownerAccountId: rp.accountId,
            ownerName: rp.playerName,
            clubId: rp.clubId,
            jerseyNumber: 10,
            houseTier: rp.houseTier,
            houseName: rp.houseName,
            trophiesCount: rp.trophiesCount,
            carColorHex: rp.carColorHex,
            carName: rp.carName,
            likesCount: rp.houseLikes ?? 0,
            ratingAvg: rp.houseRating ?? 5.0,
          });
        }
      }

      // Broadcast player position to server every 110ms
      if (elapsed - lastNetSend > 0.11 && wsRef.current?.readyState === WebSocket.OPEN) {
        lastNetSend = elapsed;
        const payload = {
          type: 'grounds:update',
          careerId: career.id,
          x: playerTransformRef.current.x,
          z: playerTransformRef.current.z,
          rotY: playerTransformRef.current.rotY,
          inVehicle: inVehicleRef.current,
          carColorHex:
            activeCarRef.current?.customColorHex ?? activeCarRef.current?.colorHex ?? '#0284c7',
          carName: activeCarRef.current?.name ?? 'سيارة تجربة',
          familyCompanions: familyInCarRef.current
            ? [
                ...(career.family.maritalStatus === 'married' && selectedFamilyKeysRef.current.includes('spouse')
                  ? [{ name: career.family.spouseName ?? 'الزوجة', gender: 'spouse' as const }]
                  : []),
                ...career.family.children
                  .filter((c) => selectedFamilyKeysRef.current.includes(c.id))
                  .map((c) => ({ name: c.name, gender: c.gender })),
              ]
            : [],
        };
        wsRef.current.send(JSON.stringify(payload));
        void syncGroundsPresenceMirror(career.id, payload);
      }

      // Breakables & Energy Pulse [Q] physics
      if (pulseRequestRef.current) {
        pulseRequestRef.current = false;
        const pCenter = inVehicleRef.current ? playerCarMesh.position : playerRig.root.position;
        pulseRing.position.set(pCenter.x, 0.12, pCenter.z);
        pulseRing.visible = true;
        pulseScale = 0.6;
        soundFX.playKick(0.95);
        camShake = 0.22;
        if (pitchBall.position.distanceTo(pCenter) < 7.5) {
          const dir = pitchBall.position.clone().sub(pCenter).setY(0).normalize();
          ballVel.copy(dir.multiplyScalar(18));
        }
        breakables.forEach((br) => {
          if (!br.broken && br.mesh.position.distanceTo(pCenter) < 7.2) {
            br.broken = true;
            br.respawnTimer = 16;
            const d = br.mesh.position.clone().sub(pCenter).setY(0).normalize();
            br.vx = d.x * 12;
            br.vy = 6.5;
            br.vz = d.z * 12;
            const reward = 120 * nightMult;
            callbacksRef.current.onCityPurchase({ cost: -reward });
            updateRecord({ cratesSmashed: 1 });
            showJuice(`💥 تكسير بنبضة الطاقة! +$${reward}`);
          }
        });
      }
      if (pulseRing.visible) {
        pulseScale += dt * 16;
        pulseRing.scale.setScalar(pulseScale);
        if (pulseScale > 7.5) pulseRing.visible = false;
      }
      const actorPos = inVehicleRef.current ? playerCarMesh.position : playerRig.root.position;
      // Night Secret Crystal
      if (!nightSecretCollected) {
        nightSecretMesh.visible = isNight;
        if (isNight) {
          nightSecretMesh.rotation.y += dt * 2.1;
          nightSecretMesh.position.y = 1.35 + Math.sin(elapsed * 2.5) * 0.22;
          if (nightSecretMesh.position.distanceTo(actorPos) < 3.4) {
            nightSecretCollected = true;
            nightSecretMesh.visible = false;
            collectedSecretsRef.current.add('sec_night_moon');
            callbacksRef.current.onCollectSecret?.('sec_night_moon', 25000, 5);
            soundFX.playChime();
            camShake = 0.2;
            showJuice('🌙💎 اكتشفت كنز القمر الليلي السري! +$25,000');
          }
        }
      }

      // Quick City Jobs Loop
      if (cityJobCancelReqRef.current) {
        cityJobCancelReqRef.current = false;
        activeCityJob = null;
        jobBeaconGroup.visible = false;
        setCityJobUi(null);
      }
      if (cityJobStartReqRef.current) {
        cityJobStartReqRef.current = false;
        const tpl = CITY_JOBS[cityJobIdx % CITY_JOBS.length];
        cityJobIdx++;
        activeCityJob = {
          title: tpl.title,
          targetName: tpl.targetName,
          x: tpl.x,
          z: tpl.z,
          timeLeft: tpl.duration,
          reward: tpl.reward,
        };
        jobBeaconGroup.position.set(tpl.x, 0, tpl.z);
        jobBeaconGroup.visible = true;
        soundFX.playChime();
        showJuice(`📋 بدأت وظيفة: ${tpl.title} → اتجه إلى ${tpl.targetName}`);
      }
      if (activeCityJob) {
        activeCityJob.timeLeft -= dt;
        jobRingMesh.rotation.z += dt * 2.2;
        const jobDist = Math.hypot(actorPos.x - activeCityJob.x, actorPos.z - activeCityJob.z);
        if (jobDist < 5.8) {
          const bonus = funModeRef.current ? Math.round(activeCityJob.reward * 1.25) : activeCityJob.reward;
          callbacksRef.current.onCityPurchase({ cost: -bonus });
          setJobsDoneCount((c) => c + 1);
          soundFX.playChime();
          camShake = 0.18;
          showJuice(`✅ أنجزت الوظيفة بنجاح! +$${bonus.toLocaleString()}`);
          activeCityJob = null;
          jobBeaconGroup.visible = false;
          setCityJobUi(null);
        } else if (activeCityJob.timeLeft <= 0) {
          showJuice('⏱️ انتهى وقت الوظيفة السريعة!');
          activeCityJob = null;
          jobBeaconGroup.visible = false;
          setCityJobUi(null);
        } else {
          cityJobUiTimer += dt;
          if (cityJobUiTimer >= 0.25) {
            cityJobUiTimer = 0;
            setCityJobUi({
              active: true,
              title: activeCityJob.title,
              targetName: activeCityJob.targetName,
              timeLeft: Math.ceil(activeCityJob.timeLeft),
              reward: activeCityJob.reward,
              dist: Math.round(jobDist),
            });
          }
        }
      }
      breakables.forEach((br) => {
        if (!br.broken) {
          const hitRadius = inVehicleRef.current ? 2.2 : 1.15;
          if (br.mesh.position.distanceTo(actorPos) < hitRadius && (inVehicleRef.current ? Math.abs(carSpeed) > 2 : true)) {
            br.broken = true;
            br.respawnTimer = 16;
            br.vx = (br.mesh.position.x - actorPos.x) * 6;
            br.vy = 6.2;
            br.vz = (br.mesh.position.z - actorPos.z) * 6;
            const reward = 120 * nightMult;
            callbacksRef.current.onCityPurchase({ cost: -reward });
            updateRecord({ cratesSmashed: 1 });
            soundFX.playKick(0.7);
            camShake = 0.16;
            showJuice(`📦 +$${reward}`);
          }
        } else {
          br.respawnTimer -= dt;
          br.vy -= 18 * dt;
          br.mesh.position.x += br.vx * dt;
          br.mesh.position.y = Math.max(0.45, br.mesh.position.y + br.vy * dt);
          br.mesh.position.z += br.vz * dt;
          br.mesh.rotation.x += dt * 6;
          br.mesh.rotation.z += dt * 5;
          if (br.respawnTimer <= 0) {
            br.broken = false;
            br.vx = 0;
            br.vy = 0;
            br.vz = 0;
            br.mesh.position.set(br.homeX, 0.5, br.homeZ);
            br.mesh.rotation.set(0, 0, 0);
          }
        }
      });

      const effectiveDist = inVehicleRef.current ? Math.max(9.0, camDist) : camDist;
      const effectiveYaw = inVehicleRef.current && !draggingCam && Math.abs(camYaw) < 0.01
        ? playerCarMesh.rotation.y + Math.PI
        : camYaw;
      const horizDist = Math.cos(camPitch) * effectiveDist;
      const vertDist = Math.sin(camPitch) * effectiveDist;
      _camDesired.set(
        pPos.x + Math.sin(effectiveYaw) * horizDist,
        pPos.y + 1.45 + vertDist,
        pPos.z + Math.cos(effectiveYaw) * horizDist
      );
      camera.position.lerp(_camDesired, Math.min(1, dt * 8.5));
      if (camShake > 0.01) {
        camera.position.x += (Math.random() - 0.5) * camShake;
        camera.position.y += (Math.random() - 0.5) * camShake;
        camShake = Math.max(0, camShake - dt * 1.4);
      }
      camera.lookAt(pPos.x, pPos.y + 1.35, pPos.z);

      const curQ = graphicsQualityRef.current;
      if (renderer.domElement.dataset.quality !== curQ) {
        renderer.domElement.dataset.quality = curQ;
        const dpr = window.devicePixelRatio || 1;
        renderer.setPixelRatio(
          isSoftwareGl ? 1 : curQ === 'low' ? 1 : curQ === 'medium' ? Math.min(dpr, 1.35) : Math.min(dpr, 2)
        );
        renderer.shadowMap.enabled = !isSoftwareGl && curQ !== 'low';
        sun.castShadow = !isSoftwareGl && curQ !== 'low';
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
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvasEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [
    activeHouseTier,
    activeCarColor,
    activeCarAccent,
    landSignature,
    career.id,
    career.contract.jerseyNumber,
    career.family.maritalStatus,
    career.family.children.length,
    careerClub.primaryColor,
    careerClub.secondaryColor,
  ]);

  const handleRateRemoteHouse = async (
    ownerAccountId: string,
    action: 'like' | 'rate',
    stars?: number
  ) => {
    if (!token) return null;
    try {
      const res = await fetch('/api/grounds/house/interact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ownerAccountId, action, stars }),
      });
      if (!res.ok) return null;
      return (await res.json()) as { likesCount: number; ratingAvg: number };
    } catch {
      return null;
    }
  };

  if (customHousePreview) {
    return (
      <House3D
        career={career}
        overrideHouse={customHousePreview}
        onExit={() => setCustomHousePreview(null)}
        onOpenPhone={onOpenPhone}
        onPlayerSleep={onPlayerSleep}
        onPlayWithKidsPitch={onPlayWithKidsPitch}
        onFamilyActivity={onFamilyActivity}
      />
    );
  }

  const dailyMission = career.dailyCityMission;
  const filteredCars = career.cars.filter((c) => {
    if (carCategoryFilter === 'all') return true;
    if (carCategoryFilter === 'eco') return c.category.includes('اقتصادية');
    if (carCategoryFilter === 'family') return c.category.includes('عائلية') || (c.seats ?? 4) >= 6;
    return c.category.includes('رياضية') || c.category.includes('سوبر') || c.category.includes('هايبر');
  });

  const needsFamilyCar =
    career.family.maritalStatus === 'married' &&
    career.family.children.length > 0 &&
    (activeCar?.seats ?? 4) <= 2;

  const sendGroundsChat = () => {
    const clean = chatDraft.trim();
    if (!clean) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'grounds:chat', text: clean }));
    }
    void pushGroundsChatMirror({
      id: `gc_${Date.now()}`,
      senderAccountId: career.id,
      senderName: career.profile.fullName,
      text: clean,
      timestamp: Date.now(),
    });
    setSpeechBubbles((prev) => ({
      ...prev,
      self: { text: clean, expiresAt: Date.now() + 7500 },
    }));
    window.setTimeout(() => setBubbleTick((t) => t + 1), 7600);
    setChatDraft('');
  };

  return (
    <div className="relative w-full h-screen bg-[#0c121e] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {enteredShop && (
        <div className="fixed inset-0 z-[60]">
          <Shop3D
            shopKind={enteredShop}
            career={career}
            onExit={() => setEnteredShop(null)}
            onBuyPhoneModel={onBuyPhoneModel}
            onBuyCar={onBuyCar}
            onCityPurchase={onCityPurchase}
            onToyBought={() => onFamilyActivity?.('home_game')}
            onOpenPhone={onOpenPhone}
            onUpdateCareer={onUpdateCareer}
          />
        </div>
      )}

      {visitingGuest && (
        <div className="fixed inset-0 z-[60]">
          <House3D
            career={career}
            visitorConfig={visitingGuest}
            onExit={() => setVisitingGuest(null)}
            onRateRemoteHouse={handleRateRemoteHouse}
          />
        </div>
      )}

      {/* Projected Screen-Space Name Labels & Chat Speech Bubbles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-20" data-bubble-tick={bubbleTick}>
        {badgeAnchors.map((b) => {
          const targetPlayer = b.playerAccountId
            ? remotePlayers.find((rp) => rp.accountId === b.playerAccountId) ?? null
            : null;
          const nowMs = Date.now();
          const rawBubble =
            b.id === 'self_player'
              ? speechBubbles['self']
              : b.playerAccountId
                ? speechBubbles[b.playerAccountId]
                : undefined;
          const activeBubble = rawBubble && rawBubble.expiresAt > nowMs ? rawBubble.text : null;
          const hideSelf = b.id === 'self_player' && !activeBubble;
          return (
            <div
              key={b.id}
              ref={(el) => {
                if (el) badgeDomRefs.current.set(b.id, el);
                else badgeDomRefs.current.delete(b.id);
              }}
              style={{ opacity: 0 }}
              onClick={() => targetPlayer && setSelectedRemotePlayer(targetPlayer)}
              className={`absolute top-0 left-0 flex flex-col items-center ${
                hideSelf ? 'invisible' : ''
              } ${targetPlayer ? 'pointer-events-auto cursor-pointer' : ''}`}
            >
              {activeBubble && (
                <div className="mb-1 px-3 py-1 rounded-xl bg-white text-slate-950 text-xs font-extrabold shadow-xl max-w-[200px] truncate border-2 border-emerald-400">
                  💬 {activeBubble}
                </div>
              )}
              <div
                className={`px-2.5 py-1 rounded-lg bg-[#080d14]/90 border text-center whitespace-nowrap ${
                  targetPlayer
                    ? 'border-amber-400/75 hover:bg-slate-900'
                    : 'border-emerald-500/45'
                }`}
              >
                <div className="text-[11px] font-extrabold text-white">{b.label}</div>
                {b.sub && <div className="text-[9px] text-emerald-300 font-mono-num">{b.sub}</div>}
              </div>
            </div>
          );
        })}
      </div>

      {isSwimmingSea && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-xl bg-sky-600/90 text-white text-xs font-extrabold shadow-lg border border-sky-300/50">
          🏊 تسبح الآن في شاطئ البحر!
        </div>
      )}

      {ridingWithAccountId && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40">
          <button
            type="button"
            onClick={() => {
              actionTriggerRef.current.toggleCar = true;
            }}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold shadow-xl border border-rose-300/40"
          >
            🚪 نزول من سيارة خويك
          </button>
        </div>
      )}

      {/* Top HUD Bar Collapse/Expand Toggle */}
      <button
        type="button"
        onClick={() => setHudCollapsed((v) => !v)}
        className="pointer-events-auto fixed top-2.5 left-2.5 z-30 px-2.5 py-1 rounded-lg bg-[#0b1320]/85 hover:bg-slate-800 border border-slate-600/70 text-[11px] font-extrabold text-slate-200 shadow-lg backdrop-blur-sm"
      >
        {hudCollapsed ? '👁️ إظهار الأعلى' : '👁️ إخفاء الأعلى'}
      </button>

      {/* Top HUD Bar */}
      {!hudCollapsed && (
      <div className="absolute top-10 inset-x-2.5 sm:inset-x-4 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto space-y-1.5 max-w-[94vw] sm:max-w-md">
          <div className="bg-[#0b1320]/95 border border-slate-700 rounded-xl px-3.5 py-2 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-amber-300">
              <Compass className="w-4 h-4" />
              <span>{districtLabel}</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono-num">
                {remotePlayers.length + 1} متصل
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono-num">
                🏆 {(career.collectedSecrets ?? []).length}/{SECRET_COORDS.length}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-slate-300">
              <span className="text-white font-bold">{career.profile.fullName}</span>
              <span>· {career.profile.age} سنة</span>
              <span className="text-emerald-400">· ${career.bankBalance.toLocaleString()}</span>
              <span className="text-sky-300">· طاقة {career.fitness}%</span>
            </div>

            {raceState.active && (
              <div className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-[11px] font-extrabold text-emerald-200 font-mono-num">
                🏁 سباق الشوارع: نقطة {raceState.checkpoint}/{RACE_CHECKPOINTS.length - 1} · الوقت {raceState.timeLeft}ث
              </div>
            )}

            {inVehicle && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px] font-mono-num">
                <span className="text-amber-400 font-bold">{speedKmh} كم/س</span>
                <span className={fuelUi < 20 ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                  ⛽ وقود {fuelUi}%
                </span>
                <span className={conditionUi < 35 ? 'text-rose-400 font-bold' : 'text-sky-300'}>
                  🔧 حالة {conditionUi}%
                </span>
                {fuelUi < 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        activeCar &&
                        onCityPurchase({ cost: 250 })
                      ) {
                        fuelRef.current = 100;
                        setFuelUi(100);
                        onUpdateCarVitals?.(activeCar.id, 100, conditionRef.current);
                        showToast('⛽ وصلك الوقود الطارئ ($250)!');
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                  >
                    توصيل وقود $250
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Daily City Mission Card */}
          {dailyMission && (
            <div
              className={`bg-[#0b1320]/95 border rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                dailyMission.completed ? 'border-emerald-500/50' : 'border-amber-500/45'
              }`}
            >
              <div>
                <div className="font-extrabold text-amber-300">
                  {dailyMission.completed ? '✅ تم إنجاز مهمة اليوم!' : `🎯 ${dailyMission.title}`}
                </div>
                <div className="text-[10px] text-slate-300">{dailyMission.description}</div>
              </div>
              {!dailyMission.completed && (
                <span className="text-[10px] font-mono-num text-emerald-300 whitespace-nowrap">
                  +${dailyMission.rewardCash}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <DeviceSwitcherCompact compact />
          <button
            type="button"
            onClick={() =>
              setTimeMode((m) => (m === 'auto' ? 'day' : m === 'day' ? 'sunset' : m === 'sunset' ? 'night' : 'auto'))
            }
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0b1320]/95 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1"
          >
            <Sun className="w-3.5 h-3.5" />
            <span>{timeMode === 'auto' ? 'تلقائي' : timeMode === 'day' ? 'نهار' : timeMode === 'sunset' ? 'غروب' : 'ليل'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isFoggy && !isRaining && timeMode !== 'night') {
                setIsFoggy(true);
                setIsRaining(false);
              } else if (isFoggy && !isRaining) {
                setIsFoggy(true);
                setIsRaining(true);
              } else if (isRaining) {
                setIsRaining(false);
                setIsFoggy(false);
                setTimeMode('night');
              } else {
                setTimeMode('day');
                setIsFoggy(false);
                setIsRaining(false);
              }
            }}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 ${
              isRaining
                ? 'bg-sky-600 border-sky-400 text-white'
                : isFoggy
                  ? 'bg-slate-600 border-slate-400 text-white'
                  : timeMode === 'night'
                    ? 'bg-indigo-900 border-indigo-400 text-indigo-100'
                    : 'bg-[#0b1320]/95 border-slate-700 text-slate-300'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5" />
            <span>
              {isRaining ? '🌧️ مطر' : isFoggy ? '🌫️ ضباب' : timeMode === 'night' ? '🌙 ليلي' : '☀️ صحو'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => (cityJobStartReqRef.current = true)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-1"
          >
            <span>📋 وظيفة ({jobsDoneCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFunMode((v) => {
                const next = !v;
                showJuice(next ? '🎪 تم تفعيل وضع المرح! قفزات واندفاعات خارقة + مكافآت مضاعفة' : 'تم إيقاف وضع المرح');
                return next;
              });
            }}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-extrabold flex items-center gap-1 ${
              funMode ? 'bg-fuchsia-600 border-fuchsia-400 text-white' : 'bg-[#0b1320]/95 border-slate-700 text-fuchsia-300'
            }`}
          >
            <span>🎪 {funMode ? 'مرح: مفعّل' : 'وضع المرح'}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatOpen((v) => !v)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0b1320]/95 border border-emerald-500/45 text-emerald-300 text-xs font-bold flex items-center gap-1"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>الشات ({chatMessages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickPhoneBarOpen((v) => !v)}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold flex items-center gap-1"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>مختصر الجوال</span>
          </button>
          {career.family.maritalStatus === 'married' && (
            <button
              type="button"
              onClick={() => setFamilyPickerOpen(true)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                familyInCar
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#0b1320]/95 border border-rose-500/45 text-rose-200'
              }`}
            >
              <span>👨‍👩‍👧‍👦 {familyInCar ? `العائلة معك (${selectedFamilyKeys.length})` : 'أخذ العائلة'}</span>
            </button>
          )}
          {onPlayWithKidsPitch && career.family.children.length > 0 && (
            <button
              type="button"
              onClick={onPlayWithKidsPitch}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold"
            >
              ⚽ العب مع أبنائي
            </button>
          )}
          <button
            type="button"
            onClick={onOpenOwnHouse}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Home className="w-3.5 h-3.5" />
            <span>منزلي</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0b1320]/95 border border-slate-700 hover:bg-slate-800 text-white text-xs font-bold"
          >
            عودة للمسيرة
          </button>
        </div>
      </div>
      )}

      {/* Incoming 1v1 Match Challenge Banner */}
      {incomingChallenge && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-md bg-[#0b1320]/95 border-2 border-amber-400 rounded-2xl p-3.5 shadow-2xl space-y-2.5">
          <div className="text-xs font-extrabold text-amber-300 flex items-center gap-2">
            <Swords className="w-4 h-4" />
            <span>تحدي مباراة 1v1 من الساحة!</span>
          </div>
          <div className="text-xs text-slate-200">
            النجم <strong className="text-white">{incomingChallenge.fromName}</strong> (OVR {incomingChallenge.fromOvr}) يتحدّاك في مباراة أونلاين الآن!
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(
                    JSON.stringify({
                      type: 'grounds:challenge_accept',
                      fromAccountId: incomingChallenge.fromAccountId,
                    })
                  );
                }
                setIncomingChallenge(null);
              }}
              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
            >
              قبول التحدي ⚔️
            </button>
            <button
              type="button"
              onClick={() => setIncomingChallenge(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
            >
              رفض
            </button>
          </div>
        </div>
      )}

      {/* Incoming House Invite Banner */}
      {incomingHouseInvite && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-md bg-[#0b1320]/95 border-2 border-sky-400 rounded-2xl p-3.5 shadow-2xl space-y-2.5">
          <div className="text-xs font-extrabold text-sky-300">🏡 دعوة لزيارة منزل</div>
          <div className="text-xs text-slate-200">
            يدعوك <strong className="text-white">{incomingHouseInvite.host.playerName}</strong> لزيارة منزله ({incomingHouseInvite.host.houseName})!
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(
                    JSON.stringify({
                      type: 'grounds:house_invite_accept',
                      hostAccountId: incomingHouseInvite.host.accountId,
                    })
                  );
                }
                setIncomingHouseInvite(null);
              }}
              className="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
            >
              دخول المنزل 🏡
            </button>
            <button
              type="button"
              onClick={() => setIncomingHouseInvite(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
            >
              تجاهل
            </button>
          </div>
        </div>
      )}

      {/* Incoming Restaurant Invite Banner */}
      {incomingRestaurantInvite && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-md bg-[#0b1320]/95 border-2 border-amber-400 rounded-2xl p-3.5 shadow-2xl space-y-2.5">
          <div className="text-xs font-extrabold text-amber-300">🍽️ دعوة للمطعم</div>
          <div className="text-xs text-slate-200">
            يدعوك <strong className="text-white">{incomingRestaurantInvite.host.playerName}</strong> للذهاب معاً إلى مطعم النخبة!
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(
                    JSON.stringify({
                      type: 'grounds:restaurant_invite_accept',
                      hostAccountId: incomingRestaurantInvite.host.accountId,
                    })
                  );
                }
                setIncomingRestaurantInvite(null);
                setEnteredShop('restaurant');
              }}
              className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
            >
              قبول ودخول المطعم 🍽️
            </button>
            <button
              type="button"
              onClick={() => setIncomingRestaurantInvite(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
            >
              تجاهل
            </button>
          </div>
        </div>
      )}

      {/* Active Quick City Job Tracker */}
      {cityJobUi?.active && (
        <div className="pointer-events-auto fixed top-14 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-2xl bg-emerald-950/95 border border-emerald-400/60 shadow-xl flex items-center gap-3 text-xs text-white max-w-[92vw]">
          <div className="font-extrabold text-emerald-300">{cityJobUi.title}</div>
          <div className="text-slate-200">
            الهدف: <span className="font-bold text-amber-300">{cityJobUi.targetName}</span> ({cityJobUi.dist}م)
          </div>
          <div className="font-mono-num font-extrabold text-amber-400">⏱️ {cityJobUi.timeLeft}ث</div>
          <div className="font-mono-num text-emerald-300">+${cityJobUi.reward.toLocaleString()}</div>
          <button
            type="button"
            onClick={() => (cityJobCancelReqRef.current = true)}
            className="px-2 py-0.5 rounded bg-rose-600/80 hover:bg-rose-500 text-[10px] font-bold"
          >
            إلغاء
          </button>
        </div>
      )}

      {/* Juice Reward Banner + Active Street Challenge HUD */}
      {juiceBanner && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold shadow-[0_0_30px_rgba(250,204,21,0.65)] animate-bounce pointer-events-none">
          {juiceBanner}
        </div>
      )}
      {streetChallengeUi.active && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-xl bg-amber-950/90 border border-amber-400 text-amber-200 text-xs font-extrabold font-mono-num shadow-lg pointer-events-none">
          ⚡ تحدي الشوارع: {streetChallengeUi.timeLeft}ث · الجائزة: ${streetChallengeUi.reward.toLocaleString()}
        </div>
      )}

      {/* In-Game 4-Tab Smart Quick Phone Drawer */}
      {quickPhoneBarOpen && (() => {
        const inc = getTotalWeeklyIncomeBreakdown(career);
        return (
          <div className="fixed top-20 left-3 z-40 w-80 max-w-[92vw] bg-[#0b1320]/95 backdrop-blur-xl border-2 border-sky-500/60 rounded-3xl p-3.5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-extrabold text-sky-300">
              <span>📱 الجوال الذكي السريع</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickPhoneBarOpen(false);
                    onOpenPhone();
                  }}
                  className="px-2 py-0.5 rounded-lg bg-sky-600 text-white text-[10px]"
                >
                  الهاتف الكامل
                </button>
                <button type="button" onClick={() => setQuickPhoneBarOpen(false)} className="text-slate-400">
                  ✕
                </button>
              </div>
            </div>

            {/* 4 Tabs */}
            <div className="grid grid-cols-4 gap-1 bg-slate-900/90 p-1 rounded-xl">
              {(
                [
                  { id: 'missions' as const, label: 'المهام' },
                  { id: 'status' as const, label: 'الدخل' },
                  { id: 'online' as const, label: 'أونلاين' },
                  { id: 'settings' as const, label: 'إعدادات' },
                ]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setQuickPhoneTab(t.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold transition ${
                    quickPhoneTab === t.id ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab 1: المهام والتحديات */}
            {quickPhoneTab === 'missions' && (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      summonCarRequestRef.current = true;
                      setQuickPhoneBarOpen(false);
                    }}
                    className="py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-bold"
                  >
                    🚗 استدعاء سيارتي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      streetChallengeRequestRef.current = true;
                      setQuickPhoneBarOpen(false);
                    }}
                    className="py-2 rounded-xl bg-purple-500/25 border border-purple-400/45 text-purple-200 text-[11px] font-bold"
                  >
                    ⚡ تحدي شوارع مفاجئ
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    raceStartRequestRef.current = true;
                    setQuickPhoneBarOpen(false);
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-bold"
                >
                  🏁 ابدأ سباق المدينة الزمني (+$8,500)
                </button>
                {[
                  {
                    id: 'qm_smash',
                    title: 'اكسر 3 صناديق أو براميل في الشارع',
                    done: records.cratesSmashed >= 3,
                    reward: 600,
                  },
                  {
                    id: 'qm_jump',
                    title: 'نفّذ قفزة بالسيارة من منحدر',
                    done: records.bestJumpSec >= 0.55,
                    reward: 800,
                  },
                  {
                    id: 'qm_drift',
                    title: 'نفّذ درفت طويل (+1.2ث)',
                    done: records.bestDriftSec >= 1.2,
                    reward: 750,
                  },
                  {
                    id: 'qm_family',
                    title: 'اقضِ وقتاً مع العائلة أو متجر الألعاب',
                    done: career.family.happiness >= 75,
                    reward: 500,
                  },
                ].map((m) => {
                  const claimed = Boolean(claimedQuickMissions[m.id]);
                  return (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="text-[11px] text-slate-200 font-semibold">{m.title}</div>
                      <button
                        type="button"
                        disabled={claimed || !m.done}
                        onClick={() => {
                          setClaimedQuickMissions((prev) => ({ ...prev, [m.id]: true }));
                          onCityPurchase({ cost: -m.reward, fameDelta: 1 });
                          soundFX.playChime();
                          showJuice(`🎉 تم إنجاز المهمة! +$${m.reward}`);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold shrink-0 ${
                          claimed
                            ? 'bg-emerald-950 text-emerald-400'
                            : m.done
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {claimed ? 'تم ✓' : m.done ? `استلام $${m.reward}` : `$${m.reward}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab 2: الحالة والفلوس والدخل العام + الأرقام القياسية */}
            {quickPhoneTab === 'status' && (
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-300">الرصيد البنكي:</span>
                    <span className="font-mono-num font-extrabold text-emerald-300">
                      ${career.bankBalance.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span className="text-amber-300">الدخل العام الأسبوعي:</span>
                    <span className="font-mono-num text-amber-300">+${inc.total.toLocaleString()}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 pt-1 border-t border-white/10 space-y-0.5">
                    <div>• الراتب: ${inc.salary.toLocaleString()}</div>
                    <div>• المشاريع والعقارات: ${inc.properties.toLocaleString()}</div>
                    <div>• النادي المملوك: ${inc.ownedClub.toLocaleString()}</div>
                    <div>• الرعاة: ${inc.sponsors.toLocaleString()}</div>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span>العمر / التقييم:</span>
                    <span className="font-bold text-white">{career.profile.age} سنة · {career.ovr} OVR</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>السيارة النشطة:</span>
                    <span className="font-bold text-sky-300">{activeCar?.name ?? 'لا يوجد'}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>السكن / العائلة:</span>
                    <span className="font-bold text-pink-300">
                      {activeHouse.name} · {career.family.children.length} أبناء
                    </span>
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-amber-500/30 text-[11px] space-y-1">
                  <div className="font-extrabold text-amber-300">🏆 الأرقام القياسية:</div>
                  <div className="flex justify-between text-slate-300">
                    <span>أطول قفزة:</span>
                    <span className="font-mono-num text-white">{records.bestJumpSec.toFixed(2)} ث</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>أطول درفت:</span>
                    <span className="font-mono-num text-white">{records.bestDriftSec.toFixed(1)} ث</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>أسرع تحدي شوارع:</span>
                    <span className="font-mono-num text-white">
                      {records.bestChallengeSec > 0 ? `${records.bestChallengeSec} ث` : '—'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: الأونلاين والبيوت */}
            {quickPhoneTab === 'online' && (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {remotePlayers.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    لا يوجد لاعبون آخرون في الساحة حالياً.
                  </div>
                ) : (
                  remotePlayers.map((rp) => (
                    <div
                      key={rp.accountId}
                      className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-white">{rp.playerName}</span>
                        <span className="text-amber-300 font-mono-num">{rp.ovr} OVR</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            wsRef.current?.send(
                              JSON.stringify({ type: 'grounds:challenge', toAccountId: rp.accountId })
                            );
                            showToast(`⚔️ تم إرسال تحدي إلى ${rp.playerName}`);
                          }}
                          className="py-1 rounded-lg bg-rose-600/80 text-white text-[10px] font-bold"
                        >
                          تحدي ⚔️
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            wsRef.current?.send(
                              JSON.stringify({ type: 'grounds:house_invite', toAccountId: rp.accountId })
                            );
                            showToast(`🏡 تم دعوة ${rp.playerName} لبيتك`);
                          }}
                          className="py-1 rounded-lg bg-sky-600/80 text-white text-[10px] font-bold"
                        >
                          دعوة 🏡
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickPhoneBarOpen(false);
                            setVisitingGuest({
                              ownerAccountId: rp.accountId,
                              ownerName: rp.playerName,
                              clubId: rp.clubId,
                              jerseyNumber: 10,
                              houseTier: rp.houseTier,
                              houseName: rp.houseName,
                              trophiesCount: rp.trophiesCount,
                              carColorHex: rp.carColorHex,
                              carName: rp.carName,
                            });
                          }}
                          className="py-1 rounded-lg bg-emerald-600/80 text-white text-[10px] font-bold"
                        >
                          زيارة 🚪
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab 4: الإعدادات السريعة */}
            {quickPhoneTab === 'settings' && (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-slate-300 font-bold mb-1.5">جودة الرسوميات:</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'low' as const, label: 'منخفض' },
                        { id: 'medium' as const, label: 'متوسط' },
                        { id: 'high' as const, label: 'عالي' },
                      ]
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setGraphicsQuality(q.id)}
                        className={`py-1.5 rounded-xl font-bold border ${
                          graphicsQuality === q.id
                            ? 'bg-sky-600 border-sky-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-300 font-bold mb-1.5">حساسية لف الكاميرا:</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { val: 0.6, label: 'بطيء' },
                      { val: 1.0, label: 'متوسط' },
                      { val: 1.6, label: 'سريع' },
                    ].map((s) => (
                      <button
                        key={s.val}
                        type="button"
                        onClick={() => setCamSensitivity(s.val)}
                        className={`py-1.5 rounded-xl font-bold border ${
                          camSensitivity === s.val
                            ? 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Open-World Live Chat Panel */}
      {chatOpen && (
        <div className="fixed bottom-24 right-3 z-40 w-80 max-w-[92vw] bg-[#0b1320]/95 border border-emerald-500/45 rounded-2xl p-3 space-y-2 shadow-2xl">
          <div className="flex items-center justify-between text-xs font-extrabold text-emerald-300">
            <span>💬 شات الساحة العام</span>
            <button type="button" onClick={() => setChatOpen(false)} className="text-slate-400">
              ✕
            </button>
          </div>
          <div className="h-36 overflow-y-auto space-y-1 text-xs bg-slate-950/70 rounded-xl p-2">
            {chatMessages.length === 0 ? (
              <div className="text-slate-500 text-center py-8">ابدأ المحادثة مع اللاعبين المتصلين في الساحة!</div>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="text-slate-200">
                  <strong className="text-emerald-400">{m.senderName}: </strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendGroundsChat();
              }}
              placeholder="اكتب رسالة للجميع..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={sendGroundsChat}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
            >
              إرسال
            </button>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="pointer-events-none fixed top-28 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-emerald-950/95 border border-emerald-400 text-xs font-extrabold text-emerald-200 shadow-xl text-center max-w-[92vw]">
          {toastMsg}
        </div>
      )}

      {/* Proximity Action Prompt */}
      {nearTarget.kind !== 'none' && activeStore === 'none' && (
        <div className="absolute top-36 sm:top-28 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={() => {
              if (nearTarget.kind === 'car') actionTriggerRef.current.toggleCar = true;
              else if (nearTarget.kind === 'pitch') actionTriggerRef.current.shoot = true;
              else actionTriggerRef.current.interact = true;
            }}
            className="px-4 py-2.5 rounded-xl bg-[#0b1320]/95 border-2 border-amber-400 text-amber-200 text-xs font-extrabold shadow-xl hover:bg-slate-900"
          >
            {nearTarget.kind === 'car'
              ? '🚗 اضغط [E] أو [V] لركوب سيارتك والقيادة بالمدينة'
              : nearTarget.kind === 'dealership'
                ? '🏎️ معرض السيارات وتعديل الألوان — اضغط [E]'
                : nearTarget.kind === 'school'
                  ? '🏫 مدرسة الأبطال — اضغط [E] لتوصيل الأبناء للمدرسة'
                  : nearTarget.kind === 'fuel_station'
                    ? '⛽ محطة الوقود والصيانة — اضغط [E] للتعبئة والتصليح'
                    : nearTarget.kind === 'corniche'
                      ? '🏖️ شاطئ الكورنيش — اضغط [E] لنزهة عائلية على البحر'
                      : nearTarget.kind === 'stadium_gate'
                        ? '🏟️ بوابة الملعب والصحافة — اضغط [E] للتصريح والتصوير مع الجماهير'
                        : nearTarget.kind === 'race_start'
                          ? '🏁 بوابة سباق الشوارع الزمني — اضغط [E] لبدء السباق'
                          : nearTarget.kind === 'grocery'
                            ? '🛒 البقالة — اضغط [E] للتسوق ومشروبات الطاقة'
                            : nearTarget.kind === 'phone_store'
                              ? '📱 متجر الجوالات الذكية — اضغط [E] لشراء أو ترقية جوالك'
                            : nearTarget.kind === 'toy_store'
                              ? '🧸 متجر الألعاب والهدايا — اضغط [E] لشراء ألعاب للأبناء'
                            : nearTarget.kind === 'restaurant'
                              ? '🍽️ المطعم الرياضي — اضغط [E] لتناول وجبة احترافية أو عائلية'
                              : nearTarget.kind === 'market'
                                ? '🛍️ السوق الرياضي والعائلي — اضغط [E] للشراء وإنجاز المهمة'
                                : nearTarget.kind === 'plaza'
                                  ? '🏆 الساحة الوسطى — اضغط [E] للاحتفال مع الجماهير'
                                  : nearTarget.kind === 'pitch'
                                    ? '⚽ ملعب الساحة — اضغط [Space] للتسديد وكسب المكافأة!'
                                    : nearTarget.kind === 'own_house'
                                      ? `🏡 منزلك (${activeHouse.name}) — اضغط [E] للدخول`
                                      : nearTarget.kind === 'owned_land'
                                        ? nearTarget.prop.buildType === 'none'
                                          ? `🏗️ ${nearTarget.prop.name} — أرضك المملوكة (ابنِ عليها من قائمة العقارات)`
                                          : nearTarget.prop.buildType === 'small_house' ||
                                              nearTarget.prop.buildType === 'luxury_mansion'
                                            ? `🏡 ${nearTarget.prop.name} — اضغط [E] للدخول للمنزل`
                                            : nearTarget.prop.buildType === 'private_pitch' ||
                                                nearTarget.prop.buildType === 'gym'
                                              ? `🏋️ ${nearTarget.prop.name} — اضغط [E] للتمرين ورفع الجاهزية`
                                              : nearTarget.prop.buildType === 'restaurant' ||
                                                  nearTarget.prop.buildType === 'cafe'
                                                ? `☕ ${nearTarget.prop.name} — اضغط [E] للاستراحة وضيافة VIP`
                                                : `🏢 ${nearTarget.prop.name} — اضغط [E] لتفقد مشروعك التجاري`
                                        : nearTarget.kind === 'remote_car'
                                          ? `🚗 سيارة ${nearTarget.player.playerName} — اضغط [E] للركوب معه`
                                          : nearTarget.kind === 'electronics_store'
                                            ? '💻 متجر الأجهزة الإلكترونية — اضغط [E] للدخول'
                                            : nearTarget.kind === 'furniture_store'
                                              ? '🛋️ معرض الأثاث والديكور — اضغط [E] للدخول'
                                              : nearTarget.kind === 'clothing_store'
                                                ? '👔 متجر الملابس والأزياء — اضغط [E] للدخول'
                                                : nearTarget.kind === 'mosque'
                                            ? '🕌 المسجد الكبير — اضغط [E] لأداء الصلاة'
                                            : `🏡 منزل ${nearTarget.player.playerName} (❤️${nearTarget.player.houseLikes ?? 0}) — اضغط [E] للزيارة!`}
          </button>
        </div>
      )}

      {/* Quick Controls */}
      {deviceMode === 'mobile' ? (
        <div className="pointer-events-none fixed inset-x-2.5 bottom-8 flex items-end justify-between gap-2 z-30">
          <div className="pointer-events-auto shrink-0">
            <VirtualJoystick
              label={inVehicle ? 'قيادة السيارة' : 'تحرك بالساحة'}
              size={88}
              variant="stick"
              onVector={(x, z) => {
                moveInputRef.current.x = x;
                moveInputRef.current.z = z;
              }}
            />
          </div>
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto grid grid-cols-2 gap-1.5 max-w-[62vw]"
          >
            <button
              type="button"
              onClick={() => (actionTriggerRef.current.toggleCar = true)}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
                inVehicle ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
              }`}
            >
              {inVehicle ? 'نزول من السيارة' : 'ركوب السيارة'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (nearTarget.kind === 'pitch') actionTriggerRef.current.shoot = true;
                else actionTriggerRef.current.interact = true;
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-bold"
            >
              {nearTarget.kind === 'pitch' ? 'تسديد ⚽' : 'تفاعل'}
            </button>
            <button
              type="button"
              onClick={() => setEnteredShop('dealership')}
              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#0b1320]/95 border border-slate-700 text-sky-300 text-[11px] font-bold"
            >
              معرض السيارات
            </button>
            {inVehicle ? (
              <>
                <button
                  type="button"
                  onPointerDown={() => (nitroHoldRef.current = true)}
                  onPointerUp={() => (nitroHoldRef.current = false)}
                  onPointerLeave={() => (nitroHoldRef.current = false)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-orange-600 text-white text-[11px] font-extrabold"
                >
                  🔥 نيترو
                </button>
                <button
                  type="button"
                  onPointerDown={() => (driftHoldRef.current = true)}
                  onPointerUp={() => (driftHoldRef.current = false)}
                  onPointerLeave={() => (driftHoldRef.current = false)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-purple-600 text-white text-[11px] font-extrabold"
                >
                  💨 درفت
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => (pulseRequestRef.current = true)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-sky-600 text-white text-[11px] font-extrabold"
                >
                  ⚡ نبضة
                </button>
                <button
                  type="button"
                  onClick={() => (superJumpRequestRef.current = true)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-indigo-600 text-white text-[11px] font-extrabold"
                >
                  🦘 قفزة
                </button>
                <button
                  type="button"
                  onClick={() => (superDashRequestRef.current = true)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-fuchsia-600 text-white text-[11px] font-extrabold"
                >
                  🚀 اندفاع
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#0b1320]/95 border border-slate-700 rounded-xl px-4 py-2 flex flex-wrap items-center justify-center gap-2 max-w-[96vw]">
          <button
            type="button"
            onClick={() => (actionTriggerRef.current.toggleCar = true)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
              inVehicle ? 'bg-rose-600 text-white' : 'bg-amber-500 text-slate-950'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            <span>{inVehicle ? 'نزول [V]' : 'ركوب السيارة [V]'}</span>
          </button>
          {inVehicle ? (
            <>
              <button
                type="button"
                onMouseDown={() => (nitroHoldRef.current = true)}
                onMouseUp={() => (nitroHoldRef.current = false)}
                onMouseLeave={() => (nitroHoldRef.current = false)}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-extrabold"
              >
                🔥 نيترو [Shift]
              </button>
              <button
                type="button"
                onMouseDown={() => (driftHoldRef.current = true)}
                onMouseUp={() => (driftHoldRef.current = false)}
                onMouseLeave={() => (driftHoldRef.current = false)}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold"
              >
                💨 درفت [Space]
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => (pulseRequestRef.current = true)}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
              >
                ⚡ نبضة [Q]
              </button>
              <button
                type="button"
                onClick={() => (superJumpRequestRef.current = true)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold"
              >
                🦘 قفزة خارقة [Space]
              </button>
              <button
                type="button"
                onClick={() => (superDashRequestRef.current = true)}
                className="px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-extrabold"
              >
                🚀 اندفاع خارق
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => (streetChallengeRequestRef.current = true)}
            className="px-3 py-1.5 rounded-lg bg-amber-600/30 border border-amber-400/50 text-amber-200 text-xs font-bold"
          >
            ⚡ تحدي شوارع
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('dealership')}
            className="px-3 py-1.5 rounded-lg bg-sky-600/25 border border-sky-500/40 text-sky-200 text-xs font-bold flex items-center gap-1"
          >
            <Car className="w-3.5 h-3.5" /> المعرض والتعديل
          </button>
          <button
            type="button"
            onClick={() => setActiveStore('fuel_station')}
            className="px-3 py-1.5 rounded-lg bg-rose-600/25 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1"
          >
            <Fuel className="w-3.5 h-3.5" /> محطة الوقود
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('grocery')}
            className="px-3 py-1.5 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-1"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> البقالة
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('phone_store')}
            className="px-3 py-1.5 rounded-lg bg-cyan-600/25 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1"
          >
            📱 متجر الجوالات
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('toy_store')}
            className="px-3 py-1.5 rounded-lg bg-pink-600/25 border border-pink-500/40 text-pink-200 text-xs font-bold flex items-center gap-1"
          >
            🧸 متجر الألعاب
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('electronics_store')}
            className="px-3 py-1.5 rounded-lg bg-sky-600/25 border border-sky-500/40 text-sky-200 text-xs font-bold flex items-center gap-1"
          >
            💻 الأجهزة
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('furniture_store')}
            className="px-3 py-1.5 rounded-lg bg-amber-600/25 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1"
          >
            🛋️ الأثاث
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('clothing_store')}
            className="px-3 py-1.5 rounded-lg bg-pink-600/25 border border-pink-500/40 text-pink-200 text-xs font-bold flex items-center gap-1"
          >
            👔 الملابس
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('restaurant')}
            className="px-3 py-1.5 rounded-lg bg-amber-600/25 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1"
          >
            <Utensils className="w-3.5 h-3.5" /> المطعم
          </button>
          <button
            type="button"
            onClick={() => setEnteredShop('market')}
            className="px-3 py-1.5 rounded-lg bg-indigo-600/25 border border-indigo-500/40 text-indigo-200 text-xs font-bold flex items-center gap-1"
          >
            <Trophy className="w-3.5 h-3.5" /> السوق
          </button>
          <button
            type="button"
            onClick={() =>
              setGraphicsQuality((q) => (q === 'high' ? 'medium' : q === 'medium' ? 'low' : 'high'))
            }
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-200 text-xs font-bold"
          >
            🎨 الجودة: {graphicsQuality === 'high' ? 'عالي' : graphicsQuality === 'medium' ? 'متوسط' : 'منخفض'}
          </button>
          {career.family.maritalStatus === 'married' && (
            <button
              type="button"
              onClick={() => {
                onFamilyActivity?.('school');
                onCompleteDailyMission?.();
                setFamilyInCar(false);
                showToast('🏫 أوصلت الأبناء للمدرسة (-42, -28)!');
                soundFX.playChime();
              }}
              className="px-3 py-1.5 rounded-lg bg-yellow-600/25 border border-yellow-500/40 text-yellow-200 text-xs font-bold flex items-center gap-1"
            >
              <GraduationCap className="w-3.5 h-3.5" /> المدرسة
            </button>
          )}
          {remotePlayers.length > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-emerald-300 text-[11px] font-bold flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> {remotePlayers.length} متصلين
            </span>
          )}
        </div>
      )}

      {/* Store / Dealership / Fuel Station Modal */}
      {activeStore !== 'none' && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-xl bg-[#091220] border-2 border-slate-700 rounded-2xl overflow-hidden shadow-2xl">
            <div className="bg-slate-900 px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">
                {activeStore === 'dealership'
                  ? '🏎️ معرض السيارات الفاخرة وتعديل الألوان'
                  : activeStore === 'fuel_station'
                    ? '⛽ محطة الوقود والصيانة المتكاملة'
                    : activeStore === 'grocery'
                      ? '🛒 بقالة الساحة'
                    : activeStore === 'phone_store'
                      ? '📱 متجر الجوالات الذكية'
                    : activeStore === 'toy_store'
                      ? '🧸 متجر الألعاب والهدايا'
                    : activeStore === 'restaurant'
                      ? '🍽️ مطعم النجوم الرياضي'
                      : activeStore === 'stadium_press'
                        ? '🏟️ بوابة الملعب — الصحافة والجماهير'
                        : '🛍️ السوق الرياضي والعائلي'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveStore('none')}
                className="px-3 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>

            <div className="p-5 max-h-[72vh] overflow-y-auto space-y-3">
              <div className="text-xs text-slate-400 font-mono-num">
                رصيدك المتاح: <strong className="text-emerald-400">${career.bankBalance.toLocaleString()}</strong>
              </div>

              {activeStore === 'stadium_press' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-slate-900 border border-emerald-500/40 text-xs text-slate-200">
                    🎙️ الصحفيون ينتظرون تصريحاً سريعاً أمام بوابة الملعب! اختر موقفك:
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onCityPurchase({ cost: 0, fameDelta: 3, moraleDelta: 4 });
                      soundFX.playChime();
                      setActiveStore('none');
                      showToast('🎙️ تصريح حماسي للصحافة! +3% شهرة و +4 معنويات');
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                  >
                    📸 تصريح إعلامي وتصوير مع الجماهير (+3% شهرة)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCityPurchase({ cost: 0, readinessDelta: 6, fameDelta: 1 });
                      soundFX.playChime();
                      setActiveStore('none');
                      showToast('⚽ تحية الجماهير رفعت جاهزيتك للمباراة القادمة!');
                    }}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
                  >
                    🤝 التوقيع للمشجعين والتركيز على المباراة (+6% جاهزية)
                  </button>
                </div>
              )}

              {activeStore === 'dealership' && (
                <div className="space-y-3">
                  {/* Category Filter Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        { id: 'eco', label: 'اقتصادية بداية' },
                        { id: 'family', label: 'عائلية (6-8 مقاعد)' },
                        { id: 'sport', label: 'رياضية وسوبر' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCarCategoryFilter(cat.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          carCategoryFilter === cat.id
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-900 border border-slate-700 text-slate-300'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Active Car Tuning Panel */}
                  {activeCar && onCustomizeCar && (
                    <div className="p-3.5 rounded-xl bg-slate-900/90 border border-sky-500/40 space-y-2.5">
                      <div className="text-xs font-extrabold text-sky-300">
                        تعديل لون وإكسسوارات سيارتك الحالية ({activeCar.name})
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {['#dc2626', '#0284c7', '#10b981', '#f59e0b', '#7c3aed', '#0f172a', '#f8fafc'].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => {
                                onCustomizeCar(
                                  activeCar.id,
                                  hex,
                                  activeCar.customAccent ?? 'none'
                                );
                                showToast('تم تغيير طلاء السيارة مجاناً!');
                              }}
                              className={`w-6 h-6 rounded-full border-2 ${
                                (activeCar.customColorHex ?? activeCar.colorHex) === hex
                                  ? 'border-white scale-110'
                                  : 'border-slate-700'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'none', label: 'تصميم قياسي' },
                            { id: 'stripes', label: 'خطوط سباق بيضاء' },
                            { id: 'spoiler', label: 'جناح خلفي GT' },
                          ] as const
                        ).map((acc) => (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => {
                              onCustomizeCar(
                                activeCar.id,
                                activeCar.customColorHex ?? activeCar.colorHex,
                                acc.id
                              );
                              showToast(`تم تركيب ${acc.label}!`);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              (activeCar.customAccent ?? 'none') === acc.id
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {acc.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {filteredCars.map((car) => (
                    <div
                      key={car.id}
                      className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-extrabold text-white">{car.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {car.category} · {car.seats ?? 4} مقاعد · سرعة {car.topSpeedKmh} كم/س · +
                          {car.prestigeGain} شهرة
                        </div>
                      </div>
                      {car.owned ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCarId(car.id);
                            setActiveStore('none');
                            showToast(`تم اختيار سيارة ${car.name} للقيادة!`);
                            soundFX.playChime();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                        >
                          اختيار للقيادة
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={career.bankBalance < car.price}
                          onClick={() => {
                            onBuyCar(car.id);
                            setSelectedCarId(car.id);
                            showToast(`مبروك! اشتريت ${car.name}`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-extrabold font-mono-num"
                        >
                          شراء ${car.price.toLocaleString()}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {activeStore === 'fuel_station' && (
                <div className="space-y-3">
                  {activeCar ? (
                    <>
                      <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-white">{activeCar.name}</div>
                          <div className="text-slate-400 font-mono-num">
                            ⛽ الوقود: {fuelUi}% · 🔧 حالة السيارة: {conditionUi}%
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={career.bankBalance < 120}
                          onClick={() => {
                            if (onCityPurchase({ cost: 120 })) {
                              fuelRef.current = 100;
                              setFuelUi(100);
                              onUpdateCarVitals?.(activeCar.id, 100, conditionRef.current);
                              soundFX.playChime();
                              showToast('⛽ تم تعبئة خزان الوقود 100%!');
                            }
                          }}
                          className="p-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 text-white font-bold text-xs"
                        >
                          ⛽ تعبئة وقود كاملة ($120)
                        </button>
                        <button
                          type="button"
                          disabled={career.bankBalance < 280}
                          onClick={() => {
                            if (onCityPurchase({ cost: 280 })) {
                              conditionRef.current = 100;
                              setConditionUi(100);
                              onUpdateCarVitals?.(activeCar.id, fuelRef.current, 100);
                              soundFX.playChime();
                              showToast('🔧 تم إصلاح وصيانة السيارة 100%!');
                            }
                          }}
                          className="p-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 text-white font-bold text-xs"
                        >
                          🔧 صيانة شاملة للمحرك ($280)
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-400 text-center p-4">
                      اشترِ سيارة من المعرض أولاً للاستفادة من خدمات المحطة.
                    </div>
                  )}
                </div>
              )}

              {activeStore === 'toy_store' && (
                <div className="space-y-3">
                  {career.family.children.length > 0 && (
                    <div className="p-3 rounded-xl bg-pink-950/40 border border-pink-500/35 text-xs text-pink-200">
                      💬 طلب {career.family.children[0].name}: «بابا، تشتري لي لعبة جديدة من المتجر؟»
                    </div>
                  )}
                  {[
                    { name: 'كرة قدم موقعة للأبطال', desc: '+10% سعادة العائلة · +شغف الأبناء', cost: 250 },
                    { name: 'دراجة هوائية رياضية', desc: '+15% سعادة العائلة · +5% لياقة', cost: 550 },
                    { name: 'طقم نادي احترافي للأطفال', desc: '+14% سعادة العائلة · +2 شهرة', cost: 400 },
                    { name: 'جهاز ألعاب منزلي (Console)', desc: '+22% سعادة العائلة · هدية فاخرة', cost: 850 },
                  ].map((toy) => (
                    <div
                      key={toy.name}
                      className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{toy.name}</div>
                        <div className="text-[11px] text-pink-300">{toy.desc}</div>
                      </div>
                      <button
                        type="button"
                        disabled={career.bankBalance < toy.cost}
                        onClick={() => {
                          if (onCityPurchase({ cost: toy.cost, moraleDelta: 12, fameDelta: 1 })) {
                            onFamilyActivity?.('home_game');
                            soundFX.playChime();
                            showToast(`🧸 اشتريت ${toy.name} وأسعدت أبناءك!`);
                          }
                        }}
                        className="px-3.5 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 disabled:bg-slate-800 text-white text-xs font-bold font-mono-num"
                      >
                        ${toy.cost}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeStore === 'phone_store' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/35 text-xs text-sky-200 flex items-center justify-between gap-2">
                    <span>قم بترقية هاتفك الذكي للحصول على تصميم أفخم وزيادة شهرتك!</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStore('none');
                        onOpenPhone();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold shrink-0"
                    >
                      افتح جوالك
                    </button>
                  </div>
                  {(
                    [
                      {
                        id: 'standard' as const,
                        name: 'Legend One (القياسي)',
                        desc: 'هيكل جرافيت مطفي · نظام 5G أساسي',
                        cost: 0,
                        badge: 'مجاني',
                      },
                      {
                        id: 'pro' as const,
                        name: 'Legend Pro Titanium',
                        desc: 'هيكل تيتانيوم مصقول · جزيرة تفاعلية · +3 شهرة',
                        cost: 3500,
                        badge: 'الأكثر طلباً',
                      },
                      {
                        id: 'ultra' as const,
                        name: 'Legend Ultra 5G Sapphire',
                        desc: 'هيكل ياقوتي لامع · شاشة فائقة · +6 شهرة',
                        cost: 9500,
                        badge: 'فئة عليا',
                      },
                      {
                        id: 'gold' as const,
                        name: 'Legend 24K Gold VIP',
                        desc: 'هيكل مطلي بالذهب عيار 24 · حصري للنجوم · +12 شهرة',
                        cost: 25000,
                        badge: 'VIP 👑',
                      },
                    ]
                  ).map((ph) => {
                    const currentModel = career.phoneState?.phoneModel ?? 'standard';
                    const isCurrent = currentModel === ph.id;
                    return (
                      <div
                        key={ph.id}
                        className={`p-3.5 rounded-xl bg-[#0d1522] border flex items-center justify-between gap-3 ${
                          isCurrent ? 'border-emerald-500/70' : 'border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">{ph.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[10px] font-bold">
                              {ph.badge}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{ph.desc}</div>
                        </div>
                        <button
                          type="button"
                          disabled={isCurrent || career.bankBalance < ph.cost}
                          onClick={() => {
                            if (onBuyPhoneModel?.(ph.id, ph.cost)) {
                              soundFX.playChime();
                              showToast(`📱 مبروك! تم تفعيل ${ph.name}`);
                            }
                          }}
                          className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 text-white text-xs font-bold font-mono-num shrink-0"
                        >
                          {isCurrent ? 'مُقتنى ✓' : ph.cost === 0 ? 'تفعيل' : `$${ph.cost.toLocaleString()}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeStore === 'grocery' && (
                <div className="space-y-2.5">
                  {[
                    { name: 'مشروب طاقة بارد', desc: '+8% طاقة وحيوية', cost: 120, fit: 8 },
                    { name: 'سلة فواكه وبروتين', desc: '+16% طاقة ولياقة', cost: 340, fit: 16 },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{item.name}</div>
                        <div className="text-[11px] text-emerald-400">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        disabled={career.bankBalance < item.cost}
                        onClick={() => {
                          if (onCityPurchase({ cost: item.cost, fitnessDelta: item.fit })) {
                            soundFX.playChime();
                            showToast(`تم شراء ${item.name}!`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:bg-slate-800 text-white text-xs font-bold font-mono-num"
                      >
                        ${item.cost}
                      </button>
                    </div>
                  ))}
                  {career.family.maritalStatus === 'married' && (
                    <button
                      type="button"
                      disabled={career.bankBalance < 450}
                      onClick={() => {
                        if (onCityPurchase({ cost: 450, moraleDelta: 4 })) {
                          onFamilyActivity?.('shop');
                          onCompleteDailyMission?.();
                          soundFX.playChime();
                          showToast('🛍️ تسوّقت مع عائلتك في البقالة! (+سعادة العائلة)');
                        }
                      }}
                      className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 text-white text-xs font-extrabold"
                    >
                      👨‍👩‍👧‍👦 تسوّق مقاضي المنزل مع العائلة ($450)
                    </button>
                  )}
                </div>
              )}

              {activeStore === 'restaurant' && (
                <div className="space-y-2.5">
                  {[
                    { name: 'وجبة شواء رياضية', desc: '+18% طاقة +3 معنويات', cost: 650, fit: 18, mor: 3, fame: 0 },
                    { name: 'عشاء VIP فاخر', desc: '+28% طاقة +2 شهرة', cost: 1800, fit: 28, mor: 5, fame: 2 },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{item.name}</div>
                        <div className="text-[11px] text-amber-300">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        disabled={career.bankBalance < item.cost}
                        onClick={() => {
                          if (
                            onCityPurchase({
                              cost: item.cost,
                              fitnessDelta: item.fit,
                              moraleDelta: item.mor,
                              fameDelta: item.fame,
                            })
                          ) {
                            soundFX.playChime();
                            showToast(`بالعافية! استعدت طاقتك في المطعم.`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 disabled:bg-slate-800 text-slate-950 text-xs font-extrabold font-mono-num"
                      >
                        ${item.cost}
                      </button>
                    </div>
                  ))}
                  {career.family.maritalStatus === 'married' && (
                    <button
                      type="button"
                      disabled={career.bankBalance < 750}
                      onClick={() => {
                        if (onCityPurchase({ cost: 750, fitnessDelta: 15, moraleDelta: 5 })) {
                          onFamilyActivity?.('meal');
                          soundFX.playChime();
                          showToast('🍽️ عشاء عائلي دافئ في مطعم النجوم!');
                        }
                      }}
                      className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 text-white text-xs font-extrabold"
                    >
                      👨‍👩‍👧‍👦 عشاء عائلي مع الزوجة والأبناء ($750)
                    </button>
                  )}
                </div>
              )}

              {activeStore === 'market' && (
                <div className="space-y-2.5">
                  {[
                    { name: 'حذاء احترافي فائق الخفة', desc: '+12% جاهزية +10 تطور OVR', cost: 6500, rdy: 12, xp: 10 },
                    { name: 'واقي ساق كربوني + ساعة لياقة', desc: '+18% جاهزية +6% طاقة', cost: 3400, rdy: 18, fit: 6, xp: 4 },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="p-3.5 rounded-xl bg-[#0d1522] border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{item.name}</div>
                        <div className="text-[11px] text-sky-300">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        disabled={career.bankBalance < item.cost}
                        onClick={() => {
                          if (
                            onCityPurchase({
                              cost: item.cost,
                              readinessDelta: item.rdy,
                              fitnessDelta: item.fit ?? 0,
                              ovrProgressDelta: item.xp,
                            })
                          ) {
                            onCompleteDailyMission?.();
                            soundFX.playChime();
                            showToast(`تم تجهيز ${item.name} بنجاح!`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 disabled:bg-slate-800 text-white text-xs font-bold font-mono-num"
                      >
                        ${item.cost.toLocaleString()}
                      </button>
                    </div>
                  ))}
                  {career.family.maritalStatus === 'married' && (
                    <button
                      type="button"
                      disabled={career.bankBalance < 850}
                      onClick={() => {
                        if (onCityPurchase({ cost: 850, moraleDelta: 5 })) {
                          onFamilyActivity?.('shop');
                          onCompleteDailyMission?.();
                          soundFX.playChime();
                          showToast('🛍️ جولة تسوق وهدايا ممتعة مع العائلة!');
                        }
                      }}
                      className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 text-white text-xs font-extrabold"
                    >
                      👨‍👩‍👧‍👦 التسوق مع العائلة وشراء هدايا للأبناء ($850)
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Remote Player Interaction Modal (Challenge 1v1, Invite House, Visit House, Chat) */}
      {selectedRemotePlayer && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-sm bg-[#091220] border-2 border-amber-500/60 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-amber-400">تفاعل مباشر في الساحة</div>
                <h3 className="text-base font-extrabold text-white">{selectedRemotePlayer.playerName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRemotePlayer(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="text-xs text-slate-300 space-y-1 bg-slate-900/70 p-3 rounded-xl">
              <div>التقييم: <strong className="text-emerald-400 font-mono-num">{selectedRemotePlayer.ovr} OVR</strong> · الشهرة: <strong className="text-amber-300">{selectedRemotePlayer.fame ?? 20}%</strong></div>
              {selectedRemotePlayer.ownedClubName && (
                <div>يمتلك نادي: <strong className="text-sky-300">{selectedRemotePlayer.ownedClubName}</strong></div>
              )}
              <div>المنزل: <strong className="text-white">{selectedRemotePlayer.houseName}</strong></div>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(
                      JSON.stringify({
                        type: 'grounds:challenge',
                        toAccountId: selectedRemotePlayer.accountId,
                      })
                    );
                  }
                  showToast(`⚔️ أرسلت تحدي مباراة 1v1 إلى ${selectedRemotePlayer.playerName}!`);
                  setSelectedRemotePlayer(null);
                }}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
              >
                ⚔️ تحدي مباراة 1v1 أونلاين
              </button>
              <button
                type="button"
                onClick={() => {
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(
                      JSON.stringify({
                        type: 'grounds:house_invite',
                        toAccountId: selectedRemotePlayer.accountId,
                      })
                    );
                  }
                  showToast(`🏡 أرسلت دعوة لزيارة منزلك إلى ${selectedRemotePlayer.playerName}!`);
                  setSelectedRemotePlayer(null);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
              >
                🏡 دعوته لزيارة منزلي
              </button>
              <button
                type="button"
                onClick={() => {
                  if (wsRef.current?.readyState === WebSocket.OPEN) {
                    wsRef.current.send(
                      JSON.stringify({
                        type: 'grounds:restaurant_invite',
                        toAccountId: selectedRemotePlayer.accountId,
                      })
                    );
                  }
                  showToast(`🍽️ أرسلت دعوة مطعم إلى ${selectedRemotePlayer.playerName} وجارٍ دخول المطعم!`);
                  setSelectedRemotePlayer(null);
                  setEnteredShop('restaurant');
                }}
                className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs"
              >
                🍽️ دعوته للمطعم معي
              </button>
              {selectedRemotePlayer.inVehicle && (
                <button
                  type="button"
                  onClick={() => {
                    const rp = selectedRemotePlayer;
                    inVehicleRef.current = false;
                    setInVehicle(false);
                    ridingWithAccountIdRef.current = rp.accountId;
                    setRidingWithAccountId(rp.accountId);
                    setSelectedRemotePlayer(null);
                    soundFX.playChime();
                    showToast(`🚗 ركبت مع ${rp.playerName} في سيارته!`);
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs"
                >
                  🚗 الركوب معه في السيارة
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const rp = selectedRemotePlayer;
                  setSelectedRemotePlayer(null);
                  setVisitingGuest({
                    ownerAccountId: rp.accountId,
                    ownerName: rp.playerName,
                    clubId: rp.clubId,
                    jerseyNumber: 10,
                    houseTier: rp.houseTier,
                    houseName: rp.houseName,
                    trophiesCount: rp.trophiesCount,
                    carColorHex: rp.carColorHex,
                    carName: rp.carName,
                    likesCount: rp.houseLikes ?? 0,
                    ratingAvg: rp.houseRating ?? 5.0,
                  });
                }}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs"
              >
                🚪 زيارة منزله 3D
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedRemotePlayer(null);
                  setChatOpen(true);
                }}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
              >
                💬 فتح الشات للمراسلة
              </button>
            </div>
          </div>
        </div>
      )}
      {familyPickerOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-sm bg-[#091220] border-2 border-rose-500/60 rounded-2xl p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-rose-300">👨‍👩‍👧‍👦 اختر من تصطحب من العائلة</h3>
              <button
                type="button"
                onClick={() => setFamilyPickerOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setSelectedFamilyKeys(['spouse', ...career.family.children.map((c) => c.id)])
                }
                className="px-2.5 py-1 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold"
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => setSelectedFamilyKeys(['spouse'])}
                className="px-2.5 py-1 rounded-lg bg-pink-600/25 border border-pink-500/40 text-pink-200 text-[11px] font-bold"
              >
                الزوجة فقط
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              <label className="flex items-center justify-between p-2 rounded-xl bg-[#080d14] border border-slate-800 text-xs text-white cursor-pointer">
                <span>💍 {career.family.spouseName ?? 'الزوجة'}</span>
                <input
                  type="checkbox"
                  checked={selectedFamilyKeys.includes('spouse')}
                  onChange={(e) =>
                    setSelectedFamilyKeys((prev) =>
                      e.target.checked ? [...prev, 'spouse'] : prev.filter((k) => k !== 'spouse')
                    )
                  }
                />
              </label>
              {career.family.children.map((ch) => (
                <label
                  key={ch.id}
                  className="flex items-center justify-between p-2 rounded-xl bg-[#080d14] border border-slate-800 text-xs text-white cursor-pointer"
                >
                  <span>{ch.gender === 'girl' ? '👧' : '👦'} {ch.name} ({ch.age}س)</span>
                  <input
                    type="checkbox"
                    checked={selectedFamilyKeys.includes(ch.id)}
                    onChange={(e) =>
                      setSelectedFamilyKeys((prev) =>
                        e.target.checked ? [...prev, ch.id] : prev.filter((k) => k !== ch.id)
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setFamilyInCar(selectedFamilyKeys.length > 0);
                  setFamilyPickerOpen(false);
                  soundFX.playChime();
                }}
                className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold"
              >
                تأكيد اصطحاب المختارين ({selectedFamilyKeys.length})
              </button>
              {familyInCar && (
                <button
                  type="button"
                  onClick={() => {
                    setFamilyInCar(false);
                    setFamilyPickerOpen(false);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  إرجاعهم
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
