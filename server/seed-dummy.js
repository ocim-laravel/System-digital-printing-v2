#!/usr/bin/env node
// Seeder data dummy untuk pengujian/demo.
// Pemakaian:
//   npm run db:seed:dummy
//   npm run db:seed:dummy -- --orders 60 --days 45 --attendance-days 21
//   npm run db:seed:dummy -- --clean-only
//   npm run db:seed:dummy -- --append --orders 10
// Aman: hanya menambah/menghapus data bertanda dummy (DMY- / [DUMMY]); data asli tidak disentuh.
import 'dotenv/config';
import { initDatabase, getPool } from './db.js';
import { normalizePaySettings, calcSessionStats } from './attendance.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => {
  const eq = args.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const idx = args.indexOf(name);
  if (idx >= 0 && args[idx + 1] !== undefined) return args[idx + 1];
  return fallback;
};
if (flag('--help') || flag('-h')) {
  console.log(`Pemakaian: node server/seed-dummy.js [opsi]
  --orders N           Jumlah order dummy (default 30, maks 500)
  --items-per-order N  Jumlah item tetap per order (1–30; default acak 1–4)
  --days N             Rentang tanggal order ke belakang dalam hari (default 30)
  --attendance-days N  Jumlah hari absensi dummy ke belakang (default 14, 0 = nonaktif)
  --seed N             Seed acak deterministik (default 20261215)
  --append             Tambahkan tanpa menghapus data dummy lama
  --clean-only         Hapus semua data dummy lalu keluar
  --force              Izinkan berjalan saat NODE_ENV=production
  --help               Tampilkan bantuan`);
  process.exit(0);
}
if (String(process.env.NODE_ENV || '') === 'production' && !flag('--force')) {
  console.error('[seed-dummy] DITOLAK: NODE_ENV=production. Gunakan --force hanya bila benar-benar yakin.');
  process.exit(1);
}

const ordersTarget = Math.max(1, Math.min(500, Number(opt('--orders', 30)) || 30));
const itemsPerOrder = Math.max(0, Math.min(30, Number(opt('--items-per-order', 0)) || 0));
const daysSpan = Math.max(1, Math.min(365, Number(opt('--days', 30)) || 30));
const attendanceDays = Math.max(0, Math.min(120, Number(opt('--attendance-days', 14)) || 0));
const randomSeed = Number(opt('--seed', 20261215)) || 20261215;
const append = flag('--append');
const cleanOnly = flag('--clean-only');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(randomSeed);
const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const maybe = (prob) => rnd() < prob;
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDT = (d) => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const addDays = (base, n, hour = null, minute = 0) => {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + n);
  if (hour !== null) { d.setHours(hour, minute, 0, 0); }
  return d;
};
const dateOnly = (d) => fmtDate(d);
const rp = (v) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(v || 0));
const token = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const DUMMY_CUSTOMERS = [
  ['DMY-CUST-01', 'Andi Pratama', '628990000101', 'andi.dummy@contoh.id', 'CV Sumber Rejeki', 'Jl. Melati No. 12, Malang', 'umum'],
  ['DMY-CUST-02', 'Bella Kartika', '628990000102', 'bella.dummy@contoh.id', 'PT Bintang Timur', 'Jl. Ijen No. 88, Malang', 'prioritas'],
  ['DMY-CUST-03', 'Candra Wijaya', '628990000103', null, 'Toko Candra Jaya', 'Pasar Baru Blok A-5, Malang', 'umum'],
  ['DMY-CUST-04', 'Dina Maharani', '628990000104', 'dina.dummy@contoh.id', 'Klinik Sehat Bersama', 'Jl. Soekarno Hatta No. 7, Malang', 'reseller'],
  ['DMY-CUST-05', 'Eko Saputra', '628990000105', null, 'Komunitas Sepeda Malang', 'Perum Griya Asri Blok C-2, Malang', 'umum'],
  ['DMY-CUST-06', 'Fitri Lestari', '628990000106', 'fitri.dummy@contoh.id', 'Universitas Harapan', 'Jl. Veteran No. 3, Malang', 'prioritas'],
  ['DMY-CUST-07', 'Gilang Ramadhan', '628990000107', null, 'Kafe Kopi Senja', 'Jl. Semeru No. 19, Malang', 'umum'],
  ['DMY-CUST-08', 'Hana Puspita', '628990000108', 'hana.dummy@contoh.id', 'Apotek Sehat Sentosa', 'Jl. Basuki Rahmat No. 45, Malang', 'reseller'],
  ['DMY-CUST-09', 'Irfan Hakim', '628990000109', null, 'Masjid Al-Ikhlas', 'Jl. Candi Panggung No. 2, Malang', 'umum'],
  ['DMY-CUST-10', 'Jihan Aulia', '628990000110', 'jihan.dummy@contoh.id', 'PT Nusantara Media', 'Jl. Sudirman No. 10, Malang', 'prioritas'],
];

