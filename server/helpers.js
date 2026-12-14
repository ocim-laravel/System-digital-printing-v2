import QRCode from 'qrcode';
import { query, one } from './db.js';
import { broadcast, broadcastScoped } from './realtime.js';
import { isWaConnected, sendWaText, sendWaDocument } from './wa-client.js';

let settingsCache = null;
let settingsExpiry = 0;

export async function getSettings(force = false) {
  if (!force && settingsCache && Date.now() < settingsExpiry) return settingsCache;
  const rows = await query('SELECT setting_key, value FROM settings');
  const map = {};
  for (const row of rows) map[row.setting_key] = row.value;
  settingsCache = map;
  settingsExpiry = Date.now() + 5000;
  return map;
}

export function appUrl(settings) {
  return (settings?.app_url || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export function rp(value) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
}

export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

export function waUrl(phone, message) {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(message)}`;
}

export function stageLabel(stage) {
  return {
    order: 'Order dibuat',
    desain: 'Desain',
    acc: 'ACC Pelanggan',
    cetak: 'Produksi Cetak',
    finishing: 'Finishing',
    selesai: 'Selesai',
  }[stage] || stage;
}

export async function audit(req, action, entity, entityId, detail = '') {
  try {
    const user = req?.user;
    await query(
      'INSERT INTO audit_logs (user_id,user_name,role,action,entity,entity_id,detail) VALUES (?,?,?,?,?,?,?)',
      [user?.id ?? null, user?.name ?? null, user?.role ?? null, action, entity, entityId ?? null, detail],
    );
  } catch { /* audit must never break the request */ }
}

export async function addTimeline(orderId, stage, title, description, actor, meta = {}) {
  const previewUrl = meta?.preview_url || null;
  const previewVersion = meta?.preview_version != null ? Number(meta.preview_version) : null;
  const eventTag = meta?.event_tag || null;
  await query(
    'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name,preview_url,preview_version,event_tag) VALUES (?,?,?,?,?,?,?,?,?)',
    [orderId, stage, title, description || null, actor?.id ?? null, actor?.name ?? 'Sistem', previewUrl, previewVersion, eventTag],
  );
  broadcastScoped({ type: 'order:changed', orderId: Number(orderId) });
}

export async function notify({ role = null, userId = null, title, message = '', type = 'info', link = null }) {
  const result = await query(
    'INSERT INTO notifications (target_role,user_id,title,message,type,link) VALUES (?,?,?,?,?,?)',
    [role, userId, title, message, type, link],
  );
  broadcast({
    type: 'notification',
    targetRole: role || undefined,
    targetUserId: userId || undefined,
    notification: { id: result.insertId, role, userId, title, message, type, link, created_at: new Date().toISOString() },
  });
  return result.insertId;
}

export async function notifyRoles(roles, payload) {
  const ids = [];
  for (const role of [...new Set(roles)]) ids.push(await notify({ ...payload, role }));
  return ids;
}

export async function getOrderRow(id) {
  return one(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            c.company AS customer_company, c.address AS customer_address, c.access_token AS customer_token,
            c.category AS customer_category,
            u.name AS creator_name, d.name AS designer_name, op.name AS operator_name, f.name AS finisher_name
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     LEFT JOIN users u ON u.id = o.created_by
     LEFT JOIN users d ON d.id = o.designer_id
     LEFT JOIN users op ON op.id = o.operator_id
     LEFT JOIN users f ON f.id = o.finisher_id
     WHERE o.id = ?`,
    [id],
  );
}

export async function getOrderItems(id) {
  return query(
    `SELECT i.*, p.category AS product_category, p.unit AS product_unit,
            fin.name AS finishing_name, fin.extra_left_cm, fin.extra_right_cm, fin.extra_top_cm, fin.extra_bottom_cm,
            fin.price AS finishing_price, fin.price_unit AS finishing_price_unit
     FROM order_items i
     LEFT JOIN products p ON p.id = i.product_id
     LEFT JOIN finishings fin ON fin.id = i.finishing_id
     WHERE i.order_id = ?
     ORDER BY i.id ASC`,
    [id],
  );
}

