import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { query, one, tx, txQuery } from './db.js';
import {
  getSettings, audit, addTimeline, notify, notifyRoles, getOrderDetail, getOrderRow,
  getOrderItems, recomputeOrder, nextGroupCode, buildAndQueueWa, rp, sanitizeForRole,
} from './helpers.js';
import { auth, allow, ah, upload, fileUrl, num, round2, todayStr, uploadsDir } from './core.js';
import { zipFromFiles } from './zip.js';
import { buildReportSummary, buildReportCsv, streamReportPdf } from './reports.js';

const router = Router();

const bad = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const round3 = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

// Validasi layout penataan dari operator (Paket W) sebelum disimpan ke grup.
function validateGroupLayout(raw, prepared, material) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || !Array.isArray(raw.placements)) throw bad('Layout penataan tidak valid.');
  const materialWidth = Number(raw.material_width_m);
  if (!Number.isFinite(materialWidth) || materialWidth <= 0) throw bad('Lebar roll layout tidak valid.');
  if (material && Math.abs(materialWidth - Number(material.width_m)) > 0.02) {
    throw bad('Lebar layout tidak sesuai dengan lebar roll bahan yang dipilih.');
  }
  const gap = Number(raw.gap_m ?? 0);
  if (!Number.isFinite(gap) || gap < 0 || gap > 0.1001) throw bad('Gap potong harus antara 0 dan 10 cm.');
  const mode = ['padat', 'urutan', 'rotasi'].includes(String(raw.mode)) ? raw.mode : 'padat';
  const expected = new Map(prepared.map((p) => [Number(p.item.id), Number(p.qty)]));
  const counts = new Map();
  const cleaned = [];
  for (const p of raw.placements) {
    const itemId = Number(p?.item_id);
    if (!expected.has(itemId)) throw bad('Layout memuat item yang tidak ada di grup.');
    const x = Number(p?.x); const y = Number(p?.y); const w = Number(p?.w); const h = Number(p?.h);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || x < 0 || y < 0 || w <= 0 || h <= 0) {
      throw bad('Koordinat/ukuran penempatan layout tidak valid.');
    }
    if (x + w > materialWidth + 0.011) throw bad('Ada penempatan item yang melebihi lebar roll.');
    const nextCount = (counts.get(itemId) || 0) + 1;
    if (nextCount > Number(expected.get(itemId))) throw bad('Jumlah salinan layout melebihi qty item grup.');
    counts.set(itemId, nextCount);
    cleaned.push({
      item_id: itemId,
      copy: Number(p?.copy || nextCount),
      x: round3(x), y: round3(y), w: round3(w), h: round3(h),
      rotated: Boolean(p?.rotated),
      name: String(p?.name || '').slice(0, 120),
      color_index: Number(p?.color_index || 0),
    });
  }
  for (const [itemId, qty] of expected.entries()) {
    if ((counts.get(itemId) || 0) !== qty) throw bad('Jumlah salinan layout tidak sesuai dengan item grup.');
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    for (let j = i + 1; j < cleaned.length; j += 1) {
      const a = cleaned[i]; const b = cleaned[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 0.002 && overlapY > 0.002) throw bad('Penempatan item pada layout tumpang tindih.');
    }
  }
  const usedLength = cleaned.length ? Math.max(...cleaned.map((p) => p.y + p.h)) : 0;
  const netto = round2(prepared.reduce((sum, p) => sum + Number(p.netto) * Number(p.qty), 0));
  const gross = round2(usedLength * materialWidth);
  const colorByItem = new Map();
  for (const p of cleaned) if (!colorByItem.has(p.item_id)) colorByItem.set(p.item_id, p.color_index);
  return {
    version: 1,
    mode,
    material_width_m: round3(materialWidth),
    gap_m: round3(gap),
    allow_rotate: raw.allow_rotate !== false,
    placements: cleaned,
    used_length_m: round3(usedLength),
    used_width_m: round3(materialWidth),
    gross_m2: gross,
    netto_m2: netto,
    waste_m2: round2(Math.max(0, gross - netto)),
    efficiency: gross > 0 ? Math.min(999, round2((netto / gross) * 100)) : 0,
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String).slice(0, 20) : [],
    items: prepared.map((p, idx) => ({
      id: Number(p.item.id), name: String(p.item.name || ''), qty: Number(p.qty),
      color_index: colorByItem.has(Number(p.item.id)) ? colorByItem.get(Number(p.item.id)) : idx % 12,
    })),
  };
}

async function groupDetail(id) {
  const group = await one(
    `SELECT g.*, m.code AS material_code, m.name AS material_name, m.width_m AS material_width,
            m.remaining_length_m, m.type AS material_type, u.name AS operator_name
     FROM print_groups g
     LEFT JOIN materials m ON m.id=g.material_id
     LEFT JOIN users u ON u.id=g.operator_id
     WHERE g.id=?`, [id],
  );
  if (!group) return null;
  if (group.layout_json) {
    try { group.layout = JSON.parse(group.layout_json); } catch { group.layout = null; }
  } else {
    group.layout = null;
  }
  group.items = await query(
    `SELECT gi.*, i.name AS item_name, i.status AS item_status, i.qty AS order_qty, i.printed_qty,
            i.width_m AS order_width, i.height_m AS order_height, i.preview_url, i.file_print,
            o.id AS order_id, o.no_nota, o.status AS order_status, c.name AS customer_name, c.company AS customer_company,
            f.name AS finishing_name
     FROM print_group_items gi
     JOIN order_items i ON i.id=gi.order_item_id
     JOIN orders o ON o.id=i.order_id
     JOIN customers c ON c.id=o.customer_id
     LEFT JOIN finishings f ON f.id=i.finishing_id
     WHERE gi.group_id=? ORDER BY o.id, gi.id`, [id],
  );
  group.runs = await query('SELECT * FROM print_runs WHERE group_id=? ORDER BY created_at DESC, id DESC', [id]);
  group.netto_total_m2 = round2(group.items.reduce((sum, item) => sum + Number(item.netto_m2) * Number(item.qty), 0));
  return group;
}

