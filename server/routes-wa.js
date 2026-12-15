import { Router } from 'express';
import { query, one } from './db.js';
import { auth, allow, ah } from './core.js';
import { getSettings, audit, normalizePhone, buildAndQueueWa, getOrderDetail, notifyRoles } from './helpers.js';
import { connectWa, getWaSession, logoutWa } from './wa-client.js';
import {
  findCustomerByPhone, getDueReminderCandidates, runDueReminderSweep, sendChatReply, upsertWaChat,
} from './wa-crm.js';
import {
  WA_TEMPLATE_TYPES, WA_TEMPLATE_STYLES, listTemplates, buildTemplateVars, renderTemplateBody,
  appUrlOf, appUrlWarning, normalizeStyle, findTemplateFor,
} from './wa-templates.js';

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

// ── Template pesan WhatsApp (2 gaya: formal & santai) ─────────────────────────

const TEMPLATE_TYPES = WA_TEMPLATE_TYPES.map((t) => t.key);

async function templateMeta() {
  const settings = await getSettings(true);
  return {
    types: WA_TEMPLATE_TYPES,
    styles: WA_TEMPLATE_STYLES,
    default_style: normalizeStyle(settings.wa_default_style || 'formal'),
    app_url: appUrlOf(settings),
    app_url_warning: appUrlWarning(settings),
    company_name: settings.company_name || '',
    wa_signature: settings.wa_signature || '',
  };
}

router.get('/wa/templates', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const includeInactive = String(req.query.include_inactive || '') === '1';
  const templates = await listTemplates({ includeInactive });
  res.json({ templates, ...(await templateMeta()) });
}));

router.post('/wa/templates/preview', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const body = String(req.body?.body || '');
  if (!body.trim()) return res.status(400).json({ error: 'Isi template wajib diisi.' });
  const settings = await getSettings(true);
  const sampleOrder = {
    id: 0,
    no_nota: 'INV-000000-001',
    total: 150000,
    paid: 50000,
    due_date: new Date().toISOString().slice(0, 10),
    customer_name: 'Nama Pelanggan',
    customer_token: 'contoh-token',
    approval_token: 'contoh-approval',
  };
  const customer = { name: 'Nama Pelanggan', access_token: 'contoh-token' };
  const vars = buildTemplateVars({ order: sampleOrder, customer, settings });
  res.json({ preview: renderTemplateBody(body, vars), vars: Object.keys(vars) });
}));

router.put('/wa/template-settings', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const style = normalizeStyle(req.body?.default_style);
  await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', ['wa_default_style', style]);
  await audit(req, 'ubah_gaya_wa', 'settings', null, `default_style=${style}`);
  res.json({ ...(await templateMeta()) });
}));

router.post('/wa/templates', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  const templateType = String(b.template_type || '').trim();
  if (!TEMPLATE_TYPES.includes(templateType)) return res.status(400).json({ error: 'Tipe template tidak valid.' });
  const style = normalizeStyle(b.style);
  const name = String(b.name || '').trim().slice(0, 120);
  const body = String(b.body || '').trim();
  if (!name) return res.status(400).json({ error: 'Nama template wajib diisi.' });
  if (body.length < 10) return res.status(400).json({ error: 'Isi template terlalu pendek (minimal 10 karakter).' });
  const result = await query(
    'INSERT INTO wa_templates (template_type,style,name,body,is_active,is_system,created_by,updated_by) VALUES (?,?,?,?,1,0,?,?)',
    [templateType, style, name, body.slice(0, 4000), req.user.id, req.user.id],
  );
  const id = result.insertId;
  await audit(req, 'tambah_template_wa', 'wa_templates', id, `${templateType}/${style}: ${name}`);
  res.status(201).json({ id, template: await one('SELECT * FROM wa_templates WHERE id=?', [id]) });
}));

router.put('/wa/templates/:id', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const row = await one('SELECT * FROM wa_templates WHERE id=?', [id]);
  if (!row) return res.status(404).json({ error: 'Template tidak ditemukan.' });
  const b = req.body || {};
  const templateType = b.template_type !== undefined ? String(b.template_type).trim() : row.template_type;
  if (!TEMPLATE_TYPES.includes(templateType)) return res.status(400).json({ error: 'Tipe template tidak valid.' });
  const style = b.style !== undefined ? normalizeStyle(b.style) : row.style;
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 120) : row.name;
  const body = b.body !== undefined ? String(b.body).trim().slice(0, 4000) : row.body;
  const active = b.is_active !== undefined ? (b.is_active === true || b.is_active === 1 || b.is_active === '1' ? 1 : 0) : row.is_active;
  if (!name) return res.status(400).json({ error: 'Nama template wajib diisi.' });
  if (body.length < 10) return res.status(400).json({ error: 'Isi template terlalu pendek (minimal 10 karakter).' });
  await query(
    'UPDATE wa_templates SET template_type=?, style=?, name=?, body=?, is_active=?, updated_by=? WHERE id=?',
    [templateType, style, name, body, active, req.user.id, id],
  );
  await audit(req, 'ubah_template_wa', 'wa_templates', id, `${templateType}/${style}: ${name}`);
  res.json({ template: await one('SELECT * FROM wa_templates WHERE id=?', [id]) });
}));

