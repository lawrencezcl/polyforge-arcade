import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildCrashDummy,
  createContactShadowMesh,
  createGridFloorTexture,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { computeArenaZoneRadius } from '../shared/rules';

type BotPolicy = 'forager' | 'aggressor' | 'flanker' | 'boss';

interface ArenaActor {
  id: string;
  mesh: THREE.Group;
  shadow: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  energy: number;
  alive: boolean;
  policy: BotPolicy;
  attackCd: number;
  shotCd: number;
  hitFlash: number;
}

interface EnergyOrb {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  active: boolean;
}

interface EnemyBolt {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  alive: boolean;
}

export class TinyArenaGame implements IGameModule {
  public readonly id = 'tiny-arena' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private zoneRing!: THREE.Mesh;
  private zoneRadius = 22;
  private player!: ArenaActor;
  private bots: ArenaActor[] = [];
  private orbs: EnergyOrb[] = [];
  private bolts: EnemyBolt[] = [];

  private round = 1;
  private maxRounds = 3;
  private dashCd = 0;
  private waveCd = 0;
  private shieldCd = 0;
  private shieldActive = 0;
  private score = 0;
  private best = 0;
  private eliminations = 0;
  private matchElapsed = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x0b1220);
    ctx.scene.fog = new THREE.Fog(0x0b1220, 34, 80);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0x6ee7b7,
      groundColor: 0x0f172a,
      keyColor: 0xfffbeb,
      shadowBounds: 26,
    });

    const floorTex = createGridFloorTexture('#111827', '#1f2937', '#10b981', ctx.renderer, 12);
    const arenaFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(24, 25, 0.8, 40),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.75, metalness: 0.15 }),
    );
    arenaFloor.position.y = -0.4;
    arenaFloor.receiveShadow = true;
    this.root.add(arenaFloor);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 10;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 2.2, 8), pillarMat);
      pillar.position.set(Math.cos(a) * r, 1.1, Math.sin(a) * r);
      pillar.castShadow = true;
      this.root.add(pillar);
    }

    this.zoneRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.05, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4 }),
    );
    this.zoneRing.rotation.x = Math.PI / 2;
    this.zoneRing.position.y = 0.25;
    this.root.add(this.zoneRing);

    this.particles = new ParticlePool(160, 0.16);
    this.root.add(this.particles.mesh);

    this.resetMatch();
  }

  private createActor(id: string, color: number, x: number, z: number, policy: BotPolicy, hp = 100, scale = 1): ArenaActor {
    const mesh = buildCrashDummy(color);
    mesh.scale.setScalar(scale);
    mesh.position.set(x, 0, z);
    this.root.add(mesh);
    const shadow = createContactShadowMesh(0.75 * scale, 0.4);
    shadow.position.set(x, 0.02, z);
    this.root.add(shadow);
    return {
      id,
      mesh,
      shadow,
      x,
      z,
      vx: 0,
      vz: 0,
      hp,
      maxHp: hp,
      energy: 0,
      alive: true,
      policy,
      attackCd: 0.5 + Math.random() * 0.9,
      shotCd: 1.4 + Math.random() * 1.4,
      hitFlash: 0,
    };
  }

  private spawnRoundBots(round: number): void {
    for (const b of this.bots) {
      this.root.remove(b.mesh, b.shadow);
      disposeObject3D(b.mesh);
    }
    this.bots = [];
    for (const bolt of this.bolts) {
      this.root.remove(bolt.mesh);
      bolt.mesh.geometry.dispose();
    }
    this.bolts = [];

    const policies: BotPolicy[] = ['forager', 'aggressor', 'flanker'];
    const colors = [0xef4444, 0xf97316, 0xa855f7, 0x38bdf8, 0xeab308, 0xec4899, 0x6366f1];
    const botCount = round === 1 ? 5 : round === 2 ? 7 : 6;
    for (let i = 0; i < botCount; i++) {
      const a = (i / botCount) * Math.PI * 2;
      const r = 12 + (i % 2) * 3;
      this.bots.push(
        this.createActor(
          `r${round}-bot-${i}`,
          colors[i % colors.length],
          Math.cos(a) * r,
          Math.sin(a) * r,
          policies[i % 3],
          75 + round * 20,
          1,
        ),
      );
    }
    if (round === 3) {
      this.bots.push(this.createActor('boss-titan', 0xf43f5e, 0, -14, 'boss', 240, 1.55));
    }
  }

  private resetMatch(): void {
    if (this.player) {
      this.root.remove(this.player.mesh, this.player.shadow);
      disposeObject3D(this.player.mesh);
    }
    for (const o of this.orbs) {
      this.root.remove(o.mesh);
      o.mesh.geometry.dispose();
    }
    this.orbs = [];

    this.round = 1;
    this.zoneRadius = 22;
    this.dashCd = 0;
    this.waveCd = 0;
    this.shieldCd = 0;
    this.shieldActive = 0;
    this.score = 0;
    this.eliminations = 0;
    this.matchElapsed = 0;
    this.finished = false;

    this.player = this.createActor('player', 0x10b981, 0, 0, 'aggressor', 100, 1);
    this.spawnRoundBots(1);

    const orbGeo = new THREE.OctahedronGeometry(0.42, 0);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 4 + (i % 3) * 4.5;
      const mesh = new THREE.Mesh(orbGeo.clone(), orbMat);
      mesh.position.set(Math.cos(a) * r, 0.65, Math.sin(a) * r);
      this.root.add(mesh);
      this.orbs.push({ mesh, x: mesh.position.x, z: mesh.position.z, active: true });
    }
  }

  public start(): void {
    this.resetMatch();
  }

  public handleKeyDown(code: string): void {
    if (code === 'Digit1' || code === 'Space') this.handleAction('dash');
    else if (code === 'Digit2') this.handleAction('shockwave');
    else if (code === 'Digit3') this.handleAction('shield');
  }

  public handleAction(actionId: string): void {
    if (!this.player.alive || this.finished) return;
    if (actionId === 'dash' && this.dashCd <= 0) {
      this.dashCd = 2.6;
      const yaw = this.player.mesh.rotation.y;
      this.player.vx += Math.sin(yaw) * 25;
      this.player.vz += Math.cos(yaw) * 25;
      this.ctx.audio.jump();
      this.particles.burst(this.player.x, 0.7, this.player.z, 10, 0x10b981, 6, 0.9);
    } else if (actionId === 'shockwave' && this.waveCd <= 0) {
      this.waveCd = 4.5;
      this.ctx.audio.explosion();
      this.particles.burst(this.player.x, 0.8, this.player.z, 24, 0x38bdf8, 10, 1.2);
      for (const b of this.bots) {
        if (!b.alive) continue;
        const dx = b.x - this.player.x;
        const dz = b.z - this.player.z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d < 6.8) {
          b.hp -= 50;
          b.vx += (dx / d) * 18;
          b.vz += (dz / d) * 18;
          if (b.hp <= 0) this.killBot(b);
        }
      }
    } else if (actionId === 'shield' && this.shieldCd <= 0) {
      this.shieldCd = 7.5;
      this.shieldActive = 3.5;
      this.ctx.audio.pickup();
    }
  }

  private fireEnemyBolt(from: ArenaActor, angleOffset = 0): void {
    const dx = this.player.x - from.x;
    const dz = this.player.z - from.z;
    const baseAngle = Math.atan2(dz, dx) + angleOffset;
    const spd = 12 + this.round * 1.5;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshBasicMaterial({ color: from.policy === 'boss' ? 0xf43f5e : 0xa855f7 }),
    );
    mesh.position.set(from.x, 0.9, from.z);
    this.root.add(mesh);
    this.bolts.push({
      mesh,
      x: from.x,
      z: from.z,
      vx: Math.cos(baseAngle) * spd,
      vz: Math.sin(baseAngle) * spd,
      life: 2.6,
      alive: true,
    });
  }

  private killBot(b: ArenaActor): void {
    b.alive = false;
    b.mesh.visible = false;
    b.shadow.visible = false;
    this.eliminations++;
    this.score += b.policy === 'boss' ? 800 : 250;
    this.ctx.audio.explosion();
    this.particles.burst(b.x, 1, b.z, 18, 0xef4444, 8, 1.2);
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    for (const o of this.orbs) {
      if (o.active) o.mesh.rotation.y += dt * 2.5;
    }

    if (phase === 'title') {
      this.ctx.camera.position.set(Math.sin(elapsed * 0.25) * 20, 18, Math.cos(elapsed * 0.25) * 20);
      this.ctx.camera.lookAt(0, 0, 0);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    this.matchElapsed += dt;
    this.score += dt * 15;
    this.zoneRadius = computeArenaZoneRadius(this.matchElapsed, 22, 5.5, 0.26 + this.round * 0.06);
    this.zoneRing.scale.set(this.zoneRadius, this.zoneRadius, 1);

    this.dashCd = Math.max(0, this.dashCd - dt);
    this.waveCd = Math.max(0, this.waveCd - dt);
    this.shieldCd = Math.max(0, this.shieldCd - dt);
    this.shieldActive = Math.max(0, this.shieldActive - dt);

    const mx = (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      this.player.vx = THREE.MathUtils.damp(this.player.vx, (mx / len) * 9.8, 10, dt);
      this.player.vz = THREE.MathUtils.damp(this.player.vz, (mz / len) * 9.8, 10, dt);
      this.player.mesh.rotation.y = Math.atan2(mx, mz);
    } else {
      this.player.vx = THREE.MathUtils.damp(this.player.vx, 0, 8, dt);
      this.player.vz = THREE.MathUtils.damp(this.player.vz, 0, 8, dt);
    }

    this.stepActor(this.player, dt, true);

    const aliveBots = this.bots.filter((b) => b.alive);
    for (const b of aliveBots) {
      let tx = 0;
      let tz = 0;
      const distFromCenter = Math.hypot(b.x, b.z);
      if (distFromCenter > this.zoneRadius - 2) {
        tx = -b.x;
        tz = -b.z;
      } else if (b.policy === 'forager') {
        const nearestOrb = this.orbs.find((o) => o.active);
        if (nearestOrb) {
          tx = nearestOrb.x - b.x;
          tz = nearestOrb.z - b.z;
        } else {
          tx = this.player.x - b.x;
          tz = this.player.z - b.z;
        }
      } else if (b.policy === 'aggressor' || b.policy === 'boss') {
        tx = this.player.x - b.x;
        tz = this.player.z - b.z;
      } else {
        const dx = this.player.x - b.x;
        const dz = this.player.z - b.z;
        tx = dx - dz * 0.7;
        tz = dz + dx * 0.7;
      }
      const tl = Math.hypot(tx, tz) || 1;
      const spd = b.policy === 'boss' ? 5.6 : 6.6 + this.round * 0.45;
      b.vx = THREE.MathUtils.damp(b.vx, (tx / tl) * spd, 6, dt);
      b.vz = THREE.MathUtils.damp(b.vz, (tz / tl) * spd, 6, dt);
      b.mesh.rotation.y = Math.atan2(tx, tz);
      this.stepActor(b, dt, false);

      b.shotCd -= dt;
      if (b.shotCd <= 0 && ((b.policy === 'flanker' && this.round >= 2) || b.policy === 'boss')) {
        b.shotCd = b.policy === 'boss' ? 1.8 : 2.5;
        if (b.policy === 'boss') {
          this.fireEnemyBolt(b, -0.25);
          this.fireEnemyBolt(b, 0);
          this.fireEnemyBolt(b, 0.25);
        } else {
          this.fireEnemyBolt(b, 0);
        }
      }

      b.attackCd -= dt;
      const dToPlayer = Math.hypot(this.player.x - b.x, this.player.z - b.z);
      if (dToPlayer < (b.policy === 'boss' ? 2.3 : 1.8) && b.attackCd <= 0) {
        b.attackCd = 0.95;
        if (this.shieldActive <= 0) {
          this.player.hp = Math.max(0, this.player.hp - (b.policy === 'boss' ? 22 : 14));
          this.ctx.audio.hit();
        }
        b.hp -= 25;
        if (b.hp <= 0) this.killBot(b);
      }
    }

    for (const bolt of this.bolts) {
      if (!bolt.alive) continue;
      bolt.life -= dt;
      bolt.x += bolt.vx * dt;
      bolt.z += bolt.vz * dt;
      bolt.mesh.position.set(bolt.x, 0.9, bolt.z);
      if (bolt.life <= 0) {
        bolt.alive = false;
        bolt.mesh.visible = false;
        continue;
      }
      if (Math.hypot(bolt.x - this.player.x, bolt.z - this.player.z) < 1.1) {
        bolt.alive = false;
        bolt.mesh.visible = false;
        if (this.shieldActive <= 0) {
          this.player.hp = Math.max(0, this.player.hp - 12);
          this.ctx.audio.hit();
          this.particles.burst(this.player.x, 0.9, this.player.z, 8, 0xf43f5e, 5, 0.8);
        }
      }
    }

    const remaining = this.bots.filter((b) => b.alive).length;
    if (!this.player.alive || this.player.hp <= 0) {
      this.finishMatch(false);
      return;
    }
    if (remaining === 0) {
      this.score += 450;
      if (this.round < this.maxRounds) {
        this.round++;
        this.matchElapsed = Math.max(0, this.matchElapsed * 0.45);
        this.player.hp = Math.min(100, this.player.hp + 35);
        this.spawnRoundBots(this.round);
        this.ctx.audio.victory();
      } else {
        this.score += 600;
        this.finishMatch(true);
        return;
      }
    }

    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, this.player.x * 0.65, 6, dt);
    this.ctx.camera.position.y = 18;
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, this.player.z * 0.65 + 16, 6, dt);
    this.ctx.camera.lookAt(this.player.x * 0.65, 0.8, this.player.z * 0.65);
  }

  private stepActor(actor: ArenaActor, dt: number, isPlayer: boolean): void {
    actor.x = THREE.MathUtils.clamp(actor.x + actor.vx * dt, -22.5, 22.5);
    actor.z = THREE.MathUtils.clamp(actor.z + actor.vz * dt, -22.5, 22.5);
    actor.mesh.position.set(actor.x, 0, actor.z);
    actor.shadow.position.set(actor.x, 0.02, actor.z);

    if (Math.hypot(actor.x, actor.z) > this.zoneRadius) {
      if (!isPlayer || this.shieldActive <= 0) {
        actor.hp -= 14 * dt;
        if (actor.hp <= 0) {
          actor.alive = false;
          if (!isPlayer) {
            actor.mesh.visible = false;
            actor.shadow.visible = false;
          }
        }
      }
    }

    for (const o of this.orbs) {
      if (!o.active) continue;
      if (Math.hypot(o.x - actor.x, o.z - actor.z) < 1.35) {
        o.active = false;
        o.mesh.visible = false;
        actor.hp = Math.min(actor.maxHp, actor.hp + 15);
        if (isPlayer) {
          this.score += 50;
          this.ctx.audio.pickup();
          this.particles.burst(o.x, 0.6, o.z, 6, 0x34d399, 4, 0.7);
        }
      }
    }
  }

  private finishMatch(victory: boolean): void {
    this.finished = true;
    if (this.score > this.best) {
      this.best = Math.round(this.score);
      this.ctx.onScoreUpdate?.(this.best);
    }
    this.ctx.onFinishRun(Math.round(this.score), victory, this.getHudSnapshot());
  }

  public getHudSnapshot(): HudSnapshot {
    const aliveBots = this.bots.filter((b) => b.alive).length;
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: `Round ${this.round}/${this.maxRounds}`,
      primaryValue: `${aliveBots} Foes Left`,
      secondaryLabel: 'Elims',
      secondaryValue: `${this.eliminations}`,
      tertiaryLabel: 'Zone',
      tertiaryValue: `${Math.round(this.zoneRadius)}m`,
      healthPct: Math.round(this.player?.hp ?? 0),
      statusBanner:
        this.round === 3
          ? 'FINAL ROUND · Defeat Titan Boss!'
          : this.shieldActive > 0
            ? 'Shielded'
            : `Zone ${Math.round(this.zoneRadius)}m`,
      summaryMetrics: [
        { label: 'Survival Score', value: `${Math.round(this.score)}` },
        { label: 'Round Reached', value: `${this.round}/${this.maxRounds}` },
        { label: 'Eliminations', value: `${this.eliminations}` },
      ],
      tools: [
        { id: 'dash', label: 'Dash', keyHint: '1', badgeText: this.dashCd > 0 ? `${this.dashCd.toFixed(1)}s` : 'Ready', roleHint: 'Burst Escape', active: this.dashCd <= 0 },
        { id: 'shockwave', label: 'Shockwave', keyHint: '2', badgeText: this.waveCd > 0 ? `${this.waveCd.toFixed(1)}s` : 'Ready', roleHint: 'AoE Knockback', active: this.waveCd <= 0 },
        { id: 'shield', label: 'Aegis', keyHint: '3', badgeText: this.shieldCd > 0 ? `${this.shieldCd.toFixed(1)}s` : 'Ready', roleHint: '3.5s Immunity', active: this.shieldCd <= 0 },
      ],
      actions: [
        { id: 'dash', label: 'Dash', keyHint: '1', primary: true, disabled: this.dashCd > 0 },
        { id: 'shockwave', label: 'Shockwave', keyHint: '2', disabled: this.waveCd > 0 },
        { id: 'shield', label: 'Shield', keyHint: '3', disabled: this.shieldCd > 0 },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