async function materialData(role = null) {
  const [materials, offcuts] = await Promise.all([
    query('SELECT *, ROUND(remaining_length_m*width_m,2) AS remaining_m2 FROM materials WHERE active=1 ORDER BY type, width_m'),
    query("SELECT o.*, m.code AS material_code, m.type AS material_type FROM offcuts o LEFT JOIN materials m ON m.id=o.material_id WHERE o.status='tersedia' ORDER BY o.created_at DESC"),
  ]);
  // Harga bahan (HPP) tidak dikirim ke operator.
  const rows = role === 'operator_cetak'
    ? materials.map((m) => { const copy = { ...m }; delete copy.price_per_m; return copy; })
    : materials;
  return { materials: rows, offcuts };
}

// ─── OPERATOR CETAK ────────────────────────────────────────────────────────
router.get('/operator/queue', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (req, res) => {
  const rows = await query(
    `SELECT DISTINCT o.id FROM orders o JOIN order_items i ON i.order_id=o.id
     WHERE i.status='siap_cetak' AND o.status NOT IN ('dibatalkan') ORDER BY o.deadline ASC, o.created_at ASC LIMIT 60`,
  );
  const orders = [];
  for (const row of rows) {
    const detail = await getOrderDetail(row.id);
    if (detail) {
      const clean = sanitizeForRole(detail, req.user.role);
      clean.items = clean.items.filter((item) => item.status === 'siap_cetak');
      orders.push(clean);
    }
  }
  const materials = await materialData(req.user.role);
  res.json({ orders, ...materials });
}));

// Daftar order versi operator: status diterima/belum, item, TIF, dan timeline cetak.
router.get('/operator/orders', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (req, res) => {
  const rows = await query(
    `SELECT o.id, o.no_nota, o.status, o.priority, o.deadline, o.created_at, o.operator_id, o.design_status,
            c.name AS customer_name, c.company AS customer_company,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count,
            (SELECT COALESCE(SUM(i.qty),0) FROM order_items i WHERE i.order_id=o.id) AS total_qty,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.status='siap_cetak') AS ready_items,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.status IN ('antrean_cetak','proses_cetak')) AS queue_items,
            (SELECT COUNT(DISTINCT i.material_type) FROM order_items i WHERE i.order_id=o.id) AS material_count
     FROM orders o JOIN customers c ON c.id=o.customer_id
     WHERE o.status NOT IN ('dibatalkan')
       AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.status IN ('siap_cetak','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','selesai'))
     ORDER BY FIELD(o.priority,'express','normal'), o.deadline IS NULL, o.deadline ASC, o.created_at DESC
     LIMIT 120`,
  );
  const orders = [];
  for (const row of rows) {
    const items = await query(
      `SELECT id,name,material_type,qty,printed_qty,status,file_print,tiff_downloaded_at,download_count,width_m,height_m
       FROM order_items WHERE order_id=? ORDER BY id ASC`, [row.id],
    );
    const timeline = await query("SELECT * FROM timeline WHERE order_id=? AND stage='cetak' ORDER BY created_at ASC, id ASC", [row.id]);
    const preview = await one('SELECT file_url,note,version FROM order_previews WHERE order_id=? AND is_active=1 LIMIT 1', [row.id]);
    orders.push({
      ...row,
      accepted: !!row.operator_id || items.some((item) => item.status !== 'siap_cetak'),
      items,
      timeline,
      preview_active: preview || null,
      files_ready: items.filter((item) => item.file_print).length,
      files_downloaded: items.filter((item) => item.tiff_downloaded_at).length,
    });
  }
  res.json({ orders, ...(await materialData(req.user.role)) });
}));

router.get('/operator/orders/:id', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (req, res) => {
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  res.json({ order: sanitizeForRole(order, req.user.role) });
}));

router.post('/operator/accept', auth, allow('operator_cetak'), ah(async (req, res) => {
  const orderId = Number(req.body?.order_id);
  const order = await one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const requested = Array.isArray(req.body?.item_ids) ? req.body.item_ids.map(Number) : null;
  let items = await getOrderItems(orderId);
  items = items.filter((item) => item.status === 'siap_cetak' && (!requested || requested.includes(item.id)));
  if (!items.length) return res.status(400).json({ error: 'Tidak ada item yang siap diterima operator.' });
  const missing = items.filter((item) => !item.file_print);
  if (missing.length) return res.status(400).json({ error: `File cetak belum tersedia untuk: ${missing.map((i) => i.name).join(', ')}` });
  await tx(async (conn) => {
    for (const item of items) {
      await txQuery(conn, "UPDATE order_items SET status='antrean_cetak' WHERE id=?", [item.id]);
    }
    await txQuery(conn, 'UPDATE orders SET operator_id=? WHERE id=?', [req.user.id, orderId]);
    await txQuery(conn, 'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)', [
      orderId, 'cetak', 'Order diterima operator',
      `${items.length} item diterima. Order tidak dapat direvisi desain lagi. File cetak siap diunduh.`,
      req.user.id, req.user.name,
    ]);
  });
  await recomputeOrder(orderId);
  await notifyRoles(['admin'], { title: 'Order diterima operator', message: `${order.no_nota} sudah diterima operator dan siap ditata cetak.`, type: 'print', link: `/orders/${orderId}` });
  await audit(req, 'terima_cetak', 'orders', orderId, `${order.no_nota} • ${items.length} item`);
  res.json({ order: sanitizeForRole(await getOrderDetail(orderId), req.user.role) });
}));

router.get('/orders/:orderId/items/:itemId/file', auth, allow('operator_cetak', 'admin', 'owner', 'desainer'), ah(async (req, res) => {
  const item = await one('SELECT i.*, o.no_nota FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.id=? AND i.order_id=?', [
    Number(req.params.itemId), Number(req.params.orderId),
  ]);
  if (!item || !item.file_print) return res.status(404).json({ error: 'File cetak belum tersedia.' });
  const filename = path.basename(item.file_print);
  const full = path.join(uploadsDir, filename);
  if (!full.startsWith(uploadsDir) || !fs.existsSync(full)) return res.status(404).json({ error: 'File tidak ditemukan di server.' });
  const ext = path.extname(filename);
  const firstDownload = !item.tiff_downloaded_at;
  await query('UPDATE order_items SET tiff_downloaded_at=COALESCE(tiff_downloaded_at,NOW()), download_count=download_count+1 WHERE id=?', [item.id]);
  if (firstDownload) {
    await addTimeline(item.order_id, 'cetak', 'File cetak diproses', `${item.name}: file TIF diunduh operator.`, req.user);
  }
  res.download(full, `${item.no_nota}-${item.name.replace(/[^\w]+/g, '_')}${ext}`);
}));

