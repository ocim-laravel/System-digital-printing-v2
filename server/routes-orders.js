import { Router } from 'express';
import { query, one, tx, txQuery } from './db.js';
import {
  getSettings, appUrl, audit, addTimeline, notify, notifyRoles, getOrderDetail,
  recomputeOrder, nextNota, buildAndQueueWa, deliverWa, createWaMessage, sanitizePublicOrder,
  inferMaterialType, sanitizeForRole,
} from './helpers.js';
import { streamNotaPdf, generateNotaPdfBuffer } from './nota.js';
import { isWaConnected } from './wa-client.js';
import { auth, allow, ah, upload, fileUrl, num, round2, tokenize, todayStr } from './core.js';

const router = Router();

const DESIGN_STATUSES = ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'];
const PRE_PRODUCTION = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak'];

function stripFinance(order) {
  for (const field of ['subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status']) delete order[field];
  delete order.payments;
  delete order.qrcodes;
  delete order.links;
  delete order.can_download_nota;
  return order;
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

router.get('/orders', auth, ah(async (req, res) => res.json(await listOrders(req))));

router.get('/orders/:id', auth, ah(async (req, res) => {
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  res.json({ order: sanitizeForRole(order, req.user.role) });
}));

router.post('/orders', auth, allow('admin'), ah(async (req, res) => {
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

  const orderId = await tx(async (conn) => {
    const result = await txQuery(conn,
      `INSERT INTO orders (no_nota,customer_id,created_by,status,payment_status,design_status,subtotal,discount,tax_percent,tax_amount,total,paid,priority,notes,design_brief,customer_file_note,due_date,deadline,approval_token)
       VALUES (?,?,?,'baru',?,'belum',?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        noNota, customer.id, req.user.id, paymentStatus, subtotal, discount, taxPercent, taxAmount, total, dpAmount,
        body.priority === 'express' ? 'express' : 'normal', body.notes || null, body.design_brief || null,
        body.customer_file_note || null, body.due_date || null, body.deadline || null, approvalToken,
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
  await buildAndQueueWa({ order: detail, customer: detail, template: 'nota', source: 'auto_order', createdBy: req.user.id, deliver: true });
  res.status(201).json({ order: detail });
}));

router.patch('/orders/:id', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const b = req.body || {};
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan.' });

  let subtotal = Number(order.subtotal);
  let discount = Number(order.discount);
  let taxPercent = Number(order.tax_percent);
  let taxAmount = Number(order.tax_amount);
  let total = Number(order.total);
  if (b.discount !== undefined || b.tax_percent !== undefined) {
    if (!PRE_PRODUCTION.includes(order.status)) {
      return res.status(400).json({ error: 'Diskon/pajak tidak dapat diubah setelah produksi berjalan.' });
    }
    const sum = await one('SELECT COALESCE(SUM(subtotal),0) AS subtotal FROM order_items WHERE order_id=?', [id]);
    subtotal = Number(sum.subtotal);
    discount = Math.max(0, Math.min(subtotal, b.discount !== undefined ? num(b.discount) : discount));
    taxPercent = Math.max(0, b.tax_percent !== undefined ? num(b.tax_percent) : taxPercent);
    taxAmount = round2((subtotal - discount) * taxPercent / 100);
    total = round2(subtotal - discount + taxAmount);
  }
  await query(
    'UPDATE orders SET notes=?,design_brief=?,priority=?,deadline=?,due_date=?,subtotal=?,discount=?,tax_percent=?,tax_amount=?,total=? WHERE id=?',
    [
      b.notes ?? order.notes, b.design_brief ?? order.design_brief,
      b.priority === 'express' || b.priority === 'normal' ? b.priority : order.priority,
      b.deadline ?? order.deadline, b.due_date ?? order.due_date,
      subtotal, discount, taxPercent, taxAmount, total, id,
    ],
  );
  await audit(req, 'ubah_order', 'orders', id, order.no_nota);
  res.json({ order: await getOrderDetail(id) });
}));

router.post('/orders/:id/cancel', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (!PRE_PRODUCTION.includes(order.status)) return res.status(400).json({ error: 'Order sudah masuk produksi dan tidak dapat dibatalkan langsung.' });
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Alasan pembatalan wajib diisi.' });
  await tx(async (conn) => {
    await txQuery(conn, "UPDATE order_items SET status='dibatalkan' WHERE order_id=?", [id]);
    await txQuery(conn, "UPDATE orders SET status='dibatalkan', notes=CONCAT(COALESCE(notes,''), '\n[DIBATALKAN] ', ?) WHERE id=?", [reason, id]);
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      id, 'order', 'Order dibatalkan', reason, req.user.id, req.user.name,
    ]);
  });
  await audit(req, 'batalkan_order', 'orders', id, `${order.no_nota}: ${reason}`);
  await notifyRoles(['desainer', 'admin', 'owner'], {
    title: 'Order dibatalkan', message: `${order.no_nota} dibatalkan. Alasan: ${reason}`, type: 'warning', link: `/orders/${id}`,
  });
  res.json({ order: await getOrderDetail(id) });
}));

router.post('/orders/:id/payments', auth, allow('admin'), upload.single('proof'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const amount = num(req.body?.amount);
  if (amount <= 0) return res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
  const method = ['Tunai', 'Transfer', 'QRIS'].includes(req.body?.method) ? req.body.method : 'Tunai';
  const date = req.body?.date || todayStr();
  const proof = fileUrl(req.file);
  const paymentId = await tx(async (conn) => {
    const result = await txQuery(conn, 'INSERT INTO payments (order_id,amount,method,date,note,proof_url,created_by) VALUES (?,?,?,?,?,?,?)', [
      id, amount, method, date, req.body?.note || null, proof, req.user.id,
    ]);
    const paidRow = await txQuery(conn, 'SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=?', [id]);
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
  res.status(201).json({ payment_id: paymentId, order: await getOrderDetail(id) });
}));

router.post('/orders/:id/pickup', auth, allow('admin'), upload.single('photo'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (order.status !== 'siap_diambil') return res.status(400).json({ error: 'Order belum siap diambil.' });
  const name = String(req.body?.pickup_name || '').trim();
  if (!name) return res.status(400).json({ error: 'Nama pengambil wajib diisi.' });
  if (!req.file) return res.status(400).json({ error: 'Foto bukti pengambilan wajib diunggah.' });
  const photo = fileUrl(req.file);
  await tx(async (conn) => {
    await txQuery(conn,
      `UPDATE orders SET status='selesai',picked_up_at=NOW(),completed_at=NOW(),pickup_name=?,pickup_phone=?,pickup_note=?,pickup_photo=? WHERE id=?`,
      [name, req.body?.pickup_phone || null, req.body?.note || null, photo, id],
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
  res.json({ order: detail });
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
  const settings = await getSettings();
  const lowStockLimit = num(settings.low_stock_m, 5);
  const [
    ordersToday, activeOrders, revenueMonth, outstanding, designQueue, printQueue, finishingQueue,
    readyPickup, lowStock, pendingPayroll, recent, chart, pipeline, topProducts, waPending,
  ] = await Promise.all([
    one('SELECT COUNT(*) AS total FROM orders WHERE DATE(created_at)=CURDATE()'),
    one("SELECT COUNT(*) AS total FROM orders WHERE status NOT IN ('selesai','dibatalkan')"),
    one("SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE DATE_FORMAT(date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m')"),
    one("SELECT COALESCE(SUM(total-paid),0) AS total FROM orders WHERE payment_status<>'lunas' AND status<>'dibatalkan'"),
    one("SELECT COUNT(DISTINCT id) AS total FROM orders WHERE status IN ('baru','desain','menunggu_acc','revisi')"),
    one("SELECT COUNT(*) AS total FROM order_items WHERE status IN ('siap_cetak','antrean_cetak','proses_cetak')"),
    one("SELECT COUNT(*) AS total FROM order_items WHERE status IN ('antrean_finishing','proses_finishing')"),
    one("SELECT COUNT(*) AS total FROM orders WHERE status='siap_diambil'"),
    one('SELECT COUNT(*) AS total FROM materials WHERE active=1 AND remaining_length_m<=?', [lowStockLimit]),
    one("SELECT COUNT(*) AS total FROM payrolls WHERE status='diajukan'"),
    query(`SELECT o.*, c.name AS customer_name, c.company AS customer_company, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count
           FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.created_at DESC, o.id DESC LIMIT 8`),
    query(`SELECT date, SUM(amount) AS total FROM payments WHERE date >= DATE_SUB(CURDATE(), INTERVAL 13 DAY) GROUP BY date ORDER BY date`),
    query("SELECT status, COUNT(*) AS total FROM orders WHERE status<>'dibatalkan' GROUP BY status"),
    query(`SELECT i.name, SUM(i.qty) AS qty, SUM(i.subtotal) AS omzet FROM order_items i JOIN orders o ON o.id=i.order_id
           WHERE o.status<>'dibatalkan' AND o.created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
           GROUP BY i.name ORDER BY omzet DESC LIMIT 5`),
    one("SELECT COUNT(*) AS total FROM wa_messages WHERE status='pending'"),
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
  };
  const payload = { stats, recent_orders: recent, chart, pipeline, top_products: topProducts };
  if (!['admin', 'owner', 'super_admin'].includes(req.user.role)) {
    for (const field of ['revenue_month', 'outstanding', 'pending_payroll', 'wa_pending']) stats[field] = 0;
    payload.chart = [];
    payload.top_products = [];
  }
  res.json(payload);
}));

export default router;
