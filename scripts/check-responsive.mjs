// Audit responsif: desktop, tablet, mobile.
// Deteksi: overflow horizontal, elemen keluar viewport, tap-target kecil, error konsol.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.resolve('.screenshots/responsive');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'tablet', width: 820, height: 1180, mobile: true },
  { name: 'mobile', width: 390, height: 844, mobile: true },
];

const ROUTES = [
  ['dashboard', '/'],
  ['orders', '/orders'],
  ['command-center', '/command-center'],
  ['cashier', '/cashier'],
  ['order-detail', '/orders/1'],
  ['order-new', '/orders/new'],
  ['design', '/design'],
  ['operator', '/operator'],
  ['finishing', '/finishing'],
  ['pickup', '/pickup'],
  ['reports', '/reports'],
  ['stock', '/stock'],
  ['customers', '/customers'],
  ['billing', '/billing'],
  ['catalog', '/catalog'],
  ['payroll', '/payroll'],
  ['attendance', '/attendance'],
  ['attendance-settings', '/attendance/settings'],
  ['approvals', '/approvals'],
  ['settings', '/settings'],
  ['advertising', '/advertising'],
  ['advertising-tasks', '/advertising/tasks'],
  ['whatsapp', '/whatsapp'],
  ['about', '/about'],
  ['portal', '/self/c/demo-cust-maju', false],
  ['approve', '/acc/acc-demo-maju-001', false],
];

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@reffo.id', password: 'admin123' }),
}).then((res) => res.json());

const browser = await chromium.launch();
const findings = [];

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript((token) => window.localStorage.setItem('reffo_token', token), login.token);

  for (const [name, route, auth = true] of ROUTES) {
    const page = await context.newPage();
    const errors = [];
    page.on('console', (msg) => { if (msg.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(msg.text())) errors.push(msg.text()); });
    page.on('pageerror', (err) => errors.push(err.message));

    try {
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!auth) await page.evaluate(() => window.localStorage.removeItem('reffo_token'));
      await page.waitForTimeout(700);

      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const vw = window.innerWidth;
        const offenders = [];
        const smallTargets = [];
        document.querySelectorAll('body *').forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          const style = getComputedStyle(el);
          if (style.position === 'fixed' && (rect.right <= vw + 1 || rect.left >= -1)) return;
          if (rect.right > vw + 2 || rect.left < -2) {
            offenders.push({
              tag: el.tagName.toLowerCase(),
              cls: String(el.className || '').slice(0, 60),
              left: Math.round(rect.left),
              right: Math.round(rect.right),
            });
          }
          if (el.matches('button, a.btn, .icon-btn, [role="button"]') && !el.matches('.text-link, .back-btn, .link-btn')) {
            if (rect.width < 36 || rect.height < 32) {
              smallTargets.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 40), w: Math.round(rect.width), h: Math.round(rect.height) });
            }
          }
        });
        return {
          vw,
          scrollWidth: doc.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          overflow: doc.scrollWidth > vw + 2,
          offenders: offenders.slice(0, 5),
          smallTargets: smallTargets.slice(0, 5),
          height: doc.scrollHeight,
        };
      });

      const file = path.join(OUT, `${vp.name}-${name}.png`);
      await page.screenshot({ path: file, fullPage: true });

      if (metrics.overflow) {
        findings.push({ vp: vp.name, route, type: 'overflow', detail: `${metrics.scrollWidth}px > ${metrics.vw}px`, offenders: metrics.offenders });
      }
      if (errors.length) {
        findings.push({ vp: vp.name, route, type: 'console', detail: errors.slice(0, 2).join(' | ') });
      }
      if (vp.name === 'mobile' && metrics.smallTargets.length) {
        findings.push({ vp: vp.name, route, type: 'tap-target', detail: JSON.stringify(metrics.smallTargets) });
      }
      console.log(`[${vp.name}] ${route} → ${metrics.overflow ? 'OVERFLOW ' + metrics.scrollWidth + 'px' : 'ok'}${errors.length ? ' | console error' : ''}`);
    } catch (error) {
      findings.push({ vp: vp.name, route, type: 'load', detail: error.message.split('\n')[0] });
      console.log(`[${vp.name}] ${route} → GAGAL ${error.message.split('\n')[0]}`);
    } finally {
      await page.close();
    }
  }
  await context.close();
}

await browser.close();

console.log('\n=== TEMUAN ===');
if (!findings.length) console.log('tidak ada temuan');
for (const item of findings) {
  console.log(`- [${item.vp}] ${item.route} :: ${item.type} :: ${item.detail}`);
  if (item.offenders) {
    for (const off of item.offenders) console.log(`    ↳ <${off.tag} class="${off.cls}"> left=${off.left} right=${off.right}`);
  }
}
fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify(findings, null, 2), 'utf8');
console.log(`\nscreenshot: ${path.relative(process.cwd(), OUT)}`);
process.exit(findings.some((f) => f.type === 'overflow' || f.type === 'load') ? 1 : 0);
