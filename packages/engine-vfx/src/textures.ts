import * as THREE from 'three';

/**
 * Procedural textures for the particle pools. Everything is drawn on a canvas
 * at runtime — no image downloads. Environments without a DOM (Node tests,
 * workers) get a plain white fallback so pools still construct.
 */

const WHITE_FALLBACK = (): THREE.Texture => {
  const data = new Uint8Array([
    255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
  ]);
  const texture = new THREE.DataTexture(data, 2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const with2dContext = (
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void
): THREE.Texture | null => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** Soft radial falloff for glowing sparks; additive blending turns black into nothing. */
export const createSoftCircleTexture = (): THREE.Texture =>
  with2dContext(64, (ctx, size) => {
    const half = size / 2;
    const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.32, 'rgba(255,255,255,0.78)');
    gradient.addColorStop(0.62, 'rgba(255,255,255,0.26)');
    gradient.addColorStop(0.85, 'rgba(255,255,255,0.05)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }) ?? WHITE_FALLBACK();

/**
 * Rounded confetti / debris chip: a bright top face, a darker lower edge and a
 * soft feathered rim, which reads as a little slab with volume instead of a
 * flat square — and lets dust-sized chips blend like puffs of air.
 */
export const createChipTexture = (): THREE.Texture =>
  with2dContext(64, (ctx, size) => {
    const inset = 8;
    const radius = 10;
    const tracePath = (): void => {
      ctx.beginPath();
      ctx.moveTo(inset + radius, inset);
      ctx.arcTo(size - inset, inset, size - inset, size - inset, radius);
      ctx.arcTo(size - inset, size - inset, inset, size - inset, radius);
      ctx.arcTo(inset, size - inset, inset, inset, radius);
      ctx.arcTo(inset, inset, size - inset, inset, radius);
      ctx.closePath();
    };
    ctx.clearRect(0, 0, size, size);
    // Feathered under-pass: the soft edge keeps dense bursts from aliasing
    // and lets dust-sized chips read as puffs instead of cut-outs.
    if ('filter' in ctx) {
      ctx.filter = 'blur(3px)';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      tracePath();
      ctx.fill();
      ctx.filter = 'none';
    }
    const gradient = ctx.createLinearGradient(0, inset, 0, size - inset);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.88)');
    gradient.addColorStop(1, 'rgba(255,255,255,0.6)');
    ctx.fillStyle = gradient;
    tracePath();
    ctx.fill();
    // Rim shading for a chunky, double-sided feel.
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.stroke();
  }) ?? WHITE_FALLBACK();
