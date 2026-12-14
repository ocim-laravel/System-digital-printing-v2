import PDFDocument from 'pdfkit';
import { query, one } from './db.js';
import { round2, todayStr, ROLE_LABEL } from './core.js';
import { rp } from './helpers.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── Paket K: pengelompokan transaksi per pelanggan ─────────────────────────
export function groupTransactionsByCustomer(ordersDetail = [], itemsByOrder = new Map()) {
  const groups = new Map();
  for (const order of ordersDetail) {
    const key = order.customer_id
      ? `id:${order.customer_id}`
      : `nm:${order.customer_company || ''}|${order.customer_name || ''}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        customer_id: order.customer_id || null,
        company: order.customer_company || '',
        name: order.customer_name || '',
        label: [order.customer_company, order.customer_name].filter(Boolean).join(' — ') || 'Tanpa nama',
        orders: [],
        totals: { orders: 0, total: 0, paid: 0, remaining: 0, hpp: 0, gross_profit: 0 },
      };
      groups.set(key, group);
    }
    const items = (itemsByOrder.get(Number(order.id)) || []).slice().sort((a, b) => Number(a.id) - Number(b.id));
    group.orders.push({ ...order, items });
    group.totals.orders += 1;
    group.totals.total += Number(order.total || 0);
    group.totals.paid += Number(order.paid || 0);
    group.totals.remaining += Number(order.remaining || 0);
    group.totals.hpp += Number(order.hpp || 0);
    group.totals.gross_profit += Number(order.gross_profit || 0);
  }

  const transactions = [...groups.values()]
    .map((group) => ({
      ...group,
      orders: group.orders.sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)) || Number(a.id) - Number(b.id)),
      totals: {
        orders: group.totals.orders,
        total: round2(group.totals.total),
        paid: round2(group.totals.paid),
        remaining: round2(group.totals.remaining),
        hpp: round2(group.totals.hpp),
        gross_profit: round2(group.totals.gross_profit),
      },
    }))
    .sort((a, b) => a.company.localeCompare(b.company, 'id')
      || a.name.localeCompare(b.name, 'id')
      || String(a.key).localeCompare(String(b.key)));

  const rekap = transactions.map((group) => ({
    customer_id: group.customer_id,
    label: group.label,
    orders: group.totals.orders,
    total: group.totals.total,
    paid: group.totals.paid,
    remaining: group.totals.remaining,
    hpp: group.totals.hpp,
    gross_profit: group.totals.gross_profit,
  }));

  return { transactions, rekap };
}

// ── Filter pelanggan (paket J) ─────────────────────────────────────────────
export function normalizeFilter(raw = {}) {
  const id = Number(raw.customer_id ?? raw.customerId);
  const query = String(raw.q ?? raw.query ?? '').trim().slice(0, 80);
  return {
    customerId: Number.isFinite(id) && id > 0 ? Math.trunc(id) : null,
    query,
  };
}

// Fragmen WHERE untuk tabel orders (alias default "o").
export function orderFilterSql(filter = {}, alias = 'o') {
  if (filter.customerId) return { sql: ' AND ' + alias + '.customer_id = ?', params: [filter.customerId] };
  if (filter.query) {
    const like = '%' + filter.query + '%';
    return {
      sql: ' AND ' + alias + '.customer_id IN (SELECT id FROM customers WHERE name LIKE ? OR company LIKE ? OR phone LIKE ?)',
      params: [like, like, like],
    };
  }
  return { sql: '', params: [] };
}

// Fragmen WHERE untuk tabel payments (alias default "p"), lewat order terkait.
export function paymentFilterSql(filter = {}, alias = 'p') {
  if (filter.customerId) {
    return { sql: ' AND ' + alias + '.order_id IN (SELECT id FROM orders WHERE customer_id = ?)', params: [filter.customerId] };
  }
  if (filter.query) {
    const like = '%' + filter.query + '%';
    return {
      sql: ' AND ' + alias + '.order_id IN (SELECT o.id FROM orders o JOIN customers c ON c.id=o.customer_id'
        + ' WHERE c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)',
      params: [like, like, like],
    };
  }
  return { sql: '', params: [] };
}

// Fragmen untuk print_runs / print_group_items lewat grup → item → order.
export function groupFilterSql(filter = {}, alias = 'r') {
  if (!filter.customerId && !filter.query) return { sql: '', params: [] };
  const inner = filter.customerId
    ? { sql: 'o.customer_id = ?', params: [filter.customerId] }
    : { sql: '(c.name LIKE ? OR c.company LIKE ? OR c.phone LIKE ?)', params: ['%' + filter.query + '%', '%' + filter.query + '%', '%' + filter.query + '%'] };
  return {
    sql: ' AND ' + alias + '.group_id IN (SELECT gi.group_id FROM print_group_items gi'
      + ' JOIN order_items i ON i.id = gi.order_item_id JOIN orders o ON o.id = i.order_id'
      + ' JOIN customers c ON c.id = o.customer_id WHERE ' + inner.sql + ')',
    params: inner.params,
  };
}

export function normalizeReportRange(rawFrom, rawTo) {
  const now = new Date();
  const defaultFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const defaultTo = todayStr();
  let from = DATE_RE.test(String(rawFrom || '').trim()) ? String(rawFrom).trim() : defaultFrom;
  let to = DATE_RE.test(String(rawTo || '').trim()) ? String(rawTo).trim() : defaultTo;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  return { from, to };
}

export async function buildReportSummary(rawFrom, rawTo, rawFilter = {}) {
  const { from, to } = normalizeReportRange(rawFrom, rawTo);
  const filter = normalizeFilter(rawFilter);
  const oF = orderFilterSql(filter);
  const pF = paymentFilterSql(filter);
  const gF = groupFilterSql(filter);
  const [
    revenue, sales, orderCount, completedCount, outstanding, avgOrder,
    byDay, byMethod, topProducts, designers, operators, finishers,
    pipeline, attendance,
    ordersRows, itemRows, runRows, groupItemRows, paidPayrolls,
  ] = await Promise.all([
    one('SELECT COALESCE(SUM(p.amount),0) AS total FROM payments p WHERE p.status=\'aktif\' AND p.date BETWEEN ? AND ?' + pF.sql, [from, to].concat(pF.params)),
    one('SELECT COALESCE(SUM(o.total),0) AS total FROM orders o WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>?' + oF.sql, [from, to, 'dibatalkan'].concat(oF.params)),
    one('SELECT COUNT(*) AS total FROM orders o WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>?' + oF.sql, [from, to, 'dibatalkan'].concat(oF.params)),
    one('SELECT COUNT(*) AS total FROM orders o WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status IN (\'siap_diambil\',\'selesai\')' + oF.sql, [from, to].concat(oF.params)),
    one('SELECT COALESCE(SUM(o.total-o.paid),0) AS total FROM orders o WHERE o.payment_status<>\'lunas\' AND o.status<>\'dibatalkan\'' + oF.sql, [].concat(oF.params)),
    one('SELECT COALESCE(AVG(o.total),0) AS total FROM orders o WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>?' + oF.sql, [from, to, 'dibatalkan'].concat(oF.params)),
    query('SELECT p.date,SUM(p.amount) AS total FROM payments p WHERE p.status=\'aktif\' AND p.date BETWEEN ? AND ?' + pF.sql + ' GROUP BY p.date ORDER BY p.date', [from, to].concat(pF.params)),
    query('SELECT p.method,SUM(p.amount) AS total,COUNT(*) AS count FROM payments p WHERE p.status=\'aktif\' AND p.date BETWEEN ? AND ?' + pF.sql + ' GROUP BY p.method', [from, to].concat(pF.params)),
    query('SELECT i.name,SUM(i.qty) AS qty,SUM(i.subtotal) AS omzet FROM order_items i JOIN orders o ON o.id=i.order_id'
      + ' WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>\'dibatalkan\'' + oF.sql
      + ' GROUP BY i.name ORDER BY omzet DESC LIMIT 6', [from, to].concat(oF.params)),
    query('SELECT u.name,COUNT(o.id) AS jobs FROM users u LEFT JOIN orders o ON o.designer_id=u.id AND DATE(o.created_at) BETWEEN ? AND ?'
      + ' AND o.status<>\'dibatalkan\'' + oF.sql + ' WHERE u.role=\'desainer\' GROUP BY u.id,u.name ORDER BY jobs DESC', [from, to].concat(oF.params)),
    query('SELECT u.name,COUNT(DISTINCT p.id) AS jobs,COALESCE(SUM(r.used_m2),0) AS used_m2,COALESCE(AVG(r.efficiency),0) AS efficiency'
      + ' FROM users u LEFT JOIN print_groups p ON p.operator_id=u.id AND DATE(p.created_at) BETWEEN ? AND ?'
      + ' LEFT JOIN print_runs r ON r.group_id=p.id AND r.status=\'sukses\''
      + ' WHERE u.role=\'operator_cetak\'' + gF.sql + ' GROUP BY u.id,u.name ORDER BY jobs DESC', [from, to].concat(gF.params)),
    query('SELECT u.name,COUNT(DISTINCT o.id) AS jobs FROM users u LEFT JOIN orders o ON o.finisher_id=u.id AND DATE(o.created_at) BETWEEN ? AND ?'
      + oF.sql + ' WHERE u.role=\'finishing\' GROUP BY u.id,u.name', [from, to].concat(oF.params)),
    query('SELECT o.status,COUNT(*) AS total FROM orders o WHERE o.status<>\'dibatalkan\'' + oF.sql + ' GROUP BY o.status', [].concat(oF.params)),
    query("SELECT status,COUNT(*) AS total FROM attendance WHERE DATE_FORMAT(date,'%Y-%m')=DATE_FORMAT(CURDATE(),'%Y-%m') GROUP BY status"),
    query(
      `SELECT o.id, o.customer_id, o.no_nota, DATE_FORMAT(o.created_at,'%Y-%m-%d') AS tanggal, o.status, o.payment_status,
              o.subtotal, o.discount, o.tax_amount, o.total, o.paid,
              c.name AS customer_name, c.company AS customer_company
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>'dibatalkan'${oF.sql}
       ORDER BY o.created_at DESC, o.id DESC`,
      [from, to].concat(oF.params),
    ),
    query(
      `SELECT i.id, i.order_id, i.product_id, i.name, i.width_m, i.height_m, i.qty, i.subtotal,
              i.unit_price, i.notes, i.status, COALESCE(f.name,'') AS finishing_name,
              p.category AS product_category, COALESCE(p.cost,0) AS product_cost
       FROM order_items i JOIN orders o ON o.id=i.order_id
       LEFT JOIN products p ON p.id=i.product_id
       LEFT JOIN finishings f ON f.id=i.finishing_id
       WHERE DATE(o.created_at) BETWEEN ? AND ? AND o.status<>'dibatalkan'${oF.sql}`,
      [from, to].concat(oF.params),
    ),
    query(
      `SELECT r.id, r.group_id, r.material_id, r.source, r.used_length_m, r.used_width_m,
              r.netto_m2, r.used_m2, r.waste_m2, r.efficiency, r.status,
              COALESCE(m.name,'') AS material_name, COALESCE(m.width_m,0) AS material_width_m, COALESCE(m.price_per_m,0) AS price_per_m
       FROM print_runs r LEFT JOIN materials m ON m.id=r.material_id
       WHERE DATE(r.created_at) BETWEEN ? AND ?${gF.sql}`,
      [from, to].concat(gF.params),
    ),
    query(
      `SELECT gi.group_id, gi.order_item_id, gi.netto_m2
       FROM print_group_items gi JOIN print_runs r ON r.group_id=gi.group_id
       WHERE DATE(r.created_at) BETWEEN ? AND ?${gF.sql}`,
      [from, to].concat(gF.params),
    ),
    query(
      `SELECT p.id, p.user_id, p.period, p.base_salary, p.allowance, p.deduction, p.total, p.note,
              DATE_FORMAT(COALESCE(p.paid_at, p.created_at),'%Y-%m-%d') AS paid_date,
              u.name AS user_name, u.role
       FROM payrolls p LEFT JOIN users u ON u.id=p.user_id
       WHERE p.status='dibayar' AND DATE(COALESCE(p.paid_at, p.created_at)) BETWEEN ? AND ?
       ORDER BY COALESCE(p.paid_at, p.created_at) DESC, p.id DESC`,
      [from, to],
    ),
  ]);

  // ── Compute Print Run Material & Waste Cost ───────────────────────────────
  const groupSuccessNetto = new Map();
  const groupSuccessCost = new Map();
  let totalUsedM2 = 0;
  let totalNettoM2 = 0;
  let totalWasteM2 = 0;
  let effSum = 0;
  let effCount = 0;
  let failedRuns = 0;
  let actualMaterialCost = 0;
  let wasteCost = 0;

  for (const run of runRows) {
    const ratePerM = Number(run.price_per_m || 0);
    const widthM = Number(run.used_width_m || run.material_width_m || 0);
    const ratePerM2 = widthM > 0 ? ratePerM / widthM : 0;
    const usedLen = Number(run.used_length_m || 0);
    const usedM2 = Number(run.used_m2 || 0);
    const nettoM2 = Number(run.netto_m2 || 0);
    const wasteM2 = Number(run.waste_m2 || 0);

    const runCost = run.source === 'roll' && ratePerM > 0
      ? usedLen * ratePerM
      : usedM2 * ratePerM2;

    totalUsedM2 += usedM2;
    totalWasteM2 += wasteM2;
    actualMaterialCost += runCost;

    if (run.status === 'gagal') {
      failedRuns += 1;
      wasteCost += runCost;
    } else {
      totalNettoM2 += nettoM2;
      effSum += Number(run.efficiency || 0);
      effCount += 1;
      wasteCost += wasteM2 * ratePerM2;
      const gid = Number(run.group_id);
      groupSuccessNetto.set(gid, (groupSuccessNetto.get(gid) || 0) + nettoM2);
      groupSuccessCost.set(gid, (groupSuccessCost.get(gid) || 0) + Math.max(0, runCost - wasteM2 * ratePerM2));
    }
  }

  // Fallback roll cost map per order_item_id when product.cost = 0
  const itemFallbackCost = new Map();
  const seenGroupItems = new Set();
  for (const gi of groupItemRows) {
    const key = `${gi.group_id}:${gi.order_item_id}`;
    if (seenGroupItems.has(key)) continue;
    seenGroupItems.add(key);
    const gid = Number(gi.group_id);
    const groupNetto = groupSuccessNetto.get(gid) || 0;
    const groupCost = groupSuccessCost.get(gid) || 0;
    if (groupNetto > 0 && groupCost > 0) {
      const share = (Number(gi.netto_m2 || 0) / groupNetto) * groupCost;
      itemFallbackCost.set(Number(gi.order_item_id), (itemFallbackCost.get(Number(gi.order_item_id)) || 0) + share);
    }
  }

  // ── Compute Catalog COGS + Fallback + Per-Order + Per-Product Margin ──────
  let cogsProducts = 0;
  let cogsMaterialFallback = 0;
  const orderHppMap = new Map();
  const productMarginMap = new Map();

  for (const item of itemRows) {
    const unitCost = Number(item.product_cost || 0);
    const qty = Number(item.qty || 0);
    const isMeteran = item.product_category === 'meteran' || (Number(item.width_m) > 0 && Number(item.height_m) > 0 && !item.product_category);
    const area = isMeteran ? Number(item.width_m || 0) * Number(item.height_m || 0) * qty : qty;
    let itemHpp = area * unitCost;
    if (itemHpp > 0) {
      cogsProducts += itemHpp;
    } else {
      const fb = itemFallbackCost.get(Number(item.id)) || 0;
      itemHpp = fb;
      cogsMaterialFallback += fb;
    }
    const oid = Number(item.order_id);
    orderHppMap.set(oid, (orderHppMap.get(oid) || 0) + itemHpp);

    const pName = String(item.name || 'Produk');
    const cur = productMarginMap.get(pName) || { name: pName, qty: 0, omzet: 0, hpp: 0 };
    cur.qty += qty;
    cur.omzet += Number(item.subtotal || 0);
    cur.hpp += itemHpp;
    productMarginMap.set(pName, cur);
  }

  const productMargins = [...productMarginMap.values()]
    .map((p) => {
      const omzet = round2(p.omzet);
      const hpp = round2(p.hpp);
      const grossProfit = round2(omzet - hpp);
      const marginPct = omzet > 0 ? round2((grossProfit / omzet) * 100) : 0;
      return { name: p.name, qty: p.qty, omzet, hpp, gross_profit: grossProfit, margin_pct: marginPct };
    })
    .sort((a, b) => b.omzet - a.omzet);

  // ── Sales, Discounts, Taxes, Payroll & Net Profit ─────────────────────────
  const grossSubtotal = round2(ordersRows.reduce((s, o) => s + Number(o.subtotal || 0), 0));
  const totalDiscount = round2(ordersRows.reduce((s, o) => s + Number(o.discount || 0), 0));
  const totalTax = round2(ordersRows.reduce((s, o) => s + Number(o.tax_amount || 0), 0));
  const salesTotal = round2(Number(sales.total || 0));
  const revenueTotal = round2(Number(revenue.total || 0));
  const outstandingTotal = round2(Number(outstanding.total || 0));

  const cogsProductsRound = round2(cogsProducts);
  const cogsFallbackRound = round2(cogsMaterialFallback);
  const wasteCostRound = round2(wasteCost);
  const totalCogs = round2(cogsProductsRound + cogsFallbackRound + wasteCostRound);

  const grossProfit = round2(salesTotal - totalCogs);
  const grossMarginPct = salesTotal > 0 ? round2((grossProfit / salesTotal) * 100) : 0;

  const payrollPaid = round2(paidPayrolls.reduce((s, p) => s + Number(p.total || 0), 0));
  const netProfit = round2(grossProfit - payrollPaid);
  const netMarginPct = salesTotal > 0 ? round2((netProfit / salesTotal) * 100) : 0;

  const ordersDetail = ordersRows.map((o) => {
    const oid = Number(o.id);
    const total = round2(o.total);
    const paid = round2(o.paid);
    const hpp = round2(orderHppMap.get(oid) || 0);
    const gross = round2(total - hpp);
    return {
      id: oid,
      customer_id: o.customer_id,
      no_nota: o.no_nota,
      tanggal: o.tanggal,
      customer_name: o.customer_name,
      customer_company: o.customer_company || null,
      status: o.status,
      payment_status: o.payment_status,
      subtotal: round2(o.subtotal),
      discount: round2(o.discount),
      tax_amount: round2(o.tax_amount),
      total,
      paid,
      remaining: round2(Math.max(0, total - paid)),
      hpp,
      gross_profit: gross,
    };
  });

  // Label filter pelanggan (paket J) — dipakai CSV/PDF/UI.
  let customer = null;
  if (filter.customerId) {
    customer = await one('SELECT id, name, company, phone FROM customers WHERE id=?', [filter.customerId]);
  } else if (filter.query && ordersRows.length) {
    const first = ordersRows[0];
    customer = {
      id: null,
      name: first.customer_name,
      company: first.customer_company || null,
      phone: null,
    };
  }
  const filterLabel = customer
    ? [customer.company, customer.name].filter(Boolean).join(' — ')
    : '';

  // ── Pengelompokan transaksi per pelanggan (paket K) ──────────────────────
  const itemsByOrder = new Map();
  for (const item of itemRows) {
    const list = itemsByOrder.get(Number(item.order_id)) || [];
    list.push({
      id: item.id,
      name: item.name,
      width_m: Number(item.width_m || 0),
      height_m: Number(item.height_m || 0),
      qty: Number(item.qty || 0),
      unit_price: round2(item.unit_price || 0),
      subtotal: round2(item.subtotal || 0),
      finishing_name: item.finishing_name || '',
      notes: item.notes || '',
      status: item.status || '',
    });
    itemsByOrder.set(Number(item.order_id), list);
  }

  const transactions = groupTransactionsByCustomer(ordersDetail, itemsByOrder);

  return {
    range: { from, to },
    transactions: transactions.transactions,
    customers_rekap: transactions.rekap,
    filter: {
      customer_id: filter.customerId,
      query: filter.query,
      label: filterLabel,
      active: Boolean(filter.customerId || filter.query),
    },
    stats: {
      revenue: revenueTotal,
      sales: salesTotal,
      orders: Number(orderCount.total || 0),
      completed: Number(completedCount.total || 0),
      outstanding: outstandingTotal,
      avg_order: round2(Number(avgOrder.total || 0)),
      payroll_paid: payrollPaid,
    },
    profit_loss: {
      subtotal: grossSubtotal,
      discount: totalDiscount,
      tax_amount: totalTax,
      sales: salesTotal,
      revenue_cash: revenueTotal,
      outstanding: outstandingTotal,
      cogs_products: cogsProductsRound,
      cogs_material_fallback: cogsFallbackRound,
      waste_cost: wasteCostRound,
      total_cogs: totalCogs,
      gross_profit: grossProfit,
      gross_margin_pct: grossMarginPct,
      payroll_paid: payrollPaid,
      payroll_count: paidPayrolls.length,
      net_profit: netProfit,
      net_margin_pct: netMarginPct,
    },
    material_stats: {
      total_used_m2: round2(totalUsedM2),
      total_netto_m2: round2(totalNettoM2),
      total_waste_m2: round2(totalWasteM2),
      avg_efficiency: effCount > 0 ? round2(effSum / effCount) : 0,
      actual_material_cost: round2(actualMaterialCost),
      failed_runs: failedRuns,
    },
    by_day: byDay,
    by_method: byMethod,
    top_products: topProducts,
    product_margins: productMargins,
    staff: { designers, operators, finishers },
    pipeline,
    attendance,
    payrolls_detail: paidPayrolls.map((p) => ({
      id: p.id,
      user_name: p.user_name || '-',
      role: p.role || '-',
      period: p.period,
      paid_date: p.paid_date,
      total: round2(p.total),
      note: p.note || '',
    })),
    orders_detail: ordersDetail,
  };
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildReportCsv(report, settings = {}) {
  const pl = report.profit_loss;
  const mat = report.material_stats;
  const lines = [];
  const pushRow = (arr = []) => lines.push(arr.map(csvCell).join(','));

  pushRow([settings.company_name || 'Reffo Digital Printing', 'Laporan Keuangan & Laba Rugi Periodik']);
  pushRow(['Periode Laporan', `${report.range.from} s/d ${report.range.to}`]);
  if (report.filter?.active) {
    pushRow(['Filter Pelanggan', report.filter.label || report.filter.query || '-']);
    pushRow(['Catatan Filter', 'Payroll & absensi tetap dihitung global (biaya internal perusahaan)']);
  }
  pushRow(['Tanggal Ekspor', new Date().toISOString().slice(0, 10)]);
  pushRow([]);

  pushRow(['RINGKASAN LABA RUGI OTOMATIS', 'Nominal (Rp)', 'Keterangan']);
  pushRow(['Subtotal Penjualan Kotor', pl.subtotal, `${report.stats.orders} order non-batal`]);
  pushRow(['Diskon Order', -pl.discount, 'Potongan harga periode']);
  pushRow(['Pajak / PPN', pl.tax_amount, 'Pajak penjualan periode']);
  pushRow(['Total Penjualan (Omzet)', pl.sales, `Rata-rata order ${report.stats.avg_order}`]);
  pushRow(['HPP Produk Terjual', pl.cogs_products, 'Modal katalog per unit / m2']);
  pushRow(['HPP Bahan Roll (Fallback)', pl.cogs_material_fallback, 'Estimasi bahan untuk item tanpa harga modal']);
  pushRow(['Biaya Waste & Cetak Gagal', pl.waste_cost, `${mat.failed_runs} run gagal, ${mat.total_waste_m2} m2 waste`]);
  pushRow(['Total HPP & Bahan', pl.total_cogs, 'Akumulasi seluruh biaya pokok']);
  pushRow(['LABA KOTOR (Gross Profit)', pl.gross_profit, `Margin Kotor ${pl.gross_margin_pct}%`]);
  pushRow(['Payroll Dibayar pada Periode', pl.payroll_paid, `${pl.payroll_count} slip gaji dibayar`]);
  pushRow(['LABA BERSIH (Net Profit)', pl.net_profit, `Margin Bersih ${pl.net_margin_pct}%`]);
  pushRow([]);

  pushRow(['ARUS KAS & EFISIENSI PRODUKSI', 'Nilai', 'Catatan']);
  pushRow(['Kas Masuk (Pembayaran Aktif)', pl.revenue_cash, 'Total pembayaran diterima pada rentang tanggal']);
  pushRow(['Piutang Berjalan (Total Aktif)', pl.outstanding, 'Sisa tagihan order belum lunas']);
  pushRow(['Total Pemakaian Bahan Roll (m2)', mat.total_used_m2, `Efisiensi rata-rata ${mat.avg_efficiency}%`]);
  pushRow(['Total Netto Tercetak (m2)', mat.total_netto_m2, `Total waste ${mat.total_waste_m2} m2`]);
  pushRow(['Nilai Bahan Roll Aktual (Rp)', mat.actual_material_cost, 'Berdasarkan panjang terpakai & harga roll']);
  pushRow([]);

  pushRow(['RINCIAN MARGIN PRODUK', 'Qty', 'Omzet (Rp)', 'Estimasi HPP (Rp)', 'Laba Kotor (Rp)', 'Margin (%)']);
  for (const p of report.product_margins) {
    pushRow([p.name, p.qty, p.omzet, p.hpp, p.gross_profit, p.margin_pct]);
  }
  pushRow([]);

  pushRow(['RINCIAN PAYROLL DIBAYAR', 'Jabatan', 'Periode', 'Tanggal Bayar', 'Total Dibayar (Rp)', 'Catatan']);
  for (const pr of report.payrolls_detail) {
    pushRow([pr.user_name, ROLE_LABEL[pr.role] || pr.role, pr.period, pr.paid_date, pr.total, pr.note]);
  }
  pushRow([]);

  pushRow([
    'LEVEL', 'Pelanggan / Instansi', 'No Nota', 'Tanggal', 'Item', 'Ukuran', 'Qty', 'Finishing',
    'Subtotal Item', 'Total Order', 'Dibayar', 'Sisa', 'Estimasi HPP', 'Estimasi Laba Kotor',
  ]);
  const groups = report.transactions || [];
  for (const group of groups) {
    pushRow(['CUSTOMER', group.label, '', '', '', '', group.totals.orders, 'order',
      '', group.totals.total, group.totals.paid, group.totals.remaining, group.totals.hpp, group.totals.gross_profit]);
    for (const o of group.orders) {
      pushRow(['ORDER', '', o.no_nota, o.tanggal, '', '', '', '', '',
        o.total, o.paid, o.remaining, o.hpp, o.gross_profit]);
      for (const item of o.items || []) {
        pushRow(['ITEM', '', '', '', item.name,
          `${item.width_m} x ${item.height_m} m`, item.qty, item.finishing_name || '-',
          item.subtotal, '', '', '', '', '']);
      }
    }
  }
  pushRow(['GRAND TOTAL', `${groups.length} pelanggan`, '', '', '', '', '', '',
    '', report.profit_loss.sales,
    round2(groups.reduce((sum, group) => sum + Number(group.totals.paid || 0), 0)),
    round2(groups.reduce((sum, group) => sum + Number(group.totals.remaining || 0), 0)),
    round2(groups.reduce((sum, group) => sum + Number(group.totals.hpp || 0), 0)),
    round2(groups.reduce((sum, group) => sum + Number(group.totals.gross_profit || 0), 0))]);

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function streamReportPdf(report, settings, res) {
  const pl = report.profit_loss;
  const mat = report.material_stats;
  const doc = new PDFDocument({
    size: 'A4',
    margin: 36,
    info: {
      Title: `Laporan Laba Rugi ${report.range.from} s/d ${report.range.to}`,
      Author: settings?.company_name || 'Reffo Digital Printing',
    },
  });

  const filename = report.filter?.active
    ? `laporan-${String(report.filter.label || report.filter.query || 'pelanggan').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}-${report.range.from}_sd_${report.range.to}.pdf`
    : `laporan-laba-rugi-${report.range.from}_sd_${report.range.to}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);

  const left = 36;
  const W = 523;
  const bottomLimit = 775;
  let y = 36;

  const ensureSpace = (needed = 40) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 36;
    }
  };

  // Header Banner
  doc.rect(left, y, W, 76).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17)
    .text(settings?.company_name || 'Reffo Digital Printing', left + 16, y + 14);
  doc.fillColor('#94a3b8').font('Helvetica').fontSize(8.5)
    .text(settings?.company_address || 'Laporan Keuangan, Produksi & Laba Rugi', left + 16, y + 36, { width: 290 });
  doc.fillColor('#5eead4').font('Helvetica-Bold').fontSize(13)
    .text('LAPORAN LABA RUGI', left + 310, y + 14, { width: 197, align: 'right' });
  doc.fillColor('#ffffff').font('Helvetica').fontSize(9)
    .text(`Periode: ${report.range.from} s/d ${report.range.to}`, left + 310, y + 34, { width: 197, align: 'right' });
  if (report.filter?.active) {
    doc.fillColor('#fcd34d').font('Helvetica-Bold').fontSize(8)
      .text(`Pelanggan: ${String(report.filter.label || report.filter.query || '-').slice(0, 60)}`, left + 310, y + 48, { width: 197, align: 'right' });
  }
  doc.fillColor('#cbd5e1').fontSize(7.5)
    .text(`Dicetak: ${new Date().toISOString().slice(0, 10)}`, left + 310, y + (report.filter?.active ? 58 : 48), { width: 197, align: 'right' });
  y += 90;

  // 4 Executive KPI cards
  const boxW = (W - 18) / 4;
  const kpis = [
    { label: 'TOTAL PENJUALAN', val: rp(pl.sales), sub: `${report.stats.orders} order aktif`, accent: '#0d9488' },
    { label: 'HPP & BAHAN', val: rp(pl.total_cogs), sub: `Waste ${rp(pl.waste_cost)}`, accent: '#d97706' },
    { label: 'PAYROLL DIBAYAR', val: rp(pl.payroll_paid), sub: `${pl.payroll_count} slip dibayar`, accent: '#4f46e5' },
    { label: 'LABA BERSIH', val: rp(pl.net_profit), sub: `Margin ${pl.net_margin_pct}%`, accent: pl.net_profit >= 0 ? '#16a34a' : '#dc2626' },
  ];
  kpis.forEach((k, idx) => {
    const x = left + idx * (boxW + 6);
    doc.roundedRect(x, y, boxW, 56, 5).fillAndStroke('#f8fafc', '#e2e8f0');
    doc.rect(x, y, boxW, 3).fill(k.accent);
    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(6.5).text(k.label, x + 8, y + 10, { width: boxW - 16 });
    doc.fillColor(k.label === 'LABA BERSIH' ? k.accent : '#0f172a').font('Helvetica-Bold').fontSize(10.5)
      .text(k.val, x + 8, y + 23, { width: boxW - 16 });
    doc.fillColor('#64748b').font('Helvetica').fontSize(7).text(k.sub, x + 8, y + 40, { width: boxW - 16 });
  });
  y += 72;

  // Profit & Loss Statement Table
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5).text('RINGKASAN PERHITUNGAN LABA RUGI', left, y);
  y += 16;
  doc.rect(left, y, W, 18).fill('#e2e8f0');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
    .text('Komponen Keuangan', left + 10, y + 5)
    .text('Keterangan', left + 230, y + 5, { width: 170 })
    .text('Nominal (Rp)', left + 405, y + 5, { width: 108, align: 'right' });
  y += 18;

  const plRows = [
    ['Subtotal Penjualan Kotor', `${report.stats.orders} order non-batal`, rp(pl.subtotal), false],
    ['Diskon Penjualan', 'Potongan harga order', `- ${rp(pl.discount)}`, false],
    ['Pajak / PPN', 'Pajak order periode', rp(pl.tax_amount), false],
    ['Total Penjualan (Omzet)', 'Dasar pendapatan periode', rp(pl.sales), true],
    ['HPP Produk Terjual', 'Modal katalog produk', `- ${rp(pl.cogs_products)}`, false],
    ['HPP Bahan Roll (Fallback)', 'Untuk item modal Rp 0', `- ${rp(pl.cogs_material_fallback)}`, false],
    ['Biaya Waste & Cetak Gagal', `${mat.total_waste_m2} m2 limbah cetak`, `- ${rp(pl.waste_cost)}`, false],
    ['Total HPP & Biaya Bahan', 'Akumulasi beban pokok', `- ${rp(pl.total_cogs)}`, true],
    ['LABA KOTOR (Gross Profit)', `Margin Kotor: ${pl.gross_margin_pct}%`, rp(pl.gross_profit), true, pl.gross_profit >= 0 ? '#059669' : '#dc2626'],
    ['Beban Payroll Dibayar', `${pl.payroll_count} pembayaran gaji di periode`, `- ${rp(pl.payroll_paid)}`, false],
    ['LABA BERSIH (Net Profit)', `Margin Bersih: ${pl.net_margin_pct}%`, rp(pl.net_profit), true, pl.net_profit >= 0 ? '#059669' : '#dc2626'],
  ];

  for (const [label, note, val, bold, color] of plRows) {
    ensureSpace(20);
    if (bold) doc.rect(left, y, W, 19).fill('#f1f5f9');
    doc.fillColor(color || '#0f172a').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2)
      .text(String(label), left + 10, y + 5, { width: 215 });
    doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
      .text(String(note), left + 230, y + 5.5, { width: 170 });
    doc.fillColor(color || '#0f172a').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2)
      .text(String(val), left + 405, y + 5, { width: 108, align: 'right' });
    doc.moveTo(left, y + 19).lineTo(left + W, y + 19).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    y += 19;
  }
  y += 14;

  // Cash & Material Summary Side-by-Side
  ensureSpace(95);
  const halfW = (W - 12) / 2;
  doc.roundedRect(left, y, halfW, 74, 5).fillAndStroke('#f8fafc', '#e2e8f0');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5).text('ARUS KAS & PIUTANG', left + 10, y + 10);
  const cashMeta = [
    ['Kas Masuk (Pembayaran)', rp(pl.revenue_cash)],
    ['Piutang Berjalan', rp(pl.outstanding)],
    ['Order Selesai / Siap Ambil', `${report.stats.completed} / ${report.stats.orders}`],
  ];
  cashMeta.forEach(([lbl, v], i) => {
    const ry = y + 26 + i * 14;
    doc.fillColor('#475569').font('Helvetica').fontSize(8).text(lbl, left + 10, ry);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8).text(v, left + 120, ry, { width: halfW - 130, align: 'right' });
  });

  const rx = left + halfW + 12;
  doc.roundedRect(rx, y, halfW, 74, 5).fillAndStroke('#f8fafc', '#e2e8f0');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5).text('EFISIENSI BAHAN PRODUKSI', rx + 10, y + 10);
  const matMeta = [
    ['Total Roll Terpakai', `${mat.total_used_m2} m2`],
    ['Netto Cetak / Waste', `${mat.total_netto_m2} m2 / ${mat.total_waste_m2} m2`],
    ['Efisiensi Rata-rata', `${mat.avg_efficiency}%`],
  ];
  matMeta.forEach(([lbl, v], i) => {
    const ry = y + 26 + i * 14;
    doc.fillColor('#475569').font('Helvetica').fontSize(8).text(lbl, rx + 10, ry);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8).text(v, rx + 120, ry, { width: halfW - 130, align: 'right' });
  });
  y += 90;

  // Top Product Margins
  if (report.product_margins.length > 0) {
    ensureSpace(60);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('ANALISIS MARGIN PRODUK (TOP 10)', left, y);
    y += 14;
    doc.rect(left, y, W, 17).fill('#e2e8f0');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7.5)
      .text('Produk', left + 8, y + 5, { width: 175 })
      .text('Qty', left + 185, y + 5, { width: 45, align: 'right' })
      .text('Omzet', left + 235, y + 5, { width: 90, align: 'right' })
      .text('Est. HPP', left + 330, y + 5, { width: 85, align: 'right' })
      .text('Laba Kotor', left + 420, y + 5, { width: 95, align: 'right' });
    y += 17;
    for (const prod of report.product_margins.slice(0, 10)) {
      ensureSpace(18);
      doc.fillColor('#0f172a').font('Helvetica').fontSize(7.8)
        .text(prod.name, left + 8, y + 4, { width: 175, height: 12, ellipsis: true })
        .text(String(prod.qty), left + 185, y + 4, { width: 45, align: 'right' })
        .text(rp(prod.omzet), left + 235, y + 4, { width: 90, align: 'right' })
        .text(rp(prod.hpp), left + 330, y + 4, { width: 85, align: 'right' })
        .text(`${rp(prod.gross_profit)} (${prod.margin_pct}%)`, left + 420, y + 4, { width: 95, align: 'right' });
      doc.moveTo(left, y + 17).lineTo(left + W, y + 17).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
      y += 17;
    }
    y += 12;
  }

  // Payroll Details
  if (report.payrolls_detail.length > 0) {
    ensureSpace(55);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('RINCIAN PAYROLL DIBAYAR PADA PERIODE', left, y);
    y += 14;
    doc.rect(left, y, W, 17).fill('#e2e8f0');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7.5)
      .text('Karyawan', left + 8, y + 5, { width: 165 })
      .text('Jabatan', left + 178, y + 5, { width: 100 })
      .text('Periode', left + 283, y + 5, { width: 65 })
      .text('Tgl Bayar', left + 353, y + 5, { width: 70 })
      .text('Nominal', left + 425, y + 5, { width: 90, align: 'right' });
    y += 17;
    for (const pr of report.payrolls_detail) {
      ensureSpace(17);
      doc.fillColor('#0f172a').font('Helvetica').fontSize(7.8)
        .text(pr.user_name, left + 8, y + 4, { width: 165, ellipsis: true })
        .text(ROLE_LABEL[pr.role] || pr.role, left + 178, y + 4, { width: 100 })
        .text(pr.period, left + 283, y + 4, { width: 65 })
        .text(pr.paid_date || '-', left + 353, y + 4, { width: 70 })
        .text(rp(pr.total), left + 425, y + 4, { width: 90, align: 'right' });
      doc.moveTo(left, y + 17).lineTo(left + W, y + 17).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
      y += 17;
    }
    y += 12;
  }

  // Orders Detail — dikelompokkan per pelanggan (paket K)
  if (report.transactions?.length) {
    ensureSpace(60);
    const totalOrders = report.transactions.reduce((sum, group) => sum + group.orders.length, 0);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10)
      .text(`DAFTAR TRANSAKSI PER PELANGGAN (${report.transactions.length} pelanggan, ${totalOrders} order)`, left, y);
    y += 14;
    const drawOrderHeader = () => {
      doc.rect(left, y, W, 17).fill('#e2e8f0');
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(7.2)
        .text('No Nota', left + 6, y + 5, { width: 92 })
        .text('Tanggal', left + 100, y + 5, { width: 60 })
        .text('Item', left + 162, y + 5, { width: 150 })
        .text('Total', left + 315, y + 5, { width: 66, align: 'right' })
        .text('Est. HPP', left + 385, y + 5, { width: 60, align: 'right' })
        .text('Laba Kotor', left + 448, y + 5, { width: 70, align: 'right' });
      y += 17;
    };
    drawOrderHeader();

    for (const group of report.transactions) {
      if (y + 36 > bottomLimit) {
        doc.addPage();
        y = 36;
        drawOrderHeader();
      }
      doc.rect(left, y, W, 16).fill('#0f172a');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.6)
        .text(String(group.label).slice(0, 68), left + 6, y + 4, { width: 300, height: 9, ellipsis: true })
        .text(`${group.totals.orders} order`, left + 310, y + 4, { width: 60, align: 'right' })
        .text(rp(group.totals.total), left + 372, y + 4, { width: 82, align: 'right' })
        .text(rp(group.totals.gross_profit), left + 456, y + 4, { width: 62, align: 'right' });
      y += 16;

      for (const o of group.orders) {
        if (y + 18 > bottomLimit) {
          doc.addPage();
          y = 36;
          drawOrderHeader();
        }
        doc.fillColor('#0f172a').font('Helvetica').fontSize(7.4)
          .text(o.no_nota, left + 6, y + 4, { width: 92 })
          .text(o.tanggal, left + 100, y + 4, { width: 60 })
          .text('', left + 162, y + 4, { width: 150 })
          .text(rp(o.total), left + 315, y + 4, { width: 66, align: 'right' })
          .text(rp(o.hpp), left + 385, y + 4, { width: 60, align: 'right' })
          .text(rp(o.gross_profit), left + 448, y + 4, { width: 70, align: 'right' });
        doc.moveTo(left, y + 17).lineTo(left + W, y + 17).strokeColor('#e2e8f0').lineWidth(0.4).stroke();
        y += 17;

        for (const item of o.items || []) {
          if (y + 13 > bottomLimit) {
            doc.addPage();
            y = 36;
            drawOrderHeader();
          }
          const detail = `${item.name ?? '-'}  •  ${item.width_m} × ${item.height_m} m  •  qty ${item.qty}  •  ${item.finishing_name || 'tanpa finishing'}`;
          doc.fillColor('#64748b').font('Helvetica').fontSize(6.8)
            .text(`    ${detail}`, left + 6, y + 3, { width: 420, height: 9, ellipsis: true })
            .text(rp(item.subtotal), left + 432, y + 3, { width: 86, align: 'right' });
          y += 11;
        }
      }
    }

    if (y + 20 > bottomLimit) {
      doc.addPage();
      y = 36;
    }
    doc.moveTo(left, y + 2).lineTo(left + W, y + 2).strokeColor('#94a3b8').lineWidth(0.8).stroke();
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8)
      .text(`GRAND TOTAL — ${report.transactions.length} pelanggan / ${totalOrders} order`, left + 6, y + 7, { width: 300 })
      .text(rp(pl.sales), left + 372, y + 7, { width: 82, align: 'right' })
      .text(rp(pl.gross_profit), left + 456, y + 7, { width: 62, align: 'right' });
    y += 24;
  }

  doc.end();
}
