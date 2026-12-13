import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Club, PlayerAppearance } from '../../types/career';
import { createPlayerModel } from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';

interface Negotiation3DProps {
  club: Club;
  playerAppearance: PlayerAppearance;
  playerName: string;
  jerseyNumber: number;
  presidentMood: 'neutral' | 'happy' | 'annoyed' | 'deal' | 'walkout';
  cameraFocus: 'meeting' | 'president' | 'contract';
}

function createSeatedExecutive(suitColor: string, tieColor: string, skinTone: string, hairColor: string): THREE.Group {
  const exec = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.6 });
  const suitMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.55, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
  const tieMat = new THREE.MeshStandardMaterial({ color: tieColor, roughness: 0.4, metalness: 0.15 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 });

  // Torso jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.28), suitMat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  exec.add(torso);

  // Shirt V & Tie
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.29), shirtMat);
  shirt.position.set(0, 1.13, 0.01);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.3), tieMat);
  tie.position.set(0, 1.1, 0.015);
  exec.add(shirt, tie);

  // Seated lap/thighs
  const lap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.2, 0.48), suitMat);
  lap.position.set(0, 0.68, 0.18);
  exec.add(lap);

  // Arms resting on desk
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.48), suitMat);
  armL.position.set(-0.32, 0.92, 0.2);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.48), suitMat);
  armR.position.set(0.32, 0.92, 0.2);
  exec.add(armL, armR);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 16), skinMat);
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
    hairMat
  );
  hair.position.y = 0.015;
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMat);
  eyeL.position.set(-0.055, 0.02, 0.145);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMat);
  eyeR.position.set(0.055, 0.02, 0.145);
  headGroup.add(head, hair, eyeL, eyeR);
  headGroup.name = 'execHead';
  exec.add(headGroup);

  return exec;
}

