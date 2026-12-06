import * as THREE from 'three';
import type { GameContext, GameId, GamePhase, HudSnapshot, HudSummaryMetric, IGameModule } from '../types';
import {
  ParticlePool,
  buildCrashDummy,
  buildDriftCar,
  buildLowPolyTree,
  buildPetCreature,
  buildSubmarine,
  createCanvasTexture,
  createThreePointRig,
  disposeObject3D,
} from './threeHelpers';

export { buildCrashDummy, buildDriftCar, buildLowPolyTree, buildPetCreature, buildSubmarine };

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPt = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

export abstract class BaseThreeGame implements IGameModule {
  public abstract readonly id: GameId;
  protected ctx!: GameContext;
  protected root = new THREE.Group();
  protected particles!: ParticlePool;
  protected score = 0;
  protected started = false;
  protected ended = false;
  protected hitstop = 0;
  protected trauma = 0;
  protected camLook = new THREE.Vector3(0, 0, 0);
  protected elapsedRun = 0;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.root = new THREE.Group();
    ctx.scene.add(this.root);
    this.particles = new ParticlePool(160, 0.14);
    this.root.add(this.particles.mesh);
    this.ended = false;
    this.started = false;
    this.score = 0;
    this.elapsedRun = 0;
    this.setupScene();
  }

  protected abstract setupScene(): void;
  protected abstract onStartRun(): void;
  protected abstract onStep(dt: number, elapsed: number): void;
  public abstract getHudSnapshot(): HudSnapshot;

  public start(): void {
    this.ended = false;
    this.started = true;
    this.score = 0;
    this.elapsedRun = 0;
    this.hitstop = 0;
    this.trauma = 0;
    this.onStartRun();
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    if (phase === 'paused') return;

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
    }

    if (phase === 'title') {
      this.onTitleOrbit(dt, elapsed);
      this.particles.update(dt);
      return;
    }

    if (phase !== 'playing' || this.ended) {
      this.particles.update(dt);
      return;
    }

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.particles.update(dt);
      return;
    }

    this.elapsedRun += dt;
    this.onStep(dt, elapsed);
    this.particles.update(dt);
  }

  protected onTitleOrbit(_dt: number, elapsed: number): void {
    const r = 17;
    this.ctx.camera.position.set(Math.cos(elapsed * 0.25) * r, 11, Math.sin(elapsed * 0.25) * r);
    this.ctx.camera.lookAt(0, 1, 0);
  }

  public handleKeyDown(_code: string): void {}
  public handlePointerDown(_ndcX: number, _ndcY: number, _button: number): void {}
  public handlePointerMove(_ndcX: number, _ndcY: number): void {}
  public handleAction(_actionId: string): void {}
  public selectTool(_toolId: string): void {}

  protected addScore(delta: number): void {
    this.score = Math.max(0, Math.round(this.score + delta));
    if (this.score > this.ctx.bestScore) {
      this.ctx.onScoreUpdate?.(this.score);
    }
  }

  protected triggerFinish(victory: boolean, outcomeTitle: string, summaryMetrics: HudSummaryMetric[]): void {
    if (this.ended) return;
    this.ended = true;
    if (victory) {
      this.ctx.audio.playWin();
    } else {
      this.ctx.audio.playCrash(0.8);
    }
    const snap = this.getHudSnapshot();
    this.ctx.onFinishRun(this.score, victory, {
      ...snap,
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      victory,
      outcomeTitle,
      summaryMetrics,
    });
  }

  protected raycastFloor(ndcX: number, ndcY: number, planeY = 0): THREE.Vector3 | null {
    _ndc.set(ndcX, ndcY);
    _ray.setFromCamera(_ndc, this.ctx.camera);
    _plane.constant = -planeY;
    const hit = _ray.ray.intersectPlane(_plane, _hitPt);
    return hit ? _hitPt.clone() : null;
  }

  protected raycastObjects(ndcX: number, ndcY: number, objects: THREE.Object3D[]): THREE.Intersection[] {
    _ndc.set(ndcX, ndcY);
    _ray.setFromCamera(_ndc, this.ctx.camera);
    return _ray.intersectObjects(objects, true);
  }

  protected dampCamera(
    px: number,
    py: number,
    pz: number,
    lx: number,
    ly: number,
    lz: number,
    dt: number,
    k = 7,
  ): void {
    const t = 1 - Math.exp(-k * dt);
    const shake = this.trauma * this.trauma * 0.45;
    const sx = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    _camGoal.set(px + sx, py + sy, pz);
    _lookGoal.set(lx, ly, lz);
    this.ctx.camera.position.lerp(_camGoal, t);
    this.camLook.lerp(_lookGoal, t);
    this.ctx.camera.lookAt(this.camLook);
  }

  protected setupAtmosphere(
    bgHex: number,
    fogNear = 28,
    fogFar = 90,
    rigOptions?: Parameters<typeof createThreePointRig>[1],
  ): void {
    this.ctx.scene.background = new THREE.Color(bgHex);
    this.ctx.scene.fog = new THREE.Fog(bgHex, fogNear, fogFar);
    createThreePointRig(this.ctx.scene, rigOptions);
  }

  public dispose(): void {
    disposeObject3D(this.root);
    this.ctx.scene.remove(this.root);
  }
}

