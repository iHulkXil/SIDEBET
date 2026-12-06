/**
 * Champions League Broadcast 3D Stadium, PBR Turf, Woven Net & Holographic Circular Goal Zones
 */
import * as THREE from 'three';
import type { AssetManager } from '../assets/AssetManager';
import type { GoalRegion, StadiumTheme, TeamConfig } from '../types';
import type { GoalBounds } from '../utils/Physics';

interface FlashSpec {
  x: number;
  y: number;
  z: number;
  timer: number;
  cooldown: number;
}

export class Level {
  public readonly fieldWidth = 46;
  public readonly fieldLength = 68;
  public readonly goalWidth = 7.32;
  public readonly goalHeight = 2.44;
  public readonly goalDepth = 2.15;
  public readonly goalPostRadius = 0.075;

  public readonly goalBounds: GoalBounds;

  private root = new THREE.Group();
  private disposables: Array<{ dispose: () => void }> = [];

  // Instanced spectators & upper-deck camera flashes
  private crowdMesh: THREE.InstancedMesh | null = null;
  private crowdDummy = new THREE.Object3D();
  private crowdBasePositions: Array<{ x: number; y: number; z: number; phase: number; color: THREE.Color }> = [];
  private crowdExcitement = 0;

  private flashMesh: THREE.InstancedMesh | null = null;
  private flashDummy = new THREE.Object3D();
  private flashes: FlashSpec[] = [];

  // Scrolling LED perimeter board texture
  private ledBannerTexture: THREE.CanvasTexture | null = null;

  // Net ripple animation state
  private backNetGeo: THREE.PlaneGeometry | null = null;
  private backNetRestPos: Float32Array | null = null;
  private netRippleTime = 0;
  private netRippleStrength = 0;
  private netRippleCenter = new THREE.Vector2(0, 1.2);

  // Holographic Circular 3D Goal Reticles (Striker Shot Circle + Keeper Save Circle)
  private shotZoneGroup = new THREE.Group();
  private saveZoneGroup = new THREE.Group();
  private shotOuterTickRing: THREE.Object3D | null = null;
  private saveOuterTickRing: THREE.Object3D | null = null;
  private shotGlowMat: THREE.MeshBasicMaterial | null = null;
  private saveGlowMat: THREE.MeshBasicMaterial | null = null;

  constructor(
    private scene: THREE.Scene,
    private assets: AssetManager,
    private theme: StadiumTheme,
    homeTeam: TeamConfig,
    awayTeam: TeamConfig,
  ) {
    this.goalBounds = {
      left: -this.goalWidth / 2,
      right: this.goalWidth / 2,
      bottom: 0,
      top: this.goalHeight,
      front: 0,
      back: -this.goalDepth,
    };

    this.createSkyAndFog();
    this.createLights();
    this.createField();
    this.createGoal();
    this.createHolographicGoalZones();
    this.createBroadcastStadium(homeTeam, awayTeam);

    this.scene.add(this.root);
  }

  private createSkyAndFog(): void {
    const preset = this.theme.lightingPreset ?? 'night';
    const fogDensity = preset === 'night' ? 0.0052 : preset === 'sunset' ? 0.006 : 0.0042;
    this.scene.fog = new THREE.FogExp2(this.theme.fogColor, fogDensity);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, this.theme.skyTopColor);
    grad.addColorStop(0.58, this.theme.skyBottomColor);
    grad.addColorStop(0.86, this.theme.fogColor);
    grad.addColorStop(1, this.theme.fogColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle stadium night stars & atmospheric floodlight haze glow near horizon
    if (preset === 'night') {
      let seed = 8821;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 240; i++) {
        const x = rand() * 512;
        const y = rand() * 230;
        const alpha = 0.25 + rand() * 0.65;
        const size = rand() > 0.85 ? 2 : 1.1;
        ctx.fillStyle = `rgba(226, 238, 255, ${alpha})`;
        ctx.fillRect(x, y, size, size);
      }
      // Subtle horizon stadium light pollution glow
      const glow = ctx.createLinearGradient(0, 220, 0, 380);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0)');
      glow.addColorStop(0.55, 'rgba(30, 64, 130, 0.28)');
      glow.addColorStop(1, 'rgba(10, 19, 38, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 220, 512, 160);
    }

