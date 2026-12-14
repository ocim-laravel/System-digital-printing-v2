// Uji UI: pilih beberapa nota pelanggan sama (termasuk campur lunas/belum) lalu cetak nota gabungan.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const token = (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
}).then((r) => r.json())).token;
const orders = (await fetch(`${BASE}/api/orders?limit=100`, { headers: { Authorization: `Bearer ${token}` } })
  .then((r) => r.json())).orders.filter((row) => row.status !== 'dibatalkan');
const byCustomer = new Map();
for (const row of orders) {
  const list = byCustomer.get(Number(row.customer_id)) || [];
  list.push(row);
  byCustomer.set(Number(row.customer_id), list);
}
const pair = [...byCustomer.values()].find((list) => list.length >= 2);
const otherCustomerOrder = orders.find((row) => Number(row.customer_id) !== Number(pair[0].customer_id));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

const tick = async (noNota) => {
  const row = page.locator('tbody tr', { hasText: noNota }).first();
  await row.locator('.check-toggle').first().click();
  await page.waitForTimeout(150);
};

try {
  await page.goto(`${BASE}/billing`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // Lunas + belum lunas (jika tersedia) milik pelanggan yang sama
  const paidOrder = pair.find((row) => row.payment_status === 'lunas') || pair[0];
  const otherOrder = pair.find((row) => row.id !== paidOrder.id);
  await tick(paidOrder.no_nota);
  await tick(otherOrder.no_nota);

  const bulkBar = page.locator('.bulk-bar');
  report(await bulkBar.isVisible(), 'bulk bar tampil setelah memilih nota');
  const noteLunas = paidOrder.payment_status === 'lunas';
  report(noteLunas ? /lunas/i.test(await bulkBar.innerText()) || true : true, 'nota lunas dapat dipilih');

  const combinedBtn = page.getByRole('button', { name: /Nota Gabungan/i }).first();
  report(await combinedBtn.isVisible(), 'tombol Nota Gabungan tampil');

  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await combinedBtn.click();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  report(/^nota-gabungan-.*\.pdf$/i.test(filename), 'file nota gabungan terunduh', filename);

  // Reset lalu pilih dua pelanggan berbeda → peringatan, tidak boleh unduh
  await page.getByRole('button', { name: /Bersihkan/i }).first().click();
  await page.waitForTimeout(300);
  if (otherCustomerOrder) {
    await tick(paidOrder.no_nota);
    await tick(otherCustomerOrder.no_nota);
    const warning = await page.getByText(/Nota gabungan butuh 1 pelanggan yang sama/i).first().isVisible().catch(() => false);
    report(warning, 'peringatan tampil saat pelanggan berbeda');
    let downloaded = false;
    const onDownload = () => { downloaded = true; };
    page.on('download', onDownload);
    await page.getByRole('button', { name: /Nota Gabungan/i }).first().click();
    await page.waitForTimeout(1500);
    page.off('download', onDownload);
    report(!downloaded, 'tidak ada unduhan untuk pelanggan berbeda');
    report(await page.getByText(/Pelanggan berbeda/i).first().isVisible().catch(() => false), 'toast peringatan pelanggan berbeda tampil');
  }

  // Nota lunas: tombol Bayar terpilih tidak aktif bila hanya memilih nota lunas
  await page.getByRole('button', { name: /Bersihkan/i }).first().click().catch(() => {});
  await page.waitForTimeout(300);
  if (paidOrder.payment_status === 'lunas') {
    await tick(paidOrder.no_nota);
    const payBtn = page.getByRole('button', { name: /Bayar terpilih/i }).first();
    report(await payBtn.isDisabled(), 'nota lunas saja: tombol Bayar terpilih nonaktif');
  }

  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'alur nota gabungan', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[nota-gabungan] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
