# RENCANA — System Digital Printing v2 (Reffo)

> **Dokumen rencana kanonik & satu-satunya sumber kebenaran.** Aturan kerja ada di `WORKFLOW.md`.
> Versi: 1.0 — 13 Des 2026 · Bahasa: Indonesia · Tanpa path absolut mesin.

## 1. Konteks & aturan

| Item | Nilai |
|---|---|
| Repo | `ocim-laravel/System-digital-printing-v2`, branch `main` |
| Basis sinkron | commit `944588b` di GitHub (paket Tahap 0–S, di-push 16 Des 2026); VM terakhir terverifikasi sinkron di `5943a28` (15 Des) → perlu sync N–S |
| Stack | React 19 + Vite 6 + Express 4 + MariaDB 10.11; SSE; ±170 rute endpoint; 34 tabel |
| Lokal | app `:3000`, Apache `:80`, MySQL `:3306` (XAMPP) |
| Produksi | VM AWS via `deploy/sync-github.sh` (PM2 1 instance, fork, `NODE_ENV=production`) |
| Aturan emas | 3 gerbang wajib; persetujuan tiap gerbang; **dilarang commit/push tanpa perintah** |

## 2. Status kanonik paket

| Paket | PLAN | ARSITEKTUR | BUILD |
|---|---|---|---|
| Tahap 0 — Dokumentasi | ✅ | ✅ | ✅ **selesai** |
| Tahap 0.5 — Preview & audit UI/UX | ✅ | — | ✅ (read-only) |
| P0 — Keamanan | ✅ | ✅ | ✅ **selesai** |
| B — Test suite | ✅ | ✅ | ✅ **selesai** |
| A — Data & seeder | ✅ | ✅ | ✅ **selesai** |
| E — Kerapian repo & dokumen | ✅ | ✅ | ✅ **selesai** |
| C — Performa bundle | ✅ | ✅ | ✅ **selesai** |
| D — Maintainability | ✅ | ✅ (D5 dicabut) | ✅ **D1–D4 selesai**; D5 tidak dikerjakan |
| F — Keamanan gelombang 2 | ✅ | ✅ (F5 dicabut) | ✅ F1–F4; F5 tidak dikerjakan |
| G — Sentralisasi konfigurasi | ✅ | ✅ | ✅ **selesai** |
| H — UI/UX | ✅ | ✅ | ✅ **H1–H4 selesai** (H4 v1 + v2) |
| I — Absensi berbasis lokasi | ✅ | ✅ | ✅ **Fase A selesai**; Fase B tertunda |
| J - Laporan per pelanggan | YA | YA | YA **selesai** (filter pelanggan CSV/PDF) |
| K - Daftar transaksi per pelanggan | YA | YA | YA **selesai** (CSV & PDF berkelompok + item) |
| L - Nota gabungan per pelanggan | YA | YA | YA **selesai** (1 PDF: ringkasan + nota; campur lunas/belum) |
| M - Template WhatsApp 2 gaya & URL otomatis | YA | YA | YA **selesai** (formal/santai, CRUD admin, app_url dari Pengaturan) |
| N - Absensi realtime, state machine masuk/pulang & rekap | YA | YA | YA **selesai** (409 state machine, SSE realtime, form bersyarat radius, izin/sakit/cuti multi-hari, panel divisi) |
| O - Sesi kerja, lembur, uang makan, pengaturan payroll & izin | YA | YA | YA **selesai** (sesi lintas hari, 2 mode payroll, pengaturan owner/super_admin) |
| P - Pusat Kendali Admin & Penugasan Produksi | YA | YA | YA **selesai** (kokpit harian realtime + penugasan/prioritas/deadline) |
| Q - Kasir & Piutang + Kwitansi PDF | YA | YA | YA **selesai** (closing kas, verifikasi bayar, kwitansi PDF, daftar piutang) |
| R - Audit/Koreksi Absensi + Kalender Cuti & Hari Libur | YA | YA | YA **selesai** (audit sesi, koreksi/hapus beralasan, kalender libur/cuti) |
| S - WA Massal & Delivery Report | YA | YA | YA **selesai** (kirim massal terjadwal, laporan kirim, auto-reply, template live chat) |
| T - Audit & penguatan role desainer/operator | YA | YA | YA **selesai** (sanitasi token/finance, scan QR dibatasi, customers admin/owner, uji peran UI 3 viewport) |
| U - Hardening endpoint bersama role produksi/advertising | YA | YA | YA **selesai** (users/settings/katalog/bahan/upload dibatasi) |
| V - Perbaikan alur stok bahan role operator | YA | YA | YA **selesai** (restock operator/owner, validasi koreksi, log arah & catatan, roll habis, offcut terkait, tanpa harga) |
| W - Sketsa rekomendasi penataan cetak & pratinjau di Selesai Print | YA | YA | YA **selesai** (engine shelf packing, gap potong operator, 3 mode, snapshot di popup & print run) |

- **Audit UI/UX UI baru (15 Des 2026)**: `/reports` (filter pelanggan aktif), `/billing` (bilah pilih nota + Nota Gabungan + peringatan lintas pelanggan) diperiksa di desktop 1440, tablet 820, mobile 390.
  - Ditemukan & diperbaiki: kontrol filter laporan (input pencarian 17px, select & tombol 29px) dan tombol bilah nota (29px) terlalu kecil untuk sentuhan di tablet — kini ≥36px (input 32px dalam kotak 40px) pada `max-width: 1024px`.
  - Skrip baru `scripts/check-new-ui-responsive.mjs`; screenshot di `.screenshots/new-ui/`. Setelah perbaikan: **0 temuan**, tanpa overflow/elemen terpotong, konsol bersih.
  - Catatan: baseline visual disegarkan (tanggal berganti 15 Des → dashboard/antrean/absensi berubah karena data hari ini, bukan regresi).

**Status commit (16 Des 2026):** commit terbaru `944588b` (paket P–S) sudah di-push ke `origin/main`; working tree bersih. Riwayat push: `5943a28` → `8086df5` → `71803b0` → `944588b`. **VM terakhir terverifikasi sinkron di `5943a28`** (15 Des 02:23 WIB) sehingga paket N–S dan migrasi `2026-12-17-01`/`2026-12-20-01` belum aktif di produksi sampai `bash deploy/sync-github.sh -y` dijalankan.

**Catatan status build — final (14 Des 2026)**
- **D0 selesai**: harness uji visual (Playwright + pixelmatch) — `npm run test:visual:baseline|:capture|test:visual`, browser di `.cache/ms-playwright`; 21 screenshot baseline, determinisme 21/21.
- **D1 selesai**: `styles.css` → `src/styles/part-01..06.css` + `section.css` (urutan `@import` dipertahankan); uji visual 21/21 cocok.
- **D2 selesai**: `WhatsAppPage` 1.283 → **1.025 baris**; `HistoryTab.tsx` (109 baris) dan `AutomationTab.tsx` (202 baris) diekstrak; 3 tab diuji fungsional (`scripts/check-wa-tabs.mjs`), konsol bersih.
- **D3 selesai**: `routes-orders.js` 1.260 → **12 baris** (agregator) + `server/routes/orders/{shared,lookup,manage,pickup-wa}.js`; urutan registrasi dijaga; endpoint sensitif (`export.csv`, `scan`, `search`, `pickup`, `dashboard`) terverifikasi.
- **D4 selesai**: `PhotoGrid.tsx` (4 pemakaian) + `SketchGrid.tsx`; `AdvertisingDetailPage` 1.214 → **1.136 baris**.
- **D5 DICABUT** (keputusan pemilik proyek, 14 Des 2026): `server/mock-db.js` dibiarkan apa adanya; mode mock tetap demo-only dengan keterbatasan yang tercatat (269 cabang SQL, query tak dikenal → `[]`, seed dapat drift).
- **F1–F4 selesai**: rotasi token order, `sanitizePublicOrder` tanpa token mentah, broadcast scoped per role, kegagalan WA tercatat, `/api/health` aman (`db_mode`, `uptime_seconds`, `wa_connected`).
- **F5 DICABUT** (keputusan pemilik proyek, 14 Des 2026): HTTPS/HSTS tidak dikerjakan pada tahap ini; langkah manual tetap terdokumentasi di `DEPLOY_VM.md` §7 (certbot) dan mitigasi risiko **R3** dipertahankan (samakan `APP_URL` + `settings.app_url` bila kelak mengaktifkan HTTPS).
- **H1 selesai**: `ErrorState` + tombol Coba lagi di **19 halaman** (Order, Reports, Pickup, Dashboard, Billing, Customers, Stock, Design, Operator, Finishing, Production, Payroll, Approvals, Catalog, Settings, WhatsApp, dan 3 halaman Advertising).
- **H2 selesai**: `ConfirmDialog` untuk 4 aksi destruktif (hapus tugas, reset demo, hapus item SPK, hapus foto/sketsa dokumentasi).
- **H3 selesai**: `Section` collapsible di `CreateOrderPage`, `OperatorPage` (Fase 1 & 3), `CreateAdvertisingOrderPage`; `OrderDetailPage` sengaja tanpa collapse (kartu ringkas). Komponen direstyling mengikuti tipografi `.card` (`src/styles/section.css`).
- **H4 selesai (v1 + v2)**: token struktural + `[data-theme="dark"]`, toggle Terang/Gelap di menu profil, persistensi `reffo_theme`, anti-flash di `main.tsx`. v1: 76 literal struktural; **v2: 59 literal aksen** (chip/badge/alert) + token `--ink-*`. Verifikasi: tema terang 21/21 cocok, tema gelap **19/19** halaman aplikasi (luma ≤ 0,45). Halaman publik (portal & ACC) sengaja tetap terang.
- **Batasan uji visual**: baseline peka tanggal/data (dashboard & antrean menampilkan 'hari ini' dan waktu relatif). Saat tanggal berganti, segarkan baseline dengan `npm run test:visual:baseline` sebelum menyimpulkan regresi.
- **Perbaikan bug blank-page (14 Des 2026)**: `ErrorBoundary` (kartu "Versi aplikasi berubah" + tombol muat ulang,
  auto-reload sekali dengan pengaman 20 detik) membungkus `Suspense` di `App.tsx` dan `Outlet` di `AppShell.tsx`;
  server mengembalikan **404** untuk `/assets/*` yang tidak ada (bukan `index.html`); aset ber-hash `immutable`,
  `index.html` `no-cache`; `/api/health` memuat `build` id. Uji: `npm run test:chunk` (hapus chunk → kartu pemulihan, bukan blank).
