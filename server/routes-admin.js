import { Router } from 'express';
import { query, one } from './db.js';
import { auth, allow, ah, todayStr, round2 } from './core.js';
import { getSettings, getOrderDetail, audit, notify, notifyRoles } from './helpers.js';
import { broadcastScoped } from './realtime.js';

const router = Router();
const ASSIGN_ROLE = { designer_id: 'desainer', operator_id: 'operator_cetak', finisher_id: 'finishing' };
const ACTIVE_ORDER_SQL = "o.status NOT IN ('selesai','dibatalkan')";

// Pusat Kendali Admin — ringkasan pekerjaan harian yang butuh perhatian.
router.get('/admin/command-center', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const settings = await getSettings();
  const lowStockLimit = Number(settings.low_stock_m || 5);
  const today = todayStr();
  const [
    overdueRows, dueSoonRows, waitingAccRows, unpaidRows, unpaidTotalRow, readyPickupRows,
    lowStockRows, openSessions, outsideTodayRows, belumAbsenRow, waPendingRow, waFailedRows,
    payrollPendingRow, recentOrders,
  ] = await Promise.all([
    query(
      `SELECT o.id,o.no_nota,o.deadline,o.status,o.priority,c.name AS customer_name,DATEDIFF(CURDATE(),o.deadline) AS days_late
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.deadline IS NOT NULL AND o.deadline < CURDATE() AND ${ACTIVE_ORDER_SQL}
       ORDER BY o.priority='express' DESC, o.deadline ASC LIMIT 8`,
    ),
    query(
      `SELECT o.id,o.no_nota,o.deadline,o.status,c.name AS customer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.deadline IS NOT NULL AND o.deadline >= CURDATE() AND o.deadline <= DATE_ADD(CURDATE(), INTERVAL 2 DAY) AND ${ACTIVE_ORDER_SQL}
       ORDER BY o.deadline ASC LIMIT 8`,
    ),
    query(
      `SELECT o.id,o.no_nota,o.updated_at,c.name AS customer_name,u.name AS designer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.designer_id
       WHERE o.status='menunggu_acc' ORDER BY o.updated_at ASC LIMIT 8`,
    ),
    query(
      `SELECT o.id,o.no_nota,o.total,o.paid,(o.total-o.paid) AS remaining,o.due_date,o.deadline,o.payment_status,o.status,c.name AS customer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.payment_status<>'lunas' AND ${ACTIVE_ORDER_SQL}
       ORDER BY (o.due_date IS NULL), o.due_date ASC, remaining DESC LIMIT 8`,
    ),
    one("SELECT COALESCE(SUM(total-paid),0) AS total, COUNT(*) AS count FROM orders WHERE payment_status<>'lunas' AND status<>'dibatalkan'"),
    query(
      `SELECT o.id,o.no_nota,o.total,o.paid,c.name AS customer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.status='siap_diambil' ORDER BY o.updated_at ASC LIMIT 8`,
    ),
    query(
      'SELECT id,name,code,remaining_length_m FROM materials WHERE active=1 AND remaining_length_m<=? ORDER BY remaining_length_m ASC LIMIT 8',
      [lowStockLimit],
    ),
    query(
      `SELECT s.id,s.user_id,s.check_in_at,u.name AS user_name,u.role,
              TIMESTAMPDIFF(MINUTE, s.check_in_at, NOW()) AS open_minutes,
              DATEDIFF(CURDATE(), DATE(s.check_in_at)) AS day_offset
       FROM attendance_sessions s JOIN users u ON u.id=s.user_id
       WHERE s.check_out_at IS NULL ORDER BY s.check_in_at ASC`,
    ),
    query(
      `SELECT a.id,a.user_id,a.location_status,a.distance_m,a.note,a.date,u.name AS user_name
       FROM attendance a JOIN users u ON u.id=a.user_id
       WHERE a.date=? AND (a.location_status='luar_radius' OR a.check_in_location_status='luar_radius')`,
      [today],
    ).catch(async () => query(
      `SELECT a.id,a.user_id,a.location_status,a.distance_m,a.note,a.date,u.name AS user_name
       FROM attendance a JOIN users u ON u.id=a.user_id
       WHERE a.date=? AND a.location_status='luar_radius'`,
      [today],
    )),
    one(
      `SELECT COUNT(*) AS total FROM users u
       WHERE u.active=1 AND u.role IN ('admin','operator_cetak','desainer','finishing','advertising')
         AND NOT EXISTS (SELECT 1 FROM attendance_sessions s WHERE s.user_id=u.id AND s.check_in_at >= CURDATE())`,
    ),
    one("SELECT COUNT(*) AS total FROM wa_messages WHERE status='pending'"),
    query(
      `SELECT w.id,w.phone,w.template,w.error_message,w.created_at,o.no_nota,c.name AS customer_name
       FROM wa_messages w LEFT JOIN orders o ON o.id=w.order_id LEFT JOIN customers c ON c.id=w.customer_id
       WHERE w.status='gagal' ORDER BY w.created_at DESC LIMIT 5`,
    ),
    one("SELECT COUNT(*) AS total, COALESCE(SUM(total),0) AS nominal FROM payrolls WHERE status='diajukan'"),
    query(
      `SELECT o.id,o.no_nota,o.status,o.payment_status,o.total,o.created_at,c.name AS customer_name
       FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.created_at DESC, o.id DESC LIMIT 6`,
    ),
  ]);

  // Filter luar radius hari ini berdasarkan sesi (lebih akurat daripada baris rekap lama).
  const outsideRadiusSessions = await query(
    `SELECT s.id,s.user_id,s.check_in_at,s.check_out_at,s.check_in_location_status,s.check_in_distance_m,s.check_in_note,u.name AS user_name
     FROM attendance_sessions s JOIN users u ON u.id=s.user_id
     WHERE (s.check_in_location_status='luar_radius' OR s.check_out_location_status='luar_radius')
       AND s.check_in_at < ? AND (s.check_out_at IS NULL OR s.check_out_at >= ?)
     ORDER BY s.check_in_at DESC LIMIT 8`,
    [`${today} 23:59:59`, `${today} 00:00:00`],
  ).catch(() => []);

  res.json({
    generated_at: new Date().toISOString(),
    today,
    counts: {
      overdue: overdueRows.length,
      due_soon: dueSoonRows.length,
      waiting_acc: waitingAccRows.length,
      ready_pickup: readyPickupRows.length,
      unpaid: Number(unpaidTotalRow?.count || 0),
      unpaid_total: round2(unpaidTotalRow?.total || 0),
      low_stock: lowStockRows.length,
      open_sessions: openSessions.length,
      outside_radius: outsideRadiusSessions.length,
      belum_absen: Number(belumAbsenRow?.total || 0),
      wa_pending: Number(waPendingRow?.total || 0),
      wa_failed: waFailedRows.length,
      payroll_pending: Number(payrollPendingRow?.total || 0),
      payroll_pending_nominal: round2(payrollPendingRow?.nominal || 0),
    },
    overdue_orders: overdueRows.map((r) => ({ ...r, days_late: Number(r.days_late) })),
    due_soon_orders: dueSoonRows,
    waiting_acc_orders: waitingAccRows,
    unpaid_orders: unpaidRows.map((r) => ({ ...r, remaining: round2(r.remaining) })),
    ready_pickup_orders: readyPickupRows,
    low_stock_materials: lowStockRows,
    open_sessions: openSessions,
    outside_radius_today: outsideRadiusSessions.length ? outsideRadiusSessions : outsideTodayRows,
    wa_failed_messages: waFailedRows,
    recent_orders: recentOrders,
  });
}));