export async function getTimeline(id) {
  return query('SELECT * FROM timeline WHERE order_id=? ORDER BY created_at ASC, id ASC', [id]);
}

export async function getOrderDetail(id) {
  const order = await getOrderRow(id);
  if (!order) return null;
  const [items, payments, timeline, revisions, packing, printGroups, attachments, previews, finishingChecks] = await Promise.all([
    getOrderItems(id),
    query('SELECT p.*, u.name AS user_name, vu.name AS voided_by_name FROM payments p LEFT JOIN users u ON u.id=p.created_by LEFT JOIN users vu ON vu.id=p.voided_by WHERE p.order_id=? ORDER BY p.date DESC, p.id DESC', [id]),
    getTimeline(id),
    query('SELECT *, CASE WHEN seen_by_designer_at IS NULL AND status<>\'selesai\' THEN 1 ELSE 0 END AS is_new FROM design_revisions WHERE order_id=? ORDER BY created_at DESC', [id]),
    query('SELECT pk.*, u.name AS packed_by_name FROM packing pk LEFT JOIN users u ON u.id=pk.packed_by WHERE pk.order_id=? ORDER BY pk.id DESC', [id]),
    query(`SELECT g.*, m.name AS material_name, m.code AS material_code, u.name AS operator_name
           FROM print_groups g LEFT JOIN materials m ON m.id=g.material_id LEFT JOIN users u ON u.id=g.operator_id
           WHERE g.id IN (SELECT DISTINCT gi.group_id FROM print_group_items gi JOIN order_items i ON i.id=gi.order_item_id WHERE i.order_id=?)
           ORDER BY g.created_at DESC`, [id]),
    query('SELECT * FROM order_attachments WHERE order_id=? ORDER BY id ASC', [id]),
    query('SELECT pv.*, u.name AS created_by_name FROM order_previews pv LEFT JOIN users u ON u.id=pv.created_by WHERE pv.order_id=? ORDER BY pv.version DESC, pv.id DESC', [id]),
    query('SELECT fc.*, u.name AS checked_by_name FROM finishing_checks fc LEFT JOIN users u ON u.id=fc.checked_by WHERE fc.order_id=?', [id]),
  ]);
  for (const group of printGroups) {
    group.items = await query(
      `SELECT gi.*, i.name AS item_name FROM print_group_items gi JOIN order_items i ON i.id=gi.order_item_id WHERE gi.group_id=?`,
      [group.id],
    );
    group.runs = await query('SELECT * FROM print_runs WHERE group_id=? ORDER BY created_at DESC', [group.id]);
  }
  for (const item of items) {
    item.gross_width_m = +(Number(item.width_m) + (Number(item.extra_left_cm || 0) + Number(item.extra_right_cm || 0)) / 100).toFixed(2);
    item.gross_height_m = +(Number(item.height_m) + (Number(item.extra_top_cm || 0) + Number(item.extra_bottom_cm || 0)) / 100).toFixed(2);
    item.netto_m2 = +(Number(item.width_m) * Number(item.height_m) * Number(item.qty)).toFixed(2);
    item.gross_m2 = +(item.gross_width_m * item.gross_height_m * Number(item.qty)).toFixed(2);
    item.remaining_qty = Math.max(0, Number(item.qty) - Number(item.printed_qty || 0));
    item.downloaded = !!item.tiff_downloaded_at;
  }
  order.items = items;
  order.payments = payments;
  order.timeline = timeline;
  order.revisions = revisions;
  order.packing = packing;
  order.print_groups = printGroups;
  order.attachments = attachments;
  order.previews = previews;
  order.preview_active = previews.find((preview) => Number(preview.is_active) === 1) || null;
  order.finishing_checks = finishingChecks;
  order.remaining = Math.max(0, Number(order.total) - Number(order.paid));
  const settings = await getSettings();
  const base = appUrl(settings);
  order.links = {
    self: `${base}/self/c/${order.customer_token}`,
    approval: `${base}/acc/${order.approval_token}`,
    pdf: `${base}/api/public/orders/${order.id}/nota.pdf?token=${order.customer_token}`,
  };
  order.can_download_nota = ['siap_diambil', 'selesai'].includes(order.status) && order.payment_status === 'lunas';
  try {
    const [selfQr, accQr] = await Promise.all([
      QRCode.toDataURL(order.links.self, { margin: 1, width: 220, color: { dark: '#0f172a' } }),
      QRCode.toDataURL(order.links.approval, { margin: 1, width: 220, color: { dark: '#0f172a' } }),
    ]);
    order.qrcodes = { self: selfQr, acc: accQr };
  } catch {
    order.qrcodes = {};
  }
  return order;
}

