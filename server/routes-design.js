import { Router } from 'express';
import path from 'node:path';
import { query, one } from './db.js';
import {
  getSettings, audit, addTimeline, notify, notifyRoles, getOrderRow, getOrderDetail,
  getOrderItems, recomputeOrder, buildAndQueueWa, sanitizePublicOrder, rp, sanitizeForRole,
} from './helpers.js';
import { streamNotaPdf } from './nota.js';
import { auth, allow, ah, upload, fileUrl, num, todayStr } from './core.js';

const router = Router();
const DESIGN_OPEN = ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'];

async function designQueue() {
  const rows = await query(
    `SELECT o.id FROM orders o
     WHERE o.design_status IN ('belum','proses','menunggu_acc','revisi','disetujui')
       AND o.status NOT IN ('dibatalkan','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','siap_diambil','selesai')
     ORDER BY FIELD(o.priority,'express','normal'), o.deadline ASC, o.created_at ASC
     LIMIT 60`,
  );
  const orders = [];
  for (const row of rows) {
    const detail = await getOrderDetail(row.id);
    if (detail) orders.push(detail);
  }
  return orders;
}

router.get('/design/queue', auth, allow('desainer', 'admin', 'owner'), ah(async (req, res) => {
  const orders = (await designQueue()).map((order) => sanitizeForRole(order, req.user.role));
  const stats = {
    baru: orders.filter((o) => o.design_status === 'belum').length,
    proses: orders.filter((o) => o.design_status === 'proses' || o.design_status === 'disetujui').length,
    menunggu_acc: orders.filter((o) => o.design_status === 'menunggu_acc').length,
    revisi: orders.filter((o) => o.design_status === 'revisi').length,
    revisi_baru: orders.filter((o) => (o.revisions || []).some((rev) => Number(rev.is_new) === 1)).length,
  };
  res.json({ orders, stats });
}));

router.post('/orders/:id/design/accept', auth, allow('desainer', 'admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai', 'dibatalkan'].includes(order.status)) {
    return res.status(400).json({ error: 'Order sudah masuk produksi.' });
  }
  await query("UPDATE orders SET designer_id=COALESCE(designer_id,?) WHERE id=?", [req.user.role === 'desainer' ? req.user.id : order.designer_id, id]);
  await query("UPDATE order_items SET status='proses_desain' WHERE order_id=? AND status='menunggu_desain'", [id]);
  await query("UPDATE orders SET design_status='proses' WHERE id=? AND design_status='belum'", [id]);
  await addTimeline(id, 'desain', 'Order desain diterima', `Dikerjakan oleh ${req.user.name}.`, req.user);
  await notifyRoles(['admin'], { title: 'Desain mulai dikerjakan', message: `${order.no_nota} diterima desainer.`, type: 'design', link: `/design` });
  await audit(req, 'terima_desain', 'orders', id, order.no_nota);
  res.json({ order: sanitizeForRole(await getOrderDetail(id), req.user.role) });
}));