// ============================================================================
// Composite 3-12 Part Procedural Models (Bottom-Center Grounded)
// ============================================================================

export function buildRocketShip(hullHex = 0x60a5fa): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.35, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.1, metalness: 0.9, emissive: 0x0284c7, emissiveIntensity: 0.3 });
  const flameMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf97316, emissiveIntensity: 1.5, roughness: 0.2 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.35, 14), hullMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.5;
  g.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.65, 14), trimMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.5, -0.98);
  g.add(nose);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), glassMat);
  canopy.scale.set(0.9, 0.65, 1.35);
  canopy.position.set(0, 0.76, -0.2);
  g.add(canopy);

  for (const sx of [-0.46, 0.46]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.55), hullMat);
    fin.position.set(sx, 0.45, 0.38);
    fin.rotation.z = sx < 0 ? 0.25 : -0.25;
    g.add(fin);
  }

  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.24, 12), trimMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 0.5, 0.78);
  g.add(nozzle);

  const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 10), flameMat);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0, 0.5, 1.05);
  exhaust.name = 'exhaust';
  g.add(exhaust);

  return g;
}

export function buildTrainLocomotive(colorHex = 0x10b981): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.85 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.4 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 2.1), darkMat);
  chassis.position.y = 0.26;
  g.add(chassis);

  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.15, 14), bodyMat);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 0.65, -0.25);
  boiler.castShadow = true;
  g.add(boiler);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.72), bodyMat);
  cab.position.set(0, 0.76, 0.62);
  cab.castShadow = true;
  g.add(cab);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.82), brassMat);
  roof.position.set(0, 1.18, 0.62);
  g.add(roof);

  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.38, 10), darkMat);
  stack.position.set(0, 1.12, -0.62);
  g.add(stack);

  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), lightMat);
  headlamp.rotation.x = Math.PI / 2;
  headlamp.position.set(0, 0.72, -0.88);
  g.add(headlamp);

  for (const wx of [-0.46, 0.46]) {
    for (const wz of [-0.6, 0.1, 0.65]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), brassMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.18, wz);
      g.add(wheel);
    }
  }

  return g;
}

export function buildMechWalker(hullHex = 0xf97316, weaponHex = 0x38bdf8): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.45, metalness: 0.5 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const glowMat = new THREE.MeshStandardMaterial({ color: weaponHex, emissive: weaponHex, emissiveIntensity: 0.9, roughness: 0.2 });

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.24, 0.45), frameMat);
  pelvis.position.y = 0.86;
  g.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 0.68), hullMat);
  torso.position.y = 1.38;
  torso.castShadow = true;
  g.add(torso);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.14), glowMat);
  visor.position.set(0, 1.48, -0.35);
  g.add(visor);

  for (const sx of [-0.62, 0.62]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.62), frameMat);
    pod.position.set(sx, 1.56, -0.1);
    g.add(pod);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8), glowMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(sx, 1.54, -0.5);
    g.add(barrel);
  }

  for (const sx of [-0.26, 0.26]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), frameMat);
    leg.position.set(sx, 0.44, 0);
    g.add(leg);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.42), hullMat);
    foot.position.set(sx, 0.07, -0.05);
    g.add(foot);
  }

  return g;
}

export function buildCargoTruck(colorHex = 0xf59e0b): THREE.Group {
  const g = new THREE.Group();
  const cabMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.35 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.15 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.2 });

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.45), bedMat);
  bed.position.set(0, 0.64, 0.36);
  bed.castShadow = true;
  g.add(bed);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.72, 0.78), cabMat);
  cab.position.set(0, 0.68, -0.78);
  cab.castShadow = true;
  g.add(cab);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.12), darkMat);
  glass.position.set(0, 0.8, -1.14);
  g.add(glass);

  for (const [wx, wz] of [[-0.56, -0.78], [0.56, -0.78], [-0.56, 0.62], [0.56, 0.62]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12), darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.24, wz);
    g.add(w);
  }
  return g;
}

