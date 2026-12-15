import 'dotenv/config';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { mockQuery, mockTx } from './mock-db.js';
import { buildAdvertisingSeed } from './advertising-seed.js';
import { DEFAULT_WA_TEMPLATES } from './wa-template-defaults.js';
import { calcSessionStats, DEFAULT_PAY_SETTINGS } from './attendance.js';

const DB_NAME = process.env.DB_NAME || 'DB-reffo_digital_printing';
const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  decimalNumbers: true,
  dateStrings: true,
  charset: 'utf8mb4',
  connectTimeout: 2500,
};

let pool;
let useMock = false;

export function getPool() {
  if (!pool) {
    pool = mysql.createPool({ ...config, database: DB_NAME, waitForConnections: true, connectionLimit: 10 });
    pool.on('connection', (conn) => {
      conn.query(`SET time_zone='${process.env.APP_TIMEZONE || '+07:00'}'`);
    });
  }
  return pool;
}

export async function query(sql, params = []) {
  if (useMock) return mockQuery(sql, params);
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

export async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

export async function tx(fn) {
  if (useMock) return mockTx(fn);
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function txQuery(conn, sql, params = []) {
  if (useMock) return mockQuery(sql, params);
  const [rows] = await conn.execute(sql, params);
  return rows;
}

const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role ENUM('super_admin','owner','admin','desainer','operator_cetak','finishing','advertising') NOT NULL,
    phone VARCHAR(30) NULL,
    base_salary DECIMAL(14,2) NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(150) NULL,
    company VARCHAR(150) NULL,
    address TEXT NULL,
    category ENUM('umum','reseller','prioritas','pegawai') NOT NULL DEFAULT 'umum',
    access_token VARCHAR(80) NOT NULL UNIQUE,
    notes TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category ENUM('meteran','satuan') NOT NULL DEFAULT 'meteran',
    unit VARCHAR(10) NOT NULL DEFAULT 'm2',
    price DECIMAL(14,2) NOT NULL DEFAULT 0,
    cost DECIMAL(14,2) NOT NULL DEFAULT 0,
    stock DECIMAL(14,2) NOT NULL DEFAULT 0,
    min_stock DECIMAL(14,2) NOT NULL DEFAULT 0,
    description TEXT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS finishings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    extra_left_cm DECIMAL(6,2) NOT NULL DEFAULT 0,
    extra_right_cm DECIMAL(6,2) NOT NULL DEFAULT 0,
    extra_top_cm DECIMAL(6,2) NOT NULL DEFAULT 0,
    extra_bottom_cm DECIMAL(6,2) NOT NULL DEFAULT 0,
    price DECIMAL(14,2) NOT NULL DEFAULT 0,
    price_unit ENUM('m2','pcs') NOT NULL DEFAULT 'pcs',
    description TEXT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    no_nota VARCHAR(40) NOT NULL UNIQUE,
    customer_id INT NOT NULL,
    created_by INT NULL,
    designer_id INT NULL,
    operator_id INT NULL,
    finisher_id INT NULL,
    status ENUM('baru','desain','menunggu_acc','revisi','siap_cetak','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','siap_diambil','selesai','dibatalkan') NOT NULL DEFAULT 'baru',
    payment_status ENUM('belum_lunas','dp','lunas') NOT NULL DEFAULT 'belum_lunas',
    design_status ENUM('belum','proses','menunggu_acc','revisi','disetujui','siap_cetak') NOT NULL DEFAULT 'belum',
    subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    discount DECIMAL(14,2) NOT NULL DEFAULT 0,
    tax_percent DECIMAL(6,2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    total DECIMAL(14,2) NOT NULL DEFAULT 0,
    paid DECIMAL(14,2) NOT NULL DEFAULT 0,
    priority ENUM('normal','express') NOT NULL DEFAULT 'normal',
    notes TEXT NULL,
    design_brief TEXT NULL,
    attachment_brief VARCHAR(255) NULL,
    customer_file_note TEXT NULL,
    due_date DATE NULL,
    deadline DATE NULL,
    approval_token VARCHAR(80) NOT NULL UNIQUE,
    nota_token VARCHAR(80) NULL UNIQUE,
    verify_token VARCHAR(80) NULL UNIQUE,
    approved_name VARCHAR(150) NULL,
    approved_at DATETIME NULL,
    revision_note TEXT NULL,
    pickup_name VARCHAR(150) NULL,
    pickup_phone VARCHAR(30) NULL,
    pickup_note TEXT NULL,
    pickup_photo VARCHAR(255) NULL,
    picked_up_at DATETIME NULL,
    completed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
    INDEX idx_orders_status (status),
    INDEX idx_orders_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    product_id INT NULL,
    material_type VARCHAR(80) NULL,
    name VARCHAR(180) NOT NULL,
    finishing_id INT NULL,
    width_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    height_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    qty INT NOT NULL DEFAULT 1,
    printed_qty INT NOT NULL DEFAULT 0,
    unit_price DECIMAL(14,2) NOT NULL DEFAULT 0,
    finishing_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
    subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    notes TEXT NULL,
    status ENUM('menunggu_desain','proses_desain','menunggu_acc','revisi','disetujui','siap_cetak','antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','selesai','dibatalkan') NOT NULL DEFAULT 'menunggu_desain',
    preview_url VARCHAR(255) NULL,
    file_print VARCHAR(255) NULL,
    design_note TEXT NULL,
    revision_count INT NOT NULL DEFAULT 0,
    tiff_downloaded_at DATETIME NULL,
    download_count INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
    CONSTRAINT fk_items_finishing FOREIGN KEY (finishing_id) REFERENCES finishings(id) ON DELETE SET NULL,
    INDEX idx_items_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS order_attachments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    file_url VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NULL,
    mime VARCHAR(100) NULL,
    size INT NULL,
    uploaded_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_attach_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    INDEX idx_attach_order (order_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS order_previews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    file_url VARCHAR(255) NOT NULL,
    note TEXT NULL,
    version INT NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_previews_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    INDEX idx_previews_active (order_id, is_active)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS finishing_checks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    order_item_id INT NOT NULL,
    qty_checked INT NOT NULL DEFAULT 0,
    checked TINYINT(1) NOT NULL DEFAULT 0,
    checked_by INT NULL,
    checked_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_finishing_check (order_id, order_item_id),
    CONSTRAINT fk_finish_check_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_finish_check_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    method ENUM('Tunai','Transfer','QRIS') NOT NULL DEFAULT 'Tunai',
    date DATE NOT NULL,
    note VARCHAR(255) NULL,
    proof_url VARCHAR(255) NULL,
    status ENUM('aktif','void') NOT NULL DEFAULT 'aktif',
    void_reason VARCHAR(255) NULL,
    voided_by INT NULL,
    voided_at DATETIME NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS design_revisions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    note TEXT NOT NULL,
    requested_by VARCHAR(150) NULL,
    source ENUM('pelanggan','admin','internal') NOT NULL DEFAULT 'pelanggan',
    status ENUM('menunggu','dikerjakan','selesai') NOT NULL DEFAULT 'menunggu',
    created_by INT NULL,
    seen_by_designer_at DATETIME NULL,
    resolved_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_revisions_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS materials (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    type VARCHAR(80) NOT NULL,
    width_m DECIMAL(7,2) NOT NULL,
    initial_length_m DECIMAL(10,2) NOT NULL,
    remaining_length_m DECIMAL(10,2) NOT NULL,
    price_per_m DECIMAL(14,2) NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS offcuts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    material_id INT NULL,
    code VARCHAR(60) NOT NULL UNIQUE,
    type VARCHAR(80) NOT NULL,
    width_m DECIMAL(7,2) NOT NULL,
    length_m DECIMAL(10,2) NOT NULL,
    status ENUM('tersedia','terpakai') NOT NULL DEFAULT 'tersedia',
    note VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_offcuts_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS material_movements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    material_id INT NULL,
    offcut_id INT NULL,
    type ENUM('masuk','keluar','waste','adjust','offcut') NOT NULL,
    length_m DECIMAL(10,2) NOT NULL DEFAULT 0,
    width_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    area_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    ref_type VARCHAR(40) NULL,
    ref_id INT NULL,
    note VARCHAR(255) NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS print_groups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    material_id INT NULL,
    operator_id INT NULL,
    status ENUM('menunggu','proses','selesai','gagal') NOT NULL DEFAULT 'menunggu',
    total_netto_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_used_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    notes TEXT NULL,
    layout_json TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at DATETIME NULL,
    completed_at DATETIME NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS print_group_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id INT NOT NULL,
    order_item_id INT NOT NULL,
    qty INT NOT NULL,
    net_width_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    net_height_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    gross_width_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    gross_height_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    netto_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    status ENUM('menunggu','selesai','kendala') NOT NULL DEFAULT 'menunggu',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_group_items_group FOREIGN KEY (group_id) REFERENCES print_groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_group_items_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE CASCADE,
    UNIQUE KEY uq_group_item (group_id, order_item_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS print_runs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id INT NOT NULL,
    material_id INT NULL,
    offcut_id INT NULL,
    source ENUM('roll','offcut') NOT NULL DEFAULT 'roll',
    used_length_m DECIMAL(10,2) NOT NULL DEFAULT 0,
    used_width_m DECIMAL(7,2) NOT NULL DEFAULT 0,
    netto_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    used_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    waste_m2 DECIMAL(12,2) NOT NULL DEFAULT 0,
    efficiency DECIMAL(6,2) NOT NULL DEFAULT 0,
    status ENUM('sukses','gagal') NOT NULL DEFAULT 'sukses',
    reason VARCHAR(255) NULL,
    notes TEXT NULL,
    layout_json TEXT NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_runs_group FOREIGN KEY (group_id) REFERENCES print_groups(id) ON DELETE CASCADE,
    CONSTRAINT fk_runs_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS packing (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    photo_url VARCHAR(255) NULL,
    note TEXT NULL,
    packed_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_packing_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS timeline (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    stage VARCHAR(30) NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT NULL,
    actor_id INT NULL,
    actor_name VARCHAR(120) NULL,
    preview_url VARCHAR(255) NULL,
    preview_version INT NULL,
    event_tag VARCHAR(40) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_timeline_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    target_role VARCHAR(30) NULL,
    user_id INT NULL,
    title VARCHAR(180) NOT NULL,
    message TEXT NULL,
    type VARCHAR(30) NOT NULL DEFAULT 'info',
    link VARCHAR(255) NULL,
    read_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notif_role (target_role, read_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS wa_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NULL,
    customer_id INT NULL,
    phone VARCHAR(30) NOT NULL,
    template VARCHAR(40) NOT NULL,
    message TEXT NOT NULL,
    wa_url TEXT NOT NULL,
    status ENUM('pending','dikirim','gagal') NOT NULL DEFAULT 'pending',
    source VARCHAR(40) NOT NULL DEFAULT 'manual',
    error_message VARCHAR(255) NULL,
    sent_at DATETIME NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_wa_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS wa_chats (
    id INT AUTO_INCREMENT PRIMARY KEY,
    phone VARCHAR(30) NOT NULL UNIQUE,
    jid VARCHAR(100) NULL,
    customer_id INT NULL,
    name VARCHAR(150) NULL,
    last_message TEXT NULL,
    last_direction ENUM('in','out') NOT NULL DEFAULT 'out',
    last_message_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unread_count INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_wa_chats_last (last_message_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,


  `CREATE TABLE IF NOT EXISTS cash_closings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    date DATE NOT NULL UNIQUE,
    opening_cash DECIMAL(14,2) NOT NULL DEFAULT 0,
    cash_in DECIMAL(14,2) NOT NULL DEFAULT 0,
    non_cash DECIMAL(14,2) NOT NULL DEFAULT 0,
    expected_cash DECIMAL(14,2) NOT NULL DEFAULT 0,
    actual_cash DECIMAL(14,2) NOT NULL DEFAULT 0,
    difference DECIMAL(14,2) NOT NULL DEFAULT 0,
    note VARCHAR(255) NULL,
    closed_by INT NULL,
    closed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS attendance_holidays (
    id INT AUTO_INCREMENT PRIMARY KEY,
    date DATE NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS wa_templates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    template_type VARCHAR(40) NOT NULL,
    style ENUM('formal','santai') NOT NULL DEFAULT 'formal',
    name VARCHAR(120) NOT NULL,
    body TEXT NOT NULL,
    is_active TINYINT NOT NULL DEFAULT 1,
    is_system TINYINT NOT NULL DEFAULT 0,
    created_by INT NULL,
    updated_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_wa_templates_type (template_type, style, is_active)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS wa_chat_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL,
    phone VARCHAR(30) NOT NULL,
    direction ENUM('in','out') NOT NULL,
    body TEXT NOT NULL,
    media_url VARCHAR(255) NULL,
    media_name VARCHAR(180) NULL,
    order_id INT NULL,
    template VARCHAR(40) NULL,
    status ENUM('pending','dikirim','gagal','diterima') NOT NULL DEFAULT 'diterima',
    wa_message_id VARCHAR(120) NULL,
    sender_name VARCHAR(120) NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_wcm_chat FOREIGN KEY (chat_id) REFERENCES wa_chats(id) ON DELETE CASCADE,
    INDEX idx_wcm_chat (chat_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS attendance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    date DATE NOT NULL,
    check_in TIME NULL,
    check_out TIME NULL,
    status ENUM('hadir','izin','sakit','alpha','libur','cuti') NOT NULL DEFAULT 'hadir',
    note VARCHAR(255) NULL,
    created_by INT NULL,
    check_in_lat DECIMAL(10,7) NULL,
    check_in_lng DECIMAL(10,7) NULL,
    check_in_accuracy DECIMAL(8,2) NULL,
    check_out_lat DECIMAL(10,7) NULL,
    check_out_lng DECIMAL(10,7) NULL,
    check_out_accuracy DECIMAL(8,2) NULL,
    check_in_photo_url VARCHAR(255) NULL,
    check_out_photo_url VARCHAR(255) NULL,
    leave_proof_url VARCHAR(255) NULL,
    location_status ENUM('dalam_radius','luar_radius','tidak_diketahui') NULL,
    distance_m INT NULL,
    check_out_date DATE NULL,
    session_count INT NOT NULL DEFAULT 0,
    total_minutes INT NOT NULL DEFAULT 0,
    overtime_minutes INT NOT NULL DEFAULT 0,
    meal_count INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_attendance (user_id, date),
    CONSTRAINT fk_attendance_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS attendance_sessions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    check_in_at DATETIME NOT NULL,
    check_out_at DATETIME NULL,
    check_in_lat DECIMAL(10,7) NULL,
    check_in_lng DECIMAL(10,7) NULL,
    check_in_accuracy DECIMAL(8,2) NULL,
    check_in_photo_url VARCHAR(255) NULL,
    check_in_location_status ENUM('dalam_radius','luar_radius','tidak_diketahui') NULL,
    check_in_distance_m INT NULL,
    check_in_note VARCHAR(255) NULL,
    check_out_lat DECIMAL(10,7) NULL,
    check_out_lng DECIMAL(10,7) NULL,
    check_out_accuracy DECIMAL(8,2) NULL,
    check_out_photo_url VARCHAR(255) NULL,
    check_out_location_status ENUM('dalam_radius','luar_radius','tidak_diketahui') NULL,
    check_out_distance_m INT NULL,
    check_out_note VARCHAR(255) NULL,
    duration_minutes INT NULL,
    overtime_minutes INT NULL,
    meal_count INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_att_sessions_user (user_id, check_in_at),
    INDEX idx_att_sessions_open (user_id, check_out_at),
    CONSTRAINT fk_att_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS payrolls (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    period VARCHAR(7) NOT NULL,
    base_salary DECIMAL(14,2) NOT NULL DEFAULT 0,
    allowance DECIMAL(14,2) NOT NULL DEFAULT 0,
    deduction DECIMAL(14,2) NOT NULL DEFAULT 0,
    total DECIMAL(14,2) NOT NULL DEFAULT 0,
    status ENUM('draft','diajukan','disetujui','dibayar','ditolak') NOT NULL DEFAULT 'draft',
    note VARCHAR(255) NULL,
    approved_by INT NULL,
    approved_at DATETIME NULL,
    paid_at DATETIME NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_payroll (user_id, period),
    CONSTRAINT fk_payroll_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(80) PRIMARY KEY,
    value TEXT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL,
    user_name VARCHAR(120) NULL,
    role VARCHAR(30) NULL,
    action VARCHAR(80) NOT NULL,
    entity VARCHAR(60) NULL,
    entity_id INT NULL,
    detail TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS advertising_orders (
    id VARCHAR(64) PRIMARY KEY,
    spk_number VARCHAR(40) NOT NULL UNIQUE,
    source VARCHAR(20) NOT NULL DEFAULT 'manual',
    printing_order_id INT NULL,
    printing_no_nota VARCHAR(60) NULL,
    survey_task_id VARCHAR(64) NULL,
    customer_id INT NULL,
    customer_name VARCHAR(150) NOT NULL,
    customer_company VARCHAR(150) NULL,
    customer_phone VARCHAR(40) NULL,
    location_address TEXT NOT NULL,
    maps_url TEXT NULL,
    pic_name VARCHAR(150) NULL,
    pic_phone VARCHAR(40) NULL,
    service_type VARCHAR(40) NOT NULL DEFAULT 'branding_outlet',
    mode VARCHAR(20) NOT NULL DEFAULT 'single_outlet',
    status VARCHAR(30) NOT NULL DEFAULT 'survei',
    frame_production TINYINT(1) NOT NULL DEFAULT 0,
    is_revisual TINYINT(1) NOT NULL DEFAULT 0,
    survey_notes TEXT NULL,
    deadline VARCHAR(20) NULL,
    repeat_saved TINYINT(1) NOT NULL DEFAULT 0,
    payload_json LONGTEXT NOT NULL,
    created_by INT NULL,
    completed_at VARCHAR(30) NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    INDEX idx_adv_orders_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS advertising_tasks (
    id VARCHAR(64) PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    type VARCHAR(30) NOT NULL DEFAULT 'survei',
    status VARCHAR(30) NOT NULL DEFAULT 'pending_survey',
    title VARCHAR(200) NOT NULL,
    customer_id INT NULL,
    customer_name VARCHAR(150) NOT NULL,
    customer_company VARCHAR(150) NULL,
    customer_phone VARCHAR(40) NULL,
    location_address TEXT NOT NULL,
    maps_url TEXT NULL,
    pic_name VARCHAR(150) NULL,
    pic_phone VARCHAR(40) NULL,
    assigned_staff_id VARCHAR(64) NULL,
    scheduled_date VARCHAR(20) NOT NULL,
    notes TEXT NULL,
    survey_notes TEXT NULL,
    linked_adv_id VARCHAR(64) NULL,
    linked_printing_order_id INT NULL,
    created_by VARCHAR(120) NULL,
    payload_json LONGTEXT NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    INDEX idx_adv_tasks_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

export async function initDatabase() {
  try {
    const root = await mysql.createConnection(config);
    await root.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await root.end();

    const p = getPool();
    for (const statement of schema) await p.query(statement);
    await migrateSchema(p);
    for (const [key, value] of Object.entries(defaultSettings)) {
      await p.execute('INSERT IGNORE INTO settings (setting_key, value) VALUES (?,?)', [key, value]);
    }
    const [countRows] = await p.query('SELECT COUNT(*) AS total FROM users');
    if (Number(countRows[0].total) === 0) {
      await seedDatabase();
    } else if (String(process.env.SEED_DEMO_USERS || '0') === '1') {
      const added = await ensureSeedUsers(p);
      if (added.length) console.log(`[seed] Akun demo ditambahkan: ${added.join(', ')}`);
    } else {
      const [roleRows] = await p.query(
        "SELECT COUNT(DISTINCT role) AS total FROM users WHERE active=1",
      );
      if (Number(roleRows[0].total) < SEED_USERS.length) {
        console.warn('[seed] Sebagian role belum punya akun. Buat lewat menu Pengguna atau set SEED_DEMO_USERS=1 untuk akun demo.');
      }
    }
    const [advCountRows] = await p.query('SELECT COUNT(*) AS total FROM advertising_orders');
    if (Number(advCountRows[0].total) === 0) await seedAdvertisingTables(p);
    const [tplRows] = await p.query('SELECT COUNT(*) AS total FROM wa_templates');
    if (Number(tplRows[0].total) === 0) {
      for (const tpl of DEFAULT_WA_TEMPLATES) {
        await p.execute(
          'INSERT INTO wa_templates (template_type,style,name,body,is_active,is_system) VALUES (?,?,?,?,1,?)',
          [tpl.template_type, tpl.style, tpl.name, tpl.body, tpl.is_system ? 1 : 0],
        );
      }
    }
    // Backfill baris absensi lama menjadi sesi kerja (termasuk hasil seed).
    await backfillAttendanceSessions(p);
    // Bersihkan teks pengingat lama (beremoji) agar template profesional sesuai gaya default berlaku.
    await p.execute(
      "UPDATE settings SET value='' WHERE setting_key='wa_auto_due_template' AND value LIKE '%Halo *{nama}*%' AND value LIKE '%Detail nota:%' AND value LIKE '%Jika sudah melakukan pembayaran, mohon abaikan pesan ini.%'",
    ).catch(() => {});
    return { database: DB_NAME };
  } catch (error) {
    console.warn(`[AI Studio] MySQL not connected (${error.code || error.message}) — using in-memory demo database`);
    useMock = true;
    return { database: `${DB_NAME} (in-memory mock)` };
  }
}

export function getDbMode() {
  return useMock ? 'mock' : 'mysql';
}

// Migrasi berversi: kolom baru hanya diperiksa sekali per versi skema.
export const SCHEMA_VERSION = '2026-12-21-01';

// Backfill data absensi lama menjadi sesi kerja (idempoten, aman dijalankan berulang).
async function backfillAttendanceSessions(p) {
  const [rows] = await p.query(
    `SELECT a.* FROM attendance a
     WHERE a.status='hadir' AND a.check_in IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM attendance_sessions s
         WHERE s.user_id=a.user_id AND DATE(s.check_in_at)=a.date AND TIME(s.check_in_at)=a.check_in
       )`,
  );
  for (const row of rows) {
    const dateStr = String(row.date).slice(0, 10);
    const checkIn = `${dateStr} ${row.check_in}`;
    const checkOut = row.check_out ? `${dateStr} ${row.check_out}` : null;
    const stats = checkOut
      ? calcSessionStats(checkIn, checkOut, DEFAULT_PAY_SETTINGS)
      : { duration_minutes: null, overtime_minutes: null, meal_count: 1 };
    await p.execute(
      `INSERT INTO attendance_sessions
        (user_id, check_in_at, check_out_at, check_in_lat, check_in_lng, check_in_accuracy,
         check_in_photo_url, check_in_location_status, check_in_distance_m, check_in_note,
         check_out_lat, check_out_lng, check_out_accuracy, check_out_photo_url,
         check_out_location_status, check_out_distance_m, check_out_note,
         duration_minutes, overtime_minutes, meal_count)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        row.user_id, checkIn, checkOut,
        row.check_in_lat, row.check_in_lng, row.check_in_accuracy,
        row.check_in_photo_url, row.location_status, row.distance_m, row.note,
        row.check_out_lat, row.check_out_lng, row.check_out_accuracy, row.check_out_photo_url,
        row.location_status, row.distance_m, row.note,
        stats.duration_minutes, stats.overtime_minutes, stats.meal_count,
      ],
    );
    if (checkOut) {
      await p.execute(
        'UPDATE attendance SET check_out_date=?, session_count=1, total_minutes=?, overtime_minutes=?, meal_count=? WHERE id=?',
        [dateStr, stats.duration_minutes || 0, stats.overtime_minutes || 0, stats.meal_count || 0, row.id],
      );
    } else {
      await p.execute('UPDATE attendance SET session_count=1, meal_count=? WHERE id=?', [stats.meal_count || 1, row.id]);
    }
  }
}

async function migrateSchema(p) {
  await p.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(40) NOT NULL PRIMARY KEY,
    description VARCHAR(160) NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [rows] = await p.query('SELECT version FROM schema_migrations WHERE version=? LIMIT 1', [SCHEMA_VERSION]);
  if (rows.length) return;
  await ensureColumns(p);
  // Status cuti terpisah pada absensi (paket N).
  await p.query("ALTER TABLE attendance MODIFY COLUMN status ENUM('hadir','izin','sakit','alpha','libur','cuti') NOT NULL DEFAULT 'hadir'").catch(() => {});
  // Baris lama belum punya status lokasi → tandai 'tidak_diketahui' (aman, tidak menghapus data).
  await p.query("UPDATE attendance SET location_status='tidak_diketahui' WHERE location_status IS NULL").catch(() => {});
  await p.execute('INSERT IGNORE INTO schema_migrations (version, description) VALUES (?,?)', [
    SCHEMA_VERSION,
    'Sesi kerja (attendance_sessions), verifikasi pembayaran, closing kas, kalender hari libur, jadwal/batch WA, layout penataan cetak',
  ]);
}

// Menambah kolom baru pada database yang sudah ada tanpa perlu reset manual.
async function ensureColumns(p) {
  const columns = [
    ['order_items', 'material_type', 'VARCHAR(80) NULL AFTER product_id'],
    ['order_items', 'download_count', 'INT NOT NULL DEFAULT 0 AFTER tiff_downloaded_at'],
    ['design_revisions', 'seen_by_designer_at', 'DATETIME NULL AFTER created_by'],
    ['design_revisions', 'resolved_at', 'DATETIME NULL AFTER seen_by_designer_at'],
    ['orders', 'customer_file_note', 'TEXT NULL AFTER attachment_brief'],
    ['orders', 'nota_token', 'VARCHAR(80) NULL AFTER approval_token'],
    ['orders', 'verify_token', 'VARCHAR(80) NULL AFTER nota_token'],
    ['wa_messages', 'source', "VARCHAR(40) NOT NULL DEFAULT 'manual' AFTER status"],
    ['wa_messages', 'error_message', 'VARCHAR(255) NULL AFTER source'],
    ['wa_messages', 'sent_at', 'DATETIME NULL AFTER error_message'],
    ['payments', 'status', "ENUM('aktif','void') NOT NULL DEFAULT 'aktif' AFTER proof_url"],
    ['payments', 'void_reason', 'VARCHAR(255) NULL AFTER status'],
    ['payments', 'voided_by', 'INT NULL AFTER void_reason'],
    ['payments', 'voided_at', 'DATETIME NULL AFTER voided_by'],
    ['timeline', 'preview_url', 'VARCHAR(255) NULL AFTER actor_name'],
    ['timeline', 'preview_version', 'INT NULL AFTER preview_url'],
    ['timeline', 'event_tag', 'VARCHAR(40) NULL AFTER preview_version'],
    ['attendance', 'check_in_lat', 'DECIMAL(10,7) NULL AFTER created_by'],
    ['attendance', 'check_in_lng', 'DECIMAL(10,7) NULL AFTER check_in_lat'],
    ['attendance', 'check_in_accuracy', 'DECIMAL(8,2) NULL AFTER check_in_lng'],
    ['attendance', 'check_out_lat', 'DECIMAL(10,7) NULL AFTER check_in_accuracy'],
    ['attendance', 'check_out_lng', 'DECIMAL(10,7) NULL AFTER check_out_lat'],
    ['attendance', 'check_out_accuracy', 'DECIMAL(8,2) NULL AFTER check_out_lng'],
    ['attendance', 'check_in_photo_url', 'VARCHAR(255) NULL AFTER check_out_accuracy'],
    ['attendance', 'check_out_photo_url', 'VARCHAR(255) NULL AFTER check_in_photo_url'],
    ['attendance', 'location_status', "ENUM('dalam_radius','luar_radius','tidak_diketahui') NULL AFTER check_out_photo_url"],
    ['attendance', 'distance_m', 'INT NULL AFTER location_status'],
    ['attendance', 'leave_proof_url', 'VARCHAR(255) NULL AFTER check_out_photo_url'],
    ['attendance', 'check_out_date', 'DATE NULL AFTER distance_m'],
    ['attendance', 'session_count', 'INT NOT NULL DEFAULT 0 AFTER check_out_date'],
    ['attendance', 'total_minutes', 'INT NOT NULL DEFAULT 0 AFTER session_count'],
    ['attendance', 'overtime_minutes', 'INT NOT NULL DEFAULT 0 AFTER total_minutes'],
    ['attendance', 'meal_count', 'INT NOT NULL DEFAULT 0 AFTER overtime_minutes'],
    ['payments', 'verified', 'TINYINT NOT NULL DEFAULT 0 AFTER voided_at'],
    ['payments', 'verified_by', 'INT NULL AFTER verified'],
    ['payments', 'verified_at', 'DATETIME NULL AFTER verified_by'],
    ['wa_messages', 'scheduled_at', 'DATETIME NULL AFTER sent_at'],
    ['wa_messages', 'batch_id', 'VARCHAR(40) NULL AFTER scheduled_at'],
    ['print_groups', 'layout_json', 'TEXT NULL AFTER notes'],
    ['print_runs', 'layout_json', 'TEXT NULL AFTER notes'],
  ];
  for (const [table, column, definition] of columns) {
    const [rows] = await p.query(
      'SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?',
      [DB_NAME, table, column],
    );
    if (Number(rows[0].total) === 0) {
      await p.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }
  const [missingTokens] = await p.query(
    "SELECT id, nota_token, verify_token FROM orders WHERE nota_token IS NULL OR nota_token='' OR verify_token IS NULL OR verify_token=''",
  );
  for (const row of missingTokens) {
    const nt = row.nota_token || token('nt-');
    const vt = row.verify_token || token('ver-');
    await p.execute('UPDATE orders SET nota_token=?, verify_token=? WHERE id=?', [nt, vt, row.id]);
  }
  for (const [idxName, colName] of [['uq_orders_nota_token', 'nota_token'], ['uq_orders_verify_token', 'verify_token']]) {
    const [idxRows] = await p.query(
      'SELECT COUNT(*) AS total FROM information_schema.statistics WHERE table_schema=? AND table_name=? AND column_name=? AND non_unique=0',
      [DB_NAME, 'orders', colName],
    );
    if (Number(idxRows[0].total) === 0) {
      await p.query(`ALTER TABLE \`orders\` ADD UNIQUE INDEX \`${idxName}\` (\`${colName}\`)`).catch(() => {});
    }
  }
  const [roleRows] = await p.query(
    'SELECT COLUMN_TYPE AS column_type FROM information_schema.columns WHERE table_schema=? AND table_name=? AND column_name=?',
    [DB_NAME, 'users', 'role'],
  );
  if (roleRows[0] && !String(roleRows[0].column_type || '').includes("'advertising'")) {
    await p.query(
      "ALTER TABLE `users` MODIFY COLUMN `role` ENUM('super_admin','owner','admin','desainer','operator_cetak','finishing','advertising') NOT NULL DEFAULT 'admin'",
    );
  }
}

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
  max_import_file_mb: '5',
  max_design_file_mb: '50',
  wa_auto_due_enabled: '0',
  wa_auto_due_days_before: '0',
  wa_auto_due_include_overdue: '1',
  wa_auto_due_hour: '09:00',
  wa_auto_due_cooldown_days: '1',
  wa_default_style: 'formal',
  attendance_office_lat: '',
  attendance_office_lng: '',
  attendance_office_radius_m: '100',
  attendance_office_label: '',
  attendance_gps_required: '1',
  attendance_accuracy_max_m: '100',
  attendance_pay_mode: 'sessions',
  attendance_normal_hours: '8',
  attendance_meal_threshold_hours: '10',
  attendance_hourly_rate: '',
  attendance_overtime_rate: '',
  attendance_meal_allowance: '',
  attendance_meal_per_checkin: '1',
  attendance_meal_bonus_enabled: '1',
  wa_auto_reply_enabled: '0',
  wa_auto_reply_message: 'Halo {nama}, pesan Anda sudah kami terima. Admin kami akan segera membalas. Terima kasih.',
  wa_auto_reply_template_id: '',
  wa_auto_reply_style: 'formal',
  wa_auto_due_template: '',
};

const hash = (value) => bcrypt.hashSync(value, 10);
const token = (prefix = '') => prefix + crypto.randomBytes(18).toString('hex');

export const SEED_USERS = [
  ['Super Admin', 'superadmin@reffo.id', 'admin123', 'super_admin', '081200000001', 0],
  ['Owner Reffo', 'owner@reffo.id', 'owner123', 'owner', '081200000002', 0],
  ['Admin Produksi', 'admin@reffo.id', 'admin123', 'admin', '081200000003', 4500000],
  ['Dimas Desainer', 'designer@reffo.id', 'designer123', 'desainer', '081200000004', 4200000],
  ['Raka Operator', 'operator@reffo.id', 'operator123', 'operator_cetak', '081200000005', 4300000],
  ['Sari Finishing', 'finishing@reffo.id', 'finishing123', 'finishing', '081200000006', 4000000],
  ['Rudi Advertising', 'advertising@reffo.id', 'advertising123', 'advertising', '081200000007', 4300000],
];

// Menambahkan akun demo untuk role yang belum punya user pada database existing.
// Hanya berjalan bila SEED_DEMO_USERS=1 (biarkan mati di produksi).
export async function ensureSeedUsers(p = null) {
  const pool = p || getPool();
  const [rows] = await pool.query('SELECT role FROM users WHERE active=1');
  const existing = new Set(rows.map((row) => String(row.role)));
  const added = [];
  for (const [name, email, password, role, phone, baseSalary] of SEED_USERS) {
    if (existing.has(role)) continue;
    await pool.execute('INSERT IGNORE INTO users (name,email,password,role,phone,base_salary) VALUES (?,?,?,?,?,?)', [
      name, email, hash(password), role, phone, baseSalary,
    ]);
    added.push(email);
    existing.add(role);
  }
  return added;
}

async function seedDatabase() {
  const p = getPool();

  for (const [name, email, password, role, phone, baseSalary] of SEED_USERS) {
    await p.execute('INSERT INTO users (name,email,password,role,phone,base_salary) VALUES (?,?,?,?,?,?)', [
      name, email, hash(password), role, phone, baseSalary,
    ]);
  }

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
  for (const row of products) {
    await p.execute('INSERT INTO products (name,category,unit,price,cost,stock,min_stock,description) VALUES (?,?,?,?,?,?,?,?)', row);
  }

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
  for (const row of finishings) {
    await p.execute('INSERT INTO finishings (name,extra_left_cm,extra_right_cm,extra_top_cm,extra_bottom_cm,price,price_unit,description) VALUES (?,?,?,?,?,?,?,?)', row);
  }

  const customers = [
    ['CUST-001', 'Budi Santoso', '6281234567890', 'budi@majubersama.co.id', 'PT Maju Bersama', 'Jl. Soekarno Hatta No. 21, Malang', 'prioritas', 'demo-cust-maju', 'Langganan event perusahaan'],
    ['CUST-002', 'Sinta Dewi', '6282234567891', 'sinta@kreatifmedia.id', 'CV Kreatif Media', 'Jl. Ijen No. 45, Malang', 'reseller', 'demo-cust-kreatif', 'Reseller agensi'],
    ['CUST-003', 'Ahmad Fauzi', '6283234567892', null, 'Toko Berkah Jaya', 'Pasar Gadang Blok C-12, Malang', 'umum', 'demo-cust-berkah', null],
    ['CUST-004', 'Dewi Lestari', '6284234567893', 'dewi@nusantara.ac.id', 'Universitas Nusantara', 'Jl. Veteran No. 10, Malang', 'prioritas', 'demo-cust-nusantara', 'Order melalui bagian umum'],
    ['CUST-005', 'Rina Maharani', '6285234567894', null, 'Restoran Selera Nusantara', 'Jl. Semeru No. 8, Malang', 'umum', 'demo-cust-selera', null],
    ['CUST-006', 'Joko Prasetyo', '6286234567895', null, 'Komunitas Lari Sehat', 'Perum Griya Asri Blok B7, Malang', 'umum', 'demo-cust-lari', 'Event fun run 2026'],
  ];
  for (const row of customers) {
    await p.execute('INSERT INTO customers (code,name,phone,email,company,address,category,access_token,notes) VALUES (?,?,?,?,?,?,?,?,?)', row);
  }

  const materials = [
    ['FLEXI-127', 'Flexi 280gr 1.27m', 'Flexi Banner', 1.27, 50, 42.5, 18500],
    ['FLEXI-150', 'Flexi 280gr 1.50m', 'Flexi Banner', 1.5, 50, 37.8, 21000],
    ['FLEXI-320', 'Flexi 280gr 3.20m', 'Flexi Banner', 3.2, 50, 46.2, 42000],
    ['STICKER-127', 'Sticker Vinyl 1.27m', 'Sticker Vinyl', 1.27, 50, 31.4, 38000],
    ['OWV-127', 'One Way Vision 1.27m', 'One Way Vision', 1.27, 50, 47.6, 56000],
    ['ALBA-150', 'Albatros 1.50m', 'Albatros', 1.5, 50, 41.2, 41000],
    ['BACKDROP-320', 'Backdrop Indoor 3.20m', 'Backdrop', 3.2, 30, 24.5, 26000],
  ];
  for (const row of materials) {
    await p.execute('INSERT INTO materials (code,name,type,width_m,initial_length_m,remaining_length_m,price_per_m) VALUES (?,?,?,?,?,?,?)', row);
  }

  const offcuts = [
    [1, 'OFF-FLEXI-001', 'Flexi Banner', 0.62, 3.5, 'tersedia', 'Sisa potongan spanduk 3m'],
    [1, 'OFF-FLEXI-002', 'Flexi Banner', 0.95, 1.8, 'tersedia', null],
    [2, 'OFF-FLEXI-003', 'Flexi Banner', 0.7, 2.2, 'tersedia', 'Sisa event kampus'],
    [4, 'OFF-STICKER-001', 'Sticker Vinyl', 0.5, 4.0, 'tersedia', 'Sisa stiker kemasan'],
    [5, 'OFF-OWV-001', 'One Way Vision', 0.55, 1.5, 'tersedia', null],
  ];
  for (const row of offcuts) {
    await p.execute('INSERT INTO offcuts (material_id,code,type,width_m,length_m,status,note) VALUES (?,?,?,?,?,?,?)', row);
  }

  const now = new Date();
  const dstr = (d) => d.toISOString().slice(0, 10);
  const dateOffset = (days) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return dstr(d);
  };
  const dt = (days, hour = 9, minute = 30) => `${dateOffset(days)} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;

  const settings = [
    ['payroll_approved', '1'],
  ];
  for (const [key, value] of settings) await p.execute('INSERT IGNORE INTO settings (setting_key,value) VALUES (?,?)', [key, value]);

  const insertOrder = async (data, items, timeline, payments = []) => {
    const [result] = await p.execute(
      `INSERT INTO orders (no_nota,customer_id,created_by,designer_id,operator_id,finisher_id,status,payment_status,design_status,subtotal,discount,tax_percent,tax_amount,total,paid,priority,notes,design_brief,due_date,deadline,approval_token,nota_token,verify_token,approved_name,approved_at,revision_note,picked_up_at,completed_at,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        data.no_nota, data.customer_id, 3, data.designer_id ?? null, data.operator_id ?? null, data.finisher_id ?? null,
        data.status, data.payment_status, data.design_status,
        data.subtotal, data.discount ?? 0, 0, 0, data.subtotal - (data.discount ?? 0), data.paid ?? 0,
        data.priority ?? 'normal', data.notes ?? null, data.design_brief ?? null,
        dateOffset(data.due_days ?? 5), dateOffset(data.deadline_days ?? 3),
        data.approval_token ?? token('acc-'),
        data.nota_token ?? token('nt-'),
        data.verify_token ?? token('ver-'),
        data.approved_name ?? null, data.approved_at ?? null, data.revision_note ?? null,
        data.picked_up_at ?? null, data.completed_at ?? null,
        dt(data.created_days ?? 0, data.created_hour ?? 9), dt(data.created_days ?? 0, data.created_hour ?? 9),
      ],
    );
    const orderId = result.insertId;
    let idx = 0;
    for (const item of items) {
      const product = products.find((prod) => prod[0] === item.product);
      const finishing = finishings.find((fin) => fin[0] === item.finishing);
      const width = item.width ?? 0;
      const height = item.height ?? 0;
      const base = product[1] === 'meteran' ? width * height * item.qty * product[3] : item.qty * product[3];
      const finishCost = finishing ? (finishing[6] === 'm2' ? width * height * item.qty * finishing[5] : item.qty * finishing[5]) : 0;
      await p.execute(
        `INSERT INTO order_items (order_id,product_id,name,finishing_id,width_m,height_m,qty,printed_qty,unit_price,finishing_cost,subtotal,notes,status,preview_url,file_print,revision_count,tiff_downloaded_at,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          orderId, products.indexOf(product) + 1, item.name ?? product[0], finishings.indexOf(finishing) + 1,
          width, height, item.qty, item.printed_qty ?? 0, product[3], finishCost, base + finishCost,
          item.notes ?? null, item.status ?? 'menunggu_desain', item.preview ?? null, item.file ?? null,
          item.revision_count ?? 0, item.status === 'siap_cetak' || ['antrean_cetak','proses_cetak','antrean_finishing','proses_finishing','selesai'].includes(item.status) ? dt(data.created_days ?? 0, 11) : null,
          dt(data.created_days ?? 0, data.created_hour ?? 9), dt(data.created_days ?? 0, data.created_hour ?? 9),
        ],
      );
      idx++;
    }
    for (const t of timeline) {
      await p.execute('INSERT INTO timeline (order_id,stage,title,description,actor_name,created_at) VALUES (?,?,?,?,?,?)', [
        orderId, t.stage, t.title, t.desc ?? null, t.actor ?? 'Sistem', dt(t.days ?? data.created_days ?? 0, t.hour ?? 10, t.minute ?? 0),
      ]);
    }
    for (const pay of payments) {
      await p.execute('INSERT INTO payments (order_id,amount,method,date,note,created_by,created_at) VALUES (?,?,?,?,?,?,?)', [
        orderId, pay.amount, pay.method ?? 'Transfer', dateOffset(pay.days ?? 0), pay.note ?? 'Pembayaran', 3, dt(pay.days ?? 0, 13),
      ]);
    }
    return orderId;
  };

  // 1. Order baru
  await insertOrder(
    { no_nota: 'INV-260201-001', customer_id: 1, status: 'baru', payment_status: 'belum_lunas', design_status: 'belum', subtotal: 0, paid: 0, due_days: 7, deadline_days: 2, created_days: 0, created_hour: 8, notes: 'Mohon desain dibuat 2 alternatif.', design_brief: 'Banner event gathering PT Maju Bersama, warna biru navy + emas.', approval_token: 'acc-demo-maju-001' },
    [
      { product: 'Flexi Banner 280gr', name: 'Banner Gathering 3x1m', finishing: 'Mata Ayam', width: 3, height: 1, qty: 1 },
      { product: 'Sticker Vinyl', name: 'Sticker Logo Meja', finishing: 'Potong Press', width: 0.3, height: 0.3, qty: 20 },
    ],
    [{ stage: 'order', title: 'Order dibuat', desc: 'Order masuk dari Admin Produksi', actor: 'Admin Produksi' }],
  );

  // 2. Proses desain
  await insertOrder(
    { no_nota: 'INV-260201-002', customer_id: 2, designer_id: 4, status: 'desain', payment_status: 'dp', design_status: 'proses', subtotal: 0, paid: 850000, due_days: 5, deadline_days: 1, created_days: -1, created_hour: 10, notes: 'X-Banner untuk booth pameran.', design_brief: 'Desain clean, dominan putih dan oranye, logo Kreatif Media.', approval_token: 'acc-demo-kreatif-002' },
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

  // 3. Menunggu ACC pelanggan
  await insertOrder(
    { no_nota: 'INV-260201-003', customer_id: 4, designer_id: 4, status: 'menunggu_acc', payment_status: 'belum_lunas', design_status: 'menunggu_acc', subtotal: 0, paid: 0, due_days: 6, deadline_days: 2, created_days: -2, created_hour: 9, notes: 'Untuk kegiatan dies natalis.', design_brief: 'Backdrop panggung + spanduk gate, tema dies natalis ke-25.', approval_token: 'acc-demo-nusantara-003' },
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

  // 4. Siap cetak
  await insertOrder(
    { no_nota: 'INV-260201-004', customer_id: 5, designer_id: 4, status: 'siap_cetak', payment_status: 'lunas', design_status: 'siap_cetak', subtotal: 0, paid: 962500, due_days: 3, deadline_days: 1, created_days: -3, created_hour: 13, notes: 'Banner promo menu baru.', design_brief: 'Foto menu, warna hangat, teks besar.', approval_token: 'acc-demo-selera-004', approved_name: 'Rina Maharani', approved_at: dt(-1, 16) },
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

  // 5. Proses cetak + grup
  const order5 = await insertOrder(
    { no_nota: 'INV-260201-005', customer_id: 3, designer_id: 4, operator_id: 5, status: 'antrean_cetak', payment_status: 'dp', design_status: 'siap_cetak', subtotal: 0, paid: 500000, due_days: 2, deadline_days: 1, created_days: -4, created_hour: 9, notes: 'Spanduk toko dan stiker promo.', design_brief: 'Spanduk promo akhir tahun, warna merah kuning.', approval_token: 'acc-demo-berkah-005', approved_name: 'Ahmad Fauzi', approved_at: dt(-2, 10) },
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
  await p.execute(`INSERT INTO print_groups (code,name,material_id,operator_id,status,total_netto_m2,total_used_m2,notes,created_at,started_at) VALUES ('CETAK-260201-001','Spanduk & Stiker Berkah',3,5,'menunggu',10.5,12.6,'Gabungan bahan flexi + sticker',?,NULL)`, [dt(-1, 8)]);
  const [groupRow] = await p.query("SELECT id FROM print_groups WHERE code='CETAK-260201-001'");
  const [items5] = await p.query('SELECT id FROM order_items WHERE order_id=? ORDER BY id', [order5]);
  await p.execute('INSERT INTO print_group_items (group_id,order_item_id,qty,net_width_m,net_height_m,gross_width_m,gross_height_m,netto_m2,status) VALUES (?,?,?,?,?,?,?,?,?)', [groupRow[0].id, items5[0].id, 1, 3, 1.5, 3, 1.58, 4.5, 'menunggu']);
  await p.execute('INSERT INTO print_group_items (group_id,order_item_id,qty,net_width_m,net_height_m,gross_width_m,gross_height_m,netto_m2,status) VALUES (?,?,?,?,?,?,?,?,?)', [groupRow[0].id, items5[1].id, 10, 0.5, 0.5, 0.5, 0.5, 0.25, 'menunggu']);

  // 6. Finishing
  await insertOrder(
    { no_nota: 'INV-260201-006', customer_id: 6, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'antrean_finishing', payment_status: 'lunas', design_status: 'siap_cetak', subtotal: 0, paid: 350000, due_days: 2, deadline_days: 1, created_days: -5, created_hour: 11, notes: 'Spanduk untuk event fun run.', design_brief: 'Warna cerah, ilustrasi pelari, logo komunitas.', approval_token: 'acc-demo-lari-006', approved_name: 'Joko Prasetyo', approved_at: dt(-3, 9) },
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

  // 7. Siap diambil
  await insertOrder(
    { no_nota: 'INV-260201-007', customer_id: 1, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'siap_diambil', payment_status: 'lunas', design_status: 'siap_cetak', subtotal: 0, paid: 1050000, due_days: 1, deadline_days: 1, created_days: -6, created_hour: 10, notes: 'Roll up untuk resepsionis.', design_brief: 'Roll up company profile, warna biru navy.', approval_token: 'acc-demo-maju-007', approved_name: 'Budi Santoso', approved_at: dt(-4, 11) },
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

  // 8. Selesai & diambil
  await insertOrder(
    { no_nota: 'INV-260201-008', customer_id: 2, designer_id: 4, operator_id: 5, finisher_id: 6, status: 'selesai', payment_status: 'lunas', design_status: 'siap_cetak', subtotal: 0, paid: 750000, due_days: 0, deadline_days: 0, created_days: -8, created_hour: 9, notes: 'Kartu nama staf.', design_brief: 'Kartu nama minimalis, emboss nama.', approval_token: 'acc-demo-kreatif-008', approved_name: 'Sinta Dewi', approved_at: dt(-6, 10), picked_up_at: dt(-1, 16), completed_at: dt(-1, 16) },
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

  await p.execute('INSERT INTO packing (order_id,photo_url,note,packed_by,created_at) VALUES (7,?,?,6,?)', ['/uploads/demo-packing.png', 'Sudah dipacking rapi, 3 roll up dalam 1 kemasan.', dt(-1, 10)]);
  await p.execute('INSERT INTO packing (order_id,photo_url,note,packed_by,created_at) VALUES (8,?,?,6,?)', ['/uploads/demo-packing.png', '10 box kartu nama dimasukkan ke paper bag.', dt(-3, 11)]);

  // Timelines for finishing pack
  await p.execute("INSERT INTO timeline (order_id,stage,title,description,actor_name,created_at) VALUES (7,'selesai','Packing selesai','Bukti foto packing tersimpan','Sari Finishing',?)", [dt(-1, 10)]);
  await p.execute("INSERT INTO timeline (order_id,stage,title,description,actor_name,created_at) VALUES (8,'selesai','Pesanan diambil','Diambil oleh Sinta Dewi','Admin Produksi',?)", [dt(-1, 16)]);
  await p.execute("INSERT INTO timeline (order_id,stage,title,description,actor_name,created_at) VALUES (8,'selesai','Packing selesai','Bukti foto packing tersimpan','Sari Finishing',?)", [dt(-3, 11)]);

  // Revisi contoh
  await p.execute("INSERT INTO design_revisions (order_id,note,requested_by,source,status,created_at) VALUES (3,'Tulisan tanggal dies natalis kurang besar, mohon diperjelas.','Dewi Lestari','pelanggan','selesai',?)", [dt(-1, 15)]);
  await p.execute("UPDATE orders SET revision_note='Tulisan tanggal dies natalis kurang besar, mohon diperjelas.' WHERE id=3");

  // Notifikasi awal
  const notifs = [
    ['desainer', null, 'Order baru menunggu desain', 'INV-260201-001 dari PT Maju Bersama perlu didesain.', 'order', '/design'],
    ['admin', null, 'Preview menunggu ACC pelanggan', 'INV-260201-003 sudah dikirim ke pelanggan via WhatsApp.', 'acc', '/orders/3'],
    ['operator_cetak', null, 'Order siap cetak', 'INV-260201-004 sudah siap dan file TIF dapat diunduh.', 'print', '/operator'],
    ['finishing', null, 'Order menunggu finishing', 'INV-260201-006 siap masuk proses finishing.', 'finishing', '/finishing'],
    ['admin', null, 'Order siap diambil', 'INV-260201-007 sudah dipacking dan siap diambil pelanggan.', 'pickup', '/orders/7'],
    ['owner', null, 'Laporan produksi mingguan tersedia', 'Ringkasan performa produksi dan pendapatan dapat dilihat di halaman laporan.', 'report', '/reports'],
    ['advertising', null, 'Survei outlet menunggu pengukuran', 'SRV-202612-001 perlu diukur di lokasi outlet.', 'info', '/advertising/tasks'],
  ];
  for (const row of notifs) {
    await p.execute('INSERT INTO notifications (target_role,user_id,title,message,type,link) VALUES (?,?,?,?,?,?)', row);
  }

  // Absensi & payroll contoh
  const staff = [3, 4, 5, 6];
  for (const uid of staff) {
    for (let i = -5; i <= 0; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      if (d.getDay() === 0) continue;
      await p.execute('INSERT IGNORE INTO attendance (user_id,date,check_in,check_out,status,created_by) VALUES (?,?,?,?,?,?)', [
        uid, dstr(d), i === 0 ? '08:02:00' : '08:00:00', i === 0 ? null : '17:05:00', 'hadir', 3,
      ]);
    }
  }
  await p.execute("INSERT INTO payrolls (user_id,period,base_salary,allowance,deduction,total,status,note,created_by) VALUES (4,? ,4200000,350000,0,4550000,'diajukan','Insentif desain bulan ini',3)", [now.toISOString().slice(0, 7)]);
  await p.execute("INSERT INTO payrolls (user_id,period,base_salary,allowance,deduction,total,status,note,created_by) VALUES (5,? ,4300000,250000,0,4550000,'draft','Menunggu rekap produksi',3)", [now.toISOString().slice(0, 7)]);

  // WA outbox demo
  await p.execute("INSERT INTO wa_messages (order_id,customer_id,phone,template,message,wa_url,status,created_by) VALUES (3,4,'6284234567893','preview_acc','Halo Dewi, preview desain INV-260201-003 sudah siap. Silakan cek dan setujui melalui link berikut.','https://wa.me/6284234567893?text=Preview%20desain','pending',4)");

  // Preview order: satu preview mewakili seluruh order (versi awal dari data demo).
  await p.execute(`INSERT INTO order_previews (order_id,file_url,note,version,is_active,created_by)
    SELECT o.id, MIN(i.preview_url), 'Preview desain order', 1, 1, o.designer_id
    FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE i.preview_url IS NOT NULL GROUP BY o.id`);

  // Update totals for seeded orders (subtotal from items, payments)
  const [orders] = await p.query('SELECT id, discount FROM orders');
  for (const order of orders) {
    const [sums] = await p.query('SELECT COALESCE(SUM(subtotal),0) AS subtotal FROM order_items WHERE order_id=?', [order.id]);
    const [pays] = await p.query("SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id=? AND status='aktif'", [order.id]);
    const subtotal = Number(sums[0].subtotal);
    const paid = Number(pays[0].paid);
    const total = subtotal - Number(order.discount);
    const status = paid >= total && total > 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_lunas';
    await p.execute('UPDATE orders SET subtotal=?, total=?, paid=?, payment_status=? WHERE id=?', [subtotal, total, paid, status, order.id]);
  }

  await seedAdvertisingTables(p);
}

export async function seedAdvertisingTables(p = null) {
  const exec = p ? (sql, params) => p.execute(sql, params) : (sql, params) => query(sql, params);
  const { orders, tasks } = buildAdvertisingSeed();
  for (const o of orders) {
    const payloadJson = JSON.stringify({
      items: o.items || [],
      schedule: o.schedule || { team_ids: [] },
      revision_logs: o.revision_logs || [],
      photos: o.photos || [],
      pins: o.pins || [],
    });
    await exec(
      `INSERT IGNORE INTO advertising_orders (id,spk_number,source,printing_order_id,printing_no_nota,survey_task_id,customer_id,customer_name,customer_company,customer_phone,location_address,maps_url,pic_name,pic_phone,service_type,mode,status,frame_production,is_revisual,survey_notes,deadline,repeat_saved,payload_json,created_by,completed_at,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        o.id, o.spk_number, o.source, o.printing_order_id ?? null, o.printing_no_nota ?? null,
        o.survey_task_id ?? null, o.customer_id ?? null, o.customer_name, o.customer_company ?? null,
        o.customer_phone ?? null, o.location_address, o.maps_url ?? null, o.pic_name ?? null,
        o.pic_phone ?? null, o.service_type, o.mode, o.status, o.frame_production ? 1 : 0,
        o.is_revisual ? 1 : 0, o.survey_notes ?? null, o.deadline ?? null, o.repeat_saved ? 1 : 0,
        payloadJson, null, o.completed_at ?? null, o.created_at, o.updated_at,
      ],
    );
  }
  for (const t of tasks) {
    const payloadJson = JSON.stringify({
      measured_items: t.measured_items || [],
      photos: t.photos || [],
      sketches: t.sketches || [],
    });
    await exec(
      `INSERT IGNORE INTO advertising_tasks (id,code,type,status,title,customer_id,customer_name,customer_company,customer_phone,location_address,maps_url,pic_name,pic_phone,assigned_staff_id,scheduled_date,notes,survey_notes,linked_adv_id,linked_printing_order_id,created_by,payload_json,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        t.id, t.code, t.type, t.status, t.title, t.customer_id ?? null, t.customer_name,
        t.customer_company ?? null, t.customer_phone ?? null, t.location_address, t.maps_url ?? null,
        t.pic_name ?? null, t.pic_phone ?? null, t.assigned_staff_id ?? null, t.scheduled_date,
        t.notes ?? null, t.survey_notes ?? null, t.linked_adv_id ?? null, t.linked_printing_order_id ?? null,
        t.created_by ?? null, payloadJson, t.created_at, t.updated_at,
      ],
    );
  }
}