    const skyTex = new THREE.CanvasTexture(canvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyGeo = new THREE.SphereGeometry(240, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.root.add(sky);
    this.disposables.push(skyTex, skyGeo, skyMat);
  }

  private createLights(): void {
    const preset = this.theme.lightingPreset ?? 'night';

    if (preset === 'night') {
      // Champions League night broadcast floodlight lighting
      const hemi = new THREE.HemisphereLight('#8CB8F8', '#0D2A1A', 0.72);
      hemi.position.set(0, 45, 0);
      this.root.add(hemi);

      // Primary stadium floodlight key (casts crisp penalty-box shadows)
      const key = new THREE.DirectionalLight('#F4F8FF', 2.25);
      key.position.set(16, 28, 20);
      key.castShadow = true;
      key.shadow.mapSize.width = 2048;
      key.shadow.mapSize.height = 2048;
      key.shadow.camera.near = 4;
      key.shadow.camera.far = 75;
      key.shadow.camera.left = -16;
      key.shadow.camera.right = 16;
      key.shadow.camera.top = 18;
      key.shadow.camera.bottom = -8;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.025;
      this.root.add(key);

      // Opposite corner floodlight cross-fill (eliminates dead pitch-black backs)
      const fill = new THREE.DirectionalLight('#D8ECFF', 1.15);
      fill.position.set(-20, 24, 16);
      this.root.add(fill);

      // Behind-goal dramatic cool-white rim light sculpting keeper & striker silhouettes
      const rim = new THREE.DirectionalLight('#7DD3FC', 0.95);
      rim.position.set(-6, 15, -24);
      this.root.add(rim);

      // Subtle emerald pitch uplight bounce near penalty box
      const boxLight = new THREE.PointLight('#E2F1FF', 1.4, 34, 1.4);
      boxLight.position.set(0, 11, 5.5);
      this.root.add(boxLight);
    } else if (preset === 'sunset') {
      const hemi = new THREE.HemisphereLight('#FDBA74', '#143822', 0.95);
      hemi.position.set(0, 40, 0);
      this.root.add(hemi);

      const sun = new THREE.DirectionalLight('#FFCC8A', 2.35);
      sun.position.set(22, 18, 18);
      sun.castShadow = true;
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 75;
      sun.shadow.camera.left = -16;
      sun.shadow.camera.right = 16;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -8;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.025;
      this.root.add(sun);

      const rim = new THREE.DirectionalLight('#93C5FD', 0.85);
      rim.position.set(-16, 14, -22);
      this.root.add(rim);
    } else {
      const hemi = new THREE.HemisphereLight('#F8FAFC', '#16532D', 1.05);
      hemi.position.set(0, 40, 0);
      this.root.add(hemi);

      const sun = new THREE.DirectionalLight('#FFFDF5', 2.2);
      sun.position.set(18, 30, 22);
      sun.castShadow = true;
      sun.shadow.mapSize.width = 2048;
      sun.shadow.mapSize.height = 2048;
      sun.shadow.camera.near = 4;
      sun.shadow.camera.far = 75;
      sun.shadow.camera.left = -16;
      sun.shadow.camera.right = 16;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -8;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.025;
      this.root.add(sun);

      const rim = new THREE.DirectionalLight('#BAE6FD', 0.65);
      rim.position.set(-14, 14, -20);
      this.root.add(rim);
    }
  }

  private createField(): void {
    const turf = this.assets.createPbrTurfTextures(this.theme);

    const fieldGeo = new THREE.PlaneGeometry(this.fieldWidth, this.fieldLength);
    const fieldMat = new THREE.MeshStandardMaterial({
      map: turf.map,
      normalMap: turf.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: turf.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.65,
    });

    if (this.theme.turfTextureUrl) {
      void this.assets
        .loadTexture(this.theme.turfTextureUrl)
        .then((customTex) => {
          customTex.wrapS = THREE.RepeatWrapping;
          customTex.wrapT = THREE.RepeatWrapping;
          customTex.repeat.set(3, 5);
          fieldMat.map = customTex;
          fieldMat.needsUpdate = true;
        })
        .catch(() => {});
    }

    const field = new THREE.Mesh(fieldGeo, fieldMat);
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    this.root.add(field);
    this.disposables.push(fieldGeo, fieldMat);

    // Outer stadium technical turf apron
    const apronGeo = new THREE.PlaneGeometry(this.fieldWidth + 32, this.fieldLength + 32);
    const apronMat = new THREE.MeshStandardMaterial({
      color: '#0A1612',
      roughness: 0.88,
      metalness: 0.04,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.025;
    apron.receiveShadow = true;
    this.root.add(apron);
    this.disposables.push(apronGeo, apronMat);

    this.addFieldMarkings();
  }

  private addFieldMarkings(): void {
    const lineMat = new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.85,
      metalness: 0.0,
      emissive: '#FFFFFF',
      emissiveIntensity: 0.08,
    });
    this.disposables.push(lineMat);

    const addRectLine = (w: number, d: number, x: number, z: number) => {
      const geo = new THREE.PlaneGeometry(w, d);
      const mesh = new THREE.Mesh(geo, lineMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.012, z);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this.disposables.push(geo);
    };

    const lineW = 0.13;
    // Goal line
    addRectLine(this.fieldWidth - 2, lineW, 0, 0);

    // 6-yard box
    addRectLine(18.32, lineW, 0, 5.5);
    addRectLine(lineW, 5.5, -9.16, 2.75);
    addRectLine(lineW, 5.5, 9.16, 2.75);

    // 18-yard penalty area
    addRectLine(40.32, lineW, 0, 16.5);
    addRectLine(lineW, 16.5, -20.16, 8.25);
    addRectLine(lineW, 16.5, 20.16, 8.25);

    // Penalty spot (z = 11m)
    const spotGeo = new THREE.CircleGeometry(0.18, 24);
    const spot = new THREE.Mesh(spotGeo, lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.015, 11);
    spot.receiveShadow = true;
    this.root.add(spot);
    this.disposables.push(spotGeo);

    // Penalty arc
    const arcGeo = new THREE.RingGeometry(9.08, 9.21, 56, 1, Math.PI * 0.21, Math.PI * 0.58);
    const arc = new THREE.Mesh(arcGeo, lineMat);
    arc.rotation.x = -Math.PI / 2;
    arc.rotation.z = -Math.PI / 2;
    arc.position.set(0, 0.014, 11);
    arc.receiveShadow = true;
    this.root.add(arc);
    this.disposables.push(arcGeo);
  }

  private createGoal(): void {
    // Brushed aluminum PBR goalposts (zero cartoon black ink outlines)
    const postMat = new THREE.MeshStandardMaterial({
      color: this.theme.postColor,
      metalness: 0.55,
      roughness: 0.22,
      envMapIntensity: 1.35,
    });
    const stanchionMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.65,
      roughness: 0.35,
    });

