/**
 * Animated Striker Entity (PBR Mixamo rig + holographic FIFA broadcast directional vector)
 */
import * as THREE from 'three';
import type { AssetManager, CharacterRigInstance } from '../assets/AssetManager';
import type { CharacterProfile, TeamConfig } from '../types';
import type { Controls } from '../utils/Controls';
import type { Vec2 } from '../utils/Physics';

export class Player {
  public readonly initialPosition = { x: -0.65, y: 0, z: 14.6 };
  public group = new THREE.Group();
  public isRunningUp = false;

  private rig: CharacterRigInstance | null = null;
  private runUpProgress = 0;
  private readonly runUpDuration = 0.62;
  private runUpCallback: (() => void) | null = null;
  private kickFired = false;

  // Sleek holographic broadcast directional vector + power chevron
  private arrowGroup: THREE.Group;
  private arrowBeamMat: THREE.MeshBasicMaterial;
  private arrowHeadMat: THREE.MeshBasicMaterial;
  private tempColor = new THREE.Color();
  private rigLoadToken = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  private showAimHelpers = true;

  constructor(
    private scene: THREE.Scene,
    private assets: AssetManager,
    private controls: Controls,
    private profile: CharacterProfile,
    private team: TeamConfig,
  ) {
    this.group.position.set(
      this.initialPosition.x,
      this.initialPosition.y,
      this.initialPosition.z,
    );
    this.scene.add(this.group);

    // Sleek holographic launch vector projected from penalty spot toward goal
    this.arrowGroup = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(0.025, 0.065, 1.85, 12, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    this.arrowBeamMat = new THREE.MeshBasicMaterial({
      color: '#FACC15',
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, this.arrowBeamMat);
    beam.position.z = -1.15;

    const headGeo = new THREE.ConeGeometry(0.18, 0.44, 14);
    headGeo.rotateX(-Math.PI / 2);
    this.arrowHeadMat = new THREE.MeshBasicMaterial({
      color: '#FACC15',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const head = new THREE.Mesh(headGeo, this.arrowHeadMat);
    head.position.z = -2.25;

    this.arrowGroup.add(beam, head);
    this.arrowGroup.position.set(0, 0.24, 11);
    this.scene.add(this.arrowGroup);

    this.disposables.push(beamGeo, headGeo, this.arrowBeamMat, this.arrowHeadMat);
    void this.loadRig(profile, team);
  }

  private activeProfileKey = '';

  async loadRig(profile: CharacterProfile, team: TeamConfig): Promise<void> {
    const profileKey = `${profile.id}:${profile.source.type === 'gltf' ? `${profile.source.url}:${profile.source.forwardOffset ?? ''}` : profile.source.type}`;
    if (this.activeProfileKey === profileKey && (this.rig || this.rigLoadToken > 0)) {
      this.profile = profile;
      this.team = team;
      this.rig?.setKitColors(team.primaryColor, team.secondaryColor, team.socksColor, profile.gloveColor);
      return;
    }
    const prevKey = this.activeProfileKey;
    this.activeProfileKey = profileKey;
    const token = ++this.rigLoadToken;
    this.profile = profile;
    this.team = team;
    try {
      const nextRig = await this.assets.createCharacterRig({
        profile,
        team,
        role: 'striker',
        facingZ: -1,
      });
      if (token !== this.rigLoadToken) {
        nextRig.dispose();
        return;
      }
      if (this.rig) {
        this.group.remove(this.rig.root);
        this.rig.dispose();
      }
      this.rig = nextRig;
      this.group.add(nextRig.root);
      nextRig.play('idle', { loop: true, fade: 0.05 });
    } catch {
      if (token === this.rigLoadToken) {
        this.activeProfileKey = prevKey;
      }
    }
  }

  setAimHelpersVisible(visible: boolean): void {
    this.showAimHelpers = visible;
    if (!visible) {
      this.arrowGroup.visible = false;
    }
  }

  startRunUp(onImpact: () => void): void {
    if (this.isRunningUp) return;
    this.isRunningUp = true;
    this.runUpProgress = 0;
    this.kickFired = false;
    this.runUpCallback = onImpact;
    this.arrowGroup.visible = false;
    this.rig?.play('run', { loop: true, timeScale: 1.25, fade: 0.08 });
  }

  playOutcomeReaction(isGoal: boolean): void {
    if (isGoal) {
      this.rig?.play('celebrate', { loop: false, fade: 0.12 });
    } else {
      this.rig?.play('miss', { loop: false, fade: 0.12 });
    }
  }

  update(deltaTime: number): void {
    const dt = Math.min(deltaTime, 0.05);
    this.rig?.update(dt);

    if (!this.isRunningUp && this.showAimHelpers && this.controls.role === 'shoot') {
      const dir: Vec2 = { x: this.controls.shotArea.x, y: this.controls.shotArea.y };
      this.arrowGroup.visible = true;

      const yaw = -Math.atan2(dir.x * 0.34, 1);
      const pitch = THREE.MathUtils.clamp((dir.y + 0.55) * 0.18, 0.02, 0.34);
      this.arrowGroup.rotation.set(pitch, yaw, 0);

      if (this.controls.isPowerActive) {
        const scaleZ = 0.8 + this.controls.power * 1.45;
        const scaleXY = 0.9 + this.controls.power * 0.45;
        this.arrowGroup.scale.set(scaleXY, scaleXY, scaleZ);
        const hue = THREE.MathUtils.lerp(0.35, 0.03, this.controls.power);
        this.tempColor.setHSL(hue, 0.95, 0.56);
        this.arrowBeamMat.color.copy(this.tempColor);
        this.arrowHeadMat.color.copy(this.tempColor);
        this.arrowBeamMat.opacity = 0.82;
      } else {
        this.arrowGroup.scale.set(1, 1, 1);
        this.tempColor.set('#FACC15');
        this.arrowBeamMat.color.copy(this.tempColor);
        this.arrowHeadMat.color.copy(this.tempColor);
        this.arrowBeamMat.opacity = 0.55;
      }
    } else if (this.isRunningUp) {
      this.runUpProgress += dt / this.runUpDuration;

      if (this.runUpProgress >= 0.72 && !this.kickFired) {
        this.kickFired = true;
        this.rig?.play('kick', { loop: false, timeScale: 1.35, fade: 0.06 });
      }

      const t = Math.min(1, this.runUpProgress);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      this.group.position.x = THREE.MathUtils.lerp(this.initialPosition.x, -0.18, ease);
      this.group.position.z = THREE.MathUtils.lerp(this.initialPosition.z, 11.55, ease);

      if (this.runUpProgress >= 1) {
        this.isRunningUp = false;
        const cb = this.runUpCallback;
        this.runUpCallback = null;
        cb?.();
      }
    }
  }

  reset(): void {
    this.isRunningUp = false;
    this.runUpProgress = 0;
    this.kickFired = false;
    this.runUpCallback = null;
    this.group.position.set(
      this.initialPosition.x,
      this.initialPosition.y,
      this.initialPosition.z,
    );
    this.group.rotation.set(0, 0, 0);
    this.rig?.play('idle', { loop: true, fade: 0.1 });
  }

  dispose(): void {
    this.rig?.dispose();
    this.scene.remove(this.group);
    this.scene.remove(this.arrowGroup);
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }
}