// Download massal beberapa file TIF dalam satu ZIP.
router.post('/operator/orders/:orderId/download-zip', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (req, res) => {
  const orderId = Number(req.params.orderId);
  const order = await one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const requested = Array.isArray(req.body?.item_ids) ? req.body.item_ids.map(Number).filter(Boolean) : [];
  if (!requested.length) return res.status(400).json({ error: 'Pilih minimal satu item untuk diunduh.' });
  const items = await query(
    `SELECT * FROM order_items WHERE order_id=? AND id IN (${requested.map(() => '?').join(',')}) AND file_print IS NOT NULL`,
    [orderId, ...requested],
  );
  if (!items.length) return res.status(400).json({ error: 'File cetak tidak tersedia untuk item yang dipilih.' });
  const files = [];
  for (const item of items) {
    const filename = path.basename(item.file_print);
    const full = path.join(uploadsDir, filename);
    if (full.startsWith(uploadsDir) && fs.existsSync(full)) {
      const ext = path.extname(filename) || '.tif';
      files.push({ path: full, name: `${order.no_nota}-${item.name.replace(/[^\w]+/g, '_')}${ext}` });
    }
  }
  if (!files.length) return res.status(404).json({ error: 'File tidak ditemukan di server.' });
  for (const item of items) {
    const firstDownload = !item.tiff_downloaded_at;
    await query('UPDATE order_items SET tiff_downloaded_at=COALESCE(tiff_downloaded_at,NOW()), download_count=download_count+1 WHERE id=?', [item.id]);
    if (firstDownload) await addTimeline(orderId, 'cetak', 'File cetak diproses', `${item.name}: file TIF diunduh massal.`, req.user);
  }
  const zip = zipFromFiles(files);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${order.no_nota}-files-cetak.zip"`);
  res.send(zip);
}));

router.get('/operator/available', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (req, res) => {
  const items = await query(
    `SELECT i.*, o.id AS order_id, o.no_nota, o.status AS order_status, o.deadline, o.priority,
            c.name AS customer_name, c.company AS customer_company,
            f.name AS finishing_name, f.extra_left_cm, f.extra_right_cm, f.extra_top_cm, f.extra_bottom_cm
     FROM order_items i
     JOIN orders o ON o.id=i.order_id
     JOIN customers c ON c.id=o.customer_id
     LEFT JOIN finishings f ON f.id=i.finishing_id
     LEFT JOIN print_group_items gi ON gi.order_item_id=i.id
     LEFT JOIN print_groups g ON g.id=gi.group_id AND g.status IN ('menunggu','proses')
     WHERE i.status='antrean_cetak' AND o.status NOT IN ('dibatalkan') AND g.id IS NULL
     ORDER BY FIELD(o.priority,'express','normal'), o.deadline ASC, i.id ASC`,
  );
  for (const item of items) {
    const grossW = Number(item.width_m) + (Number(item.extra_left_cm || 0) + Number(item.extra_right_cm || 0)) / 100;
    const grossH = Number(item.height_m) + (Number(item.extra_top_cm || 0) + Number(item.extra_bottom_cm || 0)) / 100;
    item.gross_width_m = round2(grossW);
    item.gross_height_m = round2(grossH);
    item.netto_m2 = round2(Number(item.width_m) * Number(item.height_m));
    item.gross_m2 = round2(grossW * grossH);
    item.remaining_qty = Math.max(0, Number(item.qty) - Number(item.printed_qty));
  }
  const materials = await materialData(req.user.role);
  res.json({ items, ...materials });
}));

router.get('/operator/groups', auth, allow('operator_cetak', 'admin', 'owner'), ah(async (_req, res) => {
  const rows = await query(
    `SELECT g.*, m.name AS material_name, m.code AS material_code, u.name AS operator_name
     FROM print_groups g LEFT JOIN materials m ON m.id=g.material_id LEFT JOIN users u ON u.id=g.operator_id
     ORDER BY FIELD(g.status,'proses','menunggu','selesai','gagal'), g.created_at DESC LIMIT 40`,
  );
  const groups = [];
  for (const row of rows) {
    const detail = await groupDetail(row.id);
    if (detail) groups.push(detail);
  }
  res.json({ groups });
}));

router.post('/operator/groups', auth, allow('operator_cetak'), ah(async (req, res) => {
  const { name, material_id } = req.body || {};
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama grup wajib diisi.' });
  if (!rawItems.length) return res.status(400).json({ error: 'Pilih minimal satu item untuk digabung.' });
  const material = material_id ? await one('SELECT * FROM materials WHERE id=?', [Number(material_id)]) : null;
  const prepared = [];
  for (const raw of rawItems) {
    const item = await one(
      `SELECT i.*, o.no_nota, o.status AS order_status, f.extra_left_cm, f.extra_right_cm, f.extra_top_cm, f.extra_bottom_cm
       FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN finishings f ON f.id=i.finishing_id
       WHERE i.id=?`, [Number(raw.id)],
    );
    if (!item) throw bad('Item tidak ditemukan.');
    if (item.status !== 'antrean_cetak') throw bad(`Item "${item.name}" tidak dalam antrean cetak.`);
    const active = await one(
      `SELECT gi.id FROM print_group_items gi JOIN print_groups g ON g.id=gi.group_id
       WHERE gi.order_item_id=? AND g.status IN ('menunggu','proses')`, [item.id],
    );
    if (active) throw bad(`Item "${item.name}" sudah masuk grup cetak lain.`);
    const qty = Math.max(1, Math.floor(num(raw.qty, Number(item.qty) - Number(item.printed_qty))));
    const remaining = Number(item.qty) - Number(item.printed_qty);
    if (qty > remaining) throw bad(`Jumlah cetak "${item.name}" melebihi sisa order (${remaining}).`);
    const grossW = Number(item.width_m) + (Number(item.extra_left_cm || 0) + Number(item.extra_right_cm || 0)) / 100;
    const grossH = Number(item.height_m) + (Number(item.extra_top_cm || 0) + Number(item.extra_bottom_cm || 0)) / 100;
    prepared.push({
      item, qty, grossW: round2(grossW), grossH: round2(grossH),
      netto: round2(Number(item.width_m) * Number(item.height_m)),
    });
  }
  if (material) {
    const widest = Math.max(...prepared.map((p) => p.grossW));
    if (widest > Number(material.width_m) + 0.01) throw bad(`Lebar item (${widest}m) melebihi lebar bahan ${material.code} (${material.width_m}m).`);
  }
  const materialTypes = [...new Set(prepared.map((p) => p.item.material_type || 'Lainnya'))];
  if (materialTypes.length > 1) {
    throw bad(`Satu grup cetak hanya boleh berisi item dengan bahan yang sama (${materialTypes.join(', ')}).`);
  }
  const layout = validateGroupLayout(req.body?.layout, prepared, material);
  const code = await nextGroupCode();
  const groupId = await tx(async (conn) => {
    const result = await txQuery(conn,
      `INSERT INTO print_groups (code,name,material_id,operator_id,status,notes,layout_json)
       VALUES (?,?,?,?,'menunggu',?,?)`,
      [code, String(name).trim(), material?.id || null, req.user.id, req.body?.notes || null, layout ? JSON.stringify(layout) : null],
    );
    const id = result.insertId;
    for (const p of prepared) {
      await txQuery(conn,
        `INSERT INTO print_group_items (group_id,order_item_id,qty,net_width_m,net_height_m,gross_width_m,gross_height_m,netto_m2,status)
         VALUES (?,?,?,?,?,?,?,?, 'menunggu')`,
        [id, p.item.id, p.qty, p.item.width_m, p.item.height_m, p.grossW, p.grossH, p.netto],
      );
    }
    return id;
  });
  const orderIds = [...new Set(prepared.map((p) => p.item.order_id))];
  for (const orderId of orderIds) {
    await addTimeline(orderId, 'cetak', 'Item digabung ke grup cetak', `Grup ${code} • ${name}`, req.user);
  }
  await notifyRoles(['admin'], { title: 'Grup cetak dibuat', message: `${code} (${name}) berisi ${prepared.length} item.`, type: 'print', link: '/operator' });
  await audit(req, 'buat_grup', 'print_groups', groupId, `${code} • ${name}`);
  res.status(201).json({ group: await groupDetail(groupId) });
}));

