export type Role = 'super_admin' | 'owner' | 'admin' | 'desainer' | 'operator_cetak' | 'finishing';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  phone?: string | null;
  base_salary?: number;
  active?: number;
}

export interface Customer {
  id: number;
  code: string;
  name: string;
  company?: string | null;
  phone: string;
  email?: string | null;
  address?: string | null;
  category: 'umum' | 'reseller' | 'prioritas' | 'pegawai';
  access_token: string;
  notes?: string | null;
  order_count?: number;
  outstanding?: number;
  last_order?: string | null;
  self_url?: string;
  created_at?: string;
}

export interface Product {
  id: number;
  name: string;
  category: 'meteran' | 'satuan';
  unit: string;
  price: number;
  cost: number;
  stock: number;
  min_stock: number;
  description?: string;
  active: number;
}

export interface Finishing {
  id: number;
  name: string;
  extra_left_cm: number;
  extra_right_cm: number;
  extra_top_cm: number;
  extra_bottom_cm: number;
  price: number;
  price_unit: 'm2' | 'pcs';
  description?: string;
  active: number;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  name: string;
  finishing_id?: number | null;
  finishing_name?: string | null;
  width_m: number;
  height_m: number;
  qty: number;
  printed_qty: number;
  remaining_qty?: number;
  unit_price: number;
  finishing_cost: number;
  subtotal: number;
  notes?: string | null;
  status: string;
  preview_url?: string | null;
  file_print?: string | null;
  design_note?: string | null;
  revision_count?: number;
  material_type?: string;
  tiff_downloaded_at?: string | null;
  download_count?: number;
  downloaded?: boolean;
  product_category?: 'meteran' | 'satuan';
  gross_width_m?: number;
  gross_height_m?: number;
  netto_m2?: number;
  gross_m2?: number;
  extra_left_cm?: number;
  extra_right_cm?: number;
  extra_top_cm?: number;
  extra_bottom_cm?: number;
}

export interface Payment {
  id: number;
  order_id: number;
  amount: number;
  method: string;
  date: string;
  note?: string | null;
  proof_url?: string | null;
  status?: 'aktif' | 'void';
  void_reason?: string | null;
  voided_by_name?: string | null;
  voided_at?: string | null;
  user_name?: string;
}

export interface TimelineItem {
  id: number;
  stage: string;
  title: string;
  description?: string | null;
  actor_name?: string | null;
  created_at: string;
}

export interface DesignRevision {
  id: number;
  note: string;
  requested_by?: string;
  status: string;
  created_at: string;
  is_new?: number;
}

export interface OrderPreview {
  id: number;
  file_url: string;
  note?: string | null;
  version: number;
  is_active: number;
  created_by_name?: string;
  created_at: string;
}

export interface OrderAttachment {
  id: number;
  file_url: string;
  file_name?: string | null;
  mime?: string | null;
  size?: number | null;
  created_at: string;
}

export interface FinishingCheck {
  id: number;
  order_item_id: number;
  qty_checked: number;
  checked: number;
  checked_by_name?: string | null;
  checked_at?: string | null;
}

export interface PrintGroup {
  id: number;
  code: string;
  name: string;
  material_id?: number | null;
  material_name?: string | null;
  material_code?: string | null;
  operator_id?: number;
  operator_name?: string;
  status: 'menunggu' | 'proses' | 'selesai' | 'gagal';
  total_netto_m2: number;
  total_used_m2: number;
  notes?: string;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  items?: PrintGroupItem[];
  runs?: PrintRun[];
  netto_total_m2?: number;
}

export interface PrintGroupItem {
  id: number;
  group_id: number;
  order_item_id: number;
  qty: number;
  net_width_m: number;
  net_height_m: number;
  gross_width_m: number;
  gross_height_m: number;
  netto_m2: number;
  status: string;
  item_name: string;
  order_id: number;
  no_nota: string;
  order_qty: number;
  printed_qty: number;
  customer_name: string;
  customer_company?: string;
  finishing_name?: string;
  preview_url?: string;
  file_print?: string;
}

export interface PrintRun {
  id: number;
  source: 'roll' | 'offcut';
  used_length_m: number;
  used_width_m: number;
  netto_m2: number;
  used_m2: number;
  waste_m2: number;
  efficiency: number;
  status: 'sukses' | 'gagal';
  reason?: string;
  notes?: string;
  created_at: string;
}

