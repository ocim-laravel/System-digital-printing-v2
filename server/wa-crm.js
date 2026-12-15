import { query, one } from './db.js';
import { broadcast } from './realtime.js';
import {
  getSettings, appUrl, rp, normalizePhone, notifyRoles, deliverWa, createWaMessage, getOrderDetail,
} from './helpers.js';
import { isWaConnected, sendWaText, sendWaDocument } from './wa-client.js';
import { generateNotaPdfBuffer } from './nota.js';
import { buildTemplateVars, renderTemplateBody, defaultTemplateFor, normalizeStyle, findTemplateFor } from './wa-templates.js';

let schedulerHandle = null;
let schedulerRunning = false;

export async function findCustomerByPhone(phone) {
  const target = normalizePhone(phone);
  if (!target) return null;
  const customers = await query('SELECT id, name, phone, company, access_token FROM customers');
  return customers.find((c) => normalizePhone(c.phone) === target) || null;
}

export async function upsertWaChat({ phone, jid = null, customerId = null, name = null, lastMessage = '', direction = 'out', unreadDelta = 0 }) {
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) return null;
  const customer = customerId ? { id: customerId } : await findCustomerByPhone(cleanPhone);
  const resolvedCustomerId = customer?.id || customerId || null;
  const resolvedName = customer?.name || name || cleanPhone;
  const existing = await one('SELECT * FROM wa_chats WHERE phone=?', [cleanPhone]);
  const preview = String(lastMessage || '').replace(/\s+/g, ' ').slice(0, 240);
  if (existing) {
    await query(
      'UPDATE wa_chats SET jid=COALESCE(?,jid), customer_id=COALESCE(?,customer_id), name=COALESCE(?,name), last_message=?, last_direction=?, last_message_at=NOW(), unread_count=unread_count+? WHERE id=?',
      [jid, resolvedCustomerId, resolvedName, preview, direction, unreadDelta, existing.id],
    );
    return one('SELECT * FROM wa_chats WHERE id=?', [existing.id]);
  }
  const res = await query(
    'INSERT INTO wa_chats (phone,jid,customer_id,name,last_message,last_direction,last_message_at,unread_count) VALUES (?,?,?,?,?,?,NOW(),?)',
    [cleanPhone, jid, resolvedCustomerId, resolvedName, preview, direction, Math.max(0, unreadDelta)],
  );
  return one('SELECT * FROM wa_chats WHERE id=?', [res.insertId]);
}

export async function recordChatMessage({
  chatId = null,
  phone,
  jid = null,
  customerId = null,
  name = null,
  direction = 'out',
  body,
  mediaUrl = null,
  mediaName = null,
  orderId = null,
  template = null,
  status = 'dikirim',
  waMessageId = null,
  senderName = null,
  createdBy = null,
  unreadDelta = 0,
}) {
  const cleanPhone = normalizePhone(phone);
  const chat = chatId
    ? await one('SELECT * FROM wa_chats WHERE id=?', [chatId])
    : await upsertWaChat({ phone: cleanPhone, jid, customerId, name, lastMessage: body, direction, unreadDelta });

  if (!chat) return null;

  if (chatId) {
    const preview = String(body || '').replace(/\s+/g, ' ').slice(0, 240);
    await query(
      'UPDATE wa_chats SET jid=COALESCE(?,jid), customer_id=COALESCE(?,customer_id), name=COALESCE(?,name), last_message=?, last_direction=?, last_message_at=NOW(), unread_count=unread_count+? WHERE id=?',
      [jid, customerId, name, preview, direction, unreadDelta, chat.id],
    );
  }

  const res = await query(
    'INSERT INTO wa_chat_messages (chat_id,phone,direction,body,media_url,media_name,order_id,template,status,wa_message_id,sender_name,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    [chat.id, cleanPhone, direction, body, mediaUrl, mediaName, orderId, template, status, waMessageId, senderName, createdBy],
  );
  const msg = {
    id: res.insertId,
    chat_id: chat.id,
    phone: cleanPhone,
    direction,
    body,
    media_url: mediaUrl,
    media_name: mediaName,
    order_id: orderId,
    template,
    status,
    wa_message_id: waMessageId,
    sender_name: senderName,
    created_by: createdBy,
    created_at: new Date().toISOString(),
  };

  for (const role of ['admin', 'owner', 'super_admin']) {
    broadcast({ type: 'wa:chat', targetRole: role, chatId: chat.id, message: msg });
  }
  return { chat, message: msg };
}

