#!/usr/bin/env node
// Harness E2E: siapkan DB uji terisolasi, jalankan server, jalankan skrip E2E, lalu bersihkan.
// Tidak pernah menyentuh database utama (DB_NAME dipaksa ke nilai uji).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = process.env.TEST_DB_NAME || 'reffo_test';
const PORT = Number(process.env.TEST_PORT || 3900 + Math.floor(Math.random() * 90));
const BASE_URL = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, DB_NAME: TEST_DB, NODE_ENV: 'test', PORT: String(PORT) };

const uploadsDir = path.join(root, 'uploads');
const attendanceDir = path.join(uploadsDir, 'attendance');
const snapshot = (dir) => new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : []);
const uploadsBefore = snapshot(uploadsDir);
const attendanceBefore = snapshot(attendanceDir);

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { cwd: root, env, stdio: 'inherit', shell: false, ...options });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(' ')} gagal (exit ${result.status})`);
}

async function waitForHealth(timeoutMs = 40000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch { /* belum siap */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Server uji tidak merespons /api/health.');
}

async function cleanupDatabase() {
  const mysql = await import('mysql2/promise');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  });
  await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await conn.end();
}

function cleanupUploads() {
  const sweep = (dir, before) => {
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir)) {
      if (before.has(file)) continue;
      const full = path.join(dir, file);
      if (fs.statSync(full).isDirectory()) continue;
      fs.rmSync(full, { force: true });
    }
  };
  sweep(uploadsDir, uploadsBefore);
  sweep(attendanceDir, attendanceBefore);
}

let server = null;
let exitCode = 1;
try {
  console.log(`[E2E] Menyiapkan database uji ${TEST_DB}...`);
  run(process.execPath, ['server/reset-db.js']);

  console.log(`[E2E] Menjalankan server di ${BASE_URL}...`);
  server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (chunk) => process.stdout.write(`[server] ${chunk}`));
  server.stderr.on('data', (chunk) => process.stderr.write(`[server] ${chunk}`));
  await waitForHealth();

  console.log('[E2E] Menjalankan alur order lengkap...');
  run(process.execPath, ['scripts/e2e-order.mjs'], { env: { ...env, BASE_URL } });
  exitCode = 0;
  console.log('[E2E] Semua pemeriksaan lolos.');
} catch (error) {
  console.error('[E2E] GAGAL:', error.message);
  exitCode = 1;
} finally {
  if (server && !server.killed) server.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 800));
  cleanupUploads();
  try {
    await cleanupDatabase();
    console.log(`[E2E] Database ${TEST_DB} dibersihkan.`);
  } catch (error) {
    console.warn(`[E2E] Peringatan: gagal menghapus ${TEST_DB}: ${error.message}`);
  }
}
process.exit(exitCode);
