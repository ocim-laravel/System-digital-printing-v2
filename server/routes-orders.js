import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { query, one, tx, txQuery } from './db.js';
import {
  getSettings, appUrl, audit, addTimeline, notify, notifyRoles, getOrderDetail, getOrderItems,
  recomputeOrder, nextNota, buildAndQueueWa, deliverWa, createWaMessage, sanitizePublicOrder,
  inferMaterialType, sanitizeForRole,
} from './helpers.js';
import { streamNotaPdf, generateNotaPdfBuffer } from './nota.js';
import { isWaConnected } from './wa-client.js';
import { broadcast } from './realtime.js';
import { auth, allow, allowExact, ah, upload, designUpload, uploadsDir, fileUrl, num, round2, tokenize, todayStr } from './core.js';

const router = Router();
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

const DESIGN_STATUSES = ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'];
const PRE_PRODUCTION = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak'];

const sanitizeFilePart = (value, fallback = 'File') => {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
};

const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

const dateOnly = (value) => {
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};

function stripFinance(order) {
  for (const field of ['subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status']) delete order[field];
  delete order.nota_token;
  delete order.verify_token;
  delete order.payments;
  delete order.qrcodes;
  delete order.links;
  delete order.can_download_nota;
  return order;
}

function sanitizePickupOrder(order, role) {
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

async function listOrders(req) {
  const where = [];
  const params = [];
  if (req.user.role === 'operator_cetak') {
    where.push("o.status <> 'dibatalkan'");
    where.push("EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.file_print IS NOT NULL AND i.file_print <> '' AND i.status IN ('siap_cetak','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','selesai'))");
  }
  const status = String(req.query.status || '').trim();
  if (status === 'active') where.push("o.status NOT IN ('selesai','dibatalkan')");
  else if (status && status !== 'all') {
    const list = status.split(',').map((s) => s.trim()).filter(Boolean);
    where.push(`o.status IN (${list.map(() => '?').join(',')})`);
    params.push(...list);
  }
  if (req.query.payment_status) {
    where.push('o.payment_status=?');
    params.push(req.query.payment_status);
  }
  if (req.query.customer_id) {
    where.push('o.customer_id=?');
    params.push(Number(req.query.customer_id));
  }
  if (req.query.overdue === '1') {
    where.push("o.deadline IS NOT NULL AND o.deadline < CURDATE() AND o.status<>'selesai' AND o.status<>'dibatalkan'");
  }
  if (req.query.from) {
    where.push('DATE(o.created_at) >= ?');
    params.push(req.query.from);
  }
  if (req.query.to) {
    where.push('DATE(o.created_at) <= ?');
    params.push(req.query.to);
  }
  if (req.query.q) {
    const q = `%${String(req.query.q).trim()}%`;
    where.push('(o.no_nota LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)');
    params.push(q, q, q, q);
  }
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || 50), 10) || 50));
  const page = Math.max(1, parseInt(String(req.query.page || 1), 10) || 1);
  const offset = (page - 1) * limit;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [orders, total] = await Promise.all([
    query(
      `SELECT o.*, c.name AS customer_name, c.company AS customer_company, c.phone AS customer_phone, c.category AS customer_category,
         d.name AS designer_name, op.name AS operator_name, f.name AS finisher_name,
         (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
         (SELECT COALESCE(SUM(i.qty),0) FROM order_items i WHERE i.order_id=o.id) AS total_qty,
         (SELECT GROUP_CONCAT(i.status) FROM order_items i WHERE i.order_id=o.id) AS item_statuses,
         (SELECT COUNT(*) FROM packing pk WHERE pk.order_id=o.id) AS packing_count
       FROM orders o JOIN customers c ON c.id=o.customer_id
       LEFT JOIN users d ON d.id=o.designer_id LEFT JOIN users op ON op.id=o.operator_id LEFT JOIN users f ON f.id=o.finisher_id
       ${whereSql}
       ORDER BY FIELD(o.priority,'express','normal'), o.created_at DESC, o.id DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    ),
    one(`SELECT COUNT(*) AS total FROM orders o JOIN customers c ON c.id=o.customer_id ${whereSql}`, params),
  ]);
  for (const order of orders) {
    order.item_statuses = order.item_statuses ? String(order.item_statuses).split(',') : [];
    order.remaining = Math.max(0, Number(order.total) - Number(order.paid));
    order.can_edit = PRE_PRODUCTION.includes(order.status);
    if (!['admin', 'owner', 'super_admin'].includes(req.user.role)) stripFinance(order);
  }
  return { orders, total: Number(total.total), page, limit };
}

router.get('/orders', auth, ah(async (req, res) => {
  if (req.user.role === 'advertising') throw bad('Role Advertising tidak memiliki akses ke daftar order printing.', 403);
  res.json(await listOrders(req));
}));

router.get('/orders/export.csv', auth, allow('admin', 'owner', 'super_admin'), ah(async (req, res) => {
  const where = [];
  const params = [];
  const status = String(req.query.status || '').trim();
  if (status === 'active') where.push("o.status NOT IN ('selesai','dibatalkan')");
  else if (status && status !== 'all') {
    const list = status.split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length) {
      where.push(`o.status IN (${list.map(() => '?').join(',')})`);
      params.push(...list);
    }
  }
  if (req.query.payment_status) {
    where.push('o.payment_status=?');
    params.push(req.query.payment_status);
  }
  if (req.query.overdue === '1') {
    where.push("o.deadline IS NOT NULL AND o.deadline < CURDATE() AND o.status NOT IN ('selesai','dibatalkan')");
  }
  if (req.query.from) {
    where.push('DATE(o.created_at) >= ?');
    params.push(req.query.from);
  }
  if (req.query.to) {
    where.push('DATE(o.created_at) <= ?');
    params.push(req.query.to);
  }
  if (req.query.q) {
    const q = `%${String(req.query.q).trim()}%`;
    where.push('(o.no_nota LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)');
    params.push(q, q, q, q);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT o.no_nota, DATE_FORMAT(o.created_at,'%Y-%m-%d') AS tanggal, c.name AS pelanggan,
       c.company AS perusahaan, c.phone AS telepon, o.status, o.payment_status, o.priority,
       o.total, o.paid, GREATEST(0, o.total - o.paid) AS sisa,
       DATE_FORMAT(o.deadline,'%Y-%m-%d') AS deadline,
       COALESCE(d.name,'') AS desainer, COALESCE(op.name,'') AS operator, COALESCE(f.name,'') AS finishing
     FROM orders o JOIN customers c ON c.id=o.customer_id
     LEFT JOIN users d ON d.id=o.designer_id LEFT JOIN users op ON op.id=o.operator_id LEFT JOIN users f ON f.id=o.finisher_id
     ${whereSql}
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT 5000`,
    params,
  );
  const header = ['No Nota', 'Tanggal', 'Pelanggan', 'Perusahaan', 'Telepon', 'Status Produksi', 'Status Bayar', 'Prioritas', 'Total', 'Dibayar', 'Sisa', 'Deadline', 'Desainer', 'Operator', 'Finishing'];
  const cell = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header, ...rows.map((row) => [
    row.no_nota, row.tanggal, row.pelanggan, row.perusahaan, row.telepon, row.status,
    row.payment_status, row.priority, row.total, row.paid, row.sisa, row.deadline,
    row.desainer, row.operator, row.finishing,
  ])].map((line) => line.map(cell).join(','));
  const filename = `order-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
}));

router.get('/orders/import-references', auth, allow('admin'), ah(async (_req, res) => {
  const [products, finishings, settings] = await Promise.all([
    query('SELECT id,name,category,unit,price,active FROM products WHERE active=1 ORDER BY category, name'),
    query('SELECT id,name,price,price_unit,active FROM finishings WHERE active=1 ORDER BY name'),
    getSettings(),
  ]);
  res.json({
    products,
    finishings,
    max_import_file_mb: Math.max(1, num(settings.max_import_file_mb, 5)),
    max_design_file_mb: Math.max(1, num(settings.max_design_file_mb, 50)),
  });
}));

router.post('/orders/upload-design', auth, allow('admin', 'owner'), designUpload.single('file'), ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File tidak ditemukan.' });
  const settings = await getSettings();
  const maxMb = Math.max(1, num(settings.max_design_file_mb, 50));
  if (req.file.size > maxMb * 1024 * 1024) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: `Ukuran file melebihi batas maksimal ${maxMb} MB yang diatur Super Admin.` });
  }

  const customerPart = sanitizeFilePart(req.body?.customer_name, 'Pelanggan');
  const ext = path.extname(req.file.originalname).toLowerCase();
  const base = sanitizeFilePart(path.basename(req.file.originalname, path.extname(req.file.originalname)), 'File');
  const stamp = Math.floor(Date.now() / 1000);
  let storedName = `${stamp}-${customerPart}-${base}${ext}`;
  let counter = 1;
  while (fs.existsSync(path.join(uploadsDir, storedName))) {
    storedName = `${stamp}-${customerPart}-${base}-${counter}${ext}`;
    counter += 1;
  }
  const target = path.join(uploadsDir, storedName);
  fs.renameSync(req.file.path, target);

  res.status(201).json({
    attachment: {
      url: `/uploads/${storedName}`,
      name: req.file.originalname,
      stored_name: storedName,
      size: req.file.size,
      mime: req.file.mimetype,
    },
  });
}));

router.post('/orders/bulk-import', auth, allow('admin'), ah(async (req, res) => {
  const body = req.body || {};
  const customer = await one('SELECT * FROM customers WHERE id=?', [Number(body.customer_id)]);
  if (!customer) return res.status(400).json({ error: 'Pelanggan wajib dipilih dan valid.' });
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) return res.status(400).json({ error: 'File import tidak memiliki baris item yang valid.' });

  const settings = await getSettings();
  const maxImportMb = Math.max(1, num(settings.max_import_file_mb, 5));
  const importSize = num(body.import_file_size);
  if (importSize > 0 && importSize > maxImportMb * 1024 * 1024) {
    return res.status(400).json({ error: `Ukuran file import melebihi batas maksimal ${maxImportMb} MB yang diatur Super Admin.` });
  }

  const [products, finishings] = await Promise.all([
    query('SELECT * FROM products WHERE active=1'),
    query('SELECT * FROM finishings WHERE active=1'),
  ]);
  const items = [];
  for (const raw of rawItems) {
    const product = products.find((p) => Number(p.id) === Number(raw.product_id))
      || products.find((p) => normalizeName(p.name) === normalizeName(raw.product_name || raw.produk_bahan));
    if (!product) {
      return res.status(400).json({ error: `Produk/bahan "${raw.product_name || raw.produk_bahan || raw.name || '-'}" tidak ditemukan di master database.` });
    }
    const finishing = raw.finishing_id
      ? finishings.find((f) => Number(f.id) === Number(raw.finishing_id))
      : finishings.find((f) => normalizeName(f.name) === normalizeName(raw.finishing_name || raw.finishing));
    if (raw.finishing_id && !finishing) {
      return res.status(400).json({ error: 'Finishing pada salah satu item tidak valid.' });
    }
    const widthCm = raw.width_cm !== undefined ? num(raw.width_cm) : num(raw.width_m) * 100;
    const heightCm = raw.height_cm !== undefined ? num(raw.height_cm) : num(raw.height_m) * 100;
    const width = round2(widthCm / 100);
    const height = round2(heightCm / 100);
    const qty = Math.max(1, Math.floor(num(raw.qty, 1)));
    if (product.category === 'meteran' && (width <= 0 || height <= 0)) {
      return res.status(400).json({ error: `Ukuran item "${product.name}" wajib diisi (panjang & lebar dalam cm).` });
    }
    const unitPrice = round2(Number(product.price));
    const base = product.category === 'meteran' ? width * height * qty * unitPrice : qty * unitPrice;
    let finishingCost = 0;
    if (finishing) {
      finishingCost = finishing.price_unit === 'm2'
        ? width * height * qty * Number(finishing.price)
        : qty * Number(finishing.price);
    }
    items.push({
      product_id: product.id,
      material_type: inferMaterialType(product.name),
      name: String(raw.name || raw.nama_item || product.name).trim() || product.name,
      finishing_id: finishing?.id || null,
      width_m: width,
      height_m: height,
      qty,
      unit_price: unitPrice,
      finishing_cost: round2(finishingCost),
      subtotal: round2(base + finishingCost),
      notes: raw.notes || raw.catatan_item || null,
    });
  }

  const subtotal = round2(items.reduce((sum, item) => sum + item.subtotal, 0));
  const taxPercent = Math.max(0, num(settings.tax_percent));
  const taxAmount = round2(subtotal * taxPercent / 100);
  const total = round2(subtotal + taxAmount);

  if (body.dry_run) {
    return res.json({ dry_run: true, items, subtotal, tax_percent: taxPercent, tax_amount: taxAmount, total });
  }

  const attachments = Array.isArray(body.attachments)
    ? body.attachments.filter((file) => file && typeof file.url === 'string').slice(0, 20)
    : [];
  const deadline = dateOnly(body.deadline);
  if (body.deadline && !deadline) return res.status(400).json({ error: 'Format deadline tidak valid (YYYY-MM-DD).' });

  const noNota = await nextNota(settings);
  const approvalToken = tokenize('acc-');
  const notaToken = tokenize('nt-');
  const verifyToken = tokenize('ver-');
  const orderId = await tx(async (conn) => {
    const result = await txQuery(conn,
      `INSERT INTO orders (no_nota,customer_id,created_by,status,payment_status,design_status,subtotal,discount,tax_percent,tax_amount,total,paid,priority,notes,design_brief,customer_file_note,due_date,deadline,approval_token,nota_token,verify_token)
       VALUES (?,?,?,'baru','belum_lunas','belum',?,0,?,?,?,0,?,?,?,?,?,?,?,?,?)`,
      [
        noNota, customer.id, req.user.id, subtotal, taxPercent, taxAmount, total,
        'normal', body.notes || 'Order dibuat dari import Excel/CSV.', body.design_notes || null,
        null, deadline, deadline, approvalToken, notaToken, verifyToken,
      ],
    );
    const id = result.insertId;
    for (const item of items) {
      await txQuery(conn,
        `INSERT INTO order_items (order_id,product_id,material_type,name,finishing_id,width_m,height_m,qty,unit_price,finishing_cost,subtotal,notes,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'menunggu_desain')`,
        [id, item.product_id, item.material_type, item.name, item.finishing_id, item.width_m, item.height_m, item.qty, item.unit_price, item.finishing_cost, item.subtotal, item.notes],
      );
    }
    for (const file of attachments) {
      await txQuery(conn,
        'INSERT INTO order_attachments (order_id,file_url,file_name,mime,size,uploaded_by) VALUES (?,?,?,?,?,?)',
        [id, String(file.url).slice(0, 255), file.name ? String(file.name).slice(0, 255) : null, file.mime ? String(file.mime).slice(0, 100) : null, Number(file.size) || null, req.user.id],
      );
    }
    await txQuery(conn,
      'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)',
      [id, 'order', 'Order dibuat dari import', `Nota ${noNota} diimpor dari file Excel/CSV oleh ${req.user.name}. ${items.length} item menunggu proses desain.`, req.user.id, req.user.name],
    );
    return id;
  });

  await audit(req, 'import_order', 'orders', orderId, `${noNota} • ${customer.name} • ${items.length} item`);
  await notifyRoles(['desainer', 'admin'], {
    title: 'Order import baru masuk',
    message: `${noNota} dari ${customer.name} (${items.length} item) menunggu proses desain.`,
    type: 'order',
    link: `/orders/${orderId}`,
  });
  broadcast({ type: 'order:changed', orderId });
  res.status(201).json({ order: await getOrderDetail(orderId) });
}));

router.get('/orders/scan', auth, ah(async (req, res) => {
  if (req.user.role === 'advertising') throw bad('Role Advertising tidak memiliki akses ke scan order printing.', 403);
  const raw = String(req.query.code ?? req.query.q ?? '').replace(/[\r\n\t\u0000-\u001f]+/g, '').trim();
  if (!raw) return res.json({ orders: [], exact: false, matched_by: 'empty', normalized_query: '' });

  const safeDecode = (s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  };

  let kind = 'text';
  let q = raw;

  const verifyMatch = raw.match(/\/verify\/([^/?#]+)/i);
  const accMatch = raw.match(/\/acc\/([^/?#]+)/i);
  const selfMatch = raw.match(/\/self\/c\/([^/?#]+)/i);
  const notaTokenMatch = raw.match(/\/nota\/(nt-[^/?#]+)/i);
  const orderUrlMatch = raw.match(/\/(?:operator\/orders|orders|nota)\/(\d+)(?:[/?#]|$)/i);

  if (verifyMatch) {
    kind = 'qr_verify';
    q = safeDecode(verifyMatch[1]).trim();
  } else if (accMatch) {
    kind = 'qr_acc';
    q = safeDecode(accMatch[1]).trim();
  } else if (selfMatch) {
    kind = 'qr_customer';
    q = safeDecode(selfMatch[1]).trim();
  } else if (notaTokenMatch) {
    kind = 'nota_token';
    q = safeDecode(notaTokenMatch[1]).trim();
  } else if (orderUrlMatch) {
    kind = 'order_id';
    q = orderUrlMatch[1];
  }

  const returnSingle = async (orderId, matchedBy) => {
    const detail = await getOrderDetail(Number(orderId));
    if (!detail) return res.json({ orders: [], exact: false, matched_by: matchedBy, normalized_query: q });
    return res.json({
      orders: [sanitizeForRole(detail, req.user.role)],
      exact: true,
      matched_by: matchedBy,
      normalized_query: q,
    });
  };

  if (kind === 'order_id') {
    return returnSingle(Number(q), 'id');
  }

  if (kind === 'nota_token') {
    const row = await one('SELECT id FROM orders WHERE nota_token=?', [q]);
    if (row) return returnSingle(row.id, 'nota_token');
    return res.json({ orders: [], exact: false, matched_by: 'nota_token', normalized_query: q });
  }

  if (kind === 'qr_verify') {
    const byVerify = await one('SELECT id FROM orders WHERE verify_token=?', [q]);
    if (byVerify) return returnSingle(byVerify.id, 'qr_verify');
  }

  if (kind === 'qr_acc') {
    const row = await one('SELECT id FROM orders WHERE approval_token=?', [q]);
    if (row) return returnSingle(row.id, 'qr_acc');
    return res.json({ orders: [], exact: false, matched_by: 'qr_acc', normalized_query: q });
  }

  if (kind === 'qr_customer') {
    const cust = await one('SELECT * FROM customers WHERE access_token=?', [q]);
    if (cust) {
      const custReq = Object.create(req);
      custReq.query = { ...req.query, customer_id: String(cust.id), limit: '20' };
      const list = await listOrders(custReq);
      return res.json({
        orders: list.orders,
        exact: list.orders.length === 1,
        matched_by: 'qr_customer',
        normalized_query: cust.name || q,
      });
    }
    return res.json({ orders: [], exact: false, matched_by: 'qr_customer', normalized_query: q });
  }

  // Standard nota / barcode / search lookup
  const searchReq = Object.create(req);
  searchReq.query = { ...req.query, q, limit: '20' };
  const result = await listOrders(searchReq);
  const compact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const exactOrder = result.orders.find((o) => String(o.no_nota).toLowerCase() === q.toLowerCase())
    || result.orders.find((o) => compact(o.no_nota) && compact(o.no_nota) === compact(q));

  if (exactOrder) {
    return res.json({
      orders: [exactOrder],
      exact: true,
      matched_by: kind === 'qr_verify' ? 'qr_verify' : 'no_nota',
      normalized_query: q,
    });
  }

  // Fallback: strip hyphens/spaces if scanner dropped punctuation or added prefix
  if (!result.orders.length && /[-_\s]/.test(q)) {
    const parts = q.split(/\s+/).filter(Boolean);
    if (parts.length > 1) {
      const retryReq = Object.create(req);
      retryReq.query = { ...req.query, q: parts[0], limit: '20' };
      const retry = await listOrders(retryReq);
      if (retry.orders.length) {
        return res.json({
          orders: retry.orders,
          exact: retry.orders.length === 1,
          matched_by: 'search',
          normalized_query: parts[0],
        });
      }
    }
  }

  return res.json({
    orders: result.orders,
    exact: false,
    matched_by: kind === 'qr_verify' ? 'qr_verify' : 'search',
    normalized_query: q,
  });
}));

router.get('/orders/by-nota-token/:token', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token) return res.status(404).json({ error: 'Nota tidak ditemukan.' });
  const row = await one('SELECT id FROM orders WHERE nota_token=?', [token]);
  if (!row) return res.status(404).json({ error: 'Nota tidak ditemukan atau kode akses tidak valid.' });
  const order = await getOrderDetail(row.id);
  if (!order) return res.status(404).json({ error: 'Nota tidak ditemukan.' });
  res.json({ order: sanitizeForRole(order, req.user.role) });
}));

router.get('/orders/:id', auth, ah(async (req, res) => {
  if (req.user.role === 'advertising') throw bad('Role Advertising tidak memiliki akses ke detail order printing.', 403);
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  res.json({ order: sanitizeForRole(order, req.user.role) });
}));

router.post('/orders', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const body = req.body || {};
  if (!body.customer_id) return res.status(400).json({ error: 'Pelanggan wajib dipilih.' });
  const customer = await one('SELECT * FROM customers WHERE id=?', [Number(body.customer_id)]);
  if (!customer) return res.status(400).json({ error: 'Pelanggan tidak ditemukan.' });
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!rawItems.length) return res.status(400).json({ error: 'Minimal satu item order harus diisi.' });

  const products = await query('SELECT * FROM products WHERE active=1');
  const finishings = await query('SELECT * FROM finishings WHERE active=1');
  const settings = await getSettings();
  const items = [];
  for (const raw of rawItems) {
    const product = products.find((p) => Number(p.id) === Number(raw.product_id));
    if (!product) return res.status(400).json({ error: 'Produk pada item tidak valid.' });
    const finishing = raw.finishing_id ? finishings.find((f) => Number(f.id) === Number(raw.finishing_id)) : null;
    const width = product.category === 'meteran' ? num(raw.width_m) : num(raw.width_m);
    const height = product.category === 'meteran' ? num(raw.height_m) : num(raw.height_m);
    const qty = Math.max(1, Math.floor(num(raw.qty, 1)));
    if (product.category === 'meteran' && (width <= 0 || height <= 0)) {
      return res.status(400).json({ error: `Ukuran item "${product.name}" wajib diisi.` });
    }
    const unitPrice = raw.unit_price !== undefined ? num(raw.unit_price, product.price) : Number(product.price);
    const base = product.category === 'meteran' ? width * height * qty * unitPrice : qty * unitPrice;
    let finishingCost = 0;
    if (finishing) {
      finishingCost = finishing.price_unit === 'm2'
        ? width * height * qty * Number(finishing.price)
        : qty * Number(finishing.price);
    }
    items.push({
      product_id: product.id,
      material_type: inferMaterialType(product.name),
      name: raw.name || product.name,
      finishing_id: finishing?.id || null,
      width_m: round2(width),
      height_m: round2(height),
      qty,
      unit_price: round2(unitPrice),
      finishing_cost: round2(finishingCost),
      subtotal: round2(base + finishingCost),
      notes: raw.notes || null,
    });
  }

  const subtotal = round2(items.reduce((sum, item) => sum + item.subtotal, 0));
  const discount = Math.max(0, Math.min(subtotal, num(body.discount)));
  const taxPercent = Math.max(0, num(body.tax_percent, num(settings.tax_percent)));
  const taxAmount = round2((subtotal - discount) * taxPercent / 100);
  const total = round2(subtotal - discount + taxAmount);
  const dpAmount = Math.max(0, Math.min(total, num(body.dp_amount)));
  const dpMethod = ['Tunai', 'Transfer', 'QRIS'].includes(body.dp_method) ? body.dp_method : 'Transfer';
  const paymentStatus = dpAmount >= total && total > 0 ? 'lunas' : dpAmount > 0 ? 'dp' : 'belum_lunas';
  const attachments = Array.isArray(body.attachments)
    ? body.attachments.filter((file) => file && typeof file.url === 'string').slice(0, 20)
    : [];
  const noNota = await nextNota(settings);
  const approvalToken = tokenize('acc-');
  const notaToken = tokenize('nt-');
  const verifyToken = tokenize('ver-');

  const orderId = await tx(async (conn) => {
    const result = await txQuery(conn,
      `INSERT INTO orders (no_nota,customer_id,created_by,status,payment_status,design_status,subtotal,discount,tax_percent,tax_amount,total,paid,priority,notes,design_brief,customer_file_note,due_date,deadline,approval_token,nota_token,verify_token)
       VALUES (?,?,?,'baru',?,'belum',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        noNota, customer.id, req.user.id, paymentStatus, subtotal, discount, taxPercent, taxAmount, total, dpAmount,
        body.priority === 'express' ? 'express' : 'normal', body.notes || null, body.design_brief || null,
        body.customer_file_note || null, body.due_date || null, body.deadline || null, approvalToken, notaToken, verifyToken,
      ],
    );
    const id = result.insertId;
    for (const item of items) {
      await txQuery(conn,
        `INSERT INTO order_items (order_id,product_id,material_type,name,finishing_id,width_m,height_m,qty,unit_price,finishing_cost,subtotal,notes,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'menunggu_desain')`,
        [id, item.product_id, item.material_type, item.name, item.finishing_id, item.width_m, item.height_m, item.qty, item.unit_price, item.finishing_cost, item.subtotal, item.notes],
      );
    }
    for (const file of attachments) {
      await txQuery(conn,
        'INSERT INTO order_attachments (order_id,file_url,file_name,mime,size,uploaded_by) VALUES (?,?,?,?,?,?)',
        [id, String(file.url).slice(0, 255), file.name ? String(file.name).slice(0, 255) : null, file.mime ? String(file.mime).slice(0, 100) : null, Number(file.size) || null, req.user.id],
      );
    }
    if (dpAmount > 0) {
      await txQuery(conn,
        'INSERT INTO payments (order_id,amount,method,date,note,created_by) VALUES (?,?,?,?,?,?)',
        [id, dpAmount, dpMethod, todayStr(), 'DP saat pembuatan order', req.user.id],
      );
    }
    await txQuery(conn,
      'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)',
      [id, 'order', 'Order dibuat', `Nota ${noNota} dibuat oleh ${req.user.name}. Menunggu proses desain.${dpAmount > 0 ? ` DP ${dpAmount} dicatat.` : ''}`, req.user.id, req.user.name],
    );
    return id;
  });

  await audit(req, 'buat_order', 'orders', orderId, `${noNota} • ${customer.name}`);
  await notifyRoles(['desainer', 'admin'], {
    title: 'Order baru masuk',
    message: `${noNota} dari ${customer.name} menunggu proses desain.`,
    type: 'order',
    link: `/orders/${orderId}`,
  });
  const detail = await getOrderDetail(orderId);
  if (body.send_wa !== false) {
    await buildAndQueueWa({ order: detail, customer: detail, template: 'nota', source: 'auto_order', createdBy: req.user.id, deliver: true });
  }
  broadcast({ type: 'order:changed', orderId });
  res.status(201).json({ order: detail });
}));