export function buildCrystalCluster(colorHex = 0xc084fc): THREE.Group {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, metalness: 0.05, flatShading: true });
  const crysMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.25,
    flatShading: true,
  });

  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), rockMat);
  base.scale.set(1.2, 0.45, 1.2);
  base.position.y = 0.18;
  g.add(base);

  const offsets: Array<[number, number, number, number, number]> = [
    [0, 0.7, 0, 0.1, 0],
    [-0.22, 0.55, 0.12, 0.2, 0.35],
    [0.24, 0.52, -0.1, -0.2, -0.3],
    [0.05, 0.48, 0.22, 0.3, -0.1],
  ];
  for (const [x, y, z, rx, rz] of offsets) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.14, y * 1.3, 5), crysMat);
    spire.position.set(x, y * 0.65, z);
    spire.rotation.set(rx, 0, rz);
    spire.castShadow = true;
    g.add(spire);
  }
  return g;
}

export function buildSkyscraper(w: number, h: number, d: number, tintHex = 0x1e293b, accentHex = 0x38bdf8): THREE.Group {
  const g = new THREE.Group();
  const tex = createCanvasTexture(
    (ctx, s) => {
      ctx.fillStyle = `#${tintHex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = `#${accentHex.toString(16).padStart(6, '0')}`;
      for (let y = 16; y < s - 16; y += 26) {
        for (let x = 16; x < s - 16; x += 28) {
          ctx.globalAlpha = ((x + y) % 56 === 0) ? 0.85 : 0.22;
          ctx.fillRect(x, y, 16, 12);
        }
      }
      ctx.globalAlpha = 1;
    },
    256,
    true,
  );
  const bodyMat = new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.45, metalness: 0.35 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.7 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.3 });

  const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  tower.position.y = h / 2;
  tower.castShadow = true;
  tower.receiveShadow = true;
  g.add(tower);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, 0.5, d * 0.75), trimMat);
  crown.position.y = h + 0.25;
  g.add(crown);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.4, 8), trimMat);
  spire.position.y = h + 1.1;
  g.add(spire);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), beaconMat);
  beacon.position.y = h + 1.8;
  g.add(beacon);

  return g;
}

export function buildAirplane(colorHex = 0x38bdf8): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 });

  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.7, 8, 12), bodyMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.y = 0.42;
  g.add(fuselage);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.55), accentMat);
  wings.position.set(0, 0.42, 0.05);
  g.add(wings);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.38), accentMat);
  tail.position.set(0, 0.74, 0.88);
  g.add(tail);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.3), glassMat);
  cockpit.position.set(0, 0.56, -0.78);
  g.add(cockpit);

  return g;
}

export function buildSafariAnimal(kind: 'giraffe' | 'lion' | 'elephant'): THREE.Group {
  const g = new THREE.Group();
  const colorMap = { giraffe: 0xfbbf24, lion: 0xf97316, elephant: 0x94a3b8 };
  const accMap = { giraffe: 0x92400e, lion: 0x7c2d12, elephant: 0x64748b };
  const mainMat = new THREE.MeshStandardMaterial({ color: colorMap[kind], roughness: 0.72, metalness: 0.05 });
  const accMat = new THREE.MeshStandardMaterial({ color: accMap[kind], roughness: 0.75, metalness: 0.05 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.52, 1.05), mainMat);
  body.position.y = kind === 'giraffe' ? 1.05 : 0.68;
  body.castShadow = true;
  g.add(body);

  for (const [lx, lz] of [[-0.22, -0.35], [0.22, -0.35], [-0.22, 0.35], [0.22, 0.35]]) {
    const legH = kind === 'giraffe' ? 0.9 : 0.5;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, legH, 8), mainMat);
    leg.position.set(lx, legH / 2, lz);
    g.add(leg);
  }

  if (kind === 'giraffe') {
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.35, 8), mainMat);
    neck.position.set(0, 1.78, -0.42);
    neck.rotation.x = 0.2;
    g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.42), accMat);
    head.position.set(0, 2.42, -0.58);
    g.add(head);
  } else if (kind === 'lion') {
    const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), accMat);
    mane.position.set(0, 0.92, -0.55);
    g.add(mane);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.36), mainMat);
    head.position.set(0, 0.92, -0.68);
    g.add(head);
  } else {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mainMat);
    head.position.set(0, 0.92, -0.62);
    g.add(head);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.65, 8), accMat);
    trunk.position.set(0, 0.62, -0.92);
    trunk.rotation.x = 0.45;
    g.add(trunk);
    for (const ex of [-0.36, 0.36]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.36), accMat);
      ear.position.set(ex, 0.96, -0.52);
      g.add(ear);
    }
  }
  return g;
}

export function buildBotWorker(colorHex = 0x38bdf8): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38, metalness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.7 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.1 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.22, 12), darkMat);
  base.position.y = 0.14;
  g.add(base);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.56, 12), bodyMat);
  torso.position.y = 0.54;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.36), bodyMat);
  head.position.y = 0.96;
  g.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.08), visorMat);
  visor.position.set(0, 0.96, -0.18);
  g.add(visor);

  return g;
}
