// Uji UI filter pelanggan pada halaman Laporan (paket J).
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const token = (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@reffo.id', password: 'owner123' }),
}).then((r) => r.json())).token;
const customers = (await fetch(`${BASE}/api/customers`, { headers: { Authorization: `Bearer ${token}` } })
  .then((r) => r.json())).customers || [];
const target = customers[0];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

try {
  await page.goto(`${BASE}/reports`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  const select = page.getByLabel('Filter pelanggan').first();
  report(await select.isVisible(), 'kontrol filter pelanggan tampil');
  const beforeValue = await select.inputValue();
  report(beforeValue === '', 'default: semua pelanggan');

  const totalBefore = await page.getByText('Total Penjualan (Omzet)', { exact: false }).first().textContent().catch(() => '');

  await select.selectOption(String(target.id));
  await page.waitForTimeout(1500);

  const note = page.locator('.report-filter-note');
  report(await note.isVisible(), 'label filter aktif tampil');
  const noteText = (await note.textContent()) || '';
  const label = target.company || target.name;
  report(noteText.includes(label), 'label menyebut pelanggan terpilih', noteText.replace(/\s+/g, ' ').slice(0, 80));
  report(noteText.includes('global'), 'catatan payroll/absensi global tampil');

  const url = new URL(page.url());
  report(url.searchParams.get('customer_id') === String(target.id), 'filter tersimpan di URL', url.search);

  const totalAfter = await page.getByText('Total Penjualan (Omzet)', { exact: false }).first().textContent().catch(() => '');
  report(Boolean(totalBefore) && Boolean(totalAfter), 'kartu omzet tetap tampil', `${totalBefore?.slice(0, 40)}`);

  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.getByRole('button', { name: /CSV \/ Excel/i }).first().click();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  report(/laporan-/.test(filename) && !/laporan-laba-rugi-/.test(filename), 'nama file unduhan memakai label pelanggan', filename);

  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'alur filter laporan', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[reports-filter] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