router.patch('/orders/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const b = req.body || {};
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan.' });

  const hasItemsUpdate = Array.isArray(b.items);
  if ((hasItemsUpdate || b.discount !== undefined || b.tax_percent !== undefined) && !PRE_PRODUCTION.includes(order.status)) {
    return res.status(400).json({ error: 'Item, diskon, atau pajak tidak dapat diubah setelah produksi berjalan.' });
  }

  let preparedItems = null;
  let existingIds = new Set();
  if (hasItemsUpdate) {
    if (!b.items.length) return res.status(400).json({ error: 'Minimal satu item order harus diisi.' });
    const [products, finishings, existingItems] = await Promise.all([
      query('SELECT * FROM products ORDER BY active DESC, name'),
      query('SELECT * FROM finishings ORDER BY active DESC, id'),
      getOrderItems(id),
    ]);
    existingIds = new Set(existingItems.map((it) => Number(it.id)));
    const existingProductIds = new Set(existingItems.map((it) => Number(it.product_id)));
    preparedItems = [];
    for (const raw of b.items) {
      const itemId = raw.id && existingIds.has(Number(raw.id)) ? Number(raw.id) : null;
      const product = products.find((p) => Number(p.id) === Number(raw.product_id));
      if (!product || (Number(product.active) !== 1 && !existingProductIds.has(Number(product.id)))) {
        return res.status(400).json({ error: 'Produk pada item tidak valid.' });
      }
      const finishing = raw.finishing_id ? finishings.find((f) => Number(f.id) === Number(raw.finishing_id)) : null;
      const width = num(raw.width_m);
      const height = num(raw.height_m);
      const qty = Math.max(1, Math.floor(num(raw.qty, 1)));
      if (product.category === 'meteran' && (width <= 0 || height <= 0)) {
        return res.status(400).json({ error: `Ukuran item "${product.name}" wajib diisi.` });
      }
      const unitPrice = Math.max(0, raw.unit_price !== undefined ? num(raw.unit_price, product.price) : Number(product.price));
      const base = product.category === 'meteran' ? width * height * qty * unitPrice : qty * unitPrice;
      let finishingCost = 0;
      if (finishing) {
        finishingCost = finishing.price_unit === 'm2'
          ? width * height * qty * Number(finishing.price)
          : qty * Number(finishing.price);
      }
      preparedItems.push({
        id: itemId,
        product_id: product.id,
        material_type: inferMaterialType(product.name),
        name: String(raw.name || product.name).trim() || product.name,
        finishing_id: finishing?.id || null,
        width_m: round2(width),
        height_m: round2(height),
        qty,
        unit_price: round2(unitPrice),
        finishing_cost: round2(finishingCost),
        subtotal: round2(base + finishingCost),
        notes: raw.notes || null,
      });
    }
  }

  await tx(async (conn) => {
    if (preparedItems) {
      const keepIds = new Set(preparedItems.map((it) => it.id).filter(Boolean));
      for (const oldId of existingIds) {
        if (!keepIds.has(oldId)) {
          await txQuery(conn, 'DELETE FROM order_items WHERE id=? AND order_id=?', [oldId, id]);
        }
      }
      for (const item of preparedItems) {
        if (item.id) {
          await txQuery(conn,
            'UPDATE order_items SET product_id=?,material_type=?,name=?,finishing_id=?,width_m=?,height_m=?,qty=?,unit_price=?,finishing_cost=?,subtotal=?,notes=? WHERE id=? AND order_id=?',
            [item.product_id, item.material_type, item.name, item.finishing_id, item.width_m, item.height_m, item.qty, item.unit_price, item.finishing_cost, item.subtotal, item.notes, item.id, id],
          );
        } else {
          await txQuery(conn,
            "INSERT INTO order_items (order_id,product_id,material_type,name,finishing_id,width_m,height_m,qty,unit_price,finishing_cost,subtotal,notes,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'menunggu_desain')",
            [id, item.product_id, item.material_type, item.name, item.finishing_id, item.width_m, item.height_m, item.qty, item.unit_price, item.finishing_cost, item.subtotal, item.notes],
          );
        }
      }
    }

    const sumRows = await txQuery(conn, 'SELECT COALESCE(SUM(subtotal),0) AS subtotal FROM order_items WHERE order_id=?', [id]);
    const subtotal = round2(Number(sumRows[0].subtotal));
    const discount = Math.max(0, Math.min(subtotal, b.discount !== undefined ? num(b.discount) : Number(order.discount)));
    const taxPercent = Math.max(0, b.tax_percent !== undefined ? num(b.tax_percent) : Number(order.tax_percent));
    const taxAmount = round2((subtotal - discount) * taxPercent / 100);
    const total = round2(subtotal - discount + taxAmount);
    const paidRows = await txQuery(conn, "SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=? AND status='aktif'", [id]);
    const paid = round2(Number(paidRows[0].paid));
    const paymentStatus = paid >= total && total > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';

    await txQuery(conn,
      'UPDATE orders SET notes=?,design_brief=?,priority=?,deadline=?,due_date=?,subtotal=?,discount=?,tax_percent=?,tax_amount=?,total=?,paid=?,payment_status=? WHERE id=?',
      [
        b.notes !== undefined ? (b.notes || null) : order.notes,
        b.design_brief !== undefined ? (b.design_brief || null) : order.design_brief,
        b.priority === 'express' || b.priority === 'normal' ? b.priority : order.priority,
        b.deadline !== undefined ? (b.deadline || null) : order.deadline,
        b.due_date !== undefined ? (b.due_date || null) : order.due_date,
        subtotal, discount, taxPercent, taxAmount, total, paid, paymentStatus, id,
      ],
    );
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'order', 'Order diperbarui', `${req.user.name} memperbarui detail${preparedItems ? ` & ${preparedItems.length} item` : ''} order.`, req.user.id, req.user.name,
    ]);
  });

  if (preparedItems) await recomputeOrder(id);
  await audit(req, 'ubah_order', 'orders', id, order.no_nota);
  broadcast({ type: 'order:changed', orderId: id });
  res.json({ order: await getOrderDetail(id) });
}));

