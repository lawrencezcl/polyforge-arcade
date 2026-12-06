import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildCrashDummy,
  createContactShadowMesh,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import {
  PORTAL_LEVELS,
  createPortalState,
  stepPortalMove,
  undoPortalMove,
  type PortalState,
} from '../shared/rules';

const TILE_SIZE = 2.2;

export class PortalPuzzlerGame implements IGameModule {
  public readonly id = 'portal-puzzler' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private boardGroup = new THREE.Group();
  private particles!: ParticlePool;

  private playerMesh!: THREE.Group;
  private playerShadow!: THREE.Mesh;
  private portalRings: THREE.Mesh[] = [];

  private levelIdx = 0;
  private state: PortalState = createPortalState(PORTAL_LEVELS[0]);
  private roomYaw = 0;
  private targetRoomYaw = 0;
  private score = 0;
  private best = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x13111c);
    ctx.scene.fog = new THREE.Fog(0x13111c, 22, 55);
    ctx.scene.add(this.root);
    this.root.add(this.boardGroup);

    createThreePointRig(ctx.scene, {
      skyColor: 0xc4b5fd,
      groundColor: 0x1e1b4b,
      keyColor: 0xfef3c7,
      shadowBounds: 16,
    });

    this.particles = new ParticlePool(100, 0.14);
    this.root.add(this.particles.mesh);

    this.buildLevel(0);
  }

  private buildLevel(idx: number): void {
    this.levelIdx = idx % PORTAL_LEVELS.length;
    const level = PORTAL_LEVELS[this.levelIdx];
    this.state = createPortalState(level);
    this.finished = false;
    this.roomYaw = 0;
    this.targetRoomYaw = 0;

    // Rebuild board meshes
    while (this.boardGroup.children.length > 0) {
      const c = this.boardGroup.children[0];
      this.boardGroup.remove(c);
      disposeObject3D(c);
    }
    this.portalRings = [];

    const half = ((level.size - 1) * TILE_SIZE) / 2;

    // Chamber base plinth
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(level.size * TILE_SIZE + 1.2, 0.9, level.size * TILE_SIZE + 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.7, metalness: 0.25 }),
    );
    base.position.y = -0.5;
    base.receiveShadow = true;
    this.boardGroup.add(base);

    const floorMatA = new THREE.MeshStandardMaterial({ color: 0x2e2a4f, roughness: 0.65, metalness: 0.15 });
    const floorMatB = new THREE.MeshStandardMaterial({ color: 0x38325f, roughness: 0.65, metalness: 0.15 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.5, metalness: 0.3 });

    for (let z = 0; z < level.size; z++) {
      for (let x = 0; x < level.size; x++) {
        const wx = x * TILE_SIZE - half;
        const wz = z * TILE_SIZE - half;
        const kind = level.grid[z][x];

        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(TILE_SIZE - 0.12, 0.2, TILE_SIZE - 0.12),
          (x + z) % 2 === 0 ? floorMatA : floorMatB,
        );
        tile.position.set(wx, -0.05, wz);
        tile.receiveShadow = true;
        this.boardGroup.add(tile);

        if (kind === 'wall') {
          const block = new THREE.Mesh(new THREE.BoxGeometry(TILE_SIZE - 0.24, 1.6, TILE_SIZE - 0.24), wallMat);
          block.position.set(wx, 0.85, wz);
          block.castShadow = true;
          this.boardGroup.add(block);
        } else if (kind === 'portalA' || kind === 'portalB') {
          const color = kind === 'portalA' ? 0x06b6d4 : 0xf97316;
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.62, 0.11, 10, 24),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.2 }),
          );
          ring.position.set(wx, 0.75, wz);
          this.boardGroup.add(ring);
          this.portalRings.push(ring);
        } else if (kind === 'goal') {
          const beacon = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.55, 0),
            new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.4, roughness: 0.15 }),
          );
          beacon.position.set(wx, 0.85, wz);
          this.boardGroup.add(beacon);
          this.portalRings.push(beacon);
        } else if (kind === 'hazard') {
          const hazard = new THREE.Mesh(
            new THREE.ConeGeometry(0.55, 0.65, 4),
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.9, roughness: 0.35 }),
          );
          hazard.position.set(wx, 0.35, wz);
          this.boardGroup.add(hazard);
        }
      }
    }

    this.playerMesh = buildCrashDummy(0xa855f7);
    this.playerMesh.scale.setScalar(0.85);
    this.boardGroup.add(this.playerMesh);
    this.playerShadow = createContactShadowMesh(0.7, 0.45);
    this.boardGroup.add(this.playerShadow);
    this.syncPlayerPosition(true);
  }

  private syncPlayerPosition(snap = false): void {
    const level = PORTAL_LEVELS[this.levelIdx];
    const half = ((level.size - 1) * TILE_SIZE) / 2;
    const tx = this.state.x * TILE_SIZE - half;
    const tz = this.state.z * TILE_SIZE - half;
    if (snap) {
      this.playerMesh.position.set(tx, 0.05, tz);
      this.playerShadow.position.set(tx, 0.07, tz);
    }
  }

  public start(): void {
    this.score = 0;
    this.buildLevel(0);
  }

  private attemptStep(dx: number, dz: number): void {
    const prevX = this.state.x;
    const prevZ = this.state.z;
    const level = PORTAL_LEVELS[this.levelIdx];
    const next = stepPortalMove(level, this.state, dx, dz);
    if (next === this.state) return;

    this.state = next;
    const half = ((level.size - 1) * TILE_SIZE) / 2;
    const wx = next.x * TILE_SIZE - half;
    const wz = next.z * TILE_SIZE - half;

    if (Math.abs(next.x - prevX) > 1 || Math.abs(next.z - prevZ) > 1) {
      this.ctx.audio.portal();
      this.particles.burst(wx, 0.9, wz, 14, 0x06b6d4, 6, 0.9);
    } else {
      this.ctx.audio.click();
    }

    if (next.dead || next.moves > level.parMoves * 2 + 2) {
      this.ctx.audio.hit();
      this.particles.burst(wx, 0.9, wz, 16, 0xef4444, 7, 1);
      this.state = createPortalState(level);
      this.syncPlayerPosition(true);
      return;
    }

    if (next.won) {
      const lvlScore = Math.max(120, 450 - Math.max(0, next.moves - level.parMoves) * 25);
      this.score += lvlScore;
      this.ctx.audio.victory();
      this.particles.burst(wx, 1.2, wz, 22, 0x10b981, 8, 1.1);
      if (this.levelIdx + 1 < PORTAL_LEVELS.length) {
        this.buildLevel(this.levelIdx + 1);
      } else {
        this.finished = true;
        if (this.score > this.best) {
          this.best = this.score;
          this.ctx.onScoreUpdate?.(this.best);
        }
        this.ctx.onFinishRun(this.score, true, this.getHudSnapshot());
      }
    }
  }

  public handleKeyDown(code: string): void {
    if (code === 'KeyW' || code === 'ArrowUp') this.attemptStep(0, -1);
    else if (code === 'KeyS' || code === 'ArrowDown') this.attemptStep(0, 1);
    else if (code === 'KeyA' || code === 'ArrowLeft') this.attemptStep(-1, 0);
    else if (code === 'KeyD' || code === 'ArrowRight') this.attemptStep(1, 0);
    else if (code === 'KeyQ') this.targetRoomYaw += Math.PI / 2;
    else if (code === 'KeyE') this.targetRoomYaw -= Math.PI / 2;
    else if (code === 'KeyZ') this.handleAction('undo');
    else if (code === 'KeyR') this.handleAction('reset');
  }

  public handleAction(actionId: string): void {
    if (actionId === 'undo') {
      this.state = undoPortalMove(this.state);
      this.ctx.audio.click();
    } else if (actionId === 'reset') {
      this.buildLevel(this.levelIdx);
      this.ctx.audio.click();
    } else if (actionId === 'rotate') {
      this.targetRoomYaw += Math.PI / 2;
      this.ctx.audio.click();
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);
    for (const r of this.portalRings) {
      r.rotation.y += dt * 1.8;
    }

    if (phase === 'title') {
      this.boardGroup.rotation.y = elapsed * 0.35;
      this.ctx.camera.position.set(0, 12, 14);
      this.ctx.camera.lookAt(0, 0.5, 0);
      return;
    }

    if (phase !== 'playing') return;

    this.roomYaw = THREE.MathUtils.damp(this.roomYaw, this.targetRoomYaw, 10, dt);
    this.boardGroup.rotation.y = this.roomYaw;

    const level = PORTAL_LEVELS[this.levelIdx];
    const half = ((level.size - 1) * TILE_SIZE) / 2;
    const tx = this.state.x * TILE_SIZE - half;
    const tz = this.state.z * TILE_SIZE - half;
    this.playerMesh.position.x = THREE.MathUtils.damp(this.playerMesh.position.x, tx, 16, dt);
    this.playerMesh.position.z = THREE.MathUtils.damp(this.playerMesh.position.z, tz, 16, dt);
    this.playerShadow.position.set(this.playerMesh.position.x, 0.07, this.playerMesh.position.z);

    const camScale = level.size >= 7 ? 15.2 : 12.8;
    this.ctx.camera.position.set(0, camScale, camScale + 1.0);
    this.ctx.camera.lookAt(0, 0.4, 0);
  }

  public getHudSnapshot(): HudSnapshot {
    const level = PORTAL_LEVELS[this.levelIdx];
    const maxMoves = level.parMoves * 2 + 2;
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Chamber',
      primaryValue: `${this.levelIdx + 1}/${PORTAL_LEVELS.length}`,
      secondaryLabel: 'Moves',
      secondaryValue: `${this.state.moves}/${maxMoves} (Par ${level.parMoves})`,
      tertiaryLabel: 'Score',
      tertiaryValue: `${Math.round(this.score)}`,
      statusBanner: `${level.name} · Overload at ${maxMoves} Moves`,
      summaryMetrics: [
        { label: 'Puzzle Score', value: `${Math.round(this.score)}` },
        { label: 'Chamber', value: `${this.levelIdx + 1}/${PORTAL_LEVELS.length}` },
        { label: 'Moves Used', value: `${this.state.moves}` },
      ],
      actions: [
        { id: 'rotate', label: 'Rotate Room', keyHint: 'Q/E' },
        { id: 'undo', label: 'Undo Move', keyHint: 'Z', disabled: this.state.history.length === 0 },
        { id: 'reset', label: 'Reset Chamber', keyHint: 'R', primary: true },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
