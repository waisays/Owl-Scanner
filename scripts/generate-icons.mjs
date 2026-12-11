// generate-icons.mjs - Renders the Owl Scanner logo (same geometry as
// src/components/OwlLogo.tsx) into the PNG assets Expo needs:
// icon.png, adaptive-icon.png, splash-icon.png, notification-icon.png, favicon.png.
// Run with: node scripts/generate-icons.mjs   (uses the @resvg/resvg-js dev dependency)
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = (name) => join(root, 'assets', name);

// Colors mirror src/theme/colors.ts.
const C = {
  navy: '#0E1420',
  badge: '#1E2A40',
  body: '#3B2F5C',
  bodyDark: '#2A2145',
  belly: '#F4E3C1',
  amber: '#FFB020',
  teal: '#2DD4BF',
  beak: '#FF8A3D',
  white: '#FFFFFF',
};

// The owl inside a 120x120 box.
const owl = `
  <path d="M22 52 L18 14 L44 31 Q60 25 76 31 L102 14 L98 52 Q104 102 60 108 Q16 102 22 52 Z" fill="${C.body}"/>
  <path d="M24 62 Q14 84 32 100 Q30 80 34 66 Z" fill="${C.bodyDark}"/>
  <path d="M96 62 Q106 84 88 100 Q90 80 86 66 Z" fill="${C.bodyDark}"/>
  <ellipse cx="60" cy="86" rx="23" ry="18" fill="${C.belly}"/>
  <path d="M48 80 V76 H52 M68 76 H72 V80 M72 92 V96 H68 M52 96 H48 V92" stroke="${C.teal}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <rect x="52" y="85" width="16" height="2.4" rx="1.2" fill="${C.teal}"/>
  <circle cx="42" cy="54" r="17" fill="${C.amber}"/>
  <circle cx="78" cy="54" r="17" fill="${C.amber}"/>
  <circle cx="42" cy="54" r="11.5" fill="${C.navy}"/>
  <circle cx="78" cy="54" r="11.5" fill="${C.navy}"/>
  <circle cx="46" cy="50" r="3.6" fill="${C.white}"/>
  <circle cx="82" cy="50" r="3.6" fill="${C.white}"/>
  <path d="M54 66 H66 L60 75 Z" fill="${C.beak}"/>`;

// Places the owl scaled to `scale` of the canvas, centred, with an optional background.
function svg({ size, scale, background, halo }) {
  const s = (size * scale) / 120;
  const offset = (size - 120 * s) / 2;
  const bg = background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : '';
  const glow = halo
    ? `<defs><radialGradient id="h"><stop offset="0" stop-color="${C.amber}" stop-opacity="0.35"/><stop offset="1" stop-color="${C.amber}" stop-opacity="0"/></radialGradient></defs>
       <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.46}" fill="url(#h)"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${bg}${glow}<g transform="translate(${offset} ${offset}) scale(${s})">${owl}</g></svg>`;
}

// Notification icons on Android must be white-on-transparent silhouettes; the eyes are
// cut out with a mask so the owl stays recognisable.
function notificationSvg(size) {
  const s = size / 120;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs><mask id="m"><rect width="120" height="120" fill="#fff"/>
      <circle cx="42" cy="54" r="11.5" fill="#000"/><circle cx="78" cy="54" r="11.5" fill="#000"/>
      <path d="M54 66 H66 L60 75 Z" fill="#000"/></mask></defs>
    <g transform="scale(${s})">
      <path mask="url(#m)" d="M22 52 L18 14 L44 31 Q60 25 76 31 L102 14 L98 52 Q104 102 60 108 Q16 102 22 52 Z" fill="#fff"/>
    </g></svg>`;
}

function render(markup, file) {
  const png = new Resvg(markup).render().asPng();
  writeFileSync(out(file), png);
  console.log('wrote assets/' + file);
}

render(svg({ size: 1024, scale: 0.78, background: C.navy, halo: true }), 'icon.png');
// Adaptive icon foreground: content must stay inside the central 66% safe zone.
render(svg({ size: 1024, scale: 0.56 }), 'adaptive-icon.png');
render(svg({ size: 1024, scale: 0.9, halo: true }), 'splash-icon.png');
render(notificationSvg(96), 'notification-icon.png');
render(svg({ size: 48, scale: 0.92, background: C.navy }), 'favicon.png');
