// Prop gallery driver for Polyforge AI-generated props.
//
// Starts a Vite dev server for art-src/<game>/viewer, computes live stats for every
// delivered GLB (the same files the game loads), then drives headless Chrome to
// capture a contact sheet and per-prop thumbnails, compressed to JPEG via sharp.
//
// Usage:
//   node tools/prop-gallery.mjs [--game golf-kit] [--props-dir X] [--out Y]
//        [--skip-sheet] [--skip-thumbs] [--only key1,key2] [--serve-only]
//
// Defaults match the Willow Meadow kit: games/micro-golf/assets/props -> art-src/golf-kit.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 5341;
const TILE = 460;
const LABEL_H = 46;
const HEADER = 54;
const THUMB_VIEWPORT = { width: 560, height: 620 };
const THUMB_WIDTH = 512;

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

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function startServer(viewerDir) {
  const { createServer } = await import('vite');
  const server = await createServer({
    root: viewerDir,
    logLevel: 'silent',
    server: { port: PORT, strictPort: true, fs: { allow: [repoRoot] } },
  });
  await server.listen();
  return server;
}

/**
 * Captures a page with Playwright driving system Chrome (new headless, no GPU
 * flags). Waits for the viewer's readiness flags instead of guessing timings:
 * sheet mode composites all tiles first (__SHEET_DONE), single-prop pages set
 * __PAGE_READY after the first rendered frame.
 */
async function makeBrowser() {
  const { chromium } = await import('@playwright/test');
  return chromium.launch({ executablePath: CHROME, headless: true });
}

async function captureSheet(browser, url, screenshotPath, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__SHEET_DONE === true, null, { timeout: 240000 });
  const title = await page.title();
  if (title.startsWith('SHEET_ERRORS')) throw new Error(`viewer failed to load props: ${title}`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await page.close();
}

async function captureThumb(browser, url, screenshotPath, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__PAGE_READY === true, null, { timeout: 120000 });
  await page.waitForTimeout(150); // let the last frame settle
  await page.screenshot({ path: screenshotPath });
  await page.close();
}

async function buildPropsJson(propsDir, outDir, onlyKeys) {
  const { inspectGlb } = await import('./optimize-glb.mjs');
  let statuses = {};
  const manifestPath = path.join(outDir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      for (const entry of manifest.props ?? []) statuses[entry.key] = entry.status;
    } catch {
      // manifest is optional for the gallery; stats stay truthful either way
    }
  }
  const files = fs
    .readdirSync(propsDir)
    .filter((f) => f.endsWith('.glb'))
    .filter((f) => !onlyKeys || onlyKeys.includes(path.basename(f, '.glb')))
    .sort();
  const props = [];
  for (const file of files) {
    const key = path.basename(file, '.glb');
    const stats = await inspectGlb(path.join(propsDir, file));
    const size = [
      stats.bbox.max[0] - stats.bbox.min[0],
      stats.bbox.max[1] - stats.bbox.min[1],
      stats.bbox.max[2] - stats.bbox.min[2],
    ].map((v) => Math.round(v * 100) / 100);
    props.push({
      key,
      // Vite only serves files outside the viewer root through /@fs/<absolute path>.
      url: `/@fs${path.join(propsDir, file)}`,
      faces: stats.faces,
      kb: Math.round(fs.statSync(path.join(propsDir, file)).size / 102.4) / 10,
      size,
      status: statuses[key] ?? 'pending',
    });
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'viewer', 'props.json'), `${JSON.stringify(props, null, 2)}\n`);
  return props;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const game = args.game ?? 'golf-kit';
  const outDir = args.out ? path.resolve(args.out) : path.join(repoRoot, 'art-src', game);
  const viewerDir = path.join(outDir, 'viewer');
  const propsDir = args['props-dir']
    ? path.resolve(args['props-dir'])
    : path.join(repoRoot, 'games', 'micro-golf', 'assets', 'props');
  const thumbsDir = path.join(outDir, 'thumbs');
  const onlyKeys = typeof args.only === 'string' ? args.only.split(',').map((k) => k.trim()) : null;

  if (!fs.existsSync(propsDir)) {
    console.error(`props dir not found: ${propsDir}`);
    process.exit(1);
  }
  if (!fs.existsSync(viewerDir)) {
    console.error(`viewer dir not found: ${viewerDir}`);
    process.exit(1);
  }

  const props = await buildPropsJson(propsDir, outDir, onlyKeys);
  console.log(`stats written for ${props.length} props -> ${path.join(viewerDir, 'props.json')}`);

  const server = await startServer(viewerDir);
  const browser = await makeBrowser();
  try {
    if (args['serve-only']) {
      console.log(`viewer serving at http://localhost:${PORT}/ (ctrl-c to stop)`);
      // keep the process alive for interactive browsing
      await new Promise(() => {});
    }

    fs.mkdirSync(thumbsDir, { recursive: true });

    if (!args['skip-thumbs']) {
      const keys = props.map((p) => p.key);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const shot = path.join(thumbsDir, `${key}.png`);
        await captureThumb(
          browser,
          `http://localhost:${PORT}/?key=${key}`,
          shot,
          THUMB_VIEWPORT.width,
          THUMB_VIEWPORT.height
        );
        const jpg = path.join(thumbsDir, `${key}.jpg`);
        await sharp(shot).resize({ width: THUMB_WIDTH }).jpeg({ quality: 85, mozjpeg: true }).toFile(jpg);
        fs.rmSync(shot, { force: true });
        console.log(`thumb ${i + 1}/${keys.length}: ${key}`);
      }
    }

    if (!args['skip-sheet']) {
      const cols = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(Math.max(1, props.length)))));
      const rows = Math.ceil(Math.max(1, props.length) / cols);
      const sheetWidth = cols * TILE;
      const sheetHeight = rows * (TILE + LABEL_H) + HEADER;
      const sheetPng = path.join(outDir, 'CONTACT_SHEET.png');
      await captureSheet(browser, 'http://localhost:5341/?sheet=1', sheetPng, sheetWidth, sheetHeight);
      await sharp(sheetPng)
        .resize({ width: Math.min(1600, sheetWidth) })
        .jpeg({ quality: 85, mozjpeg: true })
        .toFile(path.join(outDir, 'CONTACT_SHEET.jpg'));
      fs.rmSync(sheetPng, { force: true });
      console.log(`contact sheet -> ${path.join(outDir, 'CONTACT_SHEET.jpg')}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