router.post('/orders/:id/design/preview', auth, allow('desainer', 'admin'), upload.single('file'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status)) {
    return res.status(400).json({ error: 'File desain tidak dapat diubah setelah order masuk produksi.' });
  }
  if (!req.file) return res.status(400).json({ error: 'File preview desain wajib diunggah.' });
  const preview = fileUrl(req.file);
  const wasRevision = order.design_status === 'revisi';
  const versionRow = await one('SELECT COALESCE(MAX(version),0) AS version FROM order_previews WHERE order_id=?', [id]);
  const version = Number(versionRow.version) + 1;
  await query('UPDATE order_previews SET is_active=0 WHERE order_id=?', [id]);
  await query(
    'INSERT INTO order_previews (order_id,file_url,note,version,is_active,created_by) VALUES (?,?,?,?,1,?)',
    [id, preview, req.body?.note || null, version, req.user.id],
  );
  // Satu preview mewakili seluruh order: semua item selalu mengikuti preview terbaru.
  await query(
    "UPDATE order_items SET status='menunggu_acc', preview_url=? WHERE order_id=? AND status NOT IN ('selesai','dibatalkan','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing')",
    [preview, id],
  );
  await query(
    "UPDATE design_revisions SET status='selesai', resolved_at=NOW() WHERE order_id=? AND status<>'selesai'",
    [id],
  );
  await query("UPDATE orders SET design_status='menunggu_acc', designer_id=COALESCE(designer_id,?) WHERE id=?", [
    req.user.role === 'desainer' ? req.user.id : order.designer_id, id,
  ]);
  await recomputeOrder(id);
  const isRevisionPreview = wasRevision || version > 1;
  const noteSuffix = req.body?.note ? ` (${String(req.body.note).trim()})` : '';
  await addTimeline(
    id,
    'acc',
    isRevisionPreview ? `Preview revisi v${version} dikirim` : `Preview desain v${version} dikirim`,
    `Preview versi ${version}${noteSuffix} menunggu persetujuan pelanggan.`,
    req.user,
    { preview_url: preview, preview_version: version, event_tag: isRevisionPreview ? 'revisi_preview' : 'preview' },
  );
  await notifyRoles(['admin', 'owner'], {
    title: isRevisionPreview ? `Preview revisi v${version} siap` : `Preview desain v${version} siap`,
    message: `${order.no_nota} menunggu ACC pelanggan.`,
    type: 'acc',
    link: `/orders/${id}`,
  });
  if (version === 1 || wasRevision) {
    const detail = await getOrderDetail(id);
    await buildAndQueueWa({ order: detail, customer: detail, template: 'preview_acc', createdBy: req.user.id, deliver: true });
  }
  await audit(req, 'upload_preview', 'orders', id, `${order.no_nota} • preview v${version}`);
  res.json({ order: sanitizeForRole(await getOrderDetail(id), req.user.role) });
}));

router.post('/orders/:id/design/previews/seen', auth, allow('desainer', 'admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  await query('UPDATE design_revisions SET seen_by_designer_at=NOW() WHERE order_id=? AND seen_by_designer_at IS NULL', [id]);
  res.json({ ok: true });
}));

router.post('/orders/:id/design/ready', auth, allow('desainer', 'admin'), upload.single('file'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const itemId = Number(req.body?.item_id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status)) {
    return res.status(400).json({ error: 'Order sudah masuk produksi.' });
  }
  const item = await one('SELECT * FROM order_items WHERE id=? AND order_id=?', [itemId, id]);
  if (!item) return res.status(404).json({ error: 'Item order tidak ditemukan.' });
  const previewActive = await one('SELECT id FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [id]);
  if (!previewActive && !item.preview_url) return res.status(400).json({ error: 'Unggah preview desain terlebih dahulu.' });
  if (!['disetujui', 'siap_cetak'].includes(item.status) && order.design_status !== 'disetujui' && order.design_status !== 'siap_cetak') {
    return res.status(400).json({ error: 'Desain belum disetujui pelanggan/admin. Selesaikan ACC terlebih dahulu.' });
  }
  const file = fileUrl(req.file) || item.file_print;
  if (!file) return res.status(400).json({ error: 'File cetak TIF wajib diunggah.' });
  await query("UPDATE order_items SET file_print=?, status='siap_cetak' WHERE id=?", [file, itemId]);
  const status = await recomputeOrder(id);
  await addTimeline(id, 'desain', 'File cetak TIF siap', `${item.name}: file cetak siap diunduh operator.`, req.user);
  await notifyRoles(['operator_cetak'], { title: 'File cetak siap', message: `${order.no_nota} — ${item.name} siap masuk antrean cetak.`, type: 'print', link: '/operator' });
  await audit(req, 'upload_tif', 'orders', id, `${order.no_nota} • ${item.name}`);
  res.json({ order: sanitizeForRole(await getOrderDetail(id), req.user.role) });
}));

