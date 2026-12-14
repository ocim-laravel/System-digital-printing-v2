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
  broadcastScoped({ type: 'order:changed', orderId });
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
  broadcastScoped({ type: 'order:changed', orderId: id });
  res.json({ order: await getOrderDetail(id) });
}));

// Rotasi token publik order: memutus link ACC/nota/verifikasi lama.
router.post('/orders/:id/rotate-tokens', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const kinds = Array.isArray(req.body?.kinds) ? req.body.kinds.map(String) : ['approval', 'nota', 'verify'];
  const approval = kinds.includes('approval') ? tokenize('acc-') : order.approval_token;
  const nota = kinds.includes('nota') ? tokenize('nt-') : order.nota_token;
  const verify = kinds.includes('verify') ? tokenize('ver-') : order.verify_token;
  await query('UPDATE orders SET approval_token=?, nota_token=?, verify_token=? WHERE id=?', [approval, nota, verify, id]);
  await addTimeline(id, 'order', 'Tautan publik diperbarui', 'Token ACC/nota/verifikasi lama tidak berlaku lagi.', req.user);
  await audit(req, 'rotate_tokens', 'orders', id, order.no_nota);
  res.json({ order: sanitizeForRole(await getOrderDetail(id), req.user.role) });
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
  broadcastScoped({ type: 'order:changed', orderId: id });
  if (refundDp) broadcastScoped({ type: 'payment:changed', orderId: id });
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
  broadcastScoped({ type: 'payment:changed', orderId: id });
  broadcastScoped({ type: 'order:changed', orderId: id });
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
  broadcastScoped({ type: 'payment:changed', orderId: id });
  broadcastScoped({ type: 'order:changed', orderId: id });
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
    broadcastScoped({ type: 'payment:changed', orderId: row.id });
    broadcastScoped({ type: 'order:changed', orderId: row.id });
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


export default router;
