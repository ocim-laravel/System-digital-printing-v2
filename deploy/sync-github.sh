#!/usr/bin/env bash
set -euo pipefail

# Script sinkronisasi & update dari GitHub ke server AWS/VM tanpa mematikan server.
# Jalankan dari konsol server:
#   bash deploy/sync-github.sh
# Atau langsung update tanpa konfirmasi:
#   bash deploy/sync-github.sh -y

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="${APP_NAME:-}"
AUTO_YES="${1:-}"

cd "$APP_DIR"

if [[ -z "$APP_NAME" ]] && command -v pm2 >/dev/null 2>&1; then
  APP_NAME="$(pm2 jlist 2>/dev/null | node -e '
    const fs = require("fs");
    const appDir = process.argv[1];
    try {
      const list = JSON.parse(fs.readFileSync(0, "utf8") || "[]");
      const byCwd = list.find((p) => p.pm2_env && p.pm2_env.pm_cwd === appDir);
      const byName = list.find((p) => ["System-digital-printing-v2", "reffo-printing"].includes(p.name));
      const match = byCwd || byName;
      if (match && match.name) process.stdout.write(match.name);
    } catch {}
  ' "$APP_DIR" || true)"
fi
APP_NAME="${APP_NAME:-reffo-printing}"

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Folder $APP_DIR bukan repositori Git."
  exit 1
fi

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
echo "==> Mengecek update dari GitHub (branch: $BRANCH)..."
git fetch origin "$BRANCH"

LOCAL_HASH="$(git rev-parse HEAD)"
REMOTE_HASH="$(git rev-parse "origin/$BRANCH")"

if [[ "$LOCAL_HASH" == "$REMOTE_HASH" ]]; then
  echo "Aplikasi sudah versi terbaru ($LOCAL_HASH). Server tidak perlu di-restart."
  exit 0
fi

echo ""
echo "Ditemukan update baru di GitHub:"
git log --oneline "${LOCAL_HASH}..${REMOTE_HASH}"
echo ""

if [[ "$AUTO_YES" != "-y" && "$AUTO_YES" != "--yes" ]]; then
  read -r -p "Lanjutkan tarik update, build, dan restart $APP_NAME? [y/N] " CONFIRM
  if [[ ! "$CONFIRM" =~ ^[Yy]$ ]]; then
    echo "Update dibatalkan."
    exit 0
  fi
fi

PKG_CHANGED=0
if git diff --name-only "${LOCAL_HASH}..${REMOTE_HASH}" | grep -qE '^(package\.json|package-lock\.json)$'; then
  PKG_CHANGED=1
fi

echo "==> [1/3] Menarik kode terbaru dari GitHub..."
git pull --ff-only origin "$BRANCH"

if [[ "$PKG_CHANGED" -eq 1 || ! -d "$APP_DIR/node_modules" ]]; then
  echo "==> [2/3] Dependency berubah, menjalankan npm install..."
  npm install
else
  echo "==> [2/3] package.json tidak berubah, melewati npm install."
fi

echo "==> [2.5/3] Build ulang frontend (server tetap berjalan)..."
npm run build

echo "==> [3/3] Restart proses PM2 ($APP_NAME)..."
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME"
else
  pm2 start ecosystem.config.cjs
fi
pm2 save >/dev/null 2>&1 || true

echo "==> Mengecek kesehatan server..."
sleep 2
if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  echo "Update selesai dan server kembali online!"
else
  echo "Server sudah di-restart, cek log dengan: pm2 logs $APP_NAME --lines 30"
fi
