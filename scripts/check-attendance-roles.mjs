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
    const text = await page.locator('body').innerText();
    report(/Lokasi & Radius Kantor/i.test(text), 'owner dapat membuka pengaturan lokasi');
    report(/Aturan Lembur & Uang Makan/i.test(text), 'owner melihat pengaturan lembur & uang makan');
    const saveBtn = page.getByRole('button', { name: /Simpan Pengaturan/i }).first();
    report(await saveBtn.isEnabled(), 'tombol simpan pengaturan aktif');
    await ctx.close();
  }

  // Payroll: tombol Hitung dari Absensi menampilkan pratinjau.
  {
    const { ctx, page } = await visit(await login('admin@reffo.id', 'admin123'), '/payroll');
    await page.getByRole('button', { name: /Buat Payroll/i }).first().click();
    await page.waitForTimeout(500);
    const modal = page.locator('.modal-dialog, .modal').filter({ hasText: /Buat Payroll/i }).first();
    const calcBtn = modal.getByRole('button', { name: /Hitung dari Absensi/i }).first();
    report(await calcBtn.isVisible().catch(() => false), 'tombol Hitung dari Absensi tampil di modal payroll');
    await calcBtn.click();
    await page.waitForTimeout(900);
    const modalText = await modal.innerText().catch(() => '');
    report(/Pratinjau absensi|Nominal belum diatur/i.test(modalText), 'pratinjau payroll dari absensi tampil');
    await ctx.close();
  }

  // Admin tidak boleh membuka halaman pengaturan (redirect ke dashboard).
  {
    const { ctx, page } = await visit(await login('admin@reffo.id', 'admin123'), '/attendance/settings');
    const text = await page.locator('body').innerText();
    report(!/Lokasi & Radius Kantor/i.test(text), 'admin dialihkan dari halaman pengaturan lokasi');
    await ctx.close();
  }

  // Admin: tidak melihat tombol Lokasi Kantor; tombol izin/sakit/cuti tersedia.
  {
    const { ctx, text } = await visit(await login('admin@reffo.id', 'admin123'));
    report(/Ajukan Izin \/ Sakit \/ Cuti/i.test(text), 'admin melihat tombol izin/sakit/cuti');
    report(!/Lokasi Kantor/i.test(text), 'admin tidak melihat tombol pengaturan lokasi (hanya owner/super admin)');
    await ctx.close();
  }

  // Operator, finishing, advertising: kartu absensi pribadi + tombol izin/sakit/cuti.
  for (const [email, password, label] of [
    ['operator@reffo.id', 'operator123', 'operator cetak'],
    ['finishing@reffo.id', 'finishing123', 'finishing'],
    ['advertising@reffo.id', 'advertising123', 'advertising'],
  ]) {
    const { ctx, text } = await visit(await login(email, password));
    report(/Absensi Saya/i.test(text) && /Ajukan Izin \/ Sakit \/ Cuti/i.test(text), `${label} melihat kartu absensi + izin/sakit/cuti`);
    await ctx.close();
  }

  // Panel Kehadiran Divisi di halaman workspace masing-masing divisi.
  {
    const { ctx, page } = await visit(await login('designer@reffo.id', 'designer123'), '/design');
    const text = await page.locator('body').innerText();
    report(/Kehadiran Divisi/i.test(text), 'desainer melihat panel Kehadiran Divisi di halaman Desain');
    await ctx.close();
  }
  {
    const { ctx, page } = await visit(await login('operator@reffo.id', 'operator123'), '/operator');
    const text = await page.locator('body').innerText();
    report(/Kehadiran Divisi/i.test(text), 'operator melihat panel Kehadiran Divisi di halaman Operator');
    await ctx.close();
  }
  {
    const { ctx, page } = await visit(await login('finishing@reffo.id', 'finishing123'), '/finishing');
    const text = await page.locator('body').innerText();
    report(/Kehadiran Divisi/i.test(text), 'finishing melihat panel Kehadiran Divisi di halaman Finishing');
    await ctx.close();
  }
  {
    const { ctx, page } = await visit(await login('advertising@reffo.id', 'advertising123'), '/advertising');
    const text = await page.locator('body').innerText();
    report(/Kehadiran Divisi/i.test(text), 'advertising melihat panel Kehadiran Divisi di halaman Advertising');
    await ctx.close();
  }
} catch (error) {
  report(false, 'cek role absensi', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[attendance-role] ${failed ? 'ada masalah' : 'semua role sesuai'}`);
process.exit(failed ? 1 : 0);