- **Audit responsif (14 Des 2026)**: diuji 23 rute × 3 viewport (desktop 1440×900, tablet 820×1180, mobile 390×844).
  Hasil: **0 overflow horizontal**, 0 error konsol. Ditemukan & diperbaiki: tap-target toolbar mobile 30×30, tab/pill/chip 27px,
  dan `check-toggle` 24px → kini **≥36px** (≤720px); tombol "Baru" disembunyikan pada ≤400px agar topbar tidak sesak.
  Alur interaktif mobile (sidebar + overlay, modal panjang dapat di-scroll sampai footer, popover profil) semuanya lolos.
- **Penyesuaian keamanan dari temuan uji (14 Des 2026)**: `loginLimiter` 10 → **30 percobaan / 10 menit per IP**,
  karena kantor biasanya berbagi satu IP (NAT) dan 10 terlalu mudah memblokir staf sah. Brute force tetap dibatasi.
- **Fitur absensi berbasis lokasi — Fase A selesai (14 Des 2026)**
  - Endpoint: `GET/PUT /api/attendance/location-settings` (owner+super_admin), `GET /api/attendance/me` (5 role),
    `POST /api/attendance/clock` (multipart, GPS + foto), `GET /api/attendance` menyertakan info lokasi.
  - Logika murni di `server/attendance.js` (Haversine + 3 cabang: dalam_radius / luar_radius / tidak_diketahui)
    dengan 20 unit test; luar radius & tanpa GPS wajib keterangan ≥10 karakter + foto (server menolak 400).
  - Skema: 10 kolom lokasi/foto di `attendance`, `SCHEMA_VERSION=2026-12-14-01`, backfill `tidak_diketahui`.
  - Settings baru: `attendance_office_lat/lng/radius_m/label`, `attendance_gps_required`, `attendance_accuracy_max_m`.
  - Foto absensi disimpan di `/uploads/attendance/` dan **privat** (guard auth; admin/owner/super_admin atau pemilik).
  - UI: kartu GPS + jarak + badge status, form bukti bersyarat, halaman `/attendance/settings` untuk owner/super_admin,
    thumbnail & tautan Maps pada tabel admin; akses halaman absensi dibuka untuk 5 role clock.
  - Verifikasi: 57 unit test, E2E 47/47 (termasuk 12 kasus absensi), visual 24/24, gelap 19/19, responsif 0 temuan,
    uji UI GPS 3 skenario (`check-attendance-ui`) dan cek role (`check-attendance-roles`).
- **Fase B — status per 16 Des 2026 (sebagian selesai; sisa verifikasi/ops):**
  - ✅ Sudah: commit+push (B2), sinkron VM ke `5943a28` (15 Des), `TZ=Asia/Jakarta` aktif di PM2 (B6, jam WIB terverifikasi), `APP_URL`/`settings.app_url` = `https://myservernurokhim.web.id` (B5 sebagian), health `ok`/`db_mode=mysql`.
  - ⏳ Sisa: backup rutin DB + **backup `uploads/attendance/`** (B1/B7; tersedia `deploy/backup.sh`), sync VM ke `944588b` untuk Paket N–S (B3), verifikasi certbot renew `--dry-run`/HSTS/X-Forwarded-Proto (B4/B9), uji GPS di HP asli + cookie Secure/CORS/SSE + `npm run test:e2e`/visual di produksi (B8).
  - 📌 Konfigurasi yang sengaja menunggu pemilik: nominal per jam, nominal lembur per jam, nominal uang makan di menu **Absensi & Payroll**; sesi WhatsApp QR/gateway di VM (`wa_connected` terakhir `false`).

- **Fase B — rincian teknis (rencana tertunda, hanya dijalankan atas perintah pemilik):**
  1) `mysqldump` DB produksi + catat hash commit.
  2) Commit + push (atas perintah).
  3) Di VM: cek Node 20 & `git status` bersih, lalu `bash deploy/sync-github.sh -y`.
  4) F5: A record domain → `server_name` → certbot → 443 + HSTS `max-age=300`.
  5) Samakan `APP_URL=https://domain` **dan** `settings.app_url`; `nginx -t && reload`; `pm2 restart`.
  6) **WAJIB `TZ=Asia/Jakarta`** di `ecosystem.config.cjs`/`.env` VM — `todayStr()` & jam clock memakai zona waktu OS;
     `APP_TIMEZONE` hanya mengatur MySQL. VM UTC membuat jam absen mundur 7 jam.
  7) Verifikasi: health `build`, cookie Secure, CORS, SSE, GPS di HP asli (3 skenario), jam WIB, E2E/visual/responsif,
     `certbot renew --dry-run`. 8) Naikkan HSTS setelah stabil. Rollback: nginx/APP_URL → checkout hash → build → pm2 restart.

### Fase B — rincian teknis (rencana tertunda)

**Prasyarat**: domain + A record ke External IP VM, port 443 dibuka, akses certbot.

| # | Langkah | Catatan |
|---|---|---|
| B1 | `mysqldump DB-reffo_digital_printing` + catat `git rev-parse HEAD` | Rollback DB & kode |
| B2 | Commit + push (atas perintah pemilik) | Tidak pernah otomatis |
| B3 | VM: `node -v` (20.x), `git status` bersih, `bash deploy/sync-github.sh -y` | Script tidak mengelola nginx |
| B4 | HTTPS: `server_name`, `certbot --nginx -d <domain>`, blok 443 + HSTS `max-age=300` | GPS butuh secure context |
| B5 | `APP_URL=https://<domain>` **dan** `settings.app_url`; `nginx -t && reload`; `pm2 restart` | Kalau terlewat: QR/WA & cookie Secure meleset |
| B6 | **`TZ=Asia/Jakarta`** di `ecosystem.config.cjs`/`.env` | `todayStr()` & jam clock ikut zona OS, bukan `APP_TIMEZONE` |
| B7 | **Persistensi foto absensi**: pastikan `uploads/attendance/` ikut di-deploy/backup (bukan hanya URL di DB) | Foto tidak ada di git/MySQL; tanpa ini thumbnail 404 |
| B8 | Verifikasi: health `build`/`db_mode`, cookie Secure, CORS, SSE, GPS di HP asli (dalam/luar/izin ditolak), jam WIB, foto 401 tanpa auth, E2E 75/75, visual 24/24 & gelap 22/22, `test:responsive`, `certbot renew --dry-run` | |
| B9 | Naikkan HSTS setelah stabil; simpan hash commit untuk rollback | HSTS sulit dibatalkan |

**Rollback**: kembalikan `nginx.conf`/`APP_URL` → `git checkout <hash>` → `npm run build` → `pm2 restart` → restore dump bila perlu.

**Temuan tambahan untuk Fase B**
- Folder `uploads/attendance/` bersifat state runtime: harus dipindah/dicadangkan terpisah (rsync/backup), dan bila kelak multi-instance perlu object storage.
- `uploads/` sudah di `.gitignore`; aset demo yang ter-track tidak terpengaruh.
- GPS hanya aktif di HTTPS/localhost; akses lewat IP LAN tidak memberi lokasi (fallback wajib keterangan + foto).


### J — Laporan bulanan per pelanggan / instansi (SELESAI 14 Des 2026)

**Hasil BUILD (14 Des 2026):**
- Backend: `buildReportSummary(from, to, filter)` + `normalizeFilter`, `orderFilterSql`, `paymentFilterSql`, `groupFilterSql` (parameterized).
  Filter diterapkan pada **18 query** (payments, orders, top products, designers/operators/finishers, pipeline, orders detail, item rows, print runs, group items).
  `payroll` & `absensi` **tetap global** dan diberi catatan di CSV/PDF/UI.
- Route: `GET /reports/summary|export.csv|export.pdf` menerima `customer_id` (divalidasi → 400 bila tidak ada) dan `q` (maks 80 karakter).
  Nama berkas ekspor memuat label pelanggan; header PDF menampilkan "Pelanggan: …" + periode.
- UI `ReportsPage`: pencarian + dropdown pelanggan (data `/api/customers`), badge filter aktif, catatan payroll global, filter tersimpan di URL (`customer_id`).
- Uji: 13 unit test baru (**70 total**), 10 kasus E2E baru (**57 total**), skrip `check-reports-filter` (pilih pelanggan → label, URL, nama unduhan).
- Verifikasi: `check` ✅ · `test` 70/70 ✅ · E2E 57/57 ✅ · visual 24/24 ✅ · gelap 22/22 ✅ · responsif 0 temuan ✅ · alur mobile/WA/chunk ✅.
- Baseline visual `reports`, `attendance`, `whatsapp` disegarkan (perubahan halaman + data sensitif waktu/GPS) — diperiksa bukan regresi tak diinginkan.

**Pertanyaan pemilik**: owner ingin mengunduh laporan **per bulan** berdasarkan **instansi / nama pelanggan**.

| Fakta audit (14 Des 2026) | Bukti |
|---|---|
| Owner boleh unduh laporan | `GET /api/reports/summary`, `/reports/export.csv`, `/reports/export.pdf` → `allow(owner, admin)` |
| Periode bulanan sudah ada | preset "Bulan Ini"/"Bulan Lalu" + input `from`/`to` di `ReportsPage.tsx`; `normalizeReportRange()` |
| Format | CSV (`buildReportCsv`) & PDF (`streamReportPdf`); CSV memuat kolom **Pelanggan** & **Perusahaan** per order |
| **Belum ada filter pelanggan** | `buildReportSummary(rawFrom, rawTo)` hanya 2 parameter; seluruh query agregat tanpa `customer_id`/`company`; UI tanpa kontrol pelanggan |
| Alternatif sementara | `/api/orders/export.csv?from=YYYY-MM-01&to=YYYY-MM-31&q=<instansi>` (mendukung `q`, `from`, `to`, `status`, `payment_status`, `overdue`) — daftar order, **bukan** laba rugi (tanpa HPP/laba/material/payroll) |

