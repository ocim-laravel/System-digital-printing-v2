// Uji UI: tab Template Pesan di WhatsApp Center + pilihan gaya/template saat kirim WA.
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

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await ctx.addInitScript((t) => localStorage.setItem('reffo_token', t), token);
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/events|401 \(Unauthorized\)/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());

const createdName = 'Template UI Uji ' + Date.now();

try {
  await page.goto(`${BASE}/whatsapp`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);

  await page.getByRole('button', { name: /Template Pesan/i }).first().click();
  await page.waitForTimeout(800);

  report(await page.getByText(/URL aplikasi di Pengaturan Super Admin masih lokal/i).first().isVisible().catch(() => false), 'peringatan URL lokal tampil');
  const rows = await page.locator('.table tbody tr').count();
  report(rows >= 18, 'tabel template menampilkan 18 template bawaan', `${rows} baris`);
  report(await page.getByText(/Gaya Bahasa Default/i).first().isVisible(), 'panel gaya bahasa default tampil');

  // Pilih gaya default santai lalu simpan.
  await page.locator('input[name="wa-default-style"]').nth(1).check();
  await page.getByRole('button', { name: /Simpan Gaya Default/i }).click();
  await page.waitForTimeout(700);
  report(await page.getByText(/Gaya default template disimpan/i).first().isVisible().catch(() => false), 'gaya default santai tersimpan');
  const afterSave = await fetch(`${BASE}/api/wa/templates`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  report(afterSave.default_style === 'santai', 'server menyimpan gaya default santai', afterSave.default_style);

  // Buat template baru lewat modal.
  await page.getByRole('button', { name: /Template Baru/i }).click();
  await page.waitForTimeout(400);
  const modal = page.locator('.modal-dialog, .modal').filter({ hasText: /Template WhatsApp Baru/i }).first();
  report(await modal.isVisible(), 'modal template baru terbuka');

  await modal.locator('select').nth(0).selectOption('nota');
  await modal.locator('select').nth(1).selectOption('santai');
  await modal.locator('input.input').first().fill(createdName);
  const bodyBox = modal.locator('textarea').first();
  await bodyBox.fill('Hai {nama}, ini template uji UI untuk nota {no_nota}.');
  // sisipkan variabel lewat chip
  await modal.getByRole('button', { name: '{perusahaan}' }).click();
  report((await bodyBox.inputValue()).includes('{perusahaan}'), 'chip variabel menyisipkan token ke isi pesan');

  // Pratinjau
  await modal.getByRole('button', { name: /Pratinjau/i }).click();
  await page.waitForTimeout(700);
  const previewModal = page.locator('.modal-dialog, .modal').filter({ hasText: /Pratinjau pesan/i }).first();
  const previewText = await previewModal.innerText().catch(() => '');
  report(previewText.includes('Hai Nama Pelanggan') && !/\{[a-z_]+\}/i.test(previewText), 'pratinjau ter-render tanpa placeholder mentah');
  await previewModal.getByRole('button', { name: /Tutup/i }).first().click();
  await page.waitForTimeout(300);

  await modal.getByRole('button', { name: /Simpan Template/i }).click();
  await page.waitForTimeout(900);
  report(await page.getByText(/Template baru ditambahkan/i).first().isVisible().catch(() => false), 'template baru tersimpan');
  const rowNew = page.locator('.table tbody tr', { hasText: createdName }).first();
  report(await rowNew.isVisible(), 'template baru tampil di tabel');

  // Filter tipe & gaya
  await page.locator('.card select').nth(0).selectOption('nota');
  await page.waitForTimeout(300);
  const filteredRows = await page.locator('.table tbody tr').count();
  report(filteredRows >= 2 && filteredRows < rows, 'filter tipe pesan menyaring tabel', `${filteredRows} baris`);
  await page.locator('.card select').nth(1).selectOption('santai');
  await page.waitForTimeout(300);
  const filteredRows2 = await page.locator('.table tbody tr').count();
  report(filteredRows2 >= 1 && filteredRows2 <= filteredRows, 'filter gaya menyaring tabel', `${filteredRows2} baris`);

  // Hapus template kustom lewat tombol Hapus (dialog auto accept).
  const delRow = page.locator('.table tbody tr', { hasText: createdName }).first();
  await delRow.getByRole('button', { name: /Hapus/i }).click();
  await page.waitForTimeout(900);
  report(!(await page.locator('.table tbody tr', { hasText: createdName }).first().isVisible().catch(() => false)), 'template kustom terhapus lewat UI');

  // Kembalikan gaya default formal via UI
  await page.locator('input[name="wa-default-style"]').nth(0).check();
  await page.getByRole('button', { name: /Simpan Gaya Default/i }).click();
  await page.waitForTimeout(600);

  // Modal kirim WhatsApp di detail order menampilkan pilihan gaya + template khusus
  await page.goto(`${BASE}/orders/1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  const waBtn = page.getByRole('button', { name: /^WhatsApp$/i }).first();
  const hasWaBtn = await waBtn.isVisible().catch(() => false);
  if (hasWaBtn) {
    await waBtn.click();
    await page.waitForTimeout(700);
    const waModal = page.locator('.modal-dialog, .modal').filter({ hasText: /Template pesan/i }).first();
    report(await waModal.getByText(/Gaya bahasa/i).first().isVisible(), 'modal kirim WA menampilkan pilihan gaya bahasa');
    report(await waModal.getByText(/Template khusus/i).first().isVisible(), 'modal kirim WA menampilkan pilihan template kustom');
    const styleSelect = waModal.locator('select').nth(1);
    report((await styleSelect.inputValue()) === 'formal', 'gaya default formal terpilih di modal');
    await styleSelect.selectOption('santai');
    report((await styleSelect.inputValue()) === 'santai', 'gaya dapat diganti per pesan');
  } else {
    report(false, 'tombol Kirim WhatsApp ditemukan di detail order');
  }

  report(errors.length === 0, 'konsol bersih', errors.slice(0, 2).join(' | '));
} catch (error) {
  report(false, 'alur template WhatsApp', error.message.split('\n')[0]);
} finally {
  await browser.close();
  // Pastikan gaya default kembali formal walau skrip gagal di tengah jalan.
  await fetch(`${BASE}/api/wa/template-settings`, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_style: 'formal' }),
  }).catch(() => {});
}

console.log(`\n[wa-templates] ${failed ? 'ada masalah' : 'semua berfungsi'}`);
process.exit(failed ? 1 : 0);
