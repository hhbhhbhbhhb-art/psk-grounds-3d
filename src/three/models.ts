import * as THREE from 'three';
import { PlayerAppearance, WeatherCondition } from '../types/career';
import {
  createAdBoardTexture,
  createContactShadowTexture,
  createJerseyBackTexture,
  createJerseyFrontTexture,
  createPitchTexture,
  createSoccerBallTexture,
} from './textures';

export interface PlayerRig {
  root: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  ringMesh?: THREE.Mesh;
}

export function createPlayerModel(options: {
  appearance: PlayerAppearance;
  primaryColor: string;
  secondaryColor: string;
  jerseyNumber: number;
  heightCm?: number;
  maxAniso?: number;
  highlightRingColor?: string;
  outfitName?: string | null;
}): PlayerRig {
  const {
    appearance,
    primaryColor,
    secondaryColor,
    jerseyNumber,
    heightCm = 179,
    maxAniso = 4,
    highlightRingColor,
    outfitName = null,
  } = options;
  const isCasualOutfit = Boolean(outfitName && outfitName.trim().length > 0);
  const isThobeOrBisht = Boolean(outfitName && (outfitName.includes('ثوب') || outfitName.includes('بشت')));
  const isBisht = Boolean(outfitName && outfitName.includes('بشت'));
  const isSuit = Boolean(outfitName && (outfitName.includes('بدلة') || outfitName.includes('توكسيدو')));
  const isTopOnlyCasual = Boolean(outfitName && (outfitName.includes('هودي') || outfitName.includes('جاكيت') || outfitName.includes('بولو')));

  const scaleFactor = THREE.MathUtils.clamp(heightCm / 179, 0.92, 1.1);
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: appearance.skinTone,
    roughness: 0.6,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.78,
    metalness: 0.04,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.56,
    metalness: 0.05,
  });
  const frontTex = createJerseyFrontTexture(primaryColor, secondaryColor, maxAniso);
  const frontMat = new THREE.MeshStandardMaterial({
    map: frontTex,
    roughness: 0.54,
    metalness: 0.05,
  });
  const backTex = createJerseyBackTexture(primaryColor, secondaryColor, jerseyNumber, maxAniso);
  const backMat = new THREE.MeshStandardMaterial({
    map: backTex,
    roughness: 0.54,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: isCasualOutfit
      ? isTopOnlyCasual
        ? '#1e293b'
        : primaryColor
      : secondaryColor,
    roughness: 0.65,
    metalness: 0.04,
  });
  const legSkinOrPantsMat = isCasualOutfit ? shortsMat : skinMat;
  const legSockOrPantsMat = isCasualOutfit ? shortsMat : jerseyMat;
  const bootMat = new THREE.MeshStandardMaterial({
    color: appearance.bootColor,
    roughness: 0.28,
    metalness: 0.28,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.8,
    metalness: 0.1,
  });

  // Contact shadow disc
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.22, 1.22);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Optional player indicator ring
  let ringMesh: THREE.Mesh | undefined;
  if (highlightRingColor) {
    const ringGeo = new THREE.RingGeometry(0.48, 0.64, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: highlightRingColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.025;
    root.add(ringMesh);
  }

  const body = new THREE.Group();
  body.scale.setScalar(scaleFactor);
  root.add(body);

  // Athletic Tapered Legs (pivot at hip y = 0.86)
  const buildLeg = (xOffset: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.86, 0);

    // Shorts leg sleeve
    const shortsLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.112, 0.22, 14), shortsMat);
    shortsLeg.position.y = -0.09;
    shortsLeg.castShadow = true;
    legPivot.add(shortsLeg);

    // Sculpted thigh (or full pants when wearing casual outfit)
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.104, 0.26, 14), legSkinOrPantsMat);
    thigh.position.y = -0.25;
    thigh.castShadow = true;
    legPivot.add(thigh);

    // Knee joint
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), legSkinOrPantsMat);
    knee.position.y = -0.37;
    legPivot.add(knee);

    // Sock cuff stripe
    const sockCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.094, 0.055, 14), shortsMat);
    sockCuff.position.y = -0.41;
    legPivot.add(sockCuff);

    // Sock / Calf / Lower Trouser
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.078, 0.33, 14), legSockOrPantsMat);
    sock.position.y = -0.58;
    sock.castShadow = true;
    legPivot.add(sock);

    // Sleek sculpted football cleat
    const bootUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.16, 8, 12), bootMat);
    bootUpper.rotation.x = Math.PI / 2;
    bootUpper.scale.set(1.04, 1.0, 0.82);
    bootUpper.position.set(0, -0.785, 0.075);
    bootUpper.castShadow = true;
    legPivot.add(bootUpper);

    const heelCounter = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.095, 12), bootMat);
    heelCounter.position.set(0, -0.77, -0.02);
    legPivot.add(heelCounter);

    const lacesAccent = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.016, 0.09), shortsMat);
    lacesAccent.rotation.x = 0.22;
    lacesAccent.position.set(0, -0.742, 0.09);
    legPivot.add(lacesAccent);

    // Studded sole
    const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.069, 0.17, 6, 10), soleMat);
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(1.06, 1.0, 0.24);
    sole.position.set(0, -0.835, 0.075);
    legPivot.add(sole);

    return legPivot;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  body.add(leftLeg, rightLeg);

  // Torso group (starts at hip y = 0.88)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0);
  body.add(torsoGroup);

  // Sculpted Shorts pelvis
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.132, 0.17, 8, 14), shortsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.y = 0.05;
  pelvis.castShadow = true;
  torsoGroup.add(pelvis);

  // Main Jersey (multi-material: front crest & sponsor, back jersey number)
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.53, 0.235);
  const jerseyMaterials = [
    jerseyMat, // +x
    jerseyMat, // -x
    jerseyMat, // +y
    jerseyMat, // -y
    frontMat, // +z (front crest)
    backMat, // -z (back with number)
  ];
  const jerseyMesh = new THREE.Mesh(torsoGeo, jerseyMaterials);
  jerseyMesh.position.y = 0.42;
  jerseyMesh.castShadow = true;
  torsoGroup.add(jerseyMesh);

  // Rounded athletic side ribs / lats so torso isn't boxy
  [-0.175, 0.175].forEach((sx) => {
    const sideTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.098, 0.52, 12), jerseyMat);
    sideTorso.position.set(sx, 0.42, 0);
    sideTorso.scale.set(0.75, 1, 1.04);
    sideTorso.castShadow = true;
    torsoGroup.add(sideTorso);
  });

  // Broad shoulder cap & deltoids
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.118, 0.34, 8, 14), jerseyMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.y = 0.64;
  shoulders.castShadow = true;
  torsoGroup.add(shoulders);

  // Collar trim
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.024, 10, 20), shortsMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.725;
  torsoGroup.add(collar);

  // Arms with cuff & hand (pivot at shoulder)
  const buildArm = (xOffset: number, sideSign: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 0.66, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), jerseyMat);
    deltoid.position.set(sideSign * 0.01, -0.01, 0);
    armPivot.add(deltoid);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.074, 0.22, 12), jerseyMat);
    sleeve.position.set(sideSign * 0.03, -0.1, 0);
    sleeve.rotation.z = sideSign * 0.14;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const sleeveTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.028, 12), shortsMat);
    sleeveTrim.position.set(sideSign * 0.044, -0.2, 0);
    sleeveTrim.rotation.z = sideSign * 0.14;
    armPivot.add(sleeveTrim);

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.058, 0.27, 8, 12),
      isCasualOutfit ? jerseyMat : skinMat
    );
    forearm.position.set(sideSign * 0.055, -0.34, 0);
    forearm.castShadow = true;
    armPivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), skinMat);
    hand.scale.set(0.85, 1.12, 0.72);
    hand.position.set(sideSign * 0.06, -0.52, 0.01);
    armPivot.add(hand);

    return armPivot;
  };

  const leftArm = buildArm(-0.295, -1);
  const rightArm = buildArm(0.295, 1);
  torsoGroup.add(leftArm, rightArm);

  if (isThobeOrBisht) {
    const robeSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.33, 0.72, 16),
      jerseyMat
    );
    robeSkirt.position.set(0, -0.34, 0);
    robeSkirt.castShadow = true;
    torsoGroup.add(robeSkirt);
    if (isBisht) {
      const goldTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.05, 0.28),
        new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.65, roughness: 0.25 })
      );
      goldTrim.position.set(0, -0.05, 0.04);
      torsoGroup.add(goldTrim);
    }
  } else if (isSuit) {
    const whiteShirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.38, 0.28),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
    );
    whiteShirt.position.set(0, 0.32, 0.04);
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.32, 0.3),
      new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.4 })
    );
    tie.position.set(0, 0.3, 0.05);
    torsoGroup.add(whiteShirt, tie);
  }

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.78, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.088, 0.13, 14), skinMat);
  neck.position.y = 0.025;
  headGroup.add(neck);

  // Sculpted oval head + ears
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 28, 24), skinMat);
  head.scale.set(0.95, 1.07, 1.0);
  head.position.y = 0.21;
  head.castShadow = true;
  headGroup.add(head);

  [-0.156, 0.156].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), skinMat);
    ear.scale.set(0.45, 1.0, 0.75);
    ear.position.set(ex, 0.2, -0.01);
    headGroup.add(ear);
  });

  // Sculpted Nose + Lips + Expressive Eyes (facing +Z)
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.032, 6, 8), skinMat);
  nose.rotation.x = -0.22;
  nose.position.set(0, 0.195, 0.164);
  headGroup.add(nose);

  const lipColor = new THREE.Color(appearance.skinTone).multiplyScalar(0.76);
  const lipMat = new THREE.MeshStandardMaterial({ color: lipColor, roughness: 0.65 });
  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.04, 4, 8), lipMat);
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0, 0.132, 0.152);
  headGroup.add(mouth);

  const scleraMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.15, metalness: 0.1 });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const browMat = new THREE.MeshStandardMaterial({ color: appearance.hairColor, roughness: 0.8 });

  [-0.054, 0.054].forEach((eyeX, idx) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), scleraMat);
    sclera.scale.set(1.12, 0.82, 0.62);
    sclera.position.set(eyeX, 0.226, 0.145);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), irisMat);
    iris.scale.set(1, 1, 0.7);
    iris.position.set(eyeX, 0.226, 0.156);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 6, 6), glintMat);
    glint.position.set(eyeX + 0.005, 0.231, 0.163);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.038, 4, 8), browMat);
    brow.rotation.z = Math.PI / 2 + (idx === 0 ? 0.08 : -0.08);
    brow.position.set(eyeX, 0.258, 0.148);

    headGroup.add(sclera, iris, glint, brow);
  });

  // Upgraded Hair variations
  if (appearance.hairStyle === 'short') {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.172, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hair.scale.set(0.97, 1.07, 1.02);
    hair.position.y = 0.22;
    headGroup.add(hair);
  } else if (appearance.hairStyle === 'fade') {
    const fadeBase = new THREE.Mesh(
      new THREE.SphereGeometry(0.169, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45),
      hairMat
    );
    fadeBase.scale.set(0.96, 1.06, 1.01);
    fadeBase.position.y = 0.225;
    const quiff = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.12, 8, 12), hairMat);
    quiff.rotation.x = Math.PI / 2 - 0.18;
    quiff.scale.set(1.25, 1.0, 0.78);
    quiff.position.set(0, 0.365, 0.02);
    headGroup.add(fadeBase, quiff);
  } else if (appearance.hairStyle === 'curly' || appearance.hairStyle === 'afro') {
    const count = appearance.hairStyle === 'afro' ? 12 : 9;
    const radius = appearance.hairStyle === 'afro' ? 0.12 : 0.1;
    const puffSize = appearance.hairStyle === 'afro' ? 0.095 : 0.072;
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(puffSize, 12, 10), hairMat);
      const a = (i / count) * Math.PI * 2;
      puff.position.set(Math.cos(a) * radius, 0.33, Math.sin(a) * (radius * 0.92));
      headGroup.add(puff);
    }
    const centerPuff = new THREE.Mesh(new THREE.SphereGeometry(puffSize * 1.25, 12, 10), hairMat);
    centerPuff.position.set(0, 0.37, 0);
    headGroup.add(centerPuff);
  } else if (appearance.hairStyle === 'long') {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.174, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    cap.scale.set(0.97, 1.07, 1.02);
    cap.position.y = 0.22;
    headGroup.add(cap);
    [-0.08, 0, 0.08].forEach((lx) => {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 6, 10), hairMat);
      lock.position.set(lx, 0.13, -0.135);
      lock.rotation.x = 0.12;
      headGroup.add(lock);
    });
  }

  // Facial hair
  if (appearance.facialHair === 'stubble') {
    const jaw = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 18, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44),
      new THREE.MeshStandardMaterial({
        color: appearance.hairColor,
        roughness: 0.9,
        transparent: true,
        opacity: 0.42,
      })
    );
    jaw.scale.set(0.96, 1.06, 1.01);
    jaw.position.y = 0.205;
    headGroup.add(jaw);
  } else if (appearance.facialHair === 'beard') {
    const jawBeard = new THREE.Mesh(
      new THREE.SphereGeometry(0.172, 18, 12, -Math.PI * 0.15, Math.PI * 1.3, Math.PI * 0.55, Math.PI * 0.45),
      hairMat
    );
    jawBeard.scale.set(0.97, 1.08, 1.04);
    jawBeard.position.y = 0.198;
    const chinBeard = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.05, 6, 10), hairMat);
    chinBeard.scale.set(1.2, 1.0, 0.78);
    chinBeard.position.set(0, 0.1, 0.115);
    headGroup.add(jawBeard, chinBeard);
  }

  return {
    root,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    torsoGroup,
    headGroup,
    ringMesh,
  };
}