router.delete('/operator/groups/:id', auth, allow('operator_cetak'), ah(async (req, res) => {
  const group = await one('SELECT * FROM print_groups WHERE id=?', [Number(req.params.id)]);
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan.' });
  if (group.status !== 'menunggu') return res.status(400).json({ error: 'Grup yang sudah diproses tidak dapat dihapus.' });
  await query('DELETE FROM print_groups WHERE id=?', [group.id]);
  await audit(req, 'hapus_grup', 'print_groups', group.id, group.code);
  res.json({ ok: true });
}));

router.post('/operator/groups/:id/start', auth, allow('operator_cetak'), ah(async (req, res) => {
  const group = await one('SELECT * FROM print_groups WHERE id=?', [Number(req.params.id)]);
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan.' });
  if (group.status !== 'menunggu') return res.status(400).json({ error: 'Grup tidak dalam status menunggu.' });
  // Hanya satu grup yang boleh berstatus proses pada satu waktu.
  const running = await one("SELECT code FROM print_groups WHERE status='proses' AND id<>? LIMIT 1", [group.id]);
  if (running) return res.status(400).json({ error: `Grup ${running.code} masih dalam proses. Selesaikan grup tersebut sebelum memproses grup lain.` });
  await tx(async (conn) => {
    await txQuery(conn, "UPDATE print_groups SET status='proses',started_at=NOW() WHERE id=?", [group.id]);
    await txQuery(conn,
      "UPDATE order_items i JOIN print_group_items gi ON gi.order_item_id=i.id SET i.status='proses_cetak' WHERE gi.group_id=?",
      [group.id],
    );
  });
  const items = await query('SELECT DISTINCT i.order_id FROM print_group_items gi JOIN order_items i ON i.id=gi.order_item_id WHERE gi.group_id=?', [group.id]);
  for (const row of items) {
    await recomputeOrder(row.order_id);
    await addTimeline(row.order_id, 'cetak', 'Proses cetak dimulai', `Grup ${group.code} masuk mesin cetak.`, req.user);
  }
  await notifyRoles(['admin'], { title: 'Proses cetak dimulai', message: `${group.code} sedang diproses.`, type: 'print', link: '/operator' });
  await audit(req, 'mulai_cetak', 'print_groups', group.id, group.code);
  res.json({ group: await groupDetail(group.id) });
}));

