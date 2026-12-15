# Dokumentasi Deploy & Konfigurasi Google Cloud VM (Compute Engine)

Dokumentasi ini merangkum seluruh proses setup, deploy, update kode, dan pemeliharaan aplikasi **Reffo Digital Printing** pada Google Cloud Compute Engine (Ubuntu 22.04 / 24.04 LTS).

---

## 1. File Konfigurasi yang Disiapkan di Repositori

| File | Fungsi |
|---|---|
| `ecosystem.config.cjs` | Konfigurasi **PM2** dalam mode `fork` (`instances: 1`) agar sesi **WhatsApp (Baileys)** dan koneksi realtime **SSE** berjalan dalam 1 proses tunggal yang stabil. |
| `deploy/nginx.conf` | Konfigurasi **Nginx** reverse proxy dari port `80` ke `http://127.0.0.1:3000`, batas upload `500M` (untuk file desain/TIF), dan `proxy_buffering off` pada `/api/events` agar notifikasi realtime SSE langsung terkirim. |
| `deploy/setup-vm.sh` | Script otomatis instalasi **Node.js 20 LTS**, **PM2**, **MySQL Server**, **Nginx**, pembuatan database & user MySQL, file `.env`, `npm install`, `npm run build`, serta auto-start saat VM reboot. |
| `server/core.js` | Mengaktifkan `app.set('trust proxy', 1)` agar Express mengenali header `X-Forwarded-*` dari Nginx. |

---

## 2. Tahap 1 — Membuat VM di Google Cloud Console

1. Buka **Google Cloud Console → Compute Engine → VM instances → Create Instance**.
2. Isi konfigurasi dasar:
   - **Region**: `asia-southeast2` (Jakarta) atau `asia-southeast1` (Singapore).
   - **Machine type**: minimal **`e2-small`** (2 vCPU, 2 GB RAM) agar proses build Vite, MySQL, dan WhatsApp Baileys berjalan lancar.
   - **Boot disk**: **Ubuntu 24.04 LTS** (atau 22.04 LTS), ukuran **20–30 GB**.
   - **Firewall**: centang **Allow HTTP traffic** dan **Allow HTTPS traffic**.
3. Setelah VM berstatus **Running**, catat **External IP** VM tersebut.

> **Tips:** Jika ingin IP tidak berubah saat VM dimatikan/dinyalakan ulang, ubah IP eksternal menjadi **Static IP** melalui menu **VPC network → IP addresses**.

---

## 3. Tahap 2 — Buka SSH VM & Clone Repositori

1. Di daftar **VM instances**, klik tombol **SSH** pada baris VM Anda untuk membuka terminal di browser.
2. Clone proyek dari GitHub ke `/var/www/reffo-printing`:
   ```bash
   sudo apt update && sudo apt install -y git
   sudo mkdir -p /var/www && sudo chown -R $USER:$USER /var/www
   git clone https://github.com/USERNAME/NAMA-REPO.git /var/www/reffo-printing
   cd /var/www/reffo-printing
   ```
   *(Ganti `USERNAME/NAMA-REPO` sesuai URL repositori GitHub Anda).*

---

## 4. Tahap 3 — Konfigurasi `.env` & Instalasi Server

### Opsi A — Membuat `.env` Manual Terlebih Dahulu (Direkomendasikan)
Gunakan opsi ini jika Anda ingin menentukan `APP_URL`, `JWT_SECRET`, dan `DB_PASSWORD` sendiri sebelum menjalankan script setup:

```bash
cat << 'EOF' > /var/www/reffo-printing/.env
PORT=3000
NODE_ENV=production
JWT_SECRET=ISI_DENGAN_HASIL_OPENSSL_RAND_HEX_32
APP_URL=http://EXTERNAL_IP_VM_ANDA
APP_TIMEZONE=+07:00

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=DB-reffo_digital_printing
DB_USER=reffo
DB_PASSWORD=PASSWORD_MYSQL_KUAT_ANDA

WA_GATEWAY_URL=
WA_GATEWAY_TOKEN=
EOF
chmod 600 /var/www/reffo-printing/.env
```
*(Untuk membuat `JWT_SECRET` acak 64 karakter di terminal, jalankan `openssl rand -hex 32`).*

Lalu jalankan script setup otomatis:
```bash
sudo bash deploy/setup-vm.sh
```
Script akan membaca `.env` tersebut, otomatis membuat database `DB-reffo_digital_printing` dan user MySQL `'reffo'@'127.0.0.1'`, menginstal Node.js 20 + PM2 + Nginx, melakukan build frontend, dan menyalakan server.

### Opsi B — Otomatis Penuh Tanpa Buat `.env` Manual
Langsung jalankan:
```bash
sudo bash deploy/setup-vm.sh
```
Script otomatis mendeteksi IP publik VM, membuat password MySQL & `JWT_SECRET` acak, menyimpannya ke `.env`, lalu menjalankan seluruh aplikasi.

---

## 5. Tahap 4 — Verifikasi Setelah Deploy

Jalankan perintah berikut di SSH VM untuk memastikan seluruh komponen aktif:

```bash
pm2 status
pm2 logs reffo-printing --lines 30
curl -s http://127.0.0.1:3000/api/health
sudo systemctl status nginx mysql --no-pager
```

Tanda deploy berhasil:
- Status PM2 `reffo-printing` adalah **`online`**.
- Log server menampilkan `Database siap: DB-reffo_digital_printing` (bukan in-memory mock).
- Akses **`http://EXTERNAL_IP_VM_ANDA`** di browser menampilkan halaman login aplikasi.

