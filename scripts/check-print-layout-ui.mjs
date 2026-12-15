// Uji UI Paket W: sketsa rekomendasi penataan di Fase 2 & pratinjau di popup Selesai Print.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/new-ui');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const token = (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'operator@reffo.id', password: 'operator123' }),
}).then((r) => r.json())).token;

const material = { id: 901, code: 'ROLL-UJI', name: 'Flexi Uji', type: 'Flexi Banner', width_m: 1, remaining_length_m: 50, remaining_m2: 50, active: 1, initial_length_m: 50 };
const item = {
  id: 9501, order_item_id: 9501, order_id: 999, no_nota: 'INV-UJI-001', customer_name: 'Pelanggan Uji',
  name: 'Banner Uji', material_type: 'Flexi Banner', width_m: 0.5, height_m: 0.3, qty: 2, remaining_qty: 2,
  printed_qty: 0, status: 'antrean_cetak', gross_width_m: 0.5, gross_height_m: 0.3, netto_m2: 0.15,
  preview_url: null, file_print: 'uji.tif',
};
const layoutFixture = {
  version: 1, mode: 'padat', material_width_m: 1, gap_m: 0.01, allow_rotate: true,
  placements: [
    { item_id: 9501, copy: 1, x: 0, y: 0, w: 0.5, h: 0.3, rotated: false, name: 'Banner Uji', color_index: 0 },
    { item_id: 9501, copy: 2, x: 0, y: 0.31, w: 0.5, h: 0.3, rotated: false, name: 'Banner Uji', color_index: 0 },
  ],
  used_length_m: 0.61, used_width_m: 1, gross_m2: 0.61, netto_m2: 0.3, waste_m2: 0.31, efficiency: 49.18, warnings: [],
  items: [{ id: 9501, name: 'Banner Uji', qty: 2, color_index: 0 }],
};
const groupFixture = {
  id: 9901, code: 'GRP-UJI', name: 'Grup Uji Layout', material_id: 901, material_name: 'Flexi Uji', material_code: 'ROLL-UJI',
  material_width: 1, operator_id: 5, operator_name: 'Operator', status: 'proses', total_netto_m2: 0.3, total_used_m2: 0,
  notes: null, layout_json: JSON.stringify(layoutFixture), layout: layoutFixture,
  items: [{ id: 1, group_id: 9901, order_item_id: 9501, qty: 2, net_width_m: 0.5, net_height_m: 0.3, gross_width_m: 0.5, gross_height_m: 0.3, netto_m2: 0.15, status: 'menunggu', item_name: 'Banner Uji', order_id: 999, no_nota: 'INV-UJI-001', order_qty: 2, printed_qty: 0, customer_name: 'Pelanggan Uji' }],
  runs: [],
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.request.post(`${BASE}/api/auth/login`, { data: { email: 'operator@reffo.id', password: 'operator123' } });
await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

let activeGroups = [];
await page.route('**/api/operator/orders', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ orders: [], materials: [material], offcuts: [] }) }));
await page.route('**/api/operator/available', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [item], materials: [material], offcuts: [] }) }));
await page.route('**/api/operator/groups', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: activeGroups }) }));
await page.route('**/api/materials', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ materials: [material], offcuts: [] }) }));

try {
  await page.goto(`${BASE}/operator`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: /Pilih & Grup/i }).first().click();
  await page.waitForTimeout(500);
  const check = page.locator('.pick-item input[type="checkbox"]').first();
  report(await check.isVisible().catch(() => false), 'item uji tampil di Fase 2');
  await check.check();
  await page.waitForTimeout(500);
  report(await page.getByText(/Rekomendasi Penataan/i).first().isVisible().catch(() => false), 'sketsa rekomendasi penataan tampil setelah item dipilih');
  report(await page.locator('svg.print-layout-svg').first().isVisible().catch(() => false), 'SVG sketsa penataan dirender');
  report(await page.getByText(/Panjang terpakai/i).first().isVisible().catch(() => false), 'ringkasan panjang terpakai tampil');
  report(await page.getByText(/Gap 1 cm/i).first().isVisible().catch(() => false), 'default gap potong 1 cm');
  const gapInput = page.locator('.group-layout-controls input[type="number"]').first();
  await gapInput.fill('0');
  await page.waitForTimeout(500);
  const statsText = await page.locator('.print-layout-stats').first().innerText();
  report(/0\.30 m/.test(statsText), 'mengubah gap potong menghitung ulang panjang terpakai', statsText.replace(/\s+/g, ' ').slice(0, 80));
  await page.screenshot({ path: path.join(OUT, 'print-layout-operator.png'), fullPage: false });

  // Selesai Print: pratinjau snapshot layout di bagian bawah popup
  activeGroups = [groupFixture];
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: /Proses Print/i }).first().click();
  await page.waitForTimeout(500);
  const selesaiBtn = page.getByRole('button', { name: /Selesai Print/i }).first();
  report(await selesaiBtn.isVisible().catch(() => false), 'tombol Selesai Print tersedia pada grup proses');
  await selesaiBtn.click();
  await page.waitForTimeout(500);
  const completeModal = page.locator('.modal-dialog, .modal').filter({ hasText: /Selesai Print/i }).first();
  report(await completeModal.isVisible(), 'modal Selesai Print terbuka');
  report(await completeModal.locator('.print-layout-complete svg.print-layout-svg').isVisible().catch(() => false), 'pratinjau penataan tampil di bagian bawah popup Selesai Print');
  report(/Penataan di atas adalah rekomendasi/i.test(await completeModal.innerText()), 'keterangan snapshot penataan tampil');
  const usedInput = completeModal.locator('input[type="number"]').first();
  report((await usedInput.inputValue()) === '0.61', 'Panjang terpakai otomatis dari layout', await usedInput.inputValue());
  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));

  // Mobile: panel layout tidak menyebabkan overflow horizontal.
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mctx.request.post(`${BASE}/api/auth/login`, { data: { email: 'operator@reffo.id', password: 'operator123' } });
  await mctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
  const mp = await mctx.newPage();
  await mp.route('**/api/operator/orders', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ orders: [], materials: [material], offcuts: [] }) }));
  await mp.route('**/api/operator/available', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [item], materials: [material], offcuts: [] }) }));
  await mp.route('**/api/operator/groups', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [] }) }));
  await mp.route('**/api/materials', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ materials: [material], offcuts: [] }) }));
  await mp.goto(`${BASE}/operator`, { waitUntil: 'networkidle' });
  await mp.waitForTimeout(800);
  await mp.getByRole('button', { name: /Pilih & Grup/i }).first().click();
  await mp.waitForTimeout(400);
  await mp.locator('.pick-item input[type="checkbox"]').first().check();
  await mp.waitForTimeout(500);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  report(!overflow, 'panel sketsa penataan tanpa overflow di mobile 390px');
  await mp.screenshot({ path: path.join(OUT, 'print-layout-operator-mobile.png'), fullPage: false });
  await mctx.close();
} catch (error) {
  report(false, 'alur UI penataan cetak', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[print-layout-ui] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