router.post('/orders/:id/cancel', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (!PRE_PRODUCTION.includes(order.status)) return res.status(400).json({ error: 'Order sudah masuk produksi dan tidak dapat dibatalkan langsung.' });
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Alasan pembatalan wajib diisi.' });
  const refundDp = Boolean(req.body?.refund_dp) && Number(order.paid) > 0;
  await tx(async (conn) => {
    await txQuery(conn, "UPDATE order_items SET status='dibatalkan' WHERE order_id=?", [id]);
    await txQuery(conn, "UPDATE orders SET status='dibatalkan', notes=CONCAT(COALESCE(notes,''), '\n[DIBATALKAN] ', ?) WHERE id=?", [reason, id]);
    if (refundDp) {
      await txQuery(conn,
        "UPDATE payments SET status='void', void_reason=?, voided_by=?, voided_at=NOW() WHERE order_id=? AND status='aktif'",
        [`Refund pembatalan: ${reason}`.slice(0, 255), req.user.id, id],
      );
      await txQuery(conn, "UPDATE orders SET paid=0, payment_status='belum_lunas' WHERE id=?", [id]);
    }
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'order', 'Order dibatalkan',
      refundDp ? `${reason} (Pembayaran/DP tercatat refund & di-void)` : reason,
      req.user.id, req.user.name,
    ]);
  });
  await audit(req, 'batalkan_order', 'orders', id, `${order.no_nota}: ${reason}${refundDp ? ' [refund DP]' : ''}`);
  await notifyRoles(['desainer', 'admin', 'owner'], {
    title: 'Order dibatalkan', message: `${order.no_nota} dibatalkan. Alasan: ${reason}`, type: 'warning', link: `/orders/${id}`,
  });
  broadcast({ type: 'order:changed', orderId: id });
  if (refundDp) broadcast({ type: 'payment:changed', orderId: id });
  res.json({ order: await getOrderDetail(id) });
}));

