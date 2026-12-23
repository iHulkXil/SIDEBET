import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AssetManager, CharacterRigInstance } from '@/games/penalty/assets/AssetManager';
import type { CharacterAnimState, CharacterProfile, TeamConfig } from '@/games/penalty/types';
import { Loader2, RotateCw } from 'lucide-react';

interface PenaltyGlbPreviewProps {
  assets: AssetManager;
  profile: CharacterProfile;
  team: TeamConfig;
  flipFacing?: boolean;
  onToggleFlip?: () => void;
}

const PREVIEW_ANIMS: Array<{ state: CharacterAnimState; label: string; loop: boolean }> = [
  { state: 'idle', label: 'Idle', loop: true },
  { state: 'run', label: 'Run', loop: true },
  { state: 'kick', label: 'Kick', loop: true },
  { state: 'celebrate', label: 'Celebrate', loop: true },
  { state: 'diveLeft', label: 'Dive', loop: true },
];

export function PenaltyGlbPreview({
  assets,
  profile,
  team,
  flipFacing,
  onToggleFlip,
}: PenaltyGlbPreviewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<CharacterRigInstance | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const animStateRef = useRef<CharacterAnimState>('idle');
  const [activeAnim, setActiveAnim] = useState<CharacterAnimState>('idle');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // One-time Three.js studio preview renderer
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setLoadError('WebGL is unavailable on this browser.');
      setLoading(false);
      return;
    }

    const width = Math.max(200, container.clientWidth);
    const height = Math.max(220, container.clientHeight);
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070F17');
    scene.fog = new THREE.FogExp2('#070F17', 0.08);
    sceneRef.current = scene;

    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envTarget = pmrem.fromScene(envScene, 0.04);
      scene.environment = envTarget.texture;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      scene.environment = null;
    }

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 1.38, 4.15);
    camera.lookAt(0, 0.92, 0);

    // Warm key + cool stadium rim + emerald pitch bounce
    const hemi = new THREE.HemisphereLight('#9CC5FF', '#124028', 0.85);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFFDF8', 2.4);
    key.position.set(3.2, 5.2, 4.0);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#38BDF8', 1.35);
    rim.position.set(-3.5, 2.8, -3.2);
    scene.add(rim);

    // Turf pedestal disc
    const discGeo = new THREE.CylinderGeometry(1.38, 1.48, 0.12, 40);
    const discMat = new THREE.MeshStandardMaterial({
      color: '#14532D',
      roughness: 0.86,
      metalness: 0.04,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.06;
    disc.receiveShadow = true;
    scene.add(disc);

    const ringGeo = new THREE.RingGeometry(1.34, 1.42, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#22C55E',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.008;
    scene.add(ring);

    // ResizeObserver keeps preview crisp across breakpoints
    const resizeObs = new ResizeObserver(() => {
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(180, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    let disposed = false;
    let rafId = 0;
    let swTimeout = 0;
    let lastTime = performance.now();
    let spinAngle = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            swTimeout = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            swTimeout = window.setTimeout(cb, 80);
          }
        };
        swTimeout = window.setTimeout(poll, 5);
      } else {
        swTimeout = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (rigRef.current) {
        rigRef.current.update(dt);
        // Gentle showcase turntable rotation around character
        spinAngle += dt * 0.42;
        rigRef.current.root.rotation.y = Math.sin(spinAngle) * 0.55;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else rafId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (swTimeout) window.clearTimeout(swTimeout);
      resizeObs.disconnect();
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      discGeo.dispose();
      discMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      if (envTarget) envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // Load selected GLB model & apply kit colors
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
      rigRef.current = null;
    }

    const effectiveProfile: CharacterProfile =
      profile.source.type === 'gltf' && flipFacing
        ? {
            ...profile,
            source: {
              ...profile.source,
              forwardOffset: (profile.source.forwardOffset ?? 0) + Math.PI,
            },
          }
        : profile;

    void assets
      .createCharacterRig({
        profile: effectiveProfile,
        team,
        role: 'striker',
        facingZ: 1,
      })
      .then((nextRig) => {
        if (cancelled) {
          nextRig.dispose();
          return;
        }
        rigRef.current = nextRig;
        scene.add(nextRig.root);
        nextRig.play(animStateRef.current, { loop: true, fade: 0.08 });
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Could not load this GLB model.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // Intentionally keyed by model source & flip toggle; team color changes tint in-place below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    assets,
    profile.id,
    profile.source.type,
    profile.source.type === 'gltf' ? profile.source.url : '',
    flipFacing,
  ]);

  // Live kit re-tint without reloading the GLB
  useEffect(() => {
    rigRef.current?.setKitColors(
      team.primaryColor,
      team.secondaryColor,
      team.socksColor,
      profile.gloveColor,
    );
  }, [team.primaryColor, team.secondaryColor, team.socksColor, profile.gloveColor]);

  const handleSelectAnim = (state: CharacterAnimState, loop: boolean) => {
    animStateRef.current = state;
    setActiveAnim(state);
    rigRef.current?.play(state, { loop, fade: 0.14 });
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#070F17]">
      <div ref={mountRef} className="h-[250px] sm:h-[280px] w-full" />

      {/* Loading / error indicator */}
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#070F17]/75">
          <div className="flex items-center gap-2 text-xs font-mono text-[#4ADE80]">
            <Loader2 size={15} className="animate-spin" />
            <span>Loading {profile.name}…</span>
          </div>
        </div>
      )}
      {loadError && !loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#070F17]/85 p-4 text-center text-xs text-rose-300">
          {loadError}
        </div>
      )}

      {/* Minimal top overlay */}
      <div className="pointer-events-none absolute inset-x-3 top-2.5 flex items-center justify-between gap-2">
        <div className="rounded-lg bg-[#050A10]/90 px-2.5 py-1 text-[11px] font-bold text-white border border-white/10">
          {profile.name}
          <span className="ml-1.5 font-mono text-[10px] font-semibold text-[#4ADE80]">
            {team.shortName}
          </span>
        </div>
        {onToggleFlip && (
          <button
            type="button"
            onClick={onToggleFlip}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#050A10]/90 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-[#22C55E]"
            title="Flip model facing direction if custom GLB faces backwards"
          >
            <RotateCw size={11} />
            <span>Flip</span>
          </button>
        )}
      </div>

      {/* Bottom animation preview strip */}
      <div className="absolute inset-x-2 bottom-2 flex items-center justify-center gap-1">
        {PREVIEW_ANIMS.map((a) => (
          <button
            key={a.state}
            type="button"
            onClick={() => handleSelectAnim(a.state, a.loop)}
            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition-colors ${
              activeAnim === a.state
                ? 'bg-[#22C55E] text-black'
                : 'bg-[#050A10]/90 text-slate-300 border border-white/10 hover:border-white/25'
            }`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}