export function animatePlayerRig(
  rig: PlayerRig,
  speed: number,
  elapsed: number,
  kickTimer: number,
  celebrate = false
) {
  if (celebrate) {
    rig.leftArm.rotation.x = -2.4 + Math.sin(elapsed * 8) * 0.25;
    rig.rightArm.rotation.x = -2.4 - Math.sin(elapsed * 8) * 0.25;
    rig.leftLeg.rotation.x = Math.sin(elapsed * 7) * 0.3;
    rig.rightLeg.rotation.x = -Math.sin(elapsed * 7) * 0.3;
    rig.torsoGroup.position.y = 0.88 + Math.abs(Math.sin(elapsed * 7)) * 0.12;
    return;
  }

  if (kickTimer > 0) {
    const k = Math.sin((kickTimer / 0.28) * Math.PI);
    rig.rightLeg.rotation.x = -k * 1.15;
    rig.leftLeg.rotation.x = k * 0.35;
    rig.leftArm.rotation.x = -k * 0.7;
    rig.rightArm.rotation.x = k * 0.5;
    return;
  }

  const moveFactor = THREE.MathUtils.clamp(speed / 9, 0, 1);
  if (moveFactor > 0.05) {
    const phase = elapsed * (7 + moveFactor * 7);
    const swing = Math.sin(phase) * (0.25 + moveFactor * 0.65);
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.8;
    rig.rightArm.rotation.x = swing * 0.8;
    rig.torsoGroup.position.y = 0.88 + Math.abs(Math.cos(phase)) * 0.045 * moveFactor;
    rig.torsoGroup.rotation.x = 0.08 * moveFactor;
  } else {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, 0.2);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, 0.2);
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, 0, 0.2);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, 0, 0.2);
    rig.torsoGroup.position.y = 0.88 + Math.sin(elapsed * 2.2) * 0.012;
    rig.torsoGroup.rotation.x = 0;
  }
}