**Kesimpulan**: "per bulan" bisa; "khusus instansi/nama pelanggan" belum pada laporan laba rugi. Sementara: filter kolom Perusahaan di Excel, atau ekspor order dengan `q`.

**Tujuan**: owner/admin dapat mengunduh laporan laba rugi CSV/PDF untuk **satu pelanggan / satu instansi** pada rentang bulan tertentu, dengan angka agregat yang konsisten.

**Ruang lingkup (usulan BUILD):**
1. Parameter `customer_id` dan/atau `q` pada 3 endpoint laporan + `buildReportSummary(from, to, filter)`.
2. Terapkan filter ke **semua** query agregat terkait: `orders`, `order_items`, `payments`, `print_runs`/`print_group_items`, top products, designers/operators/finishers (join orders). `attendance` & `payroll` diputuskan **tetap global** (biaya internal) atau diberi catatan.
3. `ReportsPage.tsx`: pencarian/dropdown pelanggan + instansi (data `/api/customers`), sinkron preset tanggal & URL params, label filter aktif.
4. Nama berkas ekspor memuat identitas pelanggan (mis. `laporan-PT-X-2026-12-01_sd_2026-12-31.csv`); header PDF mencantumkan filter.
5. Tanpa filter → perilaku **identik** dengan sekarang (kompatibel, aman untuk regresi).

**Di luar ruang lingkup**: multi-pelanggan, filter per divisi internal, .xlsx asli, jadwal kirim otomatis, perubahan skema DB, perubahan `deploy/*`.

**Catatan arsitektur**: satu objek `filter = { from, to, customerId?, query? }`; hanya **parameterized query**; `customerId` → `AND o.customer_id=?`; `q` → `AND (c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)`; `payments` harus di-join ke `orders` (titik paling rawan).

**Risiko & mitigasi:**
| Risiko | Mitigasi |
|---|---|
| Agregat tidak konsisten (omzet terfilter, HPP/payroll tidak) | Inventaris 20 query `buildReportSummary`, putuskan satu per satu |
| Regresi laporan existing | Tanpa filter hasil identik; uji banding sebelum/sesudah |
| SQL injection | Parameterized query |
| Nama instansi beda ejaan | Utamakan `customer_id`; `q` hanya pembantu |
| Basis tanggal beda | Dokumentasikan `DATE(o.created_at)` & `payments.date` seperti sekarang |

**Kriteria keberhasilan**: pilih "Desember 2026" + pelanggan → CSV/PDF hanya memuat order pelanggan itu; total omzet/HPP/laba cocok dengan detail; tanpa filter identik; nama file & header PDF memuat filter; unit/integrasi/E2E 47/47/visual 24/24 & 19/19/responsif hijau.

**Urutan kerja**: PLAN (dokumen ini) → sahkan → ARSITEKTUR (diagram alur filter + inventaris query) → BUILD (backend → ekspor → UI → uji) → laporan + `git status`, **belum di-commit**.


### K — Daftar transaksi per pelanggan + item (SELESAI 14 Des 2026)

**Permintaan pemilik**: pada ekspor laporan, "DAFTAR TRANSAKSI" untuk semua transaksi disusun **per pelanggan**, lalu **item** di bawah setiap order.

**Yang dibangun:**
- `groupTransactionsByCustomer(ordersDetail, itemsByOrder)` (fungsi murni, diekspor): urut `instansi → nama → tanggal → id`; menghitung subtotal per pelanggan (order, total, dibayar, sisa, HPP, laba kotor).
- `report.transactions` + `report.customers_rekap` tersedia di API ringkasan.
- `orders_detail` kini membawa `customer_id`; `itemRows` menambah `finishing_name`, `unit_price`, `notes`, `status`.
- **CSV**: tabel DAFTAR TRANSAKSI memakai kolom `LEVEL` (`CUSTOMER` / `ORDER` / `ITEM`), baris subtotal pelanggan, dan baris **GRAND TOTAL**; uang numerik tanpa pemisah ribuan.
- **PDF**: sub-header pelanggan (jumlah order, total, laba), baris order, lalu baris item (ukuran, qty, finishing); batas keras 120 order dihapus, paginasi per baris.
- Totalnya konsisten: `Σ ORDER = Σ CUSTOMER = GRAND TOTAL = profit_loss.sales`.

**Verifikasi:** unit 8 kasus baru (**78 total**), E2E 11 kasus baru (**67 total**), `check` ✅, `build` ✅, visual 24/24 ✅, gelap 22/22 ✅, responsif 0 temuan ✅, alur mobile/WA/chunk ✅.
Baseline `whatsapp` disegarkan (konten chat/waktu real-time), bukan regresi.


### L — Nota gabungan per pelanggan (SELESAI 14 Des 2026)

**Permintaan pemilik**: cetak nota untuk pelanggan yang sama dengan **lebih dari satu order** (boleh campur lunas & belum lunas) — pelengkap pembayaran gabungan (`/payments/bulk`).

**Yang dibangun:**
- `nota.js`: `drawNotaContent()` dipisah dari pembuat dokumen; `streamCombinedNotaPdf(orders, customer, settings, res, docNumber)` membuat PDF:
  - **Halaman ringkasan** berjudul NOTA GABUNGAN dengan nomor `GAB-YYMMDD-<idPelanggan>`, data pelanggan, tabel daftar nota (no nota, tanggal, produksi, status bayar, total, dibayar, sisa), jumlah nota lunas/belum, total tagihan, total dibayar, total sisa.
  - **Halaman per nota** (salinan nota masing-masing: QR, barcode, item, pembayaran) — konsisten dengan nota tunggal.
- Endpoint `GET /api/orders/nota-gabungan.pdf?order_ids=1,2,3` (`allow admin, owner`): semua nota harus milik **satu pelanggan** (lintas pelanggan → 400), maksimal 50 nota, nota `dibatalkan` ditolak, validasi order tidak ada → 404; audit `cetak_nota_gabungan`.
- **Perbaikan bonus**: footer nota di y=780 (di luar batas cetak PDFKit) menyebabkan **2 halaman kosong** pada setiap nota tunggal; dipindah ke y=758 → nota tunggal kini tepat 1 halaman.
- UI **Tagihan & Nota**: checkbox kini tersedia untuk semua nota non-batal (termasuk **lunas**) agar bisa dipilih untuk nota gabungan; tombol **Nota Gabungan** di bulk bar; peringatan bila memilih lintas pelanggan; tombol **Bayar terpilih** hanya memproses nota belum lunas (`payableSelected`).

**Verifikasi:** E2E +8 kasus (**75 total**): nota gabungan 200 %PDF 3 halaman untuk 2 order, lintas pelanggan 400, tanpa order 400, desainer 403, tanpa login 401; `check-attendance-ui` kini membaca koordinat kantor dari API (tidak hardcode).
Skrip baru `scripts/check-combined-nota.mjs` (UI: pilih nota lunas+belum → unduh `nota-gabungan-*.pdf`, peringatan lintas pelanggan, Bayar terpilih nonaktif untuk nota lunas).
Verifikasi: `check` ✅ · unit 78/78 ✅ · E2E 75/75 ✅ · visual 24/24 ✅ · gelap 22/22 ✅ · responsif 0 temuan ✅ · mobile/WA/laporan/absensi/chunk ✅.


### M — Template WhatsApp profesional 2 gaya + URL otomatis (SELESAI 15 Des 2026)

**Permintaan pemilik**: template WhatsApp profesional, alamat URL mengikuti Pengaturan Super Admin (bukan localhost/demo), 2 gaya bahasa agar admin bisa memilih, dan fungsi membuat template baru untuk role admin.

**Yang dibangun:**
- `server/wa-template-defaults.js`: 9 tipe pesan × 2 gaya (**Formal** sapaan "Yth. Bapak/Ibu" dan **Santai** sapaan "Halo Kak") = 18 template bawaan; memakai variabel `{perusahaan}`, `{alamat}`, `{telepon}`, `{link_nota}`, `{link_acc}`, `{link_pdf}`, `{tanda_tangan}` — tanpa nama toko hardcode, tanpa localhost/emoji.
- `server/wa-templates.js`: engine render (variabel + pembersih placeholder tak dikenal + tanda tangan otomatis), lookup template kustom/global, `appUrlOf()` dari `settings.app_url`, dan `appUrlWarning()` bila masih lokal.
- Tabel baru `wa_templates` (tipe, gaya, nama, isi, aktif, sistem) + setting `wa_default_style`; seed 18 template bawaan saat inisialisasi DB.
- `helpers.js`: `buildMessage()`/`buildAndQueueWa()` memakai engine template (gaya per pesan atau default) — termasuk `style` dan `template_id`. `wa-crm.js`: pengingat jatuh tempo otomatis memakai template bawaan sesuai gaya default atau teks kustom bila diisi.
- API (admin/owner): `GET /api/wa/templates`, `POST /api/wa/templates`, `PUT /api/wa/templates/:id`, `DELETE /api/wa/templates/:id` (template bawaan tidak dapat dihapus), `POST /api/wa/templates/preview`, `PUT /api/wa/template-settings` (gaya default). Semua perubahan tercatat di audit log.
- UI: tab **Template Pesan** di WhatsApp Center (pilih gaya default, filter tipe/gaya, tabel template, modal buat/ubah dengan chip variabel + pratinjau, hapus template kustom, peringatan bila `app_url` masih lokal). Modal **Kirim WhatsApp** di detail order menampilkan pilihan **Gaya bahasa** dan **Template khusus** per pesan.

**Verifikasi:** unit +12 (**90 total**), E2E +12 (**87 total**), skrip UI baru `scripts/check-wa-templates.mjs` (semua lolos), `check` ✅ · `build` ✅ · visual 24/24 ✅ · gelap 22/22 ✅ · responsif 0 temuan ✅ · mobile/WA/absensi/nota gabungan/laporan/chunk ✅.


### N — Absensi realtime, state machine masuk/pulang, izin/sakit/cuti & kehadiran divisi (SELESAI 16 Des 2026)

