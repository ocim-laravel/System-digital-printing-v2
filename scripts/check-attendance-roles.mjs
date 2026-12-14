// Cek tampilan absensi per role: desainer hanya melihat kartu pribadi, owner melihat tombol pengaturan.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const login = async (email, password) => (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
}).then((r) => r.json())).token;

const browser = await chromium.launch();

async function visit(token, path = '/attendance') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const text = await page.locator('body').innerText();
  return { ctx, page, text };
}

try {
  // Desainer: kartu absensi pribadi, tanpa tabel admin.
  {
    const { ctx, text } = await visit(await login('designer@reffo.id', 'designer123'));
    report(/Absensi Saya/i.test(text), 'desainer melihat kartu absensi pribadi');
    report(!/Hadir hari ini/i.test(text), 'desainer tidak melihat statistik admin');
    report(/Rekap Bulan Ini/i.test(text), 'desainer melihat rekap bulanan pribadi');
    await ctx.close();
  }

  // Owner: tombol pengaturan lokasi + tabel admin.
  {
    const { ctx, text } = await visit(await login('owner@reffo.id', 'owner123'));
    report(/Lokasi Kantor/i.test(text), 'owner melihat tombol pengaturan lokasi');
    report(/Hadir hari ini/i.test(text), 'owner melihat statistik kehadiran');
    await ctx.close();
  }

  // Owner membuka halaman pengaturan.
  {
    const { ctx, page } = await visit(await login('owner@reffo.id', 'owner123'), '/attendance/settings');
    report(/Lokasi & Radius Kantor/i.test(await page.locator('body').innerText()), 'owner dapat membuka pengaturan lokasi');
    const saveBtn = page.getByRole('button', { name: /Simpan Pengaturan/i }).first();
    report(await saveBtn.isEnabled(), 'tombol simpan pengaturan aktif');
    await ctx.close();
  }

  // Admin tidak boleh membuka halaman pengaturan (redirect ke dashboard).
  {
    const { ctx, page } = await visit(await login('admin@reffo.id', 'admin123'), '/attendance/settings');
    const text = await page.locator('body').innerText();
    report(!/Lokasi & Radius Kantor/i.test(text), 'admin dialihkan dari halaman pengaturan lokasi');
    await ctx.close();
  }
} catch (error) {
  report(false, 'cek role absensi', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[attendance-role] ${failed ? 'ada masalah' : 'semua role sesuai'}`);
process.exit(failed ? 1 : 0);