export function inferMaterialType(productName = '') {
  const name = String(productName).toLowerCase();
  if (name.includes('one way')) return 'One Way Vision';
  if (name.includes('sticker') || name.includes('stiker')) return 'Sticker Vinyl';
  if (name.includes('albatros')) return 'Albatros';
  if (name.includes('backdrop')) return 'Backdrop';
  if (name.includes('flexi') || name.includes('spanduk') || name.includes('banner')) return 'Flexi Banner';
  return 'Lainnya';
}

const FINANCE_FIELDS = ['subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status'];

// Membatasi data order sesuai hak divisi. Data keuangan hanya untuk admin/owner/super admin.
export function sanitizeForRole(order, role) {
  if (!order) return null;
  if (['admin', 'owner', 'super_admin'].includes(role)) return order;
  const clean = { ...order };
  for (const field of FINANCE_FIELDS) delete clean[field];
  delete clean.nota_token;
  delete clean.verify_token;
  delete clean.payments;
  delete clean.qrcodes;
  delete clean.links;
  delete clean.can_download_nota;
  clean.items = (order.items || []).map((item) => {
    const copy = { ...item };
    delete copy.unit_price;
    delete copy.finishing_cost;
    delete copy.subtotal;
    return copy;
  });
  if (role === 'operator_cetak') {
    delete clean.revisions;
    delete clean.design_brief;
    clean.timeline = (order.timeline || []).filter((event) => event.stage === 'cetak');
  }
  if (role === 'finishing') {
    delete clean.revisions;
    delete clean.design_brief;
    delete clean.attachments;
    clean.timeline = (order.timeline || []).filter((event) => event.stage === 'finishing');
  }
  clean.customer_phone = undefined;
  clean.customer_email = undefined;
  return clean;
}

