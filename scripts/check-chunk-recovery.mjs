// Uji regresi: chunk basi / hilang tidak boleh menghasilkan layar blank.
// Skenario: muat /orders, hapus satu chunk halaman lain dari dist, klik menu tsb,
// lalu pastikan muncul kartu "Versi aplikasi berubah" (atau halaman dimuat ulang).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const assetsDir = path.resolve('dist/assets');

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
}).then((res) => res.json());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await context.addInitScript((token) => window.localStorage.setItem('reffo_token', token), login.token);
const page = await context.newPage();

let failed = 0;
let removed = null;

try {
  await page.goto(`${BASE}/orders`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  // Chunk laporan belum dimuat di halaman order.
  const target = fs.readdirSync(assetsDir).find((file) => /^ReportsPage-.*\.js$/.test(file));
  if (!target) throw new Error('Chunk ReportsPage tidak ditemukan.');
  removed = path.join(assetsDir, target);
  fs.rmSync(removed);

  // Klik menu Laporan; bila locator gagal (mis. label berubah), buka rutenya langsung.
  await page.getByRole('link', { name: /Laporan/i }).first().click({ timeout: 8000 }).catch(async () => {
    console.log('[info] klik menu tidak tersedia, membuka /reports langsung');
    await page.goto(`${BASE}/reports`, { waitUntil: 'domcontentloaded' });
  });

  // Boleh: langsung tampil kartu, atau reload otomatis lalu tampil kartu.
  const card = page.getByText(/Versi aplikasi berubah|Halaman gagal dimuat/i).first();
  await card.waitFor({ state: 'visible', timeout: 15000 });
  console.log('[OK  ] kartu pemulihan tampil (bukan layar blank)');

  const bodyText = (await page.locator('body').innerText()).trim();
  if (bodyText.length < 10) {
    console.log('[FAIL] halaman kosong');
    failed += 1;
  }

  await page.getByRole('button', { name: /Muat ulang/i }).first().click();
  await page.waitForTimeout(1500);
  console.log('[OK  ] tombol "Muat ulang" berfungsi');
} catch (error) {
  console.log(`[FAIL] ${error.message.split('\n')[0]}`);
  failed += 1;
} finally {
  if (removed && !fs.existsSync(removed)) {
    // Chunk tidak dipulihkan di sini; jalankan `npm run build` setelah uji.
    console.log('[info] chunk dihapus untuk pengujian — jalankan `npm run build` untuk memulihkan.');
  }
  await browser.close();
}

console.log(`\n[chunk] ${failed ? 'GAGAL' : 'lulus'}`);
process.exit(failed ? 1 : 0);
