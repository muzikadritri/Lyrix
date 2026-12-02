// Rasterises assets/brand/*.svg into every icon the two apps need:
//   apps/desktop/build/icon.ico + icon.png   (Windows exe, installer, taskbar, tray)
//   apps/mobile/assets/icon.png              (iOS app icon, 1024², opaque)
//   apps/mobile/assets/splash-icon.png       (splash mark, transparent)
//   apps/mobile/assets/favicon.png           (web preview)
// Usage: node scripts/render-brand.mjs   (needs Playwright's Chromium; Python + Pillow to drop alpha)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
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

// Windows
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const icoImages = [];
for (const size of icoSizes) icoImages.push({ size, data: await render(rounded, size) });
write('apps/desktop/build/icon.ico', buildIco(icoImages));
write('apps/desktop/build/icon.png', await render(rounded, 512));
write('apps/desktop/src/renderer/public/icon.png', await render(rounded, 256));
write('assets/brand/icon-1024.png', await render(square, 1024, { transparent: false }));

// iOS
write('apps/mobile/assets/icon.png', await render(square, 1024, { transparent: false }));
write('apps/mobile/assets/splash-icon.png', await render(mark, 1024, { padding: 160 }));
write('apps/mobile/assets/favicon.png', await render(rounded, 48));

await browser.close();

// The App Store rejects icons with an alpha channel — flatten to RGB.
try {
  execFileSync('python3', [
    '-c',
    `from PIL import Image
for p in ${JSON.stringify([join(root, 'apps/mobile/assets/icon.png'), join(root, 'assets/brand/icon-1024.png')])}:
    Image.open(p).convert('RGB').save(p, optimize=True)
    print('flattened', p)`,
  ], { stdio: 'inherit' });
} catch {
  console.warn('Pillow not available: apps/mobile/assets/icon.png may contain an alpha channel.');
}