    const baseNetTex = this.assets.createWovenNetTexture();
    const makeNetMat = (repeatX: number, repeatY: number) => {
      const tex = baseNetTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(repeatX, repeatY);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: this.theme.netColor,
        transparent: true,
        opacity: 0.9,
        alphaTest: 0.08,
        roughness: 0.72,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposables.push(tex, mat);
      return mat;
    };

    const backNetMat = makeNetMat(22, 8);
    const sideNetMat = makeNetMat(7, 8);
    const topNetMat = makeNetMat(22, 7);

    this.disposables.push(postMat, stanchionMat);

    const goalGroup = new THREE.Group();

    const makeCyl = (
      r: number,
      len: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rotZ = 0,
      rotX = 0,
    ) => {
      const geo = new THREE.CylinderGeometry(r, r, len, 18);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rotX, 0, rotZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      goalGroup.add(mesh);
      this.disposables.push(geo);
    };

    const halfW = this.goalWidth / 2;
    // Main aluminum posts + crossbar + rounded corner elbows
    makeCyl(this.goalPostRadius, this.goalHeight, -halfW, this.goalHeight / 2, 0, postMat);
    makeCyl(this.goalPostRadius, this.goalHeight, halfW, this.goalHeight / 2, 0, postMat);
    makeCyl(
      this.goalPostRadius,
      this.goalWidth,
      0,
      this.goalHeight,
      0,
      postMat,
      Math.PI / 2,
    );

    const cornerGeo = new THREE.SphereGeometry(this.goalPostRadius * 1.04, 16, 12);
    const leftCorner = new THREE.Mesh(cornerGeo, postMat);
    leftCorner.position.set(-halfW, this.goalHeight, 0);
    const rightCorner = new THREE.Mesh(cornerGeo, postMat);
    rightCorner.position.set(halfW, this.goalHeight, 0);
    goalGroup.add(leftCorner, rightCorner);
    this.disposables.push(cornerGeo);

    // Powder-coated rear stanchions & ground base frame
    makeCyl(0.036, this.goalHeight, -halfW, this.goalHeight / 2, -this.goalDepth, stanchionMat);
    makeCyl(0.036, this.goalHeight, halfW, this.goalHeight / 2, -this.goalDepth, stanchionMat);
    makeCyl(0.036, this.goalDepth, -halfW, this.goalHeight, -this.goalDepth / 2, stanchionMat, 0, Math.PI / 2);
    makeCyl(0.036, this.goalDepth, halfW, this.goalHeight, -this.goalDepth / 2, stanchionMat, 0, Math.PI / 2);
    makeCyl(0.036, this.goalWidth, 0, this.goalHeight, -this.goalDepth, stanchionMat, Math.PI / 2);
    // Ground frame anchors
    makeCyl(0.032, this.goalDepth, -halfW, 0.035, -this.goalDepth / 2, stanchionMat, 0, Math.PI / 2);
    makeCyl(0.032, this.goalDepth, halfW, 0.035, -this.goalDepth / 2, stanchionMat, 0, Math.PI / 2);
    makeCyl(0.032, this.goalWidth, 0, 0.035, -this.goalDepth, stanchionMat, Math.PI / 2);