export async function handleIncomingWaMessage({ jid, phone, pushName, body, fromMe, waMessageId }) {
  if (waMessageId) {
    const dup = await one('SELECT * FROM wa_chat_messages WHERE wa_message_id=? LIMIT 1', [waMessageId]);
    if (dup) return dup;
  }

  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) return null;
  const customer = await findCustomerByPhone(cleanPhone);
  const direction = fromMe ? 'out' : 'in';

  const recorded = await recordChatMessage({
    phone: cleanPhone,
    jid,
    customerId: customer?.id || null,
    name: customer?.name || pushName || cleanPhone,
    direction,
    body,
    status: fromMe ? 'dikirim' : 'diterima',
    waMessageId,
    senderName: fromMe ? 'WhatsApp Toko' : (customer?.name || pushName || cleanPhone),
    unreadDelta: fromMe ? 0 : 1,
  });

  if (!fromMe) {
    await notifyRoles(['admin'], {
      title: `Pesan WhatsApp dari ${customer?.name || pushName || cleanPhone}`,
      message: String(body).slice(0, 120),
      type: 'info',
      link: '/whatsapp',
    });
    // Balasan otomatis (Paket S) bila diaktifkan admin/owner.
    try {
      const settings = await getSettings();
      if (String(settings.wa_auto_reply_enabled || '0') === '1') {
        const vars = buildTemplateVars({
          order: null,
          customer: { name: customer?.name || pushName || cleanPhone, access_token: customer?.access_token },
          settings,
        });
        let replyBody = '';
        const templateId = settings.wa_auto_reply_template_id ? Number(settings.wa_auto_reply_template_id) : null;
        if (templateId) {
          const tpl = await findTemplateFor({ templateType: 'manual', style: normalizeStyle(settings.wa_auto_reply_style || 'formal'), templateId });
          if (tpl?.body) replyBody = renderTemplateBody(tpl.body, vars);
        }
        if (!replyBody && String(settings.wa_auto_reply_message || '').trim()) {
          replyBody = renderTemplateBody(settings.wa_auto_reply_message, vars);
        }
        if (replyBody) {
          await sendChatReply({
            chatId: recorded?.chat?.id || null,
            phone: cleanPhone,
            message: replyBody,
            user: null,
            orderId: null,
          });
        }
      }
    } catch { /* auto-reply tidak boleh menggagalkan pesan masuk */ }
  }
  return recorded;
}

/** Proses pesan WhatsApp terjadwal yang sudah jatuh tempo (Paket S). */
export async function processScheduledWaMessages() {
  const due = await query(
    "SELECT * FROM wa_messages WHERE status='pending' AND scheduled_at IS NOT NULL AND scheduled_at <= NOW() ORDER BY scheduled_at ASC LIMIT 20",
  );
  let sent = 0;
  let failed = 0;
  for (const row of due) {
    const result = await deliverWa(row);
    if (result.sent) {
      sent += 1;
    } else if (result.error) {
      failed += 1;
    } else {
      // Manual (WA belum terhubung): lepas jadwal agar menunggu dikirim manual tanpa diproses berulang.
      await query('UPDATE wa_messages SET scheduled_at=NULL WHERE id=?', [row.id]);
    }
  }
  return { checked: due.length, sent, failed };
}