// Upload massal: file dicocokkan otomatis dengan nama item, sisanya bisa dipetakan manual.
router.post('/orders/:id/design/ready-bulk', auth, allow('desainer', 'admin'), upload.array('files', 40), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status)) {
    return res.status(400).json({ error: 'Order sudah masuk produksi.' });
  }
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) return res.status(400).json({ error: 'Pilih minimal satu file cetak.' });
  const items = await query('SELECT * FROM order_items WHERE order_id=? ORDER BY id', [id]);
  const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const results = [];
  for (const file of files) {
    const base = path.basename(file.originalname);
    const normalizedFile = normalize(base);
    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const normalizedItem = normalize(item.name);
      if (!normalizedItem) continue;
      let score = 0;
      if (normalizedFile === normalizedItem) score = 100;
      else if (normalizedFile.includes(normalizedItem)) score = 80;
      else if (normalizedItem.includes(normalizedFile) && normalizedFile.length > 2) score = 60;
      if (score > bestScore) { bestScore = score; best = item; }
    }
    results.push({
      file: base,
      url: fileUrl(file),
      item_id: bestScore > 0 ? best.id : null,
      item_name: bestScore > 0 ? best.name : null,
      matched: bestScore > 0,
    });
  }
  const matched = results.filter((row) => row.matched);
  for (const row of matched) {
    await query("UPDATE order_items SET file_print=?, status='siap_cetak' WHERE id=?", [row.url, row.item_id]);
  }
  if (matched.length) {
    await recomputeOrder(id);
    await addTimeline(id, 'desain', 'File cetak diunggah massal', `${matched.length} file TIF dipetakan otomatis ke item.`, req.user);
    await notifyRoles(['operator_cetak'], { title: 'File cetak siap', message: `${order.no_nota} — ${matched.length} file TIF siap dicetak.`, type: 'print', link: '/operator' });
    await audit(req, 'upload_tif_massal', 'orders', id, `${order.no_nota} • ${matched.length} file`);
  }
  res.json({ order: sanitizeForRole(await getOrderDetail(id), req.user.role), results, unmatched: results.filter((row) => !row.matched) });
}));

router.post('/orders/:id/design/approve', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await getOrderRow(id);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan.' });
  if (['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status)) {
    return res.status(400).json({ error: 'Order sudah masuk produksi.' });
  }
  const previewActive = await one('SELECT id, file_url, version FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [id]);
  const items = await getOrderItems(id);
  const accImg = previewActive?.file_url || items.find((item) => item.preview_url)?.preview_url || null;
  const accVersion = previewActive?.version ? Number(previewActive.version) : null;
  const name = String(req.body?.name || '').trim() || order.customer_name || 'Admin';
  await query("UPDATE order_items SET status='disetujui' WHERE order_id=? AND status IN ('menunggu_acc','revisi','proses_desain','menunggu_desain')", [id]);
  await query("UPDATE orders SET design_status='disetujui',approved_name=?,approved_at=NOW(),revision_note=NULL WHERE id=?", [name, id]);
  await query("UPDATE design_revisions SET status='selesai', resolved_at=NOW() WHERE order_id=? AND status<>'selesai'", [id]);
  await recomputeOrder(id);
  await addTimeline(
    id,
    'acc',
    accVersion ? `Desain disetujui (ACC v${accVersion})` : 'Desain disetujui',
    `ACC oleh ${name} (dibantu ${req.user.name})${accVersion ? ` • Gambar yang di-ACC: Preview v${accVersion}` : accImg ? ' • Gambar preview di-ACC' : ' • ACC manual tanpa preview sistem'}.`,
    req.user,
    { preview_url: accImg, preview_version: accVersion, event_tag: 'acc_disetujui' },
  );
  await notifyRoles(['desainer', 'admin'], { title: 'Desain disetujui', message: `${order.no_nota} disetujui. Silakan siapkan file TIF.`, type: 'acc', link: `/orders/${id}` });
  const detail = await getOrderDetail(id);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'approved', createdBy: req.user.id, deliver: true });
  await audit(req, 'acc_admin', 'orders', id, `${order.no_nota} oleh ${name}${accVersion ? ` (v${accVersion})` : ''}`);
  res.json({ order: detail });
}));

router.post('/orders/:id/design/revise', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const note = String(req.body?.note || '').trim();
  if (!note) return res.status(400).json({ error: 'Catatan revisi wajib diisi.' });
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const previewActive = await one('SELECT file_url, version FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [id]);
  const items = await getOrderItems(id);
  const revImg = previewActive?.file_url || items.find((item) => item.preview_url)?.preview_url || null;
  const revVersion = previewActive?.version ? Number(previewActive.version) : null;
  await query("INSERT INTO design_revisions (order_id,note,requested_by,source,status,created_by) VALUES (?,?,?, 'admin','menunggu',?)", [id, note, req.user.name, req.user.id]);
  await query("UPDATE order_items SET status='revisi', revision_count=revision_count+1 WHERE order_id=? AND status IN ('menunggu_acc','disetujui','proses_desain','menunggu_desain')", [id]);
  await query("UPDATE orders SET design_status='revisi',revision_note=? WHERE id=?", [note, id]);
  await recomputeOrder(id);
  await addTimeline(
    id,
    'acc',
    revVersion ? `Revisi desain diminta (Preview v${revVersion})` : 'Revisi desain diminta',
    revVersion ? `Revisi pada Preview v${revVersion}: ${note}` : note,
    req.user,
    { preview_url: revImg, preview_version: revVersion, event_tag: 'revisi_diminta' },
  );
  await notifyRoles(['desainer'], { title: 'Revisi desain', message: `${order.no_nota}: ${note}`, type: 'revision', link: `/design?revisi=${id}` });
  await notifyRoles(['admin'], { title: 'Revisi desain diminta', message: `${order.no_nota}: ${note}`, type: 'revision', link: `/orders/${id}` });
  const detail = await getOrderDetail(id);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'revision', createdBy: req.user.id, deliver: true });
  await audit(req, 'revisi_admin', 'orders', id, `${order.no_nota}: ${note}`);
  res.json({ order: detail });
}));

