# RENCANA — System Digital Printing v2 (Reffo)

> **Dokumen rencana kanonik & satu-satunya sumber kebenaran.** Aturan kerja ada di `WORKFLOW.md`.
> Versi: 1.0 — 13 Des 2026 · Bahasa: Indonesia · Tanpa path absolut mesin.

## 1. Konteks & aturan

| Item | Nilai |
|---|---|
| Repo | `ocim-laravel/System-digital-printing-v2`, branch `main` |
| Basis sinkron | commit `9363b1b` (fast-forward, 0 ahead / 0 behind saat rencana disusun) |
| Stack | React 19 + Vite 6 + Express 4 + MariaDB 10.11; SSE; 130 endpoint; 29 tabel |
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
- **Fase B (rencana tertunda — hanya dijalankan atas perintah pemilik):**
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
| B8 | Verifikasi: health `build`/`db_mode`, cookie Secure, CORS, SSE, GPS di HP asli (dalam/luar/izin ditolak), jam WIB, foto 401 tanpa auth, E2E 47/47, visual 24/24 & gelap 19/19, `test:responsive`, `certbot renew --dry-run` | |
| B9 | Naikkan HSTS setelah stabil; simpan hash commit untuk rollback | HSTS sulit dibatalkan |

**Rollback**: kembalikan `nginx.conf`/`APP_URL` → `git checkout <hash>` → `npm run build` → `pm2 restart` → restore dump bila perlu.

**Temuan tambahan untuk Fase B**
- Folder `uploads/attendance/` bersifat state runtime: harus dipindah/dicadangkan terpisah (rsync/backup), dan bila kelak multi-instance perlu object storage.
- `uploads/` sudah di `.gitignore`; aset demo yang ter-track tidak terpengaruh.
- GPS hanya aktif di HTTPS/localhost; akses lewat IP LAN tidak memberi lokasi (fallback wajib keterangan + foto).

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
| 14 Des | Status akhir: seluruh paket rencana tuntas kecuali D5 & F5 (dicabut). 79 file berubah, **belum di-commit** |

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

`Tahap 0 Dokumentasi → P0 → B → A → E → C → D → F → G → H`

Verifikasi tiap paket: `npm run check` → `npm test` → `npm run test:e2e` → `npm run build` → `git status --porcelain` → bersihkan artefak uji. Laporan akhir: status **belum di-commit**.

## 8. Lampiran

### Skrip bantu (`scripts/`)
| Skrip | Fungsi |
|---|---|
| `e2e-order.mjs` + `run-e2e.mjs` | E2E 35 pemeriksaan pada DB uji terisolasi (`reffo_test`, port acak, auto-cleanup) |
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
| `make-demo-assets.ps1` | Aset demo |

### Checklist deploy AWS
1. `mysqldump` DB produksi.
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