**Permintaan pemilik**: Clock In dulu → tersimpan → Clock In nonaktif, hanya Clock Out aktif → setelah Clock Out selesai; semua data absensi diperbarui realtime tanpa refresh halaman dan input langsung muncul di form; form keterangan & foto disembunyikan bila dalam radius dan wajib bila di luar radius/GPS gagal; data absensi muncul di halaman divisi (admin, desainer, operator cetak, finishing, advertising); staf dapat menandai izin/sakit/cuti sendiri multi-hari (cuti status terpisah, lampiran wajib untuk sakit).

**Yang dibangun:**
- **State machine** (`server/attendance.js` + `routes-attendance.js`): `attendancePhase()` (`belum_masuk` → `sudah_masuk` → `sudah_pulang`, serta `izin/sakit/cuti/libur` memblokir keduanya); `validateClockAction()` menolak dengan **409 Conflict** + `state` bila Clock Out sebelum Clock In, Clock In kedua, Clock Out kedua, atau saat hari tercatat izin/sakit/cuti/libur. Foto yang telanjur diunggah dibersihkan bila permintaan ditolak/validasi gagal. Response clock menyertakan `record`, `state`, `phase`.
- **Form bersyarat radius** (`AttendancePage.tsx`): dalam radius (GPS ok + kantor terkonfigurasi + akurasi memenuhi) → field keterangan & foto tidak dirender dan tidak dikirim; di luar radius/GPS gagal/kantor belum diatur → field muncul dan wajib (keterangan ≥10 karakter + foto) sebelum tombol aktif. Berlaku untuk Clock In dan Clock Out.
- **Realtime SSE**: event `attendance:updated` (broadcast ke admin/owner/super_admin + user terkait) dari clock, input manual admin, penandaan izin/sakit/cuti, dan pembatalan; event `attendance:settings` saat owner mengubah lokasi/radius/akurasi. Klien (`AttendancePage` + `DivisionAttendance`) mem-patch state lokal lebih dulu lalu refetch senyap (debounce 250 ms), polling fallback 45 detik + refresh saat tab aktif; draft baris admin yang sedang diedit (`dirtyRef`) tidak ditimpa dan memunculkan tombol **Terapkan Pembaruan**.
- **Rekap & kartu absensi**: baris user tanpa record ditandai **"Belum tercatat"** (tanpa auto-alpha di DB); statistik dihitung dari gabungan user + record (hadir/sedang kerja, izin/sakit/cuti, alpha/belum tercatat); durasi kerja tampil; kartu **Absensi Saya** semua 5 role menampilkan Masuk/Keluar/Durasi + **Riwayat 7 Hari Terakhir** dari `/api/attendance/me` (endpoint diperluas dengan `recent` + `phase`); sumber `today` admin disamakan ke `mine.today`; tombol "Lokasi Kantor" hanya untuk owner/super_admin.
- **Izin / sakit / cuti multi-hari**: tombol **Ajukan Izin / Sakit / Cuti** (tanggal mulai–selesai, keterangan wajib, lampiran; **lampiran sakit wajib**); `POST /api/attendance/leave` langsung menyimpan (tanpa persetujuan) dan meng-upsert baris `attendance` seluruh tanggal; `DELETE /api/attendance/leave/:id` untuk membatalkan penandaan milik sendiri hari ini/mendatang selama belum ada jam absen; tanggal yang sudah punya jam absensi ditolak 409 (koreksi admin lewat tabel Simpan); maks 30 hari; tanggal lampau ditolak (koreksi admin).
- **Skema & keamanan**: migrasi berversi `2026-12-16-01` menambah nilai **`cuti`** pada ENUM `attendance.status` + kolom **`leave_proof_url`**; folder lampiran izin/sakit/cuti kini masuk `uploads/attendance/` (privat: 401 tanpa login, hanya admin/owner/pemilik) dan guard memeriksa `leave_proof_url`.
- **Panel Kehadiran Divisi** (`src/components/DivisionAttendance.tsx`): tampil di halaman **Dashboard (Kehadiran Hari Ini), Papan Produksi, Desain, Operator Cetak, Finishing, dan Advertising**; endpoint `GET /api/attendance/division` (admin/owner semua divisi; staf dipaksa hanya divisinya sendiri); menampilkan ringkasan hadir/sedang kerja/sudah pulang/izin-sakit-cuti/belum tercatat + tabel anggota (status, masuk, keluar, durasi, keterangan), realtime via SSE.

**Verifikasi:** `npm run check` ✅ · `npm test` **112/112** ✅ (+22 unit state machine, izin/sakit/cuti, rentang tanggal) · `npm run test:e2e` **100/100** ✅ (14 kasus skenario absensi baru) · `npm run build` ✅ · skrip UI `check-attendance-ui.mjs` (form radius, state machine, izin/sakit multi-hari, batalkan, GPS gagal) ✅ · skrip baru `check-attendance-realtime.mjs` (dua konteks browser: staf clock in/out → tabel admin & panel divisi berubah tanpa reload) ✅ · `check-attendance-roles.mjs` (5 role + panel divisi) ✅ · `test:responsive` 0 temuan ✅ · `check-new-ui-responsive` 0 temuan ✅ · visual terang 24/24 (baseline disegarkan karena panel/riwayat baru) ✅ · tema gelap 22/22 ✅ · mobile/WA/laporan/nota gabungan/template WA/chunk ✅.

### O — Sesi kerja, lembur, uang makan, pengaturan payroll & izin (SELESAI 16 Des 2026)

**Permintaan pemilik**: kasus pulang lalu dipanggil lagi di hari yang sama, serta pulang lintas hari lewat tengah malam/pagi; aturan izin: bila hari ini sudah absen masuk maka izin hari ini tidak bisa (mulai besok/seterusnya); pengaturan lembur/uang makan/payroll dapat diubah **owner & super_admin**.

**Yang dibangun:**
- **Model sesi kerja**: tabel `attendance_sessions` (`check_in_at`/`check_out_at` DATETIME + koordinat/foto/lokasi masuk-pulang, durasi, lembur, uang makan). `attendance` tetap rekap harian 1 baris/user/tanggal dengan kolom baru `session_count`, `total_minutes`, `overtime_minutes`, `meal_count`, `check_out_date`; backfill data lama otomatis (idempoten).
- **State machine berbasis sesi**: Clock In → Clock Out → **Mulai Sesi Baru** (tombol terpisah; Clock In tetap terkunci setelah sesi pertama). Sesi aktif lintas hari hanya bisa Clock Out; Clock Out lintas hari tetap memakai aturan GPS/bukti (dalam radius tanpa form; luar radius/GPS gagal wajib keterangan + foto). Tanpa persetujuan admin; cukup notifikasi + audit + SSE.
- **Durasi & uang makan/lembur**: durasi sesi dipecah per tanggal kalender untuk tampilan rekap harian (`splitSessionByDate`); **lembur & uang makan dibukukan ke tanggal mulai sesi**. Lembur per sesi utuh di atas `normal_hours` (default 8 jam); uang makan otomatis +1 per absen masuk +1 bila satu sesi > ambang (default 10 jam).
- **Pengaturan owner & super_admin**: halaman **Absensi & Payroll** (`/attendance/settings`) berisi Lokasi & Radius Kantor + Aturan Lembur & Uang Makan (mode `sessions`/`overtime`, jam normal, ambang uang makan, nominal per jam, nominal lembur per jam, nominal uang makan, toggle uang makan per absen masuk & bonus > ambang). Endpoint `GET/PUT /api/attendance/payroll-settings` (`allow owner, super_admin`; admin 403), audit + SSE `attendance:settings`.
- **Payroll**: endpoint pratinjau `GET /api/attendance/payroll-preview` + tombol **Hitung dari Absensi** di modal PayrollPage (menampilkan jumlah sesi, durasi, lembur, uang makan, rincian nominal, dan tombol **Pakai Saran**; nominal kosong ditandai belum diatur dan tidak memaksa).
- **Aturan izin**: tanggal yang disentuh sesi (mulai s.d. selesai, termasuk lintas hari) diblokir untuk izin/sakit/cuti; `/attendance/me` mengembalikan `earliest_leave_date` sehingga modal izin otomatis memakai tanggal minimal tersebut + info; server menolak 409 dengan daftar tanggal bentrok. Izin/sakit/cuti menolak tanggal lampau; koreksi admin tetap.
- **UI**: kartu Absensi Saya menampilkan fase `sedang_bekerja`/lintas hari, tombol Clock In/Out/Mulai Sesi Baru, **Sesi Kerja Hari Ini** (masuk, keluar, durasi, lembur, uang makan), riwayat 7 hari dengan jumlah sesi/lembur; tabel admin & panel Kehadiran Divisi menampilkan sesi aktif/status, jumlah sesi, durasi, lintas hari. Reset sesi admin (`POST /attendance` dengan `reset_sessions:true`) untuk koreksi darurat.
- **Migrasi**: `SCHEMA_VERSION 2026-12-17-01` (tabel sesi, kolom agregat, backfill data absensi lama).

**Verifikasi:** `npm run check` ✅ · `npm test` **127/127** ✅ (+15 unit sesi/lembur/uang makan/payroll/izin) · `npm run test:e2e` **110/110** ✅ (sesi ke-2, pengaturan owner/super admin/admin 403, pratinjau payroll, izin diblokir) · `npm run build` ✅ · `check-attendance-ui.mjs` (Clock In → Clock Out → Mulai Sesi Baru, form radius, izin) ✅ · `check-attendance-realtime.mjs` ✅ · `check-attendance-roles.mjs` (termasuk pengaturan lembur owner & pratinjau payroll) ✅ · responsif 0 temuan ✅ · visual 24/24 ✅ · gelap 22/22 ✅ · alur mobile/WA/laporan/nota/template/chunk ✅.


### P–S — Pusat Kendali Admin, Kasir & Piutang, Audit Absensi, WA Massal (SELESAI 16 Des 2026)