    // Subdivided back net with wave ripple physics
    this.backNetGeo = new THREE.PlaneGeometry(this.goalWidth, this.goalHeight, 26, 12);
    const posAttr = this.backNetGeo.attributes.position as THREE.BufferAttribute;
    this.backNetRestPos = new Float32Array(posAttr.array.length);
    this.backNetRestPos.set(posAttr.array);

    const backNet = new THREE.Mesh(this.backNetGeo, backNetMat);
    backNet.position.set(0, this.goalHeight / 2, -this.goalDepth);
    goalGroup.add(backNet);
    this.disposables.push(this.backNetGeo);

    // Side & top woven nets
    const sideGeo = new THREE.PlaneGeometry(this.goalDepth, this.goalHeight, 8, 10);
    const leftNet = new THREE.Mesh(sideGeo, sideNetMat);
    leftNet.rotation.y = Math.PI / 2;
    leftNet.position.set(-halfW, this.goalHeight / 2, -this.goalDepth / 2);

    const rightNet = new THREE.Mesh(sideGeo, sideNetMat);
    rightNet.rotation.y = -Math.PI / 2;
    rightNet.position.set(halfW, this.goalHeight / 2, -this.goalDepth / 2);

    const topGeo = new THREE.PlaneGeometry(this.goalWidth, this.goalDepth, 24, 8);
    const topNet = new THREE.Mesh(topGeo, topNetMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, this.goalHeight, -this.goalDepth / 2);

    goalGroup.add(leftNet, rightNet, topNet);
    this.disposables.push(sideGeo, topGeo);

