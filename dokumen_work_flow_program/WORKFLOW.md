# WORKFLOW — Aturan Kerja Proyek

> Dokumen aturan normatif. Rencana & keputusan ada di `RENCANA.md` (satu sumber kebenaran).
> Bahasa: Indonesia. Versi: 1.0 — 13 Des 2026.

## 1. Aturan emas

1. **Setiap perbaikan/penambahan wajib melalui 3 gerbang: PLAN → ARSITEKTUR → BUILD.**
   Tidak ada pengecualian, termasuk hotfix.
2. Setiap gerbang **berhenti sampai ada persetujuan eksplisit** pemilik proyek.
3. **DILARANG `git commit`, `push`, atau membuat PR** sebelum ada perintah eksplisit.
4. Bila desain berubah saat build → **kembali ke gerbang Arsitektur**.
5. Temuan baru dicatat dulu di `RENCANA.md` (bagian log keputusan), lalu dirutekan ke gerbang yang sesuai.
6. Setelah build, status perubahan harus dilaporkan **"belum di-commit"** beserta `git status`.

## 2. Isi wajib tiap gerbang

| Gerbang | Isi minimum |
|---|---|
| PLAN | latar belakang, tujuan, ruang lingkup & non-tujuan, kriteria keberhasilan terukur, dampak (file/endpoint/DB/env), langkah kerja, risiko & rollback, rencana uji |
| ARSITEKTUR | diagram alur, model data & migrasi, kontrak API + role (`auth`/`allow`/`allowExact`), rute/komponen/state, alur antar-divisi, dampak deploy & sinkronisasi GitHub, alternatif yang ditolak |
| BUILD | daftar perubahan per file → verifikasi → laporan hasil + `git status` |

## 3. Verifikasi wajib setiap build

```bash
npm run check      # tsc --noEmit
npm test           # unit/integrasi (paket B)
npm run test:e2e   # alur order end-to-end (paket B)
npm run build      # vite build
git status --porcelain
```

Artefak uji (order uji, file di `uploads/`) **wajib dibersihkan** setelah pengujian.

## 4. Konteks proyek

| Item | Nilai |
|---|---|
| Stack | React 19 + Vite 6 + Express 4 + MariaDB/MySQL; SSE realtime |
| Aplikasi | `node server/index.js` → http://localhost:3000 |
| DB default | `DB-reffo_digital_printing`, charset utf8mb4, zona `APP_TIMEZONE=+07:00` |
| Login | bcrypt + JWT 14 hari (cookie `reffo_session` HttpOnly + Bearer untuk API) |
| Migrasi | otomatis saat start: `CREATE TABLE IF NOT EXISTS` + `ensureColumns()` + `schema_migrations` |
| Deploy | `deploy/setup-vm.sh` (instalasi), `deploy/sync-github.sh` (pull → install → build → restart PM2) |
| Realtime | `GET /api/events` (SSE, cookie), broadcast per role |

## 5. Konfigurasi terpusat

| Lokasi | Isi |
|---|---|
| root | `package.json`, `vite.config.ts`, `tsconfig.json`, `ecosystem.config.cjs`, `.env`, `.env.example` |
| `deploy/` | `setup-vm.sh`, `sync-github.sh`, `nginx.conf` |
| `scripts/` | skrip bantu & E2E (`e2e-order.mjs`, `run-e2e.mjs`) |
| `tests/` | unit & integrasi (Vitest) |
| `ops/xampp/` | helper start XAMPP (PowerShell/VBS), path relatif |
| `ops/windows/` | template peluncur Startup/Desktop |
| `dokumen_work_flow_program/` | `WORKFLOW.md` + `RENCANA.md` |
| di luar proyek | instalasi XAMPP, `/etc/nginx` di server, 2 pintasan OS (Startup & Desktop) |

Bootstrap mesin baru:
1. Set `XAMPP_DIR` bila `php` tidak ada di PATH.
2. Salin `.env.example` → `.env`, isi kredensial & `JWT_SECRET` (`openssl rand -hex 32`).
3. `npm install` → `npm run check` → `npm run build` → `npm run start:prod`.

## 6. Sinkronisasi GitHub → server (AWS)

1. **Backup DB** `mysqldump` sebelum deploy bila ada perubahan skema/seed.
2. Cek `.env` server: `JWT_SECRET`, `APP_URL` (samakan dengan domain/HTTPS), `DB_*`.
3. Cek `node -v` (Node 20 di VM) & `git status` bersih sebelum pull.
4. Commit + push **hanya atas perintah** pemilik proyek.
5. Jalankan `bash deploy/sync-github.sh -y`; script berhenti sebelum restart bila pull/install/build gagal.
6. Verifikasi `/api/health`, SSE, portal pelanggan, WhatsApp, unggahan.
7. Simpan hash commit untuk rollback: `git checkout <hash>` → `npm run build` → `pm2 restart reffo-printing`.
