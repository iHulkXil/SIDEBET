/**
 * SIDEBET Champions Broadcast 3D Penalty Shootout Engine
 * - ACESFilmic tone mapping + RoomEnvironment PMREM IBL
 * - Selective GPU UnrealBloomPass (bypassed cleanly on software WebGL with afterDraw pacing)
 * - Locked single behind-striker camera with FOV micro-zoom, impact shake & 0.35s slow-motion beat
 * - Overlapping circular Shot/Save goal zones strictly controlling save probability
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { AssetManager } from '../assets/AssetManager';
import type {
  GoalRegion,
  MatchPhase,
  MatchStateSnapshot,
  ShootoutMatchConfig,
  ShotOutcome,
  ShotRecord,
  TeamConfig,
  TurnRole,
} from '../types';
import {
  Controls,
  DEFAULT_SAVE_REGION,
  DEFAULT_SHOT_REGION,
  type ShootPayload,
} from '../utils/Controls';
import {
  calculateGoalRegionOverlap,
  checkGoalLineCross,
} from '../utils/Physics';
import { Ball } from './Ball';
import { Goalkeeper } from './Goalkeeper';
import { Level } from './Level';
import { Player } from './Player';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class Game {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private level!: Level;
  private ball!: Ball;
  private player!: Player;
  private goalkeeper!: Goalkeeper;
  public controls: Controls;

  private config: ShootoutMatchConfig;
  private homeTeam: TeamConfig;
  private awayTeam: TeamConfig;

  private phase: MatchPhase = 'ready';
  private activeTeamIndex: 0 | 1 = 0;
  private activeControlRole: TurnRole = 'shoot';
  private round = 1;
  private kicksTaken: [number, number] = [0, 0];
  private scores: [number, number] = [0, 0];
  private history: ShotRecord[] = [];

  // Arcade 1..100 mode state
  private currentLevel = 1;
  private readonly maxLevel = 100;
  private readonly levelGoalsRequired = 3;
  private readonly arcadeMaxShots = 5;
  private levelGoals = 0;
  private arcadeShotsTaken = 0;

  // Dual overlapping circular goal-region state
  private currentShotArea: GoalRegion = { ...DEFAULT_SHOT_REGION };
  private currentSaveArea: GoalRegion = { ...DEFAULT_SAVE_REGION };
  private revealShotArea = true;
  private revealSaveArea = false;
  private lastOverlapRatio: number | null = null;
  private lastSaveProbability: number | null = null;
  private pendingPassPlayShot: { shotArea: GoalRegion; power: number } | null = null;
  private shotWillBeSaved = false;
  private shotSaveTriggered = false;

  // Per-shot & broadcast motion-graphic state
  private shotResolved = false;
  private ballEnteredGoal = false;
  private goalNetImpacted = false;
  private ballFlightElapsed = 0;
  private lastShotSpeedKmh = 0;
  private lastHitPost = false;
  private bannerSeq = 0;
  private bannerEvent: MatchStateSnapshot['bannerEvent'] = null;
  private countdownSeconds: number | null = null;
  private countdownTimerId: number | null = null;
  private lastOutcome: ShotOutcome | null = null;
  private statusMessage = 'Position Shot Circle · Hold Space or Shoot';
  private subMessage = 'Best of 5 penalties + Sudden Death';
  private handoffNextPlayerLabel: string | null = null;
  private winnerTeamIndex: 0 | 1 | 'draw' | null = null;
  private winReason: string | null = null;

  // Locked single behind-striker camera + subtle FOV micro-zoom + impact shake + slow-mo hit-stop
  private readonly baseFov = 60;
  private readonly fixedCamPos = new THREE.Vector3(0, 3.0, 18.1);
  private readonly fixedCamLookAt = new THREE.Vector3(0, 1.18, 0);
  private camTargetPos = new THREE.Vector3(0, 3.0, 18.1);
  private camLookAtCurrent = new THREE.Vector3(0, 1.18, 0);
  private camLookAtTarget = new THREE.Vector3(0, 1.18, 0);
  private cameraShake = 0;
  private slowMoFactor = 1.0;
  private slowMoHoldTimer = 0;

  // Pre-allocated raycast helpers for clicking/dragging directly on 3D goal
  private raycaster = new THREE.Raycaster();
  private rayNdc = new THREE.Vector2();
  private goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private rayHitPoint = new THREE.Vector3();

  // Impact & turf particles
  private particles: Particle[] = [];
  private particleGeo = new THREE.IcosahedronGeometry(0.085, 0);

  // Lifecycle & timers
  private rafId: number | null = null;
  private swTimeoutId: number | null = null;
  private lastFrameTime = performance.now();
  private elapsedTime = 0;
  private activeTimers = new Set<number>();
  private disposed = false;

  private onStateChange?: (snapshot: MatchStateSnapshot) => void;
  private onMatchFinish?: (snapshot: MatchStateSnapshot) => void;

  private container: HTMLElement;
  private assets: AssetManager;
  private isSoftwareGl = false;

  constructor(options: {
    container: HTMLElement;
    assets: AssetManager;
    config: ShootoutMatchConfig;
    onStateChange?: (snapshot: MatchStateSnapshot) => void;
    onMatchFinish?: (snapshot: MatchStateSnapshot) => void;
  }) {
    this.container = options.container;
    this.assets = options.assets;
    this.config = options.config;
    this.onStateChange = options.onStateChange;
    this.onMatchFinish = options.onMatchFinish;

    this.homeTeam = this.assets.getTeam(this.config.homeTeamCode);
    this.awayTeam = this.assets.getTeam(this.config.awayTeamCode);
    this.assets.soundEnabled = this.config.soundEnabled;

    this.controls = new Controls();
    this.controls.setCallbacks({
      onShoot: (payload) => this.handlePlayerShoot(payload),
      onSaveConfirm: (saveArea) => this.handleSaveZoneConfirmed(saveArea),
      onChange: () => this.syncRegionsFromControls(),
    });

    this.createScene();
    this.initEntities();
    this.setupTurn(false);
    this.scheduleNextFrame();
  }

  private detectSoftwareGl(): boolean {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.statusMessage = 'Restoring 3D Arena...';
    this.subMessage = 'Graphics context paused — waiting for recovery';
    this.emitSnapshot();
  };

  private handleContextRestored = () => {
    this.onResize();
    this.emitSnapshot();
  };

  private createScene(): void {
    this.scene = new THREE.Scene();
    this.isSoftwareGl = this.detectSoftwareGl();

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(this.baseFov, width / height, 0.1, 420);
    this.camera.position.copy(this.fixedCamPos);
    this.camera.lookAt(this.fixedCamLookAt);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Configure anisotropy for crisp stadium turf & ball textures
    this.assets.setMaxAnisotropy(
      this.isSoftwareGl ? 2 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    );

    // Procedural PMREM studio/stadium environment reflections (works cleanly on both GPU & SwiftShader)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      this.scene.environment = null;
    }

    // Selective GPU post-processing: crisp floodlight, LED board & holographic reticle bloom
    if (!this.isSoftwareGl) {
      try {
        this.composer = new EffectComposer(this.renderer);
        this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.composer.setSize(width, height);

        const renderPass = new RenderPass(this.scene, this.camera);
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.38, 0.32, 0.9);
        const outputPass = new OutputPass();

        this.composer.addPass(renderPass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(outputPass);
      } catch {
        this.composer = null;
        this.bloomPass = null;
      }
    }

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.container.appendChild(this.renderer.domElement);

    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(this.container);
  }

  private onResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  }

  private initEntities(): void {
    const stadium = this.assets.getStadium(this.config.stadiumId);
    const ballTheme = this.assets.getBallTheme(this.config.ballId);
    this.level = new Level(this.scene, this.assets, stadium, this.homeTeam, this.awayTeam);
    this.ball = new Ball(this.scene, this.assets, ballTheme);

    const homeStriker = this.assets.getCharacter(this.config.homeStrikerId);
    const awayKeeper = this.assets.getCharacter(this.config.awayKeeperId);

    this.player = new Player(this.scene, this.assets, this.controls, homeStriker, this.homeTeam);
    this.goalkeeper = new Goalkeeper(
      this.scene,
      this.assets,
      awayKeeper,
      this.awayTeam,
      this.getAdjustedDifficulty(),
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private getAdjustedDifficulty(): number {
    if (this.config.mode === 'arcade-shoot' || this.config.mode === 'arcade-save') {
      return Math.min(100, this.config.difficulty + (this.currentLevel - 1) * 5);
    }
    return this.config.difficulty;
  }

  private scheduleTimer(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.activeTimers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.activeTimers.add(id);
    return id;
  }

  private clearCountdownTimer(): void {
    if (this.countdownTimerId !== null) {
      window.clearTimeout(this.countdownTimerId);
      this.activeTimers.delete(this.countdownTimerId);
      this.countdownTimerId = null;
    }
  }

  private clearAllTimers(): void {
    this.clearCountdownTimer();
    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers.clear();
  }

  private triggerSlowMo(holdSeconds = 0.34, factor = 0.26): void {
    this.slowMoFactor = factor;
    this.slowMoHoldTimer = Math.max(this.slowMoHoldTimer, holdSeconds);
  }

  private syncRegionsFromControls(): void {
    if (this.phase === 'ready' || this.phase === 'countdown') {
      if (this.controls.usePrimaryWasd) {
        this.currentShotArea = { ...this.controls.shotArea };
        this.currentSaveArea = { ...this.controls.saveArea };
        this.goalkeeper?.setPreviewTargetX(this.currentSaveArea.x);
      } else if (this.activeControlRole === 'shoot') {
        this.currentShotArea = { ...this.controls.shotArea };
      } else {
        this.currentSaveArea = { ...this.controls.saveArea };
        this.goalkeeper?.setPreviewTargetX(this.currentSaveArea.x);
      }
      this.level?.updateGoalZones(
        this.currentShotArea,
        this.currentSaveArea,
        this.revealShotArea,
        this.revealSaveArea,
      );
    }
    this.emitSnapshot();
  }

  public setSoundEnabled(enabled: boolean): void {
    this.config.soundEnabled = enabled;
    this.assets.soundEnabled = enabled;
  }

  public setActiveZoneFromNormalized(x: number, y: number, targetRole?: TurnRole): void {
    const role = targetRole ?? this.activeControlRole;
    if (role === 'shoot') {
      if (this.phase !== 'ready' || (this.activeControlRole !== 'shoot' && !this.controls.usePrimaryWasd)) {
        return;
      }
      this.controls.setShotAreaCenter(x, y);
    } else {
      if (
        (this.phase !== 'ready' && this.phase !== 'countdown') ||
        (this.activeControlRole !== 'save' && !this.controls.usePrimaryWasd)
      ) {
        return;
      }
      this.controls.setSaveAreaCenter(x, y);
    }
  }

  public setGoalZoneFromClientPoint(clientX: number, clientY: number, roleOverride?: TurnRole): void {
    if (!this.renderer || !this.level) return;
    if (this.phase !== 'ready' && this.phase !== 'countdown') return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.rayNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.rayNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.rayNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.goalPlane, this.rayHitPoint);
    if (!hit) return;

    const nx = THREE.MathUtils.clamp(hit.x / (this.level.goalWidth / 2), -1, 1);
    const ny = THREE.MathUtils.clamp((hit.y / this.level.goalHeight) * 2 - 1, -0.95, 0.95);
    this.setActiveZoneFromNormalized(nx, ny, roleOverride);
  }

  public startTouchPower(): void {
    if (this.phase !== 'ready' || this.activeControlRole !== 'shoot') return;
    this.controls.startPowerBar();
  }

  public releaseTouchShot(): void {
    if (this.phase !== 'ready' || this.activeControlRole !== 'shoot') return;
    this.controls.releaseShot();
  }

  public confirmTouchSaveZone(): void {
    if (this.activeControlRole !== 'save') return;
    if (this.phase !== 'ready' && this.phase !== 'countdown') return;
    this.handleSaveZoneConfirmed({ ...this.currentSaveArea });
  }

  public confirmHandoff(): void {
    if (this.phase !== 'handoff') return;
    this.handoffNextPlayerLabel = null;

    if (this.pendingPassPlayShot) {
      this.phase = 'ready';
      this.activeControlRole = 'save';
      this.controls.role = 'save';
      this.controls.enabled = true;
      this.revealShotArea = false;
      this.revealSaveArea = true;
      this.player.setAimHelpersVisible(false);
      this.goalkeeper.setPlayerControlled(true);

      const defTeam = this.activeTeamIndex === 0 ? this.awayTeam : this.homeTeam;
      const defLabel = this.activeTeamIndex === 0 ? 'Player 2' : 'Player 1';
      this.statusMessage = `${defLabel} (${defTeam.shortName}) · Place Save Circle`;
      this.subMessage = 'Drag on goal or pad, then Lock Save Circle to face the shot';
      this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, false, true);
      this.assets.playSound('whistle');
      this.emitSnapshot();
      return;
    }

    if (this.activeControlRole === 'save') {
      this.startAiAutoShotCountdown();
    } else {
      this.phase = 'ready';
      this.controls.enabled = true;
      this.controls.resetState();
      this.currentShotArea = { ...this.controls.shotArea };
      this.currentSaveArea = { ...this.controls.saveArea };
      this.revealShotArea = true;
      this.revealSaveArea = false;
      this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, true, false);
      this.statusMessage =
        this.activeTeamIndex === 0
          ? `${this.homeTeam.shortName} (P1) · Place Shot Circle`
          : `${this.awayTeam.shortName} (P2) · Place Shot Circle`;
      this.subMessage = 'Position Shot Circle & hold Space / Shoot to strike';
      this.assets.playSound('whistle');
      this.emitSnapshot();
    }
  }

  public advanceNextArcadeLevel(): void {
    if (this.phase !== 'level-complete') return;
    if (this.currentLevel < this.maxLevel) {
      this.currentLevel += 1;
    }
    this.levelGoals = 0;
    this.arcadeShotsTaken = 0;
    this.goalkeeper.setDifficulty(this.getAdjustedDifficulty());
    this.setupTurn(false);
  }

  public restartMatch(): void {
    this.clearAllTimers();
    this.round = 1;
    this.activeTeamIndex = 0;
    this.kicksTaken = [0, 0];
    this.scores = [0, 0];
    this.history = [];
    this.currentLevel = 1;
    this.levelGoals = 0;
    this.arcadeShotsTaken = 0;
    this.pendingPassPlayShot = null;
    this.lastOutcome = null;
    this.lastHitPost = false;
    this.bannerEvent = null;
    this.lastOverlapRatio = null;
    this.lastSaveProbability = null;
    this.winnerTeamIndex = null;
    this.winReason = null;
    this.slowMoFactor = 1;
    this.slowMoHoldTimer = 0;
    this.goalkeeper.setDifficulty(this.getAdjustedDifficulty());
    this.setupTurn(false);
  }

  private async syncActiveKitsForTurn(): Promise<void> {
    const kickingTeam = this.activeTeamIndex === 0 ? this.homeTeam : this.awayTeam;
    const defendingTeam = this.activeTeamIndex === 0 ? this.awayTeam : this.homeTeam;
    const strikerProfile = this.assets.getCharacter(
      this.activeTeamIndex === 0 ? this.config.homeStrikerId : this.config.awayStrikerId,
    );
    const keeperProfile = this.assets.getCharacter(
      this.activeTeamIndex === 0 ? this.config.awayKeeperId : this.config.homeKeeperId,
    );

    await Promise.all([
      this.player.loadRig(strikerProfile, kickingTeam),
      this.goalkeeper.loadRig(keeperProfile, defendingTeam),
    ]);
  }

  /**
   * Maintain exact 3:1 aspect ratio (goalWidth 7.32m : goalHeight 2.44m) so the
   * keeper's Save Zone is always a crisp circle in 3D goal space.
   */
  private getKeeperZoneRadii(): { rx: number; ry: number } {
    const diff = this.getAdjustedDifficulty();
    const rx = THREE.MathUtils.lerp(0.20, 0.255, diff / 100);
    return {
      rx,
      ry: rx * 3,
    };
  }

  private setupTurn(promptHandoff: boolean): void {
    this.clearCountdownTimer();
    this.ball.reset();
    this.player.reset();
    this.goalkeeper.reset();
    this.shotResolved = false;
    this.shotWillBeSaved = false;
    this.shotSaveTriggered = false;
    this.ballEnteredGoal = false;
    this.goalNetImpacted = false;
    this.ballFlightElapsed = 0;
    this.lastHitPost = false;
    this.bannerEvent = null;
    this.countdownSeconds = null;
    this.pendingPassPlayShot = null;
    this.lastOverlapRatio = null;
    this.lastSaveProbability = null;
    this.slowMoFactor = 1.0;
    this.slowMoHoldTimer = 0;

    const { rx: saveRx, ry: saveRy } = this.getKeeperZoneRadii();
    this.controls.resetState(DEFAULT_SHOT_REGION.rx, DEFAULT_SHOT_REGION.ry, saveRx, saveRy);
    this.currentShotArea = { ...this.controls.shotArea };
    this.currentSaveArea = { ...this.controls.saveArea };

    const mode = this.config.mode;
    if (mode === 'arcade-shoot') {
      this.activeTeamIndex = 0;
      this.activeControlRole = 'shoot';
      this.controls.usePrimaryWasd = false;
      this.goalkeeper.setPlayerControlled(false);
      this.player.setAimHelpersVisible(true);
      this.revealShotArea = true;
      this.revealSaveArea = false;
    } else if (mode === 'arcade-save') {
      this.activeTeamIndex = 1;
      this.activeControlRole = 'save';
      this.controls.usePrimaryWasd = false;
      this.goalkeeper.setPlayerControlled(true);
      this.player.setAimHelpersVisible(false);
      this.revealShotArea = false;
      this.revealSaveArea = true;
    } else if (mode === 'shootout-ai') {
      this.activeControlRole = this.activeTeamIndex === 0 ? 'shoot' : 'save';
      this.controls.usePrimaryWasd = false;
      this.goalkeeper.setPlayerControlled(this.activeControlRole === 'save');
      this.player.setAimHelpersVisible(this.activeControlRole === 'shoot');
      this.revealShotArea = this.activeControlRole === 'shoot';
      this.revealSaveArea = this.activeControlRole === 'save';
    } else {
      if (this.config.local2pStyle === 'simultaneous') {
        this.activeControlRole = 'shoot';
        this.controls.usePrimaryWasd = true;
        this.goalkeeper.setPlayerControlled(true);
        this.player.setAimHelpersVisible(true);
        this.revealShotArea = true;
        this.revealSaveArea = true;
      } else {
        this.activeControlRole = 'shoot';
        this.controls.usePrimaryWasd = false;
        this.goalkeeper.setPlayerControlled(true);
        this.player.setAimHelpersVisible(true);
        this.revealShotArea = true;
        this.revealSaveArea = false;
      }
    }

    this.controls.role = this.activeControlRole;
    this.updateCameraForRole();
    void this.syncActiveKitsForTurn();

    if (
      promptHandoff &&
      this.config.mode === 'local-2p' &&
      this.config.local2pStyle === 'pass-and-play'
    ) {
      const nextTeam = this.activeTeamIndex === 0 ? this.homeTeam : this.awayTeam;
      const pLabel = this.activeTeamIndex === 0 ? 'Player 1' : 'Player 2';
      this.phase = 'handoff';
      this.controls.enabled = false;
      this.revealShotArea = false;
      this.revealSaveArea = false;
      this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, false, false);
      this.handoffNextPlayerLabel = `${pLabel} · ${nextTeam.name} (Striker)`;
      this.statusMessage = `Pass Controls to ${pLabel}`;
      this.subMessage = `${nextTeam.name} penalty kick — Round ${this.round}`;
      this.emitSnapshot();
      return;
    }

    this.handoffNextPlayerLabel = null;
    this.level.updateGoalZones(
      this.currentShotArea,
      this.currentSaveArea,
      this.revealShotArea,
      this.revealSaveArea,
    );

    if (this.activeControlRole === 'save') {
      this.startAiAutoShotCountdown();
    } else {
      this.phase = 'ready';
      this.controls.enabled = true;
      const kickerTeam = this.activeTeamIndex === 0 ? this.homeTeam : this.awayTeam;
      if (this.config.mode === 'local-2p' && this.config.local2pStyle === 'simultaneous') {
        this.statusMessage = `${kickerTeam.shortName} vs ${
          this.activeTeamIndex === 0 ? this.awayTeam.shortName : this.homeTeam.shortName
        } · Simultaneous Circle Duel`;
        this.subMessage = 'Striker (Gold): WASD + Space · Keeper (Cyan): Arrow Keys';
      } else {
        this.statusMessage = `${kickerTeam.name} · Aim Shot Circle`;
        this.subMessage = 'Drag on 3D Goal or Pad · Hold Space / Shoot for power';
      }
      this.assets.playSound('whistle');
      this.emitSnapshot();
    }
  }

  private updateCameraForRole(): void {
    // Keep behind-striker perspective while pulling slightly closer during GK saves for crisp goal readability
    if (this.activeControlRole === 'save') {
      this.camTargetPos.set(0, 2.55, 16.0);
      this.camLookAtTarget.set(0, 1.16, 0);
    } else {
      this.camTargetPos.copy(this.fixedCamPos);
      this.camLookAtTarget.copy(this.fixedCamLookAt);
    }
  }

  private startAiAutoShotCountdown(): void {
    this.clearCountdownTimer();
    this.phase = 'countdown';
    this.controls.enabled = true;
    this.revealShotArea = false;
    this.revealSaveArea = true;
    this.goalkeeper.setPreviewTargetX(this.currentSaveArea.x);
    this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, false, true);
    this.countdownSeconds = 5;
    this.statusMessage = 'Defend! Position Your Save Circle';
    this.subMessage = 'Drag on 3D Goal or Pad · Space locks your dive immediately';
    this.assets.playSound('tick');
    this.emitSnapshot();

    const step = (remaining: number) => {
      if (this.phase !== 'countdown') return;
      if (remaining <= 0) {
        this.countdownSeconds = null;
        this.triggerAiPenaltyKick({ ...this.currentSaveArea });
        return;
      }
      this.countdownSeconds = remaining;
      this.statusMessage = `Defend! Move Save Circle · Shot in ${remaining}`;
      this.assets.playSound('tick');
      this.emitSnapshot();
      this.countdownTimerId = this.scheduleTimer(() => step(remaining - 1), 1000);
    };

    this.countdownTimerId = this.scheduleTimer(() => step(4), 1000);
  }

  private chooseAiShotArea(diff: number): { shotArea: GoalRegion; power: number } {
    const cornerBias = THREE.MathUtils.lerp(0.45, 0.85, diff / 100);
    const x = (Math.random() * 2 - 1) * cornerBias;
    const y = THREE.MathUtils.clamp((Math.random() * 2 - 1) * 0.7, -0.72, 0.74);
    const power = THREE.MathUtils.clamp(0.58 + (diff / 100) * 0.34, 0.55, 0.96);
    return {
      shotArea: {
        x,
        y,
        rx: DEFAULT_SHOT_REGION.rx,
        ry: DEFAULT_SHOT_REGION.ry,
      },
      power,
    };
  }

  private chooseAiSaveArea(shotArea: GoalRegion, diff: number): GoalRegion {
    const { rx, ry } = this.getKeeperZoneRadii();
    const readAccuracy = THREE.MathUtils.lerp(0.28, 0.84, diff / 100);

    if (Math.random() < readAccuracy) {
      const jitterScale = (1 - readAccuracy) * 0.78;
      return {
        x: THREE.MathUtils.clamp(shotArea.x + (Math.random() * 2 - 1) * jitterScale, -0.82, 0.82),
        y: THREE.MathUtils.clamp(shotArea.y + (Math.random() * 2 - 1) * jitterScale * 0.78, -0.68, 0.72),
        rx,
        ry,
      };
    }

    const oppositeX = shotArea.x >= 0 ? -(0.32 + Math.random() * 0.48) : 0.32 + Math.random() * 0.48;
    const guessY = (Math.random() * 2 - 1) * 0.65;
    return {
      x: THREE.MathUtils.clamp(oppositeX, -0.82, 0.82),
      y: THREE.MathUtils.clamp(guessY, -0.68, 0.72),
      rx,
      ry,
    };
  }

  private triggerAiPenaltyKick(lockedSaveArea: GoalRegion): void {
    this.clearCountdownTimer();
    this.countdownSeconds = null;
    this.controls.enabled = false;
    const diff = this.getAdjustedDifficulty();
    const { shotArea, power } = this.chooseAiShotArea(diff);

    this.executePenaltyKick(shotArea, lockedSaveArea, power);
  }

  private handleSaveZoneConfirmed(saveArea: GoalRegion): void {
    if (this.activeControlRole !== 'save') return;
    this.currentSaveArea = { ...saveArea };

    if (this.phase === 'countdown') {
      this.triggerAiPenaltyKick(this.currentSaveArea);
    } else if (this.phase === 'ready' && this.pendingPassPlayShot) {
      const shot = this.pendingPassPlayShot;
      this.pendingPassPlayShot = null;
      this.controls.enabled = false;
      this.executePenaltyKick(shot.shotArea, this.currentSaveArea, shot.power);
    }
  }

  private handlePlayerShoot(payload: ShootPayload): void {
    if (this.phase !== 'ready') return;

    this.currentShotArea = { ...payload.shotArea };

    if (this.config.mode === 'local-2p' && this.config.local2pStyle === 'pass-and-play') {
      this.pendingPassPlayShot = {
        shotArea: { ...payload.shotArea },
        power: payload.power,
      };
      this.phase = 'handoff';
      this.controls.enabled = false;
      this.revealShotArea = false;
      this.revealSaveArea = false;
      this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, false, false);

      const defTeam = this.activeTeamIndex === 0 ? this.awayTeam : this.homeTeam;
      const defLabel = this.activeTeamIndex === 0 ? 'Player 2' : 'Player 1';
      this.handoffNextPlayerLabel = `${defLabel} · ${defTeam.name} (Keeper)`;
      this.statusMessage = `Shot Locked · Pass Controls to ${defLabel}`;
      this.subMessage = `${defLabel}: Position your Save Circle without peeking`;
      this.emitSnapshot();
      return;
    }

    this.controls.enabled = false;

    const diff = this.getAdjustedDifficulty();
    const chosenSaveArea =
      this.config.mode === 'local-2p' && this.config.local2pStyle === 'simultaneous'
        ? { ...this.controls.saveArea }
        : this.chooseAiSaveArea(this.currentShotArea, diff);

    this.executePenaltyKick(this.currentShotArea, chosenSaveArea, payload.power);
  }

  private executePenaltyKick(shotArea: GoalRegion, saveArea: GoalRegion, power: number): void {
    this.currentShotArea = { ...shotArea };
    this.currentSaveArea = { ...saveArea };
    this.revealShotArea = true;
    this.revealSaveArea = true;
    this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, true, true);

    const { overlapRatio, saveProbability } = calculateGoalRegionOverlap(
      this.currentShotArea,
      this.currentSaveArea,
      this.level.goalWidth,
      this.level.goalHeight,
    );
    this.lastOverlapRatio = overlapRatio;
    this.lastSaveProbability = saveProbability;

    this.phase = 'running-up';
    this.statusMessage = 'Run-Up Underway';
    this.subMessage = `Circle Overlap ${Math.round(overlapRatio * 100)}% · Save Chance ${Math.round(saveProbability * 100)}%`;
    this.emitSnapshot();

    this.player.startRunUp(() => {
      // Turf blade kickup burst at striker strike point
      this.spawnBurst(
        new THREE.Vector3(0, 0.12, 11.05),
        ['#15803D', '#22C55E', '#3F2E21', '#E2E8F0'],
        14,
        2.4,
      );
      this.launchBall(this.currentShotArea, this.currentSaveArea, power, saveProbability);
    });
  }

  private launchBall(
    shotArea: GoalRegion,
    saveArea: GoalRegion,
    power: number,
    saveProbability: number,
  ): void {
    this.phase = 'ball-flight';
    this.ballFlightElapsed = 0;
    this.shotResolved = false;
    this.shotSaveTriggered = false;
    this.ballEnteredGoal = false;
    this.lastHitPost = false;

    // Uniform random disk point inside the selected Shot Circle
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 0.44;
    const normX = shotArea.x + Math.cos(angle) * shotArea.rx * rad;
    const normY = shotArea.y + Math.sin(angle) * shotArea.ry * rad;

    const worldX = normX * (this.level.goalWidth / 2);
    const worldY = Math.max(0.24, ((normY + 1) / 2) * this.level.goalHeight);

    const halfW = this.level.goalWidth / 2;
    const isOnTarget =
      Math.abs(worldX) < halfW - 0.16 &&
      worldY >= 0.12 &&
      worldY < this.level.goalHeight - 0.12;

    // Save probability strictly governed by overlapping circles
    this.shotWillBeSaved = isOnTarget && Math.random() < saveProbability;

    this.ball.kickToTarget({ x: worldX, y: worldY }, power);
    this.lastShotSpeedKmh = this.ball.getSpeedKmh();
    this.assets.playSound('kick');

    // Keeper dives cleanly into their selected Save Circle
    this.scheduleTimer(() => {
      if (this.phase === 'ball-flight' && !this.shotResolved) {
        this.goalkeeper.diveToGoalRegion(saveArea, this.level.goalWidth, this.level.goalHeight);
      }
    }, 50);

    this.emitSnapshot();
  }

  private spawnBurst(
    pos: THREE.Vector3,
    colors: string[],
    count = 26,
    speedScale = 4.6,
  ): void {
    for (let i = 0; i < count; i++) {
      const hex = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      const speed = (0.45 + Math.random()) * speedScale;
      const angle = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        1.8 + Math.random() * (speedScale * 0.85),
        Math.sin(angle) * speed,
      );
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0, maxLife: 0.75 + Math.random() * 0.55 });
    }
  }

  private resolveShot(outcome: ShotOutcome): void {
    if (this.shotResolved) return;
    this.shotResolved = true;
    this.lastOutcome = outcome;
    this.phase = 'shot-result';
    this.controls.enabled = false;
    this.revealShotArea = true;
    this.revealSaveArea = true;
    this.level.updateGoalZones(this.currentShotArea, this.currentSaveArea, true, true);

    const isGoal = outcome === 'goal';
    this.player.playOutcomeReaction(isGoal);
    this.goalkeeper.playOutcomeReaction(outcome === 'saved');

    const overlapPct =
      this.lastOverlapRatio !== null ? Math.round(this.lastOverlapRatio * 100) : 0;
    const saveProbPct =
      this.lastSaveProbability !== null ? Math.round(this.lastSaveProbability * 100) : 0;
    const kickingTeam = this.activeTeamIndex === 0 ? this.homeTeam : this.awayTeam;

    if (outcome === 'goal') {
      this.assets.playSound('goal');
      this.level.triggerCrowdCheer(1.15);
      this.triggerSlowMo(0.32, 0.28);
      this.cameraShake = 0.11;
      this.spawnBurst(
        new THREE.Vector3(this.ball.getPosition().x, 1.35, -0.6),
        [kickingTeam.primaryColor, '#FACC15', '#FFFFFF'],
        32,
        5.2,
      );
    } else if (outcome === 'saved') {
      this.assets.playSound('save');
      this.level.triggerCrowdCheer(0.75);
      this.triggerSlowMo(0.36, 0.25);
      this.cameraShake = 0.16;
      this.spawnBurst(
        new THREE.Vector3(this.goalkeeper.getPosition().x, 1.1, 0.1),
        ['#38BDF8', '#4ADE80', '#FFFFFF'],
        24,
        4.4,
      );
    } else {
      this.assets.playSound('miss');
      if (this.lastHitPost) {
        this.triggerSlowMo(0.28, 0.34);
      }
    }

    const bannerType: 'goal' | 'saved' | 'post' | 'missed' =
      outcome === 'goal'
        ? 'goal'
        : outcome === 'saved'
        ? 'saved'
        : this.lastHitPost
        ? 'post'
        : 'missed';

    const headline =
      bannerType === 'goal'
        ? `${kickingTeam.shortName} GOAL!`
        : bannerType === 'saved'
        ? 'WORLD-CLASS SAVE!'
        : bannerType === 'post'
        ? 'OFF THE WOODWORK!'
        : 'OFF TARGET!';

    this.bannerEvent = {
      id: ++this.bannerSeq,
      type: bannerType,
      headline,
      subline: `${this.lastShotSpeedKmh} KM/H · ${overlapPct}% CIRCLE OVERLAP (${saveProbPct}% SAVE PROB)`,
      shotSpeedKmh: this.lastShotSpeedKmh,
      overlapPct,
    };

    // Record kick & update scores
    if (this.config.mode === 'arcade-shoot' || this.config.mode === 'arcade-save') {
      this.arcadeShotsTaken += 1;
      const playerSucceeded =
        (this.config.mode === 'arcade-shoot' && outcome === 'goal') ||
        (this.config.mode === 'arcade-save' && outcome !== 'goal');
      if (playerSucceeded) {
        this.scores[0] += 1;
        this.levelGoals += 1;
      } else {
        this.scores[1] += 1;
      }

      this.history.push({
        round: this.arcadeShotsTaken,
        teamIndex: this.activeTeamIndex,
        teamCode: kickingTeam.shortName,
        outcome,
        isSuddenDeath: false,
        shotSpeedKmh: this.lastShotSpeedKmh,
        overlapPct,
        saveProbPct,
      });

      this.statusMessage = headline;
      this.subMessage = `${this.lastShotSpeedKmh} km/h · Overlap ${overlapPct}% · Lv ${this.currentLevel}`;
      this.emitSnapshot();

      this.scheduleTimer(() => this.advanceArcadeState(), 2200);
      return;
    }

    // Shootout Match (5 penalties per team + Sudden Death)
    this.kicksTaken[this.activeTeamIndex] += 1;
    if (outcome === 'goal') {
      this.scores[this.activeTeamIndex] += 1;
    }

    this.history.push({
      round: this.round,
      teamIndex: this.activeTeamIndex,
      teamCode: kickingTeam.shortName,
      outcome,
      isSuddenDeath: this.round > 5,
      shotSpeedKmh: this.lastShotSpeedKmh,
      overlapPct,
      saveProbPct,
    });

    this.statusMessage = headline;
    this.subMessage = `${this.homeTeam.shortName} ${this.scores[0]} - ${this.scores[1]} ${this.awayTeam.shortName} · Overlap ${overlapPct}% (${saveProbPct}% save)`;
    this.emitSnapshot();

    this.scheduleTimer(() => this.advanceShootoutState(), 2200);
  }

  private advanceArcadeState(): void {
    if (this.arcadeShotsTaken >= this.arcadeMaxShots) {
      if (this.levelGoals >= this.levelGoalsRequired) {
        this.phase = 'level-complete';
        this.assets.playSound('win');
        this.statusMessage = `Level ${this.currentLevel} Cleared!`;
        this.subMessage = `${this.levelGoals}/${this.arcadeMaxShots} successful plays`;
        this.emitSnapshot();
      } else {
        this.phase = 'match-over';
        this.winnerTeamIndex = 1;
        this.winReason = `Arcade Run Ended at Level ${this.currentLevel} (${this.levelGoals}/${this.levelGoalsRequired} needed)`;
        this.statusMessage = 'Arcade Run Complete';
        this.subMessage = this.winReason;
        this.emitSnapshot();
        this.onMatchFinish?.(this.getSnapshot());
      }
      return;
    }

    this.setupTurn(false);
  }

  private advanceShootoutState(): void {
    const [k0, k1] = this.kicksTaken;
    const [s0, s1] = this.scores;

    if (this.round <= 5) {
      const rem0 = 5 - k0;
      const rem1 = 5 - k1;
      if (s0 > s1 + rem1) {
        this.finishMatch(0, `${this.homeTeam.name} wins ${s0}-${s1} with an insurmountable lead!`);
        return;
      }
      if (s1 > s0 + rem0) {
        this.finishMatch(1, `${this.awayTeam.name} wins ${s1}-${s0} with an insurmountable lead!`);
        return;
      }
      if (k0 === 5 && k1 === 5 && s0 !== s1) {
        const winner: 0 | 1 = s0 > s1 ? 0 : 1;
        const winTeam = winner === 0 ? this.homeTeam : this.awayTeam;
        this.finishMatch(winner, `${winTeam.name} wins ${s0}-${s1} after 5 penalties!`);
        return;
      }
    } else {
      if (k0 === k1 && s0 !== s1) {
        const winner: 0 | 1 = s0 > s1 ? 0 : 1;
        const winTeam = winner === 0 ? this.homeTeam : this.awayTeam;
        this.finishMatch(
          winner,
          `${winTeam.name} wins ${s0}-${s1} in Sudden Death (Round ${this.round})!`,
        );
        return;
      }
    }

    if (this.activeTeamIndex === 0) {
      this.activeTeamIndex = 1;
    } else {
      this.activeTeamIndex = 0;
      this.round += 1;
    }

    this.setupTurn(true);
  }

  private finishMatch(winnerIndex: 0 | 1, reason: string): void {
    this.phase = 'match-over';
    this.winnerTeamIndex = winnerIndex;
    this.winReason = reason;
    this.controls.enabled = false;
    this.statusMessage =
      winnerIndex === 0 ? `${this.homeTeam.name} Wins!` : `${this.awayTeam.name} Wins!`;
    this.subMessage = reason;
    this.assets.playSound('win');
    this.level.triggerCrowdCheer(1.4);
    this.emitSnapshot();
    this.onMatchFinish?.(this.getSnapshot());
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.swTimeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.swTimeoutId = window.setTimeout(cb, 80);
        }
      };
      this.swTimeoutId = window.setTimeout(poll, 5);
    } else {
      this.swTimeoutId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.animate);
    } else {
      this.rafId = requestAnimationFrame(this.animate);
    }
  }

  private animate = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Slow-motion impact beat damping
    if (this.slowMoHoldTimer > 0) {
      this.slowMoHoldTimer = Math.max(0, this.slowMoHoldTimer - rawDt);
    } else {
      this.slowMoFactor = THREE.MathUtils.damp(this.slowMoFactor, 1.0, 5.5, rawDt);
    }

    const simDt = rawDt * this.slowMoFactor;
    this.elapsedTime += simDt;

    this.updateScene(simDt, rawDt);

    if (this.composer && !this.isSoftwareGl) {
      try {
        this.composer.render();
      } catch {
        this.composer = null;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextFrame();
  };

  private updateScene(simDt: number, rawDt: number): void {
    this.level.update(simDt, this.elapsedTime);
    this.player.update(simDt);
    this.goalkeeper.update(simDt);

    if (this.phase === 'ball-flight') {
      this.ballFlightElapsed += simDt;

      const hitNet = this.ball.update(simDt, this.level.getGoalBounds(), this.ballEnteredGoal);
      if (hitNet && !this.goalNetImpacted) {
        this.goalNetImpacted = true;
        this.level.triggerNetRipple(this.ball.getPosition().x, this.ball.getPosition().y, 0.78);
      }

      if (!this.shotResolved) {
        const ballPos = this.ball.getPosition();

        // 1. Overlapping-circle-determined save as ball meets goal line
        if (this.shotWillBeSaved && !this.shotSaveTriggered && ballPos.z <= 0.48) {
          this.shotSaveTriggered = true;
          this.ball.velocity.z = Math.abs(this.ball.velocity.z) * 0.42 + 4.0;
          this.ball.velocity.x += (ballPos.x >= this.goalkeeper.getPosition().x ? 1 : -1) * 4.2;
          this.ball.velocity.y = Math.max(2.0, Math.abs(this.ball.velocity.y) * 0.45);
          this.resolveShot('saved');
        } else {
          // 2. Swept goal-line crossing & brushed-aluminum post/crossbar collision
          const crossCheck = checkGoalLineCross(
            this.ball.previousPosition,
            { x: ballPos.x, y: ballPos.y, z: ballPos.z },
            this.level.getGoalBounds(),
            this.ball.radius,
          );

          if (crossCheck.hitPost || crossCheck.hitCrossbar) {
            this.lastHitPost = true;
            this.assets.playSound('post');
            this.cameraShake = 0.22;
            this.triggerSlowMo(0.24, 0.32);
            this.spawnBurst(
              new THREE.Vector3(crossCheck.crossX, crossCheck.crossY, 0.1),
              ['#FFFFFF', '#FDE047', '#94A3B8'],
              18,
              4.5,
            );
            this.ball.velocity.z = Math.abs(this.ball.velocity.z) * 0.55;
            if (crossCheck.hitPost) {
              this.ball.velocity.x = -this.ball.velocity.x * 0.65;
            }
            if (crossCheck.hitCrossbar) {
              this.ball.velocity.y = -Math.abs(this.ball.velocity.y) * 0.5;
            }
            this.ball.mesh.position.z = Math.max(this.ball.mesh.position.z, 0.25);
          } else if (crossCheck.crossed) {
            this.ballEnteredGoal = true;
            this.level.triggerNetRipple(crossCheck.crossX, crossCheck.crossY, 0.85);
            this.resolveShot('goal');
          }

          // 3. Missed shot bounds
          if (
            !this.shotResolved &&
            (ballPos.z < -2.4 ||
              Math.abs(ballPos.x) > 12 ||
              !this.ball.isMoving ||
              this.ballFlightElapsed > 2.4)
          ) {
            this.resolveShot('missed');
          }
        }
      }
    } else {
      this.ball.update(simDt, this.level.getGoalBounds(), this.ballEnteredGoal);
    }

    // Update radial impact / turf / confetti particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += simDt;
      p.vel.y -= 11.5 * simDt;
      p.mesh.position.addScaledVector(p.vel, simDt);
      p.mesh.rotation.x += simDt * 8;
      p.mesh.rotation.y += simDt * 7;
      const scale = Math.max(0, 1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(scale);
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    // Locked behind-striker broadcast camera with FOV micro-zoom & subtle strike push
    const isAction =
      this.phase === 'running-up' ||
      this.phase === 'ball-flight' ||
      this.phase === 'shot-result';

    const isSaveFocus = this.activeControlRole === 'save' && this.phase === 'countdown';
    const targetFov =
      this.phase === 'ball-flight'
        ? 51.5
        : this.phase === 'shot-result'
        ? 52.5
        : this.phase === 'running-up'
        ? 55.5
        : isSaveFocus
        ? 54.5
        : this.baseFov;

    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, rawDt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const ballX = this.ball.getPosition().x;
    const baseCamX = this.fixedCamPos.x;
    const baseCamY = isSaveFocus ? 2.55 : this.fixedCamPos.y;
    const baseCamZ = isSaveFocus ? 16.0 : this.fixedCamPos.z;
    this.camTargetPos.set(
      baseCamX + (isAction ? THREE.MathUtils.clamp(ballX * 0.08, -0.45, 0.45) : 0),
      baseCamY + (this.phase === 'ball-flight' ? -0.14 : 0),
      baseCamZ + (this.phase === 'ball-flight' || this.phase === 'shot-result' ? -1.15 : this.phase === 'running-up' ? -0.55 : 0),
    );
    this.camLookAtTarget.set(
      this.fixedCamLookAt.x + (isAction ? THREE.MathUtils.clamp(ballX * 0.14, -0.75, 0.75) : 0),
      isSaveFocus ? 1.16 : this.fixedCamLookAt.y,
      this.fixedCamLookAt.z,
    );

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camTargetPos.x, 6.2, rawDt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camTargetPos.y, 6.2, rawDt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camTargetPos.z, 6.2, rawDt);

    this.camLookAtCurrent.x = THREE.MathUtils.damp(this.camLookAtCurrent.x, this.camLookAtTarget.x, 7.0, rawDt);
    this.camLookAtCurrent.y = THREE.MathUtils.damp(this.camLookAtCurrent.y, this.camLookAtTarget.y, 7.0, rawDt);
    this.camLookAtCurrent.z = THREE.MathUtils.damp(this.camLookAtCurrent.z, this.camLookAtTarget.z, 7.0, rawDt);

    if (this.cameraShake > 0.002) {
      this.cameraShake *= Math.pow(0.015, rawDt);
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
    }
    this.camera.lookAt(this.camLookAtCurrent);
  }

  public getSnapshot(): MatchStateSnapshot {
    return {
      phase: this.phase,
      mode: this.config.mode,
      local2pStyle: this.config.local2pStyle,
      activeTeamIndex: this.activeTeamIndex,
      activeControlRole: this.activeControlRole,
      round: this.round,
      isSuddenDeath: this.round > 5,
      kicksTaken: [...this.kicksTaken],
      scores: [...this.scores],
      history: [...this.history],
      currentLevel: this.currentLevel,
      maxLevel: this.maxLevel,
      levelGoals: this.levelGoals,
      levelGoalsRequired: this.levelGoalsRequired,
      arcadeShotsTaken: this.arcadeShotsTaken,
      arcadeMaxShots: this.arcadeMaxShots,
      power: this.controls.power,
      isPowerActive: this.controls.isPowerActive,
      aimDirection: { x: this.currentShotArea.x, y: this.currentShotArea.y },
      shotArea: { ...this.currentShotArea },
      saveArea: { ...this.currentSaveArea },
      revealShotArea: this.revealShotArea,
      revealSaveArea: this.revealSaveArea,
      lastOverlapRatio: this.lastOverlapRatio,
      lastSaveProbability: this.lastSaveProbability,
      countdownSeconds: this.countdownSeconds,
      lastOutcome: this.lastOutcome,
      lastShotSpeedKmh: this.lastShotSpeedKmh,
      lastHitPost: this.lastHitPost,
      bannerEvent: this.bannerEvent ? { ...this.bannerEvent } : null,
      statusMessage: this.statusMessage,
      subMessage: this.subMessage,
      handoffNextPlayerLabel: this.handoffNextPlayerLabel,
      winnerTeamIndex: this.winnerTeamIndex,
      winReason: this.winReason,
    };
  }

  private emitSnapshot(): void {
    this.onStateChange?.(this.getSnapshot());
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.swTimeoutId !== null) {
      window.clearTimeout(this.swTimeoutId);
      this.swTimeoutId = null;
    }
    this.clearAllTimers();
    this.controls.dispose();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.particleGeo.dispose();

    this.player.dispose();
    this.goalkeeper.dispose();
    this.ball.dispose();
    this.level.dispose();

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.bloomPass = null;
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }

    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