// ─── PUBLIC CUSTOMER PORTAL ─────────────────────────────────────────────────
router.get('/public/order/:token', ah(async (req, res) => {
  const row = await one('SELECT id FROM orders WHERE approval_token=?', [String(req.params.token)]);
  if (!row) return res.status(404).json({ error: 'Link persetujuan tidak valid atau sudah kedaluwarsa.' });
  const order = await getOrderDetail(row.id);
  const settings = await getSettings();
  res.json({
    order: sanitizePublicOrder(order),
    company: {
      name: settings.company_name, address: settings.company_address, phone: settings.company_phone,
      email: settings.company_email, tagline: settings.company_tagline,
    },
  });
}));

router.post('/public/order/:token/approve', ah(async (req, res) => {
  const row = await one('SELECT * FROM orders WHERE approval_token=?', [String(req.params.token)]);
  if (!row) return res.status(404).json({ error: 'Link persetujuan tidak valid.' });
  if (!['menunggu_acc', 'revisi'].includes(row.design_status)) {
    return res.status(400).json({ error: 'Desain belum siap untuk disetujui.' });
  }
  const items = await getOrderItems(row.id);
  const previewActive = await one('SELECT id, file_url, version FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [row.id]);
  if (!previewActive && items.some((item) => !item.preview_url)) {
    return res.status(400).json({ error: 'Preview desain order belum tersedia. Mohon tunggu desainer mengunggah preview.' });
  }
  const accImg = previewActive?.file_url || items.find((item) => item.preview_url)?.preview_url || null;
  const accVersion = previewActive?.version ? Number(previewActive.version) : null;
  const name = String(req.body?.name || '').trim() || row.customer_name || 'Pelanggan';
  await query("UPDATE order_items SET status='disetujui' WHERE order_id=? AND status IN ('menunggu_acc','revisi')", [row.id]);
  await query("UPDATE orders SET design_status='disetujui',approved_name=?,approved_at=NOW(),revision_note=NULL WHERE id=?", [name, row.id]);
  await query("UPDATE design_revisions SET status='selesai', resolved_at=NOW() WHERE order_id=? AND status<>'selesai'", [row.id]);
  await recomputeOrder(row.id);
  await addTimeline(
    row.id,
    'acc',
    accVersion ? `Desain disetujui pelanggan (ACC v${accVersion})` : 'Desain disetujui pelanggan',
    `Disetujui oleh ${name} melalui halaman pelanggan${accVersion ? ` • Gambar yang di-ACC: Preview v${accVersion}` : ''}.`,
    { name },
    { preview_url: accImg, preview_version: accVersion, event_tag: 'acc_disetujui' },
  );
  await notifyRoles(['desainer', 'admin'], { title: 'Pelanggan menyetujui desain', message: `${row.no_nota} disetujui oleh ${name}.`, type: 'acc', link: `/orders/${row.id}` });
  const detail = await getOrderDetail(row.id);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'approved', createdBy: null, deliver: true });
  await query('INSERT INTO audit_logs (user_id,user_name,role,action,entity,entity_id,detail) VALUES (NULL,?,?,?,?,?,?)', [name, 'pelanggan', 'acc_pelanggan', 'orders', row.id, row.no_nota]);
  res.json({ order: sanitizePublicOrder(detail) });
}));

