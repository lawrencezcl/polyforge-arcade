// GLB optimization pipeline for Polyforge AI-generated props.
//
// Usage (CLI):
//   node tools/optimize-glb.mjs <in.glb> <out.glb> --size WxHxD --max-faces N \
//     [--rot xDeg,yDeg,zDeg] [--origin base|center] [--max-texture 512] [--quality 80] \
//     [--exact-size]
//
// Usage (programmatic):
//   import { optimizeGlb, inspectGlb } from './optimize-glb.mjs';
//
// The pipeline bakes the scene graph, welds/dedupes/prunes, simplifies over-budget
// meshes, converts textures to WebP at <= maxTextureSize, then normalizes the model
// to the target size (meters) and moves the bounding-box origin to the ground
// (base mode) or the center (center mode, for parts that rotate around an axle).
// See art-src/ART_BIBLE.md for the conventions this enforces.

import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import * as gltfFunctions from '@gltf-transform/functions';
import sharp from 'sharp';

// Namespace import keeps this working under both plain Node and Vite SSR interop;
// 4.5.1 ships the dedupe transform under its historical name `dedup`.
const {
  dedupe = gltfFunctions.dedup,
  getBounds,
  prune,
  simplify,
  textureCompress,
  transformMesh,
  weld,
} = gltfFunctions;

// meshoptimizer is a dependency of @gltf-transform/cli, not of the workspace root,
// so resolve it through the CLI package. Node's require(esm) support loads it when
// resolvable; otherwise we walk into the pnpm store path as a fallback.
async function loadMeshoptSimplifier() {
  const { createRequire } = await import('node:module');
  const { pathToFileURL } = await import('node:url');
  const cliEntry = createRequire(import.meta.url).resolve('@gltf-transform/cli');
  const requireCli = createRequire(cliEntry);
  try {
    const mod = requireCli('meshoptimizer');
    const simplifier = mod.MeshoptSimplifier ?? mod.default?.MeshoptSimplifier;
    if (simplifier) return simplifier;
  } catch {
    // fall through to the pnpm-store walk
  }
  // cliEntry: <...>/<store>/@gltf-transform+cli@x/node_modules/@gltf-transform/cli/dist/cli.mjs
  const storeNodeModules = path.resolve(path.dirname(cliEntry), '..', '..', '..');
  const mod = await import(pathToFileURL(path.join(storeNodeModules, 'meshoptimizer', 'index.js')).href);
  return mod.MeshoptSimplifier;
}
const MeshoptSimplifier = await loadMeshoptSimplifier();

/** Column-major 4x4 helpers (gl-matrix layout, no extra dependency needed). */
function mul(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function rotationMatrix([xDeg, yDeg, zDeg]) {
  const d = Math.PI / 180;
  const [rx, ry, rz] = [xDeg * d, yDeg * d, zDeg * d];
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const rxm = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
  const rym = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const rzm = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(rxm, mul(rym, rzm));
}

function translationMatrix([x, y, z]) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

function scaleMatrix([x, y, z]) {
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * Bakes node transforms into vertex data so later steps work in world space.
 * (flatten() from @gltf-transform/functions joins prims and breaks textureInfo
 * links in 4.5.1, so we roll our own minimal bake. Generated props are flat
 * one-node scenes; ancestor chains beyond the owning node are not expected.)
 */
function bakeSceneTransforms(doc) {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const matrix = node.getMatrix();
    if (matrix.some((v, i) => v !== IDENTITY[i])) {
      transformMesh(mesh, matrix);
      node.setMatrix([...IDENTITY]);
    }
  }
}

/** getDefaultScene() relies on an explicit `scene` ref that not every GLB carries. */
function getWorkingScene(doc) {
  const root = doc.getRoot();
  return root.getDefaultScene() ?? root.listScenes()[0] ?? root.listNodes()[0] ?? null;
}

function getDocBounds(doc) {
  const target = getWorkingScene(doc);
  if (!target) throw new Error('document has no scene or root nodes');
  return getBounds(target);
}

function faceCount(doc) {
  let faces = 0;
  let vertices = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      const position = prim.getAttribute('POSITION');
      if (position) vertices += position.getCount();
      if (indices) faces += indices.getCount() / 3;
      else if (position) faces += position.getCount() / 3;
    }
  }
  return { faces: Math.round(faces), vertices };
}

function textureSizes(doc) {
  return doc
    .getRoot()
    .listTextures()
    .map((texture) => {
      const size = texture.getSize();
      return {
        name: texture.getName() || texture.getURI() || 'texture',
        mimeType: texture.getMimeType(),
        size: [size?.[0] ?? 0, size?.[1] ?? 0],
      };
    });
}

