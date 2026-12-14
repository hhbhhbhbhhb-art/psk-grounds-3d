import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { DoorOpen, ShoppingBag, Smartphone, Sparkles, Users, X } from 'lucide-react';
import {
  BED_UPGRADES,
  CLOTHING_CATALOG,
  ELECTRONICS_AND_FURNITURE_CATALOG,
} from '../../data/clubs';
import {
  buyBedUpgrade,
  buyClothingItem,
  buyElectronicOrFurniture,
  getClubById,
} from '../../engine/careerLogic';
import { readGamepadSnapshot, useDeviceMode } from '../../engine/deviceControl';
import { getInvitableGuests, InvitableGuest } from '../../engine/socialInvites';
import {
  animatePlayerRig,
  createLuxuryCarModel,
  createPlayerModel,
  PlayerRig,
} from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import { createSidewalkTexture } from '../../three/textures';
import { CareerState } from '../../types/career';
import { soundFX } from '../../utils/audio';
import { VirtualJoystick } from '../DeviceControlSelector';

export type EnterableShopKind =
  | 'phone_store'
  | 'toy_store'
  | 'dealership'
  | 'grocery'
  | 'restaurant'
  | 'market'
  | 'electronics_store'
  | 'furniture_store'
  | 'clothing_store';

interface Shop3DProps {
  shopKind: EnterableShopKind;
  career: CareerState;
  onExit: () => void;
  onBuyPhoneModel?: (model: 'standard' | 'pro' | 'ultra' | 'gold', cost: number) => boolean;
  onBuyCar?: (carId: string) => void;
  onCityPurchase: (update: {
    cost: number;
    fitnessDelta?: number;
    readinessDelta?: number;
    moraleDelta?: number;
    fameDelta?: number;
    ovrProgressDelta?: number;
  }) => boolean;
  onToyBought?: () => void;
  onOpenPhone?: () => void;
  onUpdateCareer?: (updater: (prev: CareerState) => CareerState) => void;
}

const SHOP_META: Record<
  EnterableShopKind,
  { title: string; accent: string; wallColor: string; floorColor: string }
> = {
  phone_store: {
    title: '📱 متجر الجوالات الذكية',
    accent: '#0ea5e9',
    wallColor: '#0f172a',
    floorColor: '#e2e8f0',
  },
  toy_store: {
    title: '🧸 متجر الألعاب والهدايا',
    accent: '#f472b6',
    wallColor: '#3b0764',
    floorColor: '#fdf2f8',
  },
  dealership: {
    title: '🚗 معرض السيارات الفاخرة',
    accent: '#38bdf8',
    wallColor: '#f8fafc',
    floorColor: '#cbd5e1',
  },
  grocery: {
    title: '🛒 سوبرمارت الساحة',
    accent: '#dc2626',
    wallColor: '#f1f5f9',
    floorColor: '#e2e8f0',
  },
  restaurant: {
    title: '🍽️ مطعم النخبة',
    accent: '#f59e0b',
    wallColor: '#fb923c',
    floorColor: '#fef3c7',
  },
  market: {
    title: '🏬 المول التجاري',
    accent: '#38bdf8',
    wallColor: '#f8fafc',
    floorColor: '#eef2ff',
  },
  electronics_store: {
    title: '💻 متجر الأجهزة الإلكترونية',
    accent: '#38bdf8',
    wallColor: '#e2e8f0',
    floorColor: '#f1f5f9',
  },
  furniture_store: {
    title: '🛋️ معرض الأثاث والديكور والأسرة',
    accent: '#f59e0b',
    wallColor: '#d6d3d1',
    floorColor: '#fef3c7',
  },
  clothing_store: {
    title: '👔 متجر الأزياء والملابس الفاخرة',
    accent: '#f8fafc',
    wallColor: '#334155',
    floorColor: '#94a3b8',
  },
};

