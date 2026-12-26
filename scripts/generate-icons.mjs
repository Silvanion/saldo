// Generuje wszystkie ikony Saldo z jednego znaku. Uruchom: node scripts/generate-icons.mjs
// Te same ścieżki rysuje w interfejsie src/components/ui/SaldoMark.tsx.
import sharp from 'sharp';
import fs from 'node:fs';

const DARK = '#113a2f';
const MINT = '#7fd6b4';
const WHITE = '#ffffff';

const TOP = 'M16.84 57.5A34 34 0 0 1 80.75 35.5H60A13.5 13.5 0 0 0 46.5 49V51A6.5 6.5 0 0 1 40 57.5Z';
const BOTTOM = 'M83.16 42.5A34 34 0 0 1 19.25 64.5H40A13.5 13.5 0 0 0 53.5 51V49A6.5 6.5 0 0 1 60 42.5Z';

const mark = (bottom, top) => `<path d="${TOP}" fill="${top}"/><path d="${BOTTOM}" fill="${bottom}"/>`;
const svg = (content, viewBox = '0 0 100 100') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${viewBox}">${content}</svg>\n`;
const colorMark = mark(WHITE, MINT);

const tile = svg(`<rect width="100" height="100" rx="22.5" fill="${DARK}"/>${colorMark}`);
const square = svg(`<rect width="100" height="100" fill="${DARK}"/>${colorMark}`);
const circle = svg(`<circle cx="50" cy="50" r="50" fill="${DARK}"/>${colorMark}`);
// Siatka ikon macOS: kafel 824 px na płótnie 1024 px.
const macTile = svg(`<rect width="100" height="100" rx="22.5" fill="${DARK}"/>${colorMark}`, '-12.136 -12.136 124.272 124.272');
// Ikona adaptacyjna Androida: płótno 108 dp, z którego widać środkowe 72 dp.
const androidForeground = svg(colorMark, '-25 -25 150 150');
const monochrome = svg(mark('#000000', '#000000'), '9 9 82 82');

// density: SVG renderowany od razu w docelowej wielkości, bez rozciągania mapy bitowej.
const render = (source, size) => sharp(Buffer.from(source), { density: (72 * size) / 512 }).resize(size, size).png();
const write = (source, size, file) => render(source, size).toFile(file);

async function writeIco(source, sizes, file) {
  const images = await Promise.all(sizes.map((size) => render(source, size).toBuffer()));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(sizes[i], entry);
    header.writeUInt8(sizes[i], entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  fs.writeFileSync(file, Buffer.concat([header, ...images]));
}

const writeSplash = async (width, height, file) => {
  const logo = await render(svg(colorMark, '16 16 68 68'), Math.round(Math.min(width, height) * 0.28)).toBuffer();
  await sharp({ create: { width, height, channels: 3, background: DARK } }).composite([{ input: logo }]).png().toFile(file);
};

fs.writeFileSync('build/icon.svg', tile);
fs.writeFileSync('build/trayTemplate.svg', monochrome);
fs.writeFileSync('public/icon-source.svg', tile);
fs.writeFileSync('public/masked-icon.svg', monochrome);

const res = 'android/app/src/main/res';
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const splashes = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };

await Promise.all([
  write(tile, 512, 'build/icon.png'),
  write(macTile, 1024, 'build/icon-mac.png'),
  write(monochrome, 22, 'build/trayTemplate.png'),
  write(monochrome, 44, 'build/trayTemplate@2x.png'),
  write(tile, 192, 'public/pwa-192x192.png'),
  write(tile, 512, 'public/pwa-512x512.png'),
  write(square, 512, 'public/pwa-maskable-512x512.png'),
  write(square, 180, 'public/apple-touch-icon.png'),
  writeIco(tile, [16, 32, 48], 'public/favicon.ico'),
  write(tile, 512, 'fastlane/metadata/android/pl-PL/images/icon.png'),
  write(tile, 512, 'fastlane/metadata/android/en-US/images/icon.png'),
  ...Object.entries(densities).flatMap(([name, scale]) => [
    write(tile, 48 * scale, `${res}/mipmap-${name}/ic_launcher.png`),
    write(circle, 48 * scale, `${res}/mipmap-${name}/ic_launcher_round.png`),
    write(androidForeground, 108 * scale, `${res}/mipmap-${name}/ic_launcher_foreground.png`),
  ]),
  ...Object.entries(splashes).flatMap(([name, [short, long]]) => [
    writeSplash(short, long, `${res}/drawable-port-${name}/splash.png`),
    writeSplash(long, short, `${res}/drawable-land-${name}/splash.png`),
  ]),
  writeSplash(480, 320, `${res}/drawable/splash.png`),
]);

console.log('Ikony wygenerowane.');