router.post('/public/order/:token/revision', ah(async (req, res) => {
  const row = await one('SELECT * FROM orders WHERE approval_token=?', [String(req.params.token)]);
  if (!row) return res.status(404).json({ error: 'Link persetujuan tidak valid.' });
  const note = String(req.body?.note || '').trim();
  if (note.length < 3) return res.status(400).json({ error: 'Mohon tuliskan detail revisi yang diinginkan.' });
  if (!['menunggu_acc', 'revisi', 'disetujui'].includes(row.design_status)) {
    return res.status(400).json({ error: 'Desain tidak dalam tahap persetujuan.' });
  }
  const previewActive = await one('SELECT file_url, version FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [row.id]);
  const items = await getOrderItems(row.id);
  const revImg = previewActive?.file_url || items.find((item) => item.preview_url)?.preview_url || null;
  const revVersion = previewActive?.version ? Number(previewActive.version) : null;
  const name = String(req.body?.name || '').trim() || row.customer_name || 'Pelanggan';
  await query("INSERT INTO design_revisions (order_id,note,requested_by,source,status) VALUES (?,?,?, 'pelanggan','menunggu')", [row.id, note, name]);
  await query("UPDATE order_items SET status='revisi', revision_count=revision_count+1 WHERE order_id=? AND status IN ('menunggu_acc','disetujui','proses_desain','menunggu_desain')", [row.id]);
  await query("UPDATE orders SET design_status='revisi',revision_note=?,approved_name=NULL,approved_at=NULL WHERE id=?", [note, row.id]);
  await recomputeOrder(row.id);
  await addTimeline(
    row.id,
    'acc',
    revVersion ? `Revisi diminta pelanggan (Preview v${revVersion})` : 'Revisi diminta pelanggan',
    `${name}${revVersion ? ` (Preview v${revVersion})` : ''}: ${note}`,
    { name },
    { preview_url: revImg, preview_version: revVersion, event_tag: 'revisi_diminta' },
  );
  await notifyRoles(['desainer'], { title: 'Revisi desain dari pelanggan', message: `${row.no_nota}: ${note}`, type: 'revision', link: `/design?revisi=${row.id}` });
  await notifyRoles(['admin'], { title: 'Revisi desain dari pelanggan', message: `${row.no_nota}: ${note}`, type: 'revision', link: `/orders/${row.id}` });
  const detail = await getOrderDetail(row.id);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'revision', createdBy: null, deliver: true });
  await query('INSERT INTO audit_logs (user_id,user_name,role,action,entity,entity_id,detail) VALUES (NULL,?,?,?,?,?,?)', [name, 'pelanggan', 'revisi_pelanggan', 'orders', row.id, note]);
  res.json({ order: sanitizePublicOrder(detail) });
}));

router.get('/public/customer/:token', ah(async (req, res) => {
  const customer = await one('SELECT * FROM customers WHERE access_token=?', [String(req.params.token)]);
  if (!customer) return res.status(404).json({ error: 'Halaman pelanggan tidak ditemukan.' });
  const rows = await query(
    `SELECT id FROM orders WHERE customer_id=? ORDER BY created_at DESC, id DESC LIMIT 30`, [customer.id],
  );
  const orders = [];
  for (const row of rows) {
    const detail = await getOrderDetail(row.id);
    if (detail) orders.push(sanitizePublicOrder(detail));
  }
  const settings = await getSettings();
  res.json({
    customer: { id: customer.id, name: customer.name, company: customer.company, phone: customer.phone, email: customer.email, address: customer.address, category: customer.category },
    orders,
    summary: {
      active: orders.filter((o) => !['selesai', 'dibatalkan'].includes(o.status)).length,
      outstanding: orders.reduce((sum, o) => sum + Number(o.remaining), 0),
      total_orders: orders.length,
    },
    company: {
      name: settings.company_name, address: settings.company_address, phone: settings.company_phone,
      email: settings.company_email, tagline: settings.company_tagline,
    },
  });
}));

router.get('/public/orders/:id/nota.pdf', ah(async (req, res) => {
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const token = String(req.query.token || '');
  if (token !== order.customer_token && token !== order.approval_token) {
    return res.status(403).json({ error: 'Akses nota tidak valid.' });
  }
  if (!order.can_download_nota) {
    return res.status(403).json({ error: 'Nota dapat diunduh setelah produksi selesai dan pembayaran lunas.' });
  }
  const settings = await getSettings();
  streamNotaPdf(order, settings, res);
}));

export default router;
