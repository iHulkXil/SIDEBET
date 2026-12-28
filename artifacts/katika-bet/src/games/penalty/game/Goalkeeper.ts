/**
 * Animated Goalkeeper Entity (powered by /models/footballer-animated.glb via AssetManager)
 * Preserves jainalokk/soccer.io src/game/Goalkeeper.js AI prediction, tracking, and manual dive mechanics.
 */
import * as THREE from 'three';
import type { AssetManager, CharacterRigInstance } from '../assets/AssetManager';
import type { CharacterProfile, GoalRegion, TeamConfig } from '../types';
import { getGoalkeeperDiveDirection, type Vec2, type Vec3 } from '../utils/Physics';

export class Goalkeeper {
  public readonly initialPosition = { x: 0, y: 0, z: -0.45 };
  public group = new THREE.Group();

  public difficulty: number;
  public isPlayerControlled = false;
  public isDiving = false;

  private rig: CharacterRigInstance | null = null;
  private rigLoadToken = 0;
  private diveProgress = 0;
  private diveDuration = 0.56;
  private diveDirection: Vec2 = { x: 0, y: 0 };
  private diveStartPosition = { ...this.initialPosition };
  private targetPosition = { ...this.initialPosition };
  private previewTargetX = 0;
  private anticipationPhase = 0;

  constructor(
    private scene: THREE.Scene,
    private assets: AssetManager,
    private profile: CharacterProfile,
    private team: TeamConfig,
    difficulty: number,
  ) {
    this.difficulty = difficulty;
    this.group.position.set(
      this.initialPosition.x,
      this.initialPosition.y,
      this.initialPosition.z,
    );
    this.scene.add(this.group);
    void this.loadRig(profile, team);
  }

  private activeProfileKey = '';