// Daftar penugasan & beban kerja produksi.
router.get('/production/assignments', auth, allow('admin', 'owner', 'desainer', 'operator_cetak', 'finishing'), ah(async (_req, res) => {
  const orders = await query(
    `SELECT o.id,o.no_nota,o.status,o.design_status,o.priority,o.deadline,o.due_date,o.created_at,o.updated_at,
            o.designer_id,o.operator_id,o.finisher_id,
            c.name AS customer_name,c.company AS customer_company,
            d.name AS designer_name, op.name AS operator_name, f.name AS finisher_name,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count
     FROM orders o JOIN customers c ON c.id=o.customer_id
     LEFT JOIN users d ON d.id=o.designer_id
     LEFT JOIN users op ON op.id=o.operator_id
     LEFT JOIN users f ON f.id=o.finisher_id
     WHERE ${ACTIVE_ORDER_SQL}
     ORDER BY o.priority='express' DESC, (o.deadline IS NULL), o.deadline ASC, o.created_at ASC`,
  );
  const staff = await query(
    "SELECT id,name,role FROM users WHERE active=1 AND role IN ('desainer','operator_cetak','finishing') ORDER BY FIELD(role,'desainer','operator_cetak','finishing'), name",
  );
  const workload = { desainer: {}, operator_cetak: {}, finishing: {} };
  const bump = (role, id) => {
    if (!id) return;
    workload[role][id] = (workload[role][id] || 0) + 1;
  };
  for (const order of orders) {
    bump('desainer', order.designer_id);
    bump('operator_cetak', order.operator_id);
    bump('finishing', order.finisher_id);
  }
  res.json({ orders, staff, workload });
}));

