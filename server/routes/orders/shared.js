import { query, one } from '../../db.js';
import { sanitizeForRole } from '../../helpers.js';

export const bad = (message, status = 400) => Object.assign(new Error(message), { status });
export const DESIGN_STATUSES = ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'];
export const PRE_PRODUCTION = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak'];

export const sanitizeFilePart = (value, fallback = 'File') => {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
};

export const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

export const dateOnly = (value) => {
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};

export function stripFinance(order) {
  for (const field of ['subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status']) delete order[field];
  delete order.nota_token;
  delete order.verify_token;
  delete order.payments;
  delete order.qrcodes;
  delete order.links;
  delete order.can_download_nota;
  return order;
}

export function sanitizePickupOrder(order, role) {
  if (!order) return null;
  if (['admin', 'super_admin'].includes(role)) return order;
  const clean = sanitizeForRole(order, role);
  delete clean.customer_phone;
  delete clean.customer_email;
  delete clean.customer_address;
  delete clean.customer_token;
  delete clean.customer_category;
  delete clean.pickup_phone;
  delete clean.approval_token;
  return clean;
}

export async function listOrders(req) {
  const where = [];
  const params = [];
  if (req.user.role === 'operator_cetak') {
    where.push("o.status <> 'dibatalkan'");
    where.push("EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.file_print IS NOT NULL AND i.file_print <> '' AND i.status IN ('siap_cetak','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','selesai'))");
  }
  const status = String(req.query.status || '').trim();
  if (status === 'active') where.push("o.status NOT IN ('selesai','dibatalkan')");
  else if (status && status !== 'all') {
    const list = status.split(',').map((s) => s.trim()).filter(Boolean);
    where.push(`o.status IN (${list.map(() => '?').join(',')})`);
    params.push(...list);
  }
  if (req.query.payment_status) {
    where.push('o.payment_status=?');
    params.push(req.query.payment_status);
  }
  if (req.query.customer_id) {
    where.push('o.customer_id=?');
    params.push(Number(req.query.customer_id));
  }
  if (req.query.overdue === '1') {
    where.push("o.deadline IS NOT NULL AND o.deadline < CURDATE() AND o.status<>'selesai' AND o.status<>'dibatalkan'");
  }
  if (req.query.from) {
    where.push('DATE(o.created_at) >= ?');
    params.push(req.query.from);
  }
  if (req.query.to) {
    where.push('DATE(o.created_at) <= ?');
    params.push(req.query.to);
  }
  if (req.query.q) {
    const q = `%${String(req.query.q).trim()}%`;
    where.push('(o.no_nota LIKE ? OR c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)');
    params.push(q, q, q, q);
  }
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || 50), 10) || 50));
  const page = Math.max(1, parseInt(String(req.query.page || 1), 10) || 1);
  const offset = (page - 1) * limit;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [orders, total] = await Promise.all([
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
  ]);
  for (const order of orders) {
    order.item_statuses = order.item_statuses ? String(order.item_statuses).split(',') : [];
    order.remaining = Math.max(0, Number(order.total) - Number(order.paid));
    order.can_edit = PRE_PRODUCTION.includes(order.status);
    if (!['admin', 'owner', 'super_admin'].includes(req.user.role)) stripFinance(order);
  }
  return { orders, total: Number(total.total), page, limit };
}
