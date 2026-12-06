# Panduan Deploy ke Google Cloud VM (Compute Engine)

File konfigurasi di repositori ini sudah disiapkan untuk VM Ubuntu (22.04 / 24.04 LTS):
- `ecosystem.config.cjs` — Konfigurasi PM2 mode single-instance (`fork`) agar sesi WhatsApp Baileys dan notifikasi realtime SSE tetap sinkron.
- `deploy/nginx.conf` — Reverse proxy port `80` ke `127.0.0.1:3000` dengan dukungan upload desain besar (`500M`) dan SSE tanpa buffering.
- `deploy/setup-vm.sh` — Script instalasi otomatis Node.js 20, MySQL, `.env`, build Vite, PM2, dan Nginx.

## Langkah Deploy di SSH VM Console

1. **Siapkan VM di Google Cloud Console**:
   - Compute Engine → Create Instance → Ubuntu 24.04 LTS (`e2-small` atau lebih tinggi, disk 20–30 GB).
   - Centang **Allow HTTP traffic** dan **Allow HTTPS traffic**.
2. **Buka SSH VM lalu clone repositori**:
   ```bash
   sudo apt update && sudo apt install -y git
   sudo mkdir -p /var/www && sudo chown -R $USER:$USER /var/www
   git clone https://github.com/USERNAME/NAMA-REPO.git /var/www/reffo-printing
   cd /var/www/reffo-printing
   ```
3. **Jalankan script setup otomatis**:
   ```bash
   sudo bash deploy/setup-vm.sh
   ```
   Script ini otomatis menginstal Node.js 20, MySQL, membuat database `DB-reffo_digital_printing` + `.env`, melakukan `npm run build`, menyalakan PM2, dan mengaktifkan Nginx.
4. **Update aplikasi di kemudian hari** (setelah `git push` baru):
   ```bash
   cd /var/www/reffo-printing
   git pull
   npm install
   npm run build
   pm2 restart reffo-printing
   ```
5. **(Opsional) Pasang Domain & HTTPS Gratis**:
   Arahkan DNS `A Record` domain Anda ke External IP VM, ubah `APP_URL` di `.env` menjadi `https://domain-anda.com`, ubah `server_name _;` di `/etc/nginx/sites-available/reffo-printing` menjadi `server_name domain-anda.com;`, lalu jalankan:
   ```bash
   sudo apt install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d domain-anda.com
   pm2 restart reffo-printing
   ```
