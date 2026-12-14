// Cek kasar: pastikan screenshot memang bertema gelap (luminans rata-rata rendah).
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const dir = path.resolve('.screenshots', process.argv[2] || 'current');
const maxLuma = Number(process.env.MAX_LUMA || 0.45);
// Halaman publik (portal pelanggan & ACC) sengaja tetap terang: tidak memakai token tema aplikasi.
const PUBLIC_PAGES = /^(portal|approve)-/;
const files = fs.readdirSync(dir)
  .filter((file) => file.endsWith('.png') && !PUBLIC_PAGES.test(file));
let failed = 0;

for (const file of files) {
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, file)));
  let sum = 0;
  const pixels = png.width * png.height;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i] / 255;
    const g = png.data[i + 1] / 255;
    const b = png.data[i + 2] / 255;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const luma = sum / pixels;
  const ok = luma <= maxLuma;
  if (!ok) failed += 1;
  console.log(`[${ok ? 'GELAP' : 'TERANG'}] ${file} luma=${luma.toFixed(3)}`);
}

console.log(`\n[theme] ${files.length - failed}/${files.length} halaman aplikasi bertema gelap (ambang luma ${maxLuma})`);
process.exit(failed ? 1 : 0);