export async function recomputeOrder(orderId) {
  const order = await one('SELECT id,status,picked_up_at FROM orders WHERE id=?', [orderId]);
  if (!order) return null;
  if (order.status === 'dibatalkan') return order.status;
  if (order.picked_up_at) return 'selesai';
  const items = await query('SELECT status, file_print, preview_url FROM order_items WHERE order_id=?', [orderId]);
  if (!items.length) return order.status;

  const statuses = items.map((i) => i.status);
  if (statuses.every((s) => s === 'dibatalkan')) return 'dibatalkan';
  if (statuses.every((s) => s === 'selesai')) {
    await query("UPDATE orders SET status='siap_diambil' WHERE id=?", [orderId]);
    return 'siap_diambil';
  }

  const rank = {
    menunggu_desain: 1, proses_desain: 2, menunggu_acc: 3, revisi: 4, disetujui: 5,
    siap_cetak: 6, antrean_cetak: 7, proses_cetak: 8, antrean_finishing: 9, proses_finishing: 10,
  };
  const map = {
    1: 'baru', 2: 'desain', 3: 'menunggu_acc', 4: 'revisi', 5: 'desain', 6: 'siap_cetak',
    7: 'antrean_cetak', 8: 'proses_cetak', 9: 'antrean_finishing', 10: 'proses_finishing',
  };
  const active = statuses.filter((s) => s !== 'selesai' && s !== 'dibatalkan');
  const min = Math.min(...active.map((s) => rank[s] || 1));
  const orderStatus = map[min] || 'baru';

  let designStatus = 'belum';
  const prodStatuses = ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'selesai'];
  if (statuses.some((s) => s === 'revisi')) designStatus = 'revisi';
  else if (items.every((i) => i.file_print || prodStatuses.includes(i.status))) {
    designStatus = statuses.every((s) => prodStatuses.includes(s)) ? 'siap_cetak' : 'disetujui';
  } else if (statuses.some((s) => s === 'menunggu_acc')) designStatus = 'menunggu_acc';
  else if (statuses.some((s) => s === 'proses_desain')) designStatus = 'proses';
  else if (statuses.every((s) => s === 'menunggu_desain')) designStatus = 'belum';
  else if (statuses.some((s) => s === 'disetujui')) designStatus = 'disetujui';
  else designStatus = 'proses';

  await query('UPDATE orders SET status=?, design_status=? WHERE id=?', [orderStatus, designStatus, orderId]);
  return orderStatus;
}

