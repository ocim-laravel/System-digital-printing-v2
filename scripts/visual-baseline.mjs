// Ambil screenshot baseline untuk uji regresi visual.
// Catatan: halaman dashboard/antrean bergantung tanggal & data ('hari ini', waktu relatif),
// jadi baseline perlu disegarkan saat tanggal berganti atau data demo berubah — selisih di
// halaman tersebut bukan otomatis berarti regresi kode.
// Pemakaian: node scripts/visual-baseline.mjs [folder]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(root, '.screenshots', process.argv[2] || 'baseline');
const THEME = process.argv.includes('--theme=dark') || process.env.VISUAL_THEME === 'dark' ? 'dark' : 'light';

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

const TARGETS = [
  { name: 'login', path: '/login', auth: false },
  { name: 'dashboard', path: '/', auth: true, mobile: true },
  { name: 'orders', path: '/orders', auth: true, mobile: true },
  { name: 'command-center', path: '/command-center', auth: true, mobile: true },
  { name: 'cashier', path: '/cashier', auth: true },
  { name: 'order-new', path: '/orders/new', auth: true, mobile: true },
  { name: 'order-detail', path: '/orders/1', auth: true },
  { name: 'design', path: '/design', auth: true },
  { name: 'operator', path: '/operator', auth: true, mobile: true },
  { name: 'finishing', path: '/finishing', auth: true },
  { name: 'pickup', path: '/pickup', auth: true },
  { name: 'attendance', path: '/attendance', auth: true, mobile: true },
  { name: 'attendance-settings', path: '/attendance/settings', auth: true },
  { name: 'reports', path: '/reports', auth: true },
  { name: 'stock', path: '/stock', auth: true },
  { name: 'advertising', path: '/advertising', auth: true },
  { name: 'advertising-tasks', path: '/advertising/tasks', auth: true },
  { name: 'whatsapp', path: '/whatsapp', auth: true },
  { name: 'about', path: '/about', auth: true },
  { name: 'portal', path: '/self/c/demo-cust-maju', auth: false },
  { name: 'approve', path: '/acc/acc-demo-maju-001', auth: false },
];

const FREEZE_CSS = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
  });
  if (!res.ok) throw new Error(`Login gagal: ${res.status}`);
  const data = await res.json();
  return data.token;
}

const token = await login();
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
let saved = 0;

for (const target of TARGETS) {
  const viewports = [{ label: 'desktop', size: DESKTOP }];
  if (target.mobile) viewports.push({ label: 'mobile', size: MOBILE });

  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: vp.size, deviceScaleFactor: 1 });
    await context.addInitScript(({ token: value, theme }) => {
      if (value) window.localStorage.setItem('reffo_token', value);
      window.localStorage.setItem('reffo_theme', theme);
      if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    }, { token: target.auth ? token : null, theme: THEME });
    const page = await context.newPage();
    await page.goto(BASE + target.path, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
    await page.addStyleTag({ content: FREEZE_CSS });
    await page.waitForTimeout(600);
    const file = path.join(OUT, `${target.name}-${vp.label}.png`);
    await page.screenshot({ path: file, fullPage: true });
    saved += 1;
    console.log(`[visual] ${target.path} (${vp.label}) -> ${path.relative(root, file)}`);
    await context.close();
  }
}

await browser.close();
console.log(`[visual] ${saved} screenshot tersimpan di ${path.relative(root, OUT)}`);