    this.root.add(goalGroup);
  }

  private createRadialDiscTexture(hexColor: string, innerAlpha: number, rimAlpha: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const c = new THREE.Color(hexColor);
    const r = Math.round(c.r * 255);
    const g = Math.round(c.g * 255);
    const b = Math.round(c.b * 255);

    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `rgba(${r},${g},${b},${innerAlpha})`);
    grad.addColorStop(0.72, `rgba(${r},${g},${b},${rimAlpha})`);
    grad.addColorStop(0.95, `rgba(${r},${g},${b},${Math.min(1, rimAlpha * 1.9)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    this.disposables.push(tex);
    return tex;
  }

  private createHolographicGoalZones(): void {
    const buildCircularReticle = (
      color: string,
      zOffset: number,
      targetGroup: THREE.Group,
      withCenterPip: boolean,
    ) => {
      // Soft radial glow disc (unit radius = 1)
      const discGeo = new THREE.PlaneGeometry(2, 2);
      const discTex = this.createRadialDiscTexture(color, 0.14, 0.34);
      const discMat = new THREE.MeshBasicMaterial({
        map: discTex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const discMesh = new THREE.Mesh(discGeo, discMat);

      // Crisp inner ring
      const mainRingGeo = new THREE.RingGeometry(0.93, 1.0, 56);
      const mainRingMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mainRing = new THREE.Mesh(mainRingGeo, mainRingMat);
      mainRing.position.z = 0.004;

      // Rotating outer segmented broadcast tactical ticks
      const tickGroup = new THREE.Group();
      const arcMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const arcSegs = 4;
      for (let i = 0; i < arcSegs; i++) {
        const startAngle = (i * Math.PI * 2) / arcSegs + 0.18;
        const arcGeo = new THREE.RingGeometry(1.06, 1.11, 16, 1, startAngle, Math.PI * 0.32);
        const arcMesh = new THREE.Mesh(arcGeo, arcMat);
        tickGroup.add(arcMesh);
        this.disposables.push(arcGeo);
      }
      tickGroup.position.z = 0.008;

      targetGroup.add(discMesh, mainRing, tickGroup);

      if (withCenterPip) {
        const pipGeo = new THREE.CircleGeometry(0.085, 20);
        const pipMat = new THREE.MeshBasicMaterial({
          color: '#FFFFFF',
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        });
        const pip = new THREE.Mesh(pipGeo, pipMat);
        pip.position.z = 0.012;
        targetGroup.add(pip);
        this.disposables.push(pipGeo, pipMat);
      }

      targetGroup.position.z = zOffset;
      targetGroup.visible = false;
      this.root.add(targetGroup);
      this.disposables.push(discGeo, discMat, mainRingGeo, mainRingMat, arcMat);

      return { tickGroup, discMat };
    };

    // Keeper Save Circle (electric cyan) & Striker Shot Circle (championship gold)
    const saveReticle = buildCircularReticle('#38BDF8', 0.08, this.saveZoneGroup, false);
    const shotReticle = buildCircularReticle('#FACC15', 0.14, this.shotZoneGroup, true);
    this.saveOuterTickRing = saveReticle.tickGroup;
    this.shotOuterTickRing = shotReticle.tickGroup;
    this.saveGlowMat = saveReticle.discMat;
    this.shotGlowMat = shotReticle.discMat;
  }

  public goalRegionToWorldCenter(region: GoalRegion): { x: number; y: number } {
    const x = region.x * (this.goalWidth / 2);
    const y = THREE.MathUtils.clamp(((region.y + 1) / 2) * this.goalHeight, 0.2, this.goalHeight - 0.12);
    return { x, y };
  }

  public updateGoalZones(
    shotArea: GoalRegion,
    saveArea: GoalRegion,
    showShot: boolean,
    showSave: boolean,
  ): void {
    const halfW = this.goalWidth / 2;
    const halfH = this.goalHeight / 2;

    this.shotZoneGroup.visible = showShot;
    if (showShot) {
      const sx = shotArea.x * halfW;
      const sy = ((shotArea.y + 1) / 2) * this.goalHeight;
      const radius = Math.max(0.28, (shotArea.rx * halfW + shotArea.ry * halfH) * 0.5);
      this.shotZoneGroup.position.set(sx, sy, 0.14);
      this.shotZoneGroup.scale.set(radius, radius, 1);
    }

    this.saveZoneGroup.visible = showSave;
    if (showSave) {
      const kx = saveArea.x * halfW;
      const ky = ((saveArea.y + 1) / 2) * this.goalHeight;
      const radius = Math.max(0.32, (saveArea.rx * halfW + saveArea.ry * halfH) * 0.5);
      this.saveZoneGroup.position.set(kx, ky, 0.08);
      this.saveZoneGroup.scale.set(radius, radius, 1);
    }
  }

  private createFloodlightBeamTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(210, 235, 255, 0.36)');
    grad.addColorStop(0.35, 'rgba(180, 220, 255, 0.12)');
    grad.addColorStop(1, 'rgba(140, 200, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(canvas);
    this.disposables.push(tex);
    return tex;
  }

  private createBroadcastStadium(homeTeam: TeamConfig, awayTeam: TeamConfig): void {
    const preset = this.theme.lightingPreset ?? 'night';
    const concreteMat = new THREE.MeshStandardMaterial({
      color: this.theme.standColor,
      roughness: 0.85,
      metalness: 0.1,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.42,
      metalness: 0.72,
    });
    const roofCanopyMat = new THREE.MeshStandardMaterial({
      color: '#090F1C',
      roughness: 0.55,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const fasciaLedMat = new THREE.MeshStandardMaterial({
      color: this.theme.standAccentColor,
      emissive: new THREE.Color(this.theme.standAccentColor),
      emissiveIntensity: preset === 'night' ? 1.5 : 0.7,
      roughness: 0.3,
    });
    const cyanRibbonMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: new THREE.Color('#38BDF8'),
      emissiveIntensity: preset === 'night' ? 1.35 : 0.5,
      roughness: 0.3,
    });

    // Animated scrolling LED perimeter ad-boards
    this.ledBannerTexture = this.assets.createLedBannerTexture(homeTeam, awayTeam, this.theme);
    const ledBoardMat = new THREE.MeshStandardMaterial({
      map: this.ledBannerTexture,
      emissive: new THREE.Color('#FFFFFF'),
      emissiveMap: this.ledBannerTexture,
      emissiveIntensity: preset === 'night' ? 1.05 : 0.45,
      roughness: 0.35,
      metalness: 0.1,
    });
    const boardBackingMat = new THREE.MeshStandardMaterial({
      color: '#070B12',
      roughness: 0.7,
      metalness: 0.3,
    });

    const homeFlagMat = new THREE.MeshStandardMaterial({
      map: this.assets.getFlagTexture(homeTeam),
      roughness: 0.65,
    });
    const awayFlagMat = new THREE.MeshStandardMaterial({
      map: this.assets.getFlagTexture(awayTeam),
      roughness: 0.65,
    });

    this.disposables.push(
      concreteMat,
      steelMat,
      roofCanopyMat,
      fasciaLedMat,
      cyanRibbonMat,
      ledBoardMat,
      boardBackingMat,
      homeFlagMat,
      awayFlagMat,
    );

    // 1. Continuous LED Perimeter Ad-Boards behind goal & along touchlines
    const backLedGeo = new THREE.PlaneGeometry(42, 1.05);
    const backLed = new THREE.Mesh(backLedGeo, ledBoardMat);
    backLed.position.set(0, 0.58, -5.6);
    const backLedFrame = new THREE.Mesh(new THREE.BoxGeometry(42.4, 1.15, 0.25), boardBackingMat);
    backLedFrame.position.set(0, 0.58, -5.75);
    this.root.add(backLed, backLedFrame);
    this.disposables.push(backLedGeo, backLedFrame.geometry);

    // Left & right touchline LED boards
    const sideLedGeo = new THREE.PlaneGeometry(34, 1.05);
    const leftLed = new THREE.Mesh(sideLedGeo, ledBoardMat);
    leftLed.rotation.y = Math.PI / 2;
    leftLed.position.set(-22.2, 0.58, 11.4);
    const rightLed = new THREE.Mesh(sideLedGeo, ledBoardMat);
    rightLed.rotation.y = -Math.PI / 2;
    rightLed.position.set(22.2, 0.58, 11.4);
    this.root.add(leftLed, rightLed);
    this.disposables.push(sideLedGeo);

    // 2. Multi-Tier Grandstands behind Goal (Lower Bowl + LED Mid Fascia + Upper Tier + Roof Canopy)
    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rotX = 0,
    ) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rotX;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this.disposables.push(geo);
    };

    // Lower deck behind goal (4 stepped rows)
    for (let tier = 0; tier < 4; tier++) {
      addBox(56, 1.5, 2.7, 0, 0.75 + tier * 1.4, -10.5 - tier * 2.55, concreteMat);
    }
    // Glowing mid-tier Champions fascia ribbon
    addBox(56, 0.52, 0.45, 0, 6.75, -18.8, fasciaLedMat);
    // Team nation banners flanking the mid-tier fascia
    const bannerGeo = new THREE.PlaneGeometry(5.2, 2.6);
    const leftBanner = new THREE.Mesh(bannerGeo, homeFlagMat);
    leftBanner.position.set(-18, 8.6, -20.2);
    const rightBanner = new THREE.Mesh(bannerGeo, awayFlagMat);
    rightBanner.position.set(18, 8.6, -20.2);
    this.root.add(leftBanner, rightBanner);
    this.disposables.push(bannerGeo);

    // Upper deck behind goal (3 higher tiers)
    for (let tier = 0; tier < 3; tier++) {
      addBox(60, 1.8, 3.0, 0, 8.4 + tier * 1.75, -21.8 - tier * 2.8, concreteMat);
    }
    // Upper sky-ribbon & cantilevered stadium roof canopy with trusses
    addBox(62, 0.36, 0.4, 0, 14.3, -27.5, cyanRibbonMat);
    addBox(64, 0.65, 13.5, 0, 16.5, -23.5, roofCanopyMat, 0.08);
    // Steel roof truss ribs
    for (let x = -28; x <= 28; x += 7) {
      addBox(0.38, 1.1, 13.8, x, 16.0, -23.5, steelMat, 0.08);
      // Rear vertical stadium column
      addBox(0.55, 16.5, 0.55, x, 8.2, -30.0, steelMat);
    }

    // Left & Right Wing Grandstands + Overhang Canopies
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier++) {
        addBox(3.0, 1.65, 58, side * (26.5 + tier * 2.9), 0.85 + tier * 1.6, 4, concreteMat);
      }
      addBox(0.42, 0.45, 58, side * 32.8, 6.4, 4, fasciaLedMat);
      addBox(9.5, 0.55, 58, side * 31.5, 14.5, 4, roofCanopyMat);
    }

    // 3. Four Towering Stadium Floodlight Pylons + Emissive LED Banks + Volumetric Light Beams
    const poleGeo = new THREE.CylinderGeometry(0.32, 0.52, 26, 12);
    const headFrameGeo = new THREE.BoxGeometry(5.6, 2.5, 0.7);
    const lampBankGeo = new THREE.PlaneGeometry(5.1, 2.0);
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: new THREE.Color('#FFFDF0'),
      emissiveIntensity: preset === 'night' ? 2.4 : 1.1,
      roughness: 0.15,
    });
    const beamTex = this.createFloodlightBeamTexture();
    const beamGeo = new THREE.ConeGeometry(7.2, 34, 20, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: preset === 'night' ? 0.34 : preset === 'sunset' ? 0.14 : 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(poleGeo, headFrameGeo, lampBankGeo, lampMat, beamGeo, beamMat);

    const towerCoords: Array<[number, number, number]> = [
      [-28, -22, Math.PI * 0.24],
      [28, -22, -Math.PI * 0.24],
      [-29, 24, Math.PI * 0.74],
      [29, 24, -Math.PI * 0.74],
    ];

    for (const [tx, tz, ry] of towerCoords) {
      const pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.set(tx, 13, tz);

      const headGroup = new THREE.Group();
      headGroup.position.set(tx, 25.5, tz);
      headGroup.rotation.y = ry;
      headGroup.rotation.x = 0.28;

      const frame = new THREE.Mesh(headFrameGeo, steelMat);
      const bank = new THREE.Mesh(lampBankGeo, lampMat);
      bank.position.z = 0.38;
      headGroup.add(frame, bank);

      if (preset !== 'day') {
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(0, 0, 16.5);
        beam.rotation.x = -Math.PI / 2;
        headGroup.add(beam);
      }

      this.root.add(pole, headGroup);
    }

    // 4. Instanced 3D Broadcast Stadium Crowd (single draw call!)
    const crowdGeo = new THREE.CapsuleGeometry(0.24, 0.44, 4, 8);
    const crowdMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.85,
      metalness: 0.02,
    });
    this.disposables.push(crowdGeo, crowdMat);

    const palette = [
      new THREE.Color(homeTeam.primaryColor),
      new THREE.Color(homeTeam.secondaryColor),
      new THREE.Color(awayTeam.primaryColor),
      new THREE.Color('#E2E8F0'),
      new THREE.Color('#1E293B'),
      new THREE.Color('#334155'),
      new THREE.Color('#FACC15'),
    ];

    // Behind-goal lower & upper decks
    for (let tier = 0; tier < 4; tier++) {
      const y = 1.95 + tier * 1.4;
      const z = -10.5 - tier * 2.55;
      for (let x = -25; x <= 25; x += 1.05) {
        if (Math.random() < 0.12) continue;
        this.crowdBasePositions.push({
          x: x + (Math.random() - 0.5) * 0.28,
          y,
          z,
          phase: Math.random() * Math.PI * 2,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }
    for (let tier = 0; tier < 3; tier++) {
      const y = 9.8 + tier * 1.75;
      const z = -21.8 - tier * 2.8;
      for (let x = -27; x <= 27; x += 1.2) {
        if (Math.random() < 0.16) continue;
        this.crowdBasePositions.push({
          x: x + (Math.random() - 0.5) * 0.3,
          y,
          z,
          phase: Math.random() * Math.PI * 2,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }

    // Side stand spectators
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier++) {
        const x = side * (26.5 + tier * 2.9);
        const y = 2.1 + tier * 1.6;
        for (let z = -14; z <= 22; z += 1.45) {
          if (Math.random() < 0.18) continue;
          this.crowdBasePositions.push({
            x,
            y,
            z,
            phase: Math.random() * Math.PI * 2,
            color: palette[Math.floor(Math.random() * palette.length)],
          });
        }
      }
    }

    this.crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, this.crowdBasePositions.length);
    this.crowdMesh.frustumCulled = false;
    this.crowdBasePositions.forEach((p, idx) => {
      this.crowdDummy.position.set(p.x, p.y, p.z);
      this.crowdDummy.updateMatrix();
      this.crowdMesh!.setMatrixAt(idx, this.crowdDummy.matrix);
      this.crowdMesh!.setColorAt(idx, p.color);
    });
    this.crowdMesh.instanceMatrix.needsUpdate = true;
    if (this.crowdMesh.instanceColor) this.crowdMesh.instanceColor.needsUpdate = true;
    this.root.add(this.crowdMesh);

    // 5. Upper-Deck Broadcast Camera Flash Sparkles (adds electric Champions League atmosphere)
    if (preset !== 'day') {
      const flashCount = 28;
      const flashGeo = new THREE.PlaneGeometry(0.55, 0.55);
      const flashTex = this.createRadialDiscTexture('#FFFFFF', 1.0, 0.25);
      const flashMat = new THREE.MeshBasicMaterial({
        map: flashTex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);
      this.flashMesh.frustumCulled = false;
      for (let i = 0; i < flashCount; i++) {
        this.flashes.push({
          x: (Math.random() * 2 - 1) * 26,
          y: 2.5 + Math.random() * 11,
          z: -10.5 - Math.random() * 16,
          timer: 0,
          cooldown: Math.random() * 2.8,
        });
        this.flashDummy.scale.setScalar(0.0001);
        this.flashDummy.updateMatrix();
        this.flashMesh.setMatrixAt(i, this.flashDummy.matrix);
      }
      this.flashMesh.instanceMatrix.needsUpdate = true;
      this.root.add(this.flashMesh);
      this.disposables.push(flashGeo, flashMat);
    }
  }

  triggerNetRipple(x: number, y: number, strength = 0.72): void {
    this.netRippleCenter.set(
      THREE.MathUtils.clamp(x, -this.goalWidth / 2, this.goalWidth / 2),
      THREE.MathUtils.clamp(y - this.goalHeight / 2, -this.goalHeight / 2, this.goalHeight / 2),
    );
    this.netRippleStrength = strength;
    this.netRippleTime = 0;
  }

  triggerCrowdCheer(excitement = 1.0): void {
    this.crowdExcitement = Math.max(this.crowdExcitement, excitement);
  }

  update(deltaTime: number, elapsedTime: number): void {
    // Scroll LED perimeter ad-boards smoothly
    if (this.ledBannerTexture) {
      this.ledBannerTexture.offset.x = (this.ledBannerTexture.offset.x + deltaTime * 0.1) % 1;
    }

    // Rotate holographic goal reticle outer tick rings
    if (this.shotOuterTickRing && this.shotZoneGroup.visible) {
      this.shotOuterTickRing.rotation.z = elapsedTime * 0.75;
      if (this.shotGlowMat) {
        this.shotGlowMat.opacity = 0.82 + Math.sin(elapsedTime * 4.5) * 0.14;
      }
    }
    if (this.saveOuterTickRing && this.saveZoneGroup.visible) {
      this.saveOuterTickRing.rotation.z = -elapsedTime * 0.65;
      if (this.saveGlowMat) {
        this.saveGlowMat.opacity = 0.82 + Math.cos(elapsedTime * 4.2) * 0.14;
      }
    }

    // Update net ripple spring
    if (this.backNetGeo && this.backNetRestPos && this.netRippleStrength > 0.005) {
      this.netRippleTime += deltaTime;
      this.netRippleStrength *= Math.pow(0.08, deltaTime);
      const posAttr = this.backNetGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const vx = this.backNetRestPos[i];
        const vy = this.backNetRestPos[i + 1];
        const dist = Math.hypot(vx - this.netRippleCenter.x, vy - this.netRippleCenter.y);
        const falloff = Math.exp(-dist * 0.55);
        const wave = Math.cos(this.netRippleTime * 19 - dist * 2.6) * this.netRippleStrength * falloff;
        arr[i + 2] = this.backNetRestPos[i + 2] - Math.abs(wave) * 0.78 - wave * 0.28;
      }
      posAttr.needsUpdate = true;
    }

    // Update instanced cheering crowd (zero GC per frame)
    if (this.crowdMesh && this.crowdBasePositions.length > 0) {
      this.crowdExcitement = Math.max(0, this.crowdExcitement - deltaTime * 0.42);
      const bounceAmp = 0.035 + this.crowdExcitement * 0.38;
      const speed = 2.4 + this.crowdExcitement * 7.8;
      for (let i = 0; i < this.crowdBasePositions.length; i++) {
        const p = this.crowdBasePositions[i];
        const hop = Math.abs(Math.sin(elapsedTime * speed + p.phase)) * bounceAmp;
        this.crowdDummy.position.set(p.x, p.y + hop, p.z);
        this.crowdDummy.updateMatrix();
        this.crowdMesh.setMatrixAt(i, this.crowdDummy.matrix);
      }
      this.crowdMesh.instanceMatrix.needsUpdate = true;
    }

    // Update stadium camera flash sparkles
    if (this.flashMesh && this.flashes.length > 0) {
      const rateBoost = 1 + this.crowdExcitement * 3.5;
      for (let i = 0; i < this.flashes.length; i++) {
        const f = this.flashes[i];
        if (f.timer > 0) {
          f.timer -= deltaTime;
          const s = Math.max(0.0001, Math.sin((f.timer / 0.14) * Math.PI) * 1.25);
          this.flashDummy.position.set(f.x, f.y, f.z);
          this.flashDummy.scale.setScalar(s);
        } else {
          f.cooldown -= deltaTime * rateBoost;
          if (f.cooldown <= 0) {
            f.timer = 0.14;
            f.cooldown = 0.8 + Math.random() * 2.8;
            f.x = (Math.random() * 2 - 1) * 26;
            f.y = 2.5 + Math.random() * 11;
            f.z = -10.5 - Math.random() * 16;
          }
          this.flashDummy.scale.setScalar(0.0001);
        }
        this.flashDummy.updateMatrix();
        this.flashMesh.setMatrixAt(i, this.flashDummy.matrix);
      }
      this.flashMesh.instanceMatrix.needsUpdate = true;
    }
  }

  getGoalBounds(): GoalBounds {
    return this.goalBounds;
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
    if (this.crowdMesh) {
      this.crowdMesh.dispose();
      this.crowdMesh = null;
    }
    if (this.flashMesh) {
      this.flashMesh.dispose();
      this.flashMesh = null;
    }
  }
}
