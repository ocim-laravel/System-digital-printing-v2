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
import { onWaIncomingMessage, restoreWaSessionIfExists } from './wa-client.js';
import { handleIncomingWaMessage, startWaScheduler } from './wa-crm.js';

app.use('/api', ordersRouter);
app.use('/api', designRouter);
app.use('/api', productionRouter);
app.use('/api', waRouter);
app.use('/api', advertisingRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint API tidak ditemukan.' }));

if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
}

app.get('/', (_req, res) => {
  if (fs.existsSync(path.join(distDir, 'index.html'))) return res.sendFile(path.join(distDir, 'index.html'));
  res.json({
    name: 'Reffo Digital Printing API',
    message: 'Frontend berjalan di http://localhost:5173 (npm run dev) atau build dengan npm run build.',
    health: '/api/health',
  });
});

if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((error, _req, res, _next) => {
  console.error('[ERROR]', error.message);
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Ukuran file maksimal 50 MB.' });
  if (error.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Data sudah ada (duplikat).' });
  if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'Data referensi tidak valid.' });
  res.status(error.status || 500).json({ error: error.message || 'Terjadi kesalahan pada server.' });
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
  console.error(error);
  process.exit(1);
}
