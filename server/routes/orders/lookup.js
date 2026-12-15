import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { query, one, tx, txQuery } from '../../db.js';
import {
  getSettings, appUrl, audit, addTimeline, notify, notifyRoles, getOrderDetail, getOrderItems,
  recomputeOrder, nextNota, buildAndQueueWa, deliverWa, createWaMessage, sanitizePublicOrder,
  inferMaterialType, sanitizeForRole,
} from '../../helpers.js';
import { streamNotaPdf, streamCombinedNotaPdf, generateNotaPdfBuffer } from '../../nota.js';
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
  broadcastScoped({ type: 'order:changed', orderId });
  res.status(201).json({ order: await getOrderDetail(orderId) });
}));

// Nota gabungan: beberapa order milik SATU pelanggan dalam satu PDF (paket L).
router.get('/orders/nota-gabungan.pdf', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const ids = String(req.query.order_ids || '')
    .split(',').map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
  if (!ids.length) return res.status(400).json({ error: 'Pilih minimal satu nota untuk dicetak gabungan.' });
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length > 50) return res.status(400).json({ error: 'Maksimal 50 nota dalam satu cetak gabungan.' });

  const orders = [];
  for (const id of uniqueIds) {
    const order = await getOrderDetail(id);
    if (!order) return res.status(404).json({ error: `Order #${id} tidak ditemukan.` });
    if (order.status === 'dibatalkan') return res.status(400).json({ error: `Nota ${order.no_nota} sudah dibatalkan dan tidak bisa dicetak gabungan.` });
    orders.push(order);
  }

  const customerIds = [...new Set(orders.map((order) => Number(order.customer_id)))];
  if (customerIds.length !== 1) {
    return res.status(400).json({ error: 'Semua nota harus milik pelanggan yang sama untuk dicetak gabungan.' });
  }
  const customer = await one('SELECT * FROM customers WHERE id=?', [customerIds[0]]);
  if (!customer) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });

  orders.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || Number(a.id) - Number(b.id));
  const settings = await getSettings();
  const docNumber = `GAB-${todayStr().replace(/-/g, '').slice(2)}-${String(customer.id).padStart(3, '0')}`;
  await audit(req, 'cetak_nota_gabungan', 'orders', null,
    `${docNumber} - ${customer.name} - ${orders.length} nota (${orders.filter((o) => o.payment_status === 'lunas').length} lunas)`);
  streamCombinedNotaPdf(orders, customer, settings, res, docNumber);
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

  const manager = ['admin', 'owner', 'super_admin'].includes(req.user.role);
  const sensitiveQr = ['qr_verify', 'qr_acc', 'qr_customer', 'nota_token'].includes(kind);
  if (sensitiveQr && !manager) {
    throw bad('Jenis QR/token ini hanya dapat dipindai oleh admin atau owner.', 403);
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


export default router;