export function createSoccerBall(maxAniso = 4): THREE.Mesh {
  const geo = new THREE.SphereGeometry(0.24, 24, 20);
  const mat = new THREE.MeshStandardMaterial({
    map: createSoccerBallTexture(maxAniso),
    roughness: 0.36,
    metalness: 0.06,
  });
  const ball = new THREE.Mesh(geo, mat);
  ball.castShadow = true;
  ball.position.y = 0.24;
  return ball;
}

export function createStadiumEnvironment(options: {
  pitchWidth: number;
  pitchLength: number;
  homeColor: string;
  awayColor: string;
  maxAniso: number;
  crowdCount?: number;
  weather?: WeatherCondition;
}): THREE.Group {
  const {
    pitchWidth,
    pitchLength,
    homeColor,
    awayColor,
    maxAniso,
    crowdCount = 520,
    weather = 'clear',
  } = options;
  const group = new THREE.Group();

  // Outer surrounding stadium apron terrain
  const surroundGeo = new THREE.PlaneGeometry(380, 380);
  const surroundMat = new THREE.MeshStandardMaterial({
    color: '#0a121c',
    roughness: 0.95,
    metalness: 0.05,
  });
  const surround = new THREE.Mesh(surroundGeo, surroundMat);
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.04;
  surround.receiveShadow = true;
  group.add(surround);

  // Track/apron around pitch
  const apronGeo = new THREE.PlaneGeometry(pitchWidth + 14, pitchLength + 14);
  const apronMat = new THREE.MeshStandardMaterial({
    color: weather === 'rain' ? '#142030' : '#1a2738',
    roughness: weather === 'rain' ? 0.35 : 0.82,
    metalness: weather === 'rain' ? 0.14 : 0.0,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);

  // Playable Grass Pitch (slick wet sheen during rain!)
  const pitchTex = createPitchTexture(maxAniso);
  const pitchGeo = new THREE.PlaneGeometry(pitchWidth, pitchLength);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: weather === 'rain' ? 0.28 : 0.84,
    metalness: weather === 'rain' ? 0.08 : 0.0,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0;
  pitch.receiveShadow = true;
  group.add(pitch);

  // 4 Corner Flags
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3 });
  const flagClothMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    side: THREE.DoubleSide,
    roughness: 0.6,
  });
  const flagOffX = pitchWidth * 0.456;
  const flagOffZ = pitchLength * 0.456;
  const cornerFlags: THREE.Mesh[] = [];
  [
    [-flagOffX, -flagOffZ],
    [flagOffX, -flagOffZ],
    [-flagOffX, flagOffZ],
    [flagOffX, flagOffZ],
  ].forEach(([fx, fz]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 8), flagPoleMat);
    pole.position.set(fx, 0.675, fz);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.28), flagClothMat);
    cloth.position.set(fx + 0.22, 1.18, fz);
    cornerFlags.push(cloth);
    group.add(pole, cloth);
  });

  // 3D Goals with back stanchions & detailed nets
  const postMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.2,
    metalness: 0.85,
  });
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: homeColor,
    roughness: 0.35,
    metalness: 0.65,
  });
  const netMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.65,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    wireframe: true,
  });

  const buildGoal = (zPos: number, dir: number) => {
    const g = new THREE.Group();
    const goalW = 7.6;
    const goalH = 2.65;
    const depth = 2.15;

    const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, goalH, 12), postMat);
    leftPost.position.set(-goalW / 2, goalH / 2, 0);
    leftPost.castShadow = true;

    const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, goalH, 12), postMat);
    rightPost.position.set(goalW / 2, goalH / 2, 0);
    rightPost.castShadow = true;

    const crossbar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, goalW + 0.16, 12),
      postMat
    );
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, goalH, 0);
    crossbar.castShadow = true;

    // Back stanchions & base frame
    [-goalW / 2, goalW / 2].forEach((sx) => {
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, depth, 8), stanchionMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(sx, goalH - 0.04, (dir * depth) / 2);
      const rearPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, goalH, 8), stanchionMat);
      rearPost.position.set(sx, goalH / 2, dir * depth);
      g.add(topBar, rearPost);
    });
    const baseBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, goalW, 8), stanchionMat);
    baseBar.rotation.z = Math.PI / 2;
    baseBar.position.set(0, 0.04, dir * depth);
    g.add(baseBar);

    const netBack = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH, 16, 8), netMat);
    netBack.position.set(0, goalH / 2, dir * depth);

    const netTop = new THREE.Mesh(new THREE.PlaneGeometry(goalW, depth, 16, 5), netMat);
    netTop.rotation.x = Math.PI / 2;
    netTop.position.set(0, goalH, (dir * depth) / 2);

    const netLeft = new THREE.Mesh(new THREE.PlaneGeometry(depth, goalH, 5, 8), netMat);
    netLeft.rotation.y = Math.PI / 2;
    netLeft.position.set(-goalW / 2, goalH / 2, (dir * depth) / 2);

    const netRight = new THREE.Mesh(new THREE.PlaneGeometry(depth, goalH, 5, 8), netMat);
    netRight.rotation.y = Math.PI / 2;
    netRight.position.set(goalW / 2, goalH / 2, (dir * depth) / 2);

    g.add(leftPost, rightPost, crossbar, netBack, netTop, netLeft, netRight);
    g.position.set(0, 0, zPos);
    return g;
  };

  group.add(buildGoal(-pitchLength / 2 + 2.2, -1));
  group.add(buildGoal(pitchLength / 2 - 2.2, 1));

  // Vivid LED Advertising Boards along touchlines AND behind goals
  const ad1 = createAdBoardTexture('دوري المحترفين · البث المباشر', '#0f172a', '#10b981', maxAniso);
  const ad2 = createAdBoardTexture('سبورت فيلو · طاقة بلا حدود', '#1e293b', '#f59e0b', maxAniso);
  const ad3 = createAdBoardTexture('كأس الأساطير 3D · مباشر الآن', '#091526', '#38bdf8', maxAniso);
  const adMat1 = new THREE.MeshStandardMaterial({
    map: ad1,
    emissive: '#065f46',
    emissiveIntensity: 0.48,
    roughness: 0.32,
  });
  const adMat2 = new THREE.MeshStandardMaterial({
    map: ad2,
    emissive: '#92400e',
    emissiveIntensity: 0.42,
    roughness: 0.32,
  });
  const adMat3 = new THREE.MeshStandardMaterial({
    map: ad3,
    emissive: '#075985',
    emissiveIntensity: 0.46,
    roughness: 0.32,
  });

  for (let i = -2; i <= 2; i++) {
    const boardL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 11.5), i % 2 === 0 ? adMat1 : adMat2);
    boardL.position.set(-pitchWidth / 2 - 2.5, 0.62, i * 12.2);
    const boardR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 11.5), i % 2 === 0 ? adMat2 : adMat1);
    boardR.position.set(pitchWidth / 2 + 2.5, 0.62, i * 12.2);
    group.add(boardL, boardR);
  }
  [-1, 1].forEach((zSign) => {
    [-1, 1].forEach((xSign) => {
      const endBoard = new THREE.Mesh(new THREE.BoxGeometry(11.5, 1.15, 0.45), adMat3);
      endBoard.position.set(xSign * 14, 0.58, zSign * (pitchLength / 2 + 3.8));
      group.add(endBoard);
    });
  });

  // Stepped Dual-Tier Stadium Grandstands + Roof Trusses & Club Accent Fascia
  const lowerStandMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.78,
    metalness: 0.14,
  });
  const upperStandMat = new THREE.MeshStandardMaterial({
    color: '#162032',
    roughness: 0.75,
    metalness: 0.18,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: homeColor,
    emissive: homeColor,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#0b1322',
    roughness: 0.45,
    metalness: 0.65,
  });

  // Lower tier
  const sideLowerGeo = new THREE.BoxGeometry(8.5, 6.2, pitchLength + 16);
  const standLowerL = new THREE.Mesh(sideLowerGeo, lowerStandMat);
  standLowerL.position.set(-pitchWidth / 2 - 9.8, 3.1, 0);
  const standLowerR = new THREE.Mesh(sideLowerGeo, lowerStandMat);
  standLowerR.position.set(pitchWidth / 2 + 9.8, 3.1, 0);

  // Upper tier
  const sideUpperGeo = new THREE.BoxGeometry(8.2, 12.4, pitchLength + 18);
  const standUpperL = new THREE.Mesh(sideUpperGeo, upperStandMat);
  standUpperL.position.set(-pitchWidth / 2 - 16.4, 6.2, 0);
  const standUpperR = new THREE.Mesh(sideUpperGeo, upperStandMat);
  standUpperR.position.set(pitchWidth / 2 + 16.4, 6.2, 0);

  // Colored club fascia strips
  const fasciaSideGeo = new THREE.BoxGeometry(0.45, 0.85, pitchLength + 16);
  const fasciaL = new THREE.Mesh(fasciaSideGeo, fasciaMat);
  fasciaL.position.set(-pitchWidth / 2 - 12.2, 6.4, 0);
  const fasciaR = new THREE.Mesh(fasciaSideGeo, fasciaMat);
  fasciaR.position.set(pitchWidth / 2 + 12.2, 6.4, 0);

  const endStandLowerGeo = new THREE.BoxGeometry(pitchWidth + 34, 7.6, 10);
  const standNorth = new THREE.Mesh(endStandLowerGeo, lowerStandMat);
  standNorth.position.set(0, 3.8, -pitchLength / 2 - 11.5);
  const standSouth = new THREE.Mesh(endStandLowerGeo, lowerStandMat);
  standSouth.position.set(0, 3.8, pitchLength / 2 + 11.5);

  const endStandUpperGeo = new THREE.BoxGeometry(pitchWidth + 42, 12.2, 8);
  const standNorthUp = new THREE.Mesh(endStandUpperGeo, upperStandMat);
  standNorthUp.position.set(0, 6.1, -pitchLength / 2 - 18.2);
  const standSouthUp = new THREE.Mesh(endStandUpperGeo, upperStandMat);
  standSouthUp.position.set(0, 6.1, pitchLength / 2 + 18.2);

  // Cantilever stadium roof canopy + beams
  const canopySide = new THREE.BoxGeometry(17.5, 0.75, pitchLength + 20);
  const canopyL = new THREE.Mesh(canopySide, roofMat);
  canopyL.position.set(-pitchWidth / 2 - 12.6, 14.0, 0);
  const canopyR = new THREE.Mesh(canopySide, roofMat);
  canopyR.position.set(pitchWidth / 2 + 12.6, 14.0, 0);

  const canopyEnd = new THREE.BoxGeometry(pitchWidth + 42, 0.75, 14);
  const canopyN = new THREE.Mesh(canopyEnd, roofMat);
  canopyN.position.set(0, 14.0, -pitchLength / 2 - 15);
  const canopyS = new THREE.Mesh(canopyEnd, roofMat);
  canopyS.position.set(0, 14.0, pitchLength / 2 + 15);

  group.add(
    standLowerL,
    standLowerR,
    standUpperL,
    standUpperR,
    fasciaL,
    fasciaR,
    standNorth,
    standSouth,
    standNorthUp,
    standSouthUp,
    canopyL,
    canopyR,
    canopyN,
    canopyS
  );

  // 2-part Instanced Crowd Spectators (Jerseys + Heads for richer depth!)
  const crowdGroup = new THREE.Group();
  const fanTorsoGeo = new THREE.BoxGeometry(0.55, 0.68, 0.36);
  const fanHeadGeo = new THREE.SphereGeometry(0.18, 6, 6);
  const fanTorsoMat = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  const fanHeadMat = new THREE.MeshStandardMaterial({ roughness: 0.65 });

  const totalCrowd = Math.max(crowdCount, 480);
  const crowdTorsos = new THREE.InstancedMesh(fanTorsoGeo, fanTorsoMat, totalCrowd);
  const crowdHeads = new THREE.InstancedMesh(fanHeadGeo, fanHeadMat, totalCrowd);

  const dummy = new THREE.Object3D();
  const colorA = new THREE.Color(homeColor);
  const colorB = new THREE.Color(awayColor);
  const colorNeutral = new THREE.Color('#cbd5e1');
  const colorGold = new THREE.Color('#fbbf24');
  const headSkinA = new THREE.Color('#f2c8a8');
  const headSkinB = new THREE.Color('#bc8157');
  const headSkinC = new THREE.Color('#8b5737');

  for (let i = 0; i < totalCrowd; i++) {
    const side = i % 4;
    const tierRow = i % 6; // 6 tiered rows
    const tierY = 1.9 + tierRow * 1.45;
    const step = (i / totalCrowd) * 2 - 1;
    const jitter = ((i * 73) % 100) / 100 - 0.5;

    let fx = 0;
    let fz = 0;
    if (side === 0) {
      fx = -pitchWidth / 2 - 6.8 - tierRow * 1.65;
      fz = step * (pitchLength * 0.48) + jitter * 0.8;
      dummy.rotation.y = Math.PI / 2;
    } else if (side === 1) {
      fx = pitchWidth / 2 + 6.8 + tierRow * 1.65;
      fz = step * (pitchLength * 0.48) + jitter * 0.8;
      dummy.rotation.y = -Math.PI / 2;
    } else if (side === 2) {
      fx = step * (pitchWidth * 0.54) + jitter * 0.8;
      fz = -pitchLength / 2 - 7.4 - tierRow * 1.65;
      dummy.rotation.y = 0;
    } else {
      fx = step * (pitchWidth * 0.54) + jitter * 0.8;
      fz = pitchLength / 2 + 7.4 + tierRow * 1.65;
      dummy.rotation.y = Math.PI;
    }

    const s = 0.88 + ((i * 31) % 25) / 100;
    dummy.position.set(fx, tierY, fz);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    crowdTorsos.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fx, tierY + 0.52 * s, fz);
    dummy.updateMatrix();
    crowdHeads.setMatrixAt(i, dummy.matrix);

    const r = (i * 19 + tierRow * 7) % 20;
    crowdTorsos.setColorAt(
      i,
      r < 10 ? colorA : r < 14 ? colorB : r === 15 ? colorGold : colorNeutral
    );
    crowdHeads.setColorAt(i, i % 3 === 0 ? headSkinA : i % 3 === 1 ? headSkinB : headSkinC);
  }
  crowdTorsos.instanceMatrix.needsUpdate = true;
  crowdHeads.instanceMatrix.needsUpdate = true;
  if (crowdTorsos.instanceColor) crowdTorsos.instanceColor.needsUpdate = true;
  if (crowdHeads.instanceColor) crowdHeads.instanceColor.needsUpdate = true;
  crowdTorsos.computeBoundingSphere();
  crowdHeads.computeBoundingSphere();
  crowdGroup.add(crowdTorsos, crowdHeads);
  group.add(crowdGroup);

  // 4 Floodlight Towers with glowing light banks
  const towerMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.78,
    roughness: 0.28,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fef08a',
    emissiveIntensity: weather === 'night' ? 3.6 : weather === 'rain' ? 2.6 : 2.1,
  });
  const corners = [
    [-pitchWidth / 2 - 17, -pitchLength / 2 - 17],
    [pitchWidth / 2 + 17, -pitchLength / 2 - 17],
    [-pitchWidth / 2 - 17, pitchLength / 2 + 17],
    [pitchWidth / 2 + 17, pitchLength / 2 + 17],
  ];
  corners.forEach(([cx, cz]) => {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 27, 8), towerMat);
    pylon.position.set(cx, 13.5, cz);
    const head = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.4, 1.2), lampMat);
    head.position.set(cx, 27.2, cz);
    head.lookAt(0, 0, 0);
    group.add(pylon, head);

    if (weather === 'night') {
      const spot = new THREE.SpotLight('#fffbeb', 1.8, 125, Math.PI / 4, 0.45, 1.1);
      spot.position.set(cx * 0.88, 25, cz * 0.88);
      spot.target.position.set(0, 0, 0);
      group.add(spot, spot.target);
    }
  });

  group.userData.cornerFlags = cornerFlags;
  group.userData.crowdGroup = crowdGroup;
  return group;
}

