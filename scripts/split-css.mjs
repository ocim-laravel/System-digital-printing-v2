// Pecah styles.css menjadi beberapa partial dengan urutan tetap.
// Aman: pemotongan hanya dilakukan pada kedalaman kurung kurawal 0 (di luar blok).
// Pemakaian: node scripts/split-css.mjs [jumlahBagian]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src/styles.css');
const parts = Math.max(2, Number(process.argv[2] || 6));
const outDir = path.join(root, 'src/styles');

// Idempoten: bila sudah dipecah, baca ulang seluruh partial dan gabungkan dulu.
function readSource() {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const isAggregator = lines.every((line) => !line.trim() || line.trim().startsWith('/*') || line.trim().startsWith('@import') || line.trim().startsWith('*/') || line.trim().startsWith('*'));
  if (!isAggregator) return lines;
  const imports = lines.map((line) => line.match(/@import\s+"\.\/styles\/([^"]+)"/)).filter(Boolean).map((m) => m[1]);
  if (!imports.length) return lines;
  return imports.flatMap((name) => fs.readFileSync(path.join(outDir, name), 'utf8').split(/\r?\n/));
}

const lines = readSource();
const depthAfter = new Array(lines.length);
let depth = 0;
for (let i = 0; i < lines.length; i += 1) {
  const code = lines[i].replace(/\/\*.*?\*\//g, '');
  for (const ch of code) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  depthAfter[i] = depth;
}

const safe = [];
for (let i = 0; i < lines.length - 1; i += 1) {
  const trimmed = lines[i].trim();
  if (depthAfter[i] === 0 && (trimmed === '' || trimmed.endsWith('}') || trimmed.endsWith('*/'))) safe.push(i + 1);
}

const cuts = [];
for (let n = 1; n < parts; n += 1) {
  const target = Math.round((lines.length * n) / parts);
  const nearest = safe.reduce((best, at) => (Math.abs(at - target) < Math.abs(best - target) ? at : best), safe[0]);
  if (nearest > 0 && !cuts.includes(nearest)) cuts.push(nearest);
}
cuts.sort((a, b) => a - b);

fs.mkdirSync(outDir, { recursive: true });
const names = [];
let start = 0;
cuts.concat(lines.length).forEach((end, index) => {
  const name = `part-${String(index + 1).padStart(2, '0')}.css`;
  const body = lines.slice(start, end).join('\n');
  fs.writeFileSync(path.join(outDir, name), `${body.trimEnd()}\n`, 'utf8');
  names.push(name);
  start = end;
});

const header = [
  '/* ==========================================================================',
  '   Entry CSS. Isi sebenarnya ada di src/styles/*.css',
  '   Urutan @import WAJIB dipertahankan (menentukan cascade).',
  '   ========================================================================== */',
  '',
  ...names.map((name) => `@import "./styles/${name}";`),
  '',
].join('\n');
fs.writeFileSync(file, header, 'utf8');
console.log(`[css] ${names.length} partial: ${names.join(', ')}`);