router.post('/orders/:id/payments', auth, allow('admin'), upload.single('proof'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan.' });
  const amount = num(req.body?.amount);
  if (amount <= 0) return res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
  const method = ['Tunai', 'Transfer', 'QRIS'].includes(req.body?.method) ? req.body.method : 'Tunai';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.date || '')) ? String(req.body.date) : todayStr();
  const proof = fileUrl(req.file);
  const paymentId = await tx(async (conn) => {
    const result = await txQuery(conn, 'INSERT INTO payments (order_id,amount,method,date,note,proof_url,created_by) VALUES (?,?,?,?,?,?,?)', [
      id, amount, method, date, req.body?.note || null, proof, req.user.id,
    ]);
    const paidRow = await txQuery(conn, "SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=? AND status='aktif'", [id]);
    const paid = Number(paidRow[0].paid);
    const status = paid >= Number(order.total) && Number(order.total) > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';
    await txQuery(conn, 'UPDATE orders SET paid=?,payment_status=? WHERE id=?', [paid, status, id]);
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'order', 'Pembayaran diterima', `${method} ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)}`, req.user.id, req.user.name,
    ]);
    return result.insertId;
  });
  await audit(req, 'pembayaran', 'orders', id, `${order.no_nota} • ${amount}`);
  await notifyRoles(['owner', 'admin'], {
    title: 'Pembayaran masuk',
    message: `Pembayaran ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)} untuk ${order.no_nota}.`,
    type: 'payment',
    link: `/orders/${id}`,
  });
  broadcast({ type: 'payment:changed', orderId: id });
  broadcast({ type: 'order:changed', orderId: id });
  res.status(201).json({ payment_id: paymentId, order: await getOrderDetail(id) });
}));

