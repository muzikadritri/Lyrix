// Rasterises assets/brand/*.svg into every icon the two apps need:
//   apps/desktop/build/icon.ico + icon.png   (Windows exe, installer, taskbar, tray)
//   apps/mobile/assets/icon.png              (iOS app icon, 1024², opaque)
//   apps/mobile/assets/splash-icon.png       (splash mark, transparent)
//   apps/mobile/assets/favicon.png           (web preview)
//   apps/mobile/assets/android-icon-*.png    (Android adaptive icon: foreground, background, monochrome)
// Usage: node scripts/render-brand.mjs [windows] [ios] [android]
//   (no arguments renders everything; needs Playwright's Chromium, and Python + Pillow to drop alpha)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = ['windows', 'ios', 'android'];
const requested = process.argv.slice(2).map((a) => a.replace(/^--/, ''));
const unknown = requested.filter((t) => !TARGETS.includes(t));
if (unknown.length) {
  console.error(`Unknown target(s): ${unknown.join(', ')}. Use any of: ${TARGETS.join(', ')}`);
  process.exit(1);
}
const want = (target) => requested.length === 0 || requested.includes(target);
// Playwright is resolved globally (CJS) so it isn't a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright');
const brand = (f) => readFileSync(join(root, 'assets/brand', f), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(svg, size, { transparent = true, padding = 0, color = '#FFFFFF' } = {}) {
  const inner = size - padding * 2;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent;color:${color}">
      <div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">
        <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
      </div></body></html>`,
  );
  return page.screenshot({ omitBackground: transparent, type: 'png' });
}

/** ICO container holding PNG-compressed images (supported since Vista). */
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...images.map((i) => i.data)]);
}

function write(rel, data) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log('wrote', rel, `${data.length} bytes`);
}

const rounded = brand('icon-rounded.svg');
const square = brand('icon.svg');
const mark = brand('mark.svg');

if (want('windows')) {
  const icoSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
  const icoImages = [];
  for (const size of icoSizes) icoImages.push({ size, data: await render(rounded, size) });
  write('apps/desktop/build/icon.ico', buildIco(icoImages));
  write('apps/desktop/build/icon.png', await render(rounded, 512));
  write('apps/desktop/src/renderer/public/icon.png', await render(rounded, 256));
  write('assets/brand/icon-1024.png', await render(square, 1024, { transparent: false }));
}

if (want('ios')) {
  write('apps/mobile/assets/icon.png', await render(square, 1024, { transparent: false }));
  write('apps/mobile/assets/splash-icon.png', await render(mark, 1024, { padding: 160 }));
  write('apps/mobile/assets/favicon.png', await render(rounded, 48));
}

if (want('android')) {
  // Adaptive icon (Android 8+): two 108 dp layers the launcher masks to its own shape
  // (circle, squircle, rounded square) and moves for parallax. Only the centre
  // 72 dp is ever visible and only a 66 dp circle is guaranteed to survive every
  // mask, so the bars are drawn from the same geometry as icon.svg but scaled to
  // ~42 % of the canvas. That keeps their diagonal inside the safe circle and
  // matches how large the mark looks on the iPhone icon.
  const layerSvg = (body, defs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${defs}</defs>${body}</svg>`;
  const svgDefs = (svg) => svg.match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? '';
  const bars = (svg) => svg.match(/<rect x="212"[^>]*\/>/g)?.join('') ?? '';
  const LAYER = 512; // ≥ 432 px, the xxxhdpi size of a 108 dp layer
  const SAFE_SCALE = 0.72; // bars span 600/1024 of icon.svg → 0.72 × 58.6 % ≈ 42 % of the layer
  const centred = (inner) => `<g transform="translate(512 512) scale(${SAFE_SCALE}) translate(-512 -512)">${inner}</g>`;

  // Foreground: just the bars, on transparent.
  write(
    'apps/mobile/assets/android-icon-foreground.png',
    await render(layerSvg(centred(bars(square)), svgDefs(square)), LAYER),
  );
  // Background: icon.svg's ink gradient and Ember glow, laid out in user space
  // over the visible 72 dp (pixels 171–853) so the launcher shows the same
  // gradient as the iPhone icon; the parallax margin continues the edge colours.
  const background = `
    <linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="171" y1="171" x2="853" y2="853">
      <stop offset="0" stop-color="#26222E"/><stop offset="1" stop-color="#0B0A0F"/>
    </linearGradient>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="457" cy="512" r="423">
      <stop offset="0" stop-color="#FF5C3D" stop-opacity="0.30"/><stop offset="1" stop-color="#FF5C3D" stop-opacity="0"/>
    </radialGradient>`;
  write(
    'apps/mobile/assets/android-icon-background.png',
    await render(
      layerSvg('<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>', background),
      LAYER,
      { transparent: false },
    ),
  );
  // Monochrome (Android 13+ themed icons): the launcher tints this layer's alpha
  // with the wallpaper colour, so the karaoke fill is told apart by opacity alone.
  const mono = `
    <rect x="212" y="284" width="440" height="76" rx="38" fill="#FFFFFF" fill-opacity="0.55"/>
    <rect x="212" y="466" width="600" height="92" rx="46" fill="#FFFFFF" fill-opacity="0.35"/>
    <rect x="212" y="466" width="392" height="92" rx="46" fill="#FFFFFF"/>
    <rect x="212" y="664" width="330" height="76" rx="38" fill="#FFFFFF" fill-opacity="0.55"/>`;
  write('apps/mobile/assets/android-icon-monochrome.png', await render(layerSvg(centred(mono)), LAYER));
}

await browser.close();

// The App Store rejects icons with an alpha channel, and adaptive-icon
// backgrounds must be opaque — flatten those to RGB.
const opaque = [
  want('windows') && 'assets/brand/icon-1024.png',
  want('ios') && 'apps/mobile/assets/icon.png',
  want('android') && 'apps/mobile/assets/android-icon-background.png',
].filter(Boolean).map((p) => join(root, p));
if (opaque.length) {
  try {
    execFileSync('python3', [
      '-c',
      `from PIL import Image
for p in ${JSON.stringify(opaque)}:
    Image.open(p).convert('RGB').save(p, optimize=True)
    print('flattened', p)`,
    ], { stdio: 'inherit' });
  } catch {
    console.warn('Pillow not available: opaque icons may still contain an alpha channel.');
  }
}
