/**
 * Broadcast PBR Match Ball Entity with Zero-GC 3D Aerodynamic Speed Ribbon Trail
 */
import * as THREE from 'three';
import type { AssetManager } from '../assets/AssetManager';
import type { BallTheme } from '../types';
import {
  calculateBallTrajectory,
  calculateBallVelocityToTarget,
  clampBallInsideNet,
  updateBallPhysics,
  type GoalBounds,
  type Vec2,
  type Vec3,
} from '../utils/Physics';

const TRAIL_POINTS = 22;

export class Ball {
  public readonly radius = 0.22;
  public readonly initialPosition: Vec3 = { x: 0, y: 0.22, z: 11 };

  public isMoving = false;
  public velocity: Vec3 = { x: 0, y: 0, z: 0 };
  public mesh: THREE.Group;
  public previousPosition: Vec3 = { ...this.initialPosition };

  private shadowBlob: THREE.Mesh;
  private disposables: Array<{ dispose: () => void }> = [];

  // Zero-GC 3D aerodynamic speed ribbon (2 crossed ribbons so it reads full from behind-striker camera)
  private trailPositions: THREE.Vector3[] = [];
  private trailCount = 0;
  private trailSampleAccum = 0;
  private trailColor = new THREE.Color('#FACC15');

  private trailMeshH: THREE.Mesh;
  private trailMeshV: THREE.Mesh;
  private trailGeoH: THREE.BufferGeometry;
  private trailGeoV: THREE.BufferGeometry;
  private trailPosArrH: Float32Array;
  private trailPosArrV: Float32Array;
  private trailColArr: Float32Array;

  constructor(
    private scene: THREE.Scene,
    assets: AssetManager,
    ballTheme: BallTheme,
  ) {
    this.mesh = new THREE.Group();

    const sphereGeo = new THREE.SphereGeometry(this.radius, 32, 24);
    const { map, bumpMap } = assets.createPbrBallTextures(ballTheme);
    const ballMat = new THREE.MeshPhysicalMaterial({
      map,
      bumpMap,
      bumpScale: 0.018,
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.15,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, ballMat);
    sphereMesh.castShadow = true;
    sphereMesh.receiveShadow = true;

    this.mesh.add(sphereMesh);
    this.disposables.push(sphereGeo, ballMat);

    // Soft radial contact shadow disc under ball
    const shadowGeo = new THREE.PlaneGeometry(this.radius * 3.1, this.radius * 3.1);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: assets.getContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.018;
    this.disposables.push(shadowGeo, shadowMat);

    // Pre-allocate aerodynamic ribbon trail buffers (2 vertices per sample point)
    for (let i = 0; i < TRAIL_POINTS; i++) {
      this.trailPositions.push(new THREE.Vector3());
    }
    const vertCount = TRAIL_POINTS * 2;
    this.trailPosArrH = new Float32Array(vertCount * 3);
    this.trailPosArrV = new Float32Array(vertCount * 3);
    this.trailColArr = new Float32Array(vertCount * 3);

    const indices: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.trailGeoH = new THREE.BufferGeometry();
    this.trailGeoH.setAttribute('position', new THREE.BufferAttribute(this.trailPosArrH, 3));
    this.trailGeoH.setAttribute('color', new THREE.BufferAttribute(this.trailColArr, 3));
    this.trailGeoH.setIndex(indices);

    this.trailGeoV = new THREE.BufferGeometry();
    this.trailGeoV.setAttribute('position', new THREE.BufferAttribute(this.trailPosArrV, 3));
    this.trailGeoV.setAttribute('color', new THREE.BufferAttribute(this.trailColArr, 3));
    this.trailGeoV.setIndex(indices);

    this.trailMeshH = new THREE.Mesh(this.trailGeoH, trailMat);
    this.trailMeshV = new THREE.Mesh(this.trailGeoV, trailMat);
    this.trailMeshH.frustumCulled = false;
    this.trailMeshV.frustumCulled = false;
    this.trailMeshH.visible = false;
    this.trailMeshV.visible = false;

    this.disposables.push(this.trailGeoH, this.trailGeoV, trailMat);

    this.reset();
    this.scene.add(this.mesh);
    this.scene.add(this.shadowBlob);
    this.scene.add(this.trailMeshH);
    this.scene.add(this.trailMeshV);
  }

  private setTrailColorForPower(power: number): void {
    if (power > 0.78) {
      this.trailColor.set('#FDE047'); // Blazing gold-white power strike
    } else if (power > 0.48) {
      this.trailColor.set('#FACC15'); // Championship gold
    } else {
      this.trailColor.set('#4ADE80'); // Precision SIDEBET emerald
    }
  }

  kick(direction: Vec2, power: number, difficulty: number): void {
    this.isMoving = true;
    this.previousPosition = {
      x: this.mesh.position.x,
      y: this.mesh.position.y,
      z: this.mesh.position.z,
    };
    this.velocity = calculateBallTrajectory(direction, power, difficulty);
    this.setTrailColorForPower(power);
    this.seedTrailAtCurrentPos();
  }

  kickToTarget(target: Vec2, power: number): void {
    this.isMoving = true;
    this.previousPosition = {
      x: this.mesh.position.x,
      y: this.mesh.position.y,
      z: this.mesh.position.z,
    };
    this.velocity = calculateBallVelocityToTarget(target, power, this.initialPosition);
    this.setTrailColorForPower(power);
    this.seedTrailAtCurrentPos();
  }

  private seedTrailAtCurrentPos(): void {
    this.trailCount = 1;
    this.trailSampleAccum = 0;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      this.trailPositions[i].copy(this.mesh.position);
    }
    this.trailMeshH.visible = true;
    this.trailMeshV.visible = true;
    this.rebuildTrailGeometry();
  }