// Update penugasan produksi, prioritas, dan janji selesai order.
router.put('/orders/:id/assignment', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const order = await one('SELECT * FROM orders WHERE id=?', [id]);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan.' });
  const b = req.body || {};
  const updates = {};
  const assignments = {};

  for (const [field, role] of Object.entries(ASSIGN_ROLE)) {
    if (b[field] === undefined) continue;
    if (b[field] === null || b[field] === '' || b[field] === 0) {
      updates[field] = null;
      assignments[field] = null;
      continue;
    }
    const userId = Number(b[field]);
    const staff = await one('SELECT id,name,role FROM users WHERE id=? AND active=1', [userId]);
    if (!staff) return res.status(400).json({ error: `Karyawan untuk ${field} tidak ditemukan.` });
    if (staff.role !== role) return res.status(400).json({ error: `Karyawan ${staff.name} bukan role ${role}.` });
    updates[field] = userId;
    assignments[field] = staff;
  }
  if (b.priority !== undefined) {
    if (!['normal', 'express'].includes(b.priority)) return res.status(400).json({ error: 'Prioritas harus normal atau express.' });
    updates.priority = b.priority;
  }
  for (const field of ['deadline', 'due_date']) {
    if (b[field] === undefined) continue;
    if (b[field] === null || b[field] === '') { updates[field] = null; continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b[field]))) return res.status(400).json({ error: `Format ${field} harus YYYY-MM-DD.` });
    updates[field] = String(b[field]);
  }
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Tidak ada perubahan penugasan.' });

  const sets = Object.keys(updates).map((key) => `${key}=?`).join(', ');
  await query(`UPDATE orders SET ${sets} WHERE id=?`, [...Object.values(updates), id]);
  await query(
    'INSERT INTO timeline (order_id,stage,title,description,actor_id,actor_name) VALUES (?,?,?,?,?,?)',
    [id, 'order', 'Penugasan produksi diperbarui',
      `Prioritas ${updates.priority || order.priority}; desainer ${assignments.designer_id?.name || (updates.designer_id === null ? '-' : order.designer_name || '-')}, operator ${assignments.operator_id?.name || (updates.operator_id === null ? '-' : order.operator_name || '-')}, finishing ${assignments.finisher_id?.name || (updates.finisher_id === null ? '-' : order.finisher_name || '-')}`,
      req.user.id, req.user.name],
  );
  for (const staff of Object.values(assignments)) {
    if (staff?.id) {
      await notify({
        userId: staff.id,
        title: 'Penugasan order',
        message: `Anda ditugaskan pada order ${order.no_nota}.`,
        type: 'info',
        link: `/orders/${id}`,
      });
    }
  }
  await audit(req, 'penugasan_produksi', 'orders', id, `${order.no_nota} - ${Object.keys(updates).join(', ')}`);
  await notifyRoles(['admin'], { title: 'Penugasan diperbarui', message: `Order ${order.no_nota} diperbarui penugasannya.`, type: 'info', link: `/orders/${id}` });
  broadcastScoped({ type: 'order:changed', orderId: id });
  res.json({ ok: true, order: await getOrderDetail(id) });
}));

export default router;
