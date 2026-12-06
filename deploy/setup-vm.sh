#!/usr/bin/env bash
set -euo pipefail

# Script setup otomatis Google Cloud VM (Ubuntu 22.04 / 24.04)
# Jalankan dari root folder proyek: sudo bash deploy/setup-vm.sh

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_USER="${SUDO_USER:-$USER}"
DB_NAME="DB-reffo_digital_printing"
DB_USER="reffo"

if [[ $EUID -ne 0 ]]; then
  echo "Harap jalankan dengan sudo: sudo bash deploy/setup-vm.sh"
  exit 1
fi

echo "==> [1/6] Update paket & install dependency dasar..."
apt-get update -y
apt-get install -y git curl unzip build-essential openssl mysql-server nginx

echo "==> [2/6] Memastikan Node.js 20 LTS & PM2 terpasang..."
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

systemctl enable --now mysql nginx

echo "==> [3/6] Menyiapkan file .env & database MySQL..."
cd "$APP_DIR"
mkdir -p logs uploads

if [[ ! -f "$APP_DIR/.env" ]]; then
  DB_PASSWORD="${DB_PASSWORD:-$(openssl rand -hex 16)}"
  JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}"
  PUBLIC_IP="${PUBLIC_IP:-$(curl -s --max-time 3 https://ifconfig.me || hostname -I | awk '{print $1}')}"
  PUBLIC_IP="${PUBLIC_IP:-localhost}"
  APP_URL="${APP_URL:-http://${PUBLIC_IP}}"

  cat > "$APP_DIR/.env" <<EOF
PORT=3000
NODE_ENV=production
JWT_SECRET=${JWT_SECRET}
APP_URL=${APP_URL}
APP_TIMEZONE=+07:00

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=${DB_NAME}
DB_USER=${DB_USER}
DB_PASSWORD=${DB_PASSWORD}

WA_GATEWAY_URL=
WA_GATEWAY_TOKEN=
EOF
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
  echo "    File .env baru dibuat (APP_URL=${APP_URL})"
else
  echo "    File .env sudah ada, memakai konfigurasi dari .env."
fi

ENV_DB_NAME="$(grep -E '^DB_NAME=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '\r' || true)"
ENV_DB_USER="$(grep -E '^DB_USER=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '\r' || true)"
ENV_DB_PASS="$(grep -E '^DB_PASSWORD=' "$APP_DIR/.env" | head -n1 | cut -d= -f2- | tr -d '\r' || true)"
ENV_DB_NAME="${ENV_DB_NAME:-$DB_NAME}"
ENV_DB_USER="${ENV_DB_USER:-$DB_USER}"

if [[ -n "$ENV_DB_PASS" ]]; then
  mysql <<EOF
CREATE DATABASE IF NOT EXISTS \`${ENV_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${ENV_DB_USER}'@'127.0.0.1' IDENTIFIED BY '${ENV_DB_PASS}';
ALTER USER '${ENV_DB_USER}'@'127.0.0.1' IDENTIFIED BY '${ENV_DB_PASS}';
GRANT ALL PRIVILEGES ON \`${ENV_DB_NAME}\`.* TO '${ENV_DB_USER}'@'127.0.0.1';
FLUSH PRIVILEGES;
EOF
fi

echo "==> [4/6] Install npm packages & build frontend..."
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
su - "$APP_USER" -c "cd '$APP_DIR' && npm install && npm run build"

echo "==> [5/6] Menjalankan aplikasi dengan PM2..."
su - "$APP_USER" -c "cd '$APP_DIR' && pm2 delete reffo-printing >/dev/null 2>&1 || true"
su - "$APP_USER" -c "cd '$APP_DIR' && pm2 start ecosystem.config.cjs && pm2 save"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$APP_USER" --hp "$(eval echo "~$APP_USER")" >/dev/null || true

echo "==> [6/6] Mengaktifkan Nginx reverse proxy..."
cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/reffo-printing
ln -sf /etc/nginx/sites-available/reffo-printing /etc/nginx/sites-enabled/reffo-printing
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo ""
echo "=========================================================="
echo " Deploy selesai! Akses aplikasi melalui browser:"
grep '^APP_URL=' "$APP_DIR/.env" | sed 's/APP_URL=/ -> /'
echo " Cek status proses : pm2 status"
echo " Cek log server    : pm2 logs reffo-printing"
echo "=========================================================="
