import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PlayerAppearance } from '../../types/career';
import { createPlayerModel, PlayerRig } from '../../three/models';
import { createStudioRenderer } from '../../three/rendererSetup';

interface PlayerPreview3DProps {
  appearance: PlayerAppearance;
  primaryColor: string;
  secondaryColor: string;
  jerseyNumber: number;
  heightCm: number;
}

export default function PlayerPreview3D({
  appearance,
  primaryColor,
  secondaryColor,
  jerseyNumber,
  heightCm,
}: PlayerPreview3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [camPreset, setCamPreset] = useState<'full' | 'face' | 'back'>('full');
  const propsRef = useRef({ appearance, primaryColor, secondaryColor, jerseyNumber, heightCm });
  propsRef.current = { appearance, primaryColor, secondaryColor, jerseyNumber, heightCm };

  const rebuildRef = useRef<(() => void) | null>(null);
  const presetTriggerRef = useRef<((p: 'full' | 'face' | 'back') => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const { renderer, isSoftwareGl, setupEnvironment, afterDraw } = createStudioRenderer(container);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1320');
    scene.fog = new THREE.FogExp2('#0b1320', 0.045);
    setupEnvironment(scene);

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 500) / (container.clientHeight || 500),
      0.1,
      60
    );
    camera.position.set(0, 1.55, 3.85);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.0, 0);
    controls.enablePan = false;
    controls.minDistance = 1.6;
    controls.maxDistance = 6.2;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.update();

    const hemi = new THREE.HemisphereLight('#bae6fd', '#0f172a', 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    keyLight.position.set(3.5, 5.5, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -2.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#34d399', 1.15);
    rimLight.position.set(-3.5, 3.2, -3.5);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 48),
      new THREE.MeshStandardMaterial({ color: '#0e1726', roughness: 0.75, metalness: 0.15 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.14;
    floor.receiveShadow = true;
    scene.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.18, 0.14, 36),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 })
    );
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ringGlow = new THREE.Mesh(
      new THREE.RingGeometry(1.02, 1.07, 48),
      new THREE.MeshBasicMaterial({ color: '#10b981', side: THREE.DoubleSide })
    );
    ringGlow.rotation.x = -Math.PI / 2;
    ringGlow.position.y = 0.004;
    scene.add(ringGlow);

    let playerRig: PlayerRig | null = null;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const buildCharacter = () => {
      if (playerRig) {
        scene.remove(playerRig.root);
      }
      const p = propsRef.current;
      playerRig = createPlayerModel({
        appearance: p.appearance,
        primaryColor: p.primaryColor,
        secondaryColor: p.secondaryColor,
        jerseyNumber: p.jerseyNumber,
        heightCm: p.heightCm,
        maxAniso,
      });
      scene.add(playerRig.root);
    };

    buildCharacter();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) {
          frameId = afterDraw(done);
        } else {
          done();
        }
      });
    };

    rebuildRef.current = () => {
      buildCharacter();
      requestRender();
    };

    presetTriggerRef.current = (preset: 'full' | 'face' | 'back') => {
      if (preset === 'full') {
        camera.position.set(0, 1.55, 3.85);
        controls.target.set(0, 1.0, 0);
      } else if (preset === 'face') {
        camera.position.set(0.35, 1.85, 1.85);
        controls.target.set(0, 1.72, 0);
      } else {
        camera.position.set(0, 1.55, -3.55);
        controls.target.set(0, 1.15, 0);
      }
      controls.update();
      requestRender();
    };

    const onControlChange = () => requestRender();
    controls.addEventListener('change', onControlChange);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 500;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    rebuildRef.current?.();
  }, [appearance, primaryColor, secondaryColor, jerseyNumber, heightCm]);

  return (
    <div className="relative w-full h-full min-h-[360px] rounded-xl overflow-hidden border border-slate-800 bg-[#0b1320]">
      <div ref={mountRef} className="w-full h-full" />
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-[#080d14]/90 border border-slate-800 rounded-xl p-1">
        {(
          [
            { id: 'full', label: 'الجسم الكامل' },
            { id: 'face', label: 'الوجه والشعر' },
            { id: 'back', label: 'الظهر والرقم' },
          ] as const
        ).map((v) => (
          <button
            type="button"
            key={v.id}
            onClick={() => {
              setCamPreset(v.id);
              presetTriggerRef.current?.(v.id);
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              camPreset === v.id ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}