**Paket P — Pusat Kendali Admin + Penugasan Produksi**
- Halaman `/command-center` (admin/owner/super admin) berisi kartu klik-cepat & daftar realtime via SSE: order lewat/mendekati deadline, menunggu ACC, piutang berjalan, siap diambil, stok bahan menipis, sesi kerja aktif/luar radius/belum absen, WA pending/gagal, payroll menunggu ACC, order terbaru.
- Penugasan produksi: tabel order aktif dengan pilihan prioritas (`normal`/`express`), deadline, desainer, operator cetak, finishing + ringkasan beban kerja per staf. API `GET /api/admin/command-center`, `GET /api/production/assignments`, `PUT /api/orders/:id/assignment` (validasi role staf, audit, timeline, notifikasi staf, SSE).

**Paket Q — Kasir & Piutang + Kwitansi PDF**
- Halaman `/cashier` (admin/owner): pembayaran harian, verifikasi bukti transfer/QRIS (`PUT /api/payments/:id/verify`), **kwitansi PDF** per pembayaran (`GET /api/payments/:id/receipt.pdf`, modul `server/receipt.js`), closing kas harian (kas awal + tunai vs aktual, selisih; tabel `cash_closings`), daftar piutang + aging (`GET /api/cashier/piutang`).
- BillingPage: tombol cepat **DP 50%** dan **Lunasi (sisa)** di modal pembayaran. Migrasi kolom `payments.verified/verified_by/verified_at`.

**Paket R — Audit/Koreksi Absensi + Kalender Cuti & Hari Libur**
- `GET /api/attendance/audit` menandai sesi luar radius, lintas hari/aktif lintas hari, lembur, uang makan double. Admin/owner dapat **Koreksi** sesi (waktu masuk/keluar baru + alasan) atau **Hapus** sesi (alasan) via `POST /api/attendance/sessions/:id/correct|void`; rekap harian dihitung ulang, audit log + notifikasi karyawan.
- Kalender bulanan cuti/izin/sakit + hari libur di halaman Absensi; CRUD `GET/POST/DELETE /api/attendance/holidays` (tabel `attendance_holidays`; admin/owner; tercatat audit + SSE).

**Paket S — WA Massal & Delivery Report**
- Tab **Kirim Massal & Laporan** di WhatsApp Center: kirim massal berdasarkan filter (status order, pembayaran, lewat deadline, belum lunas, siap diambil) memakai template 2 gaya/template kustom/pesan kustom, **jadwal kirim** (`scheduled_at` + scheduler memproses pesan jatuh tempo), maks 200 target per batch (`batch_id`). API `POST /api/wa/bulk`.
- **Laporan pengiriman** (`GET /api/wa/delivery-report`): total/terkirim/pending/terjadwal/gagal + success rate, rincian per template & sumber, daftar kegagalan terbaru; badge jadwal di Riwayat Pengiriman.
- **Balasan otomatis** (`GET/PUT /api/wa/auto-reply`) saat pesan masuk (teks `{nama}`/`{perusahaan}`/`{tanda_tangan}` atau template) dan **pilihan template di live chat** (`POST /api/wa/templates/render`) yang langsung mengisi kotak balasan.

**Verifikasi:** `npm run check` ✅ · `npm test` **129/129** ✅ (termasuk 2 unit kwitansi PDF) · `npm run test:e2e` **133/133** ✅ (+23 kasus P/Q/R/S) · `npm run build` ✅ · skrip UI baru `check-pqrs-ui.mjs` (pusat kendali, kasir+unduh kwitansi, kalender libur, koreksi sesi, template live chat, tab massal/laporan) ✅ · `test:responsive` 0 temuan ✅ (menambah rute command-center & cashier) · visual terang **27/27** ✅ · tema gelap **25/25** ✅ · alur mobile/WA/laporan/nota/template/absensi/chunk ✅. Baseline visual disegarkan karena halaman baru.


### T — Audit & penguatan role desainer/operator (SELESAI 15 Des 2026)

**Temuan audit (PLAN)**: T-1 `sanitizeForRole()` belum menghapus `approval_token`/`customer_token`/kontak pelanggan (bocor di detail order, antrean desain, scan); T-2 `/orders/scan` memproses QR sensitif untuk semua role; T-3 visual/responsif diuji dengan token admin; T-4 E2E belum memeriksa kontrak response per-role; T-5 sanitasi `stripFinance` terpisah berisiko drift. **Temuan tambahan saat BUILD (T-6)**: `GET /api/customers` & `/api/customers/:id` terbuka untuk semua role login (PII pelanggan + ringkasan order keuangan).

**Yang dibangun:**
- `server/helpers.js` (`sanitizeForRole`): menghapus `approval_token`, `customer_token`, `nota_token`, `verify_token`, `customer_phone/email/address/category` + seluruh field keuangan/payments/qrcodes/links & harga item untuk non-finance (admin/owner/super_admin tetap lengkap).
- `server/routes/orders/shared.js` (`stripFinance`): ikut menghapus seluruh token publik & kontak pelanggan (dipakai daftar order & pickup).
- `server/routes/orders/lookup.js` (`/api/orders/scan`): QR/token sensitif (`qr_verify`, `qr_acc`, `qr_customer`, `nota_token`) ditolak **403** untuk non-admin/owner; scan URL order/no_nota tetap berjalan dengan data tersanitasi.
- `server/core.js`: `GET /api/customers` & `GET /api/customers/:id` dibatasi `admin/owner/super_admin` (menu Pelanggan memang hanya admin/owner).
- **T3 — sentralisasi kebijakan field**: modul baru `server/role-policy.js` (satu sumber kebenaran: `FINANCE_FIELDS`, `PUBLIC_TOKEN_FIELDS`, `CUSTOMER_CONTACT_FIELDS`, `FINANCE_RELATED_FIELDS`, `ITEM_FINANCE_FIELDS`, `sanitizeOrderForRole`, `stripOrderForRole`, `forbiddenFieldsForRole`). `helpers.sanitizeForRole()` & `routes/orders/shared.stripFinance()` kini mendelegasikan ke modul ini sehingga tidak ada drift. Matriks field-per-role: manager (admin/owner/super_admin) = lengkap; desainer = tanpa finance/token/kontak, tetap brief & revisi; operator = tanpa finance/token/kontak + tanpa brief/revisi/attachments & timeline `cetak`; finishing = sama tanpa brief/revisi/attachments & timeline `finishing`; advertising = tanpa finance/token/kontak.
- Uji baru: `tests/role-sanitize.test.js` (5 unit), E2E +9 kasus Paket T (total 143), skrip baru `scripts/check-designer-operator-roles.mjs` (API sanitasi & 403, tombol ACC/Revisi tersembunyi untuk desainer, redirect `/billing` & `/design` lintas role, tanpa overflow di desktop/tablet/mobile, konsol bersih + screenshot `.screenshots/role-audit/`).

**Verifikasi:** `npm run check` ✅ · `npm test` **137/137** ✅ (+8 unit sanitasi & role-policy) · `npm run test:e2e` **143/143** ✅ · `npm run build` ✅ · `check-designer-operator-roles.mjs` ✅ (API+UI 2 role × 3 viewport) · alur uji existing (absensi, WA, laporan, nota gabungan) tidak berubah kontrak admin.


### U — Hardening endpoint bersama role produksi/advertising (SELESAI 15 Des 2026)

**Temuan lanjutan audit (T):** endpoint bersama masih terbuka untuk semua role login: `GET /api/users` (email, telepon, **gaji pokok**), `GET /api/settings` (termasuk token gateway WA & bank), `GET /api/products` & `/api/finishings` (harga & HPP), `GET /api/materials`/`offcuts`/`material-movements` (harga bahan), dan `POST /api/upload` (semua role).

**Perbaikan:**
- `GET /api/users` → hanya `admin/owner/super_admin` (dipakai Payroll & Settings).
- `GET /api/settings` → hanya `admin/owner/super_admin`; halaman publik/Surat Jalan Advertising memakai `GET /api/public/settings` (data identitas perusahaan saja).
- `GET /api/products` & `/api/finishings` → hanya `admin/owner/super_admin` (katalog & form order admin).
- `GET /api/materials`, `/api/offcuts`, `/api/material-movements` → `admin/owner/operator_cetak` (operator tetap bisa produksi & stok).
- `POST /api/upload` → hanya `admin/owner/super_admin` (satu-satunya pemakai: form buat order).
- Tidak ada perubahan perilaku untuk admin/owner; tidak ada migrasi DB.

**Verifikasi:** `npm run check` ✅ · `npm test` **137/137** ✅ · `npm run test:e2e` **147/147** ✅ (+4 kasus Paket U) · `npm run build` ✅ · `check-designer-operator-roles.mjs` ✅ (+ pemeriksaan akses users/settings/katalog/bahan/upload & advertising public settings).


### V — Perbaikan alur stok bahan role operator (SELESAI 15 Des 2026)

**Temuan audit role operator (stok bahan):** (1) operator tidak bisa restock dari UI karena tombol Restock di `StockPage` hanya `admin/super_admin` padahal API mengizinkan operator; (2) input koreksi kosong mengirim `0` dan menonaktifkan roll; (3) owner ditolak API restock/PUT bahan; (4) roll habis (`active=0`) tidak muncul di modal koreksi operator; (5) log koreksi tanpa arah (+/−) & catatan; (6) offcut baru tidak terkait roll & edit offcut tanpa movement; (7) `price_per_m` ikut terkirim ke operator; (8) tombol Koreksi Stok tersembunyi di tab 3 tanpa penjelasan di menu Stok Bahan.

**Perbaikan:**
- **Izin stok**: `POST /materials/:id/restock`, `PUT /materials/:id`, `POST/PUT /offcuts` → `admin`, **`owner`**, `operator_cetak` (master bahan `POST /materials` = admin/owner).
- **UI Stok Bahan**: tombol **Restock** tampil untuk operator (dan owner); **Tambah Bahan** hanya admin/owner; banner petunjuk untuk operator; `Restock` mencatat catatan + audit.
- **Modal Koreksi Stok Operator**: memakai seluruh bahan (termasuk roll **HABIS/nonaktif**, restock mengaktifkan kembali), field **Catatan koreksi** untuk roll, **validasi** angka ≥ 0 (input kosong/NaN ditolak tanpa mengubah stok), pilihan **bahan roll asal** untuk offcut baru.
- **Server validasi & log**: `PUT /materials/:id` & `PUT /offcuts/:id` memvalidasi angka; movement koreksi mencatat teks arah & selisih (`3m → 10m (+7m)`) + catatan operator; edit offcut mencatat `material_movements`; harga `price_per_m` dihapus dari response `/api/materials` & payload `/api/operator/*` untuk operator.
- Test: E2E +7 kasus (**154 total**) & `check-designer-operator-roles.mjs` (+11 pemeriksaan UI/API stok operator).

