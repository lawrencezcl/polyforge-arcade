// Unit tests for tools/optimize-glb.mjs. Builds synthetic textured GLBs in memory,
// runs the optimizer, and asserts the ART_BIBLE invariants: face budget, texture
// format and size cap, target dimensions, and origin placement.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { optimizeGlb } from './optimize-glb.mjs';

const tmpDirs: string[] = [];

function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'optimize-glb-test-'));
  tmpDirs.push(dir);
  return dir;
}

async function makeTestTexture(sizePx: number): Promise<Buffer> {
  // Must not be a solid color: prune() bakes solid textures into baseColorFactor
  // (keepSolidTextures defaults to false), which would legitimately remove it.
  const quarter = Math.max(4, Math.floor(sizePx / 4));
  return sharp({
    create: {
      width: sizePx,
      height: sizePx,
      channels: 3,
      background: { r: 95, g: 184, b: 106 },
    },
  })
    .composite([
      {
        input: {
          create: { width: quarter, height: quarter, channels: 3, background: { r: 201, g: 107, b: 74 } },
        },
        left: 0,
        top: 0,
      },
      {
        input: {
          create: { width: quarter, height: quarter, channels: 3, background: { r: 79, g: 179, b: 217 } },
        },
        left: quarter,
        top: quarter,
      },
    ])
    .png()
    .toBuffer();
}

/** Builds a subdivided flat grid (2N*N triangles) standing in the XY plane. */
function buildGridDocument(cells: number): Document {
  const doc = new Document();
  const buffer = doc.createBuffer('bin');
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let y = 0; y <= cells; y++) {
    for (let x = 0; x <= cells; x++) {
      positions.push(x / cells, y / cells, 0);
      uvs.push(x / cells, y / cells);
    }
  }
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const a = y * (cells + 1) + x;
      const b = a + 1;
      const c = a + (cells + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const pos = doc
    .createAccessor('positions')
    .setType('VEC3')
    .setArray(new Float32Array(positions))
    .setBuffer(buffer);
  const uv = doc.createAccessor('uv').setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer);
  const idx = doc
    .createAccessor('indices')
    .setType('SCALAR')
    .setArray(new Uint32Array(indices))
    .setBuffer(buffer);
  const prim = doc.createPrimitive().setIndices(idx).setMaterial(doc.createMaterial('mat'));
  prim.setAttribute('POSITION', pos);
  prim.setAttribute('TEXCOORD_0', uv);
  const mesh = doc.createMesh('grid').addPrimitive(prim);
  doc.createNode('root').setMesh(mesh);
  doc.createScene('scene').addChild(doc.getRoot().listNodes()[0]!);
  return doc;
}

/** Builds an axis-aligned box spanning [0,w]x[0,h]x[0,d]. */
function buildBoxDocument(w: number, h: number, d: number): Document {
  const doc = new Document();
  const buffer = doc.createBuffer('bin');
  const corners = [
    [0, 0, 0],
    [w, 0, 0],
    [w, h, 0],
    [0, h, 0],
    [0, 0, d],
    [w, 0, d],
    [w, h, d],
    [0, h, d],
  ];
  const faces = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [1, 2, 6, 5],
    [0, 4, 7, 3],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let n = 0;
  for (const face of faces) {
    for (const ci of face) {
      positions.push(...corners[ci]!);
      uvs.push(0, 0);
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    n += 4;
  }
  const pos = doc
    .createAccessor('positions')
    .setType('VEC3')
    .setArray(new Float32Array(positions))
    .setBuffer(buffer);
  const uv = doc.createAccessor('uv').setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer);
  const idx = doc
    .createAccessor('indices')
    .setType('SCALAR')
    .setArray(new Uint32Array(indices))
    .setBuffer(buffer);
  const prim = doc.createPrimitive().setIndices(idx).setMaterial(doc.createMaterial('mat'));
  prim.setAttribute('POSITION', pos);
  prim.setAttribute('TEXCOORD_0', uv);
  const mesh = doc.createMesh('box').addPrimitive(prim);
  doc.createNode('root').setMesh(mesh);
  doc.createScene('scene').addChild(doc.getRoot().listNodes()[0]!);
  return doc;
}

async function writeDoc(doc: Document, file: string): Promise<string> {
  const { NodeIO } = await import('@gltf-transform/core');
  await new NodeIO().write(file, doc);
  return file;
}