export interface WeatherFXHandle {
  rainLines: THREE.LineSegments | null;
  update: (dt: number) => void;
}

export function applySceneWeatherAtmosphere(
  scene: THREE.Scene,
  weather: WeatherCondition
): WeatherFXHandle {
  if (weather === 'night') {
    scene.background = new THREE.Color('#040812');
    scene.fog = new THREE.Fog('#040812', 65, 195);
    const moon = new THREE.DirectionalLight('#bae6fd', 0.55);
    moon.position.set(-28, 42, -20);
    scene.add(moon);
    return { rainLines: null, update: () => {} };
  }

  if (weather === 'rain') {
    scene.background = new THREE.Color('#09131f');
    scene.fog = new THREE.Fog('#09131f', 48, 155);

    const dropCount = 950;
    const positions = new Float32Array(dropCount * 6);
    for (let i = 0; i < dropCount; i++) {
      const rx = (Math.random() - 0.5) * 76;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 96;
      const idx = i * 6;
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      positions[idx + 3] = rx - 0.14;
      positions[idx + 4] = ry - 0.95;
      positions[idx + 5] = rz - 0.1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#93c5fd',
      transparent: true,
      opacity: 0.42,
    });
    const rainLines = new THREE.LineSegments(geo, mat);
    scene.add(rainLines);

    return {
      rainLines,
      update: (dt: number) => {
        const attr = geo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const fall = 26 * dt;
        const drift = 2.8 * dt;
        for (let i = 0; i < dropCount; i++) {
          const idx = i * 6;
          arr[idx] -= drift;
          arr[idx + 1] -= fall;
          arr[idx + 3] -= drift;
          arr[idx + 4] -= fall;
          if (arr[idx + 4] < 0) {
            const nx = (Math.random() - 0.5) * 76;
            const ny = 24 + Math.random() * 6;
            const nz = (Math.random() - 0.5) * 96;
            arr[idx] = nx;
            arr[idx + 1] = ny;
            arr[idx + 2] = nz;
            arr[idx + 3] = nx - 0.14;
            arr[idx + 4] = ny - 0.95;
            arr[idx + 5] = nz - 0.1;
          }
        }
        attr.needsUpdate = true;
      },
    };
  }

  scene.background = new THREE.Color('#0c1b2e');
  scene.fog = new THREE.Fog('#0c1b2e', 75, 220);
  return { rainLines: null, update: () => {} };
}

