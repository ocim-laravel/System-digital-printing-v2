import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { buildAdvertisingSeed } from './advertising-seed.js';

const hash = (value) => bcrypt.hashSync(value, 10);
const token = (prefix = '') => prefix + crypto.randomBytes(18).toString('hex');

const now = new Date();
const dstr = (d) => d.toISOString().slice(0, 10);
const dateOffset = (days) => {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return dstr(d);
};
const dt = (days, hour = 9, minute = 30) =>
  `${dateOffset(days)} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
const nowSql = () => {
  const d = new Date();
  return `${dstr(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
};
const todaySql = () => dstr(new Date());

function inferMaterialType(productName = '') {
  const name = String(productName).toLowerCase();
  if (name.includes('one way')) return 'One Way Vision';
  if (name.includes('sticker') || name.includes('stiker')) return 'Sticker Vinyl';
  if (name.includes('albatros')) return 'Albatros';
  if (name.includes('backdrop')) return 'Backdrop';
  if (name.includes('flexi') || name.includes('spanduk') || name.includes('banner')) return 'Flexi Banner';
  return 'Lainnya';
}

function createInitialState() {
  const tables = {
    users: [],
    customers: [],
    products: [],
    finishings: [],
    orders: [],
    order_items: [],
    order_attachments: [],
    order_previews: [],
    finishing_checks: [],
    payments: [],
    design_revisions: [],
    materials: [],
    offcuts: [],
    material_movements: [],
    print_groups: [],
    print_group_items: [],
    print_runs: [],
    packing: [],
    timeline: [],
    notifications: [],
    wa_messages: [],
    wa_chats: [],
    wa_chat_messages: [],
    attendance: [],
    payrolls: [],
    settings: [],
    audit_logs: [],
    advertising_orders: [],
    advertising_tasks: [],
  };

  const seq = {};
  const nextId = (table) => {
    seq[table] = (seq[table] || 0) + 1;
    return seq[table];
  };
  const push = (table, row) => {
    const id = row.id ?? nextId(table);
    seq[table] = Math.max(seq[table] || 0, id);
    const full = { id, ...row };
    tables[table].push(full);
    return full;
  };

  // Settings
  const defaultSettings = {
    company_name: 'Reffo Digital Printing',
    company_tagline: 'Cetak cepat, hasil tajam, pelayanan reffo.',
    company_address: 'Jl. Raya Digital Printing No. 88, Malang, Jawa Timur',
    company_phone: '0812-3456-7890',
    company_email: 'hello@reffo.id',
    company_bank: 'BCA 1234567890 a.n. Reffo Digital Printing',
    tax_percent: '0',
    invoice_prefix: 'INV',
    wa_signature: 'Terima kasih telah mempercayakan cetakan Anda kepada Reffo Digital Printing.',
    app_url: process.env.APP_URL || 'http://localhost:3000',
    low_stock_m: '5',
    payroll_approved: '1',
    wa_auto_due_enabled: '0',
    wa_auto_due_days_before: '0',
    wa_auto_due_include_overdue: '1',
    wa_auto_due_hour: '09:00',
    wa_auto_due_cooldown_days: '1',
    wa_auto_due_template: 'Halo *{nama}* 👋\nKami ingin mengingatkan tagihan nota *{no_nota}* jatuh tempo pada *{jatuh_tempo}*.\nTotal: {total}\nDibayar: {dibayar}\nSisa tagihan: *{sisa}*\n\nDetail nota:\n{link_nota}\n\nJika sudah melakukan pembayaran, mohon abaikan pesan ini.',
  };
  for (const [setting_key, value] of Object.entries(defaultSettings)) {
    tables.settings.push({ setting_key, value });
  }

  // Users
  const users = [
    ['Super Admin', 'superadmin@reffo.id', 'admin123', 'super_admin', '081200000001', 0],
    ['Owner Reffo', 'owner@reffo.id', 'owner123', 'owner', '081200000002', 0],
    ['Admin Produksi', 'admin@reffo.id', 'admin123', 'admin', '081200000003', 4500000],
    ['Dimas Desainer', 'designer@reffo.id', 'designer123', 'desainer', '081200000004', 4200000],
    ['Raka Operator', 'operator@reffo.id', 'operator123', 'operator_cetak', '081200000005', 4300000],
    ['Sari Finishing', 'finishing@reffo.id', 'finishing123', 'finishing', '081200000006', 4000000],
    ['Rudi Advertising', 'advertising@reffo.id', 'advertising123', 'advertising', '081200000007', 4300000],
  ];
  for (const [name, email, password, role, phone, base_salary] of users) {
    push('users', { name, email, password: hash(password), role, phone, base_salary, active: 1, created_at: dt(-10, 8) });
  }

  // Products
  const products = [
    ['Flexi Banner 280gr', 'meteran', 'm2', 25000, 12000, 0, 0, 'Bahan flexi outdoor 280gr'],
    ['Spanduk Flexi China', 'meteran', 'm2', 18000, 8500, 0, 0, 'Ekonomis untuk spanduk promosi'],
    ['Sticker Vinyl', 'meteran', 'm2', 65000, 32000, 0, 0, 'Stiker vinyl tahan air'],
    ['One Way Vision', 'meteran', 'm2', 95000, 52000, 0, 0, 'Stiker kaca perforated'],
    ['Albatros', 'meteran', 'm2', 70000, 38000, 0, 0, 'Bahan premium indoor'],
    ['Backdrop Indoor', 'meteran', 'm2', 45000, 22000, 0, 0, 'Backdrop event indoor'],
    ['X-Banner 60x160', 'satuan', 'pcs', 85000, 48000, 12, 3, 'Termasuk rangka X dan cetak'],
    ['Roll Up Banner 85x200', 'satuan', 'pcs', 350000, 210000, 6, 2, 'Termasuk rangka roll up'],
    ['Kartu Nama (1 box)', 'satuan', 'box', 75000, 35000, 20, 5, 'Isi 100 lembar, art carton 260gr'],
    ['Sticker Ritrama', 'meteran', 'm2', 80000, 42000, 0, 0, 'Stiker premium Jerman'],
  ];
  for (const [name, category, unit, price, cost, stock, min_stock, description] of products) {
    push('products', { name, category, unit, price, cost, stock, min_stock, description, active: 1, created_at: dt(-10, 8) });
  }

  // Finishings
  const finishings = [
    ['Tanpa Finishing', 0, 0, 0, 0, 0, 'pcs', 'Potong rapi standar'],
    ['Mata Ayam', 0, 0, 0, 0, 5000, 'pcs', 'Pemasangan mata ayam setiap 50 cm'],
    ['Selongsong', 0, 0, 4, 4, 7500, 'm2', 'Selongsong atas bawah untuk spanduk'],
    ['Jahit Keliling', 3, 3, 3, 3, 12000, 'm2', 'Jahit keliling + selongsong'],
    ['Laminasi Glossy', 0, 0, 0, 0, 18000, 'm2', 'Laminasi doff/glossy'],
    ['Mata Ikan + Selongsong', 0, 0, 3, 3, 10000, 'm2', 'Finishing spanduk outdoor'],
    ['Potong Press', 0, 0, 0, 0, 4000, 'pcs', 'Potong presisi + press'],
    ['Frame Aluminium', 1, 1, 1, 1, 45000, 'm2', 'Frame aluminium + akrilik'],
  ];
  for (const [name, extra_left_cm, extra_right_cm, extra_top_cm, extra_bottom_cm, price, price_unit, description] of finishings) {
    push('finishings', { name, extra_left_cm, extra_right_cm, extra_top_cm, extra_bottom_cm, price, price_unit, description, active: 1 });
  }

  // Customers
  const customers = [
    ['CUST-001', 'Budi Santoso', '6281234567890', 'budi@majubersama.co.id', 'PT Maju Bersama', 'Jl. Soekarno Hatta No. 21, Malang', 'prioritas', 'demo-cust-maju', 'Langganan event perusahaan'],
    ['CUST-002', 'Sinta Dewi', '6282234567891', 'sinta@kreatifmedia.id', 'CV Kreatif Media', 'Jl. Ijen No. 45, Malang', 'reseller', 'demo-cust-kreatif', 'Reseller agensi'],
    ['CUST-003', 'Ahmad Fauzi', '6283234567892', null, 'Toko Berkah Jaya', 'Pasar Gadang Blok C-12, Malang', 'umum', 'demo-cust-berkah', null],
    ['CUST-004', 'Dewi Lestari', '6284234567893', 'dewi@nusantara.ac.id', 'Universitas Nusantara', 'Jl. Veteran No. 10, Malang', 'prioritas', 'demo-cust-nusantara', 'Order melalui bagian umum'],
    ['CUST-005', 'Rina Maharani', '6285234567894', null, 'Restoran Selera Nusantara', 'Jl. Semeru No. 8, Malang', 'umum', 'demo-cust-selera', null],
    ['CUST-006', 'Joko Prasetyo', '6286234567895', null, 'Komunitas Lari Sehat', 'Perum Griya Asri Blok B7, Malang', 'umum', 'demo-cust-lari', 'Event fun run 2026'],
  ];
  for (const [code, name, phone, email, company, address, category, access_token, notes] of customers) {
    push('customers', { code, name, phone, email, company, address, category, access_token, notes, created_at: dt(-10, 8) });
  }

  // Materials
  const materials = [
    ['FLEXI-127', 'Flexi 280gr 1.27m', 'Flexi Banner', 1.27, 50, 42.5, 18500],
    ['FLEXI-150', 'Flexi 280gr 1.50m', 'Flexi Banner', 1.5, 50, 37.8, 21000],
    ['FLEXI-320', 'Flexi 280gr 3.20m', 'Flexi Banner', 3.2, 50, 46.2, 42000],
    ['STICKER-127', 'Sticker Vinyl 1.27m', 'Sticker Vinyl', 1.27, 50, 31.4, 38000],
    ['OWV-127', 'One Way Vision 1.27m', 'One Way Vision', 1.27, 50, 47.6, 56000],
    ['ALBA-150', 'Albatros 1.50m', 'Albatros', 1.5, 50, 41.2, 41000],
    ['BACKDROP-320', 'Backdrop Indoor 3.20m', 'Backdrop', 3.2, 30, 24.5, 26000],
  ];
  for (const [code, name, type, width_m, initial_length_m, remaining_length_m, price_per_m] of materials) {
    push('materials', { code, name, type, width_m, initial_length_m, remaining_length_m, price_per_m, active: 1, created_at: dt(-10, 8), updated_at: dt(-1, 8) });
  }

  // Offcuts
  const offcuts = [
    [1, 'OFF-FLEXI-001', 'Flexi Banner', 0.62, 3.5, 'tersedia', 'Sisa potongan spanduk 3m'],
    [1, 'OFF-FLEXI-002', 'Flexi Banner', 0.95, 1.8, 'tersedia', null],
    [2, 'OFF-FLEXI-003', 'Flexi Banner', 0.7, 2.2, 'tersedia', 'Sisa event kampus'],
    [4, 'OFF-STICKER-001', 'Sticker Vinyl', 0.5, 4.0, 'tersedia', 'Sisa stiker kemasan'],
    [5, 'OFF-OWV-001', 'One Way Vision', 0.55, 1.5, 'tersedia', null],
  ];
  for (const [material_id, code, type, width_m, length_m, status, note] of offcuts) {
    push('offcuts', { material_id, code, type, width_m, length_m, status, note, created_at: dt(-5, 9) });
  }

  const insertOrder = (data, items, timelineRows, payments = []) => {
    const order = push('orders', {
      no_nota: data.no_nota,
      customer_id: data.customer_id,
      created_by: 3,
      designer_id: data.designer_id ?? null,
      operator_id: data.operator_id ?? null,
      finisher_id: data.finisher_id ?? null,
      status: data.status,
      payment_status: data.payment_status,
      design_status: data.design_status,
      subtotal: 0,
      discount: data.discount ?? 0,
      tax_percent: 0,
      tax_amount: 0,
      total: 0,
      paid: data.paid ?? 0,
      priority: data.priority ?? 'normal',
      notes: data.notes ?? null,
      design_brief: data.design_brief ?? null,
      attachment_brief: null,
      customer_file_note: null,
      due_date: dateOffset(data.due_days ?? 5),
      deadline: dateOffset(data.deadline_days ?? 3),
      approval_token: data.approval_token ?? token('acc-'),
      nota_token: data.nota_token ?? token('nt-'),
      verify_token: data.verify_token ?? token('ver-'),
      approved_name: data.approved_name ?? null,
      approved_at: data.approved_at ?? null,
      revision_note: data.revision_note ?? null,
      pickup_name: null,
      pickup_phone: null,
      pickup_note: null,
      pickup_photo: null,
      picked_up_at: data.picked_up_at ?? null,
      completed_at: data.completed_at ?? null,
      created_at: dt(data.created_days ?? 0, data.created_hour ?? 9),
      updated_at: dt(data.created_days ?? 0, data.created_hour ?? 9),
    });

    for (const item of items) {
      const product = tables.products.find((prod) => prod.name === item.product);
      const finishing = tables.finishings.find((fin) => fin.name === item.finishing);
      const width = item.width ?? 0;
      const height = item.height ?? 0;
      const base = product.category === 'meteran' ? width * height * item.qty * product.price : item.qty * product.price;
      const finishCost = finishing ? (finishing.price_unit === 'm2' ? width * height * item.qty * finishing.price : item.qty * finishing.price) : 0;
      const st = item.status ?? 'menunggu_desain';
      push('order_items', {
        order_id: order.id,
        product_id: product.id,
        material_type: inferMaterialType(product.name),
        name: item.name ?? product.name,
        finishing_id: finishing ? finishing.id : null,
        width_m: width,
        height_m: height,
        qty: item.qty,
        printed_qty: item.printed_qty ?? 0,
        unit_price: product.price,
        finishing_cost: finishCost,
        subtotal: base + finishCost,
        notes: item.notes ?? null,
        status: st,
        preview_url: item.preview ?? null,
        file_print: item.file ?? null,
        design_note: null,
        revision_count: item.revision_count ?? 0,
        tiff_downloaded_at: ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'selesai'].includes(st) ? dt(data.created_days ?? 0, 11) : null,
        download_count: 0,
        created_at: dt(data.created_days ?? 0, data.created_hour ?? 9),
        updated_at: dt(data.created_days ?? 0, data.created_hour ?? 9),
      });
    }

    for (const t of timelineRows) {
      push('timeline', {
        order_id: order.id,
        stage: t.stage,
        title: t.title,
        description: t.desc ?? null,
        actor_id: null,
        actor_name: t.actor ?? 'Sistem',
        preview_url: t.preview_url ?? null,
        preview_version: t.preview_version ?? null,
        event_tag: t.event_tag ?? null,
        created_at: dt(t.days ?? data.created_days ?? 0, t.hour ?? 10, t.minute ?? 0),
      });
    }

    for (const pay of payments) {
      push('payments', {
        order_id: order.id,
        amount: pay.amount,
        method: pay.method ?? 'Transfer',
        date: dateOffset(pay.days ?? 0),
        note: pay.note ?? 'Pembayaran',
        proof_url: null,
        status: 'aktif',
        void_reason: null,
        voided_by: null,
        voided_at: null,
        created_by: 3,
        created_at: dt(pay.days ?? 0, 13),
      });
    }

    return order.id;
  };

  insertOrder(
    { no_nota: 'INV-260201-001', customer_id: 1, status: 'baru', payment_status: 'belum_lunas', design_status: 'belum', due_days: 7, deadline_days: 2, created_days: 0, created_hour: 8, notes: 'Mohon desain dibuat 2 alternatif.', design_brief: 'Banner event gathering PT Maju Bersama, warna biru navy + emas.', approval_token: 'acc-demo-maju-001' },
    [
      { product: 'Flexi Banner 280gr', name: 'Banner Gathering 3x1m', finishing: 'Mata Ayam', width: 3, height: 1, qty: 1 },
      { product: 'Sticker Vinyl', name: 'Sticker Logo Meja', finishing: 'Potong Press', width: 0.3, height: 0.3, qty: 20 },
    ],
    [{ stage: 'order', title: 'Order dibuat', desc: 'Order masuk dari Admin Produksi', actor: 'Admin Produksi' }],
  );

  insertOrder(
    { no_nota: 'INV-260201-002', customer_id: 2, designer_id: 4, status: 'desain', payment_status: 'dp', design_status: 'proses', paid: 850000, due_days: 5, deadline_days: 1, created_days: -1, created_hour: 10, notes: 'X-Banner untuk booth pameran.', design_brief: 'Desain clean, dominan putih dan oranye, logo Kreatif Media.', approval_token: 'acc-demo-kreatif-002' },
    [
      { product: 'X-Banner 60x160', name: 'X-Banner Booth A', finishing: 'Tanpa Finishing', qty: 10, status: 'proses_desain', preview: null },
      { product: 'X-Banner 60x160', name: 'X-Banner Booth B', finishing: 'Tanpa Finishing', qty: 10, status: 'proses_desain', preview: null },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'DP diterima Rp850.000', actor: 'Admin Produksi', days: -1, hour: 10 },
      { stage: 'desain', title: 'Desain diterima Dimas', desc: 'Desainer mulai mengerjakan desain', actor: 'Dimas Desainer', days: -1, hour: 11 },
    ],
    [{ amount: 850000, method: 'Transfer', days: -1, note: 'DP 50%' }],
  );

  insertOrder(
    { no_nota: 'INV-260201-003', customer_id: 4, designer_id: 4, status: 'menunggu_acc', payment_status: 'belum_lunas', design_status: 'menunggu_acc', due_days: 6, deadline_days: 2, created_days: -2, created_hour: 9, notes: 'Untuk kegiatan dies natalis.', design_brief: 'Backdrop panggung + spanduk gate, tema dies natalis ke-25.', approval_token: 'acc-demo-nusantara-003' },
    [
      { product: 'Spanduk Flexi China', name: 'Spanduk Gate Dies Natalis', finishing: 'Mata Ikan + Selongsong', width: 6, height: 1, qty: 1, status: 'menunggu_acc', preview: '/uploads/demo-preview-1.png' },
      { product: 'Backdrop Indoor', name: 'Backdrop Panggung', finishing: 'Laminasi Glossy', width: 4, height: 2.5, qty: 1, status: 'menunggu_acc', preview: '/uploads/demo-preview-2.png' },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'Order dies natalis Universitas Nusantara', actor: 'Admin Produksi', days: -2, hour: 9 },
      { stage: 'desain', title: 'Desain diterima', desc: 'Dikerjakan oleh Dimas Desainer', actor: 'Dimas Desainer', days: -2, hour: 10 },
      { stage: 'acc', title: 'Preview dikirim ke pelanggan', desc: 'Menunggu persetujuan pelanggan via WhatsApp', actor: 'Dimas Desainer', days: -1, hour: 14 },
    ],
    [{ amount: 500000, method: 'QRIS', days: -1, note: 'DP awal' }],
  );

  insertOrder(
    { no_nota: 'INV-260201-004', customer_id: 5, designer_id: 4, status: 'siap_cetak', payment_status: 'lunas', design_status: 'siap_cetak', paid: 962500, due_days: 3, deadline_days: 1, created_days: -3, created_hour: 13, notes: 'Banner promo menu baru.', design_brief: 'Foto menu, warna hangat, teks besar.', approval_token: 'acc-demo-selera-004', approved_name: 'Rina Maharani', approved_at: dt(-1, 16) },
    [
      { product: 'Flexi Banner 280gr', name: 'Banner Promo Menu', finishing: 'Mata Ayam', width: 2, height: 1, qty: 2, status: 'siap_cetak', preview: '/uploads/demo-preview-3.png', file: '/uploads/demo-cetak-resto.tif' },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'Pembayaran lunas', actor: 'Admin Produksi', days: -3, hour: 13 },
      { stage: 'desain', title: 'Desain disetujui pelanggan', desc: 'ACC via halaman self service', actor: 'Rina Maharani', days: -1, hour: 16 },
      { stage: 'desain', title: 'File cetak TIF siap', desc: 'File cetak diunggah desainer', actor: 'Dimas Desainer', days: -1, hour: 17 },
    ],
    [{ amount: 962500, method: 'Transfer', days: -3, note: 'Lunas' }],
  );

  const order5 = insertOrder(
    { no_nota: 'INV-260201-005', customer_id: 3, designer_id: 4, operator_id: 5, status: 'antrean_cetak', payment_status: 'dp', design_status: 'siap_cetak', paid: 500000, due_days: 2, deadline_days: 1, created_days: -4, created_hour: 9, notes: 'Spanduk toko dan stiker promo.', design_brief: 'Spanduk promo akhir tahun, warna merah kuning.', approval_token: 'acc-demo-berkah-005', approved_name: 'Ahmad Fauzi', approved_at: dt(-2, 10) },
    [
      { product: 'Flexi Banner 280gr', name: 'Spanduk Promo Akhir Tahun', finishing: 'Mata Ikan + Selongsong', width: 3, height: 1.5, qty: 1, status: 'antrean_cetak', preview: '/uploads/demo-preview-1.png', file: '/uploads/demo-cetak-berkah.tif', printed_qty: 0 },
      { product: 'Sticker Vinyl', name: 'Sticker Promo Kemasan', finishing: 'Potong Press', width: 0.5, height: 0.5, qty: 10, status: 'antrean_cetak', preview: '/uploads/demo-preview-2.png', file: '/uploads/demo-cetak-berkah.tif', printed_qty: 0 },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'DP Rp500.000 diterima', actor: 'Admin Produksi', days: -4, hour: 9 },
      { stage: 'desain', title: 'Desain disetujui', desc: 'ACC pelanggan', actor: 'Ahmad Fauzi', days: -2, hour: 10 },
      { stage: 'cetak', title: 'Order diterima operator', desc: 'File TIF berhasil diunduh', actor: 'Raka Operator', days: -1, hour: 8 },
      { stage: 'cetak', title: 'Menunggu proses cetak', desc: 'Grup CETAK-260201-001 siap diproses di mesin', actor: 'Raka Operator', days: 0, hour: 8 },
    ],
    [{ amount: 500000, method: 'Tunai', days: -4, note: 'DP' }],
  );

  const grp = push('print_groups', {
    code: 'CETAK-260201-001',
    name: 'Spanduk & Stiker Berkah',
    material_id: 3,
    operator_id: 5,
    status: 'menunggu',
    total_netto_m2: 10.5,
    total_used_m2: 12.6,
    notes: 'Gabungan bahan flexi + sticker',
    created_at: dt(-1, 8),
    started_at: dt(0, 8),
    completed_at: null,
  });
  const items5 = tables.order_items.filter((i) => i.order_id === order5);
  push('print_group_items', { group_id: grp.id, order_item_id: items5[0].id, qty: 1, net_width_m: 3, net_height_m: 1.5, gross_width_m: 3, gross_height_m: 1.58, netto_m2: 4.5, status: 'menunggu', created_at: dt(-1, 8) });
  push('print_group_items', { group_id: grp.id, order_item_id: items5[1].id, qty: 10, net_width_m: 0.5, net_height_m: 0.5, gross_width_m: 0.5, gross_height_m: 0.5, netto_m2: 0.25, status: 'menunggu', created_at: dt(-1, 8) });

  insertOrder(
    { no_nota: 'INV-260201-006', customer_id: 6, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'antrean_finishing', payment_status: 'lunas', design_status: 'siap_cetak', paid: 350000, due_days: 2, deadline_days: 1, created_days: -5, created_hour: 11, notes: 'Spanduk untuk event fun run.', design_brief: 'Warna cerah, ilustrasi pelari, logo komunitas.', approval_token: 'acc-demo-lari-006', approved_name: 'Joko Prasetyo', approved_at: dt(-3, 9) },
    [
      { product: 'Spanduk Flexi China', name: 'Spanduk Event Fun Run', finishing: 'Mata Ikan + Selongsong', width: 4, height: 1, qty: 2, status: 'antrean_finishing', preview: '/uploads/demo-preview-3.png', file: '/uploads/demo-cetak-lari.tif', printed_qty: 2 },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'Lunas via transfer', actor: 'Admin Produksi', days: -5, hour: 11 },
      { stage: 'desain', title: 'Desain disetujui', desc: 'ACC pelanggan', actor: 'Joko Prasetyo', days: -3, hour: 9 },
      { stage: 'cetak', title: 'Cetak selesai', desc: '2 pcs berhasil dicetak, efisiensi 78%', actor: 'Raka Operator', days: -1, hour: 15 },
    ],
    [{ amount: 350000, method: 'Transfer', days: -5, note: 'Lunas' }],
  );

  insertOrder(
    { no_nota: 'INV-260201-007', customer_id: 1, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'siap_diambil', payment_status: 'lunas', design_status: 'siap_cetak', paid: 1050000, due_days: 1, deadline_days: 1, created_days: -6, created_hour: 10, notes: 'Roll up untuk resepsionis.', design_brief: 'Roll up company profile, warna biru navy.', approval_token: 'acc-demo-maju-007', approved_name: 'Budi Santoso', approved_at: dt(-4, 11) },
    [
      { product: 'Roll Up Banner 85x200', name: 'Roll Up Resepsionis', finishing: 'Tanpa Finishing', qty: 3, status: 'selesai', preview: '/uploads/demo-preview-2.png', file: '/uploads/demo-cetak-maju.tif', printed_qty: 3 },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'Lunas via transfer', actor: 'Admin Produksi', days: -6, hour: 10 },
      { stage: 'desain', title: 'Desain disetujui', desc: 'ACC pelanggan', actor: 'Budi Santoso', days: -4, hour: 11 },
      { stage: 'cetak', title: 'Cetak selesai', desc: '3 pcs selesai', actor: 'Raka Operator', days: -3, hour: 14 },
      { stage: 'finishing', title: 'Finishing selesai', desc: 'Packing selesai, siap diambil', actor: 'Sari Finishing', days: -1, hour: 10 },
    ],
    [{ amount: 1050000, method: 'Transfer', days: -6, note: 'Lunas' }],
  );

  insertOrder(
    { no_nota: 'INV-260201-008', customer_id: 2, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'selesai', payment_status: 'lunas', design_status: 'siap_cetak', paid: 750000, due_days: 0, deadline_days: 0, created_days: -8, created_hour: 9, notes: 'Kartu nama staf.', design_brief: 'Kartu nama minimalis, emboss nama.', approval_token: 'acc-demo-kreatif-008', approved_name: 'Sinta Dewi', approved_at: dt(-6, 10), picked_up_at: dt(-1, 16), completed_at: dt(-1, 16) },
    [
      { product: 'Kartu Nama (1 box)', name: 'Kartu Nama Kreatif Media', finishing: 'Tanpa Finishing', qty: 10, status: 'selesai', preview: '/uploads/demo-preview-3.png', file: '/uploads/demo-cetak-kreatif.tif', printed_qty: 10 },
    ],
    [
      { stage: 'order', title: 'Order dibuat', desc: 'Lunas via transfer', actor: 'Admin Produksi', days: -8, hour: 9 },
      { stage: 'desain', title: 'Desain disetujui', desc: 'ACC pelanggan', actor: 'Sinta Dewi', days: -6, hour: 10 },
      { stage: 'cetak', title: 'Cetak selesai', desc: '10 box kartu nama', actor: 'Raka Operator', days: -4, hour: 14 },
      { stage: 'finishing', title: 'Finishing selesai', desc: 'Packing rapi', actor: 'Sari Finishing', days: -3, hour: 11 },
      { stage: 'selesai', title: 'Pesanan diambil', desc: 'Diambil oleh Sinta Dewi, bukti foto tersimpan', actor: 'Admin Produksi', days: -1, hour: 16 },
    ],
    [{ amount: 750000, method: 'Transfer', days: -8, note: 'Lunas' }],
  );

  push('packing', { order_id: 7, photo_url: '/uploads/demo-packing.png', note: 'Sudah dipacking rapi, 3 roll up dalam 1 kemasan.', packed_by: 6, created_at: dt(-1, 10) });
  push('packing', { order_id: 8, photo_url: '/uploads/demo-packing.png', note: '10 box kartu nama dimasukkan ke paper bag.', packed_by: 6, created_at: dt(-3, 11) });
  push('timeline', { order_id: 7, stage: 'selesai', title: 'Packing selesai', description: 'Bukti foto packing tersimpan', actor_id: null, actor_name: 'Sari Finishing', created_at: dt(-1, 10) });
  push('timeline', { order_id: 8, stage: 'selesai', title: 'Pesanan diambil', description: 'Diambil oleh Sinta Dewi', actor_id: null, actor_name: 'Admin Produksi', created_at: dt(-1, 16) });
  push('timeline', { order_id: 8, stage: 'selesai', title: 'Packing selesai', description: 'Bukti foto packing tersimpan', actor_id: null, actor_name: 'Sari Finishing', created_at: dt(-3, 11) });

  push('design_revisions', { order_id: 3, note: 'Tulisan tanggal dies natalis kurang besar, mohon diperjelas.', requested_by: 'Dewi Lestari', source: 'pelanggan', status: 'selesai', created_by: null, seen_by_designer_at: dt(-1, 15), resolved_at: dt(-1, 15), created_at: dt(-1, 15) });
  const order3 = tables.orders.find((o) => o.id === 3);
  if (order3) order3.revision_note = 'Tulisan tanggal dies natalis kurang besar, mohon diperjelas.';

  const notifs = [
    ['desainer', null, 'Order baru menunggu desain', 'INV-260201-001 dari PT Maju Bersama perlu didesain.', 'order', '/design'],
    ['admin', null, 'Preview menunggu ACC pelanggan', 'INV-260201-003 sudah dikirim ke pelanggan via WhatsApp.', 'acc', '/orders/3'],
    ['operator_cetak', null, 'Order siap cetak', 'INV-260201-004 sudah siap dan file TIF dapat diunduh.', 'print', '/operator'],
    ['finishing', null, 'Order menunggu finishing', 'INV-260201-006 siap masuk proses finishing.', 'finishing', '/finishing'],
    ['admin', null, 'Order siap diambil', 'INV-260201-007 sudah dipacking dan siap diambil pelanggan.', 'pickup', '/orders/7'],
    ['owner', null, 'Laporan produksi mingguan tersedia', 'Ringkasan performa produksi dan pendapatan dapat dilihat di halaman laporan.', 'report', '/reports'],
    ['advertising', null, 'Survei outlet menunggu pengukuran', 'SRV-202612-001 perlu diukur di lokasi outlet.', 'info', '/advertising/tasks'],
  ];
  for (const [target_role, user_id, title, message, type, link] of notifs) {
    push('notifications', { target_role, user_id, title, message, type, link, read_at: null, created_at: dt(0, 8) });
  }

  for (const uid of [3, 4, 5, 6]) {
    for (let i = -5; i <= 0; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      if (d.getDay() === 0) continue;
      push('attendance', {
        user_id: uid,
        date: dstr(d),
        check_in: i === 0 ? '08:02:00' : '08:00:00',
        check_out: i === 0 ? null : '17:05:00',
        status: 'hadir',
        note: null,
        created_by: 3,
        created_at: dt(i, 8),
      });
    }
  }

  const ym = now.toISOString().slice(0, 7);
  push('payrolls', { user_id: 4, period: ym, base_salary: 4200000, allowance: 350000, deduction: 0, total: 4550000, status: 'diajukan', note: 'Insentif desain bulan ini', approved_by: null, approved_at: null, paid_at: null, created_by: 3, created_at: dt(-1, 10) });
  push('payrolls', { user_id: 5, period: ym, base_salary: 4300000, allowance: 250000, deduction: 0, total: 4550000, status: 'draft', note: 'Menunggu rekap produksi', approved_by: null, approved_at: null, paid_at: null, created_by: 3, created_at: dt(-1, 10) });

  push('wa_messages', {
    order_id: 3,
    customer_id: 4,
    phone: '6284234567893',
    template: 'preview_acc',
    message: 'Halo Dewi, preview desain INV-260201-003 sudah siap. Silakan cek dan setujui melalui link berikut.',
    wa_url: 'https://wa.me/6284234567893?text=Preview%20desain',
    status: 'pending',
    source: 'design',
    error_message: null,
    sent_at: null,
    created_by: 4,
    created_at: dt(-1, 14),
  });

  // Active order previews
  for (const order of tables.orders) {
    const withPreview = tables.order_items.find((it) => it.order_id === order.id && it.preview_url);
    if (withPreview) {
      push('order_previews', {
        order_id: order.id,
        file_url: withPreview.preview_url,
        note: 'Preview desain order',
        version: 1,
        is_active: 1,
        created_by: order.designer_id,
        created_at: order.created_at,
      });
    }
  }

  // Update order totals
  for (const order of tables.orders) {
    const subtotal = tables.order_items.filter((i) => i.order_id === order.id).reduce((s, i) => s + Number(i.subtotal), 0);
    const paid = tables.payments.filter((p) => p.order_id === order.id && p.status !== 'void').reduce((s, p) => s + Number(p.amount), 0);
    const total = subtotal - Number(order.discount || 0);
    const payment_status = paid >= total && total > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';
    order.subtotal = subtotal;
    order.total = total;
    order.paid = paid;
    order.payment_status = payment_status;
  }

  const advSeed = buildAdvertisingSeed();
  for (const o of advSeed.orders) {
    tables.advertising_orders.push({
      id: o.id,
      spk_number: o.spk_number,
      source: o.source,
      printing_order_id: o.printing_order_id ?? null,
      printing_no_nota: o.printing_no_nota ?? null,
      survey_task_id: o.survey_task_id ?? null,
      customer_id: o.customer_id ?? null,
      customer_name: o.customer_name,
      customer_company: o.customer_company ?? null,
      customer_phone: o.customer_phone ?? null,
      location_address: o.location_address,
      maps_url: o.maps_url ?? null,
      pic_name: o.pic_name ?? null,
      pic_phone: o.pic_phone ?? null,
      service_type: o.service_type,
      mode: o.mode,
      status: o.status,
      frame_production: o.frame_production ? 1 : 0,
      is_revisual: o.is_revisual ? 1 : 0,
      survey_notes: o.survey_notes ?? null,
      deadline: o.deadline ?? null,
      repeat_saved: o.repeat_saved ? 1 : 0,
      payload_json: JSON.stringify({
        items: o.items || [],
        schedule: o.schedule || { team_ids: [] },
        revision_logs: o.revision_logs || [],
        photos: o.photos || [],
        pins: o.pins || [],
      }),
      created_by: null,
      completed_at: o.completed_at ?? null,
      created_at: o.created_at,
      updated_at: o.updated_at,
    });
  }
  for (const t of advSeed.tasks) {
    tables.advertising_tasks.push({
      id: t.id,
      code: t.code,
      type: t.type,
      status: t.status,
      title: t.title,
      customer_id: t.customer_id ?? null,
      customer_name: t.customer_name,
      customer_company: t.customer_company ?? null,
      customer_phone: t.customer_phone ?? null,
      location_address: t.location_address,
      maps_url: t.maps_url ?? null,
      pic_name: t.pic_name ?? null,
      pic_phone: t.pic_phone ?? null,
      assigned_staff_id: t.assigned_staff_id ?? null,
      scheduled_date: t.scheduled_date,
      notes: t.notes ?? null,
      survey_notes: t.survey_notes ?? null,
      linked_adv_id: t.linked_adv_id ?? null,
      linked_printing_order_id: t.linked_printing_order_id ?? null,
      created_by: t.created_by ?? null,
      payload_json: JSON.stringify({
        measured_items: t.measured_items || [],
        photos: t.photos || [],
        sketches: t.sketches || [],
      }),
      created_at: t.created_at,
      updated_at: t.updated_at,
    });
  }

  return { tables, seq, nextId, push };
}