async function consumeMaterial(conn, { group, body, mode, userId }) {
  const source = body?.source === 'offcut' ? 'offcut' : 'roll';
  const usedLength = num(body?.used_length_m);
  const usedWidth = num(body?.used_width_m);
  if (usedLength <= 0 || usedWidth <= 0) throw bad('Panjang dan lebar bahan yang digunakan wajib diisi.');
  let material = null;
  let offcut = null;
  const netto = round2(group.items.reduce((sum, item) => sum + Number(item.netto_m2) * Number(item.qty), 0));

  if (source === 'offcut') {
    const rows = await txQuery(conn, 'SELECT * FROM offcuts WHERE id=? FOR UPDATE', [Number(body?.offcut_id)]);
    offcut = rows[0];
    if (!offcut || offcut.status !== 'tersedia') throw bad('Bahan sisa tidak tersedia.');
    if (usedWidth > Number(offcut.width_m) + 0.01) throw bad(`Lebar pemakaian melebihi lebar bahan sisa (${offcut.width_m}m).`);
    if (usedLength > Number(offcut.length_m) + 0.01) throw bad(`Panjang pemakaian melebihi panjang bahan sisa (${offcut.length_m}m).`);
    if (offcut.material_id) {
      const mrows = await txQuery(conn, 'SELECT * FROM materials WHERE id=?', [offcut.material_id]);
      material = mrows[0] || null;
    }
    await txQuery(conn, "UPDATE offcuts SET status='terpakai' WHERE id=?", [offcut.id]);
  } else {
    const rows = await txQuery(conn, 'SELECT * FROM materials WHERE id=? FOR UPDATE', [Number(body?.material_id || group.material_id)]);
    material = rows[0];
    if (!material) throw bad('Bahan roll tidak ditemukan.');
    if (usedWidth > Number(material.width_m) + 0.01) throw bad(`Lebar pemakaian (${usedWidth}m) melebihi lebar roll ${material.code} (${material.width_m}m).`);
    if (usedLength > Number(material.remaining_length_m) + 0.001) throw bad(`Stok bahan tidak cukup. Sisa ${material.remaining_length_m}m, dibutuhkan ${usedLength}m.`);
    const remaining = round2(Number(material.remaining_length_m) - usedLength);
    await txQuery(conn, 'UPDATE materials SET remaining_length_m=?,active=? WHERE id=?', [remaining, remaining > 0.01 ? 1 : 0, material.id]);
    if (mode === 'sukses' && body?.create_offcut !== false && Number(material.width_m) - usedWidth >= 0.1 && usedLength >= 0.1) {
      const offcutWidth = round2(Number(material.width_m) - usedWidth);
      const code = `OFF-${material.code}-${String(Date.now()).slice(-5)}`;
      const offResult = await txQuery(conn,
        `INSERT INTO offcuts (material_id,code,type,width_m,length_m,status,note) VALUES (?,?,?,?,?, 'tersedia',?)`,
        [material.id, code, material.type, offcutWidth, usedLength, `Sisa samping grup ${group.code}`],
      );
      await txQuery(conn,
        'INSERT INTO material_movements (material_id,offcut_id,type,length_m,width_m,area_m2,ref_type,ref_id,note,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [material.id, offResult.insertId, 'offcut', usedLength, offcutWidth, round2(offcutWidth * usedLength), 'print_group', group.id, `Offcut ${code}`, userId],
      );
    }
  }

  const usedM2 = round2(usedLength * usedWidth);
  const wasteM2 = round2(Math.max(0, usedM2 - netto));
  const efficiency = usedM2 > 0 ? round2(Math.min(999, (netto / usedM2) * 100)) : 0;
  const movementType = mode === 'sukses' ? 'keluar' : 'waste';
  await txQuery(conn,
    'INSERT INTO material_movements (material_id,offcut_id,type,length_m,width_m,area_m2,ref_type,ref_id,note,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [material?.id || null, offcut?.id || null, movementType, usedLength, usedWidth, usedM2, 'print_group', group.id,
      `${mode === 'sukses' ? 'Pemakaian' : 'GAGAL CETAK'} grup ${group.code}${body?.reason ? ` — ${body.reason}` : ''}`, userId],
  );
  const run = await txQuery(conn,
    `INSERT INTO print_runs (group_id,material_id,offcut_id,source,used_length_m,used_width_m,netto_m2,used_m2,waste_m2,efficiency,status,reason,notes,created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [group.id, material?.id || null, offcut?.id || null, source, usedLength, usedWidth, netto, usedM2, wasteM2, efficiency,
      mode, body?.reason || null, body?.notes || null, userId],
  );
  return { runId: run.insertId, material, offcut, netto, usedM2, wasteM2, efficiency, usedLength, usedWidth, source };
}

router.post('/operator/groups/:id/complete', auth, allow('operator_cetak'), ah(async (req, res) => {
  const group = await groupDetail(Number(req.params.id));
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan.' });
  if (group.status !== 'proses') return res.status(400).json({ error: 'Grup belum diproses. Tekan Proses Print terlebih dahulu.' });
  const result = await tx(async (conn) => {
    const consumed = await consumeMaterial(conn, { group, body: req.body, mode: 'sukses', userId: req.user.id });
    await txQuery(conn,
      "UPDATE print_groups SET status='selesai',completed_at=NOW(),total_netto_m2=?,total_used_m2=?,notes=COALESCE(?,notes) WHERE id=?",
      [consumed.netto, consumed.usedM2, req.body?.notes || null, group.id],
    );
    await txQuery(conn, "UPDATE print_group_items SET status='selesai' WHERE group_id=?", [group.id]);
    const orderIds = [];
    for (const item of group.items) {
      const rows = await txQuery(conn, 'SELECT id,qty,printed_qty,order_id FROM order_items WHERE id=? FOR UPDATE', [item.order_item_id]);
      const current = rows[0];
      const printed = Number(current.printed_qty) + Number(item.qty);
      const status = printed >= Number(current.qty) ? 'antrean_finishing' : 'antrean_cetak';
      await txQuery(conn, 'UPDATE order_items SET printed_qty=?,status=? WHERE id=?', [printed, status, current.id]);
      if (!orderIds.includes(current.order_id)) orderIds.push(current.order_id);
    }
    return { consumed, orderIds };
  });
  if (group.layout_json) {
    await query('UPDATE print_runs SET layout_json=? WHERE id=?', [group.layout_json, result.consumed.runId]);
  }
  for (const orderId of result.orderIds) {
    await recomputeOrder(orderId);
    const order = await one('SELECT no_nota FROM orders WHERE id=?', [orderId]);
    await addTimeline(orderId, 'cetak', 'Cetak selesai',
      `Grup ${group.code} selesai. Pemakaian bahan ${result.consumed.usedM2} m², efisiensi ${result.consumed.efficiency}%, waste ${result.consumed.wasteM2} m².`,
      req.user);
  }
  await notifyRoles(['finishing', 'admin'], {
    title: 'Cetak selesai', message: `${group.code} selesai dicetak. Order siap masuk finishing.`, type: 'finishing', link: '/finishing',
  });
  await notifyRoles(['owner'], { title: 'Laporan cetak', message: `${group.code}: efisiensi bahan ${result.consumed.efficiency}%.`, type: 'report', link: '/reports' });
  const settings = await getSettings();
  if (result.consumed.material && Number(result.consumed.material.remaining_length_m) - result.consumed.usedLength <= num(settings.low_stock_m, 5)) {
    await notifyRoles(['admin', 'owner'], {
      title: 'Stok bahan menipis',
      message: `${result.consumed.material.code} tersisa ${round2(Number(result.consumed.material.remaining_length_m) - result.consumed.usedLength)} m.`,
      type: 'warning', link: '/stock',
    });
  }
  await audit(req, 'selesai_cetak', 'print_groups', group.id, `${group.code} • efisiensi ${result.consumed.efficiency}%`);
  res.json({ group: await groupDetail(group.id), run: result.consumed });
}));

router.post('/operator/groups/:id/fail', auth, allow('operator_cetak'), ah(async (req, res) => {
  const group = await groupDetail(Number(req.params.id));
  if (!group) return res.status(404).json({ error: 'Grup tidak ditemukan.' });
  if (group.status !== 'proses') return res.status(400).json({ error: 'Grup belum diproses.' });
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Alasan gagal cetak wajib diisi.' });
  const result = await tx(async (conn) => {
    const consumed = await consumeMaterial(conn, { group, body: { ...req.body, reason, create_offcut: false }, mode: 'gagal', userId: req.user.id });
    await txQuery(conn, "UPDATE print_groups SET status='proses',total_used_m2=total_used_m2+? WHERE id=?", [consumed.usedM2, group.id]);
    await txQuery(conn, "UPDATE print_group_items SET status='kendala' WHERE group_id=?", [group.id]);
    return { consumed };
  });
  const orderIds = [...new Set(group.items.map((item) => item.order_id))];
  for (const orderId of orderIds) {
    await addTimeline(orderId, 'cetak', 'Gagal cetak — bahan tercatat waste',
      `Grup ${group.code}: ${reason}. Bahan terpakai ${result.consumed.usedM2} m² tercatat sebagai waste. Lakukan cetak ulang.`, req.user);
  }
  await notifyRoles(['admin', 'owner'], {
    title: 'Gagal cetak', message: `${group.code}: ${reason}. Bahan ${result.consumed.usedM2} m² tercatat waste.`, type: 'danger', link: '/operator',
  });
  await audit(req, 'gagal_cetak', 'print_groups', group.id, `${group.code} • ${reason} • ${result.consumed.usedM2} m2 waste`);
  res.json({ group: await groupDetail(group.id), run: result.consumed, warning: 'Bahan yang terpakai tetap mengurangi stok dan dicatat sebagai waste. Silakan cetak ulang dengan bahan baru.' });
}));

// ─── FINISHING ──────────────────────────────────────────────────────────────
router.get('/finishing/queue', auth, allow('finishing', 'admin', 'owner'), ah(async (req, res) => {
  const rows = await query(
    `SELECT DISTINCT o.id FROM orders o JOIN order_items i ON i.order_id=o.id
     WHERE i.status IN ('antrean_finishing','proses_finishing') AND o.status<>'dibatalkan'
     ORDER BY FIELD(o.priority,'express','normal'), o.created_at ASC, o.id ASC LIMIT 60`,
  );
  const orders = [];
  for (const row of rows) {
    const detail = await getOrderDetail(row.id);
    if (detail) {
      const clean = sanitizeForRole(detail, req.user.role);
      clean.items = clean.items.filter((item) => ['antrean_finishing', 'proses_finishing', 'selesai'].includes(item.status));
      orders.push(clean);
    }
  }
  res.json({ orders });
}));

router.post('/finishing/accept', auth, allow('finishing'), ah(async (req, res) => {
  const orderId = Number(req.body?.order_id);
  const order = await one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const items = await query("SELECT * FROM order_items WHERE order_id=? AND status='antrean_finishing'", [orderId]);
  if (!items.length) return res.status(400).json({ error: 'Tidak ada item yang menunggu finishing.' });
  await query("UPDATE order_items SET status='proses_finishing' WHERE order_id=? AND status='antrean_finishing'", [orderId]);
  await query('UPDATE orders SET finisher_id=? WHERE id=?', [req.user.id, orderId]);
  await recomputeOrder(orderId);
  await addTimeline(orderId, 'finishing', 'Order diterima finishing', `Diterima ${req.user.name}.`, req.user);
  await notifyRoles(['admin'], { title: 'Finishing dimulai', message: `${order.no_nota} sedang diproses finishing.`, type: 'finishing', link: `/orders/${orderId}` });
  await audit(req, 'terima_finishing', 'orders', orderId, order.no_nota);
  res.json({ order: await getOrderDetail(orderId) });
}));

// Detail order untuk layar finishing: hanya item, ukuran, qty, finishing, catatan, dan preview ACC.
router.get('/finishing/orders/:id', auth, allow('finishing', 'admin', 'owner'), ah(async (req, res) => {
  const order = await getOrderDetail(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  const clean = sanitizeForRole(order, req.user.role);
  clean.items = (clean.items || []).filter((item) => ['antrean_finishing', 'proses_finishing', 'selesai'].includes(item.status));
  res.json({ order: clean });
}));

// Checklist finishing: centang per item + isi jumlah aktual.
router.post('/finishing/check', auth, allow('finishing'), ah(async (req, res) => {
  const orderId = Number(req.body?.order_id);
  const order = await one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (!['antrean_finishing', 'proses_finishing'].includes(order.status)) {
    return res.status(400).json({ error: 'Order tidak dalam tahap finishing.' });
  }
  const items = await query(
    "SELECT id,name,qty FROM order_items WHERE order_id=? AND status IN ('antrean_finishing','proses_finishing','selesai') ORDER BY id",
    [orderId],
  );
  const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
  const payload = new Map(incoming.map((row) => [Number(row.item_id), row]));
  await tx(async (conn) => {
    for (const item of items) {
      const row = payload.get(Number(item.id));
      if (!row) continue;
      const qtyChecked = Math.max(0, Math.min(Number(item.qty), Math.floor(num(row.qty_checked))));
      const checked = row.checked ? 1 : 0;
      await txQuery(conn,
        `INSERT INTO finishing_checks (order_id,order_item_id,qty_checked,checked,checked_by,checked_at)
         VALUES (?,?,?,?,?,IF(?=1,NOW(),NULL))
         ON DUPLICATE KEY UPDATE qty_checked=VALUES(qty_checked),checked=VALUES(checked),checked_by=VALUES(checked_by),checked_at=VALUES(checked_at)`,
        [orderId, item.id, qtyChecked, checked, req.user.id, checked],
      );
    }
  });
  const checks = await query('SELECT * FROM finishing_checks WHERE order_id=?', [orderId]);
  const map = new Map(checks.map((row) => [Number(row.order_item_id), row]));
  const summary = items.map((item) => {
    const check = map.get(Number(item.id));
    return {
      item_id: item.id,
      name: item.name,
      qty: Number(item.qty),
      qty_checked: Number(check?.qty_checked || 0),
      checked: Number(check?.checked || 0) === 1,
      match: Number(check?.checked || 0) === 1 && Number(check?.qty_checked || 0) === Number(item.qty),
    };
  });
  const allMatch = summary.length > 0 && summary.every((row) => row.match);
  res.json({ checks: summary, all_match: allMatch });
}));

router.post('/finishing/complete', auth, allow('finishing'), upload.single('photo'), ah(async (req, res) => {
  const orderId = Number(req.body?.order_id);
  const order = await one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (!['antrean_finishing', 'proses_finishing'].includes(order.status)) {
    return res.status(400).json({ error: 'Order tidak dalam proses finishing.' });
  }
  if (!req.file) return res.status(400).json({ error: 'Foto bukti packing wajib diunggah.' });
  const finishItems = await query(
    "SELECT id,name,qty FROM order_items WHERE order_id=? AND status IN ('antrean_finishing','proses_finishing','selesai') ORDER BY id",
    [orderId],
  );
  const checkRows = await query('SELECT * FROM finishing_checks WHERE order_id=?', [orderId]);
  const checkMap = new Map(checkRows.map((row) => [Number(row.order_item_id), row]));
  const notMatched = finishItems.filter((item) => {
    const row = checkMap.get(Number(item.id));
    return !row || Number(row.checked) !== 1 || Number(row.qty_checked) !== Number(item.qty);
  });
  if (notMatched.length) {
    return res.status(400).json({
      error: `Checklist jumlah & item belum sesuai untuk: ${notMatched.map((item) => item.name).join(', ')}. Centang semua item dan samakan jumlahnya terlebih dahulu.`,
    });
  }
  const photo = fileUrl(req.file);
  const checklist = req.body?.checklist ? String(req.body.checklist) : null;
  await tx(async (conn) => {
    await txQuery(conn, "UPDATE order_items SET status='selesai' WHERE order_id=? AND status IN ('antrean_finishing','proses_finishing')", [orderId]);
    await txQuery(conn, 'INSERT INTO packing (order_id,photo_url,note,packed_by) VALUES (?,?,?,?)', [
      orderId, photo, req.body?.note || 'Packing selesai', req.user.id,
    ]);
    await txQuery(conn, 'UPDATE orders SET finisher_id=COALESCE(finisher_id,?) WHERE id=?', [req.user.id, orderId]);
  });
  const status = await recomputeOrder(orderId);
  await addTimeline(orderId, 'finishing', 'Finishing & packing selesai',
    `${req.body?.note || 'Semua item selesai difinishing dan dipacking.'} Bukti foto packing tersimpan.`, req.user);
  await notifyRoles(['admin', 'owner'], {
    title: 'Finishing selesai — siap diambil', message: `${order.no_nota} selesai dipacking dan siap diambil pelanggan.`, type: 'success', link: `/orders/${orderId}`,
  });
  const detail = await getOrderDetail(orderId);
  await buildAndQueueWa({ order: detail, customer: detail, template: 'ready', createdBy: req.user.id, deliver: true });
  await audit(req, 'selesai_finishing', 'orders', orderId, `${order.no_nota} • ${checklist || 'packing'}`);
  res.json({ order: detail, status });
}));

// ─── PAYROLL & ATTENDANCE ───────────────────────────────────────────────────
router.get('/payrolls', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const period = String(req.query.period || '').trim();
  const params = [];
  let where = '';
  if (period) { where = 'WHERE p.period=?'; params.push(period); }
  const rows = await query(
    `SELECT p.*, u.name AS user_name, u.role, u.phone, a.name AS approver_name
     FROM payrolls p JOIN users u ON u.id=p.user_id LEFT JOIN users a ON a.id=p.approved_by
     ${where} ORDER BY p.created_at DESC, p.id DESC`, params,
  );
  const summary = await query('SELECT status, COUNT(*) AS total, COALESCE(SUM(total),0) AS nominal FROM payrolls GROUP BY status');
  res.json({ payrolls: rows, summary });
}));

router.post('/payrolls', auth, allow('admin'), ah(async (req, res) => {
  const b = req.body || {};
  const user = await one('SELECT * FROM users WHERE id=?', [Number(b.user_id)]);
  if (!user) return res.status(400).json({ error: 'Karyawan tidak ditemukan.' });
  const period = String(b.period || '').trim();
  if (!/^\d{4}-\d{2}$/.test(period)) return res.status(400).json({ error: 'Periode harus berformat YYYY-MM.' });
  const existing = await one('SELECT * FROM payrolls WHERE user_id=? AND period=?', [user.id, period]);
  if (existing?.status === 'dibayar') return res.status(400).json({ error: 'Payroll periode ini sudah dibayar.' });
  const base = b.base_salary !== undefined ? num(b.base_salary) : Number(user.base_salary);
  const allowance = num(b.allowance);
  const deduction = num(b.deduction);
  const total = round2(base + allowance - deduction);
  const status = b.submit ? 'diajukan' : 'draft';
  let id;
  if (existing) {
    id = existing.id;
    await query('UPDATE payrolls SET base_salary=?,allowance=?,deduction=?,total=?,status=?,note=?,approved_by=NULL,approved_at=NULL WHERE id=?', [
      base, allowance, deduction, total, status, b.note || null, id,
    ]);
  } else {
    const result = await query('INSERT INTO payrolls (user_id,period,base_salary,allowance,deduction,total,status,note,created_by) VALUES (?,?,?,?,?,?,?,?,?)', [
      user.id, period, base, allowance, deduction, total, status, b.note || null, req.user.id,
    ]);
    id = result.insertId;
  }
  await audit(req, b.submit ? 'ajukan_payroll' : 'simpan_payroll', 'payrolls', id, `${user.name} ${period}`);
  if (b.submit) {
    await notifyRoles(['owner'], { title: 'Persetujuan payroll', message: `Payroll ${user.name} periode ${period} (${rp(total)}) menunggu persetujuan.`, type: 'approval', link: '/approvals' });
  }
  res.status(201).json({ payroll: await one('SELECT * FROM payrolls WHERE id=?', [id]) });
}));

router.post('/payrolls/:id/approve', auth, allow('owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const payroll = await one('SELECT p.*,u.name AS user_name FROM payrolls p JOIN users u ON u.id=p.user_id WHERE p.id=?', [id]);
  if (!payroll) return res.status(404).json({ error: 'Payroll tidak ditemukan.' });
  if (payroll.status !== 'diajukan') return res.status(400).json({ error: 'Payroll tidak dalam status menunggu persetujuan.' });
  const approve = req.body?.approve !== false;
  await query('UPDATE payrolls SET status=?,approved_by=?,approved_at=NOW() WHERE id=?', [approve ? 'disetujui' : 'ditolak', req.user.id, id]);
  await notifyRoles(['admin'], { title: approve ? 'Payroll disetujui' : 'Payroll ditolak', message: `${payroll.user_name} • ${payroll.period}`, type: 'approval', link: '/payroll' });
  await notify({ userId: payroll.user_id, title: approve ? 'Payroll disetujui owner' : 'Payroll ditolak', message: `Payroll periode ${payroll.period} ${approve ? 'disetujui' : 'ditolak'}.`, type: 'approval', link: '/payroll' });
  await audit(req, 'approve_payroll', 'payrolls', id, `${payroll.user_name} • ${approve ? 'setuju' : 'tolak'}`);
  res.json({ payroll: await one('SELECT * FROM payrolls WHERE id=?', [id]) });
}));

router.post('/payrolls/:id/pay', auth, allow('admin'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const payroll = await one('SELECT p.*,u.name AS user_name FROM payrolls p JOIN users u ON u.id=p.user_id WHERE p.id=?', [id]);
  if (!payroll) return res.status(404).json({ error: 'Payroll tidak ditemukan.' });
  if (!['disetujui', 'diajukan'].includes(payroll.status)) return res.status(400).json({ error: 'Payroll belum disetujui.' });
  await query("UPDATE payrolls SET status='dibayar',paid_at=NOW() WHERE id=?", [id]);
  await notify({ userId: payroll.user_id, title: 'Gaji telah dibayar', message: `Payroll periode ${payroll.period} sebesar ${rp(payroll.total)} telah dibayarkan.`, type: 'payment', link: '/payroll' });
  await notifyRoles(['owner'], { title: 'Payroll dibayar', message: `${payroll.user_name} • ${payroll.period} • ${rp(payroll.total)}`, type: 'payment', link: '/payroll' });
  await audit(req, 'bayar_payroll', 'payrolls', id, `${payroll.user_name} • ${payroll.total}`);
  res.json({ payroll: await one('SELECT * FROM payrolls WHERE id=?', [id]) });
}));

// ─── APPROVALS ──────────────────────────────────────────────────────────────
router.get('/approvals', auth, allow('owner'), ah(async (_req, res) => {
  const [payrolls, orders, summary] = await Promise.all([
    query(`SELECT p.*,u.name AS user_name,u.role FROM payrolls p JOIN users u ON u.id=p.user_id WHERE p.status='diajukan' ORDER BY p.created_at ASC`),
    query(`SELECT o.*,c.name AS customer_name,c.company,c.phone, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count
           FROM orders o JOIN customers c ON c.id=o.customer_id
           WHERE o.status='menunggu_acc' ORDER BY o.created_at ASC LIMIT 20`),
    one(`SELECT COUNT(*) AS total FROM payrolls WHERE status='diajukan'`),
  ]);
  res.json({ payrolls, orders, pending: Number(summary.total) });
}));

// ─── REPORTS ────────────────────────────────────────────────────────────────
function reportFilterQuery(req) {
  const query = { from: req.query.from, to: req.query.to };
  if (req.query.customer_id) query.customer_id = req.query.customer_id;
  if (req.query.q) query.q = req.query.q;
  return query;
}

async function resolveReportFilter(req) {
  const filter = { customerId: null, query: String(req.query.q || '').trim().slice(0, 80) };
  if (req.query.customer_id) {
    const customer = await one('SELECT id, name, company FROM customers WHERE id=?', [Number(req.query.customer_id)]);
    if (!customer) {
      return { error: 'Pelanggan tidak ditemukan.' };
    }
    filter.customerId = customer.id;
    filter.label = [customer.company, customer.name].filter(Boolean).join(' — ');
  }
  return filter;
}

function reportFileLabel(report) {
  const raw = report.filter?.active
    ? String(report.filter.label || report.filter.query || 'pelanggan')
    : '';
  return raw.replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

router.get('/reports/summary', auth, allow('owner', 'admin'), ah(async (req, res) => {
  const filter = await resolveReportFilter(req);
  if (filter.error) return res.status(400).json({ error: filter.error });
  res.json(await buildReportSummary(req.query.from, req.query.to, filter));
}));

router.get('/reports/export.csv', auth, allow('owner', 'admin'), ah(async (req, res) => {
  const filter = await resolveReportFilter(req);
  if (filter.error) return res.status(400).json({ error: filter.error });
  const [report, settings] = await Promise.all([
    buildReportSummary(req.query.from, req.query.to, filter),
    getSettings(),
  ]);
  const label = reportFileLabel(report);
  const filename = label
    ? `laporan-${label}-${report.range.from}_sd_${report.range.to}.csv`
    : `laporan-laba-rugi-${report.range.from}_sd_${report.range.to}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buildReportCsv(report, settings));
}));

