// Uji UI Paket P (Pusat Kendali Admin), Q (Kasir & Piutang), R (Audit absensi & kalender libur), S (WA massal & laporan).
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

// Pastikan chat pelanggan contoh tersedia & hari libur uji bersih.
const chatRes = await fetch(`${BASE}/api/wa/chats/start`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ customer_id: 1 }),
}).then((r) => r.json()).catch(() => null);
const chatId = chatRes?.chat?.id || '';
const now = new Date();
const targetHolidayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-28`;
const yearMonthKey = targetHolidayDate.slice(0, 7);
const oldHolidays = await fetch(`${BASE}/api/attendance/holidays?year=${yearMonthKey.slice(0, 4)}&month=${yearMonthKey.slice(5, 7)}`, {
  headers: { Authorization: `Bearer ${token}` },
}).then((r) => r.json()).catch(() => ({ holidays: [] }));
for (const h of oldHolidays.holidays || []) {
  if (String(h.date).slice(0, 10) === targetHolidayDate) {
    await fetch(`${BASE}/api/attendance/holidays/${h.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
await ctx.request.post(`${BASE}/api/auth/login`, { data: { email: 'admin@reffo.id', password: 'admin123' } });
await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());

try {
  // P — Pusat Kendali Admin
  await page.goto(`${BASE}/command-center`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  let text = await page.locator('body').innerText();
  report(/Pusat Kendali Admin/i.test(text), 'halaman Pusat Kendali Admin terbuka');
  report(/Lewat deadline/i.test(text) && /Piutang berjalan/i.test(text) && /Sedang kerja/i.test(text), 'kartu ringkasan pusat kendali tampil');
  report(/Penugasan & Antrean Produksi/i.test(text), 'seksi penugasan produksi tampil');
  const assignRows = await page.locator('.cc-assignment-table tbody tr').count();
  report(assignRows > 0, 'tabel penugasan berisi order aktif', `${assignRows} baris`);
  report(/Beban|order/i.test(text) && (/Desainer/i.test(text) || /Operator Cetak/i.test(text)), 'ringkasan beban kerja divisi tampil');
  const overdueCard = await page.locator('button.cc-stat', { hasText: /Lewat deadline/i }).first().isVisible().catch(() => false);
  report(overdueCard, 'kartu ringkasan dapat diklik (tombol)');

  // Q — Kasir & Piutang
  await page.goto(`${BASE}/cashier`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  text = await page.locator('body').innerText();
  report(/Kasir & Piutang/i.test(text), 'halaman Kasir & Piutang terbuka');
  report(/Closing Kas Harian/i.test(text) && /Kas aktual di laci/i.test(text), 'form closing kas harian tampil');
  report(/Daftar Piutang/i.test(text) && /Pembayaran Hari Ini/i.test(text), 'tabel pembayaran & piutang tampil');
  const verifyBtn = page.getByRole('button', { name: /Verifikasi|Batalkan/i }).first();
  const hasPayment = await verifyBtn.isVisible().catch(() => false);
  if (hasPayment) {
    report(await page.getByRole('button', { name: /Kwitansi/i }).first().isVisible().catch(() => false), 'tombol kwitansi tersedia pada pembayaran');
    const dlPromise = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
    await page.getByRole('button', { name: /Kwitansi/i }).first().click();
    const dl = await dlPromise;
    report(Boolean(dl && /^kwitansi-.*\.pdf$/i.test(dl.suggestedFilename())), 'kwitansi PDF terunduh dari UI', dl?.suggestedFilename() || 'tidak ada unduhan');
  } else {
    report(true, 'belum ada pembayaran hari ini untuk uji tombol kwitansi (dilewati)');
  }

  // R — Audit absensi & kalender hari libur
  await page.goto(`${BASE}/attendance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  text = await page.locator('body').innerText();
  report(/Kalender Cuti & Hari Libur/i.test(text), 'kalender cuti & hari libur tampil');
  report(/Audit & Koreksi Sesi Absensi/i.test(text), 'seksi audit & koreksi sesi tampil');
  const calSection = page.locator('section.card', { hasText: /Kalender Cuti & Hari Libur/i }).first();
  const holidayName = 'Uji Libur UI ' + Date.now().toString().slice(-4);
  const dayInput = calSection.locator('input[type="date"]').first();
  await dayInput.fill(targetHolidayDate);
  await calSection.locator('input[placeholder*="Hari Raya"]').fill(holidayName);
  await calSection.getByRole('button', { name: /Tambah Hari Libur/i }).click();
  await page.waitForTimeout(1200);
  const holidayVisible = await calSection.getByText(new RegExp(holidayName)).first().isVisible().catch(() => false);
  report(holidayVisible, 'hari libur dapat ditambahkan lewat kalender');
  if (holidayVisible) {
    await calSection.getByRole('button', { name: /Hapus/i }).first().click();
    await page.waitForTimeout(1000);
    report(!(await calSection.getByText(new RegExp(holidayName)).first().isVisible().catch(() => false)), 'hari libur dapat dihapus dari kalender');
  }
  const koreksiBtn = page.getByRole('button', { name: /^Koreksi$/ }).first();
  if (await koreksiBtn.isVisible().catch(() => false)) {
    await koreksiBtn.click();
    await page.waitForTimeout(400);
    const modal = page.locator('.modal-dialog, .modal').filter({ hasText: /Koreksi Sesi Absensi/i }).first();
    report(await modal.isVisible(), 'modal koreksi sesi absensi terbuka');
    await modal.locator('textarea').first().fill('Uji UI koreksi sesi');
    await modal.getByRole('button', { name: /Simpan Koreksi/i }).click();
    await page.waitForTimeout(1200);
    report(await page.getByText(/Sesi absensi dikoreksi/i).first().isVisible().catch(() => false), 'koreksi sesi tersimpan dari UI');
  } else {
    report(true, 'tidak ada sesi flagged untuk uji koreksi (dilewati)');
  }

  // S — WhatsApp massal, laporan, auto-reply, template live chat
  await page.goto(`${BASE}/whatsapp${chatId ? `?chat=${chatId}` : ''}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const tplSelect = page.locator('select[aria-label="Pilih template pesan"]').first();
  const hasTplSelect = await tplSelect.isVisible().catch(() => false);
  if (hasTplSelect) {
    const options = await tplSelect.locator('option').count();
    report(options > 1, 'pilihan template tampil di live chat', `${options - 1} template`);
    await tplSelect.selectOption({ index: 1 });
    await page.waitForTimeout(1200);
    const replyVal = await page.locator('.wa-composer textarea').first().inputValue();
    report(replyVal.trim().length > 10, 'template live chat mengisi kotak balasan', `${replyVal.length} karakter`);
  } else {
    report(false, 'pilihan template tampil di live chat');
  }
  await page.getByRole('button', { name: /Kirim Massal & Laporan/i }).first().click();
  await page.waitForTimeout(1200);
  text = await page.locator('body').innerText();
  report(/Kirim WhatsApp Massal/i.test(text), 'tab Kirim Massal & Laporan terbuka');
  report(/Balasan Otomatis/i.test(text) && /Aktifkan balasan otomatis/i.test(text), 'pengaturan balasan otomatis tampil');
  report(/Laporan Pengiriman WhatsApp/i.test(text) && /Total pesan/i.test(text), 'laporan pengiriman WhatsApp tampil');
  report(/Filter status order/i.test(text) && /Jadwal kirim/i.test(text), 'filter target & jadwal kirim tampil');

  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'alur UI Paket P-Q-R-S', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[pqrs-ui] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