let state = null;
function getState() {
  if (!state) state = createInitialState();
  return state;
}

export function resetMockDb() {
  state = createInitialState();
}

const byId = (arr, id) => arr.find((r) => Number(r.id) === Number(id)) || null;
const fieldRank = (val, order) => {
  const idx = order.indexOf(val);
  return idx === -1 ? order.length : idx;
};
const dateOnly = (v) => String(v || '').slice(0, 10);
const likeMatch = (val, pattern) => {
  if (val == null) return false;
  const regex = new RegExp(
    '^' + String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$',
    'i',
  );
  return regex.test(String(val));
};

export async function mockQuery(rawSql, params = []) {
  const { tables, push } = getState();
  const sql = rawSql.replace(/\s+/g, ' ').trim();
  const low = sql.toLowerCase();

  // ── USERS ──────────────────────────────────────────────────────────────────
  if (low === 'select count(*) as total from users') {
    return [{ total: tables.users.length }];
  }
  if (low === 'select * from users where email=? and active=1') {
    return tables.users.filter((u) => u.email === params[0] && Number(u.active) === 1).map((u) => ({ ...u }));
  }
  if (low.startsWith('select id,name,email,role,phone,base_salary,active,created_at from users where id=?')) {
    return tables.users.filter((u) => u.id === Number(params[0])).map((u) => ({ ...u }));
  }
  if (low === 'select * from users where id=?') {
    return tables.users.filter((u) => u.id === Number(params[0])).map((u) => ({ ...u }));
  }
  if (low === 'update users set password=? where id=?') {
    const u = byId(tables.users, params[1]);
    if (u) u.password = params[0];
    return { affectedRows: u ? 1 : 0 };
  }
  if (low.startsWith('select id,name,email,role,phone,base_salary,active,created_at from users order by field')) {
    const order = ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'];
    return [...tables.users]
      .sort((a, b) => fieldRank(a.role, order) - fieldRank(b.role, order) || a.name.localeCompare(b.name))
      .map(({ password, ...u }) => ({ ...u }));
  }
  if (low.startsWith("select id,name,role,phone,base_salary from users where active=1 and role<>'owner'")) {
    const order = ['admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'];
    return tables.users
      .filter((u) => Number(u.active) === 1 && u.role !== 'owner' && u.role !== 'super_admin')
      .sort((a, b) => fieldRank(a.role, order) - fieldRank(b.role, order) || a.name.localeCompare(b.name))
      .map(({ id, name, role, phone, base_salary }) => ({ id, name, role, phone, base_salary }));
  }
  if (low === "select id,name,role,phone,active from users where role='advertising' and active=1 order by name") {
    return tables.users
      .filter((u) => u.role === 'advertising' && Number(u.active) === 1)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ id, name, role, phone, active }) => ({ id, name, role, phone, active }));
  }
  if (low === 'select id from users where email=?') {
    return tables.users.filter((u) => u.email === params[0]).map((u) => ({ id: u.id }));
  }
  if (low === 'select id from users where email=? and id<>?') {
    return tables.users.filter((u) => u.email === params[0] && u.id !== Number(params[1])).map((u) => ({ id: u.id }));
  }
  if (low.startsWith('insert into users (name,email,password,role,phone,base_salary)')) {
    const row = push('users', {
      name: params[0], email: params[1], password: params[2], role: params[3],
      phone: params[4], base_salary: Number(params[5] || 0), active: 1, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update users set name=?,email=?,role=?,phone=?,base_salary=?,active=? where id=?')) {
    const u = byId(tables.users, params[6]);
    if (u) Object.assign(u, { name: params[0], email: params[1], role: params[2], phone: params[3], base_salary: Number(params[4] || 0), active: Number(params[5]) });
    return { affectedRows: u ? 1 : 0 };
  }

  // ── CUSTOMERS ──────────────────────────────────────────────────────────────
  if (low.startsWith('select c.*, (select count(*) from orders o where o.customer_id=c.id)')) {
    const q = params[0];
    return tables.customers
      .filter((c) => likeMatch(c.name, q) || likeMatch(c.phone, q) || likeMatch(c.company, q) || likeMatch(c.code, q))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((c) => {
        const custOrders = tables.orders.filter((o) => o.customer_id === c.id);
        return {
          ...c,
          order_count: custOrders.length,
          outstanding: custOrders
            .filter((o) => o.payment_status !== 'lunas' && o.status !== 'dibatalkan')
            .reduce((s, o) => s + Math.max(0, Number(o.total) - Number(o.paid)), 0),
          last_order: custOrders.map((o) => o.created_at).sort().pop() || null,
        };
      });
  }
  if (low === 'select * from customers where id=?') {
    return tables.customers.filter((c) => c.id === Number(params[0])).map((c) => ({ ...c }));
  }
  if (low === 'select * from customers where access_token=?') {
    return tables.customers.filter((c) => c.access_token === params[0]).map((c) => ({ ...c }));
  }
  if (low === 'select id, name, phone, company, access_token from customers') {
    return tables.customers.map(({ id, name, phone, company, access_token }) => ({ id, name, phone, company, access_token }));
  }
  if (low.startsWith('select o.id,o.no_nota,o.nota_token,o.status,o.payment_status,o.total,o.paid,o.created_at,o.deadline from orders o where o.customer_id=?')) {
    return tables.orders
      .filter((o) => o.customer_id === Number(params[0]))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map(({ id, no_nota, nota_token, status, payment_status, total, paid, created_at, deadline }) => ({ id, no_nota, nota_token, status, payment_status, total, paid, created_at, deadline }));
  }
  if (low === 'select count(*) as total from customers') {
    return [{ total: tables.customers.length }];
  }
  if (low.startsWith('insert into customers (code,name,phone,email,company,address,category,access_token,notes)')) {
    const row = push('customers', {
      code: params[0], name: params[1], phone: params[2], email: params[3],
      company: params[4], address: params[5], category: params[6], access_token: params[7],
      notes: params[8], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update customers set name=?,phone=?,email=?,company=?,address=?,category=?,notes=? where id=?')) {
    const c = byId(tables.customers, params[7]);
    if (c) Object.assign(c, { name: params[0], phone: params[1], email: params[2], company: params[3], address: params[4], category: params[5], notes: params[6] });
    return { affectedRows: c ? 1 : 0 };
  }
  if (low === 'update customers set access_token=? where id=?') {
    const c = byId(tables.customers, params[1]);
    if (c) c.access_token = params[0];
    return { affectedRows: c ? 1 : 0 };
  }

  // ── PRODUCTS & FINISHINGS ──────────────────────────────────────────────────
  if (low === 'select * from products order by active desc, name') {
    return [...tables.products].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)).map((p) => ({ ...p }));
  }
  if (low === 'select * from products where active=1') {
    return tables.products.filter((p) => Number(p.active) === 1).map((p) => ({ ...p }));
  }
  if (low === 'select * from products where id=?') {
    return tables.products.filter((p) => p.id === Number(params[0])).map((p) => ({ ...p }));
  }
  if (low.startsWith('insert into products (name,category,unit,price,cost,stock,min_stock,description)')) {
    const row = push('products', {
      name: params[0], category: params[1], unit: params[2], price: Number(params[3]),
      cost: Number(params[4]), stock: Number(params[5]), min_stock: Number(params[6]),
      description: params[7], active: 1, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update products set name=?,category=?,unit=?,price=?,cost=?,stock=?,min_stock=?,description=?,active=? where id=?')) {
    const p = byId(tables.products, params[9]);
    if (p) Object.assign(p, {
      name: params[0], category: params[1], unit: params[2], price: Number(params[3]),
      cost: Number(params[4]), stock: Number(params[5]), min_stock: Number(params[6]),
      description: params[7], active: Number(params[8]),
    });
    return { affectedRows: p ? 1 : 0 };
  }
  if (low === 'select * from finishings order by active desc, id') {
    return [...tables.finishings].sort((a, b) => Number(b.active) - Number(a.active) || a.id - b.id).map((f) => ({ ...f }));
  }
  if (low === 'select * from finishings where active=1') {
    return tables.finishings.filter((f) => Number(f.active) === 1).map((f) => ({ ...f }));
  }
  if (low === 'select * from finishings where id=?') {
    return tables.finishings.filter((f) => f.id === Number(params[0])).map((f) => ({ ...f }));
  }
  if (low.startsWith('insert into finishings (name,extra_left_cm,extra_right_cm,extra_top_cm,extra_bottom_cm,price,price_unit,description)')) {
    const row = push('finishings', {
      name: params[0], extra_left_cm: Number(params[1]), extra_right_cm: Number(params[2]),
      extra_top_cm: Number(params[3]), extra_bottom_cm: Number(params[4]),
      price: Number(params[5]), price_unit: params[6], description: params[7], active: 1,
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update finishings set name=?,extra_left_cm=?,extra_right_cm=?,extra_top_cm=?,extra_bottom_cm=?,price=?,price_unit=?,description=?,active=? where id=?')) {
    const f = byId(tables.finishings, params[9]);
    if (f) Object.assign(f, {
      name: params[0], extra_left_cm: Number(params[1]), extra_right_cm: Number(params[2]),
      extra_top_cm: Number(params[3]), extra_bottom_cm: Number(params[4]),
      price: Number(params[5]), price_unit: params[6], description: params[7], active: Number(params[8]),
    });
    return { affectedRows: f ? 1 : 0 };
  }

  // ── MATERIALS & OFFCUTS ────────────────────────────────────────────────────
  if (low.startsWith('select *, round(remaining_length_m*width_m,2) as remaining_m2 from materials')) {
    const activeOnly = low.includes('where active=1');
    return tables.materials
      .filter((m) => !activeOnly || Number(m.active) === 1)
      .sort((a, b) => Number(b.active) - Number(a.active) || a.type.localeCompare(b.type) || a.width_m - b.width_m)
      .map((m) => ({ ...m, remaining_m2: Math.round(Number(m.remaining_length_m) * Number(m.width_m) * 100) / 100 }));
  }
  if (low.startsWith('select * from materials where id=?')) {
    return tables.materials.filter((m) => m.id === Number(params[0])).map((m) => ({ ...m }));
  }
  if (low.startsWith('insert into materials (code,name,type,width_m,initial_length_m,remaining_length_m,price_per_m)')) {
    const row = push('materials', {
      code: params[0], name: params[1], type: params[2], width_m: Number(params[3]),
      initial_length_m: Number(params[4]), remaining_length_m: Number(params[5]),
      price_per_m: Number(params[6]), active: 1, created_at: nowSql(), updated_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'update materials set remaining_length_m=remaining_length_m+?, active=1 where id=?') {
    const m = byId(tables.materials, params[1]);
    if (m) { m.remaining_length_m = Number(m.remaining_length_m) + Number(params[0]); m.active = 1; m.updated_at = nowSql(); }
    return { affectedRows: m ? 1 : 0 };
  }
  if (low === 'update materials set remaining_length_m=?,active=? where id=?') {
    const m = byId(tables.materials, params[2]);
    if (m) { m.remaining_length_m = Number(params[0]); m.active = Number(params[1]); m.updated_at = nowSql(); }
    return { affectedRows: m ? 1 : 0 };
  }
  if (low.startsWith('update materials set code=?,name=?,type=?,width_m=?,remaining_length_m=?,price_per_m=?,active=? where id=?')) {
    const m = byId(tables.materials, params[7]);
    if (m) Object.assign(m, {
      code: params[0], name: params[1], type: params[2], width_m: Number(params[3]),
      remaining_length_m: Number(params[4]), price_per_m: Number(params[5]), active: Number(params[6]), updated_at: nowSql(),
    });
    return { affectedRows: m ? 1 : 0 };
  }
  if (low.startsWith('insert into material_movements')) {
    if (low.includes('offcut_id')) {
      const row = push('material_movements', {
        material_id: params[0], offcut_id: params[1], type: params[2], length_m: Number(params[3]),
        width_m: Number(params[4]), area_m2: Number(params[5]), ref_type: params[6],
        ref_id: low.includes('ref_id') ? params[7] : null,
        note: low.includes('ref_id') ? params[8] : params[7],
        created_by: low.includes('ref_id') ? params[9] : params[8],
        created_at: nowSql(),
      });
      return { insertId: row.id, affectedRows: 1 };
    }
    const row = push('material_movements', {
      material_id: params[0], offcut_id: null, type: params[1], length_m: Number(params[2]),
      width_m: Number(params[3]), area_m2: Number(params[4]), ref_type: params[5], ref_id: null,
      note: params[6], created_by: params[7], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('select mm.*, m.code as material_code, m.name as material_name, u.name as user_name from material_movements')) {
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '80', 10);
    return [...tables.material_movements]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, lim)
      .map((mm) => {
        const m = byId(tables.materials, mm.material_id);
        const u = byId(tables.users, mm.created_by);
        return { ...mm, material_code: m?.code || null, material_name: m?.name || null, user_name: u?.name || null };
      });
  }
  if (low.startsWith('select o.*, m.code as material_code')) {
    const availableOnly = low.includes("where o.status='tersedia'");
    return tables.offcuts
      .filter((o) => !availableOnly || o.status === 'tersedia')
      .sort((a, b) => a.status.localeCompare(b.status) || String(b.created_at).localeCompare(String(a.created_at)))
      .map((o) => {
        const m = byId(tables.materials, o.material_id);
        return { ...o, material_code: m?.code || null, material_type: m?.type || o.type };
      });
  }
  if (low.startsWith('select * from offcuts where id=?')) {
    return tables.offcuts.filter((o) => o.id === Number(params[0])).map((o) => ({ ...o }));
  }
  if (low.startsWith('insert into offcuts')) {
    const row = push('offcuts', {
      material_id: params[0], code: params[1], type: params[2], width_m: Number(params[3]),
      length_m: Number(params[4]), status: 'tersedia', note: params[5], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update offcuts set material_id=?,type=?,width_m=?,length_m=?,status=?,note=? where id=?')) {
    const o = byId(tables.offcuts, params[6]);
    if (o) Object.assign(o, {
      material_id: params[0], type: params[1], width_m: Number(params[2]),
      length_m: Number(params[3]), status: params[4], note: params[5],
    });
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === "update offcuts set status='terpakai' where id=?") {
    const o = byId(tables.offcuts, params[0]);
    if (o) o.status = 'terpakai';
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'delete from offcuts where id=?') {
    tables.offcuts = tables.offcuts.filter((o) => o.id !== Number(params[0]));
    return { affectedRows: 1 };
  }

  // ── NOTIFICATIONS ──────────────────────────────────────────────────────────
  if (low.startsWith('select * from notifications where target_role=?')) {
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '40', 10);
    return tables.notifications
      .filter((n) => n.target_role === params[0] || n.user_id === Number(params[1]) || (n.target_role == null && n.user_id == null))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, lim)
      .map((n) => ({ ...n }));
  }
  if (low.startsWith('select count(*) as total from notifications where read_at is null')) {
    const cnt = tables.notifications.filter(
      (n) => !n.read_at && (n.target_role === params[0] || n.user_id === Number(params[1]) || (n.target_role == null && n.user_id == null)),
    ).length;
    return [{ total: cnt }];
  }
  if (low.startsWith('update notifications set read_at=now() where read_at is null')) {
    for (const n of tables.notifications) {
      if (!n.read_at && (n.target_role === params[0] || n.user_id === Number(params[1]) || (n.target_role == null && n.user_id == null))) {
        n.read_at = nowSql();
      }
    }
    return { affectedRows: 1 };
  }
  if (low === 'update notifications set read_at=now() where id=?') {
    const n = byId(tables.notifications, params[0]);
    if (n) n.read_at = nowSql();
    return { affectedRows: n ? 1 : 0 };
  }
  if (low.startsWith('insert into notifications (target_role,user_id,title,message,type,link)')) {
    const row = push('notifications', {
      target_role: params[0], user_id: params[1], title: params[2], message: params[3],
      type: params[4], link: params[5], read_at: null, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }

  // ── SETTINGS & AUDIT LOGS ──────────────────────────────────────────────────
  if (low === 'select setting_key, value from settings') {
    return tables.settings.map((s) => ({ ...s }));
  }
  if (low.startsWith('insert into settings (setting_key,value) values (?,?) on duplicate key update')) {
    const existing = tables.settings.find((s) => s.setting_key === params[0]);
    if (existing) existing.value = params[1];
    else tables.settings.push({ setting_key: params[0], value: params[1] });
    return { affectedRows: 1 };
  }
  if (low.startsWith('insert into audit_logs')) {
    const isNullUser = low.includes('values (null,');
    const row = isNullUser
      ? push('audit_logs', { user_id: null, user_name: params[0], role: params[1], action: params[2], entity: params[3], entity_id: params[4], detail: params[5], created_at: nowSql() })
      : push('audit_logs', { user_id: params[0], user_name: params[1], role: params[2], action: params[3], entity: params[4], entity_id: params[5], detail: params[6], created_at: nowSql() });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('select * from audit_logs order by')) {
    return [...tables.audit_logs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id).slice(0, 100);
  }

  // ── ORDERS & DETAILS ───────────────────────────────────────────────────────
  if (low.startsWith('select o.*, c.name as customer_name, c.phone as customer_phone, c.email as customer_email')) {
    const o = byId(tables.orders, params[0]);
    if (!o) return [];
    const c = byId(tables.customers, o.customer_id);
    const u = byId(tables.users, o.created_by);
    const d = byId(tables.users, o.designer_id);
    const op = byId(tables.users, o.operator_id);
    const f = byId(tables.users, o.finisher_id);
    return [{
      ...o,
      customer_name: c?.name || '',
      customer_phone: c?.phone || '',
      customer_email: c?.email || null,
      customer_company: c?.company || null,
      customer_address: c?.address || null,
      customer_token: c?.access_token || '',
      customer_category: c?.category || 'umum',
      creator_name: u?.name || null,
      designer_name: d?.name || null,
      operator_name: op?.name || null,
      finisher_name: f?.name || null,
    }];
  }
  if (low.startsWith('select i.*, p.category as product_category')) {
    return tables.order_items
      .filter((i) => i.order_id === Number(params[0]))
      .sort((a, b) => a.id - b.id)
      .map((i) => {
        const p = byId(tables.products, i.product_id);
        const fin = byId(tables.finishings, i.finishing_id);
        return {
          ...i,
          product_category: p?.category || 'meteran',
          product_unit: p?.unit || 'm2',
          finishing_name: fin?.name || null,
          extra_left_cm: fin?.extra_left_cm ?? 0,
          extra_right_cm: fin?.extra_right_cm ?? 0,
          extra_top_cm: fin?.extra_top_cm ?? 0,
          extra_bottom_cm: fin?.extra_bottom_cm ?? 0,
          finishing_price: fin?.price ?? 0,
          finishing_price_unit: fin?.price_unit ?? 'pcs',
        };
      });
  }
  if (low === 'select * from timeline where order_id=? order by created_at asc, id asc') {
    return tables.timeline.filter((t) => t.order_id === Number(params[0])).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id).map((t) => ({ ...t }));
  }
  if (low === "select * from timeline where order_id=? and stage='cetak' order by created_at asc, id asc") {
    return tables.timeline.filter((t) => t.order_id === Number(params[0]) && t.stage === 'cetak').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id).map((t) => ({ ...t }));
  }
  if (low.startsWith('insert into timeline (order_id,stage,title,description,actor_id,actor_name')) {
    const hasMeta = low.includes('preview_url');
    const row = push('timeline', {
      order_id: Number(params[0]),
      stage: params[1],
      title: params[2],
      description: params[3],
      actor_id: params[4],
      actor_name: params[5],
      preview_url: hasMeta ? (params[6] || null) : null,
      preview_version: hasMeta && params[7] != null ? Number(params[7]) : null,
      event_tag: hasMeta ? (params[8] || null) : null,
      created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('select p.*, u.name as user_name')) {
    return tables.payments
      .filter((p) => p.order_id === Number(params[0]))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id)
      .map((p) => ({
        ...p,
        user_name: byId(tables.users, p.created_by)?.name || null,
        voided_by_name: byId(tables.users, p.voided_by)?.name || null,
      }));
  }
  if (low.startsWith("select *, case when seen_by_designer_at is null and status<>'selesai' then 1 else 0 end as is_new from design_revisions")) {
    return tables.design_revisions
      .filter((r) => r.order_id === Number(params[0]))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((r) => ({ ...r, is_new: r.seen_by_designer_at == null && r.status !== 'selesai' ? 1 : 0 }));
  }
  if (low.startsWith('select pk.*, u.name as packed_by_name from packing pk')) {
    return tables.packing
      .filter((pk) => pk.order_id === Number(params[0]))
      .sort((a, b) => b.id - a.id)
      .map((pk) => ({ ...pk, packed_by_name: byId(tables.users, pk.packed_by)?.name || null }));
  }
  if (low.startsWith('select g.*, m.name as material_name, m.code as material_code, u.name as operator_name from print_groups g')) {
    const orderId = Number(params[0]);
    const itemIds = new Set(tables.order_items.filter((i) => i.order_id === orderId).map((i) => i.id));
    const groupIds = new Set(tables.print_group_items.filter((gi) => itemIds.has(gi.order_item_id)).map((gi) => gi.group_id));
    return tables.print_groups
      .filter((g) => groupIds.has(g.id))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((g) => ({
        ...g,
        material_name: byId(tables.materials, g.material_id)?.name || null,
        material_code: byId(tables.materials, g.material_id)?.code || null,
        operator_name: byId(tables.users, g.operator_id)?.name || null,
      }));
  }
  if (low === 'select * from order_attachments where order_id=? order by id asc') {
    return tables.order_attachments.filter((a) => a.order_id === Number(params[0])).sort((a, b) => a.id - b.id);
  }
  if (low.startsWith('select pv.*, u.name as created_by_name from order_previews pv')) {
    return tables.order_previews
      .filter((pv) => pv.order_id === Number(params[0]))
      .sort((a, b) => b.version - a.version || b.id - a.id)
      .map((pv) => ({ ...pv, created_by_name: byId(tables.users, pv.created_by)?.name || null }));
  }
  if (low.startsWith('select fc.*, u.name as checked_by_name from finishing_checks fc')) {
    return tables.finishing_checks
      .filter((fc) => fc.order_id === Number(params[0]))
      .map((fc) => ({ ...fc, checked_by_name: byId(tables.users, fc.checked_by)?.name || null }));
  }
  if (low.startsWith('select gi.*, i.name as item_name from print_group_items gi join order_items i')) {
    return tables.print_group_items
      .filter((gi) => gi.group_id === Number(params[0]))
      .map((gi) => ({ ...gi, item_name: byId(tables.order_items, gi.order_item_id)?.name || '' }));
  }
  if (low.startsWith('select * from print_runs where group_id=?')) {
    return tables.print_runs
      .filter((r) => r.group_id === Number(params[0]))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
  }
  if (low === 'select id,status,picked_up_at from orders where id=?') {
    const o = byId(tables.orders, params[0]);
    return o ? [{ id: o.id, status: o.status, picked_up_at: o.picked_up_at }] : [];
  }
  if (low === 'select status, file_print, preview_url from order_items where order_id=?') {
    return tables.order_items.filter((i) => i.order_id === Number(params[0])).map(({ status, file_print, preview_url }) => ({ status, file_print, preview_url }));
  }
  if (low === "update orders set status='siap_diambil' where id=?") {
    const o = byId(tables.orders, params[0]);
    if (o) o.status = 'siap_diambil';
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'update orders set status=?, design_status=? where id=?') {
    const o = byId(tables.orders, params[2]);
    if (o) { o.status = params[0]; o.design_status = params[1]; o.updated_at = nowSql(); }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'select count(*) as total from orders where date(created_at)=curdate()') {
    const today = todaySql();
    return [{ total: tables.orders.filter((o) => dateOnly(o.created_at) === today).length }];
  }
  if (low === 'select count(*) as total from print_groups where date(created_at)=curdate()') {
    const today = todaySql();
    return [{ total: tables.print_groups.filter((g) => dateOnly(g.created_at) === today).length }];
  }

  // ── LIST ORDERS (routes-orders.js) ─────────────────────────────────────────
  if (
    (low.startsWith('select o.*, c.name as customer_name, c.company as customer_company, c.phone as customer_phone') && low.includes('from orders o join customers c')) ||
    (low.startsWith('select count(*) as total from orders o join customers c') && !low.includes('between'))
  ) {
    let list = [...tables.orders];
    let pIdx = 0;
    if (low.includes("o.status <> 'dibatalkan'")) {
      list = list.filter((o) => o.status !== 'dibatalkan');
    }
    if (low.includes("i.file_print is not null and i.file_print <> ''")) {
      const readyStatuses = ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'selesai'];
      list = list.filter((o) =>
        tables.order_items.some((i) => i.order_id === o.id && Boolean(i.file_print) && readyStatuses.includes(i.status)),
      );
    }
    if (low.includes("o.status not in ('selesai','dibatalkan')")) {
      list = list.filter((o) => !['selesai', 'dibatalkan'].includes(o.status));
    } else if (low.includes('o.status in (')) {
      const m = sql.match(/o\.status IN \(([^)]+)\)/i);
      const count = m ? m[1].split(',').length : 0;
      const vals = params.slice(pIdx, pIdx + count);
      pIdx += count;
      list = list.filter((o) => vals.includes(o.status));
    }
    if (low.includes('o.payment_status=?')) {
      const ps = params[pIdx++];
      list = list.filter((o) => o.payment_status === ps);
    }
    if (low.includes('o.customer_id=?')) {
      const cid = Number(params[pIdx++]);
      list = list.filter((o) => o.customer_id === cid);
    }
    if (low.includes('o.deadline is not null and o.deadline < curdate()')) {
      const today = todaySql();
      list = list.filter((o) => o.deadline && dateOnly(o.deadline) < today && !['selesai', 'dibatalkan'].includes(o.status));
    }
    if (low.includes('date(o.created_at) >= ?')) {
      const from = params[pIdx++];
      list = list.filter((o) => dateOnly(o.created_at) >= from);
    }
    if (low.includes('date(o.created_at) <= ?')) {
      const to = params[pIdx++];
      list = list.filter((o) => dateOnly(o.created_at) <= to);
    }
    if (low.includes('o.no_nota like ?')) {
      const q = params[pIdx];
      pIdx += 4;
      list = list.filter((o) => {
        const c = byId(tables.customers, o.customer_id);
        return likeMatch(o.no_nota, q) || likeMatch(c?.name, q) || likeMatch(c?.company, q) || likeMatch(c?.phone, q);
      });
    }
    if (low.startsWith('select count(*) as total')) {
      return [{ total: list.length }];
    }
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '50', 10);
    const off = parseInt(sql.match(/OFFSET (\d+)/i)?.[1] || '0', 10);
    list.sort((a, b) => (a.priority === 'express' ? 0 : 1) - (b.priority === 'express' ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);
    return list.slice(off, off + lim).map((o) => {
      const c = byId(tables.customers, o.customer_id);
      const items = tables.order_items.filter((i) => i.order_id === o.id);
      return {
        ...o,
        customer_name: c?.name || '',
        customer_company: c?.company || null,
        customer_phone: c?.phone || '',
        customer_address: c?.address || null,
        customer_category: c?.category || 'umum',
        designer_name: byId(tables.users, o.designer_id)?.name || null,
        operator_name: byId(tables.users, o.operator_id)?.name || null,
        finisher_name: byId(tables.users, o.finisher_id)?.name || null,
        item_count: items.length,
        total_qty: items.reduce((s, i) => s + Number(i.qty), 0),
        item_statuses: items.map((i) => i.status).join(','),
        packing_count: tables.packing.filter((pk) => pk.order_id === o.id).length,
      };
    });
  }

  // ── ORDER CREATE / UPDATE / CANCEL / PAYMENT / PICKUP ──────────────────────
  if (low === 'select * from orders where id=?') {
    return tables.orders.filter((o) => o.id === Number(params[0])).map((o) => ({ ...o }));
  }
  if (low === 'select no_nota from orders where id=?') {
    const o = byId(tables.orders, params[0]);
    return o ? [{ no_nota: o.no_nota }] : [];
  }
  if (low.startsWith('insert into orders (no_nota,customer_id,created_by,status,payment_status,design_status')) {
    const isImport = low.includes("'belum_lunas'");
    const row = isImport
      ? push('orders', {
          no_nota: params[0], customer_id: Number(params[1]), created_by: Number(params[2]),
          designer_id: null, operator_id: null, finisher_id: null,
          status: 'baru', payment_status: 'belum_lunas', design_status: 'belum',
          subtotal: Number(params[3]), discount: 0, tax_percent: Number(params[4]),
          tax_amount: Number(params[5]), total: Number(params[6]), paid: 0,
          priority: params[7], notes: params[8], design_brief: params[9],
          attachment_brief: null, customer_file_note: params[10], due_date: params[11],
          deadline: params[12], approval_token: params[13],
          nota_token: params[14] || token('nt-'), verify_token: params[15] || token('ver-'),
          approved_name: null, approved_at: null, revision_note: null,
          pickup_name: null, pickup_phone: null, pickup_note: null, pickup_photo: null,
          picked_up_at: null, completed_at: null, created_at: nowSql(), updated_at: nowSql(),
        })
      : push('orders', {
          no_nota: params[0], customer_id: Number(params[1]), created_by: Number(params[2]),
          designer_id: null, operator_id: null, finisher_id: null,
          status: 'baru', payment_status: params[3], design_status: 'belum',
          subtotal: Number(params[4]), discount: Number(params[5]), tax_percent: Number(params[6]),
          tax_amount: Number(params[7]), total: Number(params[8]), paid: Number(params[9]),
          priority: params[10], notes: params[11], design_brief: params[12],
          attachment_brief: null, customer_file_note: params[13], due_date: params[14],
          deadline: params[15], approval_token: params[16],
          nota_token: params[17] || token('nt-'), verify_token: params[18] || token('ver-'),
          approved_name: null, approved_at: null, revision_note: null,
          pickup_name: null, pickup_phone: null, pickup_note: null, pickup_photo: null,
          picked_up_at: null, completed_at: null, created_at: nowSql(), updated_at: nowSql(),
        });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('insert into order_items (order_id,product_id,material_type,name,finishing_id')) {
    const row = push('order_items', {
      order_id: Number(params[0]), product_id: params[1], material_type: params[2],
      name: params[3], finishing_id: params[4], width_m: Number(params[5]), height_m: Number(params[6]),
      qty: Number(params[7]), printed_qty: 0, unit_price: Number(params[8]), finishing_cost: Number(params[9]),
      subtotal: Number(params[10]), notes: params[11], status: 'menunggu_desain',
      preview_url: null, file_print: null, design_note: null, revision_count: 0,
      tiff_downloaded_at: null, download_count: 0, created_at: nowSql(), updated_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('insert into order_attachments')) {
    const row = push('order_attachments', {
      order_id: Number(params[0]), file_url: params[1], file_name: params[2],
      mime: params[3], size: params[4], uploaded_by: params[5], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('insert into payments')) {
    const hasProof = low.includes('proof_url');
    const row = push('payments', {
      order_id: Number(params[0]), amount: Number(params[1]), method: params[2],
      date: params[3], note: params[4],
      proof_url: hasProof ? params[5] : null,
      status: 'aktif',
      void_reason: null,
      voided_by: null,
      voided_at: null,
      created_by: hasProof ? params[6] : params[5],
      created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'select * from payments where id=? and order_id=?') {
    return tables.payments.filter((p) => p.id === Number(params[0]) && p.order_id === Number(params[1])).map((p) => ({ ...p }));
  }
  if (low === "update payments set status='void', void_reason=?, voided_by=?, voided_at=now() where id=? and order_id=?") {
    const p = tables.payments.find((row) => row.id === Number(params[2]) && row.order_id === Number(params[3]));
    if (p) {
      p.status = 'void';
      p.void_reason = params[0];
      p.voided_by = Number(params[1]);
      p.voided_at = nowSql();
    }
    return { affectedRows: p ? 1 : 0 };
  }
  if (low === "update payments set status='void', void_reason=?, voided_by=?, voided_at=now() where order_id=? and status='aktif'") {
    let count = 0;
    for (const p of tables.payments) {
      if (p.order_id === Number(params[2]) && p.status !== 'void') {
        p.status = 'void';
        p.void_reason = params[0];
        p.voided_by = Number(params[1]);
        p.voided_at = nowSql();
        count += 1;
      }
    }
    return { affectedRows: count };
  }
  if (low.startsWith('select p.*, o.no_nota, c.name as customer_name, c.company as customer_company, u.name as user_name, vu.name as voided_by_name from payments p')) {
    const targetDate = params[0];
    return tables.payments
      .filter((p) => dateOnly(p.date) === targetDate)
      .sort((a, b) => b.id - a.id)
      .map((p) => {
        const o = byId(tables.orders, p.order_id);
        const c = o ? byId(tables.customers, o.customer_id) : null;
        return {
          ...p,
          no_nota: o?.no_nota || '',
          customer_name: c?.name || '',
          customer_company: c?.company || null,
          user_name: byId(tables.users, p.created_by)?.name || null,
          voided_by_name: byId(tables.users, p.voided_by)?.name || null,
        };
      });
  }
  if (low === 'select id from order_items where order_id=?') {
    return tables.order_items.filter((i) => i.order_id === Number(params[0])).map((i) => ({ id: i.id }));
  }
  if (low === 'delete from order_items where id=? and order_id=?') {
    const idx = tables.order_items.findIndex((i) => i.id === Number(params[0]) && i.order_id === Number(params[1]));
    if (idx !== -1) tables.order_items.splice(idx, 1);
    return { affectedRows: idx !== -1 ? 1 : 0 };
  }
  if (low.startsWith('update order_items set product_id=?,material_type=?,name=?,finishing_id=?,width_m=?,height_m=?,qty=?,unit_price=?,finishing_cost=?,subtotal=?,notes=? where id=? and order_id=?')) {
    const item = tables.order_items.find((i) => i.id === Number(params[11]) && i.order_id === Number(params[12]));
    if (item) {
      Object.assign(item, {
        product_id: params[0], material_type: params[1], name: params[2], finishing_id: params[3],
        width_m: Number(params[4]), height_m: Number(params[5]), qty: Number(params[6]),
        unit_price: Number(params[7]), finishing_cost: Number(params[8]), subtotal: Number(params[9]),
        notes: params[10], updated_at: nowSql(),
      });
    }
    return { affectedRows: item ? 1 : 0 };
  }
  if (low === 'select coalesce(sum(subtotal),0) as subtotal from order_items where order_id=?') {
    const subtotal = tables.order_items.filter((i) => i.order_id === Number(params[0])).reduce((s, i) => s + Number(i.subtotal), 0);
    return [{ subtotal }];
  }
  if (low.startsWith('update orders set notes=?,design_brief=?,priority=?,deadline=?,due_date=?,subtotal=?,discount=?,tax_percent=?,tax_amount=?,total=?,paid=?,payment_status=? where id=?')) {
    const o = byId(tables.orders, params[12]);
    if (o) Object.assign(o, {
      notes: params[0], design_brief: params[1], priority: params[2], deadline: params[3], due_date: params[4],
      subtotal: Number(params[5]), discount: Number(params[6]), tax_percent: Number(params[7]),
      tax_amount: Number(params[8]), total: Number(params[9]), paid: Number(params[10]),
      payment_status: params[11], updated_at: nowSql(),
    });
    return { affectedRows: o ? 1 : 0 };
  }
  if (low.startsWith('update orders set notes=?,design_brief=?,priority=?,deadline=?,due_date=?,subtotal=?,discount=?,tax_percent=?,tax_amount=?,total=? where id=?')) {
    const o = byId(tables.orders, params[10]);
    if (o) Object.assign(o, {
      notes: params[0], design_brief: params[1], priority: params[2], deadline: params[3], due_date: params[4],
      subtotal: Number(params[5]), discount: Number(params[6]), tax_percent: Number(params[7]),
      tax_amount: Number(params[8]), total: Number(params[9]), updated_at: nowSql(),
    });
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === "update order_items set status='dibatalkan' where order_id=?") {
    tables.order_items.filter((i) => i.order_id === Number(params[0])).forEach((i) => { i.status = 'dibatalkan'; });
    return { affectedRows: 1 };
  }
  if (low.startsWith("update orders set status='dibatalkan', notes=concat")) {
    const o = byId(tables.orders, params[1]);
    if (o) { o.status = 'dibatalkan'; o.notes = `${o.notes || ''}\n[DIBATALKAN] ${params[0]}`; }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === "update orders set paid=0, payment_status='belum_lunas' where id=?") {
    const o = byId(tables.orders, params[0]);
    if (o) { o.paid = 0; o.payment_status = 'belum_lunas'; o.updated_at = nowSql(); }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low.startsWith('select coalesce(sum(amount),0) as paid from payments where order_id=?')) {
    const paid = tables.payments.filter((p) => p.order_id === Number(params[0]) && p.status !== 'void').reduce((s, p) => s + Number(p.amount), 0);
    return [{ paid }];
  }
  if (low === 'update orders set paid=?,payment_status=? where id=?') {
    const o = byId(tables.orders, params[2]);
    if (o) { o.paid = Number(params[0]); o.payment_status = params[1]; }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low.startsWith("update orders set status='selesai',picked_up_at=now(),completed_at=now(),pickup_name=?")) {
    const o = byId(tables.orders, params[4]);
    if (o) Object.assign(o, {
      status: 'selesai', picked_up_at: nowSql(), completed_at: nowSql(),
      pickup_name: params[0], pickup_phone: params[1], pickup_note: params[2], pickup_photo: params[3],
    });
    return { affectedRows: o ? 1 : 0 };
  }

  // ── WA MESSAGES & CRM CHATS ────────────────────────────────────────────────
  if (low.startsWith('insert into wa_messages')) {
    const row = push('wa_messages', {
      order_id: params[0], customer_id: params[1], phone: params[2], template: params[3],
      message: params[4], wa_url: params[5], status: params[6],
      source: params[8] !== undefined ? params[7] : 'manual',
      error_message: null,
      sent_at: null,
      created_by: params[8] !== undefined ? params[8] : params[7],
      created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('select w.*, o.no_nota, c.name as customer_name from wa_messages')) {
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '60', 10);
    return [...tables.wa_messages]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, lim)
      .map((w) => ({
        ...w,
        no_nota: byId(tables.orders, w.order_id)?.no_nota || null,
        customer_name: byId(tables.customers, w.customer_id)?.name || null,
      }));
  }
  if (low === 'select * from wa_messages where id=?') {
    return tables.wa_messages.filter((w) => w.id === Number(params[0])).map((w) => ({ ...w }));
  }
  if (low.startsWith("update wa_messages set status='dikirim'")) {
    const w = byId(tables.wa_messages, params[0]);
    if (w) { w.status = 'dikirim'; w.sent_at = nowSql(); w.error_message = null; }
    return { affectedRows: w ? 1 : 0 };
  }
  if (low.startsWith("update wa_messages set status='gagal', error_message=?")) {
    const w = byId(tables.wa_messages, params[1]);
    if (w) { w.status = 'gagal'; w.error_message = params[0]; }
    return { affectedRows: w ? 1 : 0 };
  }
  if (low.startsWith('update wa_messages set status=')) {
    const w = byId(tables.wa_messages, params[0]);
    if (w) {
      w.status = low.includes("'dikirim'") ? 'dikirim' : 'gagal';
      if (w.status === 'dikirim') w.sent_at = nowSql();
    }
    return { affectedRows: w ? 1 : 0 };
  }
  if (low === 'select * from wa_chats where phone=?') {
    return tables.wa_chats.filter((c) => c.phone === params[0]).map((c) => ({ ...c }));
  }
  if (low === 'select * from wa_chats where id=?') {
    return tables.wa_chats.filter((c) => c.id === Number(params[0])).map((c) => ({ ...c }));
  }
  if (low.startsWith('select wc.*, c.name as customer_name, c.company as customer_company')) {
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '100', 10);
    return [...tables.wa_chats]
      .sort((a, b) => String(b.last_message_at).localeCompare(String(a.last_message_at)) || b.id - a.id)
      .slice(0, lim)
      .map((wc) => {
        const cust = byId(tables.customers, wc.customer_id);
        return {
          ...wc,
          customer_name: cust?.name || null,
          customer_company: cust?.company || null,
          customer_category: cust?.category || null,
          customer_token: cust?.access_token || null,
        };
      });
  }
  if (low.startsWith('insert into wa_chats')) {
    const row = push('wa_chats', {
      phone: params[0], jid: params[1], customer_id: params[2], name: params[3],
      last_message: params[4], last_direction: params[5], last_message_at: nowSql(),
      unread_count: Number(params[6] || 0), created_at: nowSql(), updated_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('update wa_chats set jid=coalesce')) {
    const wc = byId(tables.wa_chats, params[6]);
    if (wc) {
      if (params[0] != null) wc.jid = params[0];
      if (params[1] != null) wc.customer_id = params[1];
      if (params[2] != null) wc.name = params[2];
      wc.last_message = params[3];
      wc.last_direction = params[4];
      wc.last_message_at = nowSql();
      wc.unread_count = Number(wc.unread_count || 0) + Number(params[5] || 0);
      wc.updated_at = nowSql();
    }
    return { affectedRows: wc ? 1 : 0 };
  }
  if (low === 'update wa_chats set unread_count=0 where id=?') {
    const wc = byId(tables.wa_chats, params[0]);
    if (wc) wc.unread_count = 0;
    return { affectedRows: wc ? 1 : 0 };
  }
  if (low.startsWith('select * from wa_chat_messages where chat_id=?')) {
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '150', 10);
    return tables.wa_chat_messages
      .filter((m) => m.chat_id === Number(params[0]))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id)
      .slice(-lim)
      .map((m) => ({ ...m }));
  }
  if (low === 'select * from wa_chat_messages where wa_message_id=? limit 1') {
    return tables.wa_chat_messages.filter((m) => m.wa_message_id === params[0]).slice(0, 1).map((m) => ({ ...m }));
  }
  if (low.startsWith('insert into wa_chat_messages')) {
    const row = push('wa_chat_messages', {
      chat_id: Number(params[0]), phone: params[1], direction: params[2], body: params[3],
      media_url: params[4], media_name: params[5], order_id: params[6], template: params[7],
      status: params[8], wa_message_id: params[9], sender_name: params[10], created_by: params[11],
      created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'update wa_chat_messages set status=?, wa_message_id=coalesce(?,wa_message_id) where id=?') {
    const m = byId(tables.wa_chat_messages, params[2]);
    if (m) {
      m.status = params[0];
      if (params[1] != null) m.wa_message_id = params[1];
    }
    return { affectedRows: m ? 1 : 0 };
  }
  if (low.startsWith('select o.id, o.no_nota, o.customer_id, o.total, o.paid, o.due_date, o.payment_status, o.status')) {
    return tables.orders
      .filter((o) => o.status !== 'dibatalkan' && o.payment_status !== 'lunas' && (Number(o.total) - Number(o.paid)) > 0 && Boolean(o.due_date))
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        return {
          id: o.id, no_nota: o.no_nota, customer_id: o.customer_id, total: o.total, paid: o.paid,
          due_date: o.due_date, payment_status: o.payment_status, status: o.status,
          customer_name: c?.name || '', customer_phone: c?.phone || '', customer_token: c?.access_token || '',
        };
      });
  }
  if (low === "select order_id, max(created_at) as last_sent from wa_messages where order_id is not null and template in ('reminder','reminder_auto') and status='dikirim' group by order_id") {
    const map = new Map();
    for (const w of tables.wa_messages) {
      if (w.order_id && ['reminder', 'reminder_auto'].includes(w.template) && w.status === 'dikirim') {
        const prev = map.get(w.order_id);
        if (!prev || String(w.created_at) > prev) map.set(w.order_id, w.created_at);
      }
    }
    return [...map.entries()].map(([order_id, last_sent]) => ({ order_id, last_sent }));
  }

  // ── GLOBAL SEARCH & DASHBOARD QUERIES ──────────────────────────────────────
  if (low.startsWith('select o.id, o.no_nota, o.nota_token, o.status, o.payment_status, o.total, o.paid, c.name as customer_name, c.company as customer_company from orders o')) {
    const q = params[0];
    return tables.orders
      .filter((o) => {
        const c = byId(tables.customers, o.customer_id);
        return likeMatch(o.no_nota, q) || likeMatch(c?.name, q) || likeMatch(c?.company, q) || likeMatch(c?.phone, q);
      })
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, 8)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        return {
          id: o.id, no_nota: o.no_nota, nota_token: o.nota_token, status: o.status, payment_status: o.payment_status,
          total: o.total, paid: o.paid, customer_name: c?.name || '', customer_company: c?.company || null,
        };
      });
  }
  if (low.startsWith('select id, code, name, company, phone, category, access_token from customers where')) {
    const q = params[0];
    return tables.customers
      .filter((c) => likeMatch(c.name, q) || likeMatch(c.company, q) || likeMatch(c.phone, q) || likeMatch(c.code, q))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .slice(0, 6)
      .map(({ id, code, name, company, phone, category, access_token }) => ({ id, code, name, company, phone, category, access_token }));
  }
  if (low === "select count(*) as total from orders where status not in ('selesai','dibatalkan')") {
    return [{ total: tables.orders.filter((o) => !['selesai', 'dibatalkan'].includes(o.status)).length }];
  }
  if (low === "select count(*) as total from orders where deadline is not null and deadline < curdate() and status not in ('selesai','dibatalkan')") {
    const today = todaySql();
    return [{ total: tables.orders.filter((o) => o.deadline && dateOnly(o.deadline) < today && !['selesai', 'dibatalkan'].includes(o.status)).length }];
  }
  if (low === "select count(*) as total from orders where deadline is not null and deadline >= curdate() and deadline <= date_add(curdate(), interval 2 day) and status not in ('selesai','dibatalkan')") {
    const today = todaySql();
    const plus2 = dateOffset(2);
    return [{ total: tables.orders.filter((o) => o.deadline && dateOnly(o.deadline) >= today && dateOnly(o.deadline) <= plus2 && !['selesai', 'dibatalkan'].includes(o.status)).length }];
  }
  if (low === "select count(*) as total from orders where updated_at < date_sub(now(), interval 3 day) and status not in ('selesai','dibatalkan')") {
    const minus3 = dateOffset(-3);
    return [{ total: tables.orders.filter((o) => dateOnly(o.updated_at) < minus3 && !['selesai', 'dibatalkan'].includes(o.status)).length }];
  }
  if (low.startsWith('select o.id, o.no_nota, o.deadline, o.status, o.priority, c.name as customer_name, datediff(curdate(), o.deadline) as days_late from orders o')) {
    const today = todaySql();
    const todayMs = new Date(`${today}T00:00:00Z`).getTime();
    return tables.orders
      .filter((o) => o.deadline && dateOnly(o.deadline) < today && !['selesai', 'dibatalkan'].includes(o.status))
      .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))
      .slice(0, 6)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        const dlMs = new Date(`${dateOnly(o.deadline)}T00:00:00Z`).getTime();
        const days_late = Math.max(0, Math.round((todayMs - dlMs) / 86400000));
        return { id: o.id, no_nota: o.no_nota, deadline: o.deadline, status: o.status, priority: o.priority, customer_name: c?.name || '', days_late };
      });
  }
  if (low === "select count(*) as total from orders where status='menunggu_acc'") {
    return [{ total: tables.orders.filter((o) => o.status === 'menunggu_acc').length }];
  }
  if (low.startsWith('select coalesce(sum(amount),0) as total from payments where') && low.includes("date_format(date,'%y-%m')=date_format(curdate(),'%y-%m')")) {
    const ymNow = todaySql().slice(0, 7);
    return [{ total: tables.payments.filter((p) => p.status !== 'void' && String(p.date).slice(0, 7) === ymNow).reduce((s, p) => s + Number(p.amount), 0) }];
  }
  if (low === "select coalesce(sum(total-paid),0) as total from orders where payment_status<>'lunas' and status<>'dibatalkan'") {
    return [{ total: tables.orders.filter((o) => o.payment_status !== 'lunas' && o.status !== 'dibatalkan').reduce((s, o) => s + (Number(o.total) - Number(o.paid)), 0) }];
  }
  if (low === "select count(distinct id) as total from orders where status in ('baru','desain','menunggu_acc','revisi')") {
    return [{ total: tables.orders.filter((o) => ['baru', 'desain', 'menunggu_acc', 'revisi'].includes(o.status)).length }];
  }
  if (low === "select count(*) as total from order_items where status in ('siap_cetak','antrean_cetak','proses_cetak')") {
    return [{ total: tables.order_items.filter((i) => ['siap_cetak', 'antrean_cetak', 'proses_cetak'].includes(i.status)).length }];
  }
  if (low === "select count(*) as total from order_items where status in ('antrean_finishing','proses_finishing')") {
    return [{ total: tables.order_items.filter((i) => ['antrean_finishing', 'proses_finishing'].includes(i.status)).length }];
  }
  if (low === "select count(*) as total from orders where status='siap_diambil'") {
    return [{ total: tables.orders.filter((o) => o.status === 'siap_diambil').length }];
  }
  if (low === 'select count(*) as total from materials where active=1 and remaining_length_m<=?') {
    return [{ total: tables.materials.filter((m) => Number(m.active) === 1 && Number(m.remaining_length_m) <= Number(params[0])).length }];
  }
  if (low === "select count(*) as total from payrolls where status='diajukan'") {
    return [{ total: tables.payrolls.filter((p) => p.status === 'diajukan').length }];
  }
  if (low.startsWith('select o.*, c.name as customer_name, c.company as customer_company, (select count(*) from order_items i where i.order_id=o.id) as item_count from orders o')) {
    return [...tables.orders]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, 8)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        return {
          ...o,
          customer_name: c?.name || '',
          customer_company: c?.company || null,
          item_count: tables.order_items.filter((i) => i.order_id === o.id).length,
        };
      });
  }
  if (low.startsWith('select date, sum(amount) as total from payments where') && low.includes('interval 13 day')) {
    const cutoff = dateOffset(-13);
    const map = new Map();
    for (const p of tables.payments) {
      if (p.status !== 'void' && p.date >= cutoff) map.set(p.date, (map.get(p.date) || 0) + Number(p.amount));
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, total]) => ({ date, total }));
  }
  if (low.replace(/,\s*/g, ',') === "select status,count(*) as total from orders where status<>'dibatalkan' group by status") {
    const map = new Map();
    for (const o of tables.orders) {
      if (o.status !== 'dibatalkan') map.set(o.status, (map.get(o.status) || 0) + 1);
    }
    return [...map.entries()].map(([status, total]) => ({ status, total }));
  }
  if (low.replace(/,\s*/g, ',').startsWith('select i.name,sum(i.qty) as qty,sum(i.subtotal) as omzet from order_items i join orders o')) {
    const cutoff = low.includes('interval 30 day') ? dateOffset(-30) : params[0];
    const to = low.includes('interval 30 day') ? '9999-12-31' : params[1];
    const lim = parseInt(sql.match(/LIMIT (\d+)/i)?.[1] || '5', 10);
    const map = new Map();
    for (const i of tables.order_items) {
      const o = byId(tables.orders, i.order_id);
      if (!o || o.status === 'dibatalkan') continue;
      const d = dateOnly(o.created_at);
      if (d < cutoff || d > to) continue;
      const cur = map.get(i.name) || { name: i.name, qty: 0, omzet: 0 };
      cur.qty += Number(i.qty);
      cur.omzet += Number(i.subtotal);
      map.set(i.name, cur);
    }
    return [...map.values()].sort((a, b) => b.omzet - a.omzet).slice(0, lim);
  }
  if (low === "select count(*) as total from wa_messages where status='pending'") {
    return [{ total: tables.wa_messages.filter((w) => w.status === 'pending').length }];
  }

  // ── DESIGN ROUTES ──────────────────────────────────────────────────────────
  if (low.startsWith("select o.id from orders o where o.design_status in ('belum','proses','menunggu_acc','revisi','disetujui')")) {
    const excluded = ['dibatalkan', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'];
    return tables.orders
      .filter((o) => ['belum', 'proses', 'menunggu_acc', 'revisi', 'disetujui'].includes(o.design_status) && !excluded.includes(o.status))
      .sort((a, b) => (a.priority === 'express' ? 0 : 1) - (b.priority === 'express' ? 0 : 1) || String(a.deadline || '9').localeCompare(String(b.deadline || '9')) || String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 60)
      .map((o) => ({ id: o.id }));
  }
  if (low === 'update orders set designer_id=coalesce(designer_id,?) where id=?') {
    const o = byId(tables.orders, params[1]);
    if (o && o.designer_id == null) o.designer_id = params[0];
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === "update order_items set status='proses_desain' where order_id=? and status='menunggu_desain'") {
    tables.order_items.filter((i) => i.order_id === Number(params[0]) && i.status === 'menunggu_desain').forEach((i) => { i.status = 'proses_desain'; });
    return { affectedRows: 1 };
  }
  if (low === "update orders set design_status='proses' where id=? and design_status='belum'") {
    const o = byId(tables.orders, params[0]);
    if (o && o.design_status === 'belum') o.design_status = 'proses';
    return { affectedRows: 1 };
  }
  if (low === 'select coalesce(max(version),0) as version from order_previews where order_id=?') {
    const maxV = tables.order_previews.filter((p) => p.order_id === Number(params[0])).reduce((m, p) => Math.max(m, Number(p.version)), 0);
    return [{ version: maxV }];
  }
  if (low === 'update order_previews set is_active=0 where order_id=?') {
    tables.order_previews.filter((p) => p.order_id === Number(params[0])).forEach((p) => { p.is_active = 0; });
    return { affectedRows: 1 };
  }
  if (low.startsWith('insert into order_previews (order_id,file_url,note,version,is_active,created_by)')) {
    const row = push('order_previews', {
      order_id: Number(params[0]), file_url: params[1], note: params[2],
      version: Number(params[3]), is_active: 1, created_by: params[4], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith("update order_items set status='menunggu_acc', preview_url=")) {
    const skip = ['selesai', 'dibatalkan', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing'];
    tables.order_items.filter((i) => i.order_id === Number(params[1]) && !skip.includes(i.status)).forEach((i) => {
      i.status = 'menunggu_acc';
      i.preview_url = params[0];
    });
    return { affectedRows: 1 };
  }
  if (low === "update design_revisions set status='selesai', resolved_at=now() where order_id=? and status<>'selesai'") {
    tables.design_revisions.filter((r) => r.order_id === Number(params[0]) && r.status !== 'selesai').forEach((r) => {
      r.status = 'selesai'; r.resolved_at = nowSql();
    });
    return { affectedRows: 1 };
  }
  if (low === "update orders set design_status='menunggu_acc', designer_id=coalesce(designer_id,?) where id=?") {
    const o = byId(tables.orders, params[1]);
    if (o) { o.design_status = 'menunggu_acc'; if (o.designer_id == null) o.designer_id = params[0]; }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'update design_revisions set seen_by_designer_at=now() where order_id=? and seen_by_designer_at is null') {
    tables.design_revisions.filter((r) => r.order_id === Number(params[0]) && !r.seen_by_designer_at).forEach((r) => { r.seen_by_designer_at = nowSql(); });
    return { affectedRows: 1 };
  }
  if (low === 'select * from order_items where id=? and order_id=?') {
    return tables.order_items.filter((i) => i.id === Number(params[0]) && i.order_id === Number(params[1]));
  }
  if (low === 'select id from order_previews where order_id=? and is_active=1 limit 1') {
    const p = tables.order_previews.find((x) => x.order_id === Number(params[0]) && Number(x.is_active) === 1);
    return p ? [{ id: p.id }] : [];
  }
  if (low === 'select id, file_url, version from order_previews where order_id=? and is_active=1 limit 1') {
    const p = tables.order_previews.find((x) => x.order_id === Number(params[0]) && Number(x.is_active) === 1);
    return p ? [{ id: p.id, file_url: p.file_url, version: p.version }] : [];
  }
  if (low === 'select file_url, version from order_previews where order_id=? and is_active=1 limit 1') {
    const p = tables.order_previews.find((x) => x.order_id === Number(params[0]) && Number(x.is_active) === 1);
    return p ? [{ file_url: p.file_url, version: p.version }] : [];
  }
  if (low === "update order_items set file_print=?, status='siap_cetak' where id=?") {
    const i = byId(tables.order_items, params[1]);
    if (i) { i.file_print = params[0]; i.status = 'siap_cetak'; }
    return { affectedRows: i ? 1 : 0 };
  }
  if (low === 'select * from order_items where order_id=? order by id') {
    return tables.order_items.filter((i) => i.order_id === Number(params[0])).sort((a, b) => a.id - b.id);
  }
  if (low.startsWith("update order_items set status='disetujui' where order_id=? and status in")) {
    const allowed = low.includes('proses_desain') ? ['menunggu_acc', 'revisi', 'proses_desain', 'menunggu_desain'] : ['menunggu_acc', 'revisi'];
    tables.order_items.filter((i) => i.order_id === Number(params[0]) && allowed.includes(i.status)).forEach((i) => { i.status = 'disetujui'; });
    return { affectedRows: 1 };
  }
  if (low === "update orders set design_status='disetujui',approved_name=?,approved_at=now(),revision_note=null where id=?") {
    const o = byId(tables.orders, params[1]);
    if (o) { o.design_status = 'disetujui'; o.approved_name = params[0]; o.approved_at = nowSql(); o.revision_note = null; }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low.startsWith('insert into design_revisions')) {
    const isAdmin = low.includes("'admin'");
    const row = push('design_revisions', {
      order_id: Number(params[0]), note: params[1], requested_by: params[2],
      source: isAdmin ? 'admin' : 'pelanggan', status: 'menunggu',
      created_by: isAdmin ? params[3] : null, seen_by_designer_at: null, resolved_at: null, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith("update order_items set status='revisi'") && low.includes("where order_id=? and status in ('menunggu_acc','disetujui','proses_desain','menunggu_desain')")) {
    const inc = low.includes('revision_count');
    tables.order_items.filter((i) => i.order_id === Number(params[0]) && ['menunggu_acc', 'disetujui', 'proses_desain', 'menunggu_desain'].includes(i.status)).forEach((i) => {
      i.status = 'revisi';
      if (inc) i.revision_count = Number(i.revision_count || 0) + 1;
    });
    return { affectedRows: 1 };
  }
  if (low.startsWith("update orders set design_status='revisi',revision_note=?")) {
    const o = byId(tables.orders, params[1]);
    if (o) {
      o.design_status = 'revisi';
      o.revision_note = params[0];
      if (low.includes('approved_name=null')) { o.approved_name = null; o.approved_at = null; }
    }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'select id from orders where approval_token=?') {
    return tables.orders.filter((o) => o.approval_token === params[0]).map((o) => ({ id: o.id }));
  }
  if (low === 'select * from orders where approval_token=?') {
    return tables.orders.filter((o) => o.approval_token === params[0]).map((o) => ({ ...o }));
  }
  if (low === 'select id from orders where customer_id=? order by created_at desc, id desc limit 30') {
    return tables.orders
      .filter((o) => o.customer_id === Number(params[0]))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .slice(0, 30)
      .map((o) => ({ id: o.id }));
  }
  if (low === 'select id from orders where nota_token=?') {
    return tables.orders.filter((o) => o.nota_token === params[0]).map((o) => ({ id: o.id }));
  }
  if (low === 'select id from orders where verify_token=?') {
    return tables.orders.filter((o) => o.verify_token === params[0]).map((o) => ({ id: o.id }));
  }
  if (low.startsWith('select o.id,o.no_nota,o.status,o.payment_status,o.total,o.paid,o.created_at,o.due_date, c.name as customer_name')) {
    const o = tables.orders.find((x) => x.verify_token === params[0]);
    if (!o) return [];
    const c = byId(tables.customers, o.customer_id);
    return [{
      id: o.id, no_nota: o.no_nota, status: o.status, payment_status: o.payment_status,
      total: o.total, paid: o.paid, created_at: o.created_at, due_date: o.due_date,
      customer_name: c?.name || '', customer_company: c?.company || null,
    }];
  }

  // ── PRODUCTION / OPERATOR / FINISHING ──────────────────────────────────────
  if (low.startsWith("select distinct o.id from orders o join order_items i on i.order_id=o.id where i.status='siap_cetak'")) {
    const ids = new Set(tables.order_items.filter((i) => i.status === 'siap_cetak').map((i) => i.order_id));
    return tables.orders
      .filter((o) => ids.has(o.id) && o.status !== 'dibatalkan')
      .sort((a, b) => String(a.deadline || '9').localeCompare(String(b.deadline || '9')) || String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 60)
      .map((o) => ({ id: o.id }));
  }
  if (low.startsWith('select o.id, o.no_nota, o.status, o.priority, o.deadline, o.created_at, o.operator_id, o.design_status')) {
    const validStatuses = ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'selesai'];
    return tables.orders
      .filter((o) => o.status !== 'dibatalkan' && tables.order_items.some((i) => i.order_id === o.id && validStatuses.includes(i.status)))
      .sort((a, b) => (a.priority === 'express' ? 0 : 1) - (b.priority === 'express' ? 0 : 1) || (a.deadline ? 0 : 1) - (b.deadline ? 0 : 1) || String(a.deadline || '').localeCompare(String(b.deadline || '')) || String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 120)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        const items = tables.order_items.filter((i) => i.order_id === o.id);
        return {
          id: o.id, no_nota: o.no_nota, status: o.status, priority: o.priority,
          deadline: o.deadline, created_at: o.created_at, operator_id: o.operator_id, design_status: o.design_status,
          customer_name: c?.name || '', customer_company: c?.company || null,
          item_count: items.length,
          total_qty: items.reduce((s, i) => s + Number(i.qty), 0),
          ready_items: items.filter((i) => i.status === 'siap_cetak').length,
          queue_items: items.filter((i) => ['antrean_cetak', 'proses_cetak'].includes(i.status)).length,
          material_count: new Set(items.map((i) => i.material_type)).size,
        };
      });
  }
  if (low === 'select id,name,material_type,qty,printed_qty,status,file_print,tiff_downloaded_at,download_count,width_m,height_m from order_items where order_id=? order by id asc') {
    return tables.order_items.filter((i) => i.order_id === Number(params[0])).sort((a, b) => a.id - b.id).map((i) => ({
      id: i.id, name: i.name, material_type: i.material_type, qty: i.qty, printed_qty: i.printed_qty,
      status: i.status, file_print: i.file_print, tiff_downloaded_at: i.tiff_downloaded_at,
      download_count: i.download_count, width_m: i.width_m, height_m: i.height_m,
    }));
  }
  if (low === 'select file_url,note,version from order_previews where order_id=? and is_active=1 limit 1') {
    const pv = tables.order_previews.find((p) => p.order_id === Number(params[0]) && Number(p.is_active) === 1);
    return pv ? [{ file_url: pv.file_url, note: pv.note, version: pv.version }] : [];
  }
  if (low === "update order_items set status='antrean_cetak' where id=?") {
    const i = byId(tables.order_items, params[0]);
    if (i) i.status = 'antrean_cetak';
    return { affectedRows: i ? 1 : 0 };
  }
  if (low === 'update orders set operator_id=? where id=?') {
    const o = byId(tables.orders, params[1]);
    if (o) o.operator_id = params[0];
    return { affectedRows: o ? 1 : 0 };
  }
  if (low.startsWith('select i.*, o.no_nota from order_items i join orders o on o.id=i.order_id where i.id=? and i.order_id=?')) {
    const i = tables.order_items.find((x) => x.id === Number(params[0]) && x.order_id === Number(params[1]));
    if (!i) return [];
    const o = byId(tables.orders, i.order_id);
    return [{ ...i, no_nota: o?.no_nota || '' }];
  }
  if (low.startsWith('update order_items set tiff_downloaded_at=coalesce(tiff_downloaded_at,now()), download_count=download_count+1 where id=?')) {
    const i = byId(tables.order_items, params[0]);
    if (i) { if (!i.tiff_downloaded_at) i.tiff_downloaded_at = nowSql(); i.download_count = Number(i.download_count || 0) + 1; }
    return { affectedRows: i ? 1 : 0 };
  }
  if (low.startsWith('select * from order_items where order_id=? and id in (')) {
    const orderId = Number(params[0]);
    const ids = params.slice(1).map(Number);
    return tables.order_items.filter((i) => i.order_id === orderId && ids.includes(i.id) && i.file_print);
  }
  if (low.startsWith('select i.*, o.id as order_id, o.no_nota, o.status as order_status, o.deadline, o.priority, c.name as customer_name')) {
    const activeGroupIds = new Set(tables.print_groups.filter((g) => ['menunggu', 'proses'].includes(g.status)).map((g) => g.id));
    const groupedItemIds = new Set(tables.print_group_items.filter((gi) => activeGroupIds.has(gi.group_id)).map((gi) => gi.order_item_id));
    return tables.order_items
      .filter((i) => {
        const o = byId(tables.orders, i.order_id);
        return i.status === 'antrean_cetak' && o && o.status !== 'dibatalkan' && !groupedItemIds.has(i.id);
      })
      .map((i) => {
        const o = byId(tables.orders, i.order_id);
        const c = byId(tables.customers, o.customer_id);
        const f = byId(tables.finishings, i.finishing_id);
        return {
          ...i,
          order_id: o.id, no_nota: o.no_nota, order_status: o.status, deadline: o.deadline, priority: o.priority,
          customer_name: c?.name || '', customer_company: c?.company || null,
          finishing_name: f?.name || null,
          extra_left_cm: f?.extra_left_cm ?? 0, extra_right_cm: f?.extra_right_cm ?? 0,
          extra_top_cm: f?.extra_top_cm ?? 0, extra_bottom_cm: f?.extra_bottom_cm ?? 0,
        };
      });
  }
  if (low.startsWith('select g.*, m.name as material_name, m.code as material_code, u.name as operator_name from print_groups g')) {
    const order = ['proses', 'menunggu', 'selesai', 'gagal'];
    return [...tables.print_groups]
      .sort((a, b) => fieldRank(a.status, order) - fieldRank(b.status, order) || String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 40)
      .map((g) => ({
        ...g,
        material_name: byId(tables.materials, g.material_id)?.name || null,
        material_code: byId(tables.materials, g.material_id)?.code || null,
        operator_name: byId(tables.users, g.operator_id)?.name || null,
      }));
  }
  if (low.startsWith('select g.*, m.code as material_code, m.name as material_name, m.width_m as material_width')) {
    const g = byId(tables.print_groups, params[0]);
    if (!g) return [];
    const m = byId(tables.materials, g.material_id);
    const u = byId(tables.users, g.operator_id);
    return [{
      ...g,
      material_code: m?.code || null, material_name: m?.name || null, material_width: m?.width_m || null,
      remaining_length_m: m?.remaining_length_m ?? null, material_type: m?.type || null,
      operator_name: u?.name || null,
    }];
  }
  if (low.startsWith('select gi.*, i.name as item_name, i.status as item_status')) {
    return tables.print_group_items
      .filter((gi) => gi.group_id === Number(params[0]))
      .map((gi) => {
        const i = byId(tables.order_items, gi.order_item_id);
        const o = byId(tables.orders, i?.order_id);
        const c = byId(tables.customers, o?.customer_id);
        const f = byId(tables.finishings, i?.finishing_id);
        return {
          ...gi,
          item_name: i?.name || '', item_status: i?.status || '', order_qty: i?.qty || 0, printed_qty: i?.printed_qty || 0,
          order_width: i?.width_m || 0, order_height: i?.height_m || 0, preview_url: i?.preview_url || null, file_print: i?.file_print || null,
          order_id: o?.id, no_nota: o?.no_nota || '', order_status: o?.status || '',
          customer_name: c?.name || '', customer_company: c?.company || null, finishing_name: f?.name || null,
        };
      });
  }
  if (low.startsWith('select i.*, o.no_nota, o.status as order_status, f.extra_left_cm')) {
    const i = byId(tables.order_items, params[0]);
    if (!i) return [];
    const o = byId(tables.orders, i.order_id);
    const f = byId(tables.finishings, i.finishing_id);
    return [{
      ...i, no_nota: o?.no_nota || '', order_status: o?.status || '',
      extra_left_cm: f?.extra_left_cm ?? 0, extra_right_cm: f?.extra_right_cm ?? 0,
      extra_top_cm: f?.extra_top_cm ?? 0, extra_bottom_cm: f?.extra_bottom_cm ?? 0,
    }];
  }
  if (low.startsWith('select gi.id from print_group_items gi join print_groups g on g.id=gi.group_id where gi.order_item_id=?')) {
    const itemId = Number(params[0]);
    const activeIds = new Set(tables.print_groups.filter((g) => ['menunggu', 'proses'].includes(g.status)).map((g) => g.id));
    return tables.print_group_items.filter((gi) => gi.order_item_id === itemId && activeIds.has(gi.group_id)).map((gi) => ({ id: gi.id }));
  }
  if (low.startsWith('insert into print_groups (code,name,material_id,operator_id,status,notes)')) {
    const row = push('print_groups', {
      code: params[0], name: params[1], material_id: params[2], operator_id: params[3],
      status: 'menunggu', total_netto_m2: 0, total_used_m2: 0, notes: params[4],
      created_at: nowSql(), started_at: null, completed_at: null,
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith('insert into print_group_items')) {
    const row = push('print_group_items', {
      group_id: Number(params[0]), order_item_id: Number(params[1]), qty: Number(params[2]),
      net_width_m: Number(params[3]), net_height_m: Number(params[4]), gross_width_m: Number(params[5]),
      gross_height_m: Number(params[6]), netto_m2: Number(params[7]), status: 'menunggu', created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'select * from print_groups where id=?') {
    return tables.print_groups.filter((g) => g.id === Number(params[0])).map((g) => ({ ...g }));
  }
  if (low === 'delete from print_groups where id=?') {
    const gid = Number(params[0]);
    tables.print_groups = tables.print_groups.filter((g) => g.id !== gid);
    tables.print_group_items = tables.print_group_items.filter((gi) => gi.group_id !== gid);
    return { affectedRows: 1 };
  }
  if (low === "select code from print_groups where status='proses' and id<>? limit 1") {
    const g = tables.print_groups.find((x) => x.status === 'proses' && x.id !== Number(params[0]));
    return g ? [{ code: g.code }] : [];
  }
  if (low === "update print_groups set status='proses',started_at=now() where id=?") {
    const g = byId(tables.print_groups, params[0]);
    if (g) { g.status = 'proses'; g.started_at = nowSql(); }
    return { affectedRows: g ? 1 : 0 };
  }
  if (low.startsWith("update order_items i join print_group_items gi on gi.order_item_id=i.id set i.status='proses_cetak'")) {
    const itemIds = new Set(tables.print_group_items.filter((gi) => gi.group_id === Number(params[0])).map((gi) => gi.order_item_id));
    tables.order_items.filter((i) => itemIds.has(i.id)).forEach((i) => { i.status = 'proses_cetak'; });
    return { affectedRows: 1 };
  }
  if (low === 'select distinct i.order_id from print_group_items gi join order_items i on i.id=gi.order_item_id where gi.group_id=?') {
    const itemIds = new Set(tables.print_group_items.filter((gi) => gi.group_id === Number(params[0])).map((gi) => gi.order_item_id));
    const orderIds = [...new Set(tables.order_items.filter((i) => itemIds.has(i.id)).map((i) => i.order_id))];
    return orderIds.map((order_id) => ({ order_id }));
  }
  if (low.startsWith('insert into print_runs')) {
    const row = push('print_runs', {
      group_id: Number(params[0]), material_id: params[1], offcut_id: params[2], source: params[3],
      used_length_m: Number(params[4]), used_width_m: Number(params[5]), netto_m2: Number(params[6]),
      used_m2: Number(params[7]), waste_m2: Number(params[8]), efficiency: Number(params[9]),
      status: params[10], reason: params[11], notes: params[12], created_by: params[13], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low.startsWith("update print_groups set status='selesai',completed_at=now()")) {
    const g = byId(tables.print_groups, params[3]);
    if (g) {
      g.status = 'selesai'; g.completed_at = nowSql();
      g.total_netto_m2 = Number(params[0]); g.total_used_m2 = Number(params[1]);
      if (params[2] != null) g.notes = params[2];
    }
    return { affectedRows: g ? 1 : 0 };
  }
  if (low === "update print_group_items set status='selesai' where group_id=?") {
    tables.print_group_items.filter((gi) => gi.group_id === Number(params[0])).forEach((gi) => { gi.status = 'selesai'; });
    return { affectedRows: 1 };
  }
  if (low === "update print_groups set status='proses',total_used_m2=total_used_m2+? where id=?") {
    const g = byId(tables.print_groups, params[1]);
    if (g) { g.status = 'proses'; g.total_used_m2 = Number(g.total_used_m2 || 0) + Number(params[0]); }
    return { affectedRows: g ? 1 : 0 };
  }
  if (low === "update print_group_items set status='kendala' where group_id=?") {
    tables.print_group_items.filter((gi) => gi.group_id === Number(params[0])).forEach((gi) => { gi.status = 'kendala'; });
    return { affectedRows: 1 };
  }
  if (low.startsWith('select id,qty,printed_qty,order_id from order_items where id=?')) {
    const i = byId(tables.order_items, params[0]);
    return i ? [{ id: i.id, qty: i.qty, printed_qty: i.printed_qty, order_id: i.order_id }] : [];
  }
  if (low === 'update order_items set printed_qty=?,status=? where id=?') {
    const i = byId(tables.order_items, params[2]);
    if (i) { i.printed_qty = Number(params[0]); i.status = params[1]; }
    return { affectedRows: i ? 1 : 0 };
  }

  // ── FINISHING ──────────────────────────────────────────────────────────────
  if (low.startsWith("select distinct o.id from orders o join order_items i on i.order_id=o.id where i.status in ('antrean_finishing','proses_finishing')")) {
    const ids = new Set(tables.order_items.filter((i) => ['antrean_finishing', 'proses_finishing'].includes(i.status)).map((i) => i.order_id));
    return tables.orders
      .filter((o) => ids.has(o.id) && o.status !== 'dibatalkan')
      .sort((a, b) => (a.priority === 'express' ? 0 : 1) - (b.priority === 'express' ? 0 : 1) || String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 60)
      .map((o) => ({ id: o.id }));
  }
  if (low === "select * from order_items where order_id=? and status='antrean_finishing'") {
    return tables.order_items.filter((i) => i.order_id === Number(params[0]) && i.status === 'antrean_finishing');
  }
  if (low === "update order_items set status='proses_finishing' where order_id=? and status='antrean_finishing'") {
    tables.order_items.filter((i) => i.order_id === Number(params[0]) && i.status === 'antrean_finishing').forEach((i) => { i.status = 'proses_finishing'; });
    return { affectedRows: 1 };
  }
  if (low === 'update orders set finisher_id=? where id=?') {
    const o = byId(tables.orders, params[1]);
    if (o) o.finisher_id = params[0];
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'update orders set finisher_id=coalesce(finisher_id,?) where id=?') {
    const o = byId(tables.orders, params[1]);
    if (o && o.finisher_id == null) o.finisher_id = params[0];
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === "select id,name,qty from order_items where order_id=? and status in ('antrean_finishing','proses_finishing','selesai') order by id") {
    return tables.order_items
      .filter((i) => i.order_id === Number(params[0]) && ['antrean_finishing', 'proses_finishing', 'selesai'].includes(i.status))
      .sort((a, b) => a.id - b.id)
      .map(({ id, name, qty }) => ({ id, name, qty }));
  }
  if (low.startsWith('insert into finishing_checks')) {
    const existing = tables.finishing_checks.find((fc) => fc.order_id === Number(params[0]) && fc.order_item_id === Number(params[1]));
    const checked_at = Number(params[5]) === 1 ? nowSql() : null;
    if (existing) {
      Object.assign(existing, { qty_checked: Number(params[2]), checked: Number(params[3]), checked_by: params[4], checked_at });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const row = push('finishing_checks', {
      order_id: Number(params[0]), order_item_id: Number(params[1]), qty_checked: Number(params[2]),
      checked: Number(params[3]), checked_by: params[4], checked_at, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'select * from finishing_checks where order_id=?') {
    return tables.finishing_checks.filter((fc) => fc.order_id === Number(params[0]));
  }
  if (low === "update order_items set status='selesai' where order_id=? and status in ('antrean_finishing','proses_finishing')") {
    tables.order_items.filter((i) => i.order_id === Number(params[0]) && ['antrean_finishing', 'proses_finishing'].includes(i.status)).forEach((i) => { i.status = 'selesai'; });
    return { affectedRows: 1 };
  }
  if (low === 'insert into packing (order_id,photo_url,note,packed_by) values (?,?,?,?)') {
    const row = push('packing', { order_id: Number(params[0]), photo_url: params[1], note: params[2], packed_by: params[3], created_at: nowSql() });
    return { insertId: row.id, affectedRows: 1 };
  }

  // ── PAYROLLS, ATTENDANCE, APPROVALS ────────────────────────────────────────
  if (low.startsWith('select p.*, u.name as user_name, u.role, u.phone, a.name as approver_name from payrolls p')) {
    return tables.payrolls
      .filter((p) => !params.length || p.period === params[0])
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .map((p) => {
        const u = byId(tables.users, p.user_id);
        const a = byId(tables.users, p.approved_by);
        return { ...p, user_name: u?.name || '', role: u?.role || '', phone: u?.phone || '', approver_name: a?.name || null };
      });
  }
  if (low === 'select status, count(*) as total, coalesce(sum(total),0) as nominal from payrolls group by status') {
    const map = new Map();
    for (const p of tables.payrolls) {
      const cur = map.get(p.status) || { status: p.status, total: 0, nominal: 0 };
      cur.total += 1; cur.nominal += Number(p.total);
      map.set(p.status, cur);
    }
    return [...map.values()];
  }
  if (low === 'select * from payrolls where user_id=? and period=?') {
    return tables.payrolls.filter((p) => p.user_id === Number(params[0]) && p.period === params[1]);
  }
  if (low === 'select * from payrolls where id=?') {
    return tables.payrolls.filter((p) => p.id === Number(params[0]));
  }
  if (low.startsWith('update payrolls set base_salary=?,allowance=?,deduction=?,total=?,status=?,note=?')) {
    const p = byId(tables.payrolls, params[6]);
    if (p) Object.assign(p, { base_salary: Number(params[0]), allowance: Number(params[1]), deduction: Number(params[2]), total: Number(params[3]), status: params[4], note: params[5], approved_by: null, approved_at: null });
    return { affectedRows: p ? 1 : 0 };
  }
  if (low.startsWith('insert into payrolls (user_id,period,base_salary,allowance,deduction,total,status,note,created_by)')) {
    const row = push('payrolls', {
      user_id: Number(params[0]), period: params[1], base_salary: Number(params[2]),
      allowance: Number(params[3]), deduction: Number(params[4]), total: Number(params[5]),
      status: params[6], note: params[7], approved_by: null, approved_at: null, paid_at: null,
      created_by: params[8], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'select p.*,u.name as user_name from payrolls p join users u on u.id=p.user_id where p.id=?') {
    const p = byId(tables.payrolls, params[0]);
    if (!p) return [];
    const u = byId(tables.users, p.user_id);
    return [{ ...p, user_name: u?.name || '' }];
  }
  if (low === 'update payrolls set status=?,approved_by=?,approved_at=now() where id=?') {
    const p = byId(tables.payrolls, params[2]);
    if (p) { p.status = params[0]; p.approved_by = params[1]; p.approved_at = nowSql(); }
    return { affectedRows: p ? 1 : 0 };
  }
  if (low === "update payrolls set status='dibayar',paid_at=now() where id=?") {
    const p = byId(tables.payrolls, params[0]);
    if (p) { p.status = 'dibayar'; p.paid_at = nowSql(); }
    return { affectedRows: p ? 1 : 0 };
  }
  if (low === 'select * from attendance where date=?') {
    return tables.attendance.filter((a) => a.date === params[0]);
  }
  if (low === "select user_id,status,count(*) as total from attendance where date_format(date,'%y-%m')=? group by user_id,status") {
    const map = new Map();
    for (const a of tables.attendance) {
      if (String(a.date).slice(0, 7) !== params[0]) continue;
      const key = `${a.user_id}|${a.status}`;
      const cur = map.get(key) || { user_id: a.user_id, status: a.status, total: 0 };
      cur.total += 1;
      map.set(key, cur);
    }
    return [...map.values()];
  }
  if (low === 'select status,count(*) as total from attendance where date=? group by status') {
    const map = new Map();
    for (const a of tables.attendance) {
      if (a.date !== params[0]) continue;
      map.set(a.status, (map.get(a.status) || 0) + 1);
    }
    return [...map.entries()].map(([status, total]) => ({ status, total }));
  }
  if (low.startsWith('insert into attendance (user_id,date,check_in,check_out,status,note,created_by)')) {
    const existing = tables.attendance.find((a) => a.user_id === Number(params[0]) && a.date === params[1]);
    if (existing) {
      Object.assign(existing, { check_in: params[2], check_out: params[3], status: params[4], note: params[5] });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const row = push('attendance', {
      user_id: Number(params[0]), date: params[1], check_in: params[2], check_out: params[3],
      status: params[4], note: params[5], created_by: params[6], created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'select * from attendance where user_id=? and date=?') {
    return tables.attendance.filter((a) => a.user_id === Number(params[0]) && a.date === params[1]);
  }
  if (low === 'insert into attendance (user_id,date,check_in,status) values (?,?,?,?)') {
    const row = push('attendance', {
      user_id: Number(params[0]), date: params[1], check_in: params[2], check_out: null,
      status: params[3], note: null, created_by: null, created_at: nowSql(),
    });
    return { insertId: row.id, affectedRows: 1 };
  }
  if (low === 'update attendance set check_in=?,status=? where id=?') {
    const a = byId(tables.attendance, params[2]);
    if (a) { a.check_in = params[0]; a.status = params[1]; }
    return { affectedRows: a ? 1 : 0 };
  }
  if (low === 'update attendance set check_out=? where id=?') {
    const a = byId(tables.attendance, params[1]);
    if (a) a.check_out = params[0];
    return { affectedRows: a ? 1 : 0 };
  }

  // ── APPROVALS & REPORTS & PRODUCTION BOARD ─────────────────────────────────
  if (low.startsWith("select p.*,u.name as user_name,u.role from payrolls p join users u on u.id=p.user_id where p.status='diajukan'")) {
    return tables.payrolls
      .filter((p) => p.status === 'diajukan')
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .map((p) => {
        const u = byId(tables.users, p.user_id);
        return { ...p, user_name: u?.name || '', role: u?.role || '' };
      });
  }
  if (low.startsWith("select o.*,c.name as customer_name,c.company,c.phone, (select count(*) from order_items i where i.order_id=o.id) as item_count from orders o join customers c on c.id=o.customer_id where o.status='menunggu_acc'")) {
    return tables.orders
      .filter((o) => o.status === 'menunggu_acc')
      .slice(0, 20)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        return {
          ...o, customer_name: c?.name || '', company: c?.company || null, phone: c?.phone || '',
          item_count: tables.order_items.filter((i) => i.order_id === o.id).length,
        };
      });
  }
  if (low.startsWith('select coalesce(sum(amount),0) as total from payments where') && low.includes('date between ? and ?')) {
    return [{ total: tables.payments.filter((p) => p.status !== 'void' && p.date >= params[0] && p.date <= params[1]).reduce((s, p) => s + Number(p.amount), 0) }];
  }
  if (low === 'select coalesce(sum(total),0) as total from orders where date(created_at) between ? and ? and status<>?') {
    return [{ total: tables.orders.filter((o) => dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1] && o.status !== params[2]).reduce((s, o) => s + Number(o.total), 0) }];
  }
  if (low === 'select count(*) as total from orders where date(created_at) between ? and ? and status<>?') {
    return [{ total: tables.orders.filter((o) => dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1] && o.status !== params[2]).length }];
  }
  if (low === "select count(*) as total from orders where date(created_at) between ? and ? and status in ('siap_diambil','selesai')") {
    return [{ total: tables.orders.filter((o) => dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1] && ['siap_diambil', 'selesai'].includes(o.status)).length }];
  }
  if (low === 'select coalesce(avg(total),0) as total from orders where date(created_at) between ? and ? and status<>?') {
    const rows = tables.orders.filter((o) => dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1] && o.status !== params[2]);
    return [{ total: rows.length ? rows.reduce((s, o) => s + Number(o.total), 0) / rows.length : 0 }];
  }
  if (low.startsWith('select date,sum(amount) as total from payments where') && low.includes('date between ? and ? group by date')) {
    const map = new Map();
    for (const p of tables.payments) {
      if (p.status !== 'void' && p.date >= params[0] && p.date <= params[1]) map.set(p.date, (map.get(p.date) || 0) + Number(p.amount));
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, total]) => ({ date, total }));
  }
  if (low.startsWith('select method,sum(amount) as total,count(*) as count from payments where') && low.includes('date between ? and ? group by method')) {
    const map = new Map();
    for (const p of tables.payments) {
      if (p.status !== 'void' && p.date >= params[0] && p.date <= params[1]) {
        const cur = map.get(p.method) || { method: p.method, total: 0, count: 0 };
        cur.total += Number(p.amount); cur.count += 1;
        map.set(p.method, cur);
      }
    }
    return [...map.values()];
  }
  if (low.startsWith("select u.name,count(o.id) as jobs from users u left join orders o on o.designer_id=u.id")) {
    return tables.users.filter((u) => u.role === 'desainer').map((u) => ({
      name: u.name,
      jobs: tables.orders.filter((o) => o.designer_id === u.id && o.status !== 'dibatalkan' && dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1]).length,
    }));
  }
  if (low.startsWith("select u.name,count(distinct p.id) as jobs,coalesce(sum(r.used_m2),0) as used_m2")) {
    return tables.users.filter((u) => u.role === 'operator_cetak').map((u) => {
      const groups = tables.print_groups.filter((g) => g.operator_id === u.id && dateOnly(g.created_at) >= params[0] && dateOnly(g.created_at) <= params[1]);
      const gids = new Set(groups.map((g) => g.id));
      const runs = tables.print_runs.filter((r) => gids.has(r.group_id) && r.status === 'sukses');
      return {
        name: u.name,
        jobs: groups.length,
        used_m2: runs.reduce((s, r) => s + Number(r.used_m2), 0),
        efficiency: runs.length ? runs.reduce((s, r) => s + Number(r.efficiency), 0) / runs.length : 0,
      };
    });
  }
  if (low.startsWith("select u.name,count(distinct o.id) as jobs from users u left join orders o on o.finisher_id=u.id")) {
    return tables.users.filter((u) => u.role === 'finishing').map((u) => ({
      name: u.name,
      jobs: tables.orders.filter((o) => o.finisher_id === u.id && dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1]).length,
    }));
  }
  if (low === 'select coalesce(sum(total),0) as total from payrolls where status=?') {
    return [{ total: tables.payrolls.filter((p) => p.status === params[0]).reduce((s, p) => s + Number(p.total), 0) }];
  }
  if (low.startsWith('select o.id, o.no_nota, date_format(o.created_at')) {
    return tables.orders
      .filter((o) => o.status !== 'dibatalkan' && dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1])
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id)
      .map((o) => {
        const c = byId(tables.customers, o.customer_id);
        return {
          id: o.id,
          no_nota: o.no_nota,
          tanggal: dateOnly(o.created_at),
          status: o.status,
          payment_status: o.payment_status,
          subtotal: Number(o.subtotal || 0),
          discount: Number(o.discount || 0),
          tax_amount: Number(o.tax_amount || 0),
          total: Number(o.total || 0),
          paid: Number(o.paid || 0),
          customer_name: c?.name || '',
          customer_company: c?.company || null,
        };
      });
  }
  if (low.startsWith('select i.id, i.order_id, i.product_id, i.name, i.width_m, i.height_m, i.qty, i.subtotal')) {
    const validOrders = new Set(
      tables.orders
        .filter((o) => o.status !== 'dibatalkan' && dateOnly(o.created_at) >= params[0] && dateOnly(o.created_at) <= params[1])
        .map((o) => o.id),
    );
    return tables.order_items
      .filter((i) => validOrders.has(i.order_id))
      .map((i) => {
        const p = byId(tables.products, i.product_id);
        return {
          id: i.id,
          order_id: i.order_id,
          product_id: i.product_id,
          name: i.name,
          width_m: Number(i.width_m || 0),
          height_m: Number(i.height_m || 0),
          qty: Number(i.qty || 0),
          subtotal: Number(i.subtotal || 0),
          product_category: p?.category || null,
          product_cost: Number(p?.cost || 0),
        };
      });
  }
  if (low.startsWith('select r.id, r.group_id, r.material_id, r.source, r.used_length_m, r.used_width_m')) {
    return tables.print_runs
      .filter((r) => dateOnly(r.created_at) >= params[0] && dateOnly(r.created_at) <= params[1])
      .map((r) => {
        const m = byId(tables.materials, r.material_id);
        return {
          ...r,
          material_name: m?.name || '',
          material_width_m: Number(m?.width_m || 0),
          price_per_m: Number(m?.price_per_m || 0),
        };
      });
  }
  if (low.startsWith('select gi.group_id, gi.order_item_id, gi.netto_m2 from print_group_items gi join print_runs r')) {
    const validGroupIds = new Set(
      tables.print_runs
        .filter((r) => dateOnly(r.created_at) >= params[0] && dateOnly(r.created_at) <= params[1])
        .map((r) => r.group_id),
    );
    return tables.print_group_items
      .filter((gi) => validGroupIds.has(gi.group_id))
      .map((gi) => ({ group_id: gi.group_id, order_item_id: gi.order_item_id, netto_m2: Number(gi.netto_m2 || 0) }));
  }
  if (low.startsWith('select p.id, p.user_id, p.period, p.base_salary, p.allowance, p.deduction, p.total, p.note')) {
    return tables.payrolls
      .filter((p) => {
        if (p.status !== 'dibayar') return false;
        const paidDate = dateOnly(p.paid_at || p.created_at);
        return paidDate >= params[0] && paidDate <= params[1];
      })
      .map((p) => {
        const u = byId(tables.users, p.user_id);
        return {
          id: p.id,
          user_id: p.user_id,
          period: p.period,
          base_salary: Number(p.base_salary || 0),
          allowance: Number(p.allowance || 0),
          deduction: Number(p.deduction || 0),
          total: Number(p.total || 0),
          note: p.note || '',
          paid_date: dateOnly(p.paid_at || p.created_at),
          user_name: u?.name || '-',
          role: u?.role || '-',
        };
      });
  }
  if (low === "select status,count(*) as total from attendance where date_format(date,'%y-%m')=date_format(curdate(),'%y-%m') group by status") {
    const ymNow = todaySql().slice(0, 7);
    const map = new Map();
    for (const a of tables.attendance) {
      if (String(a.date).slice(0, 7) !== ymNow) continue;
      map.set(a.status, (map.get(a.status) || 0) + 1);
    }
    return [...map.entries()].map(([status, total]) => ({ status, total }));
  }
  if (low.startsWith("select o.id from orders o where o.status not in ('selesai','dibatalkan')")) {
    return tables.orders
      .filter((o) => !['selesai', 'dibatalkan'].includes(o.status))
      .sort((a, b) => (a.priority === 'express' ? 0 : 1) - (b.priority === 'express' ? 0 : 1) || String(a.deadline || '9').localeCompare(String(b.deadline || '9')) || String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 50)
      .map((o) => ({ id: o.id }));
  }
  if (low.startsWith('select g.*,m.name as material_name from print_groups g left join materials m on m.id=g.material_id where g.id in')) {
    const orderId = Number(params[0]);
    const itemIds = new Set(tables.order_items.filter((i) => i.order_id === orderId).map((i) => i.id));
    const groupIds = new Set(tables.print_group_items.filter((gi) => itemIds.has(gi.order_item_id)).map((gi) => gi.group_id));
    return tables.print_groups
      .filter((g) => groupIds.has(g.id))
      .map((g) => ({ ...g, material_name: byId(tables.materials, g.material_id)?.name || null }));
  }

  // ── ADVERTISING ORDERS & TASKS ─────────────────────────────────────────────
  if (low === 'select * from advertising_orders order by updated_at desc, created_at desc') {
    return [...tables.advertising_orders]
      .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)) || String(b.created_at).localeCompare(String(a.created_at)))
      .map((o) => ({ ...o }));
  }
  if (low === 'select * from advertising_orders where id=?') {
    return tables.advertising_orders.filter((o) => String(o.id) === String(params[0])).map((o) => ({ ...o }));
  }
  if (low === 'select count(*) as total from advertising_orders') {
    return [{ total: tables.advertising_orders.length }];
  }
  if (low.startsWith('insert into advertising_orders ') || low.startsWith('insert ignore into advertising_orders ')) {
    const exists = tables.advertising_orders.find((o) => String(o.id) === String(params[0]) || o.spk_number === params[1]);
    if (exists && low.startsWith('insert ignore')) return { affectedRows: 0 };
    const row = {
      id: params[0],
      spk_number: params[1],
      source: params[2],
      printing_order_id: params[3] ?? null,
      printing_no_nota: params[4] ?? null,
      survey_task_id: params[5] ?? null,
      customer_id: params[6] ?? null,
      customer_name: params[7],
      customer_company: params[8] ?? null,
      customer_phone: params[9] ?? null,
      location_address: params[10],
      maps_url: params[11] ?? null,
      pic_name: params[12] ?? null,
      pic_phone: params[13] ?? null,
      service_type: params[14],
      mode: params[15],
      status: params[16],
      frame_production: Number(params[17] ? 1 : 0),
      is_revisual: Number(params[18] ? 1 : 0),
      survey_notes: params[19] ?? null,
      deadline: params[20] ?? null,
      repeat_saved: Number(params[21] ? 1 : 0),
      payload_json: params[22],
      created_by: params[23] ?? null,
      completed_at: params[24] ?? null,
      created_at: params[25],
      updated_at: params[26],
    };
    tables.advertising_orders.push(row);
    return { affectedRows: 1 };
  }
  if (low.startsWith('update advertising_orders set spk_number=?,source=?,printing_order_id=?')) {
    const o = tables.advertising_orders.find((x) => String(x.id) === String(params[24]));
    if (o) {
      Object.assign(o, {
        spk_number: params[0],
        source: params[1],
        printing_order_id: params[2] ?? null,
        printing_no_nota: params[3] ?? null,
        survey_task_id: params[4] ?? null,
        customer_id: params[5] ?? null,
        customer_name: params[6],
        customer_company: params[7] ?? null,
        customer_phone: params[8] ?? null,
        location_address: params[9],
        maps_url: params[10] ?? null,
        pic_name: params[11] ?? null,
        pic_phone: params[12] ?? null,
        service_type: params[13],
        mode: params[14],
        status: params[15],
        frame_production: Number(params[16] ? 1 : 0),
        is_revisual: Number(params[17] ? 1 : 0),
        survey_notes: params[18] ?? null,
        deadline: params[19] ?? null,
        repeat_saved: Number(params[20] ? 1 : 0),
        payload_json: params[21],
        completed_at: params[22] ?? null,
        updated_at: params[23],
      });
    }
    return { affectedRows: o ? 1 : 0 };
  }
  if (low === 'delete from advertising_orders where id=?') {
    const before = tables.advertising_orders.length;
    tables.advertising_orders = tables.advertising_orders.filter((o) => String(o.id) !== String(params[0]));
    return { affectedRows: before - tables.advertising_orders.length };
  }
  if (low === 'delete from advertising_orders') {
    const before = tables.advertising_orders.length;
    tables.advertising_orders = [];
    return { affectedRows: before };
  }

  if (low === 'select id,name,width_m,height_m,qty,notes from order_items where order_id=? order by id asc') {
    return tables.order_items
      .filter((i) => i.order_id === Number(params[0]))
      .sort((a, b) => a.id - b.id)
      .map((i) => ({
        id: i.id,
        name: i.name,
        width_m: i.width_m,
        height_m: i.height_m,
        qty: i.qty,
        notes: i.notes ?? null,
      }));
  }

  if (low === 'select * from advertising_tasks order by updated_at desc, created_at desc') {
    return [...tables.advertising_tasks]
      .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)) || String(b.created_at).localeCompare(String(a.created_at)))
      .map((t) => ({ ...t }));
  }
  if (low === 'select * from advertising_tasks where id=?' || low === 'select id, code from advertising_tasks where id=?') {
    return tables.advertising_tasks.filter((t) => String(t.id) === String(params[0])).map((t) => ({ ...t }));
  }
  if (low === 'select count(*) as total from advertising_tasks') {
    return [{ total: tables.advertising_tasks.length }];
  }
  if (low.startsWith('insert into advertising_tasks ') || low.startsWith('insert ignore into advertising_tasks ')) {
    const exists = tables.advertising_tasks.find((t) => String(t.id) === String(params[0]) || t.code === params[1]);
    if (exists && low.startsWith('insert ignore')) return { affectedRows: 0 };
    const row = {
      id: params[0],
      code: params[1],
      type: params[2],
      status: params[3],
      title: params[4],
      customer_id: params[5] ?? null,
      customer_name: params[6],
      customer_company: params[7] ?? null,
      customer_phone: params[8] ?? null,
      location_address: params[9],
      maps_url: params[10] ?? null,
      pic_name: params[11] ?? null,
      pic_phone: params[12] ?? null,
      assigned_staff_id: params[13] ?? null,
      scheduled_date: params[14],
      notes: params[15] ?? null,
      survey_notes: params[16] ?? null,
      linked_adv_id: params[17] ?? null,
      linked_printing_order_id: params[18] ?? null,
      created_by: params[19] ?? null,
      payload_json: params[20],
      created_at: params[21],
      updated_at: params[22],
    };
    tables.advertising_tasks.push(row);
    return { affectedRows: 1 };
  }
  if (low.startsWith('update advertising_tasks set type=?,status=?,title=?')) {
    const t = tables.advertising_tasks.find((x) => String(x.id) === String(params[19]));
    if (t) {
      Object.assign(t, {
        type: params[0],
        status: params[1],
        title: params[2],
        customer_id: params[3] ?? null,
        customer_name: params[4],
        customer_company: params[5] ?? null,
        customer_phone: params[6] ?? null,
        location_address: params[7],
        maps_url: params[8] ?? null,
        pic_name: params[9] ?? null,
        pic_phone: params[10] ?? null,
        assigned_staff_id: params[11] ?? null,
        scheduled_date: params[12],
        notes: params[13] ?? null,
        survey_notes: params[14] ?? null,
        linked_adv_id: params[15] ?? null,
        linked_printing_order_id: params[16] ?? null,
        payload_json: params[17],
        updated_at: params[18],
      });
    }
    return { affectedRows: t ? 1 : 0 };
  }
  if (low === 'delete from advertising_tasks where id=?') {
    const before = tables.advertising_tasks.length;
    tables.advertising_tasks = tables.advertising_tasks.filter((t) => String(t.id) !== String(params[0]));
    return { affectedRows: before - tables.advertising_tasks.length };
  }
  if (low === 'delete from advertising_tasks') {
    const before = tables.advertising_tasks.length;
    tables.advertising_tasks = [];
    return { affectedRows: before };
  }

  console.warn('[AI Studio Mock DB] Unhandled SQL query:', sql);
  return [];
}

export async function mockTx(fn) {
  // Snapshot for simple rollback if transaction throws
  const { tables, seq } = getState();
  const backupTables = structuredClone(tables);
  const backupSeq = { ...seq };
  const conn = {
    execute: async (sql, params = []) => [await mockQuery(sql, params)],
    query: async (sql, params = []) => [await mockQuery(sql, params)],
  };
  try {
    return await fn(conn);
  } catch (err) {
    state.tables = backupTables;
    state.seq = backupSeq;
    throw err;
  }
}