export async function nextNota(settings) {
  const prefix = settings.invoice_prefix || 'INV';
  const now = new Date();
  const y = String(now.getFullYear()).slice(2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rows = await query('SELECT COUNT(*) AS total FROM orders WHERE DATE(created_at)=CURDATE()');
  const seq = String(Number(rows[0].total) + 1).padStart(3, '0');
  return `${prefix}-${y}${m}${d}-${seq}`;
}

export async function nextGroupCode() {
  const now = new Date();
  const stamp = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rows = await query('SELECT COUNT(*) AS total FROM print_groups WHERE DATE(created_at)=CURDATE()');
  return `GRP-${stamp}-${String(Number(rows[0].total) + 1).padStart(3, '0')}`;
}

function buildMessage(template, ctx) {
  const { order, customer, settings, extra = {} } = ctx;
  const company = settings.company_name || 'Reffo Digital Printing';
  const nama = customer?.name || order?.customer_name || 'Pelanggan';
  const no = order?.no_nota || '-';
  const sisa = Math.max(0, Number(order?.total || 0) - Number(order?.paid || 0));
  const links = {
    self: `${appUrl(settings)}/self/c/${customer?.access_token || order?.customer_token}`,
    approval: `${appUrl(settings)}/acc/${order?.approval_token}`,
    pdf: `${appUrl(settings)}/api/public/orders/${order?.id}/nota.pdf?token=${customer?.access_token || order?.customer_token}`,
  };
  const signature = `\n\n${settings.wa_signature || ''}\n— ${company}`;
  const header = `Halo *${nama}* 👋\n`;
  switch (template) {
    case 'preview_acc':
      return `${header}Preview desain untuk nota *${no}* sudah siap.\n\nSilakan cek detail order dan setujui desain melalui link berikut:\n${links.approval}\n\nJika ada revisi, Anda bisa mengajukan langsung dari halaman tersebut.${signature}`;
    case 'revision':
      return `${header}Revisi desain untuk nota *${no}* sedang kami kerjakan. Preview terbaru akan segera dikirim kembali.${signature}`;
    case 'approved':
      return `${header}Terima kasih, desain nota *${no}* telah disetujui. Pesanan akan segera masuk proses produksi.${signature}`;
    case 'nota':
      return `${header}Nota *${no}* telah kami buat.\nTotal tagihan: *${rp(order?.total)}*\n${Number(order?.paid) > 0 ? `Dibayar: ${rp(order?.paid)}\nSisa: *${rp(sisa)}*\n` : ''}Detail order & nota digital:\n${links.self}${signature}`;
    case 'tagihan':
      return `${header}Berikut rincian tagihan nota *${no}*.\nTotal: ${rp(order?.total)}\nSudah dibayar: ${rp(order?.paid)}\nSisa tagihan: *${rp(sisa)}*\n\nSilakan cek nota dan lakukan pembayaran melalui link:\n${links.self}${signature}`;
    case 'reminder':
      return `${header}Kami ingin mengingatkan tagihan nota *${no}* sebesar *${rp(sisa)}* masih belum lunas.\n\nDetail nota: ${links.self}\n\nJika sudah melakukan pembayaran, mohon abaikan pesan ini.${signature}`;
    case 'ready':
      return `${header}Kabar baik! Pesanan *${no}* telah *selesai diproduksi* dan siap diambil di ${settings.company_name || 'Reffo Digital Printing'}.\n\nAlamat: ${settings.company_address || '-'}\nJam operasional: 08.00 - 20.00\n\nCek detail dan nota digital:\n${links.self}${signature}`;
    case 'completed':
      return `${header}Pesanan *${no}* telah *selesai* dan diterima. Terima kasih telah mempercayakan cetakan Anda kepada kami.\n\nNota PDF (A4):\n${links.pdf}\n\nAnda juga dapat membuka halaman pelanggan:\n${links.self}${signature}`;
    case 'manual':
    default:
      return `${header}${extra.message || ''}${signature}`;
  }
}

async function mirrorOutgoingToChat(row, status, waMessageId = null, mediaName = null) {
  try {
    const cleanPhone = normalizePhone(row.phone);
    if (!cleanPhone) return;
    const customers = await query('SELECT id, name, phone, company, access_token FROM customers');
    const customer = customers.find((c) => normalizePhone(c.phone) === cleanPhone) || null;
    const preview = String(row.message || '').replace(/\s+/g, ' ').slice(0, 240);
    let chat = await one('SELECT * FROM wa_chats WHERE phone=?', [cleanPhone]);
    if (chat) {
      await query(
        'UPDATE wa_chats SET jid=COALESCE(?,jid), customer_id=COALESCE(?,customer_id), name=COALESCE(?,name), last_message=?, last_direction=?, last_message_at=NOW(), unread_count=unread_count+? WHERE id=?',
        [null, customer?.id || row.customer_id || null, customer?.name || null, preview, 'out', 0, chat.id],
      );
    } else {
      const ins = await query(
        'INSERT INTO wa_chats (phone,jid,customer_id,name,last_message,last_direction,last_message_at,unread_count) VALUES (?,?,?,?,?,?,NOW(),?)',
        [cleanPhone, null, customer?.id || row.customer_id || null, customer?.name || cleanPhone, preview, 'out', 0],
      );
      chat = await one('SELECT * FROM wa_chats WHERE id=?', [ins.insertId]);
    }
    if (!chat) return;
    const msgIns = await query(
      'INSERT INTO wa_chat_messages (chat_id,phone,direction,body,media_url,media_name,order_id,template,status,wa_message_id,sender_name,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [
        chat.id, cleanPhone, 'out', row.message,
        row.order_id && mediaName ? `/api/orders/${row.order_id}/nota.pdf` : null,
        mediaName, row.order_id || null, row.template || null, status, waMessageId,
        'Sistem / Admin', row.created_by || null,
      ],
    );
    const chatMsg = {
      id: msgIns.insertId, chat_id: chat.id, phone: cleanPhone, direction: 'out',
      body: row.message, media_name: mediaName, order_id: row.order_id || null,
      template: row.template || null, status, wa_message_id: waMessageId,
      sender_name: 'Sistem / Admin', created_at: new Date().toISOString(),
    };
    for (const role of ['admin', 'owner', 'super_admin']) {
      broadcast({ type: 'wa:chat', targetRole: role, chatId: chat.id, message: chatMsg });
    }
  } catch { /* chat mirror must never break message delivery */ }
}