export async function sendChatReply({ chatId = null, phone, message, user, orderId = null, sendPdf = false }) {
  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) throw new Error('Nomor WhatsApp tidak valid.');
  const text = String(message || '').trim();
  if (!text && !sendPdf) throw new Error('Pesan tidak boleh kosong.');

  const customer = await findCustomerByPhone(cleanPhone);
  let pdfBuffer = null;
  let pdfName = null;
  let mediaUrl = null;
  if (sendPdf && orderId) {
    const order = await getOrderDetail(orderId);
    if (order) {
      const settings = await getSettings();
      pdfBuffer = await generateNotaPdfBuffer(order, settings);
      pdfName = `${order.no_nota}.pdf`;
      mediaUrl = `/api/orders/${order.id}/nota.pdf`;
    }
  }

  const body = text || (pdfName ? `Mengirim dokumen nota ${pdfName}` : '');
  const recorded = await recordChatMessage({
    chatId,
    phone: cleanPhone,
    customerId: customer?.id || null,
    name: customer?.name || cleanPhone,
    direction: 'out',
    body,
    mediaUrl,
    mediaName: pdfName,
    orderId,
    template: sendPdf ? 'nota' : 'chat',
    status: 'pending',
    senderName: user?.name || 'Admin',
    createdBy: user?.id || null,
    unreadDelta: 0,
  });

  const waRow = await createWaMessage({
    orderId,
    customerId: customer?.id || null,
    phone: cleanPhone,
    template: sendPdf ? 'nota' : 'chat',
    message: body,
    source: 'chat',
    createdBy: user?.id || null,
    deliver: false,
  });

  let sent = false;
  let waMessageId = null;
  let errorMsg = null;

  if (isWaConnected()) {
    try {
      const res = pdfBuffer
        ? await sendWaDocument(cleanPhone, pdfBuffer, pdfName, 'application/pdf', body)
        : await sendWaText(cleanPhone, body);
      sent = true;
      waMessageId = res?.waMessageId || null;
    } catch (err) {
      errorMsg = err?.message || 'Gagal mengirim via WhatsApp Web';
    }
  } else {
    const res = await deliverWa(waRow, { skipChatMirror: true });
    sent = res.sent;
    errorMsg = res.error || null;
  }

  if (sent) {
    await query("UPDATE wa_messages SET status='dikirim', sent_at=NOW(), error_message=NULL WHERE id=?", [waRow.id]);
    if (recorded?.message?.id) {
      await query('UPDATE wa_chat_messages SET status=?, wa_message_id=COALESCE(?,wa_message_id) WHERE id=?', ['dikirim', waMessageId, recorded.message.id]);
    }
  } else if (errorMsg) {
    await query("UPDATE wa_messages SET status='gagal', error_message=? WHERE id=?", [errorMsg.slice(0, 240), waRow.id]);
    if (recorded?.message?.id) {
      await query('UPDATE wa_chat_messages SET status=?, wa_message_id=COALESCE(?,wa_message_id) WHERE id=?', ['gagal', null, recorded.message.id]);
    }
  }

  for (const role of ['admin', 'owner', 'super_admin']) {
    broadcast({ type: 'wa:changed', targetRole: role, orderId: orderId || undefined });
    if (recorded?.chat?.id) {
      broadcast({ type: 'wa:chat', targetRole: role, chatId: recorded.chat.id });
    }
  }

  return {
    sent,
    status: sent ? 'dikirim' : (errorMsg ? 'gagal' : 'pending'),
    error: errorMsg,
    chat: recorded?.chat,
    message: { ...recorded?.message, status: sent ? 'dikirim' : (errorMsg ? 'gagal' : 'pending') },
    wa_url: waRow.wa_url,
  };
}

function addDaysStr(baseDateStr, days) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function todayLocalStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatAutoDueMessage(order, settings) {
  const vars = buildTemplateVars({
    order: {
      id: order.id,
      no_nota: order.no_nota,
      total: order.total,
      paid: order.paid,
      due_date: order.due_date,
      customer_name: order.customer_name,
      customer_token: order.customer_token,
      approval_token: order.approval_token,
    },
    customer: { name: order.customer_name, access_token: order.customer_token },
    settings,
  });

  // Template kustom dari Pengaturan Otomasi (bila diisi admin) dipakai lebih dulu.
  const custom = String(settings.wa_auto_due_template || '').trim();
  if (custom) return renderTemplateBody(custom, vars);

  // Bawaan: template jatuh tempo sesuai gaya default (formal / santai).
  const picked = defaultTemplateFor('reminder_auto', normalizeStyle(settings.wa_default_style || 'formal'));
  return renderTemplateBody(picked?.body || '', vars);
}

