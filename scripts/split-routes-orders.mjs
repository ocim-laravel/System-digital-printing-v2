// D3: pecah server/routes-orders.js menjadi modul berurutan (lookup, manage, pickup+wa).
// Urutan registrasi route dipertahankan lewat urutan router.use() di agregator.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd());
const srcFile = path.join(root, 'server/routes-orders.js');
const outDir = path.join(root, 'server/routes/orders');
const lines = fs.readFileSync(srcFile, 'utf8').split(/\r?\n/);

// Batas berdasarkan baris awal route (1-based) dari peta yang sudah diperiksa.
const starts = lines
  .map((line, index) => (/^router\.(get|post|put|patch|delete)\('/.test(line) ? index + 1 : 0))
  .filter(Boolean);
if (!starts.length) throw new Error('Tidak menemukan route.');

const range = (from, to) => lines.slice(from - 1, to).join('\r\n');

const header = `import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { query, one, tx, txQuery } from '../../db.js';
import {
  getSettings, appUrl, audit, addTimeline, notify, notifyRoles, getOrderDetail, getOrderItems,
  recomputeOrder, nextNota, buildAndQueueWa, deliverWa, createWaMessage, sanitizePublicOrder,
  inferMaterialType, sanitizeForRole,
} from '../../helpers.js';
import { streamNotaPdf, generateNotaPdfBuffer } from '../../nota.js';
import { isWaConnected } from '../../wa-client.js';
import { broadcast, broadcastScoped } from '../../realtime.js';
import {
  auth, allow, allowExact, ah, upload, designUpload, uploadsDir, fileUrl, num, round2, tokenize, todayStr,
} from '../../core.js';
import {
  bad, DESIGN_STATUSES, PRE_PRODUCTION, sanitizeFilePart, normalizeName, dateOnly,
  stripFinance, sanitizePickupOrder, listOrders,
} from './shared.js';

const router = Router();

`;

const sharedSource = `import { query, one } from '../../db.js';
import { sanitizeForRole } from '../../helpers.js';

export const bad = (message, status = 400) => Object.assign(new Error(message), { status });
export const DESIGN_STATUSES = ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'];
export const PRE_PRODUCTION = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak'];

export const sanitizeFilePart = (value, fallback = 'File') => {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
};

export const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

export const dateOnly = (value) => {
  const text = String(value || '').trim();
  return /^\\d{4}-\\d{2}-\\d{2}$/.test(text) ? text : null;
};

export function stripFinance(order) {
  for (const field of ['subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status']) delete order[field];
  delete order.nota_token;
  delete order.verify_token;
  delete order.payments;
  delete order.qrcodes;
  delete order.links;
  delete order.can_download_nota;
  return order;
}

export function sanitizePickupOrder(order, role) {
  if (!order) return null;
  if (['admin', 'super_admin'].includes(role)) return order;
  const clean = sanitizeForRole(order, role);
  delete clean.customer_phone;
  delete clean.customer_email;
  delete clean.customer_address;
  delete clean.customer_token;
  delete clean.customer_category;
  delete clean.pickup_phone;
  delete clean.approval_token;
  return clean;
}

export async function listOrders(req) {
${lines.slice(63, 128).join('\r\n')}
}
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'shared.js'), sharedSource, 'utf8');

const groups = [
  { file: 'lookup.js', from: 131, to: 504 },
  { file: 'manage.js', from: 505, to: 1002 },
  { file: 'pickup-wa.js', from: 1003, to: lines.length },
];

for (const group of groups) {
  const body = range(group.from, group.to);
  fs.writeFileSync(path.join(outDir, group.file), `${header}${body}\r\n\r\nexport default router;\r\n`, 'utf8');
}

const aggregator = `import { Router } from 'express';
import lookupRouter from './routes/orders/lookup.js';
import manageRouter from './routes/orders/manage.js';
import pickupWaRouter from './routes/orders/pickup-wa.js';

// Urutan WAJIB dijaga: lookup (rute statis) harus dievaluasi sebelum /orders/:id.
const router = Router();
router.use(lookupRouter);
router.use(manageRouter);
router.use(pickupWaRouter);

export default router;
`;
fs.writeFileSync(srcFile, aggregator, 'utf8');
console.log(`[d3] agregator ditulis; modul: ${groups.map((g) => `${g.file}(${g.to - g.from + 1} baris)`).join(', ')}`);
