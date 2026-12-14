// Pemetaan literal warna → token tema (paket H4 v1 struktural + v2 aksen).
// Aturan: nilai token IDENTIK dengan literal aslinya di tema terang, dan baris definisi
// variabel (--x: ...) tidak pernah disentuh agar tidak terjadi self-reference.
// Jalankan ulang kapan pun setelah menambah CSS baru: node scripts/dark-mode-tokens.mjs
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('src/styles');
const files = fs.readdirSync(dir).filter((file) => file.endsWith('.css')).map((file) => path.join(dir, file));

// v1 — sadar-properti (hanya pada deklarasi background/border/color).
const structural = [
  { re: /(?<=background(?:-color)?\s*:\s*)#ffffff?\b/gi, to: 'var(--surface)' },
  { re: /(?<=background(?:-color)?\s*:\s*)#f8fafc\b/gi, to: 'var(--surface-2)' },
  { re: /(?<=background(?:-color)?\s*:\s*)#f0fdfa\b/gi, to: 'var(--teal-50)' },
  { re: /(?<=background(?:-color)?\s*:\s*)#eef2f7\b/gi, to: 'var(--surface-alt)' },
  { re: /(?<=border(?:-[a-z]+)?\s*:\s*[^;{}]*?)#e2e8f0\b/gi, to: 'var(--border-soft)' },
  { re: /(?<=border(?:-[a-z]+)?\s*:\s*[^;{}]*?)#cbd5e1\b/gi, to: 'var(--border-strong)' },
  { re: /(?<=color\s*:\s*)#0f172a\b/gi, to: 'var(--ink)' },
  { re: /(?<=color\s*:\s*)#475569\b/gi, to: 'var(--ink-3)' },
  { re: /(?<=color\s*:\s*)#64748b\b/gi, to: 'var(--muted)' },
  { re: /(?<=color\s*:\s*)#94a3b8\b/gi, to: 'var(--muted-2)' },
];

// v2 — tint & ink chip/badge/alert (berlaku di properti apa pun).
const accents = {
  '#f0fdf4': 'var(--green-50)',
  '#fffbeb': 'var(--amber-50)',
  '#fef2f2': 'var(--red-50)',
  '#eef2ff': 'var(--indigo-50)',
  '#bbf7d0': 'var(--green-100)',
  '#fecaca': 'var(--red-100)',
  '#c7d2fe': 'var(--indigo-100)',
  '#fde68a': 'var(--amber-100)',
  '#b91c1c': 'var(--ink-red)',
  '#b45309': 'var(--ink-amber)',
  '#15803d': 'var(--ink-green)',
  '#92400e': 'var(--ink-amber-strong)',
  '#9a3412': 'var(--ink-orange)',
};
const accentPattern = new RegExp(Object.keys(accents).join('|'), 'gi');

let total = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  let count = 0;
  const next = lines.map((line) => {
    if (/^\s*--[\w-]+\s*:/.test(line)) return line;
    let out = line;
    for (const rule of structural) {
      out = out.replace(rule.re, () => { count += 1; return rule.to; });
    }
    out = out.replace(accentPattern, (match) => {
      const token = accents[match.toLowerCase()];
      if (!token) return match;
      count += 1;
      return token;
    });
    return out;
  });
  if (count) {
    fs.writeFileSync(file, next.join('\n'), 'utf8');
    total += count;
    console.log(`${path.basename(file)}: ${count} penggantian`);
  }
}
console.log(`\n[theme] ${total} literal dipetakan (0 berarti CSS sudah sepenuhnya bertoken)`);
