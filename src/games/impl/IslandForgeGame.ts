import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildLowPolyTree,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { BUILDING_SPECS, canAffordBuilding, type BuildingKind } from '../shared/rules';

interface IslandPlot {
  index: number;
  x: number;
  z: number;
  padMesh: THREE.Mesh;
  building: BuildingKind | null;
  buildingGroup: THREE.Group | null;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class IslandForgeGame implements IGameModule {
  public readonly id = 'island-forge' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private islandGroup = new THREE.Group();
  private particles!: ParticlePool;

  private plots: IslandPlot[] = [];
  private selectedKind: BuildingKind = 'mill';
  private wood = 25;
  private stone = 15;
  private crystals = 0;
  private score = 0;
  private best = 0;
  private islandTier = 1;
  private orbitAngle = 0.6;
  private harvestCooldown = 0;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x0ea5e9);
    ctx.scene.fog = new THREE.Fog(0x38bdf8, 30, 80);
    ctx.scene.add(this.root);
    this.root.add(this.islandGroup);

    createThreePointRig(ctx.scene, {
      skyColor: 0xe0f2fe,
      groundColor: 0x065f46,
      keyColor: 0xfffbeb,
      shadowBounds: 20,
    });

    // Sculpted sky island top deck + tapered rock underside
    const grassTop = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 11, 1.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8, metalness: 0.05, flatShading: true }),
    );
    grassTop.position.y = -0.7;
    grassTop.receiveShadow = true;
    this.islandGroup.add(grassTop);

    const rockUnderside = new THREE.Mesh(
      new THREE.ConeGeometry(10.8, 9.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9, metalness: 0.05, flatShading: true }),
    );
    rockUnderside.rotation.x = Math.PI;
    rockUnderside.position.y = -6.1;
    this.islandGroup.add(rockUnderside);

    // Decorative ambient clouds below
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.95, metalness: 0 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cloud = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + (i % 3) * 0.8, 0), cloudMat);
      cloud.scale.set(1.6, 0.5, 1.2);
      cloud.position.set(Math.cos(a) * 18, -5 - (i % 3) * 2, Math.sin(a) * 18);
      this.root.add(cloud);
    }

    // Starter trees around perimeter
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const tree = buildLowPolyTree(0.85 + (i % 2) * 0.2, 0x16a34a);
      tree.position.set(Math.cos(a) * 9.2, 0, Math.sin(a) * 9.2);
      this.islandGroup.add(tree);
    }

    // 9 buildable grid plots
    const padGeo = new THREE.BoxGeometry(3.0, 0.16, 3.0);
    let idx = 0;
    for (let gz = -1; gz <= 1; gz++) {
      for (let gx = -1; gx <= 1; gx++) {
        const px = gx * 4.2;
        const pz = gz * 4.2;
        const padMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85, metalness: 0.05 });
        const padMesh = new THREE.Mesh(padGeo, padMat);
        padMesh.position.set(px, 0.08, pz);
        padMesh.receiveShadow = true;
        padMesh.userData.plotIndex = idx;
        this.islandGroup.add(padMesh);
        this.plots.push({ index: idx, x: px, z: pz, padMesh, building: null, buildingGroup: null });
        idx++;
      }
    }

    this.particles = new ParticlePool(120, 0.15);
    this.root.add(this.particles.mesh);

    this.resetIsland();
  }

  private buildStructureMesh(kind: BuildingKind): THREE.Group {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8, metalness: 0.05 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7, metalness: 0.15 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55, metalness: 0.1 });

    if (kind === 'mill') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 1.9), woodMat);
      base.position.y = 0.65;
      base.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.1, 4), roofMat);
      roof.position.y = 1.85;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      const logs = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.2, 8), woodMat);
      logs.rotation.z = Math.PI / 2;
      logs.position.set(0, 0.28, 1.15);
      g.add(base, roof, logs);
    } else if (kind === 'quarry') {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), stoneMat);
      rock.position.set(0, 0.75, 0);
      rock.castShadow = true;
      const crane = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.26), woodMat);
      crane.position.set(-0.9, 1.1, -0.6);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.22), woodMat);
      arm.position.set(-0.2, 2.1, -0.6);
      g.add(rock, crane, arm);
    } else if (kind === 'spire') {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 1.5, 6), stoneMat);
      plinth.position.y = 0.75;
      plinth.castShadow = true;
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.6, 0),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.1, roughness: 0.15 }),
      );
      crystal.position.y = 2.3;
      crystal.name = 'spireCrystal';
      const blades = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.3), woodMat);
      blades.position.set(0, 1.6, 0.85);
      blades.name = 'windBlades';
      g.add(plinth, crystal, blades);
    } else {
      const pond = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 0.22, 12),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.4 }),
      );
      pond.position.y = 0.12;
      const tree = buildLowPolyTree(0.75, 0x34d399);
      tree.position.set(0.65, 0, -0.55);
      const lantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.2 }),
      );
      lantern.position.set(-0.7, 0.65, 0.6);
      g.add(pond, tree, lantern);
    }
    return g;
  }

  private resetIsland(): void {
    for (const p of this.plots) {
      if (p.buildingGroup) {
        this.islandGroup.remove(p.buildingGroup);
        disposeObject3D(p.buildingGroup);
      }
      p.building = null;
      p.buildingGroup = null;
    }
    this.wood = 25;
    this.stone = 15;
    this.crystals = 0;
    this.score = 0;
    this.islandTier = 1;
    this.selectedKind = 'mill';
    // Starter mill in center
    this.placeBuilding(this.plots[4], 'mill', true);
  }

  private placeBuilding(plot: IslandPlot, kind: BuildingKind, free = false): boolean {
    if (plot.building) return false;
    if (!free && !canAffordBuilding({ wood: this.wood, stone: this.stone }, kind)) return false;

    const spec = BUILDING_SPECS[kind];
    if (!free) {
      this.wood -= spec.woodCost;
      this.stone -= spec.stoneCost;
    }
    plot.building = kind;
    plot.buildingGroup = this.buildStructureMesh(kind);
    plot.buildingGroup.position.set(plot.x, 0.16, plot.z);
    this.islandGroup.add(plot.buildingGroup);
    this.score += 120;
    if (!free) {
      this.ctx.audio.build();
      this.particles.burst(plot.x, 1, plot.z, 12, 0x34d399, 5, 0.9);
    }
    return true;
  }

  public start(): void {
    this.resetIsland();
  }

  public selectTool(toolId: string): void {
    if (toolId === 'mill' || toolId === 'quarry' || toolId === 'spire' || toolId === 'garden') {
      this.selectedKind = toolId;
      this.ctx.audio.click();
    }
  }

  public handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('mill');
    else if (code === 'Digit2') this.selectTool('quarry');
    else if (code === 'Digit3') this.selectTool('spire');
    else if (code === 'Digit4') this.selectTool('garden');
    else if (code === 'Space') this.handleAction('harvest');
    else if (code === 'KeyE') this.handleAction('upgrade');
  }

  public handleAction(actionId: string): void {
    if (actionId === 'harvest') {
      if (this.harvestCooldown > 0) return;
      this.harvestCooldown = 0.6;
      this.wood += 8;
      this.stone += 5;
      this.score += 20;
      this.ctx.audio.pickup();
      this.particles.burst(0, 1.5, 0, 10, 0xfbbf24, 5, 0.9);
    } else if (actionId === 'build-next') {
      const empty = this.plots.find((p) => !p.building);
      if (empty) this.placeBuilding(empty, this.selectedKind);
    } else if (actionId === 'upgrade') {
      if (this.crystals >= 25 * this.islandTier) {
        this.crystals -= 25 * this.islandTier;
        this.islandTier++;
        this.score += 500;
        this.ctx.audio.victory();
        this.particles.burst(0, 2.5, 0, 24, 0x38bdf8, 8, 1.2);
      }
    }
  }

  public handlePointerDown(ndcX: number, ndcY: number): void {
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, this.ctx.camera);
    const pads = this.plots.map((p) => p.padMesh);
    const hits = _raycaster.intersectObjects(pads, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.plotIndex as number;
      const plot = this.plots[idx];
      if (plot && !plot.building) {
        this.placeBuilding(plot, this.selectedKind);
      } else {
        this.handleAction('harvest');
      }
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    // Animate spires & floating bob
    this.islandGroup.position.y = Math.sin(elapsed * 1.1) * 0.18;
    for (const p of this.plots) {
      if (!p.buildingGroup) continue;
      const crystal = p.buildingGroup.getObjectByName('spireCrystal');
      if (crystal) crystal.rotation.y += dt * 2;
      const blades = p.buildingGroup.getObjectByName('windBlades');
      if (blades) blades.rotation.z += dt * 4;
    }

    if (phase === 'title') {
      const a = elapsed * 0.25;
      this.ctx.camera.position.set(Math.sin(a) * 18, 11.5, Math.cos(a) * 18);
      this.ctx.camera.lookAt(0, 0.8, 0);
      return;
    }

    if (phase !== 'playing') return;

    this.harvestCooldown = Math.max(0, this.harvestCooldown - dt);

    if (this.ctx.input.isDown('KeyQ') || this.ctx.input.isDown('ArrowLeft')) this.orbitAngle -= dt * 1.4;
    if (this.ctx.input.isDown('KeyR') || this.ctx.input.isDown('ArrowRight')) this.orbitAngle += dt * 1.4;

    // Resource production
    for (const p of this.plots) {
      if (!p.building) continue;
      const spec = BUILDING_SPECS[p.building];
      const mult = 1 + (this.islandTier - 1) * 0.35;
      this.wood += spec.woodRate * mult * dt;
      this.stone += spec.stoneRate * mult * dt;
      this.crystals += spec.crystalRate * mult * dt;
      this.score += (spec.woodRate + spec.stoneRate + spec.crystalRate * 2) * dt;
    }

    if (this.score > this.best) {
      this.best = Math.round(this.score);
      this.ctx.onScoreUpdate?.(this.best);
    }

    const camR = 19;
    this.ctx.camera.position.set(Math.sin(this.orbitAngle) * camR, 12.5, Math.cos(this.orbitAngle) * camR);
    this.ctx.camera.lookAt(0, 0.8, 0);
  }

  public getHudSnapshot(): HudSnapshot {
    const builtCount = this.plots.filter((p) => p.building !== null).length;
    const upgradeCost = 25 * this.islandTier;
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Wood / Stone',
      primaryValue: `${Math.floor(this.wood)} / ${Math.floor(this.stone)}`,
      secondaryLabel: 'Crystals',
      secondaryValue: `${Math.floor(this.crystals)}`,
      tertiaryLabel: 'Tier',
      tertiaryValue: `Lv.${this.islandTier} (${builtCount}/9)`,
      statusBanner: 'Click Empty Plot to Construct',
      summaryMetrics: [
        { label: 'Island Score', value: `${Math.round(this.score)}` },
        { label: 'Buildings', value: `${builtCount}/9` },
        { label: 'Island Tier', value: `Lv.${this.islandTier}` },
      ],
      tools: [
        { id: 'mill', label: 'Lumber Mill', keyHint: '1', badgeText: '10W', roleHint: '+3 Wood/s', active: this.selectedKind === 'mill' },
        { id: 'quarry', label: 'Sky Quarry', keyHint: '2', badgeText: '15W 5S', roleHint: '+2.5 Stone/s', active: this.selectedKind === 'quarry' },
        { id: 'spire', label: 'Wind Spire', keyHint: '3', badgeText: '20W 15S', roleHint: '+2 Crystal/s', active: this.selectedKind === 'spire' },
        { id: 'garden', label: 'Sky Garden', keyHint: '4', badgeText: '12W 10S', roleHint: 'Balanced Boost', active: this.selectedKind === 'garden' },
      ],
      actions: [
        { id: 'harvest', label: 'Harvest', keyHint: 'Space' },
        { id: 'build-next', label: 'Build Plot', primary: true, disabled: !canAffordBuilding({ wood: this.wood, stone: this.stone }, this.selectedKind) },
        { id: 'upgrade', label: `Upgrade (${upgradeCost}C)`, disabled: this.crystals < upgradeCost },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