export async function createWaMessage({
  orderId = null,
  customerId = null,
  phone,
  template,
  message,
  source = 'manual',
  createdBy = null,
  deliver = false,
  deliverNow = false,
  pdfBuffer = null,
  pdfFileName = null,
}) {
  const cleanPhone = normalizePhone(phone);
  const wa = waUrl(cleanPhone, message);
  const result = await query(
    'INSERT INTO wa_messages (order_id,customer_id,phone,template,message,wa_url,status,source,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
    [orderId, customerId, cleanPhone, template, message, wa, 'pending', source, createdBy],
  );
  const row = {
    id: result.insertId, order_id: orderId, customer_id: customerId, phone: cleanPhone,
    template, message, wa_url: wa, status: 'pending', source, created_by: createdBy,
    created_at: new Date().toISOString(),
  };
  for (const role of ['admin', 'owner', 'super_admin']) {
    broadcast({ type: 'wa:changed', targetRole: role, message: row });
  }
  if (deliverNow) {
    const res = await deliverWa(row, { pdfBuffer, pdfFileName });
    return {
      ...row,
      status: res.sent ? 'dikirim' : (res.error ? 'gagal' : 'pending'),
      sent: res.sent,
      driver: res.driver,
      error_message: res.error || null,
    };
  }
  if (deliver) {
    deliverWa(row, { pdfBuffer, pdfFileName })
      .then((result) => {
        if (result?.error) {
          return query("UPDATE wa_messages SET status='gagal', error_message=? WHERE id=? AND status='pending'", [
            String(result.error).slice(0, 240), row.id,
          ]).catch(() => {});
        }
        return null;
      })
      .catch((error) => query("UPDATE wa_messages SET status='gagal', error_message=? WHERE id=? AND status='pending'", [
        String(error?.message || 'Gagal mengirim WhatsApp').slice(0, 240), row.id,
      ]).catch(() => {}));
  }
  return row;
}

export async function buildAndQueueWa({
  order, customer, template, createdBy, extra, deliver, deliverNow, source = 'manual', pdfBuffer = null, pdfFileName = null,
}) {
  const settings = await getSettings();
  const message = buildMessage(template, { order, customer, settings, extra });
  return createWaMessage({
    orderId: order?.id || null,
    customerId: customer?.id || order?.customer_id || null,
    phone: customer?.phone || order?.customer_phone,
    template,
    message,
    source,
    createdBy,
    deliver,
    deliverNow,
    pdfBuffer,
    pdfFileName,
  });
}

