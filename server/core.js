import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { query, one, getDbMode } from './db.js';
import { isWaConnected } from './wa-client.js';
import { getSettings, audit, notify, notifyRoles } from './helpers.js';
import { addClient, clientCount } from './realtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(__dirname, '..');
export const uploadsDir = path.join(rootDir, 'uploads');
export const distDir = path.join(rootDir, 'dist');
export const attendanceUploadsDir = path.join(uploadsDir, 'attendance');
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(attendanceUploadsDir, { recursive: true });

export const app = express();
app.set('trust proxy', 1);
export const JWT_SECRET = process.env.JWT_SECRET || 'reffo-dev-secret';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn('[SECURITY] JWT_SECRET belum diset di .env! Segera atur JWT_SECRET untuk keamanan produksi.');
}
const PORT = Number(process.env.PORT || 3000);

// ID build = hash berkas utama hasil `vite build` (dipakai /api/health & deteksi versi).
const BUILD_ID = (() => {
  try {
    const files = fs.readdirSync(path.join(distDir, 'assets'));
    const main = files.find((name) => /^index-.*\.js$/.test(name));
    return main ? main.replace(/^index-/, '').replace(/\.js$/, '') : null;
  } catch {
    return null;
  }
})();

app.disable('x-powered-by');

// ── CORS: whitelist origin (APP_URL + CORS_ORIGINS + origin dev) ────────────
const APP_ORIGIN = (() => {
  try { return new URL(process.env.APP_URL || '').origin; } catch { return ''; }
})();
const EXTRA_ORIGINS = String(process.env.CORS_ORIGINS || '')
  .split(',').map((item) => item.trim()).filter(Boolean);
const DEV_ORIGINS = process.env.NODE_ENV === 'production'
  ? []
  : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000', 'http://127.0.0.1:3000'];
const ALLOWED_ORIGINS = new Set([APP_ORIGIN, ...EXTRA_ORIGINS, ...DEV_ORIGINS].filter(Boolean));

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Vary', 'Origin');
    if (ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    }
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ── Rate limiter in-memory (tanpa dependensi) ───────────────────────────────
export function createLimiter({ windowMs, max, message }) {
  const hits = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, Math.min(windowMs, 60_000));
  if (typeof cleanup.unref === 'function') cleanup.unref();
  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ error: message || 'Terlalu banyak permintaan. Coba lagi nanti.' });
    }
    return next();
  };
}
export const loginLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  message: 'Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.',
});
export const publicLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Terlalu banyak permintaan ke halaman publik. Coba lagi sebentar.',
});
app.use('/api/public', publicLimiter);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// ── Cookie sesi (tanpa cookie-parser) ───────────────────────────────────────
export const COOKIE_NAME = 'reffo_session';
export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    const value = part.slice(index + 1).trim();
    try { out[key] = decodeURIComponent(value); } catch { out[key] = value; }
  }
  return out;
}
function isSecureRequest(req) {
  if (req.secure) return true;
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}
function sessionCookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/',
    maxAge: 14 * 24 * 60 * 60 * 1000,
  };
}
export function setSessionCookie(req, res, token) {
  res.cookie(COOKIE_NAME, token, sessionCookieOptions(req));
}
export function clearSessionCookie(req, res) {
  res.clearCookie(COOKIE_NAME, { ...sessionCookieOptions(req), maxAge: undefined });
}