afterAll(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('optimizeGlb', () => {
  it('simplifies over-budget meshes and converts textures to capped WebP', async () => {
    const dir = makeTmpDir();
    const doc = buildGridDocument(32); // 2048 triangles
    const tex = doc
      .createTexture('tex')
      .setImage(await makeTestTexture(1024))
      .setMimeType('image/png');
    doc.getRoot().listMaterials()[0]!.setBaseColorTexture(tex);
    const input = await writeDoc(doc, path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    const report = await optimizeGlb(input, output, { maxFaces: 500, maxTextureSize: 512 });

    expect(fs.existsSync(output)).toBe(true);
    expect(report.faces).toBeGreaterThan(0);
    expect(report.faces).toBeLessThanOrEqual(500);
    expect(report.textures).toHaveLength(1);
    expect(report.textures[0]!.mimeType).toBe('image/webp');
    expect(report.textures[0]!.size[0]!).toBeLessThanOrEqual(512);
    expect(report.textures[0]!.size[1]!).toBeLessThanOrEqual(512);
  });

  it('normalizes to the target size and parks the bbox bottom center at the origin', async () => {
    const dir = makeTmpDir();
    const input = await writeDoc(buildBoxDocument(2, 4, 2), path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    const report = await optimizeGlb(input, output, { size: { w: 1, h: 2, d: 1 }, origin: 'base' });

    const min = report.bbox.min;
    const max = report.bbox.max;
    expect(min[1]!).toBeCloseTo(0, 3); // resting on the ground
    expect(max[1]! - min[1]!).toBeCloseTo(2, 2);
    expect(max[0]! - min[0]!).toBeCloseTo(1, 2);
    expect(max[2]! - min[2]!).toBeCloseTo(1, 2);
    expect((min[0]! + max[0]!) / 2).toBeCloseTo(0, 3);
    expect((min[2]! + max[2]!) / 2).toBeCloseTo(0, 3);
  });

  it('centers the origin when origin=center (axle-pivoted parts)', async () => {
    const dir = makeTmpDir();
    const input = await writeDoc(buildBoxDocument(2, 4, 2), path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    const report = await optimizeGlb(input, output, { size: { w: 1, h: 2, d: 1 }, origin: 'center' });

    const min = report.bbox.min;
    const max = report.bbox.max;
    expect((min[1]! + max[1]!) / 2).toBeCloseTo(0, 3);
    expect((min[0]! + max[0]!) / 2).toBeCloseTo(0, 3);
    expect((min[2]! + max[2]!) / 2).toBeCloseTo(0, 3);
  });

  it('multiplies baseColorFactor when a tint is given', async () => {
    const dir = makeTmpDir();
    const doc = buildBoxDocument(1, 1, 1);
    const material = doc.getRoot().listMaterials()[0]!;
    material.setBaseColorFactor([0.8, 0.9, 1.0, 1]);
    const input = await writeDoc(doc, path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    await optimizeGlb(input, output, { tint: [0.5, 0.5, 0.5] });

    const { NodeIO } = await import('@gltf-transform/core');
    const result = await new NodeIO().read(output);
    const factor = result.getRoot().listMaterials()[0]!.getBaseColorFactor();
    expect(factor[0]).toBeCloseTo(0.4, 3);
    expect(factor[1]).toBeCloseTo(0.45, 3);
    expect(factor[2]).toBeCloseTo(0.5, 3);
    expect(factor[3]).toBeCloseTo(1, 3);
  });

  it('applies vertex rotation before scaling and origin placement', async () => {
    const dir = makeTmpDir();
    // A slab 2 long in X, 1 tall, 1 deep. Rotating 90 deg about Z stands it up.
    const input = await writeDoc(buildBoxDocument(2, 1, 1), path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    const report = await optimizeGlb(input, output, { size: { w: 1, h: 2, d: 1 }, rot: [0, 0, 90] });

    const min = report.bbox.min;
    const max = report.bbox.max;
    expect(max[1]! - min[1]!).toBeCloseTo(2, 2); // the 2m axis now stands along Y
    expect(min[1]!).toBeCloseTo(0, 3);
    expect(max[0]! - min[0]!).toBeCloseTo(1, 2);
  });

  it('reports file size and keeps output under the per-prop budget for a small textured mesh', async () => {
    const dir = makeTmpDir();
    const doc = buildGridDocument(8);
    const tex = doc
      .createTexture('tex')
      .setImage(await makeTestTexture(256))
      .setMimeType('image/png');
    doc.getRoot().listMaterials()[0]!.setBaseColorTexture(tex);
    const input = await writeDoc(doc, path.join(dir, 'in.glb'));
    const output = path.join(dir, 'out.glb');

    const report = await optimizeGlb(input, output, { size: { w: 0.8, h: 0.45, d: 0.01 }, maxFaces: 200 });

    expect(report.bytes).toBeGreaterThan(0);
    expect(report.bytes).toBeLessThan(150 * 1024);
    expect(report.faces).toBeLessThanOrEqual(200);
  });
});

describe('inspectGlb', () => {
  it('returns face and texture stats without modifying the file', async () => {
    const dir = makeTmpDir();
    const doc = buildBoxDocument(1, 1, 1);
    const tex = doc
      .createTexture('tex')
      .setImage(await makeTestTexture(64))
      .setMimeType('image/png');
    doc.getRoot().listMaterials()[0]!.setBaseColorTexture(tex);
    const input = await writeDoc(doc, path.join(dir, 'in.glb'));

    const { inspectGlb } = await import('./optimize-glb.mjs');
    const stats = await inspectGlb(input);

    expect(stats.faces).toBe(12);
    expect(stats.textures).toHaveLength(1);
    expect(stats.textures[0]!.size[0]).toBe(64);
    expect(stats.bbox.max[1]).toBeCloseTo(1, 3);
  });
});