---

## 6. Tahap 5 — Cara Update Aplikasi dari GitHub

Setiap kali ada perubahan kode baru yang sudah di-push ke GitHub, perbarui VM dengan perintah berikut:

```bash
cd /var/www/reffo-printing
# disarankan: script resmi (fetch, pull --ff-only, npm install bila perlu, build, restart, cek health)
bash deploy/sync-github.sh -y

# atau manual:
git pull
npm install
npm run build
pm2 restart reffo-printing
```

- **Backup dulu** sebelum update/sync: jalankan `bash deploy/backup.sh` (membackup database + seluruh `uploads/` termasuk `uploads/attendance/`, retensi 7 hari di folder `backups/`) dan catat hash commit lama (`git rev-parse HEAD`) untuk rollback.
- Jika ingin manual: `mysqldump -u reffo -p DB-reffo_digital_printing > backup-$(date +%F).sql`.
- `ecosystem.config.cjs` sudah mengatur `TZ=Asia/Jakarta`; setelah `pm2 restart` jam absensi/produksi mengikuti WIB.
- Setelah update, pastikan **Pengaturan Super Admin → URL aplikasi** (`settings.app_url`) berisi alamat/domain asli, bukan `localhost`.
- Jika tidak ada penambahan paket baru di `package.json`, langkah `npm install` boleh dilewati.
- Data berikut **tetap aman** saat update via `git pull`:
  - Database **MySQL** (`DB-reffo_digital_printing`)
  - File upload pengguna di folder **`uploads/`**
  - Sesi login **WhatsApp** di folder **`wa-session/`**
  - Konfigurasi server di **`.env`**

> **Peringatan:** Jika meng-upload update secara manual tanpa Git (misalnya via ZIP/SCP), jangan menimpa `.env`, folder `uploads/`, dan folder `wa-session/`.

---

## 7. Tahap 6 — Pasang Domain & HTTPS Gratis (Opsional)

1. Pada panel DNS domain Anda, arahkan **A Record** (misal `app.domainanda.com`) ke **External IP** VM.
2. Perbarui `server_name` di Nginx:
   ```bash
   sudo sed -i 's/server_name _;/server_name app.domainanda.com;/' /etc/nginx/sites-available/reffo-printing
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. Install Certbot dan aktifkan SSL HTTPS:
   ```bash
   sudo apt install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d app.domainanda.com
   ```
4. Ubah `APP_URL` di `/var/www/reffo-printing/.env` menjadi `https://app.domainanda.com`, lalu restart aplikasi:
   ```bash
   pm2 restart reffo-printing
   ```

---

## 8. Backup & Pemeliharaan Harian

### Backup Database + Uploads (disarankan)
```bash
cd /var/www/System-digital-printing-v2
bash deploy/backup.sh
```
- Menyimpan `backups/db-<waktu>.sql` dan `backups/uploads-<waktu>.tar.gz` (termasuk foto absensi) serta menghapus backup > 7 hari.
- Restore uploads: `tar -xzf backups/uploads-<waktu>.tar.gz -C /var/www/System-digital-printing-v2`.
- Restore DB: `mysql -u reffo -p DB-reffo_digital_printing < backups/db-<waktu>.sql`.

### Backup Database MySQL
```bash
mysqldump -u reffo -p DB-reffo_digital_printing > backup-$(date +%F).sql
```

### Perintah PM2 yang Sering Dipakai
| Perintah | Fungsi |
|---|---|
| `pm2 status` | Melihat status proses aplikasi |
| `pm2 logs reffo-printing` | Memantau log aplikasi secara realtime |
| `pm2 restart reffo-printing` | Me-restart server Node.js |
| `pm2 monit` | Memantau penggunaan CPU & RAM |

---

## 9. Troubleshooting Singkat

- **Website tidak bisa dibuka dari browser (`Connection timed out`)**
  Pastikan **Allow HTTP traffic (port 80)** sudah dicentang di pengaturan VM atau di **VPC network → Firewall**.
- **Log menampilkan `using in-memory mock`**
  Periksa kembali `DB_USER`, `DB_PASSWORD`, dan `DB_NAME` di `.env`, lalu pastikan layanan MySQL aktif (`sudo systemctl status mysql`).
- **Upload file desain besar gagal (`413 Request Entity Too Large`)**
  Pastikan `/etc/nginx/sites-available/reffo-printing` memakai `client_max_body_size 500M;` (sudah tersedia di `deploy/nginx.conf`) dan sudah `sudo systemctl reload nginx`.

## Konfigurasi tambahan (pembaruan 13 Des 2026)

- Gunakan .env.example sebagai acuan; salin menjadi .env di server.
- JWT_SECRET **wajib** di produksi — server menolak start bila kosong.
- Samakan APP_URL dengan domain/HTTPS yang dipakai. Bila TLS diterminasi di depan nginx, pastikan
  header X-Forwarded-Proto diteruskan (nginx bawaan proyek sudah melakukannya).
- CORS_ORIGINS (opsional): origin tambahan dipisah koma.
- SEED_DEMO_USERS biarkan kosong/0 di produksi (mencegah akun demo dibuat otomatis).
- Sebelum deploy yang menyentuh skema/seeder, jalankan mysqldump database produksi.
- Migrasi berjalan otomatis saat restart (tabel schema_migrations), aman dijalankan berulang.
- Simpan hash commit sebelum sync untuk rollback: git checkout <hash> → 
pm run build → pm2 restart reffo-printing.
- File runtime di uploads/ sekarang diabaikan git; aset demo yang sudah ter-track tetap dipertahankan.