**Verifikasi:** `npm run check` ✅ · `npm test` **137/137** ✅ · `npm run test:e2e` **154/154** ✅ · `npm run build` ✅ · `check-designer-operator-roles.mjs` ✅ (restock, validasi koreksi, roll habis, offcut, tanpa harga).


### W — Sketsa rekomendasi penataan cetak & pratinjau Selesai Print (SELESAI 15 Des 2026)

**Permintaan pemilik**: sketsa/pratinjau rekomendasi penataan otomatis sesuai item yang dipilih untuk grup cetak; setelah dipilih, saat operator menekan **Selesai Print** muncul popup dengan pratinjau layout penataan di bagian paling bawah. **Gap potong ditentukan sendiri oleh operator.**

**Yang dibangun:**
- `src/lib/printLayout.ts`: engine murni deterministik shelf-packing (tanpa dependensi), satuan internal cm; input item kotor (netto + ekstra finishing) + qty; 3 mode rekomendasi (`padat`, `urutan`, `rotasi`); toggle rotasi 90°; gap potong 0–10 cm; batas 200 salinan; output placements (x,y,w,h,rotated,color), `used_length_m`, `used_width_m`, `gross_m2`, `netto_m2`, `waste_m2`, `efficiency`, `warnings`, `items`; plus `validatePrintLayoutShape()` untuk validasi struktural.
- `src/components/PrintLayoutPreview.tsx`: sketsa SVG responsif (roll + kotak item berwarna, label, garis panjang terpakai, statistik & legenda, peringatan) — dipakai di panel Grup Baru dan popup Selesai Print.
- **OperatorPage**: panel **Grup Baru** menambah pilihan **Bahan roll**, input **Gap potong (cm)**, pilihan **Mode penataan**, checkbox **Rotasi 90°**, dan sketsa **live** yang menghitung ulang saat item/qty/gap/mode berubah; `createGroup` mengirim `material_id` + `layout`. **Popup Selesai Print** menampilkan **snapshot layout yang dipilih** di bagian bawah; `Panjang terpakai` otomatis diisi dari `layout.used_length_m` (dan `lebar` dari `layout.material_width_m`).
- **Backend** (`routes-production.js`): `validateGroupLayout()` memvalidasi lebar/gap/item/qty/overlap/lebar roll dan menghitung netto/gross/efisiensi; `POST /operator/groups` menyimpan `print_groups.layout_json`; `groupDetail()` mengembalikan `layout` ter-parse; `POST /operator/groups/:id/complete` menyimpan snapshot `layout_json` ke `print_runs`; grup lama tanpa layout tetap kompatibel.
- **Migrasi** `SCHEMA_VERSION 2026-12-21-01`: kolom `layout_json TEXT NULL` pada `print_groups` & `print_runs`.

**Verifikasi:** `npm run check` ✅ · `npm test` **150/150** ✅ (+13 unit engine/validasi layout) · `npm run test:e2e` **157/157** ✅ (+3 kasus layout: invalid 400, tersimpan di grup, snapshot di print run) · `npm run build` ✅ · skrip UI baru `check-print-layout-ui.mjs` ✅ (pilih item → sketsa SVG, ubah gap 1→0 cm menghitung ulang panjang 0.61→0.30 m, popup Selesai Print menampilkan snapshot & panjang terpakai otomatis 0.61, mobile 390 tanpa overflow, konsol bersih).

- **Verifikasi akhir**: `npm run check` ✅ · `npm test` **37/37** ✅ · `npm run test:e2e` **35/35** ✅ · `npm run build` ✅ (bundel utama 2.232 kB → ±77 kB) · visual terang 21/21 ✅ · visual gelap 19/19 ✅ · tab WhatsApp 3/3 ✅.

> Perbarui tabel ini setiap paket berubah status. Riwayat lengkap ada di §3.

## 3. Log keputusan

| Tanggal | Keputusan |
|---|---|
| 13 Des | Sinkronisasi repo ke `origin/main` (fast-forward, 7 commit) |
| 13 Des | Perbaikan XAMPP: Apache/MySQL dijalankan via launcher + autostart (tanpa admin) |
| 13 Des | Aturan kerja PLAN → ARSITEKTUR → BUILD, bahasa Indonesia, tanpa pengecualian hotfix |
| 13 Des | Format dokumen: satu `WORKFLOW.md` + tabel status kanonik (bukan dokumen per-perubahan) |
| 13 Des | Larangan commit/push sebelum perintah eksplisit |
| 13 Des | P0: cookie HttpOnly untuk SSE, uploads gambar publik, limiter in-memory, JWT tetap 14 hari |
| 13 Des | Backlog A–F direncanakan lalu disetujui (Gerbang 1) |
| 13 Des | Arsitektur disahkan berurutan: P0, B, A, E, C, D (D5 ditunda), F (F5 opsional), G |
| 13 Des | Audit UI/UX statis (U1–U12) dimasukkan sebagai paket H |
| 13 Des | Semua rencana & aturan plan disimpan di folder proyek, bukan disk C |
| 13 Des | Dokumen final: `dokumen_work_flow_program/RENCANA.md` + `WORKFLOW.md`, path disanitasi |
| 13 Des | **Build dijalankan**: Tahap 0, P0, B, A, E, C, F1–F4, G selesai; D ditunda (risiko cascade tanpa uji visual); H sebagian (komponen a11y/skeleton/konfirmasi) |
| 13 Des | Verifikasi build: `npm run check` hijau · `npm test` 37/37 · `npm run test:e2e` 35/35 · `npm run build` sukses (bundle utama 2.232 kB → ±77 kB) |
| 13 Des | Perbaikan mikro: `EADDRINUSE` kini menghasilkan pesan jelas + `exit 1` tanpa stack (`server/core.js`, `server/index.js`); stack hanya saat `DEBUG=1` |
| 13 Des | D0: harness uji visual Playwright (browser di `.cache/`, di luar git) — baseline 19 screenshot, determinisme 19/19 |
| 13 Des | D1: `styles.css` dipecah menjadi 6 partial (`src/styles/part-0N.css`) — uji visual 19/19 cocok (0,000%) |
| 13 Des | H2: `ConfirmDialog` dipakai untuk hapus tugas advertising; H1: `ErrorState` diterapkan di halaman Order |
| 13 Des | Build lanjutan: D1 (CSS), D2 (History/Automation), D3 (routes), D4 (PhotoGrid/SketchGrid), H1 (19 halaman), H2 (4 aksi), H3 (`Section`), H4 v1–v2 (dark mode) |
| 14 Des | **D5 DICABUT** — `server/mock-db.js` tidak dipecah; mode mock tetap demo-only |
| 14 Des | **F5 DICABUT** — HTTPS/HSTS tidak dikerjakan; panduan certbot tetap di `DEPLOY_VM.md` §7, mitigasi R3 dipertahankan |
| 14 Des | Perbaikan blank-page: ErrorBoundary + 404 aset + cache immutable/no-cache + build id di health; uji chunk-recovery lulus |
| 14 Des | Audit responsif desktop/tablet/mobile: 0 overflow & 0 error konsol; tap-target mobile dinaikkan ke ≥36px |
| 14 Des | `loginLimiter` 10 → 30/10 menit per IP (kantor ber-NAT); skrip test:responsive & cek alur mobile ditambahkan |
| 14 Des | Absensi GPS Fase A: kolom lokasi/foto, settings kantor+radius, endpoint clock/lokasi/me, UI GPS, foto privat |
| 14 Des | Fase B (deploy AWS) dicatat sebagai rencana tertunda, termasuk kewajiban `TZ=Asia/Jakarta` |
| 14 Des | Paket J dicatat: laporan bulanan per pelanggan/instansi belum ada; alternatif sementara `/api/orders/export.csv?from&to&q` |
| 14 Des | Paket J SELESAI: filter pelanggan/instansi pada laporan summary/CSV/PDF, UI dropdown + URL, 13 unit & 10 E2E baru |
| 14 Des | Paket K SELESAI: daftar transaksi dikelompokkan per pelanggan + item di CSV (LEVEL CUSTOMER/ORDER/ITEM, GRAND TOTAL) dan PDF |
| 14 Des | Paket L SELESAI: nota gabungan per pelanggan (PDF ringkasan + nota) endpoint + UI Tagihan; perbaiki 2 halaman kosong nota tunggal |
| 15 Des | Audit UI baru desktop/tablet/mobile: tap-target filter laporan & tombol Nota Gabungan dinaikkan ke ≥36px; 0 temuan |
| 15 Des | Paket M SELESAI: template WhatsApp 2 gaya (Formal/Santai), 18 template bawaan, CRUD template admin/owner, URL otomatis dari app_url Pengaturan + peringatan URL lokal |
| 15 Des | Template jatuh tempo otomatis memakai gaya default/template kustom; teks lama beremoji dikosongkan agar template profesional berlaku |
| 15 Des | Paket N dicatat (dikerjakan 16 Des 2026): absensi state machine masuk→pulang (in/out tidak bisa diulang) + realtime SSE tanpa refresh halaman (patch lokal + refetch senyap, jaga draft kotor) |
| 15 Des | Paket N: tabel admin menandai "Belum tercatat" untuk user tanpa record (tidak auto-alpha di DB); koreksi lewat Simpan admin; sumber tanggal dari server WIB |
| 15 Des | Temuan audit absensi: belum ada event SSE absensi, jam pulang tidak pernah tercatat karena data seed kedaluwarsa + aturan bukti GPS, Clock Out tanpa Clock In membuat baris baru |
| 16 Des | Paket O dicatat (SESI KERJA): tabel `attendance_sessions`; Clock In → Clock Out → **Mulai Sesi Baru**; sesi lintas hari (Clock Out tetap cek GPS/bukti); durasi harian dipecah per tanggal kalender (tampilan), lembur & uang makan dihitung per sesi utuh |
| 16 Des | Paket O aturan payroll: mode `sessions` / `overtime`; 1 sesi > 8 jam → selisih lembur; uang makan otomatis +1 per absen masuk +1 bila sesi > 10 jam (nominal/rate diatur nanti); pratinjau payroll di PayrollPage; semua pengaturan dapat diubah **owner & super_admin** |
| 16 Des | Paket O aturan izin: bila hari/tanggal disentuh sesi kerja (termasuk lintas hari), izin/sakit/cuti diblokir dan tanggal minimal izin maju otomatis; tanpa persetujuan admin; batas >16 jam tidak dipakai |
| 16 Des | Paket N SELESAI: state machine absensi (409), SSE realtime `attendance:updated`/`attendance:settings`, form keterangan/foto bersyarat radius, izin/sakit/cuti multi-hari + migrasi `cuti`/`leave_proof_url`, panel Kehadiran Divisi |
| 16 Des | Uji paket N: unit 112, E2E 100, skrip UI absensi (form radius/state machine/izin multi-hari) & realtime dua-konteks + role/panel divisi lulus; baseline visual disegarkan |
| 16 Des | Paket O SELESAI: sesi kerja `attendance_sessions` (Clock In → Clock Out → Mulai Sesi Baru, lintas hari), split durasi harian, lembur >8j/sesi, uang makan per absen masuk + bonus >10j, pengaturan payroll owner & super admin, pratinjau payroll, izin diblokir pada tanggal bersesi |
| 16 Des | Uji Paket O: unit 127, E2E 110, UI absensi/realtime/role+payroll lulus; baseline visual disegarkan |
| 16 Des | Paket P dicatat: **Pusat Kendali Admin** (kokpit harian: deadline, ACC, piutang, stok, absensi, WA gagal) + **Penugasan & antrean produksi** (prioritas, penugasan desainer/operator/finisher, janji selesai) |
| 16 Des | Paket Q dicatat: **Kasir & piutang** (closing kas harian, verifikasi bukti transfer, uang muka, **kwitansi PDF**, kirim kwitansi via WA) |
| 16 Des | Paket R dicatat: **Audit/koreksi absensi** (tinjauan luar radius/lintas hari/uang makan, koreksi sesi + alasan, kalender cuti & hari libur) |
| 16 Des | Paket S dicatat: **WA massal & delivery report** (kirim berdasarkan filter, pilih template di live chat, status kirim/gagal gateway, jadwal pesan, balasan otomatis) |
| 16 Des | Paket P SELESAI: Pusat Kendali Admin realtime + penugasan/prioritas/deadline & beban kerja produksi |
| 16 Des | Paket Q SELESAI: Kasir & piutang, verifikasi pembayaran, closing kas harian, kwitansi PDF, DP 50% cepat |
| 16 Des | Paket R SELESAI: audit & koreksi/hapus sesi absensi beralasan + kalender cuti & hari libur |
| 16 Des | Paket S SELESAI: WA massal terjadwal, delivery report, balasan otomatis, pilih template di live chat |
| 16 Des | Audit rencana: dokumen dirapikan (basis sinkron `944588b`, status VM, jumlah rute/tabel, Fase B sebagian) + skrip `deploy/backup.sh` (DB + uploads) |
| 15 Des | Paket T dicatat dari audit role desainer/operator: T-1 token publik & data kontak bocor di response internal, T-2 QR sensitif di `/orders/scan`, T-3 visual/responsif belum diuji dengan token role, T-4 kontrak response belum diuji, T-5 sanitasi terpisah |
| 15 Des | Seeder data dummy ditambahkan: `npm run db:seed:dummy` (pelanggan, order+item+pembayaran+timeline, WA, absensi lampau; penanda DMY-/[DUMMY]; opsi --orders/--items-per-order/--days/--attendance-days/--seed/--append/--clean-only/--force; guard production) |
| 15 Des | Paket W selesai: sketsa rekomendasi penataan cetak (engine shelf-packing 3 mode, gap potong diatur operator 0–10 cm, rotasi 90°) + snapshot layout di popup Selesai Print & `print_runs.layout_json`; migrasi `2026-12-21-01`; unit 150, E2E 157 |
| 15 Des | Paket V selesai: operator/owner dapat restock & koreksi stok via Stok Bahan; validasi input koreksi; log koreksi arah/catatan; roll habis & offcut terkait; harga bahan tidak dikirim ke operator; E2E 154 |
| 15 Des | Paket U selesai: endpoint bersama dibatasi — `/api/users` & `/api/settings` admin/owner; `/api/products`/`finishings` admin/owner; materials/offcuts/movements admin/owner/operator; `/api/upload` admin/owner; Surat Jalan advertising pakai `/api/public/settings`; E2E 147 |
| 15 Des | Paket T3 selesai: `server/role-policy.js` menjadi sumber tunggal matriks field per role; sanitizeForRole & stripFinance mendelegasikan; unit 137 |
| 15 Des | Paket T SELESAI: sanitizeForRole & stripFinance hapus semua token publik + kontak + finance; scan QR ACC/verify/customer/nota ditolak 403 non-manager; temuan T-6 `GET /api/customers(/:id)` dibatasi admin/owner; unit 134, E2E 143, skrip UI role 2 peran × 3 viewport lulus |
| 16 Des | Status: seluruh paket (Tahap 0–W) selesai kecuali D5 & F5 (dicabut); Paket T–W **belum di-commit**; VM sudah di `58eba34` |