router.post('/orders/:id/payments/:paymentId/void', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const paymentId = Number(req.params.paymentId);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const pay = await one('SELECT * FROM payments WHERE id=? AND order_id=?', [paymentId, id]);
  if (!pay) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
  if (pay.status === 'void') return res.status(400).json({ error: 'Pembayaran ini sudah dibatalkan (void).' });
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Alasan void pembayaran wajib diisi.' });

  await tx(async (conn) => {
    await txQuery(conn,
      "UPDATE payments SET status='void', void_reason=?, voided_by=?, voided_at=NOW() WHERE id=? AND order_id=?",
      [reason.slice(0, 255), req.user.id, paymentId, id],
    );
    const paidRow = await txQuery(conn, "SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=? AND status='aktif'", [id]);
    const paid = round2(Number(paidRow[0].paid));
    const status = paid >= Number(order.total) && Number(order.total) > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';
    await txQuery(conn, 'UPDATE orders SET paid=?,payment_status=? WHERE id=?', [paid, status, id]);
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'order', 'Pembayaran dibatalkan (Void)',
      `${pay.method} ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(pay.amount))} di-void. Alasan: ${reason}`,
      req.user.id, req.user.name,
    ]);
  });

  await audit(req, 'void_pembayaran', 'payments', paymentId, `${order.no_nota} • ${pay.amount} • ${reason}`);
  await notifyRoles(['owner', 'admin'], {
    title: 'Pembayaran di-void',
    message: `Pembayaran ${order.no_nota} dibatalkan (${reason}).`,
    type: 'warning',
    link: `/orders/${id}`,
  });
  broadcast({ type: 'payment:changed', orderId: id });
  broadcast({ type: 'order:changed', orderId: id });
  res.json({ order: await getOrderDetail(id) });
}));

