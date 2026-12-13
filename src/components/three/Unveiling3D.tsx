import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CareerState } from '../../types/career';
import { getClubById } from '../../engine/careerLogic';
import {
  animatePlayerRig,
  createPlayerModel,
  createSoccerBall,
  createStadiumEnvironment,
} from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';
import { soundFX } from '../../utils/audio';

interface Unveiling3DProps {
  career: CareerState;
  clubId: string;
  onComplete: () => void;
}

export default function Unveiling3D({ career, clubId, onComplete }: Unveiling3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const club = getClubById(clubId);
  const [quote, setQuote] = useState(
    `مرحباً بجماهير ${club.name}! أنا فخور بارتداء القميص رقم ${career.contract.jerseyNumber} والقتال من أجل البطولات.`
  );
  const celebrateRef = useRef(true);
  const camPresetRef = useRef<'stage' | 'crowd' | 'hero'>('hero');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060c17');
    scene.fog = new THREE.FogExp2('#060c17', 0.008);
    setupEnvironment(scene);

    const initAspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 600);
    const camera = new THREE.PerspectiveCamera(
      initAspect < 1 ? 60 : 48,
      initAspect,
      0.1,
      260
    );
    camera.position.set(0, 3.8, 11);

    const hemi = new THREE.HemisphereLight('#c7d2fe', '#0f172a', 0.85);
    scene.add(hemi);

    const spotKey = new THREE.SpotLight('#fffbeb', 4.5, 50, Math.PI / 5, 0.4, 1.2);
    spotKey.position.set(4, 12, 8);
    spotKey.castShadow = !isSoftwareGl;
    scene.add(spotKey);

    const rim = new THREE.DirectionalLight(club.primaryColor, 1.8);
    rim.position.set(-6, 6, -6);
    scene.add(rim);

    const stadium = createStadiumEnvironment({
      pitchWidth: 50,
      pitchLength: 78,
      homeColor: club.primaryColor,
      awayColor: club.secondaryColor,
      maxAniso,
      crowdCount: 480,
    });
    scene.add(stadium);

    // Stage Podium
    const stageGroup = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.8, 0.85, 32),
      new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.7, roughness: 0.25 })
    );
    base.position.y = 0.425;
    base.receiveShadow = true;
    stageGroup.add(base);

    const trimRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.22, 0.09, 10, 48),
      new THREE.MeshStandardMaterial({
        color: club.primaryColor,
        emissive: club.primaryColor,
        emissiveIntensity: 0.9,
      })
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.86;
    stageGroup.add(trimRing);

    // Welcome LED Arch Billboard behind player
    const billCanvas = document.createElement('canvas');
    billCanvas.width = 768;
    billCanvas.height = 256;
    const ctx = billCanvas.getContext('2d')!;
    ctx.fillStyle = '#070e1a';
    ctx.fillRect(0, 0, 768, 256);
    ctx.strokeStyle = club.primaryColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 752, 240);
    ctx.fillStyle = club.primaryColor;
    ctx.font = 'bold 34px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`أهلاً بالنجم الجديد في ${club.name}`, 384, 76);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px Cairo, sans-serif';
    ctx.fillText(career.profile.fullName, 384, 152);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(`#${career.contract.jerseyNumber}`, 384, 214);

    const billTex = new THREE.CanvasTexture(billCanvas);
    billTex.colorSpace = THREE.SRGBColorSpace;
    billTex.anisotropy = maxAniso;
    const billboard = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 2.9, 0.3),
      new THREE.MeshStandardMaterial({
        map: billTex,
        emissive: '#ffffff',
        emissiveMap: billTex,
        emissiveIntensity: 0.55,
      })
    );
    billboard.position.set(0, 2.6, -3.5);
    stageGroup.add(billboard);

    scene.add(stageGroup);

    // Player on Stage
    const playerRig = createPlayerModel({
      appearance: career.profile.appearance,
      primaryColor: club.primaryColor,
      secondaryColor: club.secondaryColor,
      jerseyNumber: career.contract.jerseyNumber,
      heightCm: career.profile.heightCm,
      maxAniso,
    });
    playerRig.root.position.set(0, 0.85, 0.2);
    scene.add(playerRig.root);

    const ball = createSoccerBall(maxAniso);
    ball.position.set(1.1, 1.09, 0.9);
    scene.add(ball);

    // Confetti & Fireworks InstancedMesh
    const confCount = 160;
    const confGeo = new THREE.BoxGeometry(0.16, 0.16, 0.04);
    const confMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 });
    const confetti = new THREE.InstancedMesh(confGeo, confMat, confCount);
    const confData = Array.from({ length: confCount }, () => ({
      x: (Math.random() - 0.5) * 16,
      y: 2 + Math.random() * 10,
      z: (Math.random() - 0.5) * 14,
      vy: 1.2 + Math.random() * 2.2,
      rot: Math.random() * Math.PI,
    }));
    const c1 = new THREE.Color(club.primaryColor);
    const c2 = new THREE.Color('#facc15');
    const c3 = new THREE.Color('#ffffff');
    for (let i = 0; i < confCount; i++) {
      confetti.setColorAt(i, i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3);
    }
    if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;
    confetti.frustumCulled = false;
    scene.add(confetti);

    const dummy = new THREE.Object3D();

    const onResize = () => {
      if (!container) return;
      const aspect = (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 600);
      camera.aspect = aspect;
      camera.fov = aspect < 1 ? 60 : 48;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth || 1000, container.clientHeight || 600);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) renderer.compile(scene, camera);
    soundFX.playGoalCheer();

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.055);
      const elapsed = clock.elapsedTime;

      animatePlayerRig(playerRig, 0, elapsed, 0, celebrateRef.current);
      playerRig.root.rotation.y = Math.sin(elapsed * 0.65) * 0.45;
      ball.rotation.y += dt * 1.4;

      // Confetti rain
      for (let i = 0; i < confCount; i++) {
        const p = confData[i];
        p.y -= p.vy * dt;
        p.rot += dt * 3;
        if (p.y < 0.2) p.y = 10 + Math.random() * 4;
        dummy.position.set(p.x + Math.sin(elapsed + i) * 0.3, p.y, p.z);
        dummy.rotation.set(p.rot, p.rot * 0.7, 0);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      }
      confetti.instanceMatrix.needsUpdate = true;

      // Camera choreography
      const preset = camPresetRef.current;
      const tx = preset === 'hero' ? Math.sin(elapsed * 0.35) * 2.5 : preset === 'crowd' ? 8 : 0;
      const ty = preset === 'hero' ? 2.7 : preset === 'crowd' ? 6.5 : 3.2;
      const tz = preset === 'hero' ? 6.4 : preset === 'crowd' ? 14 : 9.2;

      camera.position.x = THREE.MathUtils.damp(camera.position.x, tx, 3, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, ty, 3, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, tz, 3, dt);
      camera.lookAt(0, 1.9, -0.5);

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
  }, [career, club]);

  return (
    <div className="relative w-full h-screen bg-[#060c17] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Top Ceremonial Header */}
      <div className="absolute top-4 inset-x-4 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto bg-[#0b1320]/90 border border-amber-500/40 rounded-xl px-5 py-3">
          <div className="text-xs text-amber-400 font-semibold">حفل التقديم الرسمي في {club.stadiumName}</div>
          <div className="text-xl font-extrabold text-white mt-0.5">
            {club.name} يقدم نجمه الجديد {career.profile.fullName}
          </div>
          <div className="text-xs text-slate-300 mt-1">
            الحضور الجماهيري: {club.stadiumCapacity.toLocaleString()} متفرج · القميص رقم #{career.contract.jerseyNumber}
          </div>
        </div>
      </div>

      {/* Bottom Interactive Ceremony Dock */}
      <div className="absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 w-[min(880px,94vw)] bg-[#0b1320]/92 border border-slate-700 rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="text-sm text-slate-100 bg-slate-900/90 border border-slate-800 rounded-lg px-4 py-2.5">
          <span className="text-emerald-400 font-bold">تصريح اللاعب: </span>
          &ldquo;{quote}&rdquo;
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                celebrateRef.current = true;
                soundFX.playGoalCheer();
                setQuote(`شكراً لهذا الاستقبال التاريخي في ${club.stadiumName}! سأبذل كل ما لدي لإسعادكم.`);
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              تحية الجماهير
            </button>
            <button
              onClick={() => {
                soundFX.playCameraShutter();
                camPresetRef.current = camPresetRef.current === 'hero' ? 'crowd' : 'hero';
                setQuote(`انضمامي إلى ${club.name} خطوة حلمت بها طويلاً، وأتطلع لتحقيق الألقاب هنا.`);
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              التقاط الصور وتغيير الزاوية
            </button>
          </div>
          <button
            onClick={onComplete}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm"
          >
            بدء مشوارك مع {club.shortName}
          </button>
        </div>
      </div>
    </div>
  );
}
