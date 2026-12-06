import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  createGridFloorTexture,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { computeWaveEnemyCount, TOWER_SPECS, type TowerKind } from '../shared/rules';

interface TowerPad {
  index: number;
  x: number;
  z: number;
  padMesh: THREE.Mesh;
  tower: { kind: TowerKind; level: number; cd: number; group: THREE.Group } | null;
}

interface EnemyUnit {
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  speed: number;
  slowTimer: number;
  wpIdx: number;
  x: number;
  z: number;
  alive: boolean;
  shielded: boolean;
  isBoss: boolean;
}

interface Projectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  target: EnemyUnit;
  speed: number;
  damage: number;
  splash: number;
  slow: boolean;
  alive: boolean;
}

const WAYPOINTS: Array<[number, number]> = [
  [-10, -7],
  [-2, -7],
  [-2, 2],
  [5, 2],
  [5, -4],
  [10, -4],
  [10, 6],
];

const PAD_COORDS: Array<[number, number]> = [
  [-6, -4],
  [-6, 1],
  [1.5, -4],
  [1.5, 5.5],
  [7.5, -1],
  [7.5, 3],
];

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class TowerTacticsGame implements IGameModule {
  public readonly id = 'tower-tactics' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private board = new THREE.Group();
  private particles!: ParticlePool;

  private pads: TowerPad[] = [];
  private enemies: EnemyUnit[] = [];
  private projectiles: Projectile[] = [];

  private selectedTower: TowerKind = 'pulse';
  private scrap = 120;
  private coreHp = 10;
  private wave = 1;
  private maxWaves = 5;
  private spawnRemaining = 0;
  private spawnTimer = 0;
  private waveActive = false;
  private score = 0;
  private best = 0;
  private orbitYaw = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x111827);
    ctx.scene.fog = new THREE.Fog(0x111827, 28, 70);
    ctx.scene.add(this.root);
    this.root.add(this.board);

    createThreePointRig(ctx.scene, {
      skyColor: 0xfdba74,
      groundColor: 0x1e293b,
      keyColor: 0xfff7ed,
      shadowBounds: 20,
    });

    // Plateau
    const floorTex = createGridFloorTexture('#1f2937', '#374151', '#f97316', ctx.renderer, 9);
    const plateau = new THREE.Mesh(
      new THREE.BoxGeometry(26, 1.4, 20),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.75, metalness: 0.1 }),
    );
    plateau.position.y = -0.7;
    plateau.receiveShadow = true;
    this.board.add(plateau);

    // Path road blocks
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 });
    for (let i = 0; i < WAYPOINTS.length - 1; i++) {
      const [x1, z1] = WAYPOINTS[i];
      const [x2, z2] = WAYPOINTS[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1) + 1.6;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x2 - x1) > 0.1 ? len : 1.7, 0.12, Math.abs(z2 - z1) > 0.1 ? len : 1.7), pathMat);
      seg.position.set((x1 + x2) / 2, 0.06, (z1 + z2) / 2);
      seg.receiveShadow = true;
      this.board.add(seg);
    }

    // Core Crystal at final waypoint
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.2, roughness: 0.15 }),
    );
    core.position.set(WAYPOINTS[WAYPOINTS.length - 1][0], 1.15, WAYPOINTS[WAYPOINTS.length - 1][1]);
    core.name = 'coreCrystal';
    this.board.add(core);

    // Build pads
    const padGeo = new THREE.CylinderGeometry(1.05, 1.2, 0.25, 8);
    PAD_COORDS.forEach(([px, pz], idx) => {
      const padMesh = new THREE.Mesh(
        padGeo,
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.35 }),
      );
      padMesh.position.set(px, 0.125, pz);
      padMesh.userData.padIndex = idx;
      this.board.add(padMesh);
      this.pads.push({ index: idx, x: px, z: pz, padMesh, tower: null });
    });

    this.particles = new ParticlePool(140, 0.15);
    this.board.add(this.particles.mesh);

    this.resetGame();
  }

  private buildTowerGroup(kind: TowerKind): THREE.Group {
    const g = new THREE.Group();
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
    const accentColor = kind === 'pulse' ? 0xf97316 : kind === 'frost' ? 0x38bdf8 : 0xef4444;
    const headMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.45,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.85, 8), baseMat);
    base.position.y = 0.425;
    base.castShadow = true;
    g.add(base);

    const turret = new THREE.Mesh(
      kind === 'frost' ? new THREE.OctahedronGeometry(0.55, 0) : new THREE.BoxGeometry(0.8, 0.6, 0.9),
      headMat,
    );
    turret.position.y = 1.15;
    turret.name = 'turret';
    g.add(turret);

    if (kind !== 'frost') {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 8), baseMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, -0.55);
      turret.add(barrel);
    }

    return g;
  }

  private resetGame(): void {
    for (const p of this.pads) {
      if (p.tower) {
        this.board.remove(p.tower.group);
        disposeObject3D(p.tower.group);
      }
      p.tower = null;
    }
    for (const e of this.enemies) {
      this.board.remove(e.mesh);
      disposeObject3D(e.mesh);
    }
    for (const pr of this.projectiles) {
      this.board.remove(pr.mesh);
      pr.mesh.geometry.dispose();
    }
    this.enemies = [];
    this.projectiles = [];

    this.scrap = 100;
    this.coreHp = 10;
    this.wave = 1;
    this.waveActive = false;
    this.spawnRemaining = 0;
    this.score = 0;
    this.finished = false;
    this.orbitYaw = 0;

    // Place 1 starter Pulse Turret so player can immediately launch Wave 1
    this.buildOnPad(this.pads[0], 'pulse', true);
  }

  private buildOnPad(pad: TowerPad, kind: TowerKind, free = false): boolean {
    if (pad.tower) {
      // Upgrade existing tower
      const cost = 45 * pad.tower.level;
      if (this.scrap < cost) return false;
      this.scrap -= cost;
      pad.tower.level++;
      pad.tower.group.scale.setScalar(1 + (pad.tower.level - 1) * 0.12);
      this.ctx.audio.build();
      this.particles.burst(pad.x, 1.2, pad.z, 10, 0xfbbf24, 5, 0.9);
      return true;
    }
    const spec = TOWER_SPECS[kind];
    if (!free && this.scrap < spec.cost) return false;
    if (!free) this.scrap -= spec.cost;
    const group = this.buildTowerGroup(kind);
    group.position.set(pad.x, 0.25, pad.z);
    this.board.add(group);
    pad.tower = { kind, level: 1, cd: 0, group };
    if (!free) {
      this.ctx.audio.build();
      this.particles.burst(pad.x, 0.9, pad.z, 10, 0xf97316, 5, 0.9);
    }
    return true;
  }

  public start(): void {
    this.resetGame();
  }

  public selectTool(toolId: string): void {
    if (toolId === 'pulse' || toolId === 'frost' || toolId === 'mortar') {
      this.selectedTower = toolId;
      this.ctx.audio.click();
    }
  }

  public handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('pulse');
    else if (code === 'Digit2') this.selectTool('frost');
    else if (code === 'Digit3') this.selectTool('mortar');
    else if (code === 'Space') this.handleAction('next-wave');
  }

  public handleAction(actionId: string): void {
    if (actionId === 'next-wave' && !this.waveActive && !this.finished) {
      this.waveActive = true;
      this.spawnRemaining = computeWaveEnemyCount(this.wave);
      this.spawnTimer = 0.2;
      this.ctx.audio.click();
    } else if (actionId === 'build-next') {
      const empty = this.pads.find((p) => !p.tower);
      if (empty) this.buildOnPad(empty, this.selectedTower);
    }
  }

  public handlePointerDown(ndcX: number, ndcY: number): void {
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, this.ctx.camera);
    const hits = _raycaster.intersectObjects(this.pads.map((p) => p.padMesh), false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.padIndex as number;
      if (this.pads[idx]) this.buildOnPad(this.pads[idx], this.selectedTower);
    }
  }

  private spawnEnemy(): void {
    const g = new THREE.Group();
    const isBoss = this.wave === this.maxWaves && this.spawnRemaining === 1;
    const isTank = !isBoss && this.spawnRemaining % 4 === 0;
    const isShielded = !isBoss && this.wave >= 2 && this.spawnRemaining % 3 === 0;
    const isSprinter = !isBoss && !isTank && !isShielded && this.spawnRemaining % 2 === 0;
    const color = isBoss ? 0xf43f5e : isTank ? 0xef4444 : isShielded ? 0x0ea5e9 : isSprinter ? 0xa855f7 : 0xeab308;
    const size = isBoss ? 1.45 : isTank ? 1.05 : 0.74;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 }),
    );
    body.position.y = size * 0.5;
    body.castShadow = true;
    g.add(body);
    if (isShielded || isBoss) {
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(size * 0.72, 0.07, 6, 18),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      aura.rotation.x = Math.PI / 2;
      aura.position.y = size * 0.55;
      g.add(aura);
    }
    g.position.set(WAYPOINTS[0][0], 0.1, WAYPOINTS[0][1]);
    this.board.add(g);

    const hp = (isBoss ? 480 : isTank ? 130 : isShielded ? 95 : isSprinter ? 52 : 70) + this.wave * 22;
    this.enemies.push({
      mesh: g,
      hp,
      maxHp: hp,
      speed: isBoss ? 1.85 : isTank ? 2.2 : isSprinter ? 4.6 : 3.2,
      slowTimer: 0,
      wpIdx: 1,
      x: WAYPOINTS[0][0],
      z: WAYPOINTS[0][1],
      alive: true,
      shielded: isShielded || isBoss,
      isBoss,
    });
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);
    const core = this.board.getObjectByName('coreCrystal');
    if (core) core.rotation.y += dt * 1.8;

    if (phase === 'title') {
      const a = elapsed * 0.25;
      this.ctx.camera.position.set(Math.sin(a) * 20, 14, Math.cos(a) * 20);
      this.ctx.camera.lookAt(0, 0.5, 0);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    if (this.ctx.input.isDown('KeyQ') || this.ctx.input.isDown('ArrowLeft')) this.orbitYaw -= dt * 1.3;
    if (this.ctx.input.isDown('KeyE') || this.ctx.input.isDown('ArrowRight')) this.orbitYaw += dt * 1.3;
    this.board.rotation.y = THREE.MathUtils.damp(this.board.rotation.y, this.orbitYaw, 8, dt);

    if (this.waveActive) {
      if (this.spawnRemaining > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnEnemy();
          this.spawnRemaining--;
          this.spawnTimer = 0.85;
        }
      }

      // Move enemies
      for (const e of this.enemies) {
        if (!e.alive) continue;
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        const [tx, tz] = WAYPOINTS[e.wpIdx];
        const dx = tx - e.x;
        const dz = tz - e.z;
        const dist = Math.hypot(dx, dz);
        const spd = e.speed * (e.slowTimer > 0 ? 0.5 : 1);
        if (dist < spd * dt) {
          e.x = tx;
          e.z = tz;
          e.wpIdx++;
          if (e.wpIdx >= WAYPOINTS.length) {
            e.alive = false;
            e.mesh.visible = false;
            this.coreHp = Math.max(0, this.coreHp - (e.isBoss ? 4 : 1));
            this.ctx.audio.hit();
          }
        } else {
          e.x += (dx / dist) * spd * dt;
          e.z += (dz / dist) * spd * dt;
        }
        e.mesh.position.set(e.x, 0.1, e.z);
      }

      // Tower targeting & firing
      for (const p of this.pads) {
        if (!p.tower) continue;
        p.tower.cd = Math.max(0, p.tower.cd - dt);
        const spec = TOWER_SPECS[p.tower.kind];
        const target = this.enemies.find(
          (e) => e.alive && Math.hypot(e.x - p.x, e.z - p.z) <= spec.range,
        );
        if (target && p.tower.cd <= 0) {
          p.tower.cd = 1 / spec.fireRate;
          const turret = p.tower.group.getObjectByName('turret');
          if (turret) turret.rotation.y = Math.atan2(p.x - target.x, p.z - target.z);

          const projMesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshBasicMaterial({
              color: p.tower.kind === 'frost' ? 0x38bdf8 : p.tower.kind === 'mortar' ? 0xef4444 : 0xfbbf24,
            }),
          );
          projMesh.position.set(p.x, 1.3, p.z);
          this.board.add(projMesh);
          this.projectiles.push({
            mesh: projMesh,
            x: p.x,
            y: 1.3,
            z: p.z,
            target,
            speed: 18,
            damage: spec.damage * (1 + (p.tower.level - 1) * 0.45),
            splash: p.tower.kind === 'mortar' ? 2.8 : 0,
            slow: p.tower.kind === 'frost',
            alive: true,
          });
        }
      }

      // Projectiles
      for (const pr of this.projectiles) {
        if (!pr.alive) continue;
        if (!pr.target.alive) {
          pr.alive = false;
          pr.mesh.visible = false;
          continue;
        }
        const dx = pr.target.x - pr.x;
        const dy = 0.5 - pr.y;
        const dz = pr.target.z - pr.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < pr.speed * dt + 0.35) {
          pr.alive = false;
          pr.mesh.visible = false;
          this.damageEnemy(pr.target, pr.damage, pr.slow);
          if (pr.splash > 0) {
            for (const other of this.enemies) {
              if (other !== pr.target && other.alive && Math.hypot(other.x - pr.target.x, other.z - pr.target.z) < pr.splash) {
                this.damageEnemy(other, pr.damage * 0.6, false);
              }
            }
          }
        } else {
          pr.x += (dx / dist) * pr.speed * dt;
          pr.y += (dy / dist) * pr.speed * dt;
          pr.z += (dz / dist) * pr.speed * dt;
          pr.mesh.position.set(pr.x, pr.y, pr.z);
        }
      }

      if (this.coreHp <= 0) {
        this.endMatch(false);
        return;
      }

      const anyAlive = this.enemies.some((e) => e.alive);
      if (this.spawnRemaining === 0 && !anyAlive) {
        this.waveActive = false;
        this.scrap += 65;
        this.score += 200;
        if (this.wave >= this.maxWaves) {
          this.endMatch(true);
          return;
        }
        this.wave++;
        this.ctx.audio.victory();
      }
    }

    this.ctx.camera.position.set(0, 16, 18);
    this.ctx.camera.lookAt(0, 0.3, 0);
  }

  private damageEnemy(e: EnemyUnit, dmg: number, slow: boolean): void {
    const effectiveDmg = e.shielded && !slow && e.slowTimer <= 0 ? dmg * 0.65 : dmg;
    e.hp -= effectiveDmg;
    if (slow) e.slowTimer = 2.8;
    if (e.hp <= 0 && e.alive) {
      e.alive = false;
      e.mesh.visible = false;
      this.scrap += e.isBoss ? 80 : 12;
      this.score += e.isBoss ? 350 : 40;
      this.ctx.audio.hit();
      this.particles.burst(e.x, 0.6, e.z, e.isBoss ? 22 : 8, 0xf97316, 6, 0.9);
    }
  }

  private endMatch(victory: boolean): void {
    this.finished = true;
    const total = Math.round(this.score + this.coreHp * 50);
    if (total > this.best) {
      this.best = total;
      this.ctx.onScoreUpdate?.(this.best);
    }
    this.ctx.onFinishRun(total, victory, this.getHudSnapshot());
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Wave',
      primaryValue: `${this.wave}/${this.maxWaves}`,
      secondaryLabel: 'Scrap',
      secondaryValue: `${Math.round(this.scrap)}`,
      tertiaryLabel: 'Core HP',
      tertiaryValue: `${this.coreHp}/10`,
      healthPct: Math.round((this.coreHp / 10) * 100),
      statusBanner: this.waveActive ? 'Defending Wave' : 'Click Orange Pad to Build · Start Wave',
      summaryMetrics: [
        { label: 'Defense Score', value: `${Math.round(this.score)}` },
        { label: 'Wave Reached', value: `${this.wave}/${this.maxWaves}` },
        { label: 'Core HP', value: `${this.coreHp}/10` },
      ],
      tools: [
        { id: 'pulse', label: 'Pulse Turret', keyHint: '1', badgeText: '40S', roleHint: 'Rapid Single', active: this.selectedTower === 'pulse' },
        { id: 'frost', label: 'Frost Spire', keyHint: '2', badgeText: '55S', roleHint: 'Slows Enemies', active: this.selectedTower === 'frost' },
        { id: 'mortar', label: 'Mortar Cannon', keyHint: '3', badgeText: '75S', roleHint: 'Splash Blast', active: this.selectedTower === 'mortar' },
      ],
      actions: [
        { id: 'build-next', label: 'Build Pad', disabled: this.scrap < TOWER_SPECS[this.selectedTower].cost || this.pads.every((p) => p.tower !== null) },
        { id: 'next-wave', label: this.waveActive ? 'Wave Active' : `Start Wave ${this.wave}`, keyHint: 'Space', primary: true, disabled: this.waveActive },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