const STATUS_PLAN = [
  { status: 'baru', design: 'belum', item: 'menunggu_desain', weight: 8 },
  { status: 'desain', design: 'proses', item: 'proses_desain', weight: 10 },
  { status: 'menunggu_acc', design: 'menunggu_acc', item: 'menunggu_acc', weight: 10 },
  { status: 'revisi', design: 'revisi', item: 'revisi', weight: 6 },
  { status: 'siap_cetak', design: 'siap_cetak', item: 'siap_cetak', weight: 8 },
  { status: 'antrean_cetak', design: 'siap_cetak', item: 'antrean_cetak', weight: 8 },
  { status: 'proses_cetak', design: 'siap_cetak', item: 'proses_cetak', weight: 7 },
  { status: 'antrean_finishing', design: 'siap_cetak', item: 'antrean_finishing', weight: 8 },
  { status: 'proses_finishing', design: 'siap_cetak', item: 'proses_finishing', weight: 8 },
  { status: 'siap_diambil', design: 'siap_cetak', item: 'selesai', weight: 10 },
  { status: 'selesai', design: 'siap_cetak', item: 'selesai', weight: 12 },
  { status: 'dibatalkan', design: 'belum', item: 'dibatalkan', weight: 4 },
];
const TOTAL_WEIGHT = STATUS_PLAN.reduce((s, p) => s + p.weight, 0);
function pickStatusPlan() {
  let n = rnd() * TOTAL_WEIGHT;
  for (const plan of STATUS_PLAN) {
    n -= plan.weight;
    if (n <= 0) return plan;
  }
  return STATUS_PLAN[0];
}

async function cleanDummy(pool) {
  const summary = {};
  const [wa] = await pool.query("DELETE FROM wa_messages WHERE batch_id LIKE 'DMY-SEED-%'");
  summary.wa_messages = wa.affectedRows || 0;
  const [sess] = await pool.query("DELETE FROM attendance_sessions WHERE check_in_note LIKE '%[DUMMY]%'");
  summary.attendance_sessions = sess.affectedRows || 0;
  const [att] = await pool.query("DELETE FROM attendance WHERE note=? OR leave_proof_url IS NULL AND note=?", ['[DUMMY]', '[DUMMY]']);
  summary.attendance = att.affectedRows || 0;
  const [orders] = await pool.query("DELETE FROM orders WHERE no_nota LIKE 'DMY-%'");
  summary.orders = orders.affectedRows || 0;
  const [cust] = await pool.query("DELETE FROM customers WHERE code LIKE 'DMY-CUST-%'");
  summary.customers = cust.affectedRows || 0;
  return summary;
}

const startedAt = Date.now();
console.log(`[seed-dummy] Menyiapkan database...`);
const info = await initDatabase();
const pool = getPool();
console.log(`[seed-dummy] Database: ${info.database} • orders=${ordersTarget} • item/order=${itemsPerOrder || 'acak 1-4'} • hari=${daysSpan} • absensi=${attendanceDays} hari • seed=${randomSeed}${append ? ' • append' : ''}`);

if (!append || cleanOnly) {
  const cleaned = await cleanDummy(pool);
  console.log('[seed-dummy] Data dummy lama dibersihkan:', JSON.stringify(cleaned));
}
if (cleanOnly) {
  await pool.end();
  process.exit(0);
}