| 15 Des | Keputusan pemilik untuk izin/sakit: staf menandai sendiri (tanpa approval), status **cuti** terpisah (enum + migrasi), lampiran **wajib untuk Sakit**, pengajuan **multi-hari**; staf dapat membatalkan tandanya untuk hari ini/mendatang |

## 4. Rencana per paket

### P0 — Keamanan
Tujuan: menutup 7 celah tanpa mengubah alur bisnis/DB/dependensi.
Lingkup: JWT wajib di produksi (fail-fast) · `auth()` Bearer **atau** cookie `reffo_session`, hapus `?token=` · SSE via cookie · `POST /api/auth/logout` · CORS whitelist `APP_URL`+`CORS_ORIGINS` · `/uploads` gambar publik & ekstensi sensitif wajib auth · limiter in-memory (login 10/10 menit, publik 120/menit) · error handler tersanitasi (500 generik, multer 400, ukuran 413) · hapus `canDownloadInternal`.
Kriteria: produksi tanpa `JWT_SECRET` gagal start; `/api/events` tanpa cookie 401; origin asing tanpa `ACAO`; login ke-11 → 429; uploads `.tif` 401 & gambar 200; E2E 35/35.

### B — Test suite
Tujuan: verifikasi otomatis sebelum tiap build/sinkronisasi.
Lingkup: Vitest + Supertest (unit/integrasi in-process lewat `app` dari `core.js`, `vi.mock('./db.js')`); E2E black-box via `scripts/run-e2e.mjs` (spawn server, `DB_NAME=reffo_test`, port acak) + `scripts/e2e-order.mjs`; `npm test`, `npm run test:e2e`; cleanup artefak.
Kriteria: ≥20 kasus unit/integrasi hijau, E2E 35/35, idempoten 2×, DB produksi tak tersentuh.
Dampak: `package.json`/`package-lock.json` (devDeps) → `sync-github.sh` akan `npm install`.

### A — Data & seeder
Tujuan: DB existing ter-update tanpa reset; demo tidak memblokir produksi.
Lingkup: `SEED_USERS` + `ensureSeedUsers()` dengan flag `SEED_DEMO_USERS` (default off di produksi) · grup demo `menunggu` (bukan `proses`) · tabel `schema_migrations` + `SCHEMA_VERSION` (gating `ensureColumns`) · `db_mode` di `/api/health` · log mock yang jelas.
Kriteria: `db:reset` 2× idempoten, 7 user, nol grup `proses`, DB existing produksi tidak dapat akun demo tanpa flag.

### E — Kerapian repo & dokumen
Tujuan: repo bersih, dokumentasi sesuai kenyataan, sinkronisasi aman.
Lingkup: `.gitignore` (+`uploads/`, +`!.env.example`, +`coverage/`, +`.opencode/`) · `.env.example` 14 variabel · README disinkronkan (`npm run dev`, akun advertising, hapus tautan `/verify`, tambah `/about`) · `DEPLOY_VM.md` (APP_URL/HTTPS, backup DB, `.env.example`) · `AGENTS.md` · folder dokumen.
Kriteria: `git status` tak menampilkan file runtime `uploads/`; semua tautan README menuju rute aktif; `.env.example` tidak terabaikan.

### C — Performa bundle
Tujuan: hilangkan warning ukuran & percepat muat.
Lingkup: `React.lazy` + `Suspense` per rute · dynamic import `xlsx-js-style`, `html5-qrcode`, `qrcode` · `manualChunks` konservatif (vendor-react, vendor-icons).
Kriteria: tidak ada chunk >500 kB (baseline 2.232 kB), fungsi import/scan/QR tetap, E2E 35/35.

### D — Maintainability
Tujuan: file besar dipecah tanpa perubahan perilaku.
Lingkup: D1 `styles.css` → `src/styles/*` (urutan `@import` dipertahankan) · D2 `WhatsAppPage` → komponen + hook · D3 `routes-orders.js` → sub-router (urutan registrasi dipertahankan) · D4 `AdvertisingDetailPage` → section; barrel dipertahankan. **D5 DICABUT** (14 Des 2026, keputusan pemilik proyek): `mock-db.js` dibiarkan apa adanya, mode mock tetap demo-only.
Kriteria: tak ada file >1.000 baris, hash CSS setara, rute statis tidak tertelan `/:id`, semua uji hijau.

