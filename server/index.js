import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { app, startServer, distDir } from './core.js';
import { initDatabase } from './db.js';
import ordersRouter from './routes-orders.js';
import designRouter from './routes-design.js';
import productionRouter from './routes-production.js';
import waRouter from './routes-wa.js';
import advertisingRouter from './routes-advertising.js';
import attendanceRouter from './routes-attendance.js';
import adminRouter from './routes-admin.js';
import cashierRouter from './routes-cashier.js';
import { onWaIncomingMessage, restoreWaSessionIfExists } from './wa-client.js';
import { handleIncomingWaMessage, startWaScheduler } from './wa-crm.js';

app.use('/api', ordersRouter);
app.use('/api', designRouter);
app.use('/api', productionRouter);
app.use('/api', waRouter);
app.use('/api', attendanceRouter);
app.use('/api', advertisingRouter);
app.use('/api', adminRouter);
app.use('/api', cashierRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint API tidak ditemukan.' }));

const indexHtmlPath = path.join(distDir, 'index.html');
const hasFrontend = fs.existsSync(indexHtmlPath);

if (hasFrontend) {
  // Aset ber-hash: cache panjang & immutable. index.html: selalu revalidasi.
  app.use(express.static(distDir, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }));
}

const sendIndex = (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(indexHtmlPath);
};

app.get('/', (_req, res) => {
  if (hasFrontend) return sendIndex(_req, res);
  res.json({
    name: 'Reffo Digital Printing API',
    message: 'Frontend berjalan di http://localhost:5173 (npm run dev) atau build dengan npm run build.',
    health: '/api/health',
  });
});

if (hasFrontend) {
  // Chunk lama yang sudah dihapus build baru harus 404 (bukan index.html),
  // supaya browser gagal dengan jelas dan ErrorBoundary bisa menampilkan tombol muat ulang.
  app.get('/assets/*', (_req, res) => {
    res.status(404).type('text/plain').send('Aset tidak ditemukan. Muat ulang halaman untuk memakai versi terbaru.');
  });

  app.get('*', sendIndex);
}

app.use((error, _req, res, _next) => {
  if (error?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Ukuran file melebihi batas yang diizinkan.' });
  }
  if (error?.name === 'MulterError' || error?.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Berkas unggahan tidak sesuai.' });
  }
  if (error?.code === 'ER_DUP_ENTRY') {
    return res.status(400).json({ error: 'Data sudah ada (duplikat).' });
  }
  if (error?.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ error: 'Data referensi tidak valid.' });
  }
  if (error?.status && Number(error.status) < 500) {
    return res.status(error.status).json({ error: error.message || 'Permintaan tidak valid.' });
  }
  console.error('[ERROR]', {
    method: _req.method,
    path: _req.originalUrl,
    message: error?.message,
  });
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

try {
  const info = await initDatabase();
  console.log(`Database siap: ${info.database}`);
  onWaIncomingMessage(handleIncomingWaMessage);
  restoreWaSessionIfExists();
  startWaScheduler();
  await startServer();
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    console.log(`  Frontend & API   : http://0.0.0.0:${process.env.PORT || 3000}`);
  } else {
    console.log(`  API server       : http://0.0.0.0:${process.env.PORT || 3000}`);
  }
} catch (error) {
  console.error('\nGagal menjalankan server:');
  console.error(error?.message || error);
  if (process.env.DEBUG) console.error(error?.stack);
  process.exit(1);
}
