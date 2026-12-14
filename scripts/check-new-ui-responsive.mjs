// Audit UI baru (paket J/K/L) di desktop, tablet, mobile dengan state aktif.
// Fokus: filter laporan terpilih, bilah pilih nota + tombol Nota Gabungan, peringatan lintas pelanggan.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/new-ui');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'mobile', width: 390, height: 844 },
];

const token = (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@reffo.id', password: 'owner123' }),
}).then((r) => r.json())).token;
const customers = (await fetch(`${BASE}/api/customers`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())).customers || [];
const orders = (await fetch(`${BASE}/api/orders?limit=100`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())).orders || [];
const active = orders.filter((o) => o.status !== 'dibatalkan');
const byCustomer = new Map();
for (const o of active) {
  const list = byCustomer.get(Number(o.customer_id)) || [];
  list.push(o);
  byCustomer.set(Number(o.customer_id), list);
}
const pair = [...byCustomer.values()].find((list) => list.length >= 2);
const cross = active.find((o) => Number(o.customer_id) !== Number(pair[0].customer_id));

const findings = [];
const browser = await chromium.launch();

const measure = (page) => page.evaluate(() => {
  const vw = window.innerWidth;
  const overflow = document.documentElement.scrollWidth > vw + 2;
  const clipped = [];
  document.querySelectorAll('.bulk-bar *, .report-customer-filter *, .report-filter-note *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (r.right > vw + 2 || r.left < -2) {
      clipped.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 40), left: Math.round(r.left), right: Math.round(r.right), vw });
    }
  });
  return { overflow, scrollWidth: document.documentElement.scrollWidth, vw, clipped };
});

const tapCheck = (page, selectors) => page.evaluate((sels) => {
  const out = [];
  for (const sel of sels) {
    document.querySelectorAll(sel).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (r.height < 32 || r.width < 28) out.push({ sel, cls: String(el.className || '').slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
    });
  }
  return out;
}, selectors);

try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.name === 'mobile', hasTouch: vp.name !== 'desktop' });
    await ctx.addInitScript((t) => window.localStorage.setItem('reffo_token', t), token);
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    // ── Laporan: filter pelanggan aktif ──────────────────────────────────
    await page.goto(`${BASE}/reports`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.getByLabel('Filter pelanggan').first().selectOption(String(customers[0].id));
    await page.waitForTimeout(1400);
    const rMeasure = await measure(page);
    await page.screenshot({ path: path.join(OUT, `${vp.name}-reports-filter.png`), fullPage: false });
    if (rMeasure.overflow) findings.push({ vp: vp.name, page: '/reports (filter aktif)', type: 'overflow', detail: `${rMeasure.scrollWidth}px > ${rMeasure.vw}px` });
    if (rMeasure.clipped.length) findings.push({ vp: vp.name, page: '/reports (filter aktif)', type: 'clipped', detail: JSON.stringify(rMeasure.clipped.slice(0, 3)) });
    if (vp.name !== 'desktop') {
      const taps = await tapCheck(page, ['.report-customer-filter input', '.report-customer-filter select', '.report-customer-filter button']);
      if (taps.length) findings.push({ vp: vp.name, page: '/reports (filter aktif)', type: 'tap-target', detail: JSON.stringify(taps.slice(0, 4)) });
    }
    if (errors.length) findings.push({ vp: vp.name, page: '/reports', type: 'console', detail: errors.slice(0, 2).join(' | ') });

    // ── Tagihan: pilih 2 nota (campur bila ada) + Nota Gabungan ───────────
    const page2 = await ctx.newPage();
    const errors2 = [];
    page2.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors2.push(m.text()); });
    page2.on('pageerror', (e) => errors2.push(e.message));
    await page2.goto(`${BASE}/billing`, { waitUntil: 'networkidle' });
    await page2.waitForTimeout(1200);
    const tick = async (noNota) => {
      const row = page2.locator('tbody tr', { hasText: noNota }).first();
      await row.locator('.check-toggle').first().click();
      await page2.waitForTimeout(150);
    };
    await tick(pair[0].no_nota);
    await tick(pair[1].no_nota);
    const bMeasure = await measure(page2);
    await page2.screenshot({ path: path.join(OUT, `${vp.name}-billing-combined.png`), fullPage: false });
    if (bMeasure.overflow) findings.push({ vp: vp.name, page: '/billing (2 nota dipilih)', type: 'overflow', detail: `${bMeasure.scrollWidth}px > ${bMeasure.vw}px` });
    if (bMeasure.clipped.length) findings.push({ vp: vp.name, page: '/billing (2 nota dipilih)', type: 'clipped', detail: JSON.stringify(bMeasure.clipped.slice(0, 3)) });
    if (vp.name !== 'desktop') {
      const taps = await tapCheck(page2, ['.bulk-bar button', '.bulk-bar .btn']);
      if (taps.length) findings.push({ vp: vp.name, page: '/billing (2 nota dipilih)', type: 'tap-target', detail: JSON.stringify(taps.slice(0, 4)) });
    }

    // Peringatan lintas pelanggan (bila data tersedia)
    if (cross) {
      await page2.getByRole('button', { name: /Bersihkan/i }).first().click();
      await page2.waitForTimeout(250);
      await tick(pair[0].no_nota);
      await tick(cross.no_nota);
      const wMeasure = await measure(page2);
      const warning = await page2.getByText(/Nota gabungan butuh 1 pelanggan yang sama/i).first().isVisible().catch(() => false);
      await page2.screenshot({ path: path.join(OUT, `${vp.name}-billing-cross-customer.png`), fullPage: false });
      if (!warning) findings.push({ vp: vp.name, page: '/billing (lintas pelanggan)', type: 'missing', detail: 'peringatan tidak tampil' });
      if (wMeasure.overflow) findings.push({ vp: vp.name, page: '/billing (lintas pelanggan)', type: 'overflow', detail: `${wMeasure.scrollWidth}px > ${wMeasure.vw}px` });
    }
    if (errors2.length) findings.push({ vp: vp.name, page: '/billing', type: 'console', detail: errors2.slice(0, 2).join(' | ') });

    await page.close();
    await page2.close();
    await ctx.close();
    console.log(`[${vp.name}] laporan & tagihan selesai diperiksa`);
  }
} catch (error) {
  findings.push({ vp: 'all', page: 'skrip', type: 'error', detail: error.message.split('\n')[0] });
} finally {
  await browser.close();
}

console.log('\n=== TEMUAN UI BARU ===');
if (!findings.length) console.log('tidak ada temuan');
for (const f of findings) console.log(`- [${f.vp}] ${f.page} :: ${f.type} :: ${f.detail}`);
fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify(findings, null, 2), 'utf8');
console.log(`\nscreenshot: ${path.relative(process.cwd(), OUT)}`);
