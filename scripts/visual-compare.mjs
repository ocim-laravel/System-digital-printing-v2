// Bandingkan screenshot terkini terhadap baseline.
// Pemakaian: node scripts/visual-compare.mjs [baselineDir] [currentDir] [--threshold=0.003]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const threshold = Number((process.argv.find((arg) => arg.startsWith('--threshold=')) || '--threshold=0.003').split('=')[1]);
const baselineDir = path.join(root, '.screenshots', args[0] || 'baseline');
const currentDir = path.join(root, '.screenshots', args[1] || 'current');
const diffDir = path.join(root, '.screenshots', 'diff');

if (!fs.existsSync(baselineDir)) throw new Error(`Baseline tidak ditemukan: ${baselineDir}`);
if (!fs.existsSync(currentDir)) throw new Error(`Hasil terkini tidak ditemukan: ${currentDir}`);
fs.mkdirSync(diffDir, { recursive: true });

const read = (file) => PNG.sync.read(fs.readFileSync(file));
const files = fs.readdirSync(baselineDir).filter((file) => file.endsWith('.png'));
let failed = 0;

for (const file of files) {
  const currentFile = path.join(currentDir, file);
  if (!fs.existsSync(currentFile)) {
    console.log(`[MISSING] ${file}`);
    failed += 1;
    continue;
  }
  const before = read(path.join(baselineDir, file));
  const after = read(currentFile);
  const width = Math.min(before.width, after.width);
  const height = Math.min(before.height, after.height);
  if (before.width !== after.width || before.height !== after.height) {
    console.log(`[SIZE]    ${file} (${before.width}x${before.height} -> ${after.width}x${after.height})`);
  }
  const diff = new PNG({ width, height });
  const changed = pixelmatch(
    crop(before, width, height), crop(after, width, height), diff.data, width, height,
    { threshold: 0.1 },
  );
  const ratio = changed / (width * height);
  const status = ratio > threshold ? 'FAIL' : 'OK  ';
  if (ratio > threshold) failed += 1;
  console.log(`[${status}] ${file} diff=${(ratio * 100).toFixed(3)}%`);
  if (ratio > threshold) fs.writeFileSync(path.join(diffDir, file), PNG.sync.write(diff));
}

console.log(`\n[visual] ${files.length - failed}/${files.length} cocok (ambang ${(threshold * 100).toFixed(2)}%)`);
process.exit(failed ? 1 : 0);

function crop(png, width, height) {
  if (png.width === width && png.height === height) return png.data;
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    png.data.copy(out, y * width * 4, y * png.width * 4, y * png.width * 4 + width * 4);
  }
  return out;
}
