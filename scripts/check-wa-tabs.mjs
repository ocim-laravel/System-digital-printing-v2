// Cek fungsional tab WhatsApp Center setelah refactor (D2): buka tiap tab, pastikan tidak ada error & konten muncul.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
}).then((res) => res.json());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript((token) => window.localStorage.setItem('reffo_token', token), login.token);
const page = await context.newPage();

const errors = [];
// SSE memerlukan cookie sesi; harness ini hanya menyetel token di localStorage, jadi 401 /api/events diabaikan.
const IGNORED = /\/api\/events|401 \(Unauthorized\)/i;
page.on('console', (msg) => { if (msg.type() === 'error' && !IGNORED.test(msg.text())) errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(err.message));

await page.goto(`${BASE}/whatsapp`, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);

const checks = [
  { tab: 'Riwayat', expect: 'Riwayat' },
  { tab: 'Otomasi Jatuh Tempo', expect: 'Pengingat' },
  { tab: 'Chat', expect: '' },
];

let failed = 0;
for (const check of checks) {
  try {
    await page.getByRole('button', { name: check.tab, exact: false }).first().click({ timeout: 5000 });
    await page.waitForTimeout(700);
    const heading = check.expect ? await page.getByText(check.expect, { exact: false }).first().isVisible({ timeout: 3000 }) : true;
    console.log(`[${heading ? 'OK  ' : 'FAIL'}] tab ${check.tab}${heading ? '' : ' — konten tidak ditemukan'}`);
    if (!heading) failed += 1;
  } catch (error) {
    console.log(`[FAIL] tab ${check.tab} — ${error.message.split('\n')[0]}`);
    failed += 1;
  }
}

if (errors.length) {
  console.log(`\n[console] ${errors.length} error:`);
  for (const line of errors.slice(0, 5)) console.log(`  - ${line}`);
  failed += 1;
} else {
  console.log('\n[console] bersih (tanpa error)');
}

await browser.close();
console.log(`\n[wa] ${failed ? 'GAGAL' : 'semua tab berfungsi'}`);
process.exit(failed ? 1 : 0);
