import { Router } from 'express';
import crypto from 'node:crypto';
import { ah, allow, auth } from './core.js';
import { one, query, seedAdvertisingTables } from './db.js';
import { audit, notify, notifyRoles } from './helpers.js';
import { broadcast } from './realtime.js';
import { ADV_TEAM_DEFAULTS } from './advertising-seed.js';

const router = Router();
router.use(auth);

const bad = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const nowTimestamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const uid = (prefix) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

const parseJson = (raw, fallback) => {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

function rowToOrder(row) {
  const payload = parseJson(row.payload_json, {});
  return {
    id: row.id,
    spk_number: row.spk_number,
    source: row.source || 'manual',
    printing_order_id: row.printing_order_id ?? undefined,
    printing_no_nota: row.printing_no_nota || undefined,
    survey_task_id: row.survey_task_id || undefined,
    customer_id: row.customer_id ?? undefined,
    customer_name: row.customer_name,
    customer_company: row.customer_company || undefined,
    customer_phone: row.customer_phone || '-',
    location_address: row.location_address,
    maps_url: row.maps_url || undefined,
    pic_name: row.pic_name || '',
    pic_phone: row.pic_phone || '-',
    service_type: row.service_type || 'branding_outlet',
    mode: row.mode || 'single_outlet',
    status: row.status || 'survei',
    frame_production: Boolean(Number(row.frame_production)),
    is_revisual: Boolean(Number(row.is_revisual)),
    survey_notes: row.survey_notes || undefined,
    deadline: row.deadline || undefined,
    repeat_saved: Boolean(Number(row.repeat_saved)),
    items: Array.isArray(payload.items) ? payload.items : [],
    schedule: payload.schedule && typeof payload.schedule === 'object'
      ? { team_ids: [], ...payload.schedule }
      : { team_ids: [] },
    revision_logs: Array.isArray(payload.revision_logs) ? payload.revision_logs : [],
    photos: Array.isArray(payload.photos) ? payload.photos : [],
    pins: Array.isArray(payload.pins) ? payload.pins : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    completed_at: row.completed_at || undefined,
  };
}

function rowToTask(row) {
  const payload = parseJson(row.payload_json, {});
  return {
    id: row.id,
    code: row.code,
    type: row.type || 'survei',
    status: row.status || 'pending_survey',
    title: row.title,
    customer_id: row.customer_id ?? undefined,
    customer_name: row.customer_name,
    customer_company: row.customer_company || undefined,
    customer_phone: row.customer_phone || '-',
    location_address: row.location_address,
    maps_url: row.maps_url || undefined,
    pic_name: row.pic_name || '',
    pic_phone: row.pic_phone || '-',
    assigned_staff_id: row.assigned_staff_id || '',
    scheduled_date: row.scheduled_date,
    notes: row.notes || undefined,
    survey_notes: row.survey_notes || undefined,
    measured_items: Array.isArray(payload.measured_items) ? payload.measured_items : [],
    photos: Array.isArray(payload.photos) ? payload.photos : [],
    sketches: Array.isArray(payload.sketches) ? payload.sketches : [],
    linked_adv_id: row.linked_adv_id || undefined,
    linked_printing_order_id: row.linked_printing_order_id ?? undefined,
    created_by: row.created_by || 'Owner Reffo',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function saveOrderRow(order) {
  const payloadJson = JSON.stringify({
    items: order.items || [],
    schedule: order.schedule || { team_ids: [] },
    revision_logs: order.revision_logs || [],
    photos: order.photos || [],
    pins: order.pins || [],
  });
  await query(
    `UPDATE advertising_orders SET spk_number=?,source=?,printing_order_id=?,printing_no_nota=?,survey_task_id=?,customer_id=?,customer_name=?,customer_company=?,customer_phone=?,location_address=?,maps_url=?,pic_name=?,pic_phone=?,service_type=?,mode=?,status=?,frame_production=?,is_revisual=?,survey_notes=?,deadline=?,repeat_saved=?,payload_json=?,completed_at=?,updated_at=? WHERE id=?`,
    [
      order.spk_number,
      order.source || 'manual',
      order.printing_order_id ?? null,
      order.printing_no_nota ?? null,
      order.survey_task_id ?? null,
      order.customer_id ?? null,
      order.customer_name,
      order.customer_company ?? null,
      order.customer_phone ?? null,
      order.location_address,
      order.maps_url ?? null,
      order.pic_name ?? null,
      order.pic_phone ?? null,
      order.service_type || 'branding_outlet',
      order.mode || 'single_outlet',
      order.status || 'survei',
      order.frame_production ? 1 : 0,
      order.is_revisual ? 1 : 0,
      order.survey_notes ?? null,
      order.deadline ?? null,
      order.repeat_saved ? 1 : 0,
      payloadJson,
      order.completed_at ?? null,
      order.updated_at,
      order.id,
    ],
  );
}

async function saveTaskRow(task) {
  const payloadJson = JSON.stringify({
    measured_items: task.measured_items || [],
    photos: task.photos || [],
    sketches: task.sketches || [],
  });
  await query(
    `UPDATE advertising_tasks SET type=?,status=?,title=?,customer_id=?,customer_name=?,customer_company=?,customer_phone=?,location_address=?,maps_url=?,pic_name=?,pic_phone=?,assigned_staff_id=?,scheduled_date=?,notes=?,survey_notes=?,linked_adv_id=?,linked_printing_order_id=?,payload_json=?,updated_at=? WHERE id=?`,
    [
      task.type || 'survei',
      task.status || 'pending_survey',
      task.title,
      task.customer_id ?? null,
      task.customer_name,
      task.customer_company ?? null,
      task.customer_phone ?? null,
      task.location_address,
      task.maps_url ?? null,
      task.pic_name ?? null,
      task.pic_phone ?? null,
      task.assigned_staff_id ?? null,
      task.scheduled_date,
      task.notes ?? null,
      task.survey_notes ?? null,
      task.linked_adv_id ?? null,
      task.linked_printing_order_id ?? null,
      payloadJson,
      task.updated_at,
      task.id,
    ],
  );
}

async function getStaffList() {
  const dbUsers = await query(
    "SELECT id,name,role,phone,active FROM users WHERE role='advertising' AND active=1 ORDER BY name",
  );
  const userStaff = dbUsers.map((u) => ({
    id: `user-${u.id}`,
    user_id: u.id,
    name: u.name,
    role_title: 'Pegawai Advertising (Akun Sistem)',
    phone: u.phone || '-',
    specialty: 'Survei, Pengerjaan Rangka & Pemasangan',
    active: true,
  }));
  return [...userStaff, ...ADV_TEAM_DEFAULTS];
}

async function getPrintingOrdersForOwner() {
  const rows = await query(
    `SELECT o.*, c.name AS customer_name, c.company AS customer_company, c.phone AS customer_phone, c.address AS customer_address
     FROM orders o
     JOIN customers c ON c.id=o.customer_id
     WHERE 1=1 AND o.status NOT IN ('selesai','dibatalkan')
     ORDER BY o.created_at DESC
     LIMIT 30`,
  );
  const result = [];
  for (const o of rows) {
    const items = await query('SELECT id,name,width_m,height_m,qty,notes FROM order_items WHERE order_id=? ORDER BY id ASC', [o.id]);
    result.push({
      id: o.id,
      no_nota: o.no_nota,
      customer_id: o.customer_id,
      customer_name: o.customer_name,
      customer_company: o.customer_company || undefined,
      customer_phone: o.customer_phone || '-',
      location_address: o.customer_address || '',
      deadline: o.deadline ? String(o.deadline).slice(0, 10) : undefined,
      items: items.map((it) => ({
        id: String(it.id),
        name: it.name,
        width_m: Number(it.width_m) || 1,
        height_m: Number(it.height_m) || 1,
        qty: Number(it.qty) || 1,
        notes: it.notes || undefined,
      })),
      created_at: o.created_at,
    });
  }
  return result;
}

function validateCompletionDocs(order) {
  const photos = order.photos || [];
  if (order.mode === 'multi_pin') {
    if (photos.length === 0) {
      throw bad('Mode Multi-Pin wajib memiliki minimal 1 foto dokumentasi titik pasang sebelum diselesaikan.', 400);
    }
    return;
  }
  const hasBefore = photos.some((p) => p.kind === 'before');
  const hasAfter = photos.some((p) => p.kind === 'after');
  if (!hasBefore || !hasAfter) {
    throw bad('Wajib melengkapi minimal 1 foto Before dan 1 foto After sebelum menandai SPK selesai.', 400);
  }
}

function broadcastAdv(extra = {}) {
  broadcast({ type: 'advertising:changed', ...extra });
}

// ── GET STATE ────────────────────────────────────────────────────────────────
router.get('/advertising/state', allow('owner', 'admin', 'advertising'), ah(async (req, res) => {
  const [orderRows, taskRows, staff] = await Promise.all([
    query('SELECT * FROM advertising_orders ORDER BY updated_at DESC, created_at DESC'),
    query('SELECT * FROM advertising_tasks ORDER BY updated_at DESC, created_at DESC'),
    getStaffList(),
  ]);
  const orders = orderRows.map(rowToOrder);
  const tasks = taskRows.map(rowToTask);
  // Role advertising TIDAK BOLEH melihat data order proses cetak
  const canSeePrinting = ['super_admin', 'owner', 'admin'].includes(req.user.role);
  const printingOrders = canSeePrinting ? await getPrintingOrdersForOwner() : [];
  res.json({ orders, tasks, staff, printingOrders });
}));

// ── CREATE SPK ADVERTISING (OWNER / SUPER_ADMIN ONLY) ────────────────────────
router.post('/advertising/orders', allow('owner'), ah(async (req, res) => {
  const b = req.body || {};
  if (!String(b.customer_name || '').trim() || !String(b.location_address || '').trim()) {
    throw bad('Nama pelanggan dan alamat pemasangan wajib diisi.', 400);
  }
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw bad('Minimal 1 item pekerjaan harus diisi.', 400);

  const countRes = await query('SELECT COUNT(*) AS total FROM advertising_orders');
  const seqNum = Number(countRes[0]?.total || 0) + 1;
  const ts = nowTimestamp();
  const id = uid('adv');
  const spkNumber = b.spk_number || `SPK-ADV-${String(seqNum).padStart(3, '0')}`;
  const stamp = ts.slice(0, 7).replace('-', '');
  const sjNumber = b.schedule?.sj_number || `SJ-ADV-${stamp}-${String(seqNum).padStart(3, '0')}`;
  const frameProd = Boolean(b.frame_production);
  const source = b.source || 'manual';
  const isRevisual = typeof b.is_revisual === 'boolean' ? b.is_revisual : (source === 'printing' && !frameProd);

  const order = {
    id,
    spk_number: spkNumber,
    source,
    printing_order_id: b.printing_order_id ?? null,
    printing_no_nota: b.printing_no_nota ?? null,
    survey_task_id: b.survey_task_id ?? null,
    customer_id: b.customer_id ?? null,
    customer_name: String(b.customer_name).trim(),
    customer_company: b.customer_company ? String(b.customer_company).trim() : undefined,
    customer_phone: b.customer_phone ? String(b.customer_phone).trim() : '-',
    location_address: String(b.location_address).trim(),
    maps_url: b.maps_url ? String(b.maps_url).trim() : undefined,
    pic_name: b.pic_name ? String(b.pic_name).trim() : String(b.customer_name).trim(),
    pic_phone: b.pic_phone ? String(b.pic_phone).trim() : '-',
    service_type: isRevisual ? 'revisual' : (b.service_type || 'branding_outlet'),
    mode: b.mode || 'single_outlet',
    status: b.status || (isRevisual ? 'revisual_antrean' : frameProd ? 'produksi_rangka' : b.schedule?.install_date ? 'terjadwal' : 'siap_pasang'),
    frame_production: frameProd,
    is_revisual: isRevisual,
    items,
    schedule: {
      install_date: b.schedule?.install_date || undefined,
      install_time: b.schedule?.install_time || undefined,
      team_ids: Array.isArray(b.schedule?.team_ids) ? b.schedule.team_ids : [],
      notes: b.schedule?.notes || undefined,
      sj_number: sjNumber,
    },
    revision_logs: [],
    photos: Array.isArray(b.photos) ? b.photos : [],
    pins: Array.isArray(b.pins) ? b.pins : [],
    survey_notes: b.survey_notes ? String(b.survey_notes).trim() : undefined,
    deadline: b.deadline || undefined,
    repeat_saved: false,
    created_at: ts,
    updated_at: ts,
    completed_at: undefined,
  };

  const payloadJson = JSON.stringify({
    items: order.items,
    schedule: order.schedule,
    revision_logs: order.revision_logs,
    photos: order.photos,
    pins: order.pins,
  });

  await query(
    `INSERT INTO advertising_orders (id,spk_number,source,printing_order_id,printing_no_nota,survey_task_id,customer_id,customer_name,customer_company,customer_phone,location_address,maps_url,pic_name,pic_phone,service_type,mode,status,frame_production,is_revisual,survey_notes,deadline,repeat_saved,payload_json,created_by,completed_at,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      order.id, order.spk_number, order.source, order.printing_order_id, order.printing_no_nota,
      order.survey_task_id, order.customer_id, order.customer_name, order.customer_company ?? null,
      order.customer_phone, order.location_address, order.maps_url ?? null, order.pic_name,
      order.pic_phone, order.service_type, order.mode, order.status, order.frame_production ? 1 : 0,
      order.is_revisual ? 1 : 0, order.survey_notes ?? null, order.deadline ?? null, 0,
      payloadJson, req.user.id, null, order.created_at, order.updated_at,
    ],
  );

  if (order.survey_task_id) {
    const taskRow = await one('SELECT * FROM advertising_tasks WHERE id=?', [order.survey_task_id]);
    if (taskRow) {
      const task = rowToTask(taskRow);
      task.status = 'converted_to_order';
      task.linked_adv_id = order.id;
      task.updated_at = ts;
      await saveTaskRow(task);
    }
  }

  // Notifikasi internal ke tim advertising saja (tidak ada notifikasi langsung ke pelanggan)
  await notify({
    role: 'advertising',
    title: `SPK Advertising baru: ${order.spk_number}`,
    message: `${order.customer_company || order.customer_name} • ${order.location_address}`,
    type: 'info',
    link: `/advertising/${order.id}`,
  });

  await audit(req, 'create_adv_spk', 'advertising_orders', null, `${order.spk_number} (${order.customer_name})`);
  broadcastAdv({ orderId: order.id });
  res.status(201).json({ order });
}));

// ── UPDATE ORDER STATUS ──────────────────────────────────────────────────────
router.patch('/advertising/orders/:id/status', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const nextStatus = String(req.body?.status || '').trim();
  const allowedStatuses = ['survei', 'produksi_rangka', 'siap_pasang', 'terjadwal', 'pasang', 'revisual_antrean', 'selesai'];
  if (!allowedStatuses.includes(nextStatus)) throw bad('Status SPK tidak valid.', 400);

  if (nextStatus === 'selesai') validateCompletionDocs(order);

  const ts = nowTimestamp();
  order.status = nextStatus;
  if (nextStatus === 'selesai') order.completed_at = order.completed_at || ts;
  order.updated_at = ts;
  await saveOrderRow(order);

  if (nextStatus === 'selesai') {
    // Internal notification ke Owner saja — BUKAN langsung ke pelanggan
    await notifyRoles(['owner', 'super_admin'], {
      title: `SPK ${order.spk_number} selesai di lapangan`,
      message: `Tim ${req.user.name} telah menyelesaikan pekerjaan di ${order.customer_company || order.customer_name}. Silakan hubungi pelanggan bila perlu.`,
      type: 'info',
      link: `/advertising/${order.id}`,
    });
  }

  await audit(req, 'update_adv_status', 'advertising_orders', null, `${order.spk_number} -> ${nextStatus}`);
  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── COMPLETE ORDER ───────────────────────────────────────────────────────────
router.post('/advertising/orders/:id/complete', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  validateCompletionDocs(order);

  const ts = nowTimestamp();
  const note = String(req.body?.note || '').trim();
  order.status = 'selesai';
  order.completed_at = ts;
  order.updated_at = ts;
  if (note) {
    order.survey_notes = `${order.survey_notes ? `${order.survey_notes}\n` : ''}[Selesai] ${note}`;
  }
  await saveOrderRow(order);

  // Notifikasi internal ke Owner & Super Admin saja — TIDAK ada WA otomatis ke pelanggan
  await notifyRoles(['owner', 'super_admin'], {
    title: `Pemasangan ${order.spk_number} selesai`,
    message: `${order.customer_company || order.customer_name} diselesaikan oleh ${req.user.name}. Dokumentasi siap ditinjau Owner.`,
    type: 'info',
    link: `/advertising/${order.id}`,
  });

  await audit(req, 'complete_adv_spk', 'advertising_orders', null, `${order.spk_number} selesai`);
  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── UPDATE SCHEDULE (OWNER ONLY) ─────────────────────────────────────────────
router.patch('/advertising/orders/:id/schedule', allow('owner'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const nextSchedule = { ...order.schedule, ...(req.body || {}) };
  const shouldMove = Boolean(nextSchedule.install_date) &&
    ['siap_pasang', 'produksi_rangka', 'survei', 'revisual_antrean'].includes(order.status);

  order.schedule = nextSchedule;
  if (shouldMove) order.status = 'terjadwal';
  order.updated_at = nowTimestamp();
  await saveOrderRow(order);

  await notify({
    role: 'advertising',
    title: `Jadwal pasang diperbarui: ${order.spk_number}`,
    message: `${order.customer_company || order.customer_name} dijadwalkan ${nextSchedule.install_date || '-'} ${nextSchedule.install_time || ''}`.trim(),
    type: 'info',
    link: `/advertising/${order.id}`,
  });

  await audit(req, 'update_adv_schedule', 'advertising_orders', null, `${order.spk_number} jadwal=${nextSchedule.install_date || '-'}`);
  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── UPDATE SURVEY / LOCATION / GPS ───────────────────────────────────────────
router.patch('/advertising/orders/:id/survey', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const b = req.body || {};

  // Pegawai advertising hanya update koordinat GPS & catatan survei lapangan;
  // Owner dapat mengedit detail lokasi & PIC penuh.
  if (b.maps_url !== undefined) order.maps_url = b.maps_url ? String(b.maps_url).trim() : undefined;
  if (b.survey_notes !== undefined) order.survey_notes = b.survey_notes ? String(b.survey_notes).trim() : undefined;
  if (['owner', 'super_admin'].includes(req.user.role)) {
    if (b.location_address !== undefined) order.location_address = String(b.location_address).trim() || order.location_address;
    if (b.pic_name !== undefined) order.pic_name = String(b.pic_name).trim();
    if (b.pic_phone !== undefined) order.pic_phone = String(b.pic_phone).trim();
  }
  order.updated_at = nowTimestamp();
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── REVISE ITEM SIZE (OWNER & ADVERTISING FIELD) ─────────────────────────────
router.post('/advertising/orders/:id/revisions', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const { itemId, newWidthM, newHeightM, reason } = req.body || {};
  const target = (order.items || []).find((it) => it.id === itemId);
  if (!target) throw bad('Item tidak ditemukan.', 404);
  const w = Number(newWidthM);
  const h = Number(newHeightM);
  if (!(w > 0 && h > 0)) throw bad('Ukuran baru harus lebih dari 0.', 400);

  const ts = nowTimestamp();
  const logEntry = {
    id: uid('rev'),
    item_id: itemId,
    item_name: target.name,
    old_width_m: Number(target.width_m),
    old_height_m: Number(target.height_m),
    new_width_m: w,
    new_height_m: h,
    reason: String(reason || '').trim() || 'Penyesuaian ukuran hasil cek lapangan',
    updated_by: req.user.name || 'Tim Lapangan',
    created_at: ts,
  };

  order.items = order.items.map((it) => (
    it.id === itemId
      ? {
          ...it,
          original_width_m: it.original_width_m ?? it.width_m,
          original_height_m: it.original_height_m ?? it.height_m,
          width_m: w,
          height_m: h,
          saved_for_repeat: true,
        }
      : it
  ));
  order.repeat_saved = true;
  order.revision_logs = [...(order.revision_logs || []), logEntry];
  order.updated_at = ts;
  await saveOrderRow(order);

  if (req.user.role === 'advertising') {
    await notifyRoles(['owner', 'super_admin'], {
      title: `Revisi ukuran lapangan: ${order.spk_number}`,
      message: `${target.name} diubah dari ${logEntry.old_width_m}x${logEntry.old_height_m}m ke ${w}x${h}m oleh ${req.user.name}.`,
      type: 'warning',
      link: `/advertising/${order.id}`,
    });
  }

  await audit(req, 'revise_adv_size', 'advertising_orders', null, `${order.spk_number} ${target.name} -> ${w}x${h}`);
  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── ITEMS CRUD (OWNER ONLY) ──────────────────────────────────────────────────
router.post('/advertising/orders/:id/items', allow('owner'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const b = req.body || {};
  if (!String(b.name || '').trim() || !(Number(b.width_m) > 0) || !(Number(b.height_m) > 0)) {
    throw bad('Nama item dan ukuran valid wajib diisi.', 400);
  }
  const newItem = {
    id: uid('item'),
    name: String(b.name).trim(),
    width_m: Number(b.width_m),
    height_m: Number(b.height_m),
    qty: Math.max(1, Number(b.qty || 1)),
    frame_production: Boolean(b.frame_production),
    material: b.material ? String(b.material).trim() : undefined,
    notes: b.notes ? String(b.notes).trim() : undefined,
  };
  order.items = [...(order.items || []), newItem];
  order.updated_at = nowTimestamp();
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.status(201).json({ order, item: newItem });
}));

router.delete('/advertising/orders/:id/items/:itemId', allow('owner'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  order.items = (order.items || []).filter((it) => it.id !== req.params.itemId);
  order.updated_at = nowTimestamp();
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

// ── PHOTOS & PINS ────────────────────────────────────────────────────────────
router.post('/advertising/orders/:id/photos', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const incoming = Array.isArray(req.body?.photos) ? req.body.photos : [req.body];
  const valid = incoming.filter((p) => p && p.data_url && p.kind);
  if (!valid.length) throw bad('Foto tidak valid.', 400);

  const ts = nowTimestamp();
  const entries = valid.map((p) => ({
    id: uid('ph'),
    kind: p.kind,
    pin_id: p.pin_id || undefined,
    pin_label: p.pin_label || undefined,
    item_id: p.item_id || undefined,
    item_label: p.item_label || undefined,
    data_url: p.data_url,
    caption: p.caption || undefined,
    uploaded_by: p.uploaded_by || req.user.name || 'Tim Lapangan',
    created_at: ts,
  }));
  order.photos = [...(order.photos || []), ...entries];
  order.updated_at = ts;
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.status(201).json({ order, photos: entries });
}));

router.delete('/advertising/orders/:id/photos/:photoId', allow('owner'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  order.photos = (order.photos || []).filter((p) => p.id !== req.params.photoId);
  order.updated_at = nowTimestamp();
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.json({ order });
}));

router.post('/advertising/orders/:id/pins', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_orders WHERE id=?', [req.params.id]);
  if (!row) throw bad('SPK Advertising tidak ditemukan.', 404);
  const order = rowToOrder(row);
  const b = req.body || {};
  if (!String(b.label || '').trim()) throw bad('Nama titik wajib diisi.', 400);

  const ts = nowTimestamp();
  const pin = {
    id: uid('pin'),
    label: String(b.label).trim(),
    address: b.address ? String(b.address).trim() : undefined,
    maps_url: b.maps_url ? String(b.maps_url).trim() : undefined,
    notes: b.notes ? String(b.notes).trim() : undefined,
    created_at: ts,
  };
  order.pins = [...(order.pins || []), pin];
  order.updated_at = ts;
  await saveOrderRow(order);

  broadcastAdv({ orderId: order.id });
  res.status(201).json({ order, pin });
}));

// ── TASKS & SURVEYS ──────────────────────────────────────────────────────────
router.post('/advertising/tasks', allow('owner'), ah(async (req, res) => {
  const b = req.body || {};
  if (!String(b.title || '').trim() || !String(b.customer_name || '').trim() || !String(b.location_address || '').trim()) {
    throw bad('Judul tugas, nama pelanggan, dan alamat lokasi wajib diisi.', 400);
  }
  const countRes = await query('SELECT COUNT(*) AS total FROM advertising_tasks');
  const seqNum = Number(countRes[0]?.total || 0) + 1;
  const ts = nowTimestamp();
  const type = b.type || 'survei';
  const prefix = type === 'survei' ? 'SRV' : 'TSK';
  const stamp = ts.slice(0, 7).replace('-', '');
  const id = uid('task');
  const code = b.code || `${prefix}-${stamp}-${String(seqNum).padStart(3, '0')}`;

  const task = {
    id,
    code,
    type,
    status: b.status || (type === 'survei' ? 'pending_survey' : 'in_progress'),
    title: String(b.title).trim(),
    customer_id: b.customer_id ?? null,
    customer_name: String(b.customer_name).trim(),
    customer_company: b.customer_company ? String(b.customer_company).trim() : undefined,
    customer_phone: b.customer_phone ? String(b.customer_phone).trim() : '-',
    location_address: String(b.location_address).trim(),
    maps_url: b.maps_url ? String(b.maps_url).trim() : undefined,
    pic_name: b.pic_name ? String(b.pic_name).trim() : String(b.customer_name).trim(),
    pic_phone: b.pic_phone ? String(b.pic_phone).trim() : '-',
    assigned_staff_id: b.assigned_staff_id || '',
    scheduled_date: b.scheduled_date || ts.slice(0, 10),
    notes: b.notes ? String(b.notes).trim() : undefined,
    survey_notes: b.survey_notes ? String(b.survey_notes).trim() : undefined,
    measured_items: Array.isArray(b.measured_items) ? b.measured_items : [],
    photos: Array.isArray(b.photos) ? b.photos : [],
    sketches: Array.isArray(b.sketches) ? b.sketches : [],
    linked_adv_id: b.linked_adv_id ?? null,
    linked_printing_order_id: b.linked_printing_order_id ?? null,
    created_by: req.user.name || 'Owner Reffo',
    created_at: ts,
    updated_at: ts,
  };

  const payloadJson = JSON.stringify({
    measured_items: task.measured_items,
    photos: task.photos,
    sketches: task.sketches,
  });

  await query(
    `INSERT INTO advertising_tasks (id,code,type,status,title,customer_id,customer_name,customer_company,customer_phone,location_address,maps_url,pic_name,pic_phone,assigned_staff_id,scheduled_date,notes,survey_notes,linked_adv_id,linked_printing_order_id,created_by,payload_json,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      task.id, task.code, task.type, task.status, task.title, task.customer_id, task.customer_name,
      task.customer_company ?? null, task.customer_phone, task.location_address, task.maps_url ?? null,
      task.pic_name, task.pic_phone, task.assigned_staff_id, task.scheduled_date,
      task.notes ?? null, task.survey_notes ?? null, task.linked_adv_id, task.linked_printing_order_id,
      task.created_by, payloadJson, task.created_at, task.updated_at,
    ],
  );

  // Notifikasi internal ke tim advertising saja (TIDAK mengirim ke pelanggan)
  const targetUserId = String(task.assigned_staff_id).startsWith('user-')
    ? Number(String(task.assigned_staff_id).replace('user-', '')) || null
    : null;
  await notify({
    role: 'advertising',
    userId: targetUserId,
    title: `Tugas ${type === 'survei' ? 'Survei' : 'Lapangan'} baru: ${task.code}`,
    message: `${task.title} • ${task.customer_company || task.customer_name} (${task.scheduled_date})`,
    type: 'info',
    link: '/advertising/tasks',
  });

  await audit(req, 'create_adv_task', 'advertising_tasks', null, `${task.code} - ${task.title}`);
  broadcastAdv({ taskId: task.id });
  res.status(201).json({ task });
}));

router.patch('/advertising/tasks/:id', allow('owner', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_tasks WHERE id=?', [req.params.id]);
  if (!row) throw bad('Tugas Advertising tidak ditemukan.', 404);
  const task = rowToTask(row);
  const b = req.body || {};
  const isOwner = ['owner', 'super_admin'].includes(req.user.role);

  if (!isOwner && b.status === 'converted_to_order') {
    throw bad('Hanya Owner yang dapat mengonversi survei ke order cetak / SPK.', 403);
  }

  const prevStatus = task.status;
  if (b.status !== undefined) task.status = b.status;
  if (b.maps_url !== undefined) task.maps_url = b.maps_url ? String(b.maps_url).trim() : undefined;
  if (b.survey_notes !== undefined) task.survey_notes = b.survey_notes ? String(b.survey_notes).trim() : undefined;
  if (Array.isArray(b.measured_items)) task.measured_items = b.measured_items;
  if (Array.isArray(b.photos)) task.photos = b.photos;
  if (Array.isArray(b.sketches)) task.sketches = b.sketches;

  if (isOwner) {
    if (b.type !== undefined) task.type = b.type;
    if (b.title !== undefined) task.title = String(b.title).trim() || task.title;
    if (b.customer_name !== undefined) task.customer_name = String(b.customer_name).trim() || task.customer_name;
    if (b.customer_company !== undefined) task.customer_company = b.customer_company ? String(b.customer_company).trim() : undefined;
    if (b.customer_phone !== undefined) task.customer_phone = String(b.customer_phone).trim();
    if (b.location_address !== undefined) task.location_address = String(b.location_address).trim() || task.location_address;
    if (b.pic_name !== undefined) task.pic_name = String(b.pic_name).trim();
    if (b.pic_phone !== undefined) task.pic_phone = String(b.pic_phone).trim();
    if (b.assigned_staff_id !== undefined) task.assigned_staff_id = b.assigned_staff_id;
    if (b.scheduled_date !== undefined) task.scheduled_date = b.scheduled_date;
    if (b.notes !== undefined) task.notes = b.notes ? String(b.notes).trim() : undefined;
    if (b.linked_adv_id !== undefined) task.linked_adv_id = b.linked_adv_id || null;
    if (b.linked_printing_order_id !== undefined) task.linked_printing_order_id = b.linked_printing_order_id || null;
  }

  task.updated_at = nowTimestamp();
  await saveTaskRow(task);

  // Ketika surveyor kirim hasil ke Owner, kirim notifikasi internal ke Owner & Super Admin saja (NO customer notification)
  if (task.status === 'submitted_to_owner' && prevStatus !== 'submitted_to_owner') {
    await notifyRoles(['owner', 'super_admin'], {
      title: `Hasil survei masuk: ${task.code}`,
      message: `${req.user.name} mengirim ${(task.measured_items || []).length} ukuran media dari ${task.customer_company || task.customer_name}. Siap dibuatkan Order Cetak / SPK.`,
      type: 'info',
      link: '/advertising/tasks',
    });
  }

  broadcastAdv({ taskId: task.id });
  res.json({ task });
}));

router.patch('/advertising/tasks/:id/status', allow('owner', 'admin', 'advertising'), ah(async (req, res) => {
  const row = await one('SELECT * FROM advertising_tasks WHERE id=?', [req.params.id]);
  if (!row) throw bad('Tugas Advertising tidak ditemukan.', 404);
  const task = rowToTask(row);
  const nextStatus = String(req.body?.status || '').trim();
  const allowed = ['pending_survey', 'in_progress', 'submitted_to_owner', 'converted_to_order', 'completed'];
  if (!allowed.includes(nextStatus)) throw bad('Status tugas tidak valid.', 400);

  if (req.user.role === 'advertising' && nextStatus === 'converted_to_order') {
    throw bad('Hanya Owner/Admin yang dapat mengonversi hasil survei ke order.', 403);
  }

  const prevStatus = task.status;
  task.status = nextStatus;
  if (req.body?.linked_printing_order_id) task.linked_printing_order_id = Number(req.body.linked_printing_order_id);
  if (req.body?.linked_adv_id) task.linked_adv_id = String(req.body.linked_adv_id);
  task.updated_at = nowTimestamp();
  await saveTaskRow(task);

  if (nextStatus === 'submitted_to_owner' && prevStatus !== 'submitted_to_owner') {
    await notifyRoles(['owner', 'super_admin'], {
      title: `Hasil survei masuk: ${task.code}`,
      message: `${req.user.name} menyelesaikan survei ${task.customer_company || task.customer_name}.`,
      type: 'info',
      link: '/advertising/tasks',
    });
  }

  broadcastAdv({ taskId: task.id });
  res.json({ task });
}));

router.delete('/advertising/tasks/:id', allow('owner'), ah(async (req, res) => {
  const row = await one('SELECT id, code FROM advertising_tasks WHERE id=?', [req.params.id]);
  if (!row) throw bad('Tugas Advertising tidak ditemukan.', 404);
  await query('DELETE FROM advertising_tasks WHERE id=?', [req.params.id]);
  await audit(req, 'delete_adv_task', 'advertising_tasks', null, row.code);
  broadcastAdv({ taskId: req.params.id });
  res.json({ ok: true });
}));

// ── RESET DEMO DATA (SUPER ADMIN ONLY) ───────────────────────────────────────
router.post('/advertising/reset-demo', allow('super_admin'), ah(async (_req, res) => {
  await query('DELETE FROM advertising_orders');
  await query('DELETE FROM advertising_tasks');
  await seedAdvertisingTables();
  broadcastAdv();
  res.json({ ok: true });
}));

export default router;