/**
 * @typedef {object} TextureStat
 * @property {string} name
 * @property {string} mimeType
 * @property {number[]} size [width, height]
 *
 * @typedef {object} BboxStat
 * @property {number[]} min
 * @property {number[]} max
 *
 * @typedef {object} InspectReport
 * @property {number} faces
 * @property {number} vertices
 * @property {TextureStat[]} textures
 * @property {BboxStat} bbox
 *
 * @typedef {object} OptimizeReport
 * @property {number} faces
 * @property {number} vertices
 * @property {TextureStat[]} textures
 * @property {number} bytes
 * @property {BboxStat} bbox
 * @property {number[]} scale
 * @property {number[]} rotation
 * @property {'base' | 'center'} origin
 * @property {string[]} warnings
 */

/**
 * Reads a GLB and returns lightweight stats (no writing).
 *
 * @param {string} inputPath
 * @returns {Promise<InspectReport>}
 */
export async function inspectGlb(inputPath) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(inputPath);
  const bounds = getDocBounds(doc);
  return {
    faces: faceCount(doc).faces,
    vertices: faceCount(doc).vertices,
    textures: textureSizes(doc),
    bbox: { min: Array.from(bounds.min), max: Array.from(bounds.max) },
  };
}

/**
 * Optimizes one GLB and writes the result.
 *
 * @param {string} inputPath source GLB
 * @param {string} outputPath destination GLB
 * @param {object} opts
 * @param {{w: number, h: number, d: number}} [opts.size] target size in meters
 * @param {number} [opts.maxFaces] simplify when the mesh has more faces than this
 * @param {[number, number, number]} [opts.rot] rotation in degrees applied to vertices
 * @param {'base' | 'center'} [opts.origin] 'base' puts the bbox bottom center at the
 *   origin; 'center' puts the bbox center at the origin (axle-pivoted parts)
 * @param {number} [opts.maxTextureSize] texture width/height cap before WebP
 * @param {number} [opts.textureQuality] WebP quality (1-100)
 * @param {number} [opts.simplifyError] meshopt error tolerance
 * @param {boolean} [opts.exactSize] skip the +/-25% squash clamp so the target
 *   dims win over distortion (for thin/flat parts)
 * @param {number[]} [opts.tint] [r,g,b,(a)] multipliers on baseColorFactor,
 *   for grading a prop toward the kit palette (values 0..1 darken)
 * @returns {Promise<OptimizeReport>} report
 */