export default function Shop3D({
  shopKind,
  career,
  onExit,
  onBuyPhoneModel,
  onBuyCar,
  onCityPurchase,
  onToyBought,
  onOpenPhone,
  onUpdateCareer,
}: Shop3DProps) {
  const ProductThumb3D = ({ kind, color }: { kind: 'car' | 'watch' | 'console' | 'pc' | 'sofa' | 'bed' | 'clothes' | 'food'; color: string }) => (
    <div className="w-10 h-8 rounded-lg bg-slate-950/80 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
      {kind === 'car' && (
        <svg viewBox="0 0 64 40" className="w-9 h-6">
          <path d="M8 24 L16 12 L44 12 L54 22 L58 24 L58 30 L6 30 Z" fill={color} stroke="#fff" strokeWidth="1.5" />
          <path d="M18 14 L42 14 L48 21 L14 21 Z" fill="#7dd3fc" opacity="0.85" />
          <circle cx="17" cy="31" r="5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
          <circle cx="47" cy="31" r="5" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
        </svg>
      )}
      {kind === 'watch' && (
        <svg viewBox="0 0 40 40" className="w-7 h-7">
          <rect x="15" y="3" width="10" height="34" rx="3" fill="#334155" />
          <rect x="10" y="10" width="20" height="20" rx="5" fill={color} stroke="#fff" strokeWidth="1.5" />
          <circle cx="20" cy="20" r="6" fill="#0f172a" />
          <path d="M20 16 V20 L23 22" stroke="#38bdf8" strokeWidth="1.8" fill="none" />
        </svg>
      )}
      {kind === 'console' && (
        <svg viewBox="0 0 48 40" className="w-8 h-6">
          <rect x="10" y="6" width="28" height="28" rx="4" fill={color} stroke="#38bdf8" strokeWidth="1.5" />
          <rect x="15" y="12" width="18" height="4" rx="2" fill="#0ea5e9" />
          <circle cx="17" cy="25" r="2.5" fill="#cbd5e1" />
          <circle cx="31" cy="25" r="2.5" fill="#cbd5e1" />
        </svg>
      )}
      {kind === 'pc' && (
        <svg viewBox="0 0 48 40" className="w-8 h-6">
          <rect x="6" y="6" width="26" height="18" rx="2" fill="#0ea5e9" stroke="#e2e8f0" strokeWidth="1.5" />
          <rect x="16" y="24" width="6" height="6" fill="#94a3b8" />
          <rect x="35" y="8" width="9" height="24" rx="2" fill="#1e293b" stroke={color} strokeWidth="1.5" />
        </svg>
      )}
      {kind === 'sofa' && (
        <svg viewBox="0 0 56 40" className="w-9 h-6">
          <rect x="8" y="12" width="40" height="12" rx="4" fill={color} />
          <rect x="6" y="20" width="44" height="10" rx="3" fill={color} stroke="#fff" strokeWidth="1" />
          <rect x="10" y="30" width="4" height="5" fill="#78350f" />
          <rect x="42" y="30" width="4" height="5" fill="#78350f" />
        </svg>
      )}
      {kind === 'bed' && (
        <svg viewBox="0 0 56 40" className="w-9 h-6">
          <rect x="6" y="10" width="8" height="22" rx="2" fill="#78350f" />
          <rect x="14" y="18" width="36" height="10" rx="3" fill="#f8fafc" />
          <rect x="24" y="18" width="26" height="10" rx="2" fill={color} />
          <rect x="6" y="28" width="44" height="4" fill="#451a03" />
        </svg>
      )}
      {kind === 'clothes' && (
        <svg viewBox="0 0 44 40" className="w-7 h-6">
          <path d="M14 6 L8 12 L12 18 L15 15 L15 34 L29 34 L29 15 L32 18 L36 12 L30 6 L25 9 L19 9 Z" fill={color} stroke="#fff" strokeWidth="1.2" />
        </svg>
      )}
      {kind === 'food' && (
        <svg viewBox="0 0 44 40" className="w-7 h-6">
          <path d="M8 18 C8 10 36 10 36 18 Z" fill="#f59e0b" />
          <rect x="7" y="19" width="30" height="5" rx="2" fill="#78350f" />
          <rect x="9" y="24" width="26" height="4" rx="2" fill="#10b981" />
          <rect x="8" y="28" width="28" height="5" rx="3" fill="#d97706" />
        </svg>
      )}
    </div>
  );
  const [deviceMode] = useDeviceMode();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const moveRef = useRef({ x: 0, z: 0 });
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const nearExitRef = useRef(false);
  const nearClerkRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nearExit, setNearExit] = useState(false);
  const [nearClerk, setNearClerk] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [invitedGuests, setInvitedGuests] = useState<InvitableGuest[]>([]);
  const invitedGuestsRef = useRef<InvitableGuest[]>([]);
  invitedGuestsRef.current = invitedGuests;

  const meta = SHOP_META[shopKind];
  const club = getClubById(career.contract.clubId);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090f1a');
    setupEnvironment(scene);

    const aspect = (container.clientWidth || 960) / Math.max(1, container.clientHeight || 560);
    const camera = new THREE.PerspectiveCamera(aspect < 1 ? 62 : 52, aspect, 0.2, 100);
    camera.position.set(0, 4.8, 10.5);

    const hemi = new THREE.HemisphereLight('#ffffff', '#1e293b', 1.15);
    scene.add(hemi);
    const ceilingLight = new THREE.PointLight('#fef9c3', 28, 30, 1.4);
    ceilingLight.position.set(0, 4.4, 0);
    ceilingLight.castShadow = !isSoftwareGl;
    scene.add(ceilingLight);

    const shopW = 15;
    const shopD = 12;
    const shopH = 4.8;

    const floorTex = createSidewalkTexture(maxAniso, 6, 5);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(shopW, 0.14, shopD),
      new THREE.MeshStandardMaterial({ map: floorTex, color: meta.floorColor, roughness: 0.25, metalness: 0.1 })
    );
    floor.position.y = -0.07;
    floor.receiveShadow = true;
    scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: meta.wallColor, roughness: 0.65 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(shopW, shopH, 0.25), wallMat);
    backWall.position.set(0, shopH / 2, -shopD / 2);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, shopH, shopD), wallMat);
    leftWall.position.set(-shopW / 2, shopH / 2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, shopH, shopD), wallMat);
    rightWall.position.set(shopW / 2, shopH / 2, 0);

    // Front Glass Wall with Exit Doorway
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
    });
    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(5.6, shopH, 0.14), glassMat);
    frontLeft.position.set(-4.7, shopH / 2, shopD / 2);
    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(5.6, shopH, 0.14), glassMat);
    frontRight.position.set(4.7, shopH / 2, shopD / 2);
    const exitPad = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.05, 1.2),
      new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 0.6 })
    );
    exitPad.position.set(0, 0.025, shopD / 2 - 0.5);
    scene.add(backWall, leftWall, rightWall, frontLeft, frontRight, exitPad);

    // Modern Interior Neon Ceiling Strips & Stocked Wall Shelves
    [-3.5, 3.5].forEach((lx) => {
      const neonStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.08, shopD * 0.72),
        new THREE.MeshStandardMaterial({ color: meta.accent, emissive: meta.accent, emissiveIntensity: 1.4 })
      );
      neonStrip.position.set(lx, shopH - 0.12, 0);
      scene.add(neonStrip);
    });
    const shelfColors = ['#38bdf8', '#f59e0b', '#10b981', '#ec4899', '#a855f7'];
    [-shopW / 2 + 0.55, shopW / 2 - 0.55].forEach((sx) => {
      const shelfUnit = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 2.5, shopD * 0.68),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 })
      );
      shelfUnit.position.set(sx, 1.25, -0.3);
      scene.add(shelfUnit);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.36, 0.36, 0.46),
            new THREE.MeshStandardMaterial({
              color: shelfColors[(row + col) % shelfColors.length],
              roughness: 0.35,
            })
          );
          box.position.set(sx + (sx < 0 ? 0.22 : -0.22), 0.7 + row * 0.72, -2.5 + col * 1.45);
          scene.add(box);
        }
      }
    });

    // 3D Product Showcase Pedestals Inside Each Store
    if (shopKind === 'dealership') {
      [-4.6, -1.6, 1.6, 4.6].forEach((cx, ci) => {
        const colors = ['#f8fafc', '#0ea5e9', '#ef4444', '#64748b'];
        const sc = createLuxuryCarModel(colors[ci], ci % 2 === 0 ? 'spoiler' : 'none');
        sc.scale.setScalar(0.68);
        sc.position.set(cx, 0.05, ci < 2 ? -0.4 : 0.8);
        sc.rotation.y = ci < 2 ? 0.35 : -0.35;
        scene.add(sc);
      });
    } else if (shopKind === 'electronics_store') {
      [-3.8, 0, 3.8].forEach((px, pi) => {
        const ped = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.9, 1.1),
          new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.3 })
        );
        ped.position.set(px, 0.45, -1.2);
        const dev = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, pi === 1 ? 0.65 : 0.35, 0.6),
          new THREE.MeshStandardMaterial({ color: pi === 0 ? '#f8fafc' : '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.4 })
        );
        dev.position.set(px, 1.15, -1.2);
        scene.add(ped, dev);
      });
    } else if (shopKind === 'clothing_store') {
      // Sleek Central Display Islands & Illuminated Hanging Racks (matching Image 11)
      [-2.4, 2.4].forEach((ix) => {
        const island = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.92, 1.3),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35 })
        );
        island.position.set(ix, 0.46, 0.3);
        scene.add(island);
      });
      ['#f8fafc', '#1e293b', '#38bdf8', '#94a3b8'].forEach((col, ci) => {
        const man = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.34, 1.55, 12),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })
        );
        man.position.set(-4.5 + ci * 3, 0.85, -1.6);
        scene.add(man);
      });
    } else if (shopKind === 'furniture_store') {
      const dispSofa = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.75, 1.2),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.6 })
      );
      dispSofa.position.set(-3.2, 0.38, -1.2);
      const dispBed = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.55, 2.8),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 })
      );
      dispBed.position.set(3.4, 0.28, -1.2);
      scene.add(dispSofa, dispBed);
    }

    // Cashier Desk & Clerk
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 1.0, 0.9),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.3 })
    );
    desk.position.set(0, 0.5, -shopD / 2 + 1.8);
    desk.castShadow = true;
    scene.add(desk);

    const clerk = createPlayerModel({
      appearance: {
        skinTone: '#d8a074',
        hairStyle: 'short',
        hairColor: '#141414',
        facialHair: 'stubble',
        bootColor: '#0f172a',
      },
      primaryColor: meta.accent,
      secondaryColor: '#f8fafc',
      jerseyNumber: 1,
      heightCm: 176,
      maxAniso,
    });
    clerk.root.position.set(0, 0, -shopD / 2 + 0.9);
    scene.add(clerk.root);

    // Display Pedestals along Left & Right
    const pedPositions: [number, number][] = [
      [-4.6, -2.5],
      [-4.6, 1.2],
      [4.6, -2.5],
      [4.6, 1.2],
    ];
    const displayOrbs: THREE.Mesh[] = [];
    pedPositions.forEach(([px, pz], idx) => {
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.78, 0.95, 16),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.3, metalness: 0.5 })
      );
      ped.position.set(px, 0.475, pz);
      ped.castShadow = true;

      const itemGeo =
        shopKind === 'phone_store'
          ? new THREE.BoxGeometry(0.42, 0.78, 0.06)
          : shopKind === 'toy_store'
            ? new THREE.IcosahedronGeometry(0.38, 1)
            : new THREE.BoxGeometry(0.65, 0.45, 0.65);
      const itemColor =
        shopKind === 'phone_store'
          ? ['#334155', '#e2e8f0', '#38bdf8', '#facc15'][idx % 4]
          : meta.accent;
      const item = new THREE.Mesh(
        itemGeo,
        new THREE.MeshPhysicalMaterial({
          color: itemColor,
          emissive: itemColor,
          emissiveIntensity: 0.25,
          metalness: 0.65,
          roughness: 0.2,
        })
      );
      item.position.set(px, 1.45, pz);
      scene.add(ped, item);
      displayOrbs.push(item);
    });

    // Player Avatar inside Shop
    const playerRig = createPlayerModel({
      appearance: career.profile.appearance,
      primaryColor: club.primaryColor,
      secondaryColor: club.secondaryColor,
      jerseyNumber: career.contract.jerseyNumber,
      heightCm: career.profile.heightCm,
      maxAniso,
      highlightRingColor: '#10b981',
    });
    playerRig.root.position.set(0, 0, shopD / 2 - 2.0);
    playerRig.root.rotation.y = Math.PI;
    scene.add(playerRig.root);

    const keys: Record<string, boolean> = {};
    let camYaw = 0;
    let camPitch = 0.42;
    let camDist = 6.2;
    let draggingCam = false;
    let activePtrId: number | null = null;
    let lastPtrX = 0;
    let lastPtrY = 0;
    const sCanvas = renderer.domElement;
    sCanvas.style.touchAction = 'none';
    let downClientX = 0;
    let downClientY = 0;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const onSPointerDown = (e: PointerEvent) => {
      if (e.target !== sCanvas) return;
      draggingCam = true;
      activePtrId = e.pointerId;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      downClientX = e.clientX;
      downClientY = e.clientY;
    };
    const onSPointerMove = (e: PointerEvent) => {
      if (!draggingCam || (activePtrId !== null && e.pointerId !== activePtrId)) return;
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      camYaw -= dx * 0.007;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.1, 1.1);
    };
    const onSPointerUp = (e: PointerEvent) => {
      if (activePtrId !== null && e.pointerId !== activePtrId) return;
      const moved = Math.hypot(e.clientX - downClientX, e.clientY - downClientY);
      draggingCam = false;
      activePtrId = null;
      if (moved < 10) {
        const rect = sCanvas.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects([clerk.root, desk], true);
        if (hits.length > 0 && nearClerkRef.current) {
          setMenuOpen(true);
        }
      }
    };
    const onSWheel = (e: WheelEvent) => {
      camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.005, 3.5, 11);
    };
    sCanvas.addEventListener('pointerdown', onSPointerDown);
    window.addEventListener('pointermove', onSPointerMove);
    window.addEventListener('pointerup', onSPointerUp);
    window.addEventListener('pointercancel', onSPointerUp);
    sCanvas.addEventListener('wheel', onSWheel, { passive: true });

    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'KeyE') {
        if (nearExitRef.current) {
          onExitRef.current();
        } else if (nearClerkRef.current) {
          setMenuOpen((v) => !v);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 560;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let raf = 0;
    let vx = 0;
    let vz = 0;
    const spawnedGuestRigs = new Map<string, PlayerRig>();

    const syncGuests = () => {
      const spots: [number, number][] = [
        [-2.8, -0.8],
        [2.8, -0.8],
        [-2.8, 1.4],
        [2.8, 1.4],
        [0, -1.6],
        [-1.6, 0.2],
        [1.6, 0.2],
      ];
      invitedGuestsRef.current.forEach((g, idx) => {
        if (spawnedGuestRigs.has(g.id)) return;
        const rig = createPlayerModel({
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
          maxAniso,
          highlightRingColor: g.category === 'coach' ? '#facc15' : '#38bdf8',
        });
        const [gx, gz] = spots[idx % spots.length];
        rig.root.position.set(gx, 0, gz);
        rig.root.rotation.y = Math.atan2(-gx, 2 - gz);
        scene.add(rig.root);
        spawnedGuestRigs.set(g.id, rig);
      });
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      syncGuests();

      const gp = readGamepadSnapshot();
      let mx = moveRef.current.x + gp.moveX;
      let mz = moveRef.current.z + gp.moveZ;
      if (keys['KeyA'] || keys['ArrowLeft']) mx -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) mx += 1;
      if (keys['KeyW'] || keys['ArrowUp']) mz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) mz += 1;

      const spdTarget = 5.8;
      if (Math.abs(mx) > 0.08 || Math.abs(mz) > 0.08) {
        const len = Math.hypot(mx, mz) || 1;
        const nx = mx / len;
        const nz = mz / len;
        const cosY = Math.cos(camYaw);
        const sinY = Math.sin(camYaw);
        const worldX = nx * cosY + nz * sinY;
        const worldZ = -nx * sinY + nz * cosY;
        vx = THREE.MathUtils.damp(vx, worldX * spdTarget, 12, dt);
        vz = THREE.MathUtils.damp(vz, worldZ * spdTarget, 12, dt);
      } else {
        vx = THREE.MathUtils.damp(vx, 0, 14, dt);
        vz = THREE.MathUtils.damp(vz, 0, 14, dt);
      }

      const speed = Math.hypot(vx, vz);
      if (speed > 0.05) {
        playerRig.root.position.x = THREE.MathUtils.clamp(
          playerRig.root.position.x + vx * dt,
          -shopW / 2 + 1.0,
          shopW / 2 - 1.0
        );
        playerRig.root.position.z = THREE.MathUtils.clamp(
          playerRig.root.position.z + vz * dt,
          -shopD / 2 + 2.6,
          shopD / 2 - 0.8
        );
        const targetYaw = Math.atan2(vx, vz);
        let diff = targetYaw - playerRig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerRig.root.rotation.y += diff * Math.min(1, dt * 12);
      }

      animatePlayerRig(playerRig, speed, elapsed, 0);
      spawnedGuestRigs.forEach((rig, idxKey) => {
        const seed = idxKey.length;
        animatePlayerRig(rig, 0.2, elapsed + seed, 0);
      });
      displayOrbs.forEach((orb, idx) => {
        orb.rotation.y = elapsed * 1.1 + idx;
        orb.position.y = 1.45 + Math.sin(elapsed * 2 + idx) * 0.08;
      });

      const isNowNearExit =
        playerRig.root.position.z > shopD / 2 - 2.2 && Math.abs(playerRig.root.position.x) < 2.2;
      if (isNowNearExit !== nearExitRef.current) {
        nearExitRef.current = isNowNearExit;
        setNearExit(isNowNearExit);
      }

      const isNowNearClerk =
        playerRig.root.position.z < -shopD / 2 + 4.4 && Math.abs(playerRig.root.position.x) < 3.6;
      if (isNowNearClerk !== nearClerkRef.current) {
        nearClerkRef.current = isNowNearClerk;
        setNearClerk(isNowNearClerk);
      }

      const hDist = Math.cos(camPitch) * camDist;
      const vDist = Math.sin(camPitch) * camDist;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        playerRig.root.position.x + Math.sin(camYaw) * hDist,
        8,
        dt
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        playerRig.root.position.z + Math.cos(camYaw) * hDist,
        8,
        dt
      );
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.35 + vDist, 8, dt);
      camera.lookAt(playerRig.root.position.x, 1.15, playerRig.root.position.z);

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      sCanvas.removeEventListener('pointerdown', onSPointerDown);
      window.removeEventListener('pointermove', onSPointerMove);
      window.removeEventListener('pointerup', onSPointerUp);
      window.removeEventListener('pointercancel', onSPointerUp);
      sCanvas.removeEventListener('wheel', onSWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [shopKind, career.contract.clubId, career.profile.heightCm, career.contract.jerseyNumber]);

  const currentPhoneModel = career.phoneState?.phoneModel ?? 'standard';

  return (
    <div className="relative w-full h-screen bg-[#080d14] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Top HUD */}
      <div className="absolute top-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-[#0b1320]/90 border border-slate-700 text-white flex items-center gap-2.5 shadow-lg">
          <span className="text-xs sm:text-sm font-extrabold">{meta.title}</span>
          <span className="text-xs font-mono-num text-emerald-400 font-bold">
            ${career.bankBalance.toLocaleString()}
          </span>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {shopKind === 'restaurant' && (
            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
              className="px-2.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1"
            >
              <Users className="w-3.5 h-3.5" /> دعوة للمطعم ({invitedGuests.length})
            </button>
          )}
          {onOpenPhone && (
            <button
              type="button"
              onClick={onOpenPhone}
              className="px-2.5 py-2 rounded-xl bg-sky-600/85 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1"
            >
              <Smartphone className="w-3.5 h-3.5" /> الجوال
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1"
          >
            <DoorOpen className="w-3.5 h-3.5" /> خروج
          </button>
        </div>
      </div>

      {toast && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold shadow-xl z-30">
          {toast}
        </div>
      )}

      {/* Prompt when near Clerk */}
      {nearClerk && !menuOpen && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold shadow-2xl border-2 border-white/40 flex items-center gap-2 animate-bounce"
          >
            <ShoppingBag className="w-4 h-4" />
            تحدث مع الموظف / عرض البضاعة [E]
          </button>
        </div>
      )}

      {nearExit && !menuOpen && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-rose-600/95 text-white text-xs font-extrabold shadow-lg z-30">
          🚪 اضغط [E] أو زر الخروج للعودة للشارع
        </div>
      )}

      {/* Mobile Joystick inside Shop */}
      {deviceMode === 'mobile' && !menuOpen && !inviteModalOpen && (
        <div className="fixed bottom-6 left-4 z-30">
          <VirtualJoystick
            label="تحرك بالمحل"
            size={88}
            variant="stick"
            onVector={(x, z) => {
              moveRef.current.x = x;
              moveRef.current.z = z;
            }}
          />
        </div>
      )}

      {/* Centered Shop Counter Items Modal (Opened when interacting with Clerk) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0b1320] border-2 border-emerald-500/50 p-4 shadow-2xl space-y-3 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-extrabold text-white">{meta.title} — البضاعة المتاحة</span>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white transition"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

        {shopKind === 'phone_store' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: 'standard' as const, name: 'Legend One', cost: 0, bonus: 'أساسي' },
                { id: 'pro' as const, name: 'Pro Titanium', cost: 3500, bonus: '+3 شهرة' },
                { id: 'ultra' as const, name: 'Ultra 5G', cost: 9500, bonus: '+6 شهرة' },
                { id: 'gold' as const, name: '24K Gold VIP', cost: 25000, bonus: '+12 شهرة' },
              ]
            ).map((ph) => {
              const owned = currentPhoneModel === ph.id;
              return (
                <button
                  key={ph.id}
                  type="button"
                  disabled={owned || career.bankBalance < ph.cost}
                  onClick={() => {
                    if (onBuyPhoneModel?.(ph.id, ph.cost)) {
                      soundFX.playChime();
                      showToast(`📱 مبروك! تم ترقية جوالك إلى ${ph.name}`);
                    }
                  }}
                  className={`p-2.5 rounded-xl border text-right transition ${
                    owned
                      ? 'bg-emerald-950/60 border-emerald-500 text-emerald-200'
                      : 'bg-slate-900/90 border-slate-700 hover:border-sky-400 text-white disabled:opacity-50'
                  }`}
                >
                  <div className="text-xs font-extrabold">{ph.name}</div>
                  <div className="text-[10px] text-sky-300">{ph.bonus}</div>
                  <div className="text-[11px] font-mono-num font-bold text-amber-300 mt-1">
                    {owned ? 'مُقتنى ✓' : ph.cost === 0 ? 'مجاني' : `$${ph.cost.toLocaleString()}`}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {shopKind === 'toy_store' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { name: 'كرة قدم موقعة', cost: 250, desc: '+12% سعادة العائلة' },
              { name: 'طقم نادي للأطفال', cost: 400, desc: '+14% سعادة العائلة' },
              { name: 'دراجة هوائية', cost: 550, desc: '+15% سعادة ولياقة' },
              { name: 'جهاز ألعاب Console', cost: 850, desc: '+22% سعادة العائلة' },
            ].map((toy) => (
              <button
                key={toy.name}
                type="button"
                disabled={career.bankBalance < toy.cost}
                onClick={() => {
                  if (onCityPurchase({ cost: toy.cost, moraleDelta: 14, fameDelta: 1 })) {
                    onToyBought?.();
                    soundFX.playChime();
                    showToast(`🧸 اشتريت ${toy.name} وأسعدت أبناءك!`);
                  }
                }}
                className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-pink-400 text-right text-white disabled:opacity-50"
              >
                <div className="text-xs font-extrabold">{toy.name}</div>
                <div className="text-[10px] text-pink-300">{toy.desc}</div>
                <div className="text-[11px] font-mono-num font-bold text-amber-300 mt-1">
                  ${toy.cost}
                </div>
              </button>
            ))}
          </div>
        )}

        {shopKind === 'dealership' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {career.cars.map((car) => (
              <button
                key={car.id}
                type="button"
                disabled={car.owned || career.bankBalance < car.price}
                onClick={() => {
                  onBuyCar?.(car.id);
                  soundFX.playChime();
                  showToast(`🚗 مبروك شراء ${car.name}!`);
                }}
                className={`p-2.5 rounded-xl border text-right ${
                  car.owned
                    ? 'bg-emerald-950/60 border-emerald-500 text-emerald-200'
                    : 'bg-slate-900/90 border-slate-700 hover:border-sky-400 text-white disabled:opacity-50'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <ProductThumb3D kind="car" color={car.colorHex} />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{car.name}</div>
                    <div className="text-[10px] text-slate-400">{car.topSpeedKmh} كم/س</div>
                  </div>
                </div>
                <div className="text-[11px] font-mono-num font-bold text-amber-300 mt-1">
                  {car.owned ? 'مملوكة ✓' : `$${car.price.toLocaleString()}`}
                </div>
              </button>
            ))}
          </div>
        )}

        {(shopKind === 'electronics_store' || shopKind === 'furniture_store' || shopKind === 'clothing_store' || shopKind === 'market') && onUpdateCareer && (
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {shopKind === 'electronics_store' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-sky-300">
                    🎮 الأجهزة الإلكترونية (سوني 5/4/3/2/1، PC بطاولة وكرسي، لابتوب، أيباد، ساعة، شاشات)
                  </div>
                  {(career.electronicsOwned ?? []).includes('smartwatch') && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCareer((prev) => ({ ...prev, equippedWatch: !prev.equippedWatch }))
                      }
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${
                        career.equippedWatch ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-amber-300'
                      }`}
                    >
                      {career.equippedWatch ? '⌚ تلبس الساعة الآن ✓' : '⌚ البس الساعة الذكية'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ELECTRONICS_AND_FURNITURE_CATALOG.filter((i) => i.category !== 'furniture').map((item) => {
                    const owned = (career.electronicsOwned ?? []).includes(item.id);
                    const isTv = item.category === 'tv';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={(!isTv && owned) || career.bankBalance < item.price}
                        onClick={() => {
                          onUpdateCareer((prev) =>
                            buyElectronicOrFurniture(prev, item.id, item.name, item.price, isTv)
                          );
                          soundFX.playChime();
                          showToast(
                            item.id.startsWith('ps')
                              ? `🎮 تم شراء ${item.name} وتوصيله بتلفزيون البيت!`
                              : item.id === 'smartwatch'
                                ? `⌚ تم شراء وارتداء ${item.name}!`
                                : `✨ تم شراء ${item.name}!`
                          );
                        }}
                        className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-sky-400 text-right text-white disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <ProductThumb3D
                            kind={item.id === 'smartwatch' ? 'watch' : item.category === 'console' ? 'console' : 'pc'}
                            color={item.color}
                          />
                          <div className="flex items-center gap-2 mb-1">
                          <ProductThumb3D kind="sofa" color={item.color} />
                          <div className="text-[11px] font-extrabold">{item.name}</div>
                        </div>
                        </div>
                        <div className="text-[10px] text-slate-400">{item.desc}</div>
                        <div className="text-[10px] font-mono-num font-bold text-amber-300 mt-1">
                          {!isTv && owned ? 'مملوك ✓' : `$${item.price.toLocaleString()}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {shopKind === 'furniture_store' && (
              <>
                <div className="text-xs font-extrabold text-amber-300">🛋️ أثاث المنزل والديكور (يوضع في منتصف البيت لترتيبه)</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ELECTRONICS_AND_FURNITURE_CATALOG.filter((i) => i.category === 'furniture' || i.category === 'tv').map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={career.bankBalance < item.price}
                      onClick={() => {
                        onUpdateCareer((prev) =>
                          buyElectronicOrFurniture(prev, item.id, item.name, item.price, true)
                        );
                        soundFX.playChime();
                        showToast(`🛋️ تم شراء ${item.name} ووضعه في بيتك!`);
                      }}
                      className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-amber-400 text-right text-white disabled:opacity-50"
                    >
                      <div className="text-[11px] font-extrabold">{item.name}</div>
                      <div className="text-[10px] font-mono-num font-bold text-amber-300 mt-1">
                        ${item.price.toLocaleString()}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="text-xs font-extrabold text-emerald-300 pt-1">🛏️ ترقية السرير (راحة أكثر واستيقاظ مبكر)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BED_UPGRADES.map((bed) => {
                    const owned = (career.bedLevel ?? 1) >= bed.level;
                    return (
                      <button
                        key={bed.level}
                        type="button"
                        disabled={owned || career.bankBalance < bed.price}
                        onClick={() => {
                          onUpdateCareer((prev) => buyBedUpgrade(prev, bed.level, bed.price));
                          soundFX.playChime();
                          showToast(`🛏️ تم الترقية إلى ${bed.name}!`);
                        }}
                        className="p-2 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-emerald-400 text-right text-white disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <ProductThumb3D kind="bed" color="#0ea5e9" />
                          <div className="text-[11px] font-extrabold">{bed.name}</div>
                        </div>
                        <div className="text-[10px] font-mono-num font-bold text-emerald-300">
                          {owned ? 'مملوك ✓' : `$${bed.price.toLocaleString()}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {(shopKind === 'clothing_store' || shopKind === 'market') && (
              <>
                <div className="text-xs font-extrabold text-pink-300 pt-1">👔 ملابس فاخرة لك ولعائلتك ({CLOTHING_CATALOG.length} موديل)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CLOTHING_CATALOG.map((cl) => {
                    const owned = (career.wardrobe ?? []).some((w) => w.id === cl.id || w.name === cl.name);
                    return (
                      <button
                        key={cl.id}
                        type="button"
                        disabled={owned || career.bankBalance < cl.price}
                        onClick={() => {
                          onUpdateCareer((prev) => buyClothingItem(prev, cl));
                          soundFX.playChime();
                          showToast(`👔 تم شراء ${cl.name} وإضافته لدولاب غرفتك!`);
                        }}
                        className="p-2 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-pink-400 text-right text-white disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2">
                          <ProductThumb3D kind="clothes" color={cl.color} />
                          <span className="text-[11px] font-extrabold">{cl.name}</span>
                        </div>
                        <div className="text-[10px] font-mono-num font-bold text-amber-300 mt-1">
                          {owned ? 'في الدولاب ✓' : `$${cl.price.toLocaleString()}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {(shopKind === 'grocery' || shopKind === 'restaurant' || shopKind === 'market') && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { name: 'مشروب طاقة رياضي', cost: 120, fit: 10, mor: 2 },
              { name: 'وجبة بروتين فاخرة', cost: 420, fit: 20, mor: 6 },
              { name: 'بدلة وهدية فخمة', cost: 1800, fit: 0, mor: 12 },
            ].map((it) => (
              <button
                key={it.name}
                type="button"
                disabled={career.bankBalance < it.cost}
                onClick={() => {
                  if (onCityPurchase({ cost: it.cost, fitnessDelta: it.fit, moraleDelta: it.mor, fameDelta: 1 })) {
                    soundFX.playChime();
                    showToast(`✨ تم شراء ${it.name}!`);
                  }
                }}
                className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-emerald-400 text-right text-white disabled:opacity-50"
              >
                <div className="flex items-center gap-2">
                  <ProductThumb3D kind="food" color="#f59e0b" />
                  <div className="text-xs font-extrabold">{it.name}</div>
                </div>
                <div className="text-[11px] font-mono-num font-bold text-emerald-300 mt-1">
                  ${it.cost}
                </div>
              </button>
            ))}
          </div>
        )}
          </div>
        </div>
      )}

      {/* Invite Friends / Teammates / Coach Modal inside Restaurant */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0b1320] border-2 border-amber-500/60 rounded-2xl p-4 space-y-3 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-amber-300">🍽️ دعوة إلى مطعم النخبة</h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            <div className="space-y-2 overflow-y-auto flex-1">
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
                        showToast(`🍽️ وصل ${g.name} إلى المطعم معك!`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${
                        already
                          ? 'bg-emerald-700/40 text-emerald-300'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      }`}
                    >
                      {already ? 'موجود ✓' : 'دعوة'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