export async function getDueReminderCandidates(settingsInput = null) {
  const settings = settingsInput || await getSettings();
  const daysBefore = Math.max(0, Math.min(30, Number(settings.wa_auto_due_days_before || 0)));
  const includeOverdue = String(settings.wa_auto_due_include_overdue ?? '1') !== '0';
  const cooldownDays = Math.max(1, Math.min(30, Number(settings.wa_auto_due_cooldown_days || 1)));

  const today = todayLocalStr();
  const cutoffDate = addDaysStr(today, daysBefore);

  const [orders, lastReminders] = await Promise.all([
    query(
      `SELECT o.id, o.no_nota, o.customer_id, o.total, o.paid, o.due_date, o.payment_status, o.status,
              c.name AS customer_name, c.phone AS customer_phone, c.access_token AS customer_token
       FROM orders o
       JOIN customers c ON c.id=o.customer_id
       WHERE o.status<>'dibatalkan' AND o.payment_status<>'lunas' AND (o.total - o.paid) > 0 AND o.due_date IS NOT NULL
       ORDER BY o.due_date ASC`,
    ),
    query("SELECT order_id, MAX(created_at) AS last_sent FROM wa_messages WHERE order_id IS NOT NULL AND template IN ('reminder','reminder_auto') AND status='dikirim' GROUP BY order_id"),
  ]);

  const lastMap = new Map(lastReminders.map((r) => [Number(r.order_id), r.last_sent]));
  const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();

  const candidates = [];
  for (const order of orders) {
    const due = String(order.due_date).slice(0, 10);
    if (due > cutoffDate) continue;
    if (!includeOverdue && due < today) continue;

    const lastSent = lastMap.get(Number(order.id));
    const inCooldown = lastSent ? (nowMs - new Date(String(lastSent).replace(' ', 'T')).getTime()) < cooldownMs : false;
    const isOverdue = due < today;
    candidates.push({
      ...order,
      due_date: due,
      remaining: Math.max(0, Number(order.total) - Number(order.paid)),
      is_overdue: isOverdue,
      last_reminded_at: lastSent || null,
      in_cooldown: inCooldown,
      eligible: !inCooldown,
    });
  }
  return candidates;
}

export async function runDueReminderSweep({ manual = false, userId = null } = {}) {
  if (schedulerRunning) return { checked: 0, sent: 0, pending: 0, skipped: 0, busy: true };
  schedulerRunning = true;
  try {
    const settings = await getSettings(true);
    if (!manual && String(settings.wa_auto_due_enabled || '0') !== '1') {
      return { checked: 0, sent: 0, pending: 0, skipped: 0, disabled: true };
    }
    const candidates = await getDueReminderCandidates(settings);
    let sent = 0;
    let pending = 0;
    let skipped = 0;

    for (const order of candidates) {
      if (!order.eligible) {
        skipped += 1;
        continue;
      }
      const message = formatAutoDueMessage(order, settings);
      const row = await createWaMessage({
        orderId: order.id,
        customerId: order.customer_id,
        phone: order.customer_phone,
        template: 'reminder_auto',
        message,
        source: manual ? 'due_manual' : 'auto_due',
        createdBy: userId,
        deliver: false,
      });
      const result = await deliverWa(row);
      if (result.sent) sent += 1;
      else pending += 1;
    }

    if (sent > 0) {
      await notifyRoles(['admin'], {
        title: 'Pengingat jatuh tempo terkirim',
        message: `${sent} pengingat tagihan jatuh tempo otomatis dikirim ke pelanggan.`,
        type: 'payment',
        link: '/whatsapp',
      });
    }
    return { checked: candidates.length, sent, pending, skipped };
  } finally {
    schedulerRunning = false;
  }
}

export function startWaScheduler() {
  if (schedulerHandle) return;
  schedulerHandle = setInterval(async () => {
    try {
      await processScheduledWaMessages();
    } catch { /* scheduler must never crash server */ }
    try {
      const settings = await getSettings();
      if (String(settings.wa_auto_due_enabled || '0') !== '1') return;
      const targetHour = String(settings.wa_auto_due_hour || '09:00');
      const [h, m] = targetHour.split(':').map((n) => parseInt(n, 10) || 0);
      const now = new Date();
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const targetMins = h * 60 + m;
      if (nowMins < targetMins) return;
      await runDueReminderSweep({ manual: false });
    } catch { /* scheduler must never crash server */ }
  }, 60 * 1000);
}