export function animateStadiumEnvironment(
  stadium: THREE.Group,
  elapsed: number,
  excited = false
): void {
  const flags = stadium.userData.cornerFlags as THREE.Mesh[] | undefined;
  if (flags) {
    for (let i = 0; i < flags.length; i++) {
      flags[i].rotation.y = Math.sin(elapsed * 4.5 + i) * 0.25;
    }
  }
  const crowdGroup = stadium.userData.crowdGroup as THREE.Group | undefined;
  if (crowdGroup) {
    crowdGroup.position.y = excited
      ? Math.abs(Math.sin(elapsed * 9.5)) * 0.32
      : Math.sin(elapsed * 2.2) * 0.035;
  }
}

export function createLuxuryCarModel(
  paintHex: string,
  customAccent: 'none' | 'stripes' | 'spoiler' = 'none'
): THREE.Group {
  const car = new THREE.Group();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.85,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.9,
    roughness: 0.1,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.2, metalness: 0.95 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#fde047',
    emissiveIntensity: 1.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 1.2,
  });

  // Lower chassis
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.56, 4.4), paintMat);
  body.position.y = 0.54;
  body.castShadow = true;
  car.add(body);

  // Hood slope
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.22, 1.35), paintMat);
  hood.position.set(0, 0.78, 1.35);
  hood.rotation.x = 0.08;
  car.add(hood);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.48, 2.0), glassMat);
  cabin.position.set(0, 1.0, -0.15);
  cabin.castShadow = true;
  car.add(cabin);

  // Racing Stripes Customization
  if (customAccent === 'stripes') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.25,
      metalness: 0.3,
    });
    [-0.24, 0.24].forEach((sx) => {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 1.38), stripeMat);
      hoodStripe.position.set(sx, 0.88, 1.35);
      hoodStripe.rotation.x = 0.08;
      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 2.02), stripeMat);
      roofStripe.position.set(sx, 1.25, -0.15);
      car.add(hoodStripe, roofStripe);
    });
  }

  // Rear Spoiler (standard lip or tall GT carbon wing)
  if (customAccent === 'spoiler') {
    const carbonMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.28, metalness: 0.7 });
    const pylonL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.2), carbonMat);
    pylonL.position.set(-0.62, 0.96, -2.02);
    const pylonR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.2), carbonMat);
    pylonR.position.set(0.62, 0.96, -2.02);
    const gtWing = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.09, 0.42), carbonMat);
    gtWing.position.set(0, 1.15, -2.05);
    car.add(pylonL, pylonR, gtWing);
  } else {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.34), paintMat);
    spoiler.position.set(0, 0.96, -2.02);
    car.add(spoiler);
  }

  // Roof cap & side mirrors
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 1.35), paintMat);
  roofCap.position.set(0, 1.24, -0.2);
  car.add(roofCap);
  [-1.08, 1.08].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.22), paintMat);
    mirror.position.set(mx, 0.86, 0.45);
    car.add(mirror);
  });

  // Headlights & Taillights
  [-0.72, 0.72].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), lightMat);
    hl.position.set(x, 0.6, 2.21);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), tailMat);
    tl.position.set(x, 0.64, -2.21);
    car.add(hl, tl);
  });

  // 4 Multi-part Wheels with Steer & Spin Pivots + Spokes
  const wheelPositions: [number, number, number, boolean][] = [
    [-1.02, 0.34, 1.35, true],
    [1.02, 0.34, 1.35, true],
    [-1.02, 0.34, -1.35, false],
    [1.02, 0.34, -1.35, false],
  ];
  const wheelRig: Array<{ steerPivot: THREE.Group; spinPivot: THREE.Group; isFront: boolean }> = [];
  wheelPositions.forEach(([wx, wy, wz, isFront]) => {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, wy, wz);
    const spinPivot = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 14), rimMat);
    rim.rotation.z = Math.PI / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.38), tireMat);
    spinPivot.add(tire, rim, spoke);
    steerPivot.add(spinPivot);
    car.add(steerPivot);
    wheelRig.push({ steerPivot, spinPivot, isFront });
  });
  car.userData.wheels = wheelRig;
  car.userData.headlightMat = lightMat;

  return car;
}