// ── Unggahan: gambar publik, berkas sensitif wajib auth ─────────────────────
const SENSITIVE_EXT = new Set(['.tif', '.tiff', '.psd', '.ai', '.cdr', '.zip', '.rar', '.pdf']);
function uploadsGuard(req, res, next) {
  let rel = '';
  try { rel = decodeURIComponent(req.path || ''); } catch { rel = req.path || ''; }

  // Foto absensi bersifat pribadi: wajib login, hanya admin/owner/super_admin atau pemilik catatan.
  if (rel.startsWith('/attendance/')) {
    return auth(req, res, () => {
      if (['admin', 'owner', 'super_admin'].includes(req.user.role)) return next();
      const url = `/uploads${rel}`;
      return one('SELECT id FROM attendance WHERE user_id=? AND (check_in_photo_url=? OR check_out_photo_url=? OR leave_proof_url=?) LIMIT 1', [req.user.id, url, url, url])
        .then((row) => {
          if (row) return next();
          return res.status(403).json({ error: 'Foto absensi hanya dapat diakses admin/owner atau pemiliknya.' });
        })
        .catch(() => res.status(500).json({ error: 'Gagal memeriksa akses foto.' }));
    });
  }

  let ext = '';
  try { ext = path.extname(rel).toLowerCase(); } catch { ext = ''; }
  if (!SENSITIVE_EXT.has(ext)) return next();
  return auth(req, res, next);
}
app.use('/uploads', uploadsGuard, express.static(uploadsDir, { maxAge: '7d', fallthrough: true, setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const tokenize = (prefix = '') => prefix + crypto.randomBytes(18).toString('hex');
export const fileUrl = (file) => {
  if (!file) return null;
  const sub = file.destination === attendanceUploadsDir ? 'attendance/' : '';
  return `/uploads/${sub}${file.filename}`;
};

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const toAttendance = /\/attendance\/(clock|leave)/.test(String(req.originalUrl || ''));
    cb(null, toAttendance ? attendanceUploadsDir : uploadsDir);
  },
  filename: (_req, file, cb) => {
    const safe = path.basename(file.originalname).replace(/[^\w.\-]+/g, '-').slice(-80);
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safe}`);
  },
});
const allowedExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.tif', '.tiff', '.pdf', '.psd', '.ai', '.cdr', '.zip', '.rar', '.svg']);
const designFileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!allowedExt.has(ext)) return cb(new Error('Format file tidak didukung. Gunakan gambar, PDF, TIF, PSD, AI, CDR, atau ZIP.'));
  cb(null, true);
};
export const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: designFileFilter,
});
// Batas keras untuk unggahan materi desain; batas efektif dibaca dari
// pengaturan max_design_file_mb dan divalidasi di route.
export const designUpload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: designFileFilter,
});

export const ROLE_LABEL = {
  super_admin: 'Super Admin',
  owner: 'Owner',
  admin: 'Admin',
  desainer: 'Desainer',
  operator_cetak: 'Operator Cetak',
  finishing: 'Finishing',
  advertising: 'Advertising',
};
export const ALL_ROLES = Object.keys(ROLE_LABEL);

export function signUser(user) {
  return jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '14d' });
}

export function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
    const cookieToken = parseCookies(req.headers.cookie || '')[COOKIE_NAME] || '';
    const token = bearer || cookieToken;
    if (!token) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login kembali.' });
  }
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Tidak terautentikasi.' });
    if (req.user.role === 'super_admin' || roles.includes(req.user.role)) return next();
    return res.status(403).json({ error: 'Anda tidak memiliki akses ke fitur ini.' });
  };
}

export function allowExact(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Tidak terautentikasi.' });
    if (roles.includes(req.user.role)) return next();
    return res.status(403).json({ error: 'Anda tidak memiliki akses ke menu Serah Terima.' });
  };
}

function sanitizeUser(user) {
  const { password, ...rest } = user;
  return rest;
}

export function assertProductionSecret() {
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET wajib diset di .env saat NODE_ENV=production.');
  }
}

// ── AUTH ────────────────────────────────────────────────────────────────────
app.post('/api/auth/login', loginLimiter, ah(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email dan password wajib diisi.' });
  const user = await one('SELECT * FROM users WHERE email=? AND active=1', [String(email).trim().toLowerCase()]);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Email atau password salah.' });
  }
  const token = signUser(user);
  setSessionCookie(req, res, token);
  await audit({ user }, 'login', 'auth', user.id, `${user.name} login`);
  res.json({ token, user: sanitizeUser(user) });
}));

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', auth, ah(async (req, res) => {
  const user = await one('SELECT id,name,email,role,phone,base_salary,active,created_at FROM users WHERE id=?', [req.user.id]);
  if (!user || !user.active) return res.status(401).json({ error: 'Akun tidak aktif.' });
  res.json({ user });
}));

app.post('/api/auth/password', auth, ah(async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 6) return res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
  const user = await one('SELECT * FROM users WHERE id=?', [req.user.id]);
  if (!user || !bcrypt.compareSync(current_password || '', user.password)) {
    return res.status(400).json({ error: 'Password saat ini salah.' });
  }
  await query('UPDATE users SET password=? WHERE id=?', [bcrypt.hashSync(String(new_password), 10), req.user.id]);
  await audit(req, 'ubah_password', 'users', req.user.id, 'Password diubah sendiri');
  res.json({ ok: true });
}));

app.get('/api/events', (req, res) => {
  let user;
  try {
    user = jwt.verify(parseCookies(req.headers.cookie || '')[COOKIE_NAME] || '', JWT_SECRET);
  } catch {
    return res.status(401).end();
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const remove = addClient(res, user);
  req.on('close', remove);
});

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  build: BUILD_ID,
  db_mode: getDbMode(),
  realtime_clients: clientCount(),
  wa_connected: isWaConnected(),
  uptime_seconds: Math.round(process.uptime()),
  time: new Date().toISOString(),
}));

app.get('/api/public/settings', ah(async (_req, res) => {
  const settings = await getSettings();
  res.json({
    company_name: settings.company_name,
    company_tagline: settings.company_tagline,
    company_address: settings.company_address,
    company_phone: settings.company_phone,
    company_email: settings.company_email,
    wa_signature: settings.wa_signature,
  });
}));

// ── USERS ───────────────────────────────────────────────────────────────────
app.get('/api/users', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const rows = await query('SELECT id,name,email,role,phone,base_salary,active,created_at FROM users ORDER BY FIELD(role,"super_admin","owner","admin","desainer","operator_cetak","finishing","advertising"), name');
  res.json({ users: rows });
}));

app.post('/api/users', auth, allow('super_admin'), ah(async (req, res) => {
  const { name, email, password, role, phone, base_salary } = req.body || {};
  if (!name || !email || !password || !role) return res.status(400).json({ error: 'Nama, email, password, dan role wajib diisi.' });
  if (!ALL_ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' });
  const exists = await one('SELECT id FROM users WHERE email=?', [String(email).trim().toLowerCase()]);
  if (exists) return res.status(400).json({ error: 'Email sudah digunakan.' });
  const result = await query('INSERT INTO users (name,email,password,role,phone,base_salary) VALUES (?,?,?,?,?,?)', [
    name, String(email).trim().toLowerCase(), bcrypt.hashSync(String(password), 10), role, phone || null, num(base_salary),
  ]);
  await audit(req, 'tambah_user', 'users', result.insertId, `${name} (${role})`);
  const user = await one('SELECT id,name,email,role,phone,base_salary,active,created_at FROM users WHERE id=?', [result.insertId]);
  res.status(201).json({ user });
}));

app.put('/api/users/:id', auth, allow('super_admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM users WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'User tidak ditemukan.' });
  const { name, email, role, phone, base_salary, active, password } = req.body || {};
  if (role && !ALL_ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' });
  if (email && email !== target.email) {
    const dup = await one('SELECT id FROM users WHERE email=? AND id<>?', [String(email).trim().toLowerCase(), id]);
    if (dup) return res.status(400).json({ error: 'Email sudah digunakan.' });
  }
  await query('UPDATE users SET name=?,email=?,role=?,phone=?,base_salary=?,active=? WHERE id=?', [
    name ?? target.name,
    String(email ?? target.email).trim().toLowerCase(),
    role ?? target.role,
    phone ?? target.phone,
    base_salary !== undefined ? num(base_salary) : target.base_salary,
    active !== undefined ? (active ? 1 : 0) : target.active,
    id,
  ]);
  if (password) {
    if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' });
    await query('UPDATE users SET password=? WHERE id=?', [bcrypt.hashSync(String(password), 10), id]);
  }
  await audit(req, 'ubah_user', 'users', id, `${target.name}`);
  const user = await one('SELECT id,name,email,role,phone,base_salary,active,created_at FROM users WHERE id=?', [id]);
  res.json({ user });
}));

// ── CUSTOMERS ───────────────────────────────────────────────────────────────
app.get('/api/customers', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  const rows = await query(
    `SELECT c.*,
       (SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id) AS order_count,
       (SELECT COALESCE(SUM(o.total-o.paid),0) FROM orders o WHERE o.customer_id=c.id AND o.payment_status<>'lunas' AND o.status<>'dibatalkan') AS outstanding,
       (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id=c.id) AS last_order
     FROM customers c
     WHERE c.name LIKE ? OR c.phone LIKE ? OR c.company LIKE ? OR c.code LIKE ?
     ORDER BY c.created_at DESC`,
    [q, q, q, q],
  );
  res.json({ customers: rows });
}));

app.get('/api/customers/:id', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const customer = await one('SELECT * FROM customers WHERE id=?', [Number(req.params.id)]);
  if (!customer) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
  const orders = await query(
    `SELECT o.id,o.no_nota,o.status,o.payment_status,o.total,o.paid,o.created_at,o.deadline
     FROM orders o WHERE o.customer_id=? ORDER BY o.created_at DESC`, [customer.id],
  );
  const settings = await getSettings();
  customer.self_url = `${String(settings.app_url || '').replace(/\/+$/, '')}/self/c/${customer.access_token}`;
  res.json({ customer, orders });
}));

app.post('/api/customers', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const { name, phone, email, company, address, category, notes } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'Nama dan nomor WhatsApp wajib diisi.' });
  const count = await one('SELECT COUNT(*) AS total FROM customers');
  const code = `CUST-${String(Number(count.total) + 1).padStart(4, '0')}`;
  const result = await query(
    'INSERT INTO customers (code,name,phone,email,company,address,category,access_token,notes) VALUES (?,?,?,?,?,?,?,?,?)',
    [code, name, phone, email || null, company || null, address || null, category || 'umum', tokenize('cust-'), notes || null],
  );
  await audit(req, 'tambah_pelanggan', 'customers', result.insertId, name);
  const customer = await one('SELECT * FROM customers WHERE id=?', [result.insertId]);
  res.status(201).json({ customer });
}));

app.put('/api/customers/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM customers WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
  const { name, phone, email, company, address, category, notes } = req.body || {};
  await query('UPDATE customers SET name=?,phone=?,email=?,company=?,address=?,category=?,notes=? WHERE id=?', [
    name ?? target.name, phone ?? target.phone, email ?? target.email, company ?? target.company,
    address ?? target.address, category ?? target.category, notes ?? target.notes, id,
  ]);
  await audit(req, 'ubah_pelanggan', 'customers', id, target.name);
  res.json({ customer: await one('SELECT * FROM customers WHERE id=?', [id]) });
}));

app.post('/api/customers/:id/rotate-token', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const token = tokenize('cust-');
  await query('UPDATE customers SET access_token=? WHERE id=?', [token, id]);
  await audit(req, 'rotate_token', 'customers', id, 'Token akses pelanggan diperbarui');
  res.json({ access_token: token });
}));

// ── PRODUCTS / FINISHINGS ───────────────────────────────────────────────────
app.get('/api/products', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  res.json({ products: await query('SELECT * FROM products ORDER BY active DESC, name') });
}));

app.post('/api/products', auth, allow('admin'), ah(async (req, res) => {
  const { name, category, unit, price, cost, stock, min_stock, description } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nama produk wajib diisi.' });
  const result = await query(
    'INSERT INTO products (name,category,unit,price,cost,stock,min_stock,description) VALUES (?,?,?,?,?,?,?,?)',
    [name, category === 'satuan' ? 'satuan' : 'meteran', unit || (category === 'satuan' ? 'pcs' : 'm2'), num(price), num(cost), num(stock), num(min_stock), description || null],
  );
  await audit(req, 'tambah_produk', 'products', result.insertId, name);
  res.status(201).json({ product: await one('SELECT * FROM products WHERE id=?', [result.insertId]) });
}));

app.put('/api/products/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM products WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'Produk tidak ditemukan.' });
  const b = req.body || {};
  await query('UPDATE products SET name=?,category=?,unit=?,price=?,cost=?,stock=?,min_stock=?,description=?,active=? WHERE id=?', [
    b.name ?? target.name, b.category ?? target.category, b.unit ?? target.unit,
    b.price !== undefined ? num(b.price) : target.price, b.cost !== undefined ? num(b.cost) : target.cost,
    b.stock !== undefined ? num(b.stock) : target.stock, b.min_stock !== undefined ? num(b.min_stock) : target.min_stock,
    b.description ?? target.description, b.active !== undefined ? (b.active ? 1 : 0) : target.active, id,
  ]);
  res.json({ product: await one('SELECT * FROM products WHERE id=?', [id]) });
}));

app.get('/api/finishings', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  res.json({ finishings: await query('SELECT * FROM finishings ORDER BY active DESC, id') });
}));

app.post('/api/finishings', auth, allow('admin'), ah(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Nama finishing wajib diisi.' });
  const result = await query(
    'INSERT INTO finishings (name,extra_left_cm,extra_right_cm,extra_top_cm,extra_bottom_cm,price,price_unit,description) VALUES (?,?,?,?,?,?,?,?)',
    [b.name, num(b.extra_left_cm), num(b.extra_right_cm), num(b.extra_top_cm), num(b.extra_bottom_cm), num(b.price), b.price_unit === 'm2' ? 'm2' : 'pcs', b.description || null],
  );
  res.status(201).json({ finishing: await one('SELECT * FROM finishings WHERE id=?', [result.insertId]) });
}));

app.put('/api/finishings/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM finishings WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'Finishing tidak ditemukan.' });
  const b = req.body || {};
  await query('UPDATE finishings SET name=?,extra_left_cm=?,extra_right_cm=?,extra_top_cm=?,extra_bottom_cm=?,price=?,price_unit=?,description=?,active=? WHERE id=?', [
    b.name ?? target.name,
    b.extra_left_cm !== undefined ? num(b.extra_left_cm) : target.extra_left_cm,
    b.extra_right_cm !== undefined ? num(b.extra_right_cm) : target.extra_right_cm,
    b.extra_top_cm !== undefined ? num(b.extra_top_cm) : target.extra_top_cm,
    b.extra_bottom_cm !== undefined ? num(b.extra_bottom_cm) : target.extra_bottom_cm,
    b.price !== undefined ? num(b.price) : target.price,
    b.price_unit ?? target.price_unit,
    b.description ?? target.description,
    b.active !== undefined ? (b.active ? 1 : 0) : target.active,
    id,
  ]);
  res.json({ finishing: await one('SELECT * FROM finishings WHERE id=?', [id]) });
}));

// ── MATERIALS & OFFCUTS ─────────────────────────────────────────────────────
app.get('/api/materials', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const [materials, offcuts] = await Promise.all([
    query('SELECT *, ROUND(remaining_length_m*width_m,2) AS remaining_m2 FROM materials ORDER BY active DESC, type, width_m'),
    query('SELECT o.*, m.code AS material_code FROM offcuts o LEFT JOIN materials m ON m.id=o.material_id ORDER BY o.status, o.created_at DESC'),
  ]);
  // Harga bahan (HPP) hanya untuk admin/owner/super_admin.
  const rows = req.user.role === 'operator_cetak'
    ? materials.map((m) => { const copy = { ...m }; delete copy.price_per_m; return copy; })
    : materials;
  res.json({ materials: rows, offcuts });
}));

app.post('/api/materials', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  if (!b.code || !b.name || !b.width_m) return res.status(400).json({ error: 'Kode, nama, dan lebar bahan wajib diisi.' });
  const result = await query(
    'INSERT INTO materials (code,name,type,width_m,initial_length_m,remaining_length_m,price_per_m) VALUES (?,?,?,?,?,?,?)',
    [b.code, b.name, b.type || b.name, num(b.width_m), num(b.initial_length_m, num(b.remaining_length_m)), num(b.remaining_length_m, num(b.initial_length_m)), num(b.price_per_m)],
  );
  await query('INSERT INTO material_movements (material_id,type,length_m,width_m,area_m2,ref_type,note,created_by) VALUES (?,?,?,?,?,?,?,?)', [
    result.insertId, 'masuk', num(b.remaining_length_m, num(b.initial_length_m)), num(b.width_m), round2(num(b.remaining_length_m, num(b.initial_length_m)) * num(b.width_m)), 'material', 'Stok awal', req.user.id,
  ]);
  await audit(req, 'tambah_bahan', 'materials', result.insertId, b.code);
  res.status(201).json({ material: await one('SELECT * FROM materials WHERE id=?', [result.insertId]) });
}));

app.post('/api/materials/:id/restock', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const material = await one('SELECT * FROM materials WHERE id=?', [id]);
  if (!material) return res.status(404).json({ error: 'Bahan tidak ditemukan.' });
  const length = Number(req.body?.length_m);
  if (!Number.isFinite(length) || length <= 0) return res.status(400).json({ error: 'Panjang penambahan harus berupa angka lebih dari 0.' });
  const note = String(req.body?.note || '').trim().slice(0, 200) || 'Penambahan stok';
  await query('UPDATE materials SET remaining_length_m=remaining_length_m+?, active=1 WHERE id=?', [length, id]);
  await query('INSERT INTO material_movements (material_id,type,length_m,width_m,area_m2,ref_type,note,created_by) VALUES (?,?,?,?,?,?,?,?)', [
    id, 'masuk', length, material.width_m, round2(length * Number(material.width_m)), 'restock', note, req.user.id,
  ]);
  await audit(req, 'restock_bahan', 'materials', id, `${material.code} +${length}m${note ? ` - ${note}` : ''}`);
  res.json({ material: await one('SELECT * FROM materials WHERE id=?', [id]) });
}));

app.put('/api/materials/:id', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM materials WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'Bahan tidak ditemukan.' });
  const b = req.body || {};
  // Operator hanya boleh mengkoreksi sisa stok fisik, bukan data master bahan.
  if (req.user.role === 'operator_cetak') {
    if (b.remaining_length_m !== undefined) {
      if (b.remaining_length_m === '' || !Number.isFinite(Number(b.remaining_length_m)) || Number(b.remaining_length_m) < 0) {
        return res.status(400).json({ error: 'Sisa panjang aktual harus berupa angka ≥ 0.' });
      }
    }
    const remaining = b.remaining_length_m !== undefined ? Math.round(Number(b.remaining_length_m) * 100) / 100 : Number(target.remaining_length_m);
    if (!Number.isFinite(remaining) || remaining < 0) return res.status(400).json({ error: 'Sisa panjang aktual tidak valid.' });
    const oldRemaining = Number(target.remaining_length_m || 0);
    const delta = round2(remaining - oldRemaining);
    const noteText = String(b.note || '').trim().slice(0, 160);
    await query('UPDATE materials SET remaining_length_m=?,active=? WHERE id=?', [remaining, remaining > 0.01 ? 1 : 0, id]);
    await query('INSERT INTO material_movements (material_id,type,length_m,width_m,area_m2,ref_type,note,created_by) VALUES (?,?,?,?,?,?,?,?)', [
      id, 'koreksi', Math.abs(delta), target.width_m,
      round2(Math.abs(delta) * Number(target.width_m)), 'koreksi',
      `Koreksi operator: ${oldRemaining}m → ${remaining}m (${delta >= 0 ? '+' : ''}${delta}m)${noteText ? ` - ${noteText}` : ''}`,
      req.user.id,
    ]);
    await audit(req, 'koreksi_stok', 'materials', id, `${target.code} ${oldRemaining}m → ${remaining}m${noteText ? ` - ${noteText}` : ''}`);
    return res.json({ material: await one('SELECT * FROM materials WHERE id=?', [id]) });
  }
  if (b.remaining_length_m !== undefined) {
    if (b.remaining_length_m === '' || !Number.isFinite(Number(b.remaining_length_m)) || Number(b.remaining_length_m) < 0) {
      return res.status(400).json({ error: 'Sisa panjang aktual harus berupa angka ≥ 0.' });
    }
  }
  const nextRemaining = b.remaining_length_m !== undefined ? Number(b.remaining_length_m) : Number(target.remaining_length_m);
  await query('UPDATE materials SET code=?,name=?,type=?,width_m=?,remaining_length_m=?,price_per_m=?,active=? WHERE id=?', [
    b.code ?? target.code, b.name ?? target.name, b.type ?? target.type,
    b.width_m !== undefined ? num(b.width_m) : target.width_m,
    nextRemaining,
    b.price_per_m !== undefined ? num(b.price_per_m) : target.price_per_m,
    b.active !== undefined ? (b.active ? 1 : 0) : target.active, id,
  ]);
  res.json({ material: await one('SELECT * FROM materials WHERE id=?', [id]) });
}));

app.get('/api/material-movements', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || 80), 10) || 80));
  const rows = await query(
    `SELECT mm.*, m.code AS material_code, m.name AS material_name, u.name AS user_name
     FROM material_movements mm LEFT JOIN materials m ON m.id=mm.material_id LEFT JOIN users u ON u.id=mm.created_by
     ORDER BY mm.created_at DESC, mm.id DESC LIMIT ${limit}`,
  );
  res.json({ movements: rows });
}));

app.get('/api/offcuts', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (_req, res) => {
  res.json({ offcuts: await query('SELECT o.*, m.code AS material_code FROM offcuts o LEFT JOIN materials m ON m.id=o.material_id ORDER BY o.status, o.created_at DESC') });
}));

// Operator boleh menambah/mengoreksi bahan sisa secara manual.
app.post('/api/offcuts', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const b = req.body || {};
  const material = b.material_id ? await one('SELECT * FROM materials WHERE id=?', [Number(b.material_id)]) : null;
  const width = num(b.width_m);
  const length = num(b.length_m);
  if (width <= 0 || length <= 0) return res.status(400).json({ error: 'Lebar dan panjang bahan sisa wajib diisi.' });
  const code = String(b.code || `OFF-MANUAL-${String(Date.now()).slice(-6)}`).slice(0, 60);
  const result = await query(
    "INSERT INTO offcuts (material_id,code,type,width_m,length_m,status,note) VALUES (?,?,?,?,?, 'tersedia',?)",
    [material?.id || null, code, b.type || material?.type || 'Lainnya', width, length, b.note || 'Input manual operator'],
  );
  await query('INSERT INTO material_movements (material_id,offcut_id,type,length_m,width_m,area_m2,ref_type,note,created_by) VALUES (?,?,?,?,?,?,?,?,?)', [
    material?.id || null, result.insertId, 'offcut', length, width, round2(width * length), 'offcut', `Bahan sisa ${code}`, req.user.id,
  ]);
  await audit(req, 'tambah_offcut', 'offcuts', result.insertId, `${code} • ${width}x${length}m`);
  res.status(201).json({ offcut: await one('SELECT * FROM offcuts WHERE id=?', [result.insertId]) });
}));

app.put('/api/offcuts/:id', auth, allow('admin', 'owner', 'operator_cetak'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const target = await one('SELECT * FROM offcuts WHERE id=?', [id]);
  if (!target) return res.status(404).json({ error: 'Bahan sisa tidak ditemukan.' });
  const b = req.body || {};
  const nextWidth = b.width_m !== undefined ? Math.max(0, Number(b.width_m)) : Number(target.width_m);
  const nextLength = b.length_m !== undefined ? Math.max(0, Number(b.length_m)) : Number(target.length_m);
  if (!Number.isFinite(nextWidth) || !Number.isFinite(nextLength) || nextWidth <= 0 || nextLength <= 0) {
    return res.status(400).json({ error: 'Lebar dan panjang offcut harus berupa angka lebih dari 0.' });
  }
  const nextMaterialId = b.material_id !== undefined ? Number(b.material_id) || null : target.material_id;
  const nextStatus = b.status === 'terpakai' ? 'terpakai' : b.status === 'tersedia' ? 'tersedia' : target.status;
  await query('UPDATE offcuts SET material_id=?,type=?,width_m=?,length_m=?,status=?,note=? WHERE id=?', [
    nextMaterialId,
    b.type ?? target.type,
    nextWidth,
    nextLength,
    nextStatus,
    b.note !== undefined ? String(b.note || '').slice(0, 255) : target.note,
    id,
  ]);
  if (nextWidth !== Number(target.width_m) || nextLength !== Number(target.length_m) || nextMaterialId !== target.material_id) {
    await query('INSERT INTO material_movements (material_id,offcut_id,type,length_m,width_m,area_m2,ref_type,note,created_by) VALUES (?,?,?,?,?,?,?,?,?)', [
      nextMaterialId, id, 'koreksi', Math.abs(nextLength - Number(target.length_m)), nextWidth,
      round2(nextWidth * nextLength), 'koreksi',
      `Koreksi offcut ${target.code}: ${target.width_m}x${target.length_m}m → ${nextWidth}x${nextLength}m`, req.user.id,
    ]);
  }
  await audit(req, 'update_offcut', 'offcuts', id, `${target.code} → ${nextWidth}x${nextLength}m`);
  res.json({ offcut: await one('SELECT * FROM offcuts WHERE id=?', [id]) });
}));

app.delete('/api/offcuts/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  await query('DELETE FROM offcuts WHERE id=?', [id]);
  await audit(req, 'hapus_offcut', 'offcuts', id, '');
  res.json({ ok: true });
}));

// ── NOTIFICATIONS ───────────────────────────────────────────────────────────
app.get('/api/notifications', auth, ah(async (req, res) => {
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || 40), 10) || 40));
  const rows = await query(
    `SELECT * FROM notifications
     WHERE target_role=? OR user_id=? OR (target_role IS NULL AND user_id IS NULL)
     ORDER BY created_at DESC, id DESC LIMIT ${limit}`,
    [req.user.role, req.user.id],
  );
  const unread = await one(
    `SELECT COUNT(*) AS total FROM notifications
     WHERE read_at IS NULL AND (target_role=? OR user_id=? OR (target_role IS NULL AND user_id IS NULL))`,
    [req.user.role, req.user.id],
  );
  res.json({ notifications: rows, unread: Number(unread.total) });
}));

app.post('/api/notifications/read', auth, ah(async (req, res) => {
  const { id, all } = req.body || {};
  if (all) {
    await query(
      "UPDATE notifications SET read_at=NOW() WHERE read_at IS NULL AND (target_role=? OR user_id=? OR (target_role IS NULL AND user_id IS NULL))",
      [req.user.role, req.user.id],
    );
  } else if (id) {
    await query('UPDATE notifications SET read_at=NOW() WHERE id=?', [Number(id)]);
  }
  res.json({ ok: true });
}));

// ── SETTINGS ────────────────────────────────────────────────────────────────
app.get('/api/settings', auth, allow('admin', 'owner'), ah(async (_req, res) => res.json({ settings: await getSettings() })));

app.put('/api/settings', auth, allow('super_admin'), ah(async (req, res) => {
  const body = req.body || {};
  for (const [key, value] of Object.entries(body)) {
    if (!/^[a-z0-9_]{2,80}$/.test(key)) continue;
    await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [key, value == null ? '' : String(value).slice(0, 5000)]);
  }
  await getSettings(true);
  await audit(req, 'ubah_setting', 'settings', null, Object.keys(body).join(', '));
  res.json({ settings: await getSettings(true) });
}));

app.get('/api/audit-logs', auth, allow('owner'), ah(async (_req, res) => {
  res.json({ logs: await query('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 100') });
}));

// ── UPLOAD ──────────────────────────────────────────────────────────────────
app.post('/api/upload', auth, allow('admin', 'owner'), upload.single('file'), ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File tidak ditemukan.' });
  res.json({ url: fileUrl(req.file), name: req.file.originalname, size: req.file.size });
}));

export async function startServer() {
  assertProductionSecret();
  await new Promise((resolve, reject) => {
    const server = app.listen(PORT, '0.0.0.0', () => resolve(server));
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(Object.assign(
          new Error(`Port ${PORT} sudah dipakai proses lain. Hentikan proses tersebut atau ubah PORT di .env.`),
          { status: 409 },
        ));
        return;
      }
      reject(error);
    });
  });
  console.log(`\n  Reffo Digital Printing API  →  http://0.0.0.0:${PORT}`);
  console.log(`  Mode: ${process.env.NODE_ENV || 'development'}  |  Realtime SSE aktif\n`);
  return app;
}

export { PORT };
