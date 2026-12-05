import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildDriftCar,
  createCanvasTexture,
  createContactShadowMesh,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { stepDriftScoring } from '../shared/rules';

interface TrafficCar {
  mesh: THREE.Group;
  t: number;
  laneOffset: number;
  speed: number;
}

const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _camGoal = new THREE.Vector3();

export class NeonDriftGame implements IGameModule {
  public readonly id = 'neon-drift' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private curve!: THREE.CatmullRomCurve3;
  private trackLength = 200;

  private car!: THREE.Group;
  private carShadow!: THREE.Mesh;
  private ghostCar!: THREE.Group;

  private traffic: TrafficCar[] = [];
  private currentGhost: Array<{ t: number; offset: number; yaw: number }> = [];
  private bestGhost: Array<{ t: number; offset: number; yaw: number }> = [];

  private trackT = 0;
  private laneOffset = 0;
  private lateralVel = 0;
  private speed = 0;
  private headingSlip = 0;
  private nitro = 50;
  private combo = 1;
  private score = 0;
  private best = 0;
  private timeRemaining = 60;
  private laps = 0;
  private ghostRecordTimer = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x070b14);
    ctx.scene.fog = new THREE.FogExp2(0x070b14, 0.011);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0x38bdf8,
      groundColor: 0x0f172a,
      keyColor: 0xe0f2fe,
      keyIntensity: 1.8,
      shadowBounds: 45,
    });

    // Ground plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 280),
      new THREE.MeshStandardMaterial({ color: 0x090d18, roughness: 0.9, metalness: 0.1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.root.add(ground);

    // Closed racing circuit curve
    this.curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 55),
        new THREE.Vector3(48, 0, 48),
        new THREE.Vector3(62, 0, 8),
        new THREE.Vector3(38, 0, -34),
        new THREE.Vector3(0, 0, -24),
        new THREE.Vector3(-42, 0, -48),
        new THREE.Vector3(-64, 0, -8),
        new THREE.Vector3(-44, 0, 44),
      ],
      true,
      'catmullrom',
      0.5,
    );
    this.trackLength = this.curve.getLength();

    // Build road ribbon + neon borders
    const segments = 160;
    const roadHalfW = 5.5;
    const roadPositions: number[] = [];
    const roadIndices: number[] = [];
    const roadNormals: number[] = [];
    const roadUvs: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const p = this.curve.getPointAt(u % 1);
      const tan = this.curve.getTangentAt(u % 1).normalize();
      const right = new THREE.Vector3().crossVectors(tan, _up).normalize();
      const leftPt = p.clone().addScaledVector(right, -roadHalfW);
      const rightPt = p.clone().addScaledVector(right, roadHalfW);
      roadPositions.push(leftPt.x, 0.02, leftPt.z, rightPt.x, 0.02, rightPt.z);
      roadNormals.push(0, 1, 0, 0, 1, 0);
      roadUvs.push(0, u * 30, 1, u * 30);
      if (i < segments) {
        const b = i * 2;
        roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);

    const roadTex = createCanvasTexture(
      (c, s) => {
        c.fillStyle = '#1e293b';
        c.fillRect(0, 0, s, s);
        c.fillStyle = '#06b6d4';
        c.fillRect(0, 0, 10, s);
        c.fillRect(s - 10, 0, 10, s);
        c.fillStyle = '#e2e8f0';
        for (let y = 16; y < s; y += 64) {
          c.fillRect(s / 2 - 4, y, 8, 34);
        }
      },
      256,
      true,
      ctx.renderer,
      1,
    );
    const roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: roadTex, roughness: 0.65, metalness: 0.15 });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);

    // Instanced neon trackside pylons + city blocks
    const pylonGeo = new THREE.BoxGeometry(0.35, 2.4, 0.35);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    const pylonCount = 80;
    const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pylonCount; i++) {
      const u = i / pylonCount;
      const p = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tan, _up).normalize();
      const sideSign = i % 2 === 0 ? 1 : -1;
      dummy.position.set(p.x + right.x * sideSign * 6.3, 1.2, p.z + right.z * sideSign * 6.3);
      dummy.updateMatrix();
      pylons.setMatrixAt(i, dummy.matrix);
    }
    pylons.computeBoundingSphere();
    this.root.add(pylons);

    // City monoliths around perimeter
    const bldgGeo = new THREE.BoxGeometry(6, 1, 6);
    const bldgMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.5 });
    const bldgs = new THREE.InstancedMesh(bldgGeo, bldgMat, 36);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = 82 + (i % 3) * 14;
      const h = 10 + (i % 5) * 6;
      dummy.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      dummy.scale.set(1 + (i % 2) * 0.4, h, 1 + (i % 3) * 0.3);
      dummy.updateMatrix();
      bldgs.setMatrixAt(i, dummy.matrix);
    }
    bldgs.computeBoundingSphere();
    this.root.add(bldgs);

    // Player Car & Ghost Car
    this.car = buildDriftCar(0x06b6d4);
    this.root.add(this.car);
    this.carShadow = createContactShadowMesh(1.8, 0.5);
    this.root.add(this.carShadow);

    this.ghostCar = buildDriftCar(0xa855f7);
    this.ghostCar.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.material && !Array.isArray(m.material)) {
        m.material = m.material.clone();
        m.material.transparent = true;
        m.material.opacity = 0.35;
      }
    });
    this.ghostCar.visible = false;
    this.root.add(this.ghostCar);

    // Traffic obstacle cars
    for (let i = 0; i < 5; i++) {
      const mesh = buildDriftCar(0xf43f5e);
      this.root.add(mesh);
      this.traffic.push({
        mesh,
        t: (0.18 + i * 0.17) % 1,
        laneOffset: (i % 2 === 0 ? -1 : 1) * 2.4,
        speed: 13 + (i % 3) * 2,
      });
    }

    this.particles = new ParticlePool(160, 0.16);
    this.root.add(this.particles.mesh);

    this.resetRun();
  }

  private resetRun(): void {
    this.trackT = 0;
    this.laneOffset = 0;
    this.lateralVel = 0;
    this.speed = 16;
    this.headingSlip = 0;
    this.nitro = 60;
    this.combo = 1;
    this.score = 0;
    this.timeRemaining = 60;
    this.laps = 0;
    this.ghostRecordTimer = 0;
    this.currentGhost = [];
    this.finished = false;
    this.ghostCar.visible = this.bestGhost.length > 5;
    this.positionCarOnTrack();
  }

  private positionCarOnTrack(): void {
    this.curve.getPointAt(this.trackT % 1, _pt);
    this.curve.getTangentAt(this.trackT % 1, _tan).normalize();
    _side.crossVectors(_tan, _up).normalize();
    this.car.position.set(_pt.x + _side.x * this.laneOffset, 0, _pt.z + _side.z * this.laneOffset);
    const baseYaw = Math.atan2(-_tan.x, -_tan.z);
    this.car.rotation.y = baseYaw + this.headingSlip;
    this.carShadow.position.set(this.car.position.x, 0.025, this.car.position.z);
  }

  public start(): void {
    this.resetRun();
  }

  public handleKeyDown(): void {
    // continuous input polled in update
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    if (phase === 'title') {
      this.trackT = (this.trackT + (18 * dt) / this.trackLength) % 1;
      this.headingSlip = Math.sin(elapsed * 1.4) * 0.28;
      this.positionCarOnTrack();
      this.curve.getPointAt((this.trackT + 0.015) % 1, _pt);
      this.ctx.camera.position.set(
        this.car.position.x + Math.sin(elapsed * 0.4) * 8,
        4.2,
        this.car.position.z + Math.cos(elapsed * 0.4) * 8,
      );
      this.ctx.camera.lookAt(this.car.position.x, 0.9, this.car.position.z);
      return;
    }

    if (phase !== 'playing') return;

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0 && !this.finished) {
      this.finished = true;
      if (this.currentGhost.length > 10 && this.score >= this.best) {
        this.bestGhost = [...this.currentGhost];
      }
      if (this.score > this.best) {
        this.best = this.score;
        this.ctx.onScoreUpdate?.(this.best);
      }
      this.ctx.onFinishRun(Math.round(this.score), this.laps >= 1 || this.score >= 1500, this.getHudSnapshot());
      return;
    }

    const steerLeft = this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft');
    const steerRight = this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight');
    const throttle = this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp');
    const brake = this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown');
    const driftHeld = this.ctx.input.isDown('Space') || this.ctx.input.isDown('ShiftLeft');

    const steerDir = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);

    // Arcade vehicle dynamics
    const usingNitro = driftHeld && steerDir === 0 && this.nitro > 5;
    const maxSpeed = usingNitro ? 42 : throttle ? 34 : 24;
    const accel = usingNitro ? 26 : throttle ? 16 : brake ? -24 : 5;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * dt, 10, maxSpeed);
    if (usingNitro) {
      this.nitro = Math.max(0, this.nitro - 25 * dt);
    }

    const drifting = (driftHeld && steerDir !== 0) || Math.abs(this.headingSlip) > 0.25;
    const targetSlip = steerDir * (drifting ? -0.58 : -0.22);
    this.headingSlip = THREE.MathUtils.damp(this.headingSlip, targetSlip, drifting ? 7 : 10, dt);

    const targetLatVel = steerDir * (drifting ? 11.5 : 8.5);
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, targetLatVel, 9, dt);
    this.laneOffset += this.lateralVel * dt;

    // Wall guardrails
    if (Math.abs(this.laneOffset) > 4.6) {
      this.laneOffset = THREE.MathUtils.clamp(this.laneOffset, -4.6, 4.6);
      this.speed = Math.max(11, this.speed * 0.94);
      this.combo = 1;
    }

    const prevT = this.trackT;
    this.trackT = (this.trackT + (this.speed * dt) / this.trackLength) % 1;
    if (this.trackT < prevT) {
      this.laps++;
      this.score += 500;
      this.timeRemaining = Math.min(90, this.timeRemaining + 12);
      this.ctx.audio.pickup();
    }

    // Drift scoring
    const driftRes = stepDriftScoring({
      speed: this.speed,
      slipAngleRad: this.headingSlip,
      drifting: Math.abs(this.headingSlip) > 0.16 && steerDir !== 0,
      combo: this.combo,
      dt,
    });
    this.score += driftRes.pointsDelta + this.speed * dt * 0.5;
    this.combo = driftRes.nextCombo;
    this.nitro = Math.min(100, this.nitro + driftRes.nitroGain);

    if (driftRes.pointsDelta > 0 && Math.random() < 0.4) {
      this.particles.burst(this.car.position.x, 0.2, this.car.position.z, 2, 0x06b6d4, 3.5, 0.75, 4);
    }

    this.positionCarOnTrack();

    // Update traffic & collision
    for (const tr of this.traffic) {
      tr.t = (tr.t + (tr.speed * dt) / this.trackLength) % 1;
      this.curve.getPointAt(tr.t, _pt);
      this.curve.getTangentAt(tr.t, _tan).normalize();
      _side.crossVectors(_tan, _up).normalize();
      tr.mesh.position.set(_pt.x + _side.x * tr.laneOffset, 0, _pt.z + _side.z * tr.laneOffset);
      tr.mesh.rotation.y = Math.atan2(-_tan.x, -_tan.z);

      const dist = tr.mesh.position.distanceTo(this.car.position);
      if (dist < 2.2) {
        this.speed = Math.max(10, this.speed * 0.65);
        this.combo = 1;
        this.laneOffset += this.laneOffset > tr.laneOffset ? 1.5 : -1.5;
        this.ctx.audio.hit();
        this.particles.burst(this.car.position.x, 0.7, this.car.position.z, 10, 0xf43f5e, 7, 1);
      } else if (dist < 3.6) {
        // Near-miss bonus!
        this.score += 35 * dt;
      }
    }

    // Ghost record & playback
    this.ghostRecordTimer += dt;
    if (this.ghostRecordTimer >= 0.15) {
      this.ghostRecordTimer = 0;
      this.currentGhost.push({ t: this.trackT, offset: this.laneOffset, yaw: this.car.rotation.y });
    }
    if (this.bestGhost.length > 5) {
      const idx = Math.floor(((60 - this.timeRemaining) / 0.15)) % this.bestGhost.length;
      const g = this.bestGhost[idx];
      this.curve.getPointAt(g.t % 1, _pt);
      this.curve.getTangentAt(g.t % 1, _tan).normalize();
      _side.crossVectors(_tan, _up).normalize();
      this.ghostCar.position.set(_pt.x + _side.x * g.offset, 0, _pt.z + _side.z * g.offset);
      this.ghostCar.rotation.y = g.yaw;
    }

    // Smooth chase camera + speed FOV kick
    this.curve.getPointAt(this.trackT % 1, _pt);
    this.curve.getTangentAt(this.trackT % 1, _tan).normalize();
    _camGoal.copy(this.car.position).addScaledVector(_tan, -8.5);
    _camGoal.y = 3.8;
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, _camGoal.x, 8, dt);
    this.ctx.camera.position.y = THREE.MathUtils.damp(this.ctx.camera.position.y, _camGoal.y, 8, dt);
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, _camGoal.z, 8, dt);
    this.ctx.camera.lookAt(this.car.position.x + _tan.x * 6, 1.1, this.car.position.z + _tan.z * 6);
    this.ctx.camera.fov = THREE.MathUtils.damp(this.ctx.camera.fov, 60 + (this.speed - 14) * 0.65, 6, dt);
    this.ctx.camera.updateProjectionMatrix();
  }

  public getHudSnapshot(): HudSnapshot {
    const kmh = Math.round(this.speed * 5.2);
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Drift Score',
      primaryValue: `${Math.round(this.score)}`,
      secondaryLabel: 'Speed',
      secondaryValue: `${kmh} km/h`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeRemaining)}s`,
      energyPct: Math.round(this.nitro),
      statusBanner: this.combo > 1.2 ? `Drift x${this.combo.toFixed(1)} · Lap ${this.laps + 1}` : `Lap ${this.laps + 1}`,
      summaryMetrics: [
        { label: 'Drift Score', value: `${Math.round(this.score)}` },
        { label: 'Laps', value: `${this.laps}` },
        { label: 'Best Score', value: `${Math.round(Math.max(this.best, this.score))}` },
      ],
    };
  }

  public dispose(): void {
    this.ctx.camera.fov = 55;
    this.ctx.camera.updateProjectionMatrix();
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
