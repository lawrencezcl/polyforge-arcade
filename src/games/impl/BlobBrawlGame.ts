import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  createContactShadowMesh,
  createGridFloorTexture,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { computeElasticKnockback } from '../shared/rules';

interface BlobFighter {
  id: string;
  isPlayer: boolean;
  mesh: THREE.Group;
  shadow: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  alive: boolean;
  dashCd: number;
}

export class BlobBrawlGame implements IGameModule {
  public readonly id = 'blob-brawl' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private spinnerBar!: THREE.Mesh;
  private springPads: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  private fighters: BlobFighter[] = [];
  private player!: BlobFighter;

  private barAngle = 0;
  private score = 0;
  private best = 0;
  private knockouts = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x1e1b2e);
    ctx.scene.fog = new THREE.Fog(0x1e1b2e, 28, 70);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0xf9a8d4,
      groundColor: 0x312e81,
      keyColor: 0xfff1f2,
      shadowBounds: 20,
    });

    // Bouncy party platform
    const floorTex = createGridFloorTexture('#2e1065', '#4c1d95', '#ec4899', ctx.renderer, 8);
    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 12.2, 1.2, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.45, metalness: 0.1 }),
    );
    stage.position.y = -0.6;
    stage.receiveShadow = true;
    this.root.add(stage);

    // Sweeping hazard bar
    this.spinnerBar = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.7, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.5, roughness: 0.3 }),
    );
    this.spinnerBar.position.y = 0.65;
    this.spinnerBar.castShadow = true;
    this.root.add(this.spinnerBar);

    // 4 Spring bounce pads
    const padGeo = new THREE.CylinderGeometry(1.15, 1.25, 0.25, 16);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.6, roughness: 0.3 });
    for (const [px, pz] of [
      [-6.5, -6.5],
      [6.5, -6.5],
      [-6.5, 6.5],
      [6.5, 6.5],
    ]) {
      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.position.set(px, 0.12, pz);
      this.root.add(mesh);
      this.springPads.push({ x: px, z: pz, mesh });
    }

    this.particles = new ParticlePool(140, 0.16);
    this.root.add(this.particles.mesh);

    this.resetMatch();
  }

  private createBlobMesh(color: number): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.82, 18, 14), mat);
    body.scale.set(1.05, 0.9, 1.05);
    body.position.y = 0.75;
    body.castShadow = true;
    g.add(body);

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    for (const sx of [-0.25, 0.25]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), whiteMat);
      sclera.position.set(sx, 0.92, -0.66);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), eyeMat);
      pupil.position.set(sx, 0.92, -0.78);
      g.add(sclera, pupil);
    }

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.06, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25, metalness: 0.7 }),
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 1.52;
    g.add(crown);

    return g;
  }

  private resetMatch(): void {
    for (const f of this.fighters) {
      this.root.remove(f.mesh, f.shadow);
      disposeObject3D(f.mesh);
    }
    this.fighters = [];
    this.score = 0;
    this.knockouts = 0;
    this.barAngle = 0;
    this.finished = false;

    const palette = [0xec4899, 0x38bdf8, 0x22c55e, 0xf59e0b, 0xa855f7, 0xf43f5e];
    for (let i = 0; i < 6; i++) {
      const isPlayer = i === 0;
      const a = (i / 6) * Math.PI * 2;
      const r = isPlayer ? 0 : 7.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const mesh = this.createBlobMesh(palette[i]);
      mesh.position.set(x, 0, z);
      this.root.add(mesh);
      const shadow = createContactShadowMesh(0.95, 0.42);
      shadow.position.set(x, 0.02, z);
      this.root.add(shadow);

      const f: BlobFighter = {
        id: isPlayer ? 'player' : `blob-${i}`,
        isPlayer,
        mesh,
        shadow,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 0.85,
        alive: true,
        dashCd: 0,
      };
      this.fighters.push(f);
      if (isPlayer) this.player = f;
    }
  }

  public start(): void {
    this.resetMatch();
  }

  public handleKeyDown(code: string): void {
    if (code === 'Space' && this.player.alive && this.player.dashCd <= 0) {
      this.player.dashCd = 1.5;
      const yaw = this.player.mesh.rotation.y;
      this.player.vx -= Math.sin(yaw) * 16;
      this.player.vz -= Math.cos(yaw) * 16;
      this.player.vy = 5.5;
      this.player.mesh.scale.set(0.8, 1.25, 0.8);
      this.ctx.audio.jump();
      this.particles.burst(this.player.x, 0.6, this.player.z, 10, 0xec4899, 6, 1);
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);
    this.barAngle += dt * 1.15;
    this.spinnerBar.rotation.y = this.barAngle;

    if (phase === 'title') {
      const a = elapsed * 0.28;
      this.ctx.camera.position.set(Math.sin(a) * 18, 11, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 0.6, 0);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    // Player movement
    const mx = (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 0 && this.player.alive) {
      this.player.vx += (mx / len) * 28 * dt;
      this.player.vz += (mz / len) * 28 * dt;
      this.player.mesh.rotation.y = Math.atan2(-mx, -mz);
    }

    // AI blobs seek center or push nearest neighbor
    for (const f of this.fighters) {
      if (!f.alive) continue;
      f.dashCd = Math.max(0, f.dashCd - dt);
      if (!f.isPlayer) {
        const distCenter = Math.hypot(f.x, f.z);
        let tx = -f.x;
        let tz = -f.z;
        if (distCenter < 9.5) {
          tx = this.player.x - f.x;
          tz = this.player.z - f.z;
        }
        const tl = Math.hypot(tx, tz) || 1;
        f.vx += (tx / tl) * 16 * dt;
        f.vz += (tz / tl) * 16 * dt;
        f.mesh.rotation.y = Math.atan2(-tx, -tz);
      }

      // Gravity & friction
      f.vy -= 24 * dt;
      f.vx *= Math.pow(0.25, dt);
      f.vz *= Math.pow(0.25, dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;

      const onStage = Math.hypot(f.x, f.z) <= 13.6;
      if (onStage && f.y < 0) {
        f.y = 0;
        if (f.vy < -4) {
          f.mesh.scale.set(1.22, 0.78, 1.22);
        }
        f.vy = 0;
      }

      // Spring pads
      for (const pad of this.springPads) {
        if (Math.hypot(f.x - pad.x, f.z - pad.z) < 1.5 && f.y < 0.6) {
          f.vy = 11.5;
          f.mesh.scale.set(0.8, 1.3, 0.8);
          this.ctx.audio.jump();
          this.particles.burst(pad.x, 0.4, pad.z, 8, 0x22d3ee, 5, 0.9);
        }
      }

      // Spinning hazard bar check
      if (f.y < 1.25 && onStage) {
        const cos = Math.cos(-this.barAngle);
        const sin = Math.sin(-this.barAngle);
        const lx = f.x * cos - f.z * sin;
        const lz = f.x * sin + f.z * cos;
        if (Math.abs(lx) < 11.2 && Math.abs(lz) < 0.95) {
          const pushSign = lz >= 0 ? 1 : -1;
          f.vx += -Math.sin(-this.barAngle) * pushSign * 14;
          f.vz += Math.cos(-this.barAngle) * pushSign * 14;
          f.vy = 5;
          this.ctx.audio.hit();
        }
      }

      // Ring out check
      if (f.y < -8) {
        f.alive = false;
        f.mesh.visible = false;
        f.shadow.visible = false;
        if (!f.isPlayer) {
          this.knockouts++;
          this.score += 300;
          this.ctx.audio.explosion();
        }
      }

      f.mesh.scale.x = THREE.MathUtils.damp(f.mesh.scale.x, 1, 10, dt);
      f.mesh.scale.y = THREE.MathUtils.damp(f.mesh.scale.y, 1, 10, dt);
      f.mesh.scale.z = THREE.MathUtils.damp(f.mesh.scale.z, 1, 10, dt);
      f.mesh.position.set(f.x, f.y, f.z);
      f.shadow.visible = f.alive && onStage;
      f.shadow.position.set(f.x, 0.02, f.z);
    }

    // Blob-vs-blob elastic collisions
    for (let i = 0; i < this.fighters.length; i++) {
      const a = this.fighters[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.fighters.length; j++) {
        const b = this.fighters[j];
        if (!b.alive) continue;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < a.radius + b.radius && Math.abs(b.y - a.y) < 1.2) {
          const kb = computeElasticKnockback(a.x, a.z, b.x, b.z, 14);
          a.vx -= kb.nx * kb.impulse;
          a.vz -= kb.nz * kb.impulse;
          b.vx += kb.nx * kb.impulse;
          b.vz += kb.nz * kb.impulse;
          a.mesh.scale.set(1.25, 0.78, 1.25);
          b.mesh.scale.set(1.25, 0.78, 1.25);
          this.ctx.audio.hit();
          this.particles.burst((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 8, 0xf472b6, 6, 0.9);
        }
      }
    }

    this.score += dt * 15;
    const botsAlive = this.fighters.filter((f) => !f.isPlayer && f.alive).length;
    if (!this.player.alive) {
      this.endBrawl(false);
      return;
    }
    if (botsAlive === 0) {
      this.score += 500;
      this.endBrawl(true);
      return;
    }

    this.ctx.camera.position.set(0, 15.5, 17);
    this.ctx.camera.lookAt(0, 0.5, 0);
  }

  private endBrawl(victory: boolean): void {
    this.finished = true;
    const finalScore = Math.round(this.score);
    if (finalScore > this.best) {
      this.best = finalScore;
      this.ctx.onScoreUpdate?.(this.best);
    }
    this.ctx.onFinishRun(finalScore, victory, this.getHudSnapshot());
  }

  public getHudSnapshot(): HudSnapshot {
    const alive = this.fighters.filter((f) => f.alive).length;
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Blobs Left',
      primaryValue: `${alive}/6`,
      secondaryLabel: 'Knockouts',
      secondaryValue: `${this.knockouts}`,
      tertiaryLabel: 'Score',
      tertiaryValue: `${Math.round(this.score)}`,
      statusBanner: this.player?.dashCd > 0 ? 'Slam Recharging' : 'Space: Elastic Slam',
      summaryMetrics: [
        { label: 'Brawl Score', value: `${Math.round(this.score)}` },
        { label: 'Knockouts', value: `${this.knockouts}` },
        { label: 'Best Score', value: `${Math.round(Math.max(this.best, this.score))}` },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