### F — Keamanan gelombang 2
Lingkup: F1 rotasi token order (`POST /api/orders/:id/rotate-tokens`) + `sanitizePublicOrder` tanpa token mentah + portal memakai `links.approval` · F2 broadcast scoped per role (29 call site) · F3 `deliver:true` mencatat kegagalan · F4 logging terstruktur + `/api/health` aman (`db_mode`, `uptime`, `wa_connected`) · **F5 DICABUT** (14 Des 2026): HTTPS/HSTS tidak dikerjakan; panduan manual tetap di `DEPLOY_VM.md` §7.
Kriteria: link lama putus setelah rotasi, tak ada broadcast tanpa target, WA gagal tercatat, log bebas token.

### G — Sentralisasi konfigurasi
Lingkup: `ops/xampp/start-xampp.ps1` + VBS (deteksi `XAMPP_DIR`/`php`, path relatif, quoting aman) · `ops/windows/startup-launcher.vbs` (template) · peta konfigurasi di `WORKFLOW.md` · 2 pintasan OS diperbarui.
Kriteria: helper jalan dari `ops/`, tidak ada hardcode path mesin, AWS tak terpengaruh.

### H — UI/UX
Lingkup: focus trap/initial focus/modal a11y · `ErrorState` & `Skeleton` di `ui.tsx` · `ConfirmDialog` seragam · skeleton pada lazy routes · throttle/pengelompokan toast · halaman publik dapat loader/empty/toast · konsolidasi media query bersama D1 · dark mode opsional.
Kriteria: modal fokus terkelola, kegagalan fetch tidak tampil sebagai "Belum ada data", notifikasi beruntun tidak saling menimpa.

## 5. Ringkasan arsitektur

- **Middleware P0**: CORS whitelist → `publicLimiter` → JSON → `/uploads` guard → router → static dist/SPA → error handler; `loginLimiter` di rute login.
- **Sesi**: JWT 14 hari di cookie `HttpOnly; SameSite=Lax; Secure` saat HTTPS; Bearer tetap untuk `fetch`.
- **Data**: `schema_migrations` berversi; seed terpisah (`seedDatabase` vs `ensureSeedUsers`).
- **Build frontend**: lazy routes + `manualChunks`, CSS dipecah per domain dengan urutan tetap.
- **Realtime**: `broadcastScoped` per role; SSE hanya cookie.
- **Konfigurasi**: folder `ops/` di repo; hanya 2 pintasan OS di luar.

## 6. Register risiko & temuan

### Risiko deploy (commit → GitHub → AWS)
| # | Risiko | Level | Mitigasi |
|---|---|---|---|
| R1 | Node 20 di VM vs Node lokal lebih baru | Sedang | Cek `engines`, uji install+build di Node 20 |
| R2 | `.env.example` terabaikan pola `.env.*` | Sedang | `!.env.example` (sudah diterapkan) |
| R3 | `APP_URL`/HTTPS tidak sinkron → CORS & cookie Secure | Sedang | Samakan `APP_URL`, pastikan `X-Forwarded-Proto` |
| R4 | `uploads/` berisi aset demo ter-track | Rendah | Jangan `git rm --cached uploads/` |
| R5 | Migrasi/seed berjalan tiap restart di DB produksi | Sedang | `mysqldump` + uji pada salinan; versi migrasi |
| R6 | `pull --ff-only` gagal bila ada perubahan tracked | Rendah | Fail-safe: server lama tetap jalan |
| R7 | Build gagal di VM → `dist/` lama tetap dipakai | Rendah | `set -euo pipefail` |
| R8 | Perubahan keamanan di AWS | Rendah | `.env` sudah berisi `JWT_SECRET`; nginx meneruskan Cookie |
| R9 | devDeps terpasang di produksi | Rendah | Hanya ukuran `node_modules` |
| R10 | Tanpa rollback otomatis | Sedang | Simpan hash commit + backup DB |

### Temuan UI/UX (paket H)
U1 focus trap/`tabIndex` · U2 skeleton/Suspense · U3 ~38 blok `@media` dalam satu file · U4 `catch { /* silent */ }` · U5 navigasi mobile · U6 dark mode · U7 `ConfirmDialog` seragam · U8 tanpa uji visual · U9 form ekstrem padat (59/54/45/42/38 field) · U10 toast saling menimpa · U11 tanpa `ErrorState` · U12 halaman publik tanpa loader/toast.

## 7. Urutan eksekusi & verifikasi

`Tahap 0 Dokumentasi → P0 → B → A → E → C → D → F → G → H → I → J → K → L → M → N → O → P → Q → R → S`

Verifikasi tiap paket: `npm run check` → `npm test` → `npm run test:e2e` → `npm run build` → `git status --porcelain` → bersihkan artefak uji. Laporan akhir: status commit sesuai perintah pemilik (default **belum di-commit** tanpa perintah).it**.

## 8. Lampiran

### Skrip bantu (`scripts/`)
| Skrip | Fungsi |
|---|---|
| `e2e-order.mjs` + `run-e2e.mjs` | E2E **133** pemeriksaan pada DB uji terisolasi (`reffo_test`, port acak, auto-cleanup) |
| `visual-baseline.mjs` / `visual-compare.mjs` / `visual-theme-check.mjs` | Baseline, diff piksel, dan cek luminans tema gelap |
| `check-wa-tabs.mjs` | Uji fungsional 3 tab WhatsApp Center + deteksi error konsol |
| `split-css.mjs` | Pecah `styles.css` menjadi partial dengan urutan tetap |
| `split-routes-orders.mjs` | Pecah `routes-orders.js` menjadi sub-router (urutan registrasi dijaga) |
| `dark-mode-tokens.mjs` | Petakan literal warna → token tema (idempoten) |
| `check-responsive.mjs` | Audit desktop/tablet/mobile: overflow, tap-target, error konsol |
| `check-mobile-flows.mjs` | Uji alur mobile: sidebar, modal panjang, popover |
| `check-chunk-recovery.mjs` | Uji pulih dari chunk basi (anti layar blank) |
| `check-attendance-ui.mjs` | Uji UI GPS: dalam radius, luar radius (bukti), izin ditolak |
| `check-attendance-roles.mjs` | Cek tampilan absensi per role & akses halaman pengaturan |
| `check-reports-filter.mjs` | Uji UI filter pelanggan laporan + nama unduhan |
| `check-combined-nota.mjs` | Uji UI nota gabungan (pilih nota, unduh, peringatan lintas pelanggan) |
| `check-new-ui-responsive.mjs` | Audit UI baru (filter laporan, bilah nota) di desktop/tablet/mobile |
| `check-wa-templates.mjs` | Uji UI tab Template Pesan + pilihan gaya/template di modal kirim WA |
| `check-attendance-realtime.mjs` | Uji realtime absensi tanpa refresh (tabel admin + panel divisi via SSE) |
| `check-pqrs-ui.mjs` | Uji UI Paket P/Q/R/S (pusat kendali, kasir & kwitansi, audit/kalender, WA massal) |
| `check-designer-operator-roles.mjs` | Audit API & UI peran desainer/operator (sanitasi token/finance, akses menu, 3 viewport) |
| `check-print-layout-ui.mjs` | Uji UI sketsa penataan cetak (Fase 2 + popup Selesai Print, mobile) |
| `make-demo-assets.ps1` | Aset demo |

### Checklist deploy AWS
0. `bash deploy/backup.sh` (DB + uploads/attendance; retensi 7 hari).
1. `mysqldump` DB produksi (atau tercakup skrip backup).
2. Cek `.env`: `JWT_SECRET`, `APP_URL`, `DB_*`, `CORS_ORIGINS` (bila ada), `SEED_DEMO_USERS` (biarkan kosong/0).
3. `node -v` = 20.x, `git status` bersih di VM.
4. Commit + push (atas perintah pemilik).
5. `bash deploy/sync-github.sh -y`.
6. Uji `/api/health`, SSE, portal pelanggan, WhatsApp, unggahan file.
7. Simpan hash commit untuk rollback.

### Peta konfigurasi
Lihat `WORKFLOW.md` §5.

| 13 Des | D2 (parsial): konstanta & tipe WhatsApp dipindah ke `src/pages/whatsapp/shared.ts` (1.283 → 1.233 baris) |
| 13 Des | H1 diperluas: `ErrorState` kini di Order, Reports, Pickup |


| 13 Des | H1 diperluas ke 15 halaman (ErrorState + Coba lagi); uji visual 19/19 (diff maks 0,027%) |


| 13 Des | H2: konfirmasi reset data demo Advertising ditambahkan (selain hapus tugas); total 2 aksi destruktif terlindungi |
| 13 Des | H3: komponen `Section` (collapsible, `aria-expanded`) ditambahkan ke `ui.tsx` + gaya di `src/styles/part-03.css` — siap dipakai di form padat |


| 13 Des | H1 ke-16 (WhatsApp) + H3 integrasi awal di CreateOrderPage (2 section collapsible) |
| 13 Des | H4 dark mode ditunda: 476 warna literal di CSS; butuh audit warna lebih dulu |


| 13 Des | AdvertisingContext mengekspos `error`; H1 diterapkan di 3 halaman advertising (total 19 halaman) |


| 13 Des | H3: `Section` dipakai di OperatorPage (Fase 1 & 3) — uji visual tetap 21/21 (0,000%) |


| 13 Des | D3: routes-orders.js dipecah (agregator + 4 modul); E2E 35/35, endpoint sensitif urutan tetap benar |


| 13 Des | D4 parsial: `PhotoGrid` diekstrak (4 pemakaian), AdvertisingDetailPage 1.214 → 1.131 baris; visual 21/21, E2E 35/35 |


| 13 Des | H4: dark mode v1 (token + 76 pemetaan identik + toggle + uji luma); terang 21/21, gelap 19/19 |


| 13 Des | H3 selesai (4 halaman: CreateOrder, Operator, CreateAdvertising); Section direstyling ke tipografi .card, baseline visual disegarkan |


| 13 Des | H2 ditambah: hapus item SPK & hapus foto dokumentasi kini lewat ConfirmDialog (total 4 aksi terlindungi) |


| 13 Des | D2: HistoryTab & AutomationTab diekstrak; WhatsAppPage 1.283 → 1.025 baris; 3 tab diuji fungsional (konsol bersih) |


| 13 Des | D4 selesai (PhotoGrid + SketchGrid); dark mode v2: 59 literal aksen dipetakan, terang 21/21, gelap 19/19 |

