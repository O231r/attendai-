// Generate the PWA icons from one SVG source. Run: node scripts/generate-pwa-icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

mkdirSync('public/icons', { recursive: true });

function svg({ maskable = false } = {}) {
  const radius = maskable ? 0 : 112;
  const scale = maskable ? 0.78 : 0.9;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4338ca"/>
      <stop offset="0.55" stop-color="#4f46e5"/>
      <stop offset="1" stop-color="#06b6d4"/>
    </linearGradient>
    <radialGradient id="shine" cx="0.2" cy="0.1" r="0.9">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.25"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#g)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#shine)"/>
  <circle cx="404" cy="108" r="76" fill="#ffffff" opacity="0.08"/>
  <circle cx="86" cy="420" r="108" fill="#ffffff" opacity="0.07"/>
  <g transform="translate(256 262) scale(${scale}) translate(-256 -262)">
    <path d="M256 128 380 384H316L292 330H220L196 384H132L256 128Zm0 84-23 70h46l-23-70Z" fill="#ffffff"/>
    <circle cx="382" cy="146" r="20" fill="#fde68a"/>
  </g>
</svg>`;
}

const targets = [
  ['public/icons/icon-192.png', 192, {}],
  ['public/icons/icon-512.png', 512, {}],
  ['public/icons/icon-maskable-512.png', 512, { maskable: true }],
  ['public/icons/apple-touch-icon.png', 180, {}],
  ['app/icon.png', 64, {}],
  ['app/apple-icon.png', 180, {}],
];

for (const [path, size, options] of targets) {
  await sharp(Buffer.from(svg(options))).resize(size, size).png().toFile(path);
  console.log(`wrote ${path}`);
}
