// Uji alur interaktif pada layar mobile: sidebar, modal, popover profil.
// Memastikan elemen tidak keluar viewport dan body tidak "nyangkut" scroll.
import { chromium } from 'playwright';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const VIEWPORT = { width: 390, height: 844 };

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
}).then((res) => res.json());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, isMobile: true, hasTouch: true });
await context.addInitScript((token) => window.localStorage.setItem('reffo_token', token), login.token);
const page = await context.newPage();

const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(msg.text())) errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(err.message));

let failed = 0;
const report = (ok, label, extra = '') => {
  console.log(`[${ok ? 'OK  ' : 'FAIL'}] ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed += 1;
};

const inViewport = async (selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
    vw: window.innerWidth, vh: window.innerHeight,
    scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
  };
}, selector);

try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);

  // 1) Sidebar mobile
  await page.locator('.mobile-menu').first().click({ timeout: 5000 });
  await page.waitForTimeout(400);
  const sidebar = await inViewport('.sidebar');
  report(Boolean(sidebar) && sidebar.right <= sidebar.vw + 1 && sidebar.left >= -1, 'sidebar terbuka & di dalam viewport',
    sidebar ? `right=${sidebar.right}/${sidebar.vw}` : 'tidak ditemukan');
  // Ketuk area di sebelah kanan sidebar (bukan tengah, karena tengah tertutup panel).
  await page.locator('.sidebar-overlay').first().click({ position: { x: 360, y: 120 }, timeout: 5000 });
  await page.waitForTimeout(300);
  const sidebarAfter = await inViewport('.sidebar');
  report(!sidebarAfter || sidebarAfter.left < 0 || sidebarAfter.right <= 0, 'overlay menutup sidebar');

  // 2) Modal di halaman order (form edit)
  await page.goto(`${BASE}/orders/1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const editBtn = page.getByRole('button', { name: /Edit Detail/i }).first();
  if (await editBtn.count()) {
    await editBtn.click({ timeout: 5000 });
    await page.waitForTimeout(500);
    const modal = await inViewport('.modal');
    report(Boolean(modal) && modal.top >= -1 && modal.left >= -1 && modal.right <= modal.vw + 1, 'modal order muat di viewport',
      modal ? `top=${modal.top} right=${modal.right}/${modal.vw}` : 'modal tidak muncul');
    if (modal) {
      const scroll = await page.evaluate(() => {
        const el = document.querySelector('.modal-backdrop');
        if (!el) return null;
        const before = el.scrollTop;
        el.scrollTop = el.scrollHeight;
        return { scrollable: el.scrollHeight > el.clientHeight + 2, after: el.scrollTop, before };
      });
      report(Boolean(scroll) && (scroll.scrollable ? scroll.after > scroll.before : true), 'modal panjang dapat di-scroll sampai bawah',
        scroll ? `scrollTop ${scroll.before}→${scroll.after}` : 'backdrop tidak ditemukan');
      const foot = await page.evaluate(() => {
        const el = document.querySelector('.modal-foot');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
      });
      if (foot) report(foot.bottom <= foot.vh + 1, 'footer modal terjangkau', `bottom=${foot.bottom}/${foot.vh}`);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } else {
    report(true, 'tombol edit tidak tersedia untuk role ini (dilewati)');
  }

  // 3) Popover profil
  await page.locator('.profile-btn').first().click({ timeout: 5000 });
  await page.waitForTimeout(300);
  const popover = await inViewport('.profile-popover');
  report(Boolean(popover) && popover.right <= popover.vw + 1 && popover.left >= -1, 'popover profil di dalam viewport',
    popover ? `right=${popover.right}/${popover.vw}` : 'tidak muncul');
  await page.keyboard.press('Escape');

  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'alur mobile', error.message.split('\n')[0]);
} finally {
  await browser.close();
}

console.log(`\n[mobile] ${failed ? 'ada masalah' : 'semua alur berfungsi'}`);
process.exit(failed ? 1 : 0);