export async function optimizeGlb(inputPath, outputPath, opts = {}) {
  const maxTextureSize = opts.maxTextureSize ?? 512;
  const textureQuality = opts.textureQuality ?? 80;
  const origin = opts.origin ?? 'base';
  const warnings = [];

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(inputPath);
  // WebP textures in a GLB are only valid with EXT_texture_webp declared.
  doc.createExtension(EXTTextureWebP).setRequired(true);

  // Palette calibration: multiply every material's baseColorFactor so a prop can
  // be graded toward the kit palette without editing the generated textures.
  if (opts.tint) {
    const [tr, tg, tb, ta = 1] = opts.tint;
    for (const material of doc.getRoot().listMaterials()) {
      const [r, g, b, a] = material.getBaseColorFactor();
      material.setBaseColorFactor([r * tr, g * tg, b * tb, a * ta]);
    }
  }

  // Bake node transforms so every later step works in world space.
  bakeSceneTransforms(doc);
  await doc.transform(prune(), dedupe(), weld());

  const meshes = doc.getRoot().listMeshes();
  if (meshes.length === 0) throw new Error(`no meshes found in ${inputPath}`);

  // Optional orientation fix, applied to vertices before any scaling.
  if (opts.rot && opts.rot.some((a) => a !== 0)) {
    for (const mesh of meshes) transformMesh(mesh, rotationMatrix(opts.rot));
  }

  // Face budget: simplify only when over budget. Request ~5% headroom so the
  // result stays comfortably under the limit after meshopt's own accounting.
  const before = faceCount(doc);
  if (opts.maxFaces && before.faces > opts.maxFaces) {
    const ratio = Math.min(1, Math.max(0.05, (opts.maxFaces / before.faces) * 0.95));
    if (typeof MeshoptSimplifier.ready?.then === 'function') await MeshoptSimplifier.ready;
    await doc.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio, error: opts.simplifyError ?? 0.001 })
    );
    await doc.transform(weld(), prune());
  }

  // Textures: resize to the cap, re-encode everything as WebP.
  await doc.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      resize: [maxTextureSize, maxTextureSize],
      resizeFilter: 'lanczos3',
      quality: textureQuality,
      effort: 80,
    })
  );

  // Size normalization: uniform scale from the height, then correct X/Z only
  // when they miss the target by more than 10%. Corrections are clamped to
  // +/-25% to avoid visible squashing unless opts.exactSize asks for the
  // contract dims to win over distortion (thin parts, flat props).
  const bounds = getDocBounds(doc);
  const raw = {
    w: bounds.max[0] - bounds.min[0],
    h: bounds.max[1] - bounds.min[1],
    d: bounds.max[2] - bounds.min[2],
  };
  let scale = [1, 1, 1];
  if (opts.size && raw.h > 0) {
    const uniform = opts.size.h / raw.h;
    scale = [uniform, uniform, uniform];
    const axes = [
      ['w', 0],
      ['d', 2],
    ];
    for (const [axis, comp] of axes) {
      const actual = raw[axis] * uniform;
      const deviation = Math.abs(actual - opts.size[axis]) / opts.size[axis];
      if (deviation > 0.1 && raw[axis] > 0) {
        const correction = opts.size[axis] / raw[axis] / uniform;
        if (opts.exactSize) {
          scale[comp] = uniform * correction;
        } else {
          const clamped = Math.min(1.25, Math.max(0.8, correction));
          if (clamped !== correction) {
            warnings.push(
              `axis ${axis} correction clamped (${correction.toFixed(2)} -> ${clamped.toFixed(2)}); ` +
                `final deviation may exceed 10% (pass exactSize to force)`
            );
          }
          scale[comp] = uniform * clamped;
        }
      }
    }
    for (const mesh of meshes) transformMesh(mesh, scaleMatrix(scale));
  }

  // Origin: move the bbox bottom-center (or center) to the world origin.
  const placed = getDocBounds(doc);
  const center = [
    (placed.min[0] + placed.max[0]) / 2,
    (placed.min[1] + placed.max[1]) / 2,
    (placed.min[2] + placed.max[2]) / 2,
  ];
  const offset = [0, 0, 0];
  if (origin === 'base') {
    offset[0] = -center[0];
    offset[1] = -placed.min[1];
    offset[2] = -center[2];
  } else {
    offset[0] = -center[0];
    offset[1] = -center[1];
    offset[2] = -center[2];
  }
  if (offset.some((v) => v !== 0)) {
    for (const mesh of meshes) transformMesh(mesh, translationMatrix(offset));
  }

  await doc.transform(prune());

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, doc);

  const finalBounds = getDocBounds(doc);
  const after = faceCount(doc);
  return {
    faces: after.faces,
    vertices: after.vertices,
    textures: textureSizes(doc),
    bytes: fs.statSync(outputPath).size,
    bbox: {
      min: Array.from(finalBounds.min).map((v) => Number(v.toFixed(4))),
      max: Array.from(finalBounds.max).map((v) => Number(v.toFixed(4))),
    },
    scale: scale.map((v) => Number(v.toFixed(4))),
    rotation: opts.rot ?? [0, 0, 0],
    origin,
    warnings,
  };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      args._.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function parseSize(text) {
  const [w, h, d] = String(text).split('x').map(Number);
  if (![w, h, d].every((v) => v > 0)) throw new Error(`--size must be WxHxD, got ${text}`);
  return { w, h, d };
}

function parseRot(text) {
  const rot = String(text)
    .split(',')
    .map((v) => Number(v.trim()));
  if (rot.length !== 3 || !rot.every((v) => Number.isFinite(v))) {
    throw new Error(`--rot must be x,y,z degrees, got ${text}`);
  }
  return rot;
}

function parseTint(text) {
  const tint = String(text)
    .split(',')
    .map((v) => Number(v.trim()));
  if (tint.length < 3 || tint.length > 4 || !tint.every((v) => Number.isFinite(v) && v >= 0)) {
    throw new Error(`--tint must be r,g,b(,a) multipliers, got ${text}`);
  }
  return tint;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [inputPath, outputPath] = args._;
  if (!inputPath || !outputPath) {
    console.error(
      'Usage: node tools/optimize-glb.mjs <in.glb> <out.glb> --size WxHxD --max-faces N [--rot x,y,z] [--origin base|center] [--exact-size] [--tint r,g,b]'
    );
    process.exit(1);
  }
  const report = await optimizeGlb(inputPath, outputPath, {
    size: args.size ? parseSize(args.size) : undefined,
    maxFaces: args['max-faces'] ? Number(args['max-faces']) : undefined,
    rot: args.rot ? parseRot(args.rot) : undefined,
    origin: args.origin === 'center' ? 'center' : 'base',
    maxTextureSize: args['max-texture'] ? Number(args['max-texture']) : 512,
    textureQuality: args.quality ? Number(args.quality) : 80,
    exactSize: args['exact-size'] === true,
    tint: args.tint ? parseTint(args.tint) : undefined,
  });
  console.log(
    JSON.stringify(
      {
        input: inputPath,
        output: outputPath,
        faces: report.faces,
        vertices: report.vertices,
        textures: report.textures,
        kb: Math.round(report.bytes / 102.4) / 10,
        bbox: report.bbox,
        scale: report.scale,
        rotation: report.rotation,
        origin: report.origin,
        warnings: report.warnings,
      },
      null,
      2
    )
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
