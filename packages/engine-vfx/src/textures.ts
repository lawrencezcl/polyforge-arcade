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
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): THREE.Texture | null => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/**
 * Impact-spark sprite: a soft round envelope whose brightness ramps from a dim
 * tail (left) to a hot head (right). Stretched along the velocity direction it
 * becomes a velocity streak; at rest it still reads as a soft round dot.
 */
export const createSparkStreakTexture = (): THREE.Texture =>
  with2dContext(64, 64, (ctx) => {
    // Horizontal brightness ramp first: dim tail → hot head.
    const ramp = ctx.createLinearGradient(0, 0, 64, 0);
    ramp.addColorStop(0, 'rgba(255,255,255,0.18)');
    ramp.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    ramp.addColorStop(0.85, 'rgba(255,255,255,1)');
    ramp.addColorStop(1, 'rgba(255,255,255,0.9)');
    ctx.fillStyle = ramp;
    ctx.fillRect(0, 0, 64, 64);
    // Round envelope: alpha = radial falloff, so the un-stretched dot is round.
    const envelope = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    envelope.addColorStop(0, 'rgba(0,0,0,1)');
    envelope.addColorStop(0.35, 'rgba(0,0,0,0.85)');
    envelope.addColorStop(0.65, 'rgba(0,0,0,0.32)');
    envelope.addColorStop(0.85, 'rgba(0,0,0,0.06)');
    envelope.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = envelope;
    ctx.fillRect(0, 0, 64, 64);
    ctx.globalCompositeOperation = 'source-over';
  }) ?? WHITE_FALLBACK();

/**
 * Rounded confetti / debris chip: a bright top face, a darker lower edge and a
 * soft feathered rim, which reads as a little slab with volume instead of a
 * flat square.
 */
export const createChipTexture = (): THREE.Texture =>
  with2dContext(64, 64, (ctx) => {
    const inset = 8;
    const radius = 10;
    const tracePath = (): void => {
      ctx.beginPath();
      ctx.moveTo(inset + radius, inset);
      ctx.arcTo(64 - inset, inset, 64 - inset, 64 - inset, radius);
      ctx.arcTo(64 - inset, 64 - inset, inset, 64 - inset, radius);
      ctx.arcTo(inset, 64 - inset, inset, inset, radius);
      ctx.arcTo(inset, inset, 64 - inset, inset, radius);
      ctx.closePath();
    };
    ctx.clearRect(0, 0, 64, 64);
    // Feathered under-pass: the soft edge keeps dense bursts from aliasing.
    if ('filter' in ctx) {
      ctx.filter = 'blur(3px)';
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      tracePath();
      ctx.fill();
      ctx.filter = 'none';
    }
    const gradient = ctx.createLinearGradient(0, inset, 0, 64 - inset);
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

/**
 * Soft-pool atlas, 2×1 halves addressed through the per-instance `aUvHalf`:
 * left = dust/smoke puff (round feathered blob modulated by low-frequency
 * noise, so dense clouds look like fog rather than soap bubbles), right =
 * liquid drop (round body with an off-centre highlight and a shaded bottom).
 */
export const createSoftAtlasTexture = (): THREE.Texture =>
  with2dContext(128, 64, (ctx) => {
    ctx.clearRect(0, 0, 128, 64);

    // --- left half: puff (fog blob with mottled density) -----------------------
    const puffBase = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    puffBase.addColorStop(0, 'rgba(255,255,255,0.85)');
    puffBase.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    puffBase.addColorStop(0.8, 'rgba(255,255,255,0.16)');
    puffBase.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = puffBase;
    ctx.fillRect(0, 0, 64, 64);
    // Low-frequency noise: punch soft irregular holes so the blob reads as mist.
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9; i++) {
      const hx = 10 + Math.random() * 44;
      const hy = 10 + Math.random() * 44;
      const hole = ctx.createRadialGradient(hx, hy, 0, hx, hy, 7 + Math.random() * 11);
      hole.addColorStop(0, 'rgba(0,0,0,0.22)');
      hole.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hole;
      ctx.fillRect(hx - 20, hy - 20, 40, 40);
    }
    ctx.globalCompositeOperation = 'source-over';
    // Enforce the round envelope over the left half.
    const puffMask = ctx.createRadialGradient(32, 32, 8, 32, 32, 31);
    puffMask.addColorStop(0, 'rgba(0,0,0,1)');
    puffMask.addColorStop(0.7, 'rgba(0,0,0,1)');
    puffMask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 64, 64);
    ctx.clip();
    ctx.fillStyle = puffMask;
    ctx.fillRect(0, 0, 64, 64);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';

    // --- right half: drop (round body, off-centre highlight, shaded bottom) ----
    const dropBody = ctx.createRadialGradient(96, 30, 4, 96, 32, 26);
    dropBody.addColorStop(0, 'rgba(255,255,255,1)');
    dropBody.addColorStop(0.65, 'rgba(255,255,255,0.9)');
    dropBody.addColorStop(1, 'rgba(255,255,255,0.55)');
    ctx.fillStyle = dropBody;
    ctx.beginPath();
    ctx.arc(96, 32, 26, 0, Math.PI * 2);
    ctx.fill();
    // Off-centre specular highlight, slightly up-left of centre.
    const highlight = ctx.createRadialGradient(88, 24, 0, 88, 24, 10);
    highlight.addColorStop(0, 'rgba(255,255,255,1)');
    highlight.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.arc(88, 24, 10, 0, Math.PI * 2);
    ctx.fill();
    // Slightly darker lower rim gives the droplet volume.
    const rim = ctx.createRadialGradient(100, 42, 2, 100, 42, 14);
    rim.addColorStop(0, 'rgba(0,0,0,0.14)');
    rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(100, 42, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // Feather the drop edge.
    const dropMask = ctx.createRadialGradient(96, 32, 20, 96, 32, 27);
    dropMask.addColorStop(0, 'rgba(0,0,0,1)');
    dropMask.addColorStop(0.85, 'rgba(0,0,0,0.85)');
    dropMask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.save();
    ctx.beginPath();
    ctx.rect(64, 0, 64, 64);
    ctx.clip();
    ctx.fillStyle = dropMask;
    ctx.fillRect(64, 0, 64, 64);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }) ?? WHITE_FALLBACK();