const [userRows] = await pool.query('SELECT id,name,role,base_salary FROM users WHERE active=1');
if (!userRows.length) throw new Error('Tidak ada user aktif. Jalankan init database terlebih dahulu.');
const userByRole = (role) => userRows.find((u) => u.role === role) || null;
const adminUser = userByRole('admin') || userRows[0];
const designerUser = userByRole('desainer');
const operatorUser = userByRole('operator_cetak');
const finisherUser = userByRole('finishing');

const [productRows] = await pool.query('SELECT id,name,category,unit,price,cost FROM products WHERE active=1');
const [finishingRows] = await pool.query('SELECT id,name,extra_left_cm,extra_right_cm,extra_top_cm,extra_bottom_cm,price,price_unit FROM finishings WHERE active=1');
if (!productRows.length) throw new Error('Belum ada produk aktif. Jalankan `npm run db:reset` atau tambahkan produk terlebih dahulu.');
if (!finishingRows.length) throw new Error('Belum ada finishing aktif. Jalankan `npm run db:reset` atau tambahkan finishing terlebih dahulu.');

const now = new Date();
const runTag = `${Date.now().toString(36)}${randInt(100, 999)}`;

// ── 1. Customers dummy ──────────────────────────────────────────────────────
for (let i = 0; i < DUMMY_CUSTOMERS.length; i += 1) {
  const [code, name, phone, email, company, address, category] = DUMMY_CUSTOMERS[i];
  await pool.execute(
    `INSERT INTO customers (code,name,phone,email,company,address,category,access_token,notes,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone), email=VALUES(email), company=VALUES(company),
       address=VALUES(address), category=VALUES(category), notes=VALUES(notes)`,
    [code, name, phone, email, company, address, category, `dmy-cust-${String(i + 1).padStart(2, '0')}-${runTag}`, '[DUMMY] Pelanggan data dummy', fmtDT(addDays(now, -randInt(30, 90), 9))],
  );
}
const [customerRows] = await pool.query("SELECT * FROM customers WHERE code LIKE 'DMY-CUST-%' ORDER BY code");
if (!customerRows.length) throw new Error('Gagal membuat pelanggan dummy.');
console.log(`[seed-dummy] Pelanggan dummy siap: ${customerRows.length}`);