  private updateTrail(dt: number): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
    if (!this.isMoving || speed < 4.0) {
      if (this.trailCount > 0) {
        this.trailSampleAccum += dt;
        if (this.trailSampleAccum >= 0.016) {
          this.trailSampleAccum = 0;
          this.trailCount = Math.max(0, this.trailCount - 2);
          if (this.trailCount <= 1) {
            this.trailMeshH.visible = false;
            this.trailMeshV.visible = false;
          } else {
            this.rebuildTrailGeometry();
          }
        }
      }
      return;
    }

    // Shift ring buffer forward at crisp cadence
    this.trailSampleAccum += dt;
    if (this.trailSampleAccum >= 0.01) {
      this.trailSampleAccum = 0;
      const limit = Math.min(this.trailCount, TRAIL_POINTS - 1);
      for (let i = limit; i > 0; i--) {
        this.trailPositions[i].copy(this.trailPositions[i - 1]);
      }
      this.trailPositions[0].copy(this.mesh.position);
      if (this.trailCount < TRAIL_POINTS) this.trailCount += 1;
    } else {
      this.trailPositions[0].copy(this.mesh.position);
    }

    this.trailMeshH.visible = this.trailCount >= 2;
    this.trailMeshV.visible = this.trailCount >= 2;
    this.rebuildTrailGeometry();
  }

  private rebuildTrailGeometry(): void {
    const active = Math.max(1, this.trailCount);
    const maxHalfW = 0.16;

    for (let i = 0; i < TRAIL_POINTS; i++) {
      const srcIdx = Math.min(i, active - 1);
      const p = this.trailPositions[srcIdx];
      const t = i / (TRAIL_POINTS - 1);
      const fade = i < active ? Math.pow(1 - t, 1.85) : 0;
      const halfW = maxHalfW * (1 - t * 0.92) * (i < active ? 1 : 0);

      const vIdx = i * 6;
      // Horizontal ribbon
      this.trailPosArrH[vIdx] = p.x - halfW;
      this.trailPosArrH[vIdx + 1] = p.y;
      this.trailPosArrH[vIdx + 2] = p.z;
      this.trailPosArrH[vIdx + 3] = p.x + halfW;
      this.trailPosArrH[vIdx + 4] = p.y;
      this.trailPosArrH[vIdx + 5] = p.z;

      // Vertical ribbon
      this.trailPosArrV[vIdx] = p.x;
      this.trailPosArrV[vIdx + 1] = p.y - halfW;
      this.trailPosArrV[vIdx + 2] = p.z;
      this.trailPosArrV[vIdx + 3] = p.x;
      this.trailPosArrV[vIdx + 4] = p.y + halfW;
      this.trailPosArrV[vIdx + 5] = p.z;

      // Smooth emissive vertex color fade
      const r = this.trailColor.r * fade;
      const g = this.trailColor.g * fade;
      const b = this.trailColor.b * fade;
      this.trailColArr[vIdx] = r;
      this.trailColArr[vIdx + 1] = g;
      this.trailColArr[vIdx + 2] = b;
      this.trailColArr[vIdx + 3] = r;
      this.trailColArr[vIdx + 4] = g;
      this.trailColArr[vIdx + 5] = b;
    }

    (this.trailGeoH.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeoV.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeoH.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.trailGeoV.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  update(deltaTime: number, goalBounds?: GoalBounds, alreadyScored = false): boolean {
    let hitNet = false;
    if (this.isMoving) {
      this.previousPosition = {
        x: this.mesh.position.x,
        y: this.mesh.position.y,
        z: this.mesh.position.z,
      };
      this.velocity = updateBallPhysics(this.mesh, this.velocity, deltaTime, this.radius);

      if (alreadyScored && goalBounds) {
        hitNet = clampBallInsideNet(this.mesh, this.velocity, goalBounds, this.radius);
      }

      const speed = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
      if (speed < 0.25 && this.mesh.position.y <= this.radius + 0.04) {
        this.velocity = { x: 0, y: 0, z: 0 };
        this.isMoving = false;
      }
    }

    this.updateTrail(deltaTime);

    // Update contact shadow position and scale with ball height
    this.shadowBlob.position.set(this.mesh.position.x, 0.018, this.mesh.position.z);
    const heightScale = THREE.MathUtils.clamp(1 - (this.mesh.position.y - this.radius) * 0.14, 0.35, 1);
    this.shadowBlob.scale.setScalar(heightScale);
    (this.shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.72 * heightScale;

    return hitNet;
  }

  getSpeedKmh(): number {
    const mps = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
    return Math.round(mps * 3.6);
  }

  reset(): void {
    this.mesh.position.set(
      this.initialPosition.x,
      this.initialPosition.y,
      this.initialPosition.z,
    );
    this.mesh.rotation.set(0, 0, 0);
    this.previousPosition = { ...this.initialPosition };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.isMoving = false;
    this.trailCount = 0;
    this.trailMeshH.visible = false;
    this.trailMeshV.visible = false;
    this.shadowBlob.position.set(this.initialPosition.x, 0.018, this.initialPosition.z);
    this.shadowBlob.scale.setScalar(1);
  }

  getPosition(): THREE.Vector3 {
    return this.mesh.position;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.scene.remove(this.shadowBlob);
    this.scene.remove(this.trailMeshH);
    this.scene.remove(this.trailMeshV);
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }
}