export interface Order {
  id: number;
  no_nota: string;
  customer_id: number;
  customer_name: string;
  customer_company?: string;
  customer_phone: string;
  customer_email?: string;
  customer_address?: string;
  customer_category?: string;
  customer_token?: string;
  status: string;
  payment_status: 'belum_lunas' | 'dp' | 'lunas';
  design_status: string;
  subtotal: number;
  discount: number;
  tax_percent: number;
  tax_amount: number;
  total: number;
  paid: number;
  remaining: number;
  priority: 'normal' | 'express';
  notes?: string;
  design_brief?: string;
  due_date?: string | null;
  deadline?: string | null;
  approval_token: string;
  approved_name?: string | null;
  approved_at?: string | null;
  revision_note?: string | null;
  pickup_name?: string | null;
  pickup_phone?: string | null;
  pickup_note?: string | null;
  pickup_photo?: string | null;
  picked_up_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  designer_name?: string | null;
  operator_name?: string | null;
  operator_id?: number | null;
  finisher_name?: string | null;
  creator_name?: string | null;
  item_count?: number;
  total_qty?: number;
  item_statuses?: string[];
  packing_count?: number;
  can_edit?: boolean;
  items: OrderItem[];
  payments: Payment[];
  timeline: TimelineItem[];
  revisions: DesignRevision[];
  previews?: OrderPreview[];
  preview_active?: OrderPreview | null;
  attachments?: OrderAttachment[];
  finishing_checks?: FinishingCheck[];
  packing?: Array<{ id: number; photo_url: string; note?: string; packed_by_name?: string; created_at: string }>;
  print_groups?: PrintGroup[];
  qrcodes?: { nota?: string; self?: string; acc?: string };
  links?: { self: string; approval: string; verify: string; pdf: string };
  can_download_nota?: boolean;
}

export interface Material {
  id: number;
  code: string;
  name: string;
  type: string;
  width_m: number;
  initial_length_m: number;
  remaining_length_m: number;
  remaining_m2?: number;
  price_per_m: number;
  active: number;
}

export interface Offcut {
  id: number;
  material_id?: number;
  code: string;
  type: string;
  width_m: number;
  length_m: number;
  status: 'tersedia' | 'terpakai';
  material_code?: string;
  note?: string;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message?: string;
  type: string;
  link?: string | null;
  read_at?: string | null;
  created_at: string;
}

export interface Attendance {
  id: number;
  user_id: number;
  date: string;
  check_in?: string | null;
  check_out?: string | null;
  status: 'hadir' | 'izin' | 'sakit' | 'alpha' | 'libur';
  note?: string | null;
}

export interface Payroll {
  id: number;
  user_id: number;
  user_name?: string;
  role?: Role;
  period: string;
  base_salary: number;
  allowance: number;
  deduction: number;
  total: number;
  status: 'draft' | 'diajukan' | 'disetujui' | 'dibayar' | 'ditolak';
  note?: string;
  approved_at?: string;
  paid_at?: string;
  approver_name?: string;
  created_at: string;
}

export interface WaMessage {
  id: number;
  order_id?: number;
  customer_id?: number;
  no_nota?: string;
  customer_name?: string;
  phone: string;
  template: string;
  message: string;
  wa_url: string;
  status: 'pending' | 'dikirim' | 'gagal';
  source?: string;
  error_message?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface WaSession {
  status: 'disconnected' | 'connecting' | 'qr' | 'connected';
  qr: string | null;
  phone: string | null;
  name: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface WaChat {
  id: number;
  phone: string;
  jid?: string | null;
  customer_id?: number | null;
  name?: string | null;
  customer_name?: string | null;
  customer_company?: string | null;
  customer_category?: string | null;
  customer_token?: string | null;
  last_message?: string | null;
  last_direction: 'in' | 'out';
  last_message_at: string;
  unread_count: number;
}

export interface WaChatMessage {
  id: number;
  chat_id: number;
  phone: string;
  direction: 'in' | 'out';
  body: string;
  media_url?: string | null;
  media_name?: string | null;
  order_id?: number | null;
  template?: string | null;
  status: 'pending' | 'dikirim' | 'gagal' | 'diterima';
  sender_name?: string | null;
  created_at: string;
}

export interface DueReminderSettings {
  wa_auto_due_enabled: string;
  wa_auto_due_days_before: string;
  wa_auto_due_include_overdue: string;
  wa_auto_due_hour: string;
  wa_auto_due_cooldown_days: string;
  wa_auto_due_template: string;
}

export interface DueReminderCandidate {
  id: number;
  no_nota: string;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  total: number;
  paid: number;
  remaining: number;
  due_date: string;
  payment_status: string;
  status: string;
  is_overdue: boolean;
  last_reminded_at?: string | null;
  in_cooldown: boolean;
  eligible: boolean;
}

