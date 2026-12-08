import { Router } from 'express';
import { query, one } from './db.js';
import { auth, allow, ah } from './core.js';
import { getSettings, audit, normalizePhone } from './helpers.js';
import { connectWa, getWaSession, logoutWa } from './wa-client.js';
import {
  findCustomerByPhone, getDueReminderCandidates, runDueReminderSweep, sendChatReply, upsertWaChat,
} from './wa-crm.js';

const router = Router();

router.get('/wa/session', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const settings = await getSettings();
  res.json({
    session: getWaSession(),
    gateway_configured: Boolean(settings.wa_gateway_url || process.env.WA_GATEWAY_URL),
  });
}));

router.post('/wa/session/connect', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const forceNew = Boolean(req.body?.forceNew);
  const session = await connectWa({ forceNew });
  await audit(req, 'wa_connect', 'wa_session', null, forceNew ? 'Scan QR baru' : 'Hubungkan WhatsApp');
  res.json({ session });
}));

router.post('/wa/session/logout', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const session = await logoutWa();
  await audit(req, 'wa_logout', 'wa_session', null, 'Putuskan sesi WhatsApp');
  res.json({ session });
}));

router.get('/wa/chats', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const chats = await query(
    `SELECT wc.*, c.name AS customer_name, c.company AS customer_company, c.category AS customer_category, c.access_token AS customer_token
     FROM wa_chats wc
     LEFT JOIN customers c ON c.id=wc.customer_id
     ORDER BY wc.last_message_at DESC, wc.id DESC
     LIMIT 100`,
  );
  const unread = chats.reduce((sum, c) => sum + Number(c.unread_count || 0), 0);
  res.json({ chats, unread });
}));

router.post('/wa/chats/start', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const { customer_id, phone, name } = req.body || {};
  let targetPhone = phone;
  let customer = null;
  if (customer_id) {
    customer = await one('SELECT * FROM customers WHERE id=?', [Number(customer_id)]);
    if (!customer) return res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    targetPhone = customer.phone;
  }
  const cleanPhone = normalizePhone(targetPhone);
  if (!cleanPhone || cleanPhone.length < 8) {
    return res.status(400).json({ error: 'Nomor WhatsApp tidak valid.' });
  }
  if (!customer) customer = await findCustomerByPhone(cleanPhone);
  const chat = await upsertWaChat({
    phone: cleanPhone,
    customerId: customer?.id || null,
    name: customer?.name || name || cleanPhone,
    lastMessage: '',
    direction: 'out',
    unreadDelta: 0,
  });
  res.json({ chat });
}));

router.get('/wa/chats/:id/messages', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const chat = await one('SELECT * FROM wa_chats WHERE id=?', [id]);
  if (!chat) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
  await query('UPDATE wa_chats SET unread_count=0 WHERE id=?', [id]);
  const messages = await query('SELECT * FROM wa_chat_messages WHERE chat_id=? ORDER BY created_at ASC, id ASC LIMIT 150', [id]);
  const customer = chat.customer_id
    ? await one('SELECT * FROM customers WHERE id=?', [chat.customer_id])
    : await findCustomerByPhone(chat.phone);
  const orders = customer
    ? await query(
        'SELECT o.id,o.no_nota,o.nota_token,o.status,o.payment_status,o.total,o.paid,o.created_at,o.deadline FROM orders o WHERE o.customer_id=? ORDER BY o.created_at DESC',
        [customer.id],
      )
    : [];
  res.json({ chat: { ...chat, unread_count: 0 }, messages, customer, orders });
}));

router.post('/wa/chats/:id/send', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const chat = await one('SELECT * FROM wa_chats WHERE id=?', [id]);
  if (!chat) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
  const { message, order_id, send_pdf } = req.body || {};
  const result = await sendChatReply({
    chatId: chat.id,
    phone: chat.phone,
    message: String(message || ''),
    user: req.user,
    orderId: order_id ? Number(order_id) : null,
    sendPdf: Boolean(send_pdf),
  });
  res.status(201).json(result);
}));

const DUE_KEYS = [
  'wa_auto_due_enabled',
  'wa_auto_due_days_before',
  'wa_auto_due_include_overdue',
  'wa_auto_due_hour',
  'wa_auto_due_cooldown_days',
  'wa_auto_due_template',
];

router.get('/wa/due-reminders', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const allSettings = await getSettings(true);
  const dueSettings = {};
  for (const key of DUE_KEYS) dueSettings[key] = allSettings[key] ?? '';
  const candidates = await getDueReminderCandidates(allSettings);
  res.json({ settings: dueSettings, candidates });
}));

router.put('/wa/due-reminders/settings', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const body = req.body || {};
  for (const key of DUE_KEYS) {
    if (body[key] === undefined) continue;
    let val = String(body[key] ?? '').slice(0, 4000);
    if (key === 'wa_auto_due_enabled' || key === 'wa_auto_due_include_overdue') {
      val = val === '1' || val === 'true' ? '1' : '0';
    } else if (key === 'wa_auto_due_days_before') {
      val = String(Math.max(0, Math.min(30, parseInt(val, 10) || 0)));
    } else if (key === 'wa_auto_due_cooldown_days') {
      val = String(Math.max(1, Math.min(30, parseInt(val, 10) || 1)));
    } else if (key === 'wa_auto_due_hour') {
      val = /^\d{2}:\d{2}$/.test(val) ? val : '09:00';
    }
    await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [key, val]);
  }
  const updated = await getSettings(true);
  const dueSettings = {};
  for (const key of DUE_KEYS) dueSettings[key] = updated[key] ?? '';
  const candidates = await getDueReminderCandidates(updated);
  await audit(req, 'ubah_setting_wa_jatuh_tempo', 'settings', null, `enabled=${dueSettings.wa_auto_due_enabled}`);
  res.json({ settings: dueSettings, candidates });
}));

router.post('/wa/due-reminders/run', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const result = await runDueReminderSweep({ manual: true, userId: req.user.id });
  const candidates = await getDueReminderCandidates();
  await audit(req, 'kirim_reminder_jatuh_tempo', 'wa_messages', null, `terkirim=${result.sent}, pending=${result.pending}`);
  res.json({ result, candidates });
}));

export default router;