router.delete('/wa/templates/:id', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const row = await one('SELECT * FROM wa_templates WHERE id=?', [id]);
  if (!row) return res.status(404).json({ error: 'Template tidak ditemukan.' });
  if (Number(row.is_system) === 1) {
    return res.status(400).json({ error: 'Template bawaan tidak dapat dihapus. Nonaktifkan atau ubah isinya saja.' });
  }
  await query('DELETE FROM wa_templates WHERE id=?', [id]);
  await audit(req, 'hapus_template_wa', 'wa_templates', id, row.name);
  res.json({ ok: true });
}));

// ── Paket S: render template untuk live chat, WA massal, laporan pengiriman, auto-reply ──

router.post('/wa/templates/render', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  const settings = await getSettings(true);
  const templateId = b.template_id ? Number(b.template_id) : null;
  let tpl = null;
  if (templateId) {
    const row = await one('SELECT * FROM wa_templates WHERE id=? AND is_active=1', [templateId]);
    if (row) tpl = row;
  }
  if (!tpl) {
    tpl = await findTemplateFor({
      templateType: String(b.template_type || 'nota'),
      style: normalizeStyle(b.style || settings.wa_default_style || 'formal'),
    });
  }
  if (!tpl?.body) return res.status(404).json({ error: 'Template tidak ditemukan.' });
  let order = null;
  if (b.order_id) order = await getOrderDetail(Number(b.order_id));
  const customer = order
    ? { id: order.customer_id, name: order.customer_name, access_token: order.customer_token }
    : { name: b.customer_name || 'Nama Pelanggan', access_token: b.customer_token || 'contoh-token' };
  const vars = buildTemplateVars({ order, customer, settings });
  res.json({ message: renderTemplateBody(tpl.body, vars), template: { id: tpl.id, name: tpl.name, style: tpl.style, template_type: tpl.template_type } });
}));

