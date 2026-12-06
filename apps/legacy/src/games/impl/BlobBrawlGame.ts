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
  isBoss?: boolean;
  mass: number;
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

const ROUND_RADII = [13.5, 11.2, 9.4];

export class BlobBrawlGame implements IGameModule {
  public readonly id = 'blob-brawl' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private stageMesh!: THREE.Mesh;
  private spinnerBar!: THREE.Mesh;
  private spinnerBar2!: THREE.Mesh;
  private springPads: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  private fighters: BlobFighter[] = [];
  private player!: BlobFighter;

  private round = 1;
  private maxRounds = 3;
  private stageRadius = 13.5;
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

    const floorTex = createGridFloorTexture('#2e1065', '#4c1d95', '#ec4899', ctx.renderer, 8);
    this.stageMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 12.2, 1.2, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.45, metalness: 0.1 }),
    );
    this.stageMesh.position.y = -0.6;
    this.stageMesh.receiveShadow = true;
    this.root.add(this.stageMesh);

    this.spinnerBar = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.7, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.5, roughness: 0.3 }),
    );
    this.spinnerBar.position.y = 0.65;
    this.spinnerBar.castShadow = true;
    this.root.add(this.spinnerBar);

    this.spinnerBar2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.7, 19),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x991b1b, emissiveIntensity: 0.6, roughness: 0.3 }),
    );
    this.spinnerBar2.position.y = 0.65;
    this.spinnerBar2.visible = false;
    this.root.add(this.spinnerBar2);

    const padGeo = new THREE.CylinderGeometry(1.15, 1.25, 0.25, 16);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.6, roughness: 0.3 });
    for (const [px, pz] of [
      [-5.5, -5.5],
      [5.5, -5.5],
      [-5.5, 5.5],
      [5.5, 5.5],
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

  private createBlobMesh(color: number, scale = 1): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.22,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.82 * scale, 18, 14), mat);
    body.scale.set(1.05, 0.9, 1.05);
    body.position.y = 0.75 * scale;
    body.castShadow = true;
    g.add(body);

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    for (const sx of [-0.25 * scale, 0.25 * scale]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.16 * scale, 10, 10), whiteMat);
      sclera.position.set(sx, 0.92 * scale, -0.66 * scale);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09 * scale, 8, 8), eyeMat);
      pupil.position.set(sx, 0.92 * scale, -0.78 * scale);
      g.add(sclera, pupil);
    }

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.28 * scale, 0.06 * scale, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25, metalness: 0.7 }),
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 1.52 * scale;
    g.add(crown);

    return g;
  }

  private setupRound(round: number): void {
    for (const f of this.fighters) {
      this.root.remove(f.mesh, f.shadow);
      disposeObject3D(f.mesh);
    }
    this.fighters = [];
    this.round = round;
    this.stageRadius = ROUND_RADII[round - 1];
    const ratio = this.stageRadius / 13.5;
    this.stageMesh.scale.set(ratio, 1, ratio);
    this.spinnerBar.scale.set(ratio, 1, 1);
    this.spinnerBar2.visible = round >= 2;
    this.spinnerBar2.scale.set(1, 1, ratio);

    for (let i = 0; i < this.springPads.length; i++) {
      const base = [
        [-5.8, -5.8],
        [5.8, -5.8],
        [-5.8, 5.8],
        [5.8, 5.8],
      ][i];
      this.springPads[i].x = base[0] * ratio;
      this.springPads[i].z = base[1] * ratio;
      this.springPads[i].mesh.position.set(this.springPads[i].x, 0.12, this.springPads[i].z);
    }

    const palette = [0xec4899, 0x38bdf8, 0x22c55e, 0xf59e0b, 0xa855f7, 0xf43f5e, 0x14b8a6];
    const count = round === 1 ? 6 : round === 2 ? 7 : 6;
    for (let i = 0; i < count; i++) {
      const isPlayer = i === 0;
      const isBoss = !isPlayer && round === 3 && i === 1;
      const scale = isBoss ? 1.45 : 1;
      const a = (i / count) * Math.PI * 2;
      const r = isPlayer ? 0 : this.stageRadius * 0.56;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const mesh = this.createBlobMesh(isBoss ? 0xf43f5e : palette[i % palette.length], scale);
      mesh.position.set(x, 0, z);
      this.root.add(mesh);
      const shadow = createContactShadowMesh(0.95 * scale, 0.42);
      shadow.position.set(x, 0.02, z);
      this.root.add(shadow);

      const f: BlobFighter = {
        id: isPlayer ? 'player' : `r${round}-blob-${i}`,
        isPlayer,
        isBoss,
        mass: isBoss ? 1.85 : 1,
        mesh,
        shadow,
        x,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 0.85 * scale,
        alive: true,
        dashCd: 0,
      };
      this.fighters.push(f);
      if (isPlayer) this.player = f;
    }
  }

  private resetMatch(): void {
    this.score = 0;
    this.knockouts = 0;
    this.barAngle = 0;
    this.finished = false;
    this.setupRound(1);
  }

  public start(): void {
    this.resetMatch();
  }

  public handleKeyDown(code: string): void {
    if (code === 'Space' && this.player.alive && this.player.dashCd <= 0) {
      this.player.dashCd = 1.4;
      const yaw = this.player.mesh.rotation.y;
      this.player.vx -= Math.sin(yaw) * 18;
      this.player.vz -= Math.cos(yaw) * 18;
      this.player.vy = 5.5;
      this.player.mesh.scale.set(0.8, 1.25, 0.8);
      this.ctx.audio.jump();
      this.particles.burst(this.player.x, 0.6, this.player.z, 10, 0xec4899, 6, 1);
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);
    const barRate = 1.2 + (this.round - 1) * 0.55;
    this.barAngle += dt * barRate;
    this.spinnerBar.rotation.y = this.barAngle;
    this.spinnerBar2.rotation.y = -this.barAngle * 0.85;

    if (phase === 'title') {
      const a = elapsed * 0.28;
      this.ctx.camera.position.set(Math.sin(a) * 18, 11, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 0.6, 0);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    const mx = (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 0 && this.player.alive) {
      this.player.vx += (mx / len) * 29 * dt;
      this.player.vz += (mz / len) * 29 * dt;
      this.player.mesh.rotation.y = Math.atan2(-mx, -mz);
    }

    for (const f of this.fighters) {
      if (!f.alive) continue;
      f.dashCd = Math.max(0, f.dashCd - dt);
      if (!f.isPlayer) {
        const distCenter = Math.hypot(f.x, f.z);
        let tx = -f.x;
        let tz = -f.z;
        if (distCenter < this.stageRadius * 0.72) {
          tx = this.player.x - f.x;
          tz = this.player.z - f.z;
        }
        const tl = Math.hypot(tx, tz) || 1;
        const chaseAccel = 16 + this.round * 2.5;
        f.vx += (tx / tl) * chaseAccel * dt;
        f.vz += (tz / tl) * chaseAccel * dt;
        f.mesh.rotation.y = Math.atan2(-tx, -tz);
      }

      f.vy -= 24 * dt;
      f.vx *= Math.pow(0.25, dt);
      f.vz *= Math.pow(0.25, dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;

      const onStage = Math.hypot(f.x, f.z) <= this.stageRadius + 0.15;
      if (onStage && f.y < 0) {
        f.y = 0;
        if (f.vy < -4) f.mesh.scale.set(1.22, 0.78, 1.22);
        f.vy = 0;
      }

      for (const pad of this.springPads) {
        if (Math.hypot(f.x - pad.x, f.z - pad.z) < 1.5 && f.y < 0.6) {
          f.vy = 11.5;
          f.mesh.scale.set(0.8, 1.3, 0.8);
          this.ctx.audio.jump();
          this.particles.burst(pad.x, 0.4, pad.z, 8, 0x22d3ee, 5, 0.9);
        }
      }

      // Check hazard bar(s)
      const checkBar = (angle: number) => {
        const cos = Math.cos(-angle);
        const sin = Math.sin(-angle);
        const lx = f.x * cos - f.z * sin;
        const lz = f.x * sin + f.z * cos;
        if (Math.abs(lx) < this.stageRadius * 0.85 && Math.abs(lz) < 0.95) {
          const pushSign = lz >= 0 ? 1 : -1;
          f.vx += -Math.sin(-angle) * pushSign * (15 / f.mass);
          f.vz += Math.cos(-angle) * pushSign * (15 / f.mass);
          f.vy = 5.5;
          this.ctx.audio.hit();
        }
      };

      if (f.y < 1.25 && onStage) {
        checkBar(this.barAngle);
        if (this.spinnerBar2.visible) checkBar(-this.barAngle * 0.85 + Math.PI / 2);
      }

      if (f.y < -8) {
        f.alive = false;
        f.mesh.visible = false;
        f.shadow.visible = false;
        if (!f.isPlayer) {
          this.knockouts++;
          this.score += f.isBoss ? 700 : 300;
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

    for (let i = 0; i < this.fighters.length; i++) {
      const a = this.fighters[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.fighters.length; j++) {
        const b = this.fighters[j];
        if (!b.alive) continue;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist < a.radius + b.radius && Math.abs(b.y - a.y) < 1.2) {
          const kb = computeElasticKnockback(a.x, a.z, b.x, b.z, 15);
          a.vx -= (kb.nx * kb.impulse) / a.mass;
          a.vz -= (kb.nz * kb.impulse) / a.mass;
          b.vx += (kb.nx * kb.impulse) / b.mass;
          b.vz += (kb.nz * kb.impulse) / b.mass;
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
      if (this.round < this.maxRounds) {
        this.ctx.audio.victory();
        this.setupRound(this.round + 1);
      } else {
        this.score += 600;
        this.endBrawl(true);
      }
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
    const aliveBots = this.fighters.filter((f) => !f.isPlayer && f.alive).length;
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: `Round ${this.round}/${this.maxRounds}`,
      primaryValue: `${aliveBots} Rivals Left`,
      secondaryLabel: 'Knockouts',
      secondaryValue: `${this.knockouts}`,
      tertiaryLabel: 'Ring Radius',
      tertiaryValue: `${this.stageRadius.toFixed(1)}m`,
      statusBanner: this.round === 3 ? 'FINAL RING · Knock Out Heavy Boss Blob!' : this.player?.dashCd > 0 ? 'Slam Recharging' : 'Space: Elastic Slam',
      summaryMetrics: [
        { label: 'Brawl Score', value: `${Math.round(this.score)}` },
        { label: 'Round', value: `${this.round}/${this.maxRounds}` },
        { label: 'Knockouts', value: `${this.knockouts}` },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