router.get('/payments/summary', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const rawDate = String(req.query.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayStr();
  const rows = await query(
    `SELECT p.*, o.no_nota, c.name AS customer_name, c.company AS customer_company, u.name AS user_name, vu.name AS voided_by_name
     FROM payments p
     JOIN orders o ON o.id=p.order_id
     JOIN customers c ON c.id=o.customer_id
     LEFT JOIN users u ON u.id=p.created_by
     LEFT JOIN users vu ON vu.id=p.voided_by
     WHERE p.date=?
     ORDER BY p.id DESC`,
    [date],
  );
  const byMethod = { Tunai: 0, Transfer: 0, QRIS: 0 };
  let grossTotal = 0;
  let voidTotal = 0;
  let activeCount = 0;
  for (const row of rows) {
    const amt = Number(row.amount || 0);
    if (row.status === 'void') {
      voidTotal += amt;
    } else {
      grossTotal += amt;
      activeCount += 1;
      if (Object.prototype.hasOwnProperty.call(byMethod, row.method)) {
        byMethod[row.method] += amt;
      }
    }
  }
  res.json({
    date,
    gross_total: round2(grossTotal),
    void_total: round2(voidTotal),
    count: activeCount,
    by_method: {
      Tunai: round2(byMethod.Tunai),
      Transfer: round2(byMethod.Transfer),
      QRIS: round2(byMethod.QRIS),
    },
    payments: rows,
  });
}));

router.post('/payments/bulk', auth, allow('admin'), upload.single('proof'), ah(async (req, res) => {
  let rawIds = req.body?.order_ids;
  if (typeof rawIds === 'string') {
    try { rawIds = JSON.parse(rawIds); } catch { rawIds = rawIds.split(',').map((v) => v.trim()); }
  }
  const orderIds = [...new Set((Array.isArray(rawIds) ? rawIds : []).map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
  if (!orderIds.length) return res.status(400).json({ error: 'Pilih minimal satu nota untuk pelunasan gabungan.' });
  const amount = round2(num(req.body?.amount));
  if (amount <= 0) return res.status(400).json({ error: 'Nominal pembayaran gabungan harus lebih dari 0.' });
  const method = ['Tunai', 'Transfer', 'QRIS'].includes(req.body?.method) ? req.body.method : 'Transfer';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.date || '')) ? String(req.body.date) : todayStr();
  const note = req.body?.note ? String(req.body.note).slice(0, 220) : 'Pembayaran gabungan multi-nota';
  const proof = fileUrl(req.file);

  const result = await tx(async (conn) => {
    const targets = [];
    for (const oid of orderIds) {
      const rows = await txQuery(conn, 'SELECT * FROM orders WHERE id=?', [oid]);
      const order = rows[0];
      if (!order) throw bad(`Order #${oid} tidak ditemukan.`);
      if (order.status === 'dibatalkan') throw bad(`Order ${order.no_nota} sudah dibatalkan.`);
      const rem = Math.max(0, round2(Number(order.total) - Number(order.paid)));
      if (rem > 0) targets.push({ order, rem });
    }
    const totalRemaining = round2(targets.reduce((sum, t) => sum + t.rem, 0));
    if (totalRemaining <= 0) throw bad('Semua nota yang dipilih sudah lunas.');
    if (amount > totalRemaining + 0.01) {
      throw bad(`Nominal melebihi total sisa tagihan (${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(totalRemaining)}).`);
    }

    let left = amount;
    const paidOrders = [];
    for (const { order, rem } of targets) {
      if (left <= 0.001) break;
      const alloc = round2(Math.min(rem, left));
      if (alloc <= 0) continue;
      left = round2(left - alloc);
      await txQuery(conn, 'INSERT INTO payments (order_id,amount,method,date,note,proof_url,created_by) VALUES (?,?,?,?,?,?,?)', [
        order.id, alloc, method, date, note, proof, req.user.id,
      ]);
      const paidRows = await txQuery(conn, "SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=? AND status='aktif'", [order.id]);
      const paid = round2(Number(paidRows[0].paid));
      const status = paid >= Number(order.total) && Number(order.total) > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';
      await txQuery(conn, 'UPDATE orders SET paid=?,payment_status=? WHERE id=?', [paid, status, order.id]);
      await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
        order.id, 'order', 'Pembayaran gabungan diterima',
        `${method} ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(alloc)}`,
        req.user.id, req.user.name,
      ]);
      paidOrders.push({ id: order.id, no_nota: order.no_nota, alloc });
    }
    return { paidOrders, allocated: round2(amount - left) };
  });

  await audit(req, 'pembayaran_gabungan', 'payments', result.paidOrders[0]?.id || 0, `${result.paidOrders.length} nota • ${result.allocated}`);
  await notifyRoles(['owner', 'admin'], {
    title: 'Pembayaran gabungan masuk',
    message: `${result.paidOrders.length} nota dibayar (${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(result.allocated)}).`,
    type: 'payment',
    link: '/billing',
  });
  for (const row of result.paidOrders) {
    broadcast({ type: 'payment:changed', orderId: row.id });
    broadcast({ type: 'order:changed', orderId: row.id });
  }
  res.status(201).json({
    paid_count: result.paidOrders.length,
    allocated_total: result.allocated,
    order_ids: result.paidOrders.map((r) => r.id),
  });
}));