export async function deliverWa(row, options = {}) {
  const settings = await getSettings();
  const { pdfBuffer = null, pdfFileName = null, skipChatMirror = false } = options;

  if (isWaConnected()) {
    try {
      const sentInfo = pdfBuffer
        ? await sendWaDocument(row.phone, pdfBuffer, pdfFileName || 'Nota.pdf', 'application/pdf', row.message)
        : await sendWaText(row.phone, row.message);
      await query("UPDATE wa_messages SET status='dikirim', sent_at=NOW(), error_message=NULL WHERE id=?", [row.id]);
      if (!skipChatMirror) await mirrorOutgoingToChat(row, 'dikirim', sentInfo?.waMessageId || null, pdfFileName);
      for (const role of ['admin', 'owner', 'super_admin']) {
        broadcast({ type: 'wa:changed', targetRole: role, messageId: row.id });
      }
      return { sent: true, driver: 'baileys' };
    } catch (error) {
      const errMsg = String(error?.message || 'Gagal mengirim via WhatsApp Web').slice(0, 240);
      await query("UPDATE wa_messages SET status='gagal', error_message=? WHERE id=?", [errMsg, row.id]);
      if (!skipChatMirror) await mirrorOutgoingToChat(row, 'gagal', null, pdfFileName);
      for (const role of ['admin', 'owner', 'super_admin']) {
        broadcast({ type: 'wa:changed', targetRole: role, messageId: row.id });
      }
      return { sent: false, driver: 'baileys', error: errMsg };
    }
  }

  const gateway = settings.wa_gateway_url || process.env.WA_GATEWAY_URL;
  const token = settings.wa_gateway_token || process.env.WA_GATEWAY_TOKEN;
  if (!gateway) return { sent: false, driver: 'manual', error: null };

  try {
    const parsed = new URL(gateway);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Protokol gateway harus http atau https.');
    }
    const response = await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ target: normalizePhone(row.phone), phone: normalizePhone(row.phone), message: row.message, url: row.wa_url }),
    });
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}`);
    await query("UPDATE wa_messages SET status='dikirim', sent_at=NOW(), error_message=NULL WHERE id=?", [row.id]);
    if (!skipChatMirror) await mirrorOutgoingToChat(row, 'dikirim', null, pdfFileName);
    for (const role of ['admin', 'owner', 'super_admin']) {
      broadcast({ type: 'wa:changed', targetRole: role, messageId: row.id });
    }
    return { sent: true, driver: 'gateway' };
  } catch (error) {
    const errMsg = String(error?.message || 'Gateway gagal').slice(0, 240);
    await query("UPDATE wa_messages SET status='gagal', error_message=? WHERE id=?", [errMsg, row.id]);
    if (!skipChatMirror) await mirrorOutgoingToChat(row, 'gagal', null, pdfFileName);
    for (const role of ['admin', 'owner', 'super_admin']) {
      broadcast({ type: 'wa:changed', targetRole: role, messageId: row.id });
    }
    return { sent: false, driver: 'gateway', error: errMsg };
  }
}

export function sanitizePublicOrder(order) {
  if (!order) return null;
  return {
    id: order.id,
    no_nota: order.no_nota,
    status: order.status,
    payment_status: order.payment_status,
    design_status: order.design_status,
    subtotal: order.subtotal,
    discount: order.discount,
    tax_amount: order.tax_amount,
    total: order.total,
    paid: order.paid,
    remaining: order.remaining,
    priority: order.priority,
    notes: order.notes,
    design_brief: order.design_brief,
    due_date: order.due_date,
    deadline: order.deadline,
    approved_name: order.approved_name,
    approved_at: order.approved_at,
    revision_note: order.revision_note,
    picked_up_at: order.picked_up_at,
    created_at: order.created_at,
    preview_active: order.preview_active || null,
    previews: (order.previews || []).map((p) => ({ id: p.id, file_url: p.file_url, note: p.note, version: p.version, is_active: p.is_active, created_at: p.created_at })),
    customer: {
      name: order.customer_name,
      phone: order.customer_phone,
      company: order.customer_company,
      address: order.customer_address,
      category: order.customer_category,
    },
    items: (order.items || []).map((item) => ({
      id: item.id, name: item.name, qty: item.qty, width_m: item.width_m, height_m: item.height_m,
      unit_price: item.unit_price, subtotal: item.subtotal, notes: item.notes,
      status: item.status, preview_url: item.preview_url, finishing_name: item.finishing_name,
      netto_m2: item.netto_m2, gross_m2: item.gross_m2,
      gross_width_m: item.gross_width_m, gross_height_m: item.gross_height_m,
      revision_count: item.revision_count,
    })),
    payments: (order.payments || []).filter((p) => p.status !== 'void').map((p) => ({ id: p.id, amount: p.amount, method: p.method, date: p.date, note: p.note })),
    revisions: (order.revisions || []).map((r) => ({ id: r.id, note: r.note, requested_by: r.requested_by, status: r.status, created_at: r.created_at })),
    timeline: (order.timeline || []).map((t) => ({
      id: t.id,
      stage: t.stage,
      title: t.title,
      description: t.description,
      actor_name: t.actor_name,
      preview_url: t.preview_url || null,
      preview_version: t.preview_version ?? null,
      event_tag: t.event_tag || null,
      created_at: t.created_at,
    })),
    qrcodes: order.qrcodes,
    links: order.links,
    can_download_nota: order.can_download_nota,
  };
}
