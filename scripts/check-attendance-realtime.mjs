// Uji realtime absensi tanpa refresh: staf clock in/out → tabel admin & panel divisi ikut berubah otomatis.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const loginUser = async (email, password) => (await fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
}).then((r) => r.json()));

const owner = await loginUser('owner@reffo.id', 'owner123');
const admin = await loginUser('admin@reffo.id', 'admin123');
const advertising = await loginUser('advertising@reffo.id', 'advertising123');
const designer = await loginUser('designer@reffo.id', 'designer123');

const apiReq = async (method, path, token, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => null);
};

const officeSettings = await fetch(`${BASE}/api/attendance/location-settings`, {
  headers: { Authorization: `Bearer ${owner.token}` },
}).then((r) => r.json());
const OFFICE = { latitude: Number(officeSettings.office.lat), longitude: Number(officeSettings.office.lng) };

const today = (await apiReq('GET', '/api/attendance/me', admin.token)).date;
const resetUser = async (userId) => {
  await apiReq('POST', '/api/attendance', admin.token, {
    user_id: userId, date: today, check_in: null, check_out: null, status: 'hadir', note: '',
  });
};

async function waitFor(fn, timeout = 7000, interval = 150) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const ok = await fn();
      if (ok) return true;
    } catch { /* lanjut */ }
    await new Promise((r) => setTimeout(r, interval));
  }
  return false;
}

const browser = await chromium.launch();

try {
  // ── A. Realtime tabel admin ─────────────────────────────────────────────
  await resetUser(advertising.user.id);
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  await adminCtx.request.post(`${BASE}/api/auth/login`, { data: { email: 'admin@reffo.id', password: 'admin123' } });
  await adminCtx.addInitScript((t) => localStorage.setItem('reffo_token', t), admin.token);
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(`${BASE}/attendance`, { waitUntil: 'networkidle' });
  await adminPage.waitForTimeout(1100);
  await adminPage.evaluate(() => { window.__noReload = true; });

  const staffCtx = await browser.newContext({
    viewport: { width: 430, height: 900 },
    geolocation: OFFICE,
    permissions: ['geolocation'],
  });
  await staffCtx.request.post(`${BASE}/api/auth/login`, { data: { email: 'advertising@reffo.id', password: 'advertising123' } });
  await staffCtx.addInitScript((t) => localStorage.setItem('reffo_token', t), advertising.token);
  const staffPage = await staffCtx.newPage();
  await staffPage.goto(`${BASE}/attendance`, { waitUntil: 'networkidle' });
  await staffPage.waitForTimeout(1200);

  const clockInBtn = staffPage.getByRole('button', { name: /^Clock In$/ }).first();
  const clockOutBtn = staffPage.getByRole('button', { name: /^Clock Out$/ }).first();
  report(await clockInBtn.isEnabled(), 'staf siap: Clock In aktif (dalam radius, form tersembunyi)');

  const adminRow = adminPage.locator('tbody tr', { hasText: advertising.user.name }).first();
  const beforeIn = await adminRow.locator('input[type="time"]').first().inputValue();
  report(beforeIn === '', 'tabel admin awal: jam masuk kosong', beforeIn || '(kosong)');

  await clockInBtn.click();
  await staffPage.waitForTimeout(600);
  report(await waitFor(async () => /^\d{2}:\d{2}/.test(await adminRow.locator('input[type="time"]').first().inputValue())), 'tabel admin terisi jam masuk tanpa refresh');
  report(await clockInBtn.isDisabled() && await clockOutBtn.isEnabled(), 'staf berpindah ke fase Clock Out');
  report(await adminPage.evaluate(() => window.__noReload === true), 'halaman admin tidak reload');

  await clockOutBtn.click();
  await staffPage.waitForTimeout(600);
  report(await waitFor(async () => /^\d{2}:\d{2}/.test(await adminRow.locator('input[type="time"]').nth(1).inputValue())), 'tabel admin terisi jam keluar tanpa refresh');
  report(await waitFor(async () => /Durasi \d+/.test(await adminRow.innerText())), 'tabel admin menampilkan durasi kerja');
  report(await clockOutBtn.isDisabled(), 'staf selesai: Clock Out nonaktif');
  report(await adminPage.evaluate(() => window.__noReload === true), 'halaman admin tetap tanpa reload setelah Clock Out');
  await adminCtx.close();
  await staffCtx.close();

  // ── B. Realtime panel Kehadiran Divisi di halaman Desain ─────────────────
  await resetUser(designer.user.id);
  const divCtx = await browser.newContext({
    viewport: { width: 1280, height: 950 },
    geolocation: OFFICE,
    permissions: ['geolocation'],
  });
  await divCtx.request.post(`${BASE}/api/auth/login`, { data: { email: 'designer@reffo.id', password: 'designer123' } });
  await divCtx.addInitScript((t) => localStorage.setItem('reffo_token', t), designer.token);
  const selfPage = await divCtx.newPage();
  await selfPage.goto(`${BASE}/attendance`, { waitUntil: 'networkidle' });
  await selfPage.waitForTimeout(1000);

  const designPage = await divCtx.newPage();
  await designPage.goto(`${BASE}/design`, { waitUntil: 'networkidle' });
  await designPage.waitForTimeout(1200);
  const panelVisible = await designPage.getByText(/Kehadiran Divisi/i).first().isVisible().catch(() => false);
  report(panelVisible, 'panel Kehadiran Divisi tampil di halaman Desain');
  await designPage.evaluate(() => { window.__noReload = true; });
  const panelRow = designPage.locator('table tbody tr', { hasText: designer.user.name }).first();
  report(await panelRow.isVisible().catch(() => false), 'baris desainer tampil di panel divisi');

  const selfIn = selfPage.getByRole('button', { name: /^Clock In$/ }).first();
  const selfOut = selfPage.getByRole('button', { name: /^Clock Out$/ }).first();
  await selfIn.click();
  await selfPage.waitForTimeout(700);
  report(await waitFor(async () => /Sedang kerja/i.test(await panelRow.innerText())), 'panel divisi berubah → Sedang kerja tanpa refresh');
  await selfOut.click();
  await selfPage.waitForTimeout(700);
  report(await waitFor(async () => /Sudah pulang/i.test(await panelRow.innerText())), 'panel divisi berubah → Sudah pulang tanpa refresh');
  report(await designPage.evaluate(() => window.__noReload === true), 'halaman Desain tidak reload');
  await divCtx.close();
} catch (error) {
  report(false, 'alur realtime absensi', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[attendance-realtime] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
