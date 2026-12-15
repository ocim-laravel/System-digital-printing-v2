import { Router } from 'express';
import { query, one } from './db.js';
import { auth, allow, ah, todayStr, round2, num } from './core.js';
import { getSettings, audit, notifyRoles } from './helpers.js';
import { broadcastScoped } from './realtime.js';
import { streamReceiptPdf } from './receipt.js';

const router = Router();

async function dailySummary(date) {
  const rows = await query(
    `SELECT p.*, o.no_nota, c.name AS customer_name, c.company AS customer_company, u.name AS user_name, vu.name AS voided_by_name
     FROM payments p JOIN orders o ON o.id=p.order_id JOIN customers c ON c.id=o.customer_id
     LEFT JOIN users u ON u.id=p.created_by LEFT JOIN users vu ON vu.id=p.voided_by
     WHERE p.date=? ORDER BY p.id DESC`,
    [date],
  );
  const byMethod = { Tunai: 0, Transfer: 0, QRIS: 0 };
  let gross = 0;
  let voidTotal = 0;
  let activeCount = 0;
  for (const row of rows) {
    const amount = Number(row.amount || 0);
    if (row.status === 'void') { voidTotal += amount; continue; }
    gross += amount;
    activeCount += 1;
    if (Object.prototype.hasOwnProperty.call(byMethod, row.method)) byMethod[row.method] += amount;
  }
  return {
    date,
    gross_total: round2(gross),
    void_total: round2(voidTotal),
    count: activeCount,
    by_method: {
      Tunai: round2(byMethod.Tunai),
      Transfer: round2(byMethod.Transfer),
      QRIS: round2(byMethod.QRIS),
    },
    payments: rows,
  };
}

// Verifikasi bukti pembayaran (transfer/QRIS/tunai) oleh admin/owner.
router.put('/payments/:id/verify', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const payment = await one('SELECT * FROM payments WHERE id=?', [id]);
  if (!payment) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
  if (payment.status === 'void') return res.status(400).json({ error: 'Pembayaran void tidak dapat diverifikasi.' });
  const verified = req.body?.verified !== false;
  await query(
    'UPDATE payments SET verified=?, verified_by=?, verified_at=? WHERE id=?',
    [verified ? 1 : 0, verified ? req.user.id : null, verified ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, id],
  );
  await audit(req, verified ? 'verifikasi_pembayaran' : 'batalkan_verifikasi_pembayaran', 'payments', id, `${payment.amount} (${payment.method})`);
  broadcastScoped({ type: 'payment:changed', orderId: payment.order_id });
  res.json({ ok: true, payment: await one('SELECT * FROM payments WHERE id=?', [id]) });
}));

// Kwitansi pembayaran PDF.
router.get('/payments/:id/receipt.pdf', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const payment = await one(
    `SELECT p.*, o.no_nota, o.total AS order_total, o.paid AS order_paid,
            c.name AS customer_name, c.company AS customer_company, c.phone AS customer_phone, c.address AS customer_address,
            u.name AS cashier_name
     FROM payments p JOIN orders o ON o.id=p.order_id JOIN customers c ON c.id=o.customer_id
     LEFT JOIN users u ON u.id=p.created_by WHERE p.id=?`,
    [Number(req.params.id)],
  );
  if (!payment) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' });
  const settings = await getSettings();
  streamReceiptPdf(payment, settings, res);
}));

// Closing kas harian.
router.get('/cashier/closing', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const raw = String(req.query.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayStr();
  const [closing, summary] = await Promise.all([
    one(
      `SELECT cc.*, u.name AS closed_by_name FROM cash_closings cc
       LEFT JOIN users u ON u.id=cc.closed_by WHERE cc.date=?`,
      [date],
    ),
    dailySummary(date),
  ]);
  res.json({ date, closing: closing || null, summary });
}));

router.post('/cashier/closing', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const b = req.body || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : todayStr();
  const opening = round2(num(b.opening_cash));
  const actual = round2(num(b.actual_cash));
  if (opening < 0 || actual < 0) return res.status(400).json({ error: 'Nominal kas tidak boleh negatif.' });
  const summary = await dailySummary(date);
  const cashIn = summary.by_method.Tunai;
  const nonCash = round2(summary.by_method.Transfer + summary.by_method.QRIS);
  const expected = round2(opening + cashIn);
  const difference = round2(actual - expected);
  await query(
    `INSERT INTO cash_closings (date,opening_cash,cash_in,non_cash,expected_cash,actual_cash,difference,note,closed_by,closed_at)
     VALUES (?,?,?,?,?,?,?,?,?,NOW())
     ON DUPLICATE KEY UPDATE opening_cash=VALUES(opening_cash), cash_in=VALUES(cash_in), non_cash=VALUES(non_cash),
       expected_cash=VALUES(expected_cash), actual_cash=VALUES(actual_cash), difference=VALUES(difference),
       note=VALUES(note), closed_by=VALUES(closed_by), closed_at=NOW()`,
    [date, opening, cashIn, nonCash, expected, actual, difference, String(b.note || '').slice(0, 255) || null, req.user.id],
  );
  await audit(req, 'closing_kas', 'cash_closings', null, `${date} - selisih ${difference}`);
  await notifyRoles(['owner', 'admin'], {
    title: 'Closing kas harian',
    message: `Kas ${date} ditutup. Selisih ${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(difference)}.`,
    type: Math.abs(difference) > 0.001 ? 'warning' : 'info',
    link: '/cashier',
  });
  res.json({
    ok: true,
    date,
    closing: await one(
      `SELECT cc.*, u.name AS closed_by_name FROM cash_closings cc LEFT JOIN users u ON u.id=cc.closed_by WHERE cc.date=?`,
      [date],
    ),
    summary,
  });
}));

// Daftar piutang berjalan (aging sederhana).
router.get('/cashier/piutang', auth, allow('admin', 'owner'), ah(async (_req, res) => {
  const rows = await query(
    `SELECT o.id,o.no_nota,o.status,o.payment_status,o.total,o.paid,(o.total-o.paid) AS remaining,
            o.due_date,o.deadline,o.created_at,c.name AS customer_name,c.company AS customer_company,c.phone AS customer_phone,
            DATEDIFF(CURDATE(), COALESCE(o.due_date, o.deadline)) AS days_overdue
     FROM orders o JOIN customers c ON c.id=o.customer_id
     WHERE o.payment_status<>'lunas' AND o.status<>'dibatalkan'
     ORDER BY (COALESCE(o.due_date,o.deadline) IS NULL), COALESCE(o.due_date,o.deadline) ASC, remaining DESC`,
  );
  const total = rows.reduce((sum, r) => sum + Number(r.remaining || 0), 0);
  const overdue = rows.filter((r) => Number(r.days_overdue) > 0);
  res.json({
    total: round2(total),
    count: rows.length,
    overdue_count: overdue.length,
    overdue_total: round2(overdue.reduce((sum, r) => sum + Number(r.remaining || 0), 0)),
    orders: rows.map((r) => ({ ...r, remaining: round2(r.remaining), days_overdue: Number(r.days_overdue || 0) })),
  });
}));

export default router;