  async loadRig(profile: CharacterProfile, team: TeamConfig): Promise<void> {
    const profileKey = `${profile.id}:${profile.source.type === 'gltf' ? `${profile.source.url}:${profile.source.forwardOffset ?? ''}` : profile.source.type}`;
    if (this.activeProfileKey === profileKey && (this.rig || this.rigLoadToken > 0)) {
      this.profile = profile;
      this.team = team;
      this.rig?.setKitColors(team.gkPrimaryColor, team.gkSecondaryColor, team.socksColor, profile.gloveColor);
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
        role: 'goalkeeper',
        facingZ: 1,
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

  setDifficulty(difficulty: number): void {
    this.difficulty = difficulty;
    // Higher difficulty = slightly faster dive reaction
    this.diveDuration = THREE.MathUtils.lerp(0.64, 0.44, difficulty / 100);
  }

  setPlayerControlled(isPlayerControlled: boolean): void {
    this.isPlayerControlled = isPlayerControlled;
    if (!isPlayerControlled) {
      this.previewTargetX = 0;
    }
  }

  setPreviewTargetX(normX: number): void {
    this.previewTargetX = THREE.MathUtils.clamp(normX * 1.9, -1.9, 1.9);
  }

  diveToGoalRegion(saveArea: GoalRegion, goalWidth = 7.32, goalHeight = 2.44): void {
    if (this.isDiving) return;
    this.isDiving = true;
    this.diveProgress = 0;
    this.diveStartPosition = {
      x: this.group.position.x,
      y: this.group.position.y,
      z: this.group.position.z,
    };

    this.diveDirection = { x: saveArea.x, y: saveArea.y };

    const targetWorldX = THREE.MathUtils.clamp(saveArea.x * (goalWidth / 2), -3.25, 3.25);
    const targetWorldY = THREE.MathUtils.clamp(((saveArea.y + 1) / 2) * goalHeight - 0.65, 0, 0.95);

    this.targetPosition = {
      x: targetWorldX,
      y: targetWorldY,
      z: this.initialPosition.z + 0.15,
    };

    if (Math.abs(saveArea.x) < 0.22) {
      this.rig?.play('diveCenter', { loop: false, timeScale: 1.35, fade: 0.06 });
    } else if (saveArea.x < 0) {
      this.rig?.play('diveLeft', { loop: false, timeScale: 1.35, fade: 0.06 });
    } else {
      this.rig?.play('diveRight', { loop: false, timeScale: 1.35, fade: 0.06 });
    }
  }

  dive(directionOrVelocity: Vec2 | Vec3, useAiPrediction = false): void {
    if (this.isDiving) return;
    this.isDiving = true;
    this.diveProgress = 0;
    this.diveStartPosition = {
      x: this.group.position.x,
      y: this.group.position.y,
      z: this.group.position.z,
    };

    if (useAiPrediction && 'z' in directionOrVelocity) {
      this.diveDirection = getGoalkeeperDiveDirection(directionOrVelocity, this.difficulty);
    } else {
      this.diveDirection = {
        x: directionOrVelocity.x,
        y: directionOrVelocity.y,
      };
    }

    const len = Math.hypot(this.diveDirection.x, this.diveDirection.y);
    if (len > 1) {
      this.diveDirection.x /= len;
      this.diveDirection.y /= len;
    }

    const baseReach = 2.15;
    const difficultyBonus = this.isPlayerControlled ? 0.9 : (this.difficulty / 100) * 1.15;
    const reach = baseReach + difficultyBonus;

    this.targetPosition = {
      x: THREE.MathUtils.clamp(this.diveDirection.x * reach, -3.25, 3.25),
      y: Math.max(0, this.diveDirection.y * 0.72),
      z: this.initialPosition.z + (this.diveDirection.y < 0 ? 0.35 : 0),
    };

    if (Math.abs(this.diveDirection.x) < 0.2) {
      this.rig?.play('diveCenter', { loop: false, timeScale: 1.35, fade: 0.06 });
    } else if (this.diveDirection.x < 0) {
      this.rig?.play('diveLeft', { loop: false, timeScale: 1.35, fade: 0.06 });
    } else {
      this.rig?.play('diveRight', { loop: false, timeScale: 1.35, fade: 0.06 });
    }
  }

  playOutcomeReaction(saved: boolean): void {
    if (saved) {
      this.rig?.play('catch', { loop: false, fade: 0.1 });
    } else {
      this.rig?.play('miss', { loop: false, fade: 0.1 });
    }
  }

  trackBall(_ballPosition: THREE.Vector3, _deltaTime: number): void {
    // Keeper stays positioned in stance until diveToGoalRegion fires
  }

  update(deltaTime: number): void {
    const dt = Math.min(deltaTime, 0.05);
    this.rig?.update(dt);

    if (this.isDiving) {
      this.diveProgress = Math.min(1, this.diveProgress + dt / this.diveDuration);
      const easeOutQuad = 1 - Math.pow(1 - this.diveProgress, 2);

      this.group.position.x = THREE.MathUtils.lerp(
        this.diveStartPosition.x,
        this.targetPosition.x,
        easeOutQuad,
      );
      this.group.position.y = THREE.MathUtils.lerp(
        this.diveStartPosition.y,
        this.targetPosition.y,
        easeOutQuad,
      );
      this.group.position.z = THREE.MathUtils.lerp(
        this.diveStartPosition.z,
        this.targetPosition.z,
        easeOutQuad,
      );

      // Smooth lateral dive bank left/right while GK_Dive clip plays
      const maxTilt = this.diveDirection.x < 0 ? 0.82 : this.diveDirection.x > 0 ? -0.82 : 0;
      this.group.rotation.z = maxTilt * easeOutQuad;
    } else {
      // Keeper pre-kick anticipation shuffle (tracks Save Circle when player-controlled)
      this.anticipationPhase += dt * (2.2 + (this.difficulty / 100) * 1.4);
      const shuffleX = Math.sin(this.anticipationPhase) * 0.28;
      if (this.isPlayerControlled) {
        const targetX = this.previewTargetX + shuffleX * 0.28;
        this.group.position.x = THREE.MathUtils.damp(this.group.position.x, targetX, 8.5, dt);
        this.group.rotation.z = THREE.MathUtils.damp(
          this.group.rotation.z,
          -(this.previewTargetX - this.group.position.x) * 0.14 - Math.sin(this.anticipationPhase) * 0.04,
          10,
          dt,
        );
      } else {
        this.group.position.x = THREE.MathUtils.lerp(this.group.position.x, shuffleX, dt * 4);
        this.group.rotation.z = -Math.sin(this.anticipationPhase) * 0.06;
      }
    }
  }

  reset(): void {
    this.isDiving = false;
    this.diveProgress = 0;
    this.previewTargetX = 0;
    this.diveDirection = { x: 0, y: 0 };
    this.diveStartPosition = { ...this.initialPosition };
    this.targetPosition = { ...this.initialPosition };
    this.group.position.set(
      this.initialPosition.x,
      this.initialPosition.y,
      this.initialPosition.z,
    );
    this.group.rotation.set(0, 0, 0);
    this.rig?.play('idle', { loop: true, fade: 0.1 });
  }

  getPosition(): THREE.Vector3 {
    return this.group.position;
  }

  isCurrentlyDiving(): boolean {
    return this.isDiving;
  }

  dispose(): void {
    this.rig?.dispose();
    this.scene.remove(this.group);
  }
}