router.get('/reports/export.pdf', auth, allow('owner', 'admin'), ah(async (req, res) => {
  const filter = await resolveReportFilter(req);
  if (filter.error) return res.status(400).json({ error: filter.error });
  const [report, settings] = await Promise.all([
    buildReportSummary(req.query.from, req.query.to, filter),
    getSettings(),
  ]);
  streamReportPdf(report, settings, res);
}));

router.get('/production/board', auth, allow('admin', 'owner', 'desainer', 'operator_cetak', 'finishing'), ah(async (req, res) => {
  const canFinance = ['admin', 'owner', 'super_admin'].includes(req.user.role);
  const rows = await query(
    `SELECT o.id FROM orders o WHERE o.status NOT IN ('selesai','dibatalkan') ORDER BY FIELD(o.priority,'express','normal'), o.deadline ASC, o.created_at ASC LIMIT 50`,
  );
  const orders = [];
  for (const row of rows) {
    const detail = await getOrderDetail(row.id);
    if (!detail) continue;
    detail.print_groups = await query(
      `SELECT g.*,m.name AS material_name FROM print_groups g LEFT JOIN materials m ON m.id=g.material_id
       WHERE g.id IN (SELECT DISTINCT gi.group_id FROM print_group_items gi JOIN order_items i ON i.id=gi.order_item_id WHERE i.order_id=?)`,
      [row.id],
    );
    const clean = canFinance ? detail : sanitizeForRole(detail, req.user.role);
    if (!canFinance && clean) {
      delete clean.no_nota;
      delete clean.due_date;
    }
    orders.push(clean);
  }
  const stages = await query("SELECT status,COUNT(*) AS total FROM orders WHERE status<>'dibatalkan' GROUP BY status");
  const stageCounts = {};
  for (const row of stages) stageCounts[row.status] = Number(row.total);
  res.json({ orders, stage_counts: stageCounts });
}));

export default router;