router.post('/wa/bulk', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  const template = String(b.template || 'nota');
  const allowedTemplates = [...WA_TEMPLATE_TYPES.map((t) => t.key), 'manual'];
  if (!allowedTemplates.includes(template)) return res.status(400).json({ error: 'Template WhatsApp tidak valid.' });
  if (template === 'manual' && !String(b.custom_message || '').trim()) {
    return res.status(400).json({ error: 'Pesan kustom wajib diisi untuk template manual.' });
  }
  const style = b.style ? normalizeStyle(b.style) : null;
  const templateId = b.template_id ? Number(b.template_id) : null;
  let scheduledAt = null;
  if (b.scheduled_at) {
    const text = String(b.scheduled_at).trim().replace('T', ' ');
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text) ? `${text}:00` : text;
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
      return res.status(400).json({ error: 'Format jadwal kirim tidak valid.' });
    }
    const when = new Date(normalized.replace(' ', 'T'));
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      return res.status(400).json({ error: 'Jadwal kirim harus di masa depan.' });
    }
    scheduledAt = normalized;
  }

  let orderIds = b.order_ids;
  if (typeof orderIds === 'string') {
    try { orderIds = JSON.parse(orderIds); } catch { orderIds = orderIds.split(',').map((v) => v.trim()); }
  }
  orderIds = Array.isArray(orderIds)
    ? [...new Set(orderIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  if (!orderIds.length) {
    const filter = b.filter || {};
    const where = ["o.status<>'dibatalkan'"];
    const params = [];
    const validStatuses = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'];
    if (filter.status && validStatuses.includes(filter.status)) { where.push('o.status=?'); params.push(filter.status); }
    if (['belum_lunas', 'dp', 'lunas'].includes(filter.payment_status)) { where.push('o.payment_status=?'); params.push(filter.payment_status); }
    if (filter.overdue) where.push("o.deadline IS NOT NULL AND o.deadline < CURDATE()");
    if (filter.ready_pickup) where.push("o.status='siap_diambil'");
    if (filter.unpaid) where.push("o.payment_status<>'lunas'");
    const rows = await query(`SELECT o.id FROM orders o WHERE ${where.join(' AND ')} ORDER BY o.created_at ASC LIMIT 200`, params);
    orderIds = rows.map((row) => Number(row.id));
  }
  if (!orderIds.length) return res.status(400).json({ error: 'Tidak ada order yang cocok dengan filter.' });

  const batchId = `BLK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const created = [];
  const skipped = [];
  for (const id of orderIds.slice(0, 200)) {
    const detail = await getOrderDetail(id);
    if (!detail) { skipped.push({ id, reason: 'tidak ditemukan' }); continue; }
    if (detail.status === 'dibatalkan') { skipped.push({ id, reason: 'dibatalkan' }); continue; }
    if (!normalizePhone(detail.customer_phone)) { skipped.push({ id, reason: 'nomor tidak valid' }); continue; }
    const row = await buildAndQueueWa({
      order: detail,
      customer: detail,
      template,
      createdBy: req.user.id,
      source: 'bulk',
      extra: { message: String(b.custom_message || '') },
      style,
      templateId,
      deliver: !scheduledAt && b.deliver !== false,
      scheduledAt,
      batchId,
    });
    created.push({ id: row.id, order_id: detail.id, no_nota: detail.no_nota, phone: row.phone });
  }
  if (!created.length) return res.status(400).json({ error: 'Tidak ada pesan yang dibuat. Periksa data target.' });
  await audit(req, 'wa_bulk', 'wa_messages', null, `${created.length} pesan • template ${template}${scheduledAt ? ` • jadwal ${scheduledAt}` : ''} • ${batchId}`);
  await notifyRoles(['owner'], {
    title: scheduledAt ? 'WA massal dijadwalkan' : 'WA massal dikirim',
    message: `${created.length} pesan (${template})${scheduledAt ? ` dijadwalkan ${scheduledAt}` : ''}.`,
    type: 'info',
    link: '/whatsapp',
  });
  res.status(201).json({ ok: true, batch_id: batchId, total: created.length, skipped, scheduled_at: scheduledAt, messages: created });
}));

router.get('/wa/delivery-report', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const rawFrom = String(req.query.from || '').trim();
  const rawTo = String(req.query.to || '').trim();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(rawTo) ? rawTo : new Date().toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(rawFrom) ? rawFrom : '2000-01-01';
  const rows = await query(
    `SELECT w.id,w.order_id,w.phone,w.template,w.source,w.status,w.error_message,w.created_at,w.sent_at,w.scheduled_at,w.batch_id,
            c.name AS customer_name,o.no_nota
     FROM wa_messages w LEFT JOIN customers c ON c.id=w.customer_id LEFT JOIN orders o ON o.id=w.order_id
     WHERE DATE(w.created_at) BETWEEN ? AND ?
     ORDER BY w.created_at DESC LIMIT 2000`,
    [from, to],
  );
  const summary = { total: rows.length, sent: 0, pending: 0, failed: 0, scheduled: 0, success_rate: 0 };
  const byTemplate = {};
  const bySource = {};
  const byDay = {};
  const failures = [];
  for (const row of rows) {
    if (row.status === 'dikirim') summary.sent += 1;
    else if (row.status === 'gagal') { summary.failed += 1; if (failures.length < 10) failures.push(row); }
    else summary.pending += 1;
    if (row.status === 'pending' && row.scheduled_at) summary.scheduled += 1;
    const tpl = byTemplate[row.template] || { template: row.template, total: 0, sent: 0, pending: 0, failed: 0 };
    tpl.total += 1;
    if (row.status === 'dikirim') tpl.sent += 1; else if (row.status === 'gagal') tpl.failed += 1; else tpl.pending += 1;
    byTemplate[row.template] = tpl;
    const src = bySource[row.source || 'manual'] || { source: row.source || 'manual', total: 0, sent: 0, pending: 0, failed: 0 };
    src.total += 1;
    if (row.status === 'dikirim') src.sent += 1; else if (row.status === 'gagal') src.failed += 1; else src.pending += 1;
    bySource[row.source || 'manual'] = src;
    const day = String(row.created_at).slice(0, 10);
    const d = byDay[day] || { date: day, total: 0, sent: 0, pending: 0, failed: 0 };
    d.total += 1;
    if (row.status === 'dikirim') d.sent += 1; else if (row.status === 'gagal') d.failed += 1; else d.pending += 1;
    byDay[day] = d;
  }
  summary.success_rate = rows.length ? Math.round((summary.sent / rows.length) * 100) : 0;
  res.json({
    from,
    to,
    summary,
    by_template: Object.values(byTemplate).sort((a, b) => b.total - a.total),
    by_source: Object.values(bySource).sort((a, b) => b.total - a.total),
    by_day: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
    failures,
  });
}));

router.get('/wa/auto-reply', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const settings = await getSettings(true);
  res.json({
    enabled: String(settings.wa_auto_reply_enabled || '0') === '1',
    message: settings.wa_auto_reply_message || '',
    template_id: settings.wa_auto_reply_template_id || '',
    style: normalizeStyle(settings.wa_auto_reply_style || settings.wa_default_style || 'formal'),
  });
}));

router.put('/wa/auto-reply', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  const enabled = b.enabled === true || b.enabled === '1' || b.enabled === 1 ? '1' : '0';
  const message = String(b.message || '').slice(0, 2000);
  const templateId = b.template_id ? String(Number(b.template_id)) : '';
  const style = normalizeStyle(b.style || 'formal');
  if (enabled === '1' && !message.trim() && !templateId) {
    return res.status(400).json({ error: 'Isi pesan otomatis atau pilih template sebelum mengaktifkan balasan otomatis.' });
  }
  const values = {
    wa_auto_reply_enabled: enabled,
    wa_auto_reply_message: message,
    wa_auto_reply_template_id: templateId,
    wa_auto_reply_style: style,
  };
  for (const [key, value] of Object.entries(values)) {
    await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [key, value]);
  }
  await getSettings(true);
  await audit(req, 'ubah_auto_reply_wa', 'settings', null, `enabled=${enabled}`);
  res.json({ ok: true, enabled: enabled === '1', message, template_id: templateId, style });
}));

export default router;
