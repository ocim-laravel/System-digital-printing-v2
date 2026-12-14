import { Router } from 'express';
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
  broadcastScoped({ type: 'order:changed', orderId: id });
  broadcastScoped({ type: 'production:changed', orderId: id });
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
    style: req.body?.style || null,
    templateId: req.body?.template_id ? Number(req.body.template_id) : null,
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