// ── 2. Orders + items + payments + timeline ────────────────────────────────
const insertedOrders = [];
const flowRank = (status) => {
  if (status === 'baru' || status === 'dibatalkan') return 0;
  if (['desain', 'menunggu_acc', 'revisi'].includes(status)) return 1;
  if (['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(status)) return 2;
  return 0;
};

for (let i = 0; i < ordersTarget; i += 1) {
  const plan = pickStatusPlan();
  const status = plan.status;
  const isCanceled = status === 'dibatalkan';
  const customer = pick(customerRows);
  const daysAgo = flowRank(status) >= 2 ? randInt(Math.min(3, daysSpan), daysSpan) : randInt(0, daysSpan);
  const created = addDays(now, -daysAgo, randInt(8, 16), randInt(0, 59));
  const isoDate = fmtDate(created);
  const yymmdd = isoDate.slice(2).replace(/-/g, '');
  const noNota = `DMY-${yymmdd}-${String(i + 1).padStart(3, '0')}${runTag ? `-${runTag.slice(-3)}` : ''}`.slice(0, 40);

  const itemCount = itemsPerOrder > 0 ? itemsPerOrder : randInt(1, 4);
  const items = [];
  for (let k = 0; k < itemCount; k += 1) {
    const product = pick(productRows);
    const finishing = pick(finishingRows);
    let width = 0; let height = 0; let qty = 1;
    if (product.category === 'meteran') {
      width = round2(0.8 + rnd() * 3.7);
      height = round2(0.5 + rnd() * 2.5);
      qty = randInt(1, 3);
    } else {
      width = round2(0.2 + rnd() * 0.4);
      height = round2(0.2 + rnd() * 0.4);
      qty = randInt(1, 15);
    }
    const unitPrice = Number(product.price || 0);
    const base = product.category === 'meteran' ? width * height * qty * unitPrice : qty * unitPrice;
    const finishingCost = finishing
      ? (finishing.price_unit === 'm2' ? width * height * qty * Number(finishing.price || 0) : qty * Number(finishing.price || 0))
      : 0;
    const subtotal = round2(base + finishingCost);
    let itemStatus = plan.item;
    let printed = 0;
    if (['antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(status)) printed = qty;
    else if (status === 'proses_cetak' && maybe(0.5)) printed = Math.max(0, qty - 1);
    if (['menunggu_desain', 'proses_desain', 'menunggu_acc', 'revisi'].includes(itemStatus) && maybe(0.15)) itemStatus = 'disetujui';
    items.push({
      product_id: product.id,
      name: `${product.name} ${pick(['Promo', 'Event', 'Banner', 'Undangan', 'Spanduk'])} ${i + 1}-${k + 1}`.slice(0, 180),
      finishing_id: finishing?.id || null,
      width_m: width, height_m: height, qty,
      printed_qty: printed,
      unit_price: unitPrice,
      finishing_cost: round2(finishingCost),
      subtotal,
      status: itemStatus,
      revision_count: status === 'revisi' ? 1 : 0,
      tiff_downloaded_at: flowRank(status) >= 2 && status !== 'siap_cetak' ? fmtDT(addDays(created, 0, randInt(9, 12))) : (status === 'siap_cetak' && maybe(0.4) ? fmtDT(addDays(created, 0, 11)) : null),
    });
  }
  const subtotal = round2(items.reduce((s, it) => s + it.subtotal, 0));
  const total = subtotal;

  let paymentStatus = 'belum_lunas';
  let paid = 0;
  const payments = [];
  if (!isCanceled) {
    const choices = ['siap_diambil', 'selesai'].includes(status) ? ['lunas', 'lunas', 'lunas', 'dp', 'belum_lunas']
      : ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing'].includes(status)
        ? ['lunas', 'lunas', 'dp', 'dp', 'belum_lunas']
        : ['belum_lunas', 'belum_lunas', 'dp', 'dp', 'lunas'];
    paymentStatus = pick(choices);
    const methods = ['Tunai', 'Transfer', 'QRIS'];
    const makePayment = (amount, note, dayOffset = 0) => {
      const method = pick(methods);
      const verified = method === 'Tunai' ? true : maybe(0.7);
      const payDate = addDays(created, dayOffset);
      const dateStr = dateOnly(payDate > now ? now : payDate);
      payments.push({
        amount: round2(amount), method, date: dateStr, note,
        verified: verified ? 1 : 0,
        verified_by: verified ? adminUser.id : null,
        verified_at: verified ? `${dateStr} ${pad(randInt(13, 16))}:${pad(randInt(0, 59))}:00` : null,
      });
    };
    if (paymentStatus === 'lunas') {
      if (total > 1 && maybe(0.4)) {
        const dp = round2(total * (0.3 + rnd() * 0.2));
        makePayment(dp, 'Uang muka (DP)', 0);
        makePayment(round2(total - dp), 'Pelunasan', maybe(0.5) ? 1 : 0);
      } else {
        makePayment(total, 'Lunas', 0);
      }
      paid = total;
    } else if (paymentStatus === 'dp') {
      const dp = Math.max(1, round2(total * (0.3 + rnd() * 0.25)));
      makePayment(Math.min(total, dp), 'Uang muka (DP)', 0);
      paid = round2(payments.reduce((s, p) => s + p.amount, 0));
    }
  }

  const needDesigner = ['desain', 'menunggu_acc', 'revisi'].includes(status) || flowRank(status) >= 2;
  const needOperator = ['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(status);
  const needFinisher = ['proses_finishing', 'siap_diambil', 'selesai'].includes(status);
  const dueDate = dateOnly(addDays(created, randInt(5, 12)));
  const deadline = dateOnly(addDays(created, randInt(1, 6)));
  const approvedAt = flowRank(status) >= 2 ? fmtDT(addDays(created, 0, randInt(10, 16))) : null;
  const completedAt = ['selesai', 'siap_diambil'].includes(status) ? fmtDT(addDays(created, randInt(1, 3), randInt(10, 17))) : null;
  const pickedUpAt = status === 'selesai' ? fmtDT(addDays(created, randInt(2, 4), randInt(9, 16))) : null;
  const [orderResult] = await pool.execute(
    `INSERT INTO orders (no_nota,customer_id,created_by,designer_id,operator_id,finisher_id,status,payment_status,design_status,
       subtotal,discount,tax_percent,tax_amount,total,paid,priority,notes,design_brief,due_date,deadline,
       approval_token,nota_token,verify_token,approved_name,approved_at,revision_note,picked_up_at,completed_at,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      noNota, customer.id, adminUser.id,
      needDesigner ? (designerUser?.id || null) : null,
      needOperator ? (operatorUser?.id || null) : null,
      needFinisher ? (finisherUser?.id || null) : null,
      status, paymentStatus, plan.design,
      subtotal, 0, 0, 0, total, paid, maybe(0.22) ? 'express' : 'normal',
      '[DUMMY] Order data dummy', `[DUMMY] Brief desain untuk ${customer.company || customer.name}`,
      dueDate, deadline,
      `dmy-acc-${runTag}-${i}`, `dmy-nt-${runTag}-${i}`, `dmy-ver-${runTag}-${i}`,
      approvedAt ? customer.name : null, approvedAt,
      status === 'revisi' ? 'Perbaikan warna & ukuran huruf' : null,
      pickedUpAt, completedAt,
      fmtDT(created), fmtDT(addDays(created, 0, Math.min(17, created.getHours() + 1))),
    ],
  );
  const orderId = orderResult.insertId;
  insertedOrders.push({ id: orderId, no_nota: noNota, customer, status, total, paid, created });

  for (const it of items) {
    await pool.execute(
      `INSERT INTO order_items (order_id,product_id,name,finishing_id,width_m,height_m,qty,printed_qty,unit_price,finishing_cost,subtotal,
         notes,status,preview_url,file_print,revision_count,tiff_downloaded_at,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        orderId, it.product_id, it.name, it.finishing_id, it.width_m, it.height_m, it.qty, it.printed_qty,
        it.unit_price, it.finishing_cost, it.subtotal, null, it.status, null, null,
        it.revision_count, it.tiff_downloaded_at, fmtDT(created), fmtDT(addDays(created, 0, Math.min(17, created.getHours() + 1))),
      ],
    );
  }
  for (const pay of payments) {
    await pool.execute(
      `INSERT INTO payments (order_id,amount,method,date,note,proof_url,status,verified,verified_by,verified_at,created_by,created_at)
       VALUES (?,?,?,?,?,NULL,'aktif',?,?,?,?,?)`,
      [orderId, pay.amount, pay.method, pay.date, pay.note, pay.verified, pay.verified_by, pay.verified_at, adminUser.id, fmtDT(addDays(created, 0, randInt(9, 15)))],
    );
  }

  const timelineRows = [{ stage: 'order', title: 'Order dibuat', desc: `[DUMMY] Order dummy ${noNota}`, actor: adminUser.name, at: fmtDT(created) }];
  if (flowRank(status) >= 1) {
    timelineRows.push({ stage: 'desain', title: 'Order desain diterima', desc: 'Dikerjakan desainer', actor: designerUser?.name || 'Desainer', at: fmtDT(addDays(created, 0, 10)) });
  }
  if (flowRank(status) >= 1 && ['menunggu_acc', 'revisi'].includes(status)) {
    timelineRows.push({ stage: 'desain', title: status === 'revisi' ? 'Revisi diminta pelanggan' : 'Preview dikirim ke pelanggan', desc: status === 'revisi' ? 'Catatan revisi: warna & layout' : 'Menunggu persetujuan pelanggan', actor: status === 'revisi' ? customer.name : (designerUser?.name || 'Desainer'), at: fmtDT(addDays(created, 1, 14)) });
  }
  if (flowRank(status) >= 2) {
    timelineRows.push({ stage: 'desain', title: 'Desain disetujui pelanggan', desc: `ACC oleh ${customer.name}`, actor: customer.name, at: approvedAt });
    timelineRows.push({ stage: 'cetak', title: 'File cetak TIF siap', desc: 'File cetak siap diunduh operator', actor: designerUser?.name || 'Desainer', at: fmtDT(addDays(created, 1, 15)) });
  }
  if (needOperator) {
    timelineRows.push({ stage: 'cetak', title: 'Order diterima operator', desc: 'File TIF diunduh', actor: operatorUser?.name || 'Operator', at: fmtDT(addDays(created, 2, 8)) });
  }
  if (['antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(status)) {
    timelineRows.push({ stage: 'cetak', title: 'Cetak selesai', desc: 'Order masuk antrean finishing', actor: operatorUser?.name || 'Operator', at: fmtDT(addDays(created, 2, 13)) });
  }
  if (['proses_finishing', 'siap_diambil', 'selesai'].includes(status)) {
    timelineRows.push({ stage: 'finishing', title: 'Finishing dikerjakan', desc: 'Packing & pengecekan kualitas', actor: finisherUser?.name || 'Finishing', at: fmtDT(addDays(created, 3, 10)) });
  }
  if (['siap_diambil', 'selesai'].includes(status)) {
    timelineRows.push({ stage: 'finishing', title: 'Siap diambil', desc: 'Pesanan selesai & siap diambil pelanggan', actor: finisherUser?.name || 'Finishing', at: completedAt });
  }
  if (status === 'selesai') {
    timelineRows.push({ stage: 'order', title: 'Pesanan diambil pelanggan', desc: 'Serah terima selesai', actor: adminUser.name, at: pickedUpAt });
  }
  if (isCanceled) {
    timelineRows.push({ stage: 'order', title: 'Order dibatalkan', desc: 'Dibatalkan pelanggan', actor: adminUser.name, at: fmtDT(addDays(created, 1, 11)) });
  }
  for (const t of timelineRows) {
    await pool.execute(
      'INSERT INTO timeline (order_id,stage,title,description,actor_name,created_at) VALUES (?,?,?,?,?,?)',
      [orderId, t.stage, t.title, t.desc, t.actor, t.at],
    );
  }
}
console.log(`[seed-dummy] Order dummy dibuat: ${insertedOrders.length}`);

// ── 3. WA messages dummy ───────────────────────────────────────────────────
const waTemplates = ['nota', 'reminder', 'ready', 'completed', 'tagihan'];
const waStatuses = ['dikirim', 'dikirim', 'dikirim', 'pending', 'gagal', 'dikirim', 'pending', 'gagal'];
let waCreated = 0;
for (let i = 0; i < Math.min(10, insertedOrders.length); i += 1) {
  const ord = insertedOrders[Math.floor((i / Math.min(10, insertedOrders.length)) * insertedOrders.length)];
  const template = waTemplates[i % waTemplates.length];
  const status = waStatuses[i % waStatuses.length];
  const created = addDays(now, -randInt(0, Math.min(10, daysSpan)), randInt(8, 17), randInt(0, 59));
  const message = `[DUMMY] Halo ${ord.customer.name}, ini pesan contoh ${template} untuk ${ord.no_nota}.`;
  const phone = ord.customer.phone;
  const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  await pool.execute(
    `INSERT INTO wa_messages (order_id,customer_id,phone,template,message,wa_url,status,source,error_message,sent_at,created_by,created_at,batch_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      ord.id, ord.customer.id, phone, template, message, waUrl, status, 'manual',
      status === 'gagal' ? 'Nomor tidak terdaftar di WhatsApp' : null,
      status === 'dikirim' ? fmtDT(addDays(created, 0, created.getHours(), created.getMinutes())) : null,
      adminUser.id, fmtDT(created), `DMY-SEED-${runTag}`,
    ],
  );
  waCreated += 1;
}
console.log(`[seed-dummy] Riwayat pesan WA dummy dibuat: ${waCreated}`);

// ── 4. Absensi dummy (hari lampau; tidak menyentuh record yang sudah ada) ──
let attSessions = 0;
let attLeaves = 0;
if (attendanceDays > 0) {
  const [settingRows] = await pool.query('SELECT setting_key,value FROM settings');
  const settings = Object.fromEntries(settingRows.map((r) => [r.setting_key, r.value]));
  const pay = normalizePaySettings(settings);
  const staff = userRows.filter((u) => ['admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'].includes(u.role));
  const officeLat = settings.attendance_office_lat ? Number(settings.attendance_office_lat) : null;
  const officeLng = settings.attendance_office_lng ? Number(settings.attendance_office_lng) : null;
  for (let d = 1; d <= attendanceDays; d += 1) {
    const dayDate = addDays(now, -d);
    const day = fmtDate(dayDate);
    const weekday = dayDate.getDay();
    if (weekday === 0) continue; // minggu libur
    for (const staffUser of staff) {
      if (maybe(0.08)) continue; // tidak ada catatan (belum tercatat/libur)
      const existing = await pool.query('SELECT id FROM attendance WHERE user_id=? AND date=? LIMIT 1', [staffUser.id, day]);
      if (existing[0].length) continue;
      const leaveRoll = rnd();
      if (leaveRoll < 0.07) {
        const statusLeave = pick(['izin', 'sakit', 'cuti']);
        await pool.execute(
          'INSERT INTO attendance (user_id,date,check_in,check_out,status,note,leave_proof_url) VALUES (?,?,NULL,NULL,?,?,NULL)',
          [staffUser.id, day, statusLeave, '[DUMMY]'],
        );
        attLeaves += 1;
        continue;
      }
      const overtime = maybe(0.2);
      const inHour = randInt(7, 8);
      const inMin = randInt(0, 40);
      const outHour = overtime ? randInt(19, 21) : randInt(16, 18);
      const outMin = randInt(0, 50);
      const checkIn = `${day} ${pad(inHour)}:${pad(inMin)}:00`;
      const checkOut = `${day} ${pad(outHour)}:${pad(outMin)}:00`;
      const stats = calcSessionStats(checkIn, checkOut, pay);
      const distance = randInt(0, 80);
      const [sessResult] = await pool.execute(
        `INSERT INTO attendance_sessions
          (user_id,check_in_at,check_out_at,check_in_lat,check_in_lng,check_in_accuracy,check_in_location_status,check_in_distance_m,check_in_note,
           check_out_lat,check_out_lng,check_out_location_status,check_out_distance_m,check_out_note,duration_minutes,overtime_minutes,meal_count)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          staffUser.id, checkIn, checkOut, officeLat, officeLng, 15, 'dalam_radius', distance, '[DUMMY]',
          officeLat, officeLng, 'dalam_radius', distance, '[DUMMY]',
          stats.duration_minutes, stats.overtime_minutes, stats.meal_count,
        ],
      );
      await pool.execute(
        `INSERT INTO attendance
          (user_id,date,check_in,check_out,status,note,location_status,distance_m,check_out_date,session_count,total_minutes,overtime_minutes,meal_count)
         VALUES (?,?,?,?, 'hadir', ?, 'dalam_radius', ?, ?, 1, ?, ?, ?)`,
        [
          staffUser.id, day, `${pad(inHour)}:${pad(inMin)}:00`, `${pad(outHour)}:${pad(outMin)}:00`, '[DUMMY]',
          distance, day, stats.duration_minutes, stats.overtime_minutes, stats.meal_count,
        ],
      );
      attSessions += 1;
    }
  }
}
console.log(`[seed-dummy] Absensi dummy: ${attSessions} sesi hadir, ${attLeaves} izin/sakit/cuti`);

console.log(`\n[seed-dummy] Selesai dalam ${((Date.now() - startedAt) / 1000).toFixed(1)} detik.`);
console.log(`  Pelanggan dummy : ${customerRows.length}`);
console.log(`  Order dummy     : ${insertedOrders.length} (no_nota berawalan DMY-) • ${itemsPerOrder || 'acak 1-4'} item/order`);
console.log(`  Pesan WA dummy  : ${waCreated}`);
console.log(`  Absensi dummy   : ${attSessions} sesi + ${attLeaves} cuti/izin`);
console.log(`  Bersihkan nanti : npm run db:seed:dummy -- --clean-only\n`);
await pool.end();
process.exit(0);
