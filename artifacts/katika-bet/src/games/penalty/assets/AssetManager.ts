/**
 * Broadcast PBR AssetManager for SIDEBET Champions Penalty Shootout
 * Provides procedural PBR turf (albedo + normal + roughness), UEFA-style paneled match ball
 * textures + seam bump maps, woven square-mesh goal nets, scrolling LED perimeter boards,
 * PBR rigged GLTF characters with sculpted keeper gloves, and broadcast Web Audio stadium SFX.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DEFAULT_ASSET_MANIFEST } from './AssetManifest';
import type {
  AssetManifest,
  BallTheme,
  CharacterAnimState,
  CharacterProfile,
  SoundEffectKey,
  StadiumTheme,
  TeamConfig,
} from '../types';

export interface CharacterRigInstance {
  root: THREE.Group;
  play: (state: CharacterAnimState, options?: { loop?: boolean; timeScale?: number; fade?: number }) => void;
  getDuration: (state: CharacterAnimState) => number;
  update: (deltaTime: number) => void;
  setKitColors: (primary: string, secondary: string, socks: string, gloveColor?: string) => void;
  dispose: () => void;
}

export interface PbrTurfTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PbrBallTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export class AssetManager {
  private manifest: AssetManifest;
  private gltfLoader = new GLTFLoader();
  private textureLoader = new THREE.TextureLoader();

  private gltfCache = new Map<string, Promise<GLTF>>();
  private textureCache = new Map<string, THREE.Texture>();
  private flagTextureCache = new Map<string, THREE.Texture>();
  private audioContext: AudioContext | null = null;
  private audioBufferCache = new Map<string, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private maxAnisotropy = 4;

  public soundEnabled = true;

  constructor(manifest: AssetManifest = DEFAULT_ASSET_MANIFEST) {
    this.manifest = manifest;
  }

  setMaxAnisotropy(value: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(16, value));
    this.textureCache.forEach((tex) => {
      tex.anisotropy = this.maxAnisotropy;
    });
  }

  getManifest(): AssetManifest {
    return this.manifest;
  }

  updateManifest(partial: Partial<AssetManifest>): void {
    const nextAudio = { ...this.manifest.audioUrls, ...(partial.audioUrls ?? {}) };
    this.manifest = {
      ...this.manifest,
      ...partial,
      teams: partial.teams ?? this.manifest.teams,
      characters: partial.characters ?? this.manifest.characters,
      stadiums: partial.stadiums ?? this.manifest.stadiums,
      balls: partial.balls ?? this.manifest.balls,
      audioUrls: nextAudio,
    };
    if (partial.audioUrls) {
      for (const [key, url] of Object.entries(partial.audioUrls)) {
        const sfxKey = key as SoundEffectKey;
        this.audioBufferCache.delete(sfxKey);
        if (url && url.trim().length > 0) {
          void this.loadAudio(sfxKey, url.trim());
        }
      }
    }
  }

  upsertCharacter(profile: CharacterProfile): void {
    const idx = this.manifest.characters.findIndex((c) => c.id === profile.id);
    if (idx >= 0) {
      this.manifest.characters[idx] = profile;
    } else {
      this.manifest.characters = [...this.manifest.characters, profile];
    }
    if (profile.source.type === 'gltf') {
      void this.loadGLTF(profile.source.url).catch(() => {});
    } else if (profile.source.type === 'spritesheet') {
      void this.loadTexture(profile.source.url).catch(() => {});
    }
  }

  getTeam(code: string): TeamConfig {
    return this.manifest.teams.find((t) => t.code === code) ?? this.manifest.teams[0];
  }

  getCharacter(id: string): CharacterProfile {
    return this.manifest.characters.find((c) => c.id === id) ?? this.manifest.characters[0];
  }

  getStadium(id: string): StadiumTheme {
    return this.manifest.stadiums.find((s) => s.id === id) ?? this.manifest.stadiums[0];
  }

  getBallTheme(id: string): BallTheme {
    return this.manifest.balls.find((b) => b.id === id) ?? this.manifest.balls[0];
  }

  async preloadCoreAssets(): Promise<void> {
    const gltfUrls = new Set<string>();
    for (const ch of this.manifest.characters) {
      if (ch.source.type === 'gltf') gltfUrls.add(ch.source.url);
    }
    await Promise.allSettled([
      ...Array.from(gltfUrls).map((url) => this.loadGLTF(url)),
      ...Object.entries(this.manifest.audioUrls).map(([key, url]) =>
        url ? this.loadAudio(key as SoundEffectKey, url) : Promise.resolve(),
      ),
    ]);
  }

  loadGLTF(url: string): Promise<GLTF> {
    const cached = this.gltfCache.get(url);
    if (cached) return cached;
    const promise = new Promise<GLTF>((resolve, reject) => {
      this.gltfLoader.load(
        url,
        resolve,
        undefined,
        (err) => {
          this.gltfCache.delete(url);
          reject(err);
        },
      );
    });
    this.gltfCache.set(url, promise);
    return promise;
  }

  private async loadMixamoSourceClips(): Promise<{
    clips: THREE.AnimationClip[];
    sourceHipsY: number;
  } | null> {
    try {
      const refGltf = await this.loadGLTF('/models/footballer-animated.glb');
      const refHips = refGltf.scene.getObjectByName('mixamorig5:Hips');
      const sourceHipsY = refHips && refHips.position.y > 0.001 ? refHips.position.y : 0.928;
      return { clips: refGltf.animations ?? [], sourceHipsY };
    } catch {
      return null;
    }
  }

  private retargetClipsForRig(
    targetRoot: THREE.Object3D,
    sourceClips: THREE.AnimationClip[],
    sourceHipsY: number,
  ): THREE.AnimationClip[] {
    const nodeNames = new Set<string>();
    let targetPrefix = 'mixamorig:';
    let targetHips: THREE.Object3D | null = null;
    targetRoot.traverse((obj) => {
      if (obj.name) {
        nodeNames.add(obj.name);
        const match = obj.name.match(/^(mixamorig\d*:)Hips$/i);
        if (match) {
          targetPrefix = match[1];
          targetHips = obj;
        }
      }
    });
    if (!targetHips) {
      const bareHips = targetRoot.getObjectByName('Hips');
      if (bareHips) {
        targetPrefix = '';
        targetHips = bareHips;
      } else {
        return [];
      }
    }

    const hipsObj = targetHips as THREE.Object3D;
    const hipsPosScale =
      hipsObj.position.y > 0.001 && sourceHipsY > 0.001
        ? hipsObj.position.y / sourceHipsY
        : 1;

    const retargeted: THREE.AnimationClip[] = [];
    for (const srcClip of sourceClips) {
      const tracks: THREE.KeyframeTrack[] = [];
      for (const track of srcClip.tracks) {
        const dotIdx = track.name.indexOf('.');
        if (dotIdx <= 0) continue;
        const rawNode = track.name.slice(0, dotIdx);
        const prop = track.name.slice(dotIdx + 1);
        const stripped = rawNode.replace(/^mixamorig\d*:/i, '');
        const mappedNode = `${targetPrefix}${stripped}`;
        if (!nodeNames.has(mappedNode)) continue;

        const cloned = track.clone();
        cloned.name = `${mappedNode}.${prop}`;
        if (prop === 'position' && Math.abs(hipsPosScale - 1) > 0.02) {
          const vals = cloned.values as Float32Array;
          for (let i = 0; i < vals.length; i++) {
            vals[i] *= hipsPosScale;
          }
        }
        tracks.push(cloned);
      }
      if (tracks.length > 0) {
        retargeted.push(new THREE.AnimationClip(srcClip.name, srcClip.duration, tracks));
      }
    }
    return retargeted;
  }

  async loadTexture(url: string): Promise<THREE.Texture> {
    const cached = this.textureCache.get(url);
    if (cached) return cached;
    const tex = await new Promise<THREE.Texture>((resolve, reject) => {
      this.textureLoader.load(url, resolve, undefined, reject);
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.textureCache.set(url, tex);
    return tex;
  }

  /**
   * High-resolution PBR stadium turf set:
   * - Albedo: alternating mowed grass bands with micro-blade grain and realistic chlorophyll variation
   * - Normal map: procedural grass blade directional normal detail
   * - Roughness map: brushed mowing sheen + subtle night-dew micro-specular variance
   */
  createPbrTurfTextures(theme: StadiumTheme): PbrTurfTextures {
    const albedoKey = `pbr-turf-albedo:${theme.id}`;
    const normalKey = 'pbr-turf-normal:shared';
    const roughKey = `pbr-turf-rough:${theme.id}`;

    let map = this.textureCache.get(albedoKey) as THREE.CanvasTexture | undefined;
    if (!map) {
      const size = 1024;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;

      const stripeCount = 8;
      const stripeH = size / stripeCount;

      // Alternating bi-directional mowed stripes
      for (let i = 0; i < stripeCount; i++) {
        const y = i * stripeH;
        const light = i % 2 === 0;
        const grad = ctx.createLinearGradient(0, y, 0, y + stripeH);
        grad.addColorStop(0, light ? theme.turfLightColor : theme.turfDarkColor);
        grad.addColorStop(0.5, light ? theme.turfLightColor : theme.turfDarkColor);
        grad.addColorStop(1, light ? theme.turfDarkColor : theme.turfLightColor);
        ctx.fillStyle = light ? theme.turfLightColor : theme.turfDarkColor;
        ctx.fillRect(0, y, size, stripeH);

        // Soft mower edge blend
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, y, size, 3);
      }

      // Fine organic grass blade micro-texture (deterministic PRNG for consistent look)
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      for (let i = 0; i < 14000; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const h = 2 + rand() * 5;
        const bright = rand() > 0.45;
        ctx.fillStyle = bright
          ? `rgba(187, 247, 208, ${0.03 + rand() * 0.06})`
          : `rgba(5, 32, 16, ${0.04 + rand() * 0.08})`;
        ctx.fillRect(x, y, 1.5, h);
      }

      // Subtle dry-earth speckles deep under blades
      for (let i = 0; i < 900; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = `rgba(42, 34, 22, ${0.05 + rand() * 0.05})`;
        ctx.fillRect(x, y, 2, 2);
      }

      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(3, 5);
      map.anisotropy = this.maxAnisotropy;
      this.textureCache.set(albedoKey, map);
    }

    let normalMap = this.textureCache.get(normalKey) as THREE.DataTexture | undefined;
    if (!normalMap) {
      const nSize = 256;
      const data = new Uint8Array(nSize * nSize * 4);
      let seed = 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let y = 0; y < nSize; y++) {
        const stripeTilt = Math.floor(y / 32) % 2 === 0 ? 10 : -10;
        for (let x = 0; x < nSize; x++) {
          const idx = (y * nSize + x) * 4;
          const nx = 128 + (rand() - 0.5) * 42;
          const ny = 128 + stripeTilt + (rand() - 0.5) * 42;
          data[idx] = Math.max(0, Math.min(255, Math.round(nx)));
          data[idx + 1] = Math.max(0, Math.min(255, Math.round(ny)));
          data[idx + 2] = 235;
          data[idx + 3] = 255;
        }
      }
      normalMap = new THREE.DataTexture(data, nSize, nSize, THREE.RGBAFormat);
      normalMap.wrapS = THREE.RepeatWrapping;
      normalMap.wrapT = THREE.RepeatWrapping;
      normalMap.repeat.set(6, 10);
      normalMap.anisotropy = this.maxAnisotropy;
      normalMap.needsUpdate = true;
      this.textureCache.set(normalKey, normalMap);
    }

    let roughnessMap = this.textureCache.get(roughKey) as THREE.CanvasTexture | undefined;
    if (!roughnessMap) {
      const rSize = 512;
      const canvas = document.createElement('canvas');
      canvas.width = rSize;
      canvas.height = rSize;
      const ctx = canvas.getContext('2d')!;
      const isNight = theme.lightingPreset !== 'day';
      const lightBandVal = isNight ? 168 : 196;
      const darkBandVal = isNight ? 196 : 218;
      const stripeH = rSize / 8;

      for (let i = 0; i < 8; i++) {
        const v = i % 2 === 0 ? lightBandVal : darkBandVal;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, i * stripeH, rSize, stripeH);
      }

      // Micro-dew specular variance
      let seed = 9001;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 3200; i++) {
        const v = Math.round(145 + rand() * 85);
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
        ctx.fillRect(rand() * rSize, rand() * rSize, 2, 4);
      }

      roughnessMap = new THREE.CanvasTexture(canvas);
      roughnessMap.wrapS = THREE.RepeatWrapping;
      roughnessMap.wrapT = THREE.RepeatWrapping;
      roughnessMap.repeat.set(3, 5);
      roughnessMap.anisotropy = this.maxAnisotropy;
      this.textureCache.set(roughKey, roughnessMap);
    }

    return { map, normalMap, roughnessMap };
  }

  /**
   * Champions League style paneled PBR match ball albedo + stitched seam bump map
   */
  createPbrBallTextures(theme: BallTheme): PbrBallTextures {
    const mapKey = `pbr-ball-map:${theme.id}`;
    const bumpKey = `pbr-ball-bump:${theme.id}`;

    let map = this.textureCache.get(mapKey) as THREE.CanvasTexture | undefined;
    let bumpMap = this.textureCache.get(bumpKey) as THREE.CanvasTexture | undefined;

    if (!map || !bumpMap) {
      const w = 1024;
      const h = 512;

      const albedoCanvas = document.createElement('canvas');
      albedoCanvas.width = w;
      albedoCanvas.height = h;
      const ctx = albedoCanvas.getContext('2d')!;

      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = w;
      bumpCanvas.height = h;
      const bctx = bumpCanvas.getContext('2d')!;

      // Base leather tone + pebbled height
      ctx.fillStyle = theme.primaryColor;
      ctx.fillRect(0, 0, w, h);

      bctx.fillStyle = '#D0D0D0';
      bctx.fillRect(0, 0, w, h);

      // Subtle micro-dimpled leather grain on bump canvas
      let seed = 777;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 6500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        bctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(90,90,90,0.22)';
        bctx.fillRect(x, y, 2, 2);
      }

      const drawStarPanel = (cx: number, cy: number, outerR: number, rot = 0) => {
        const innerR = outerR * 0.52;
        const traceStar = (c: CanvasRenderingContext2D, scale = 1) => {
          c.beginPath();
          for (let i = 0; i < 10; i++) {
            const r = (i % 2 === 0 ? outerR : innerR) * scale;
            const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
        };

        // Main star panel fill
        const grad = ctx.createRadialGradient(cx, cy, outerR * 0.1, cx, cy, outerR);
        grad.addColorStop(0, theme.patternColor);
        grad.addColorStop(0.85, theme.patternColor);
        grad.addColorStop(1, '#334155');
        ctx.fillStyle = grad;
        traceStar(ctx, 1);
        ctx.fill();

        // Crisp metallic accent border inside star
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 3;
        traceStar(ctx, 0.86);
        ctx.stroke();

        // Subtle emerald/gold geometric tech accent ring
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.55)';
        ctx.lineWidth = 2;
        traceStar(ctx, 0.62);
        ctx.stroke();

        // Recessed thermo-bonded panel groove in bump map
        bctx.strokeStyle = '#282828';
        bctx.lineWidth = 7;
        traceStar(bctx, 1);
        bctx.stroke();
      };

      const cols = 5;
      const rows = 3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const offsetX = r % 2 === 1 ? w / (cols * 2) : 0;
          const cx = ((c + 0.5) * w) / cols + offsetX;
          const cy = ((r + 0.5) * h) / rows;
          const radius = r === 1 ? 58 : 48;
          drawStarPanel(cx % w, cy, radius, (c + r) * 0.25);
          if (cx + radius > w) drawStarPanel(cx - w, cy, radius, (c + r) * 0.25);
          if (cx - radius < 0) drawStarPanel(cx + w, cy, radius, (c + r) * 0.25);
        }
      }

      // Connecting hexagonal seam lines
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 3;
      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 4;
      for (let y = 85; y < h; y += 170) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        bctx.beginPath();
        bctx.moveTo(0, y);
        bctx.lineTo(w, y);
        bctx.stroke();
      }

      map = new THREE.CanvasTexture(albedoCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = this.maxAnisotropy;

      bumpMap = new THREE.CanvasTexture(bumpCanvas);
      bumpMap.anisotropy = this.maxAnisotropy;

      this.textureCache.set(mapKey, map);
      this.textureCache.set(bumpKey, bumpMap);
    }

    return { map, bumpMap };
  }

  /**
   * High-resolution woven square-mesh goal net texture (crisp white/silver nylon twine)
   */
  createWovenNetTexture(): THREE.CanvasTexture {
    const key = 'pbr-woven-net';
    const existing = this.textureCache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    const step = 32;
    // Soft twine drop shadow for depth
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 4.5;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i + 1.5, 0);
      ctx.lineTo(i + 1.5, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i + 1.5);
      ctx.lineTo(size, i + 1.5);
      ctx.stroke();
    }

    // Crisp braided white nylon cord
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Knot dots at intersections
    ctx.fillStyle = '#FFFFFF';
    for (let x = 0; x <= size; x += step) {
      for (let y = 0; y <= size; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.maxAnisotropy;
    this.textureCache.set(key, tex);
    return tex;
  }

  /**
   * Animated scrolling LED perimeter pitch ad-board texture
   */
  createLedBannerTexture(
    homeTeam: TeamConfig,
    awayTeam: TeamConfig,
    theme: StadiumTheme,
  ): THREE.CanvasTexture {
    const key = `led-banner:${theme.id}:${homeTeam.code}:${awayTeam.code}`;
    const existing = this.textureCache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;

    const w = 1024;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Deep LED panel obsidian backing
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#040915');
    bg.addColorStop(0.25, '#0A192F');
    bg.addColorStop(0.5, '#072216');
    bg.addColorStop(0.75, '#0A192F');
    bg.addColorStop(1, '#040915');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Top & bottom neon stadium strips
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, h - 6, w, 6);

    // Team color slash accents
    ctx.fillStyle = homeTeam.primaryColor;
    ctx.beginPath();
    ctx.moveTo(20, 10);
    ctx.lineTo(54, 10);
    ctx.lineTo(36, h - 10);
    ctx.lineTo(2, h - 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = awayTeam.primaryColor;
    ctx.beginPath();
    ctx.moveTo(520, 10);
    ctx.lineTo(554, 10);
    ctx.lineTo(536, h - 10);
    ctx.lineTo(502, h - 10);
    ctx.closePath();
    ctx.fill();

    // Crisp LED typography
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('SIDEBET', 74, h / 2 + 2);

    ctx.fillStyle = '#4ADE80';
    ctx.font = '800 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('CHAMPIONS', 274, h / 2 + 2);

    ctx.fillStyle = '#FACC15';
    ctx.font = '900 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${homeTeam.shortName}  VS  ${awayTeam.shortName}`, 576, h / 2 + 2);

    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('LIVE SHOOTOUT', 822, h / 2 + 2);

    // Subtle LED scanline grid
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3, 1);
    tex.anisotropy = this.maxAnisotropy;
    this.textureCache.set(key, tex);
    return tex;
  }

  /**
   * Subtle woven jersey cloth micro-bump texture
   */
  getFabricBumpTexture(): THREE.CanvasTexture {
    const key = 'pbr-fabric-bump';
    const existing = this.textureCache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = checker ? '#9C9C9C' : '#646464';
        ctx.fillRect(x, y, 2, 2);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    this.textureCache.set(key, tex);
    return tex;
  }

  /**
   * Soft radial grounded contact shadow texture for players and ball
   */
  getContactShadowTexture(): THREE.CanvasTexture {
    const key = 'pbr-contact-shadow';
    const existing = this.textureCache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(3, 10, 8, 0.72)');
    grad.addColorStop(0.55, 'rgba(3, 10, 8, 0.34)');
    grad.addColorStop(1, 'rgba(3, 10, 8, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    this.textureCache.set(key, tex);
    return tex;
  }

  getFlagTexture(team: TeamConfig): THREE.Texture {
    const existing = this.flagTextureCache.get(team.code);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    const [c1, c2, c3] = team.flagColors;

    ctx.fillStyle = c1;
    ctx.fillRect(0, 0, canvas.width / 3 + 2, canvas.height);
    ctx.fillStyle = c2;
    ctx.fillRect(canvas.width / 3, 0, canvas.width / 3 + 2, canvas.height);
    ctx.fillStyle = c3;
    ctx.fillRect((canvas.width * 2) / 3, 0, canvas.width / 3 + 2, canvas.height);

    // Subtle fabric lighting sheen
    const sheen = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(0.5, 'rgba(0,0,0,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.maxAnisotropy;
    this.flagTextureCache.set(team.code, texture);
    return texture;
  }

  async createCharacterRig(options: {
    profile: CharacterProfile;
    team: TeamConfig;
    role: 'striker' | 'goalkeeper';
    facingZ: 1 | -1;
  }): Promise<CharacterRigInstance> {
    const { profile, team, role, facingZ } = options;

    if (profile.source.type === 'gltf') {
      try {
        const gltf = await this.loadGLTF(profile.source.url);
        const needsRetarget =
          profile.source.retargetFromMixamo ||
          (profile.source.url !== '/models/footballer-animated.glb' &&
            (gltf.animations?.length ?? 0) < 6);
        const mixamoSource = needsRetarget ? await this.loadMixamoSourceClips() : null;
        return this.buildGLTFCharacterRig(gltf, profile, team, role, facingZ, mixamoSource);
      } catch (err) {
        console.warn('Falling back to procedural PBR character rig:', err);
      }
    }

    if (profile.source.type === 'spritesheet') {
      try {
        const texture = await this.loadTexture(profile.source.url);
        return this.buildSpriteCharacterRig(texture, profile, team, role);
      } catch (err) {
        console.warn('Sprite sheet failed to load, falling back to procedural rig:', err);
      }
    }

    return this.buildProceduralPbrRig(profile, team, role, facingZ);
  }

  private buildGLTFCharacterRig(
    gltf: GLTF,
    profile: CharacterProfile,
    team: TeamConfig,
    role: 'striker' | 'goalkeeper',
    facingZ: 1 | -1,
    mixamoSource: { clips: THREE.AnimationClip[]; sourceHipsY: number } | null = null,
  ): CharacterRigInstance {
    const root = new THREE.Group();
    const orientGroup = new THREE.Group();
    const clonedModel = SkeletonUtils.clone(gltf.scene) as THREE.Group;

    // Auto-normalize height to ~1.78m and ground feet cleanly at y = 0
    const userScale = profile.source.type === 'gltf' ? (profile.source.scale ?? 1.0) : 1.0;
    const isBuiltInFootballer =
      profile.source.type === 'gltf' &&
      profile.source.url === '/models/footballer-animated.glb';

    if (isBuiltInFootballer) {
      clonedModel.scale.setScalar(userScale);
    } else {
      clonedModel.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clonedModel);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      if (Number.isFinite(size.y) && size.y > 0.05) {
        const targetHeight = 1.78 * userScale;
        const normScale = targetHeight / size.y;
        clonedModel.scale.multiplyScalar(normScale);
        clonedModel.position.set(
          -center.x * normScale,
          -box.min.y * normScale,
          -center.z * normScale,
        );
      } else {
        clonedModel.scale.setScalar(userScale);
      }
    }

    // Desired facing: striker faces goal (-Z -> PI), keeper faces striker (+Z -> 0)
    const forwardOffset =
      profile.source.type === 'gltf'
        ? (profile.source.forwardOffset ?? (isBuiltInFootballer ? Math.PI : 0))
        : 0;
    const desiredYaw = facingZ === 1 ? 0 : Math.PI;
    orientGroup.rotation.y = desiredYaw + forwardOffset;
    orientGroup.add(clonedModel);
    root.add(orientGroup);

    const fabricBump = this.getFabricBumpTexture();
    const createdMaterials: THREE.Material[] = [];
    const createdGeometries: THREE.BufferGeometry[] = [];

    // Grounded soft radial contact shadow anchored under athlete's feet
    const contactShadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.getContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.016;
    root.add(contactShadow);
    createdGeometries.push(contactShadowGeo);
    createdMaterials.push(contactShadowMat);

    const primary = role === 'goalkeeper' ? team.gkPrimaryColor : team.primaryColor;
    const secondary = role === 'goalkeeper' ? team.gkSecondaryColor : team.secondaryColor;
    const socks = team.socksColor;

    const primaryTintMats: THREE.MeshStandardMaterial[] = [];
    const secondaryTintMats: THREE.MeshStandardMaterial[] = [];
    const sockTintMats: THREE.MeshStandardMaterial[] = [];
    let gloveTintMat: THREE.MeshPhysicalMaterial | null = null;

    clonedModel.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.geometry.attributes.normal || mesh.geometry.attributes.normal.count === 0) {
          mesh.geometry.computeVertexNormals();
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const stdOrig = origMat as THREE.MeshStandardMaterial | undefined;
        const diffuseMap = stdOrig?.map ?? null;
        const matName = (stdOrig?.name || '').toLowerCase();
        const meshNameLower = mesh.name.toLowerCase();

        if (mesh.name === 'Player_Jersey') {
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(primary),
            roughness: 0.76,
            metalness: 0.04,
            bumpMap: fabricBump,
            bumpScale: 0.015,
            envMapIntensity: 0.9,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
          primaryTintMats.push(mat);
        } else if (mesh.name === 'Player_Shorts') {
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(secondary),
            roughness: 0.82,
            metalness: 0.02,
            bumpMap: fabricBump,
            bumpScale: 0.012,
            envMapIntensity: 0.8,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
          secondaryTintMats.push(mat);
        } else if (mesh.name === 'Player_Socks') {
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(socks),
            roughness: 0.86,
            metalness: 0.0,
            bumpMap: fabricBump,
            bumpScale: 0.014,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
          sockTintMats.push(mat);
        } else if (mesh.name === 'Ch38_Shoes') {
          const mat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(profile.bootsColor),
            roughness: 0.24,
            metalness: 0.16,
            clearcoat: 0.65,
            clearcoatRoughness: 0.2,
            envMapIntensity: 1.2,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
        } else if (mesh.name === 'Ch38_Hair') {
          // Ch38_Hair in footballer-animated.glb ships with baseColorFactor alpha=0; preserve alphaTest fix
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(profile.hairColor),
            map: diffuseMap,
            roughness: 0.68,
            metalness: 0.06,
            alphaTest: 0.35,
            transparent: false,
            opacity: 1,
            side: THREE.DoubleSide,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
        } else if (mesh.name === 'Ch38_Body') {
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(profile.skinToneTint ?? '#FFFFFF'),
            map: diffuseMap,
            roughness: 0.58,
            metalness: 0.02,
            envMapIntensity: 0.75,
          });
          mesh.material = mat;
          createdMaterials.push(mat);
        } else if (origMat) {
          // Custom / bundled GLBs (Xbot, Soldier, RobotExpressive, Ready Player Me, etc.)
          const clonedMat = origMat.clone();
          if ((clonedMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const sm = clonedMat as THREE.MeshStandardMaterial;
            if (/^main$|jersey|shirt|kit|torso/.test(matName) || /jersey|shirt|torso/.test(meshNameLower)) {
              sm.color.set(primary);
              primaryTintMats.push(sm);
            } else if (/beta_highlimbs/.test(matName)) {
              sm.color.set(primary);
              sm.metalness = 0.25;
              sm.roughness = 0.42;
              primaryTintMats.push(sm);
            } else if (/beta_joints/.test(matName) || /^grey$/.test(matName)) {
              sm.color.set(secondary);
              secondaryTintMats.push(sm);
            } else if (/short|pant/.test(meshNameLower) || /short|pant/.test(matName)) {
              sm.color.set(secondary);
              secondaryTintMats.push(sm);
            } else if (/sock/.test(meshNameLower) || /sock/.test(matName)) {
              sm.color.set(socks);
              sockTintMats.push(sm);
            }
            sm.envMapIntensity = 0.9;
          }
          mesh.material = clonedMat;
          createdMaterials.push(clonedMat);
        }
      }
    });

    // Attach sculpted padded PBR goalkeeper gloves to Mixamo hand bones (supports mixamorig5:, mixamorig:, bare)
    if (role === 'goalkeeper') {
      const gloveBackMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(profile.gloveColor),
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.3,
        clearcoatRoughness: 0.4,
      });
      gloveTintMat = gloveBackMat;
      const latexPalmMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#F8FAFC'),
        roughness: 0.72,
        metalness: 0.02,
      });
      const cuffMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#0F172A'),
        roughness: 0.65,
        metalness: 0.05,
      });
      const palmGeo = new THREE.CapsuleGeometry(0.055, 0.075, 6, 12);
      const padGeo = new THREE.BoxGeometry(0.095, 0.115, 0.03);
      const cuffGeo = new THREE.CylinderGeometry(0.048, 0.054, 0.055, 12);
      createdMaterials.push(gloveBackMat, latexPalmMat, cuffMat);
      createdGeometries.push(palmGeo, padGeo, cuffGeo);

      clonedModel.updateMatrixWorld(true);
      const handBoneNames: string[] = [];
      clonedModel.traverse((obj) => {
        if (/^(mixamorig\d*:)?(LeftHand|RightHand)$/i.test(obj.name)) {
          handBoneNames.push(obj.name);
        }
      });

      for (const boneName of handBoneNames.slice(0, 2)) {
        const handBone = clonedModel.getObjectByName(boneName);
        if (handBone) {
          const gloveGroup = new THREE.Group();
          const backhand = new THREE.Mesh(palmGeo, gloveBackMat);
          backhand.scale.set(1.05, 1.0, 0.75);
          backhand.position.set(0, 0.068, 0);
          backhand.castShadow = true;

          const palmPad = new THREE.Mesh(padGeo, latexPalmMat);
          palmPad.position.set(0, 0.068, 0.028);

          const cuff = new THREE.Mesh(cuffGeo, cuffMat);
          cuff.position.set(0, -0.008, 0);

          gloveGroup.add(backhand, palmPad, cuff);
          // Counter-scale gloves if armature itself is scaled in centimeters (0.01)
          const worldScale = new THREE.Vector3();
          handBone.getWorldScale(worldScale);
          if (Number.isFinite(worldScale.y) && worldScale.y > 0.0001) {
            gloveGroup.scale.setScalar(1 / worldScale.y);
          }
          handBone.add(gloveGroup);
        }
      }
    }

    const mixer = new THREE.AnimationMixer(clonedModel);
    const nativeClips = gltf.animations ?? [];
    const retargetedClips =
      mixamoSource && mixamoSource.clips.length > 0
        ? this.retargetClipsForRig(clonedModel, mixamoSource.clips, mixamoSource.sourceHipsY)
        : [];
    // Prefer retargeted soccer clips for specific actions when available while keeping native Idle/Run fallback
    const clips: THREE.AnimationClip[] =
      profile.source.type === 'gltf' && profile.source.retargetFromMixamo && retargetedClips.length > 0
        ? [...retargetedClips, ...nativeClips]
        : [...nativeClips, ...retargetedClips];

    const animMap = profile.source.type === 'gltf' ? profile.source.animations ?? {} : {};

    const fuzzyPatterns: Record<CharacterAnimState, RegExp> = {
      idle: /idle|stand|breath/i,
      run: /sprint|run|jog/i,
      kick: /kick|shoot|strike|punch|walkjump|attack/i,
      celebrate: /spin|bicycle|dance|celebrat|victory|cheer|thumbs|wave/i,
      miss: /stumble|fall|death|sad|defeat|lose|no/i,
      diveLeft: /gk_dive|dive|jump|fall/i,
      diveRight: /gk_dive|dive|jump|fall/i,
      diveCenter: /gk_catch|catch|block|thumbs|jump/i,
      catch: /gk_catch|catch|wave|thumbs|yes/i,
      getUp: /getup|stand/i,
    };

    const resolveClip = (state: CharacterAnimState): THREE.AnimationClip | null => {
      const preferred = animMap[state];
      const exactCandidates: Record<CharacterAnimState, string[]> = {
        idle: [preferred ?? 'Idle', 'Idle', 'idle'],
        run: [preferred ?? 'Run', 'Run', 'Sprint', 'Running', 'run'],
        kick: [preferred ?? 'Kick', 'Kick', 'WalkJump', 'Punch'],
        celebrate: [preferred ?? profile.celebrationAnim, 'Spin', 'Bicycle', 'Dance', 'Wave'],
        miss: [preferred ?? 'Stumble', 'Stumble', 'Fall', 'Death', 'sad_pose'],
        diveLeft: [preferred ?? 'GK_Dive', 'GK_Dive', 'Jump'],
        diveRight: [preferred ?? 'GK_Dive', 'GK_Dive', 'Jump'],
        diveCenter: [preferred ?? 'GK_Catch', 'GK_Catch', 'ThumbsUp'],
        catch: [preferred ?? 'GK_Catch', 'GK_Catch', 'Wave'],
        getUp: [preferred ?? 'GetUp', 'GetUp', 'Standing', 'Idle'],
      };
      for (const name of exactCandidates[state]) {
        const found = THREE.AnimationClip.findByName(clips, name);
        if (found) return found;
      }
      const fuzzy = clips.find((c) => fuzzyPatterns[state].test(c.name));
      if (fuzzy) return fuzzy;
      return clips[0] ?? null;
    };

    const actionCache = new Map<string, THREE.AnimationAction>();
    let currentAction: THREE.AnimationAction | null = null;
    let currentStateName: CharacterAnimState = 'idle';
    let stateTime = 0;

    const play: CharacterRigInstance['play'] = (state, opts = {}) => {
      currentStateName = state;
      stateTime = 0;
      const clip = resolveClip(state);
      if (!clip) return;
      const cacheKey = `${state}:${clip.name}`;
      let nextAction = actionCache.get(cacheKey);
      if (!nextAction) {
        nextAction = mixer.clipAction(clip);
        actionCache.set(cacheKey, nextAction);
      }

      const loop = opts.loop ?? (state === 'idle' || state === 'run');
      nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      nextAction.clampWhenFinished = !loop;
      nextAction.timeScale = opts.timeScale ?? 1;

      if (currentAction === nextAction && nextAction.isRunning()) {
        return;
      }

      const fade = opts.fade ?? 0.14;
      nextAction.reset().play();
      if (currentAction && currentAction !== nextAction) {
        currentAction.crossFadeTo(nextAction, fade, false);
      } else {
        nextAction.fadeIn(fade);
      }
      currentAction = nextAction;
    };

    play('idle', { loop: true, fade: 0.05 });

    return {
      root,
      play,
      getDuration: (state) => resolveClip(state)?.duration ?? 0.8,
      update: (deltaTime) => {
        stateTime += deltaTime;
        if (clips.length > 0) {
          mixer.update(deltaTime);
        } else {
          // Gentle procedural fallback motion when a user uploads a static .glb with no animations
          if (currentStateName === 'run') {
            orientGroup.position.y = Math.abs(Math.sin(stateTime * 14)) * 0.12;
            orientGroup.rotation.x = 0.14;
          } else if (currentStateName === 'kick') {
            orientGroup.rotation.x = -Math.sin(Math.min(1, stateTime / 0.4) * Math.PI) * 0.28;
          } else if (currentStateName === 'celebrate') {
            orientGroup.position.y = Math.abs(Math.sin(stateTime * 6)) * 0.26;
            orientGroup.rotation.y += deltaTime * 5;
          } else {
            orientGroup.position.y = Math.sin(stateTime * 2.5) * 0.025;
            orientGroup.rotation.x = 0;
          }
        }
      },
      setKitColors: (nextPrimary, nextSecondary, nextSocks, nextGloveColor) => {
        primaryTintMats.forEach((m) => m.color.set(nextPrimary));
        secondaryTintMats.forEach((m) => m.color.set(nextSecondary));
        sockTintMats.forEach((m) => m.color.set(nextSocks));
        if (gloveTintMat && nextGloveColor) {
          gloveTintMat.color.set(nextGloveColor);
        }
      },
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(clonedModel);
        createdMaterials.forEach((m) => m.dispose());
        createdGeometries.forEach((g) => g.dispose());
      },
    };
  }

  private buildSpriteCharacterRig(
    sheetTexture: THREE.Texture,
    profile: CharacterProfile,
    _team: TeamConfig,
    _role: 'striker' | 'goalkeeper',
  ): CharacterRigInstance {
    const src = profile.source;
    const cols = src.type === 'spritesheet' ? src.cols : 4;
    const rows = src.type === 'spritesheet' ? src.rows : 4;
    const fps = src.type === 'spritesheet' ? (src.fps ?? 10) : 10;
    const width = src.type === 'spritesheet' ? (src.width ?? 1.5) : 1.5;
    const height = src.type === 'spritesheet' ? (src.height ?? 1.9) : 1.9;

    const tex = sheetTexture.clone();
    tex.needsUpdate = true;
    tex.repeat.set(1 / cols, 1 / rows);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.25,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(width, height, 1);
    sprite.position.y = height / 2;

    const root = new THREE.Group();
    root.add(sprite);

    let startFrame = 0;
    let endFrame = cols - 1;
    let loop = true;
    let elapsed = 0;

    return {
      root,
      play: (state, opts) => {
        const range = src.type === 'spritesheet' ? src.states?.[state] : undefined;
        startFrame = range?.startFrame ?? 0;
        endFrame = range?.endFrame ?? cols - 1;
        loop = opts?.loop ?? range?.loop ?? true;
        elapsed = 0;
      },
      getDuration: () => Math.max(0.4, (endFrame - startFrame + 1) / fps),
      update: (dt) => {
        elapsed += dt;
        const count = Math.max(1, endFrame - startFrame + 1);
        const rawIdx = Math.floor(elapsed * fps);
        const frame = loop
          ? startFrame + (rawIdx % count)
          : Math.min(endFrame, startFrame + rawIdx);
        const col = frame % cols;
        const row = Math.floor(frame / cols);
        tex.offset.set(col / cols, 1 - (row + 1) / rows);
      },
      setKitColors: () => {},
      dispose: () => {
        tex.dispose();
        mat.dispose();
      },
    };
  }

  private buildProceduralPbrRig(
    profile: CharacterProfile,
    team: TeamConfig,
    role: 'striker' | 'goalkeeper',
    facingZ: 1 | -1,
  ): CharacterRigInstance {
    const primary = role === 'goalkeeper' ? team.gkPrimaryColor : team.primaryColor;
    const secondary = role === 'goalkeeper' ? team.gkSecondaryColor : team.secondaryColor;
    const fabricBump = this.getFabricBumpTexture();

    const root = new THREE.Group();
    const model = new THREE.Group();
    model.rotation.y = facingZ === -1 ? Math.PI : 0;
    root.add(model);

    // Contact shadow
    const contactShadowGeo = new THREE.PlaneGeometry(1.3, 1.3);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.getContactShadowTexture(),
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.016;
    root.add(contactShadow);

    const torsoMat = new THREE.MeshStandardMaterial({
      color: primary,
      roughness: 0.76,
      metalness: 0.04,
      bumpMap: fabricBump,
      bumpScale: 0.015,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: secondary,
      roughness: 0.82,
      metalness: 0.02,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#D99B72',
      roughness: 0.58,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: profile.hairColor,
      roughness: 0.68,
    });
    const bootMat = new THREE.MeshPhysicalMaterial({
      color: profile.bootsColor,
      roughness: 0.25,
      metalness: 0.15,
      clearcoat: 0.65,
    });
    const gloveMat = new THREE.MeshPhysicalMaterial({
      color: profile.gloveColor,
      roughness: 0.4,
      clearcoat: 0.3,
    });

    const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.44, 8, 16);
    const headGeo = new THREE.SphereGeometry(0.175, 18, 16);
    const hairGeo = new THREE.SphereGeometry(0.185, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const limbGeo = new THREE.CapsuleGeometry(0.08, 0.36, 6, 12);
    const gloveGeo = new THREE.CapsuleGeometry(0.06, 0.08, 6, 10);

    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.y = 1.05;
    torso.castShadow = true;

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.58;
    head.castShadow = true;

    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 1.6;

    const leftLeg = new THREE.Mesh(limbGeo, shortsMat);
    leftLeg.position.set(-0.13, 0.45, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(limbGeo, shortsMat);
    rightLeg.position.set(0.13, 0.45, 0);
    rightLeg.castShadow = true;

    const bootGeo = new THREE.CapsuleGeometry(0.06, 0.12, 4, 8);
    const leftBoot = new THREE.Mesh(bootGeo, bootMat);
    leftBoot.rotation.x = Math.PI / 2;
    leftBoot.position.set(0, -0.26, 0.04);
    leftLeg.add(leftBoot);

    const rightBoot = new THREE.Mesh(bootGeo, bootMat);
    rightBoot.rotation.x = Math.PI / 2;
    rightBoot.position.set(0, -0.26, 0.04);
    rightLeg.add(rightBoot);

    const leftArm = new THREE.Mesh(limbGeo, role === 'goalkeeper' ? torsoMat : skinMat);
    leftArm.position.set(-0.34, 1.08, 0);
    const rightArm = new THREE.Mesh(limbGeo, role === 'goalkeeper' ? torsoMat : skinMat);
    rightArm.position.set(0.34, 1.08, 0);

    if (role === 'goalkeeper') {
      const lg = new THREE.Mesh(gloveGeo, gloveMat);
      lg.position.set(0, -0.25, 0);
      leftArm.add(lg);
      const rg = new THREE.Mesh(gloveGeo, gloveMat);
      rg.position.set(0, -0.25, 0);
      rightArm.add(rg);
    }

    model.add(torso, head, hair, leftLeg, rightLeg, leftArm, rightArm);

    let currentState: CharacterAnimState = 'idle';
    let stateTime = 0;

    return {
      root,
      play: (state) => {
        currentState = state;
        stateTime = 0;
      },
      getDuration: () => 0.75,
      update: (dt) => {
        stateTime += dt;
        if (currentState === 'run') {
          const swing = Math.sin(stateTime * 14) * 0.75;
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          leftArm.rotation.x = -swing * 0.6;
          rightArm.rotation.x = swing * 0.6;
        } else if (currentState === 'kick') {
          const p = Math.min(1, stateTime / 0.45);
          rightLeg.rotation.x = -Math.sin(p * Math.PI) * 1.3;
          leftArm.rotation.x = Math.sin(p * Math.PI) * 0.6;
        } else if (currentState === 'celebrate') {
          model.position.y = Math.abs(Math.sin(stateTime * 6)) * 0.45;
          model.rotation.y += dt * 7;
          leftArm.rotation.z = -2.4;
          rightArm.rotation.z = 2.4;
        } else {
          model.position.y = 0;
          leftLeg.rotation.set(Math.sin(stateTime * 2.5) * 0.06, 0, 0);
          rightLeg.rotation.set(-Math.sin(stateTime * 2.5) * 0.06, 0, 0);
          leftArm.rotation.set(0, 0, -0.15);
          rightArm.rotation.set(0, 0, 0.15);
        }
      },
      setKitColors: (nextPrimary, nextSecondary) => {
        torsoMat.color.set(nextPrimary);
        shortsMat.color.set(nextSecondary);
      },
      dispose: () => {
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry.dispose();
            if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
            else m.material.dispose();
          }
        });
      },
    };
  }

  private async loadAudio(key: SoundEffectKey, url: string): Promise<void> {
    try {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;
      const res = await fetch(url);
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      this.audioBufferCache.set(key, buf);
    } catch {
      // Fall back silently to Web Audio stadium synth
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioContext) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.audioContext = new Ctx();
    }
    if (this.audioContext && this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => {});
    }
    return this.audioContext;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = ctx.sampleRate * 1.4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  playSound(key: SoundEffectKey): void {
    if (!this.soundEnabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const customBuffer = this.audioBufferCache.get(key);
    if (customBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = customBuffer;
      src.connect(ctx.destination);
      src.start();
      return;
    }

    // Broadcast-grade procedural stadium Web Audio synth
    const now = ctx.currentTime;

    switch (key) {
      case 'whistle': {
        // Pea-whistle trill with FM modulation
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2650, now);
        lfo.frequency.setValueAtTime(34, now);
        lfoGain.gain.setValueAtTime(140, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.13, now + 0.02);
        gain.gain.setValueAtTime(0.12, now + 0.22);
        gain.gain.exponentialRampToValueAtTime(0.004, now + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        lfo.start(now);
        osc.stop(now + 0.35);
        lfo.stop(now + 0.35);
        break;
      }
      case 'kick': {
        // Deep leather thump + crisp boot snap
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(195, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.005, now + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.16);

        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1100, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.24, now);
        nGain.gain.exponentialRampToValueAtTime(0.005, now + 0.065);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        noise.start(now);
        noise.stop(now + 0.07);
        break;
      }
      case 'save': {
        // Padded glove slap + crowd gasp
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(680, now);
        filter.frequency.exponentialRampToValueAtTime(1350, now + 0.25);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.006, now + 0.35);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        noise.start(now);
        noise.stop(now + 0.36);

        const thud = ctx.createOscillator();
        const tGain = ctx.createGain();
        thud.type = 'triangle';
        thud.frequency.setValueAtTime(160, now);
        thud.frequency.exponentialRampToValueAtTime(65, now + 0.1);
        tGain.gain.setValueAtTime(0.26, now);
        tGain.gain.exponentialRampToValueAtTime(0.005, now + 0.12);
        thud.connect(tGain);
        tGain.connect(ctx.destination);
        thud.start(now);
        thud.stop(now + 0.13);
        break;
      }
      case 'post': {
        // Metallic aluminum crossbar/post clang
        [520, 785, 1180].forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = i === 0 ? 'triangle' : 'sine';
          o.frequency.setValueAtTime(freq, now);
          o.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.42);
          g.gain.setValueAtTime(0.18 / (i + 1), now);
          g.gain.exponentialRampToValueAtTime(0.003, now + 0.42);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now);
          o.stop(now + 0.44);
        });
        break;
      }
      case 'goal': {
        // Stadium crowd roar swell + broadcast horn chord
        const roar = ctx.createBufferSource();
        roar.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(520, now);
        filter.frequency.linearRampToValueAtTime(980, now + 0.35);
        filter.Q.setValueAtTime(0.9, now);
        const rGain = ctx.createGain();
        rGain.gain.setValueAtTime(0.01, now);
        rGain.gain.linearRampToValueAtTime(0.24, now + 0.14);
        rGain.gain.exponentialRampToValueAtTime(0.008, now + 1.15);
        roar.connect(filter);
        filter.connect(rGain);
        rGain.connect(ctx.destination);
        roar.start(now);
        roar.stop(now + 1.18);

        const notes = [392, 523.25, 659.25, 783.99];
        notes.forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'sawtooth';
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(1600, now);
          o.frequency.setValueAtTime(freq, now + i * 0.055);
          g.gain.setValueAtTime(0.09, now + i * 0.055);
          g.gain.exponentialRampToValueAtTime(0.004, now + i * 0.055 + 0.48);
          o.connect(lp);
          lp.connect(g);
          g.connect(ctx.destination);
          o.start(now + i * 0.055);
          o.stop(now + i * 0.055 + 0.5);
        });
        break;
      }
      case 'miss': {
        // Crowd groan sweep
        const groan = ctx.createBufferSource();
        groan.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(620, now);
        filter.frequency.exponentialRampToValueAtTime(260, now + 0.45);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.006, now + 0.5);
        groan.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        groan.start(now);
        groan.stop(now + 0.52);
        break;
      }
      case 'win': {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        chord.forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(freq, now + i * 0.08);
          g.gain.setValueAtTime(0.16, now + i * 0.08);
          g.gain.exponentialRampToValueAtTime(0.004, now + i * 0.08 + 0.65);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + i * 0.08);
          o.stop(now + i * 0.08 + 0.68);
        });
        break;
      }
      case 'tick':
      default: {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(920, now);
        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.004, now + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
        break;
      }
    }
  }

  dispose(): void {
    this.textureCache.forEach((t) => t.dispose());
    this.textureCache.clear();
    this.flagTextureCache.forEach((t) => t.dispose());
    this.flagTextureCache.clear();
    this.noiseBuffer = null;
    if (this.audioContext && this.audioContext.state !== 'closed') {
      void this.audioContext.close().catch(() => {});
    }
    this.audioContext = null;
  }
}