router.get('/search', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (!q) return res.json({ orders: [], customers: [] });
  const like = `%${q}%`;
  const [orders, customers] = await Promise.all([
    query(
      `SELECT o.id, o.no_nota, o.nota_token, o.status, o.payment_status, o.total, o.paid, c.name AS customer_name, c.company AS customer_company
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE (o.no_nota LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)
       ORDER BY o.created_at DESC LIMIT 8`,
      [like, like, like, like],
    ),
    query(
      `SELECT id, code, name, company, phone, category, access_token
       FROM customers
       WHERE (name LIKE ? OR company LIKE ? OR phone LIKE ? OR code LIKE ?)
       ORDER BY name ASC LIMIT 6`,
      [like, like, like, like],
    ),
  ]);
  res.json({ orders, customers });
}));

router.get('/pickup/orders', auth, allowExact('admin', 'operator_cetak', 'finishing'), ah(async (req, res) => {
  const tab = String(req.query.tab || 'ready').trim();
  const isAdmin = req.user.role === 'admin';
  const where = [];
  const params = [];

  if (tab === 'done') {
    where.push("o.status IN (?)");
    params.push('selesai');
  } else if (tab === 'all') {
    where.push("o.status IN (?,?)");
    params.push('siap_diambil', 'selesai');
  } else {
    where.push("o.status IN (?)");
    params.push('siap_diambil');
  }

  const rawQ = String(req.query.q || '').trim();
  if (rawQ) {
    const q = `%${rawQ}%`;
    where.push('(o.no_nota LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)');
    params.push(q, q, q, isAdmin ? q : '__NO_PHONE_SEARCH__');
  }

  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || 50), 10) || 50));
  const page = Math.max(1, parseInt(String(req.query.page || 1), 10) || 1);
  const offset = (page - 1) * limit;
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const [orders, totalRow, readyRow, doneRow] = await Promise.all([
    query(
      `SELECT o.*, c.name AS customer_name, c.company AS customer_company, c.phone AS customer_phone, c.category AS customer_category,
         d.name AS designer_name, op.name AS operator_name, f.name AS finisher_name,
         (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
         (SELECT COALESCE(SUM(i.qty),0) FROM order_items i WHERE i.order_id=o.id) AS total_qty,
         (SELECT GROUP_CONCAT(i.status) FROM order_items i WHERE i.order_id=o.id) AS item_statuses,
         (SELECT COUNT(*) FROM packing pk WHERE pk.order_id=o.id) AS packing_count
       FROM orders o JOIN customers c ON c.id=o.customer_id
       LEFT JOIN users d ON d.id=o.designer_id LEFT JOIN users op ON op.id=o.operator_id LEFT JOIN users f ON f.id=o.finisher_id
       ${whereSql}
       ORDER BY FIELD(o.priority,'express','normal'), o.created_at DESC, o.id DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    ),
    one(`SELECT COUNT(*) AS total FROM orders o JOIN customers c ON c.id=o.customer_id ${whereSql}`, params),
    one("SELECT COUNT(*) AS total FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.status IN (?)", ['siap_diambil']),
    one("SELECT COUNT(*) AS total FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.status IN (?)", ['selesai']),
  ]);

  const sanitized = orders.map((order) => {
    order.item_statuses = order.item_statuses ? String(order.item_statuses).split(',') : [];
    order.remaining = Math.max(0, Number(order.total) - Number(order.paid));
    if (!isAdmin) {
      stripFinance(order);
      delete order.customer_phone;
      delete order.customer_address;
      delete order.customer_category;
      delete order.pickup_phone;
      delete order.approval_token;
    }
    return order;
  });

  res.json({
    orders: sanitized,
    total: Number(totalRow?.total || 0),
    counts: {
      ready: Number(readyRow?.total || 0),
      done: Number(doneRow?.total || 0),
    },
    page,
    limit,
  });
}));

router.get('/pickup/orders/:id', auth, allowExact('admin', 'operator_cetak', 'finishing'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const detail = await getOrderDetail(id);
  if (!detail) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (!['siap_diambil', 'selesai'].includes(detail.status)) {
    return res.status(400).json({ error: 'Order ini belum berada pada tahap serah terima.' });
  }
  res.json({ order: sanitizePickupOrder(detail, req.user.role) });
}));

router.post('/orders/:id/pickup', auth, allow('admin', 'operator_cetak', 'finishing'), upload.single('photo'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (order.status !== 'siap_diambil') return res.status(400).json({ error: 'Order belum siap diambil.' });
  const name = String(req.body?.pickup_name || '').trim();
  if (!name) return res.status(400).json({ error: 'Nama pengambil wajib diisi.' });
  if (!req.file) return res.status(400).json({ error: 'Foto bukti pengambilan wajib diunggah.' });
  const isAdmin = ['admin', 'super_admin'].includes(req.user.role);
  const pickupPhone = isAdmin ? (req.body?.pickup_phone || null) : null;
  const photo = fileUrl(req.file);
  await tx(async (conn) => {
    await txQuery(conn,
      `UPDATE orders SET status='selesai',picked_up_at=NOW(),completed_at=NOW(),pickup_name=?,pickup_phone=?,pickup_note=?,pickup_photo=? WHERE id=?`,
      [name, pickupPhone, req.body?.note || null, photo, id],
    );
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'selesai', 'Pesanan diambil',
      `Diambil oleh ${name}${req.body?.note ? `. Catatan: ${req.body.note}` : ''}. Bukti foto tersimpan.`,
      req.user.id, req.user.name,
    ]);
  });
  await audit(req, 'serah_terima', 'orders', id, `${order.no_nota} diambil oleh ${name}`);
  await notifyRoles(['admin', 'owner'], {
    title: 'Pesanan selesai & diambil', message: `${order.no_nota} telah diambil oleh ${name}.`, type: 'success', link: `/orders/${id}`,
  });
  const detail = await getOrderDetail(id);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'completed', createdBy: req.user.id, deliver: true });
  broadcast({ type: 'order:changed', orderId: id });
  broadcast({ type: 'production:changed', orderId: id });
  res.json({ order: sanitizePickupOrder(detail, req.user.role) });
}));

router.get('/orders/:id/nota.pdf', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const settings = await getSettings();
  streamNotaPdf(order, settings, res);
}));

router.post('/orders/:id/send-wa', auth, allow('admin', 'owner', 'desainer'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await getOrderDetail(id);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const template = String(req.body?.template || 'manual');
  const allowed = ['nota', 'tagihan', 'reminder', 'preview_acc', 'ready', 'completed', 'approved', 'revision', 'manual'];
  if (!allowed.includes(template)) return res.status(400).json({ error: 'Template WhatsApp tidak valid.' });
  if (req.user.role === 'desainer' && template !== 'preview_acc') {
    return res.status(403).json({ error: 'Desainer hanya dapat mengirim link preview ACC.' });
  }

  let pdfBuffer = null;
  let pdfFileName = null;
  const shouldAttachPdf = Boolean(req.body?.send_pdf) || (template === 'nota' && req.body?.send_pdf !== false);
  if (shouldAttachPdf && isWaConnected()) {
    try {
      const settings = await getSettings();
      pdfBuffer = await generateNotaPdfBuffer(order, settings);
      pdfFileName = `${order.no_nota}.pdf`;
    } catch { /* fallback to text message if PDF fails */ }
  }

  const row = await buildAndQueueWa({
    order, customer: order, template, createdBy: req.user.id,
    source: String(req.body?.source || 'manual').slice(0, 40),
    extra: { message: req.body?.message || '' },
    deliverNow: req.body?.deliver !== false,
    pdfBuffer,
    pdfFileName,
  });
  await audit(req, 'kirim_wa', 'orders', id, `${order.no_nota} • ${template} (${row.status})`);
  res.status(201).json({
    message: row,
    sent: Boolean(row.sent),
    driver: row.driver || 'manual',
    error: row.error_message || null,
  });
}));

router.get('/wa-messages', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || 60), 10) || 60));
  const rows = await query(
    `SELECT w.*, o.no_nota, c.name AS customer_name
     FROM wa_messages w LEFT JOIN orders o ON o.id=w.order_id LEFT JOIN customers c ON c.id=w.customer_id
     ORDER BY w.created_at DESC, w.id DESC LIMIT ${limit}`,
  );
  res.json({ messages: rows });
}));

router.post('/wa-messages/:id/sent', auth, allow('admin', 'owner'), ah(async (req, res) => {
  await query("UPDATE wa_messages SET status='dikirim', sent_at=NOW(), error_message=NULL WHERE id=?", [Number(req.params.id)]);
  res.json({ ok: true });
}));

router.post('/wa-messages/:id/send', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const row = await one('SELECT * FROM wa_messages WHERE id=?', [Number(req.params.id)]);
  if (!row) return res.status(404).json({ error: 'Pesan tidak ditemukan.' });
  const result = await deliverWa(row);
  res.json({
    sent: result.sent,
    driver: result.driver,
    error: result.error || null,
    wa_url: row.wa_url,
    status: result.sent ? 'dikirim' : (result.error ? 'gagal' : 'pending'),
  });
}));

router.get('/dashboard', auth, ah(async (req, res) => {
  if (req.user.role === 'advertising') {
    return res.json({
      stats: {
        orders_today: 0, active_orders: 0, revenue_month: 0, outstanding: 0,
        design_queue: 0, print_queue: 0, finishing_queue: 0, ready_pickup: 0,
        low_stock: 0, pending_payroll: 0, wa_pending: 0,
        overdue_deadline: 0, due_soon: 0, stuck_orders: 0, waiting_acc_count: 0,
      },
      recent_orders: [],
      chart: [],
      pipeline: [],
      top_products: [],
      overdue_orders: [],
    });
  }
  const settings = await getSettings();
  const lowStockLimit = num(settings.low_stock_m, 5);
  const [
    ordersToday, activeOrders, revenueMonth, outstanding, designQueue, printQueue, finishingQueue,
    readyPickup, lowStock, pendingPayroll, recent, chart, pipeline, topProducts, waPending,
    overdueDeadline, waitingAccCount, dueSoon, stuckOrders, overdueList,
  ] = await Promise.all([
    one('SELECT COUNT(*) AS total FROM orders WHERE DATE(created_at)=CURDATE()'),
    one("SELECT COUNT(*) AS total FROM orders WHERE status NOT IN ('selesai','dibatalkan')"),
    one("SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE status='aktif' AND DATE_FORMAT(date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')"),
    one("SELECT COALESCE(SUM(total-paid),0) AS total FROM orders WHERE payment_status<>'lunas' AND status<>'dibatalkan'"),
    one("SELECT COUNT(DISTINCT id) AS total FROM orders WHERE status IN ('baru','desain','menunggu_acc','revisi')"),
    one("SELECT COUNT(*) AS total FROM order_items WHERE status IN ('siap_cetak','antrean_cetak','proses_cetak')"),
    one("SELECT COUNT(*) AS total FROM order_items WHERE status IN ('antrean_finishing','proses_finishing')"),
    one("SELECT COUNT(*) AS total FROM orders WHERE status='siap_diambil'"),
    one('SELECT COUNT(*) AS total FROM materials WHERE active=1 AND remaining_length_m<=?', [lowStockLimit]),
    one("SELECT COUNT(*) AS total FROM payrolls WHERE status='diajukan'"),
    query(`SELECT o.*, c.name AS customer_name, c.company AS customer_company, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count
           FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.created_at DESC, o.id DESC LIMIT 8`),
    query(`SELECT date, SUM(amount) AS total FROM payments WHERE status='aktif' AND date >= DATE_SUB(CURDATE(), INTERVAL 13 DAY) GROUP BY date ORDER BY date`),
    query("SELECT status, COUNT(*) AS total FROM orders WHERE status<>'dibatalkan' GROUP BY status"),
    query(`SELECT i.name, SUM(i.qty) AS qty, SUM(i.subtotal) AS omzet FROM order_items i JOIN orders o ON o.id=i.order_id
           WHERE o.status<>'dibatalkan' AND o.created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
           GROUP BY i.name ORDER BY omzet DESC LIMIT 5`),
    one("SELECT COUNT(*) AS total FROM wa_messages WHERE status='pending'"),
    one("SELECT COUNT(*) AS total FROM orders WHERE deadline IS NOT NULL AND deadline < CURDATE() AND status NOT IN ('selesai','dibatalkan')"),
    one("SELECT COUNT(*) AS total FROM orders WHERE status='menunggu_acc'"),
    one("SELECT COUNT(*) AS total FROM orders WHERE deadline IS NOT NULL AND deadline >= CURDATE() AND deadline <= DATE_ADD(CURDATE(), INTERVAL 2 DAY) AND status NOT IN ('selesai','dibatalkan')"),
    one("SELECT COUNT(*) AS total FROM orders WHERE updated_at < DATE_SUB(NOW(), INTERVAL 3 DAY) AND status NOT IN ('selesai','dibatalkan')"),
    query(`SELECT o.id, o.no_nota, o.deadline, o.status, o.priority, c.name AS customer_name,
             DATEDIFF(CURDATE(), o.deadline) AS days_late
           FROM orders o JOIN customers c ON c.id=o.customer_id
           WHERE o.deadline IS NOT NULL AND o.deadline < CURDATE() AND o.status NOT IN ('selesai','dibatalkan')
           ORDER BY o.deadline ASC LIMIT 6`),
  ]);
  const stats = {
    orders_today: Number(ordersToday.total),
    active_orders: Number(activeOrders.total),
    revenue_month: Number(revenueMonth.total),
    outstanding: Number(outstanding.total),
    design_queue: Number(designQueue.total),
    print_queue: Number(printQueue.total),
    finishing_queue: Number(finishingQueue.total),
    ready_pickup: Number(readyPickup.total),
    low_stock: Number(lowStock.total),
    pending_payroll: Number(pendingPayroll.total),
    wa_pending: Number(waPending.total),
    overdue_deadline: Number(overdueDeadline.total),
    waiting_acc_count: Number(waitingAccCount.total),
    due_soon: Number(dueSoon?.total || 0),
    stuck_orders: Number(stuckOrders?.total || 0),
  };
  const payload = {
    stats, recent_orders: recent, chart, pipeline, top_products: topProducts,
    overdue_orders: overdueList.map((row) => ({ ...row, days_late: Number(row.days_late) })),
  };
  if (!['admin', 'owner', 'super_admin'].includes(req.user.role)) {
    for (const field of ['revenue_month', 'outstanding', 'pending_payroll', 'wa_pending']) stats[field] = 0;
    payload.chart = [];
    payload.top_products = [];
  }
  res.json(payload);
}));

export default router;
