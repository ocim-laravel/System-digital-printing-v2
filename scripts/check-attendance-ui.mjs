// Uji UI absensi berbasis lokasi dengan emulasi GPS Playwright.
// Skenario: dalam radius (form tersembunyi), luar radius (wajib bukti), GPS ditolak, izin/sakit/cuti.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
// Lokasi kantor dibaca dari pengaturan (bisa berubah oleh owner), bukan hardcode.
const ownerToken = (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@reffo.id', password: 'owner123' }),
}).then((r) => r.json())).token;
const officeSettings = await fetch(`${BASE}/api/attendance/location-settings`, { headers: { Authorization: `Bearer ${ownerToken}` } }).then((r) => r.json());
const OFFICE = { latitude: Number(officeSettings.office.lat), longitude: Number(officeSettings.office.lng) };
const OUTSIDE = { latitude: OFFICE.latitude - 0.02, longitude: OFFICE.longitude + 0.02 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const loginUser = async (email, password) => (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
}).then((r) => r.json()));
const adminLogin = await loginUser('admin@reffo.id', 'admin123');
const admin = adminLogin.token;
const adminId = adminLogin.user.id;

let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const apiReq = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${admin}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => null);
};

// Reset absensi & sesi admin hari ini via koreksi admin agar skenario dapat diulang.
async function resetAdminToday() {
  const me = await apiReq('GET', '/api/attendance/me');
  await apiReq('POST', '/api/attendance', {
    user_id: adminId, date: me.date, reset_sessions: true, status: 'hadir',
  });
  return me.date;
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function openPage(browser, options) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  await context.addInitScript((token) => window.localStorage.setItem('reffo_token', token), admin);
  const page = await context.newPage();
  await page.goto(`${BASE}/attendance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  return { context, page };
}

const browser = await chromium.launch();

try {
  const today = await resetAdminToday();

  // A. Dalam radius → form keterangan & foto tersembunyi, state machine masuk → pulang
  {
    await resetAdminToday();
    const { context, page } = await openPage(browser, { geolocation: OFFICE, permissions: ['geolocation'] });
    const radar = await page.getByText('Lokasi terbaca').first().isVisible().catch(() => false);
    report(radar, 'GPS terbaca di dalam radius');
    const near = await page.getByText(/m dari /i).first().isVisible().catch(() => false);
    report(near, 'jarak ke kantor tampil', near ? '' : 'teks jarak tidak ditemukan');
    const insideInfo = await page.getByText(/di dalam radius/i).first().isVisible().catch(() => false);
    report(insideInfo, 'info dalam radius tanpa keterangan & foto tampil');
    const noteInputs = await page.locator('input[placeholder*="kunjungan klien"]').count();
    const photoButtons = await page.getByRole('button', { name: /Ambil foto lokasi/i }).count();
    report(noteInputs === 0 && photoButtons === 0, 'field keterangan & foto disembunyikan saat dalam radius');

    const clockIn = page.getByRole('button', { name: /^Clock In$/ }).first();
    const clockOut = page.getByRole('button', { name: /^Clock Out$/ }).first();
    report(await clockIn.isEnabled(), 'tombol Clock In aktif tanpa bukti');
    report(await clockOut.isDisabled(), 'tombol Clock Out nonaktif sebelum Clock In');

    await clockIn.click();
    await page.waitForTimeout(1600);
    report(await page.getByText(/Clock in berhasil/i).first().isVisible().catch(() => false), 'Clock In dalam radius tersimpan');
    report(await clockIn.isDisabled(), 'setelah Clock In: tombol Clock In nonaktif');
    report(await clockOut.isEnabled(), 'setelah Clock In: tombol Clock Out aktif');
    report(await page.getByText(/Masuk \d{2}:\d{2}/).first().isVisible().catch(() => false), 'badge jam masuk tampil');

    await clockOut.click();
    await page.waitForTimeout(1600);
    report(await page.getByText(/Clock out berhasil/i).first().isVisible().catch(() => false), 'Clock Out dalam radius tersimpan');
    report(await clockOut.isDisabled(), 'setelah Clock Out: tombol Clock Out nonaktif');
    report(await page.getByText(/Keluar \d{2}:\d{2}/).first().isVisible().catch(() => false), 'badge jam keluar tampil');
    report(await page.getByText(/Durasi \d+/).first().isVisible().catch(() => false), 'durasi kerja tampil');

    // Sesi kerja ke-2 (dipanggil kembali setelah pulang)
    const newSessionBtn = page.getByRole('button', { name: /Mulai Sesi Baru/i }).first();
    report(await newSessionBtn.isVisible().catch(() => false), 'tombol Mulai Sesi Baru tampil setelah Clock Out');
    await newSessionBtn.click();
    await page.waitForTimeout(1600);
    report(await page.getByText(/Sesi baru dimulai/i).first().isVisible().catch(() => false), 'Mulai Sesi Baru membuka sesi ke-2');
    report(await clockIn.isDisabled() && await clockOut.isEnabled(), 'sesi ke-2 aktif: Clock In nonaktif, Clock Out aktif');
    await clockOut.click();
    await page.waitForTimeout(1600);
    report(await page.getByText(/Sesi 2/i).first().isVisible().catch(() => false), 'daftar Sesi Kerja Hari Ini menampilkan Sesi 2');
    await context.close();
  }

  // B. Luar radius → wajib keterangan + foto
  {
    await resetAdminToday();
    const { context, page } = await openPage(browser, { geolocation: OUTSIDE, permissions: ['geolocation'] });
    const outsideText = await page.getByText(/di luar radius kantor/i).first().isVisible().catch(() => false);
    report(outsideText, 'peringatan luar radius tampil');
    const clockIn = page.getByRole('button', { name: /^Clock In$/ }).first();
    report(await clockIn.isDisabled(), 'Clock In terkunci sebelum bukti lengkap');
    const noteInput = page.locator('input[placeholder*="kunjungan klien"]').first();
    report(await noteInput.isVisible().catch(() => false), 'field keterangan muncul saat luar radius');
    await noteInput.fill('Kunjungan klien di luar kantor');
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'lokasi.png', mimeType: 'image/png', buffer: PNG });
    await page.waitForTimeout(800);
    report(await clockIn.isEnabled(), 'Clock In aktif setelah keterangan + foto');
    await clockIn.click();
    await page.waitForTimeout(1600);
    const toast = await page.getByText(/Clock in berhasil/i).first().isVisible().catch(() => false);
    report(toast, 'absensi luar radius tersimpan');
    await context.close();
  }

  // C. Izin / sakit / cuti multi-hari (lampiran sakit wajib) + batalkan
  {
    await resetAdminToday();
    const { context, page } = await openPage(browser, { geolocation: OFFICE, permissions: ['geolocation'] });
    await page.getByRole('button', { name: /Ajukan Izin \/ Sakit \/ Cuti/i }).first().click();
    await page.waitForTimeout(400);
    const modal = page.locator('.modal-dialog, .modal').filter({ hasText: /Ajukan Izin \/ Sakit \/ Cuti/i }).first();
    report(await modal.isVisible(), 'modal izin/sakit/cuti terbuka');
    await modal.locator('select').first().selectOption('sakit');
    const dates = modal.locator('input[type="date"]');
    await dates.nth(0).fill(addDays(today, 1));
    await dates.nth(1).fill(addDays(today, 2));
    await modal.locator('textarea').first().fill('Demam tinggi, istirahat dua hari');
    await modal.getByRole('button', { name: /Simpan Penandaan/i }).click();
    await page.waitForTimeout(700);
    report(await page.getByText(/Lampiran sakit wajib/i).first().isVisible().catch(() => false), 'sakit tanpa lampiran ditolak di form');
    report(await modal.isVisible(), 'modal tetap terbuka saat lampiran belum diunggah');
    await modal.locator('input[type="file"]').setInputFiles({ name: 'surat-dokter.png', mimeType: 'image/png', buffer: PNG });
    await modal.getByRole('button', { name: /Simpan Penandaan/i }).click();
    await page.waitForTimeout(1300);
    report(await page.getByText(/Sakit disimpan/i).first().isVisible().catch(() => false), 'sakit multi-hari tersimpan');
    const history = page.locator('.table tbody tr', { hasText: /Sakit/i }).first();
    report(await history.isVisible().catch(() => false), 'riwayat menampilkan baris Sakit');
    const cancelBtn = history.getByRole('button', { name: /Batalkan/i }).first();
    if (await cancelBtn.isVisible().catch(() => false)) {
      await cancelBtn.click();
      await page.waitForTimeout(1100);
      report(await page.getByText(/Penandaan dibatalkan/i).first().isVisible().catch(() => false), 'staf dapat membatalkan penandaan');
    } else {
      report(false, 'tombol Batalkan tampil pada penandaan mendatang');
    }
    await context.close();
  }

  // D. Izin lokasi ditolak → form bukti tampil & tombol terkunci
  {
    await resetAdminToday();
    const { context, page } = await openPage(browser, {});
    const denied = await page.getByText(/Izin lokasi ditolak|Lokasi tidak dapat dibaca|Waktu membaca GPS habis/i).first().isVisible().catch(() => false);
    report(denied, 'pesan jelas saat GPS tidak tersedia');
    const clockIn = page.getByRole('button', { name: /^Clock In$/ }).first();
    report(await clockIn.isDisabled(), 'Clock In terkunci (wajib bukti) saat GPS gagal');
    report(await page.locator('input[placeholder*="kunjungan klien"]').first().isVisible().catch(() => false), 'field keterangan muncul saat GPS gagal');
    const body = (await page.locator('body').innerText()).trim();
    report(body.length > 40, 'halaman tidak blank saat GPS gagal');
    await context.close();
  }
} catch (error) {
  report(false, 'alur UI absensi', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[attendance-ui] ${failed ? 'ada masalah' : 'semua skenario berfungsi'}`);
process.exit(failed ? 1 : 0);
