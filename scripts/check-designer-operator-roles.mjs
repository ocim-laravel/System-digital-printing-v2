// Uji peran desainer & operator cetak: sanitasi API + tampilan UI di desktop/tablet/mobile.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/role-audit');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const loginRaw = async (email, password) => (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
}).then((r) => r.json()));
const apiReq = async (token, method, p, body) => {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* bukan json */ }
  return { status: res.status, data: json };
};

const designer = await loginRaw('designer@reffo.id', 'designer123');
const operator = await loginRaw('operator@reffo.id', 'operator123');
const admin = await loginRaw('admin@reffo.id', 'admin123');
const forbidden = ['approval_token', 'customer_token', 'verify_token', 'nota_token', 'payments', 'qrcodes', 'links',
  'subtotal', 'discount', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status',
  'customer_phone', 'customer_email', 'customer_address', 'customer_category'];

try {
  // ── API ──────────────────────────────────────────────────────────────────
  const orders = (await apiReq(admin.token, 'GET', '/api/orders?limit=20')).data?.orders || [];
  const targetId = orders.find((o) => o.status !== 'dibatalkan')?.id || 1;

  const adminDetail = await apiReq(admin.token, 'GET', `/api/orders/${targetId}`);
  report(Boolean(adminDetail.data?.order?.approval_token) && adminDetail.data?.order?.total !== undefined, 'admin tetap menerima token & total');

  const desDetail = await apiReq(designer.token, 'GET', `/api/orders/${targetId}`);
  const desLeak = forbidden.filter((f) => desDetail.data?.order && desDetail.data.order[f] !== undefined);
  report(desDetail.status === 200 && desLeak.length === 0, 'detail order desainer tanpa token/field keuangan', desLeak.join(',') || '-');

  const opDetail = await apiReq(operator.token, 'GET', `/api/operator/orders/${targetId}`);
  const opLeak = forbidden.filter((f) => opDetail.data?.order && opDetail.data.order[f] !== undefined);
  report(opDetail.status === 200 && opLeak.length === 0, 'detail order operator tanpa token/field keuangan', opLeak.join(',') || '-');
  report(opDetail.data?.order?.design_brief === undefined && opDetail.data?.order?.revisions === undefined, 'operator tanpa brief & revisi desain');

  const desList = await apiReq(designer.token, 'GET', '/api/orders?limit=100');
  report(!(desList.data?.orders || []).some((o) => ['approval_token', 'nota_token', 'verify_token', 'total', 'paid', 'payment_status', 'customer_phone'].some((f) => o[f] !== undefined)), 'daftar order desainer tanpa token/finance');

  const designQueue = await apiReq(designer.token, 'GET', '/api/design/queue');
  report(designQueue.status === 200 && !(designQueue.data?.orders || []).some((o) => forbidden.some((f) => o[f] !== undefined)), 'antrean desain tanpa token/finance');

  const opOrders = await apiReq(operator.token, 'GET', '/api/operator/orders');
  report(opOrders.status === 200 && Array.isArray(opOrders.data?.orders), 'operator dapat membaca daftar order produksi', `${opOrders.data?.orders?.length} order`);
  const opMaterials = await apiReq(operator.token, 'GET', '/api/materials');
  report(opMaterials.status === 200, 'operator tetap dapat membaca bahan produksi');
  report((opMaterials.data?.materials || []).every((m) => m.price_per_m === undefined), 'operator tidak menerima harga bahan (price_per_m)');
  const opOrdersData = await apiReq(operator.token, 'GET', '/api/operator/orders');
  report((opOrdersData.data?.materials || []).every((m) => m.price_per_m === undefined), 'payload operator/orders tanpa harga bahan');
  const adv = await loginRaw('advertising@reffo.id', 'advertising123');
  const advPublic = await apiReq(adv.token, 'GET', '/api/public/settings');
  const advSettings = await apiReq(adv.token, 'GET', '/api/settings');
  report(advPublic.status === 200 && advSettings.status === 403, 'advertising memakai /api/public/settings (bukan /api/settings)', `${advPublic.status}/${advSettings.status}`);

  const approvalUrl = encodeURIComponent(`${BASE}/acc/${adminDetail.data?.order?.approval_token}`);
  const desScan = await apiReq(designer.token, 'GET', `/api/orders/scan?code=${approvalUrl}`);
  const opScan = await apiReq(operator.token, 'GET', `/api/orders/scan?code=${approvalUrl}`);
  const adminScan = await apiReq(admin.token, 'GET', `/api/orders/scan?code=${approvalUrl}`);
  report(desScan.status === 403 && opScan.status === 403 && adminScan.status === 200, 'scan QR ACC: desainer/operator 403, admin 200', `${desScan.status}/${opScan.status}/${adminScan.status}`);

  const customerUrl = encodeURIComponent(`${BASE}/self/c/demo-cust-maju`);
  const desCustScan = await apiReq(designer.token, 'GET', `/api/orders/scan?code=${customerUrl}`);
  report(desCustScan.status === 403, 'scan QR portal pelanggan ditolak untuk desainer (403)', `status=${desCustScan.status}`);

  const orderUrl = encodeURIComponent(`${BASE}/orders/${targetId}`);
  const desOrderScan = await apiReq(designer.token, 'GET', `/api/orders/scan?code=${orderUrl}`);
  report(desOrderScan.status === 200 && !(desOrderScan.data?.orders || []).some((o) => forbidden.some((f) => o[f] !== undefined)), 'scan URL order oleh desainer tetap aman');

  const forbiddenChecks = [
    ['desainer buka pelanggan', designer.token, 'GET', '/api/customers', 403],
    ['operator buka payroll', operator.token, 'GET', '/api/payrolls', 403],
    ['desainer buka laporan', designer.token, 'GET', '/api/reports/summary?from=2026-01-01&to=2026-12-31', 403],
    ['desainer buka pusat kendali', designer.token, 'GET', '/api/admin/command-center', 403],
    ['operator buka antrean desain', operator.token, 'GET', '/api/design/queue', 403],
    ['desainer buka antrean operator', designer.token, 'GET', '/api/operator/orders', 403],
    ['desainer ubah penugasan', designer.token, 'PUT', '/api/orders/1/assignment', 403],
    ['desainer buka pengguna', designer.token, 'GET', '/api/users', 403],
    ['operator buka pengguna', operator.token, 'GET', '/api/users', 403],
    ['desainer buka pengaturan', designer.token, 'GET', '/api/settings', 403],
    ['operator buka pengaturan', operator.token, 'GET', '/api/settings', 403],
    ['desainer buka produk', designer.token, 'GET', '/api/products', 403],
    ['desainer buka finishing', designer.token, 'GET', '/api/finishings', 403],
    ['desainer buka bahan', designer.token, 'GET', '/api/materials', 403],
    ['operator buka produk', operator.token, 'GET', '/api/products', 403],
    ['operator kirim upload umum', operator.token, 'POST', '/api/upload', 403],
  ];
  for (const [label, token, method, p, expected] of forbiddenChecks) {
    const res = await apiReq(token, method, p, method === 'PUT' ? { priority: 'normal' } : undefined);
    report(res.status === expected, label, `status=${res.status}`);
  }

  // ── UI per peran (desktop/tablet/mobile) ────────────────────────────────
  const browser = await chromium.launch();
  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'tablet', width: 820, height: 1180 },
    { name: 'mobile', width: 390, height: 844 },
  ];
  const openCtx = async (creds, vp) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.name === 'mobile', hasTouch: vp.name !== 'desktop' });
    await ctx.request.post(`${BASE}/api/auth/login`, { data: { email: creds.email, password: creds.password } });
    await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), creds.token);
    return ctx;
  };
  const resDes = [await loginRaw('designer@reffo.id', 'designer123')];
  const desCreds = { email: 'designer@reffo.id', password: 'designer123', token: resDes[0].token };
  const opCreds = { email: 'operator@reffo.id', password: 'operator123', token: operator.token };

  const errors = [];
  for (const vp of viewports) {
    // Desainer
    {
      const ctx = await openCtx(desCreds, vp);
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(`[${vp.name}/designer] ${m.text()}`); });
      page.on('pageerror', (e) => errors.push(`[${vp.name}/designer] ${e.message}`));
      await page.goto(`${BASE}/design`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const text = await page.locator('body').innerText();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      const accBtn = await page.getByRole('button', { name: /Setujui Desain|Minta Revisi/i }).count();
      await page.screenshot({ path: path.join(OUT, `designer-design-${vp.name}.png`), fullPage: false });
      if (vp.name === 'desktop') {
        report(/Workspace Desain/i.test(text), 'UI desainer: halaman Workspace Desain terbuka');
        report(accBtn === 0, 'UI desainer: tombol ACC/Revisi admin tidak tampil');
        report(/Kehadiran Divisi/i.test(text), 'UI desainer: panel Kehadiran Divisi tampil');
      }
      report(!overflow, `UI desainer /design tanpa overflow (${vp.name})`);
      await page.goto(`${BASE}/billing`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const billingBlocked = !/Tagihan & Nota/i.test(await page.locator('body').innerText());
      report(billingBlocked, `UI desainer dialihkan dari /billing (${vp.name})`);
      await ctx.close();
    }
    // Operator
    {
      const ctx = await openCtx(opCreds, vp);
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(`[${vp.name}/operator] ${m.text()}`); });
      page.on('pageerror', (e) => errors.push(`[${vp.name}/operator] ${e.message}`));
      await page.goto(`${BASE}/operator`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const text = await page.locator('body').innerText();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      await page.screenshot({ path: path.join(OUT, `operator-operator-${vp.name}.png`), fullPage: false });
      if (vp.name === 'desktop') {
        report(/Operator Cetak/i.test(text), 'UI operator: halaman Operator Cetak terbuka');
        report(/Terima Order/i.test(text) && /Proses Print/i.test(text), 'UI operator: fase produksi tampil');
        report(/Kehadiran Divisi/i.test(text), 'UI operator: panel Kehadiran Divisi tampil');
        // Alur stok: Stok Bahan operator bisa restock (bukan tambah master) & koreksi stok bisa dibuka.
        const stockPage = await ctx.newPage();
        await stockPage.goto(`${BASE}/stock`, { waitUntil: 'networkidle' });
        await stockPage.waitForTimeout(1000);
        const stockText = await stockPage.locator('body').innerText();
        const restockBtn = stockPage.getByRole('button', { name: /^Restock$/i }).first();
        report(/Stok Bahan/i.test(stockText) && /menambah stok roll/i.test(stockText), 'UI operator: halaman Stok Bahan memberi petunjuk restock');
        report(await restockBtn.isVisible().catch(() => false), 'UI operator: tombol Restock tampil di Stok Bahan');
        report(!/Tambah Bahan/i.test(stockText), 'UI operator: tombol Tambah Bahan (master) tidak tampil');
        if (await restockBtn.isVisible().catch(() => false)) {
          await restockBtn.click();
          await stockPage.waitForTimeout(400);
          report(await stockPage.locator('.modal-dialog, .modal').filter({ hasText: /Tambah Stok/i }).first().isVisible().catch(() => false), 'UI operator: modal Tambah Stok terbuka');
          await stockPage.keyboard.press('Escape');
        }
        // Modal Koreksi Stok di Operator Cetak: validasi input kosong.
        await page.getByRole('button', { name: /Proses Print/i }).first().click();
        await page.waitForTimeout(500);
        const koreksiBtn = page.getByRole('button', { name: /Koreksi Stok/i }).first();
        if (await koreksiBtn.isVisible().catch(() => false)) {
          await koreksiBtn.click();
          await page.waitForTimeout(400);
          const kModal = page.locator('.modal-dialog, .modal').filter({ hasText: /Koreksi Stok Bahan/i }).first();
          report(await kModal.isVisible(), 'UI operator: modal Koreksi Stok Bahan terbuka');
          const remInput = kModal.locator('input[type="number"]').first();
          await remInput.fill('');
          await kModal.getByRole('button', { name: /Simpan Stok/i }).click();
          await page.waitForTimeout(500);
          report(await page.getByText(/Sisa panjang aktual tidak valid/i).first().isVisible().catch(() => false), 'validasi sisa kosong ditolak (tidak menghapus stok)');
          report(/Catatan koreksi/i.test(await kModal.innerText()), 'field catatan koreksi tersedia');
          await kModal.getByRole('button', { name: /Batal/i }).first().click();
        } else {
          report(true, 'tombol Koreksi Stok tidak tampil karena tidak ada grup proses (dilewati)');
        }
        await stockPage.close();
      }
      report(!overflow, `UI operator /operator tanpa overflow (${vp.name})`);
      await page.goto(`${BASE}/design`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const designBlocked = !/Workspace Desain/i.test(await page.locator('body').innerText());
      report(designBlocked, `UI operator dialihkan dari /design (${vp.name})`);
      await ctx.close();
    }
  }
  await browser.close();
  report(errors.length === 0, 'konsol bersih pada semua halaman role', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'audit role desainer/operator', error.message.split('\n')[0]);
}

console.log(`\n[designer-operator-roles] ${failed ? 'ada masalah' : 'semua sesuai'}`);
process.exit(failed ? 1 : 0);