export default function Negotiation3D({
  club,
  playerAppearance,
  playerName,
  jerseyNumber,
  presidentMood,
  cameraFocus,
}: Negotiation3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const moodRef = useRef(presidentMood);
  const focusRef = useRef(cameraFocus);
  moodRef.current = presidentMood;
  focusRef.current = cameraFocus;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a101a');
    scene.fog = new THREE.Fog('#0a101a', 10, 28);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 900) / Math.max(1, container.clientHeight || 420);
    const camera = new THREE.PerspectiveCamera(
      initAspect < 1 ? 58 : 46,
      initAspect,
      0.1,
      60
    );
    camera.position.set(2.4, 2.35, 3.8);

    const hemi = new THREE.HemisphereLight('#fde68a', '#0f172a', 0.8);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff3d6', 1.85);
    keyLight.position.set(3.5, 5.5, 4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const clubAccent = new THREE.PointLight(club.primaryColor, 10, 12, 1.5);
    clubAccent.position.set(0, 2.9, -2.5);
    scene.add(clubAccent);

    // Executive Office Floor & Walls
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshStandardMaterial({ color: '#2b1f17', roughness: 0.45, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.03, 4.4),
      new THREE.MeshStandardMaterial({ color: '#142033', roughness: 0.9 })
    );
    rug.position.set(0, 0.015, 0.2);
    rug.receiveShadow = true;
    scene.add(rug);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#171f2e', roughness: 0.78 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 4.8, 0.25), wallMat);
    backWall.position.set(0, 2.4, -3.2);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.8, 12), wallMat);
    leftWall.position.set(-5.2, 2.4, 0);
    scene.add(backWall, leftWall);

    // Club Emblem Crest Board on Back Wall
    const crestCanvas = document.createElement('canvas');
    crestCanvas.width = 512;
    crestCanvas.height = 256;
    const ctx = crestCanvas.getContext('2d')!;
    ctx.fillStyle = '#0c1422';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = club.primaryColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = club.primaryColor;
    ctx.font = 'bold 42px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(club.name, 256, 105);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 26px Cairo, sans-serif';
    ctx.fillText(`مكتب رئيس النادي · ${club.stadiumName}`, 256, 165);

    const crestTex = new THREE.CanvasTexture(crestCanvas);
    crestTex.colorSpace = THREE.SRGBColorSpace;
    crestTex.anisotropy = maxAniso;
    const crestSign = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.5, 0.08),
      new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.4 })
    );
    crestSign.position.set(0, 2.45, -3.02);
    scene.add(crestSign);

    // Executive Walnut Desk
    const deskGroup = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: '#4a2c18', roughness: 0.35, metalness: 0.1 });
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.12, 1.35), woodMat);
    deskTop.position.y = 0.82;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    const deskFront = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.78, 0.12), woodMat);
    deskFront.position.set(0, 0.39, 0.56);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 1.2), woodMat);
    legL.position.set(-1.42, 0.39, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 1.2), woodMat);
    legR.position.set(1.42, 0.39, 0);
    deskGroup.add(deskTop, deskFront, legL, legR);

    // Contract Papers & Gold Pen on Desk
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.02, 0.62),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 })
    );
    paper.position.set(0.1, 0.89, 0.18);
    paper.rotation.y = 0.12;
    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.9, roughness: 0.2 })
    );
    pen.rotation.z = Math.PI / 2;
    pen.rotation.y = 0.4;
    pen.position.set(0.42, 0.9, 0.24);

    // Miniature Trophy on Desk
    const miniCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.06, 0.32, 14),
      new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.92, roughness: 0.18 })
    );
    miniCup.position.set(-1.05, 1.04, -0.25);

    // Warm Desk Lamp
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.8, roughness: 0.2 })
    );
    lampBase.position.set(1.12, 0.91, -0.35);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#065f46', emissiveIntensity: 0.6 })
    );
    lampShade.position.set(1.12, 1.22, -0.35);

    deskGroup.add(paper, pen, miniCup, lampBase, lampShade);
    deskGroup.position.set(0, 0, -0.8);
    scene.add(deskGroup);

    // President Leather High-Back Chair + Club President
    const chairMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 });
    const presChairBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.15, 0.14), chairMat);
    presChairBack.position.set(0, 1.02, -1.9);
    scene.add(presChairBack);

    const president = createSeatedExecutive('#0f172a', club.primaryColor, '#d9a47c', '#475569');
    president.position.set(0, 0, -1.62);
    scene.add(president);
    const presHead = president.getObjectByName('execHead');

    // Player & Agent seated on the opposite side of the desk facing the President
    const playerRig = createPlayerModel({
      appearance: playerAppearance,
      primaryColor: '#1e293b',
      secondaryColor: '#0f172a',
      jerseyNumber,
      maxAniso,
    });
    playerRig.root.position.set(-0.62, 0, 0.62);
    playerRig.root.rotation.y = Math.PI - 0.22;
    scene.add(playerRig.root);

    const agent = createSeatedExecutive('#1e293b', '#10b981', '#bc8157', '#18181b');
    agent.position.set(0.75, 0, 0.68);
    agent.rotation.y = Math.PI + 0.24;
    scene.add(agent);

    const onResize = () => {
      if (!container) return;
      const aspect = (container.clientWidth || 900) / Math.max(1, container.clientHeight || 420);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 58 : 46;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 900, container.clientHeight || 420);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.055);
      const elapsed = clock.elapsedTime;

      // Animate President reaction based on mood
      if (presHead) {
        const mood = moodRef.current;
        if (mood === 'happy' || mood === 'deal') {
          presHead.rotation.x = Math.sin(elapsed * 5) * 0.12;
          presHead.rotation.y = Math.sin(elapsed * 1.2) * 0.08;
        } else if (mood === 'annoyed' || mood === 'walkout') {
          presHead.rotation.y = Math.sin(elapsed * 6) * 0.22;
          presHead.rotation.x = -0.05;
        } else {
          presHead.rotation.y = Math.sin(elapsed * 0.8) * 0.1;
          presHead.rotation.x = Math.sin(elapsed * 1.5) * 0.03;
        }
      }

      // Camera smooth framing
      const focus = focusRef.current;
      let tx = 2.1;
      let ty = 2.05;
      let tz = 2.95;
      let lx = 0;
      let ly = 1.15;
      let lz = -0.7;

      if (focus === 'president') {
        tx = 0.65;
        ty = 1.65;
        tz = 0.95;
        lx = 0;
        ly = 1.35;
        lz = -1.6;
      } else if (focus === 'contract') {
        tx = 0.35;
        ty = 1.75;
        tz = 0.85;
        lx = 0.1;
        ly = 0.88;
        lz = -0.65;
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, tx, 4, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, ty, 4, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, tz, 4, dt);
      camera.lookAt(lx, ly, lz);

      renderer.render(scene, camera);
      if (isSoftwareGl) frameId = afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, [club, playerAppearance, playerName, jerseyNumber]);

  return (
    <div className="relative w-full h-[220px] sm:h-[340px] rounded-2xl overflow-hidden border border-slate-800 bg-[#0a101a]">
      <div ref={mountRef} className="w-full h-full" />
      <div className="pointer-events-none absolute top-3 right-3 px-3 py-1 rounded bg-[#080d14]/85 border border-slate-700 text-[11px] text-amber-300 font-semibold">
        مكتب رئيس {club.name} — بث مباشر 3D
      </div>
    </div>
  );
}
