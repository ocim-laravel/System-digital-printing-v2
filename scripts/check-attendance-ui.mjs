// Uji UI absensi berbasis lokasi dengan emulasi GPS Playwright.
// Skenario: dalam radius, luar radius (wajib bukti), dan izin lokasi ditolak.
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

const login = async (email, password) => {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`login ${email} gagal: ${res.status}`);
  return (await res.json()).token;
};
const admin = await login('admin@reffo.id', 'admin123');

let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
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
  // A. Dalam radius
  {
    const { context, page } = await openPage(browser, { geolocation: OFFICE, permissions: ['geolocation'] });
    const radar = await page.getByText('Lokasi terbaca').first().isVisible().catch(() => false);
    report(radar, 'GPS terbaca di dalam radius');
    const near = await page.getByText(/m dari /i).first().isVisible().catch(() => false);
    report(near, 'jarak ke kantor tampil', near ? '' : 'teks jarak tidak ditemukan');
    const clockIn = page.getByRole('button', { name: 'Clock In' }).first();
    report(await clockIn.isEnabled(), 'tombol Clock In aktif tanpa bukti');
    await context.close();
  }

  // B. Luar radius → wajib keterangan + foto
  {
    const { context, page } = await openPage(browser, { geolocation: OUTSIDE, permissions: ['geolocation'] });
    const outsideText = await page.getByText(/di luar radius kantor/i).first().isVisible().catch(() => false);
    report(outsideText, 'peringatan luar radius tampil');
    const clockIn = page.getByRole('button', { name: 'Clock In' }).first();
    report(await clockIn.isDisabled(), 'Clock In terkunci sebelum bukti lengkap');
    await page.locator('input[placeholder*="kunjungan klien"]').first().fill('Kunjungan klien di luar kantor');
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'lokasi.png', mimeType: 'image/png', buffer: PNG });
    await page.waitForTimeout(800);
    report(await clockIn.isEnabled(), 'Clock In aktif setelah keterangan + foto');
    await clockIn.click();
    await page.waitForTimeout(1500);
    const toast = await page.getByText(/Clock in berhasil/i).first().isVisible().catch(() => false);
    report(toast, 'absensi luar radius tersimpan');
    await context.close();
  }

  // C. Izin lokasi ditolak
  {
    const { context, page } = await openPage(browser, {});
    const denied = await page.getByText(/Izin lokasi ditolak|Lokasi tidak dapat dibaca|Waktu membaca GPS habis/i).first().isVisible().catch(() => false);
    report(denied, 'pesan jelas saat GPS tidak tersedia');
    const clockIn = page.getByRole('button', { name: 'Clock In' }).first();
    report(await clockIn.isDisabled(), 'Clock In terkunci (wajib bukti) saat GPS gagal');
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
