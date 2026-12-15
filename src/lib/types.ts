export type Role = 'super_admin' | 'owner' | 'admin' | 'desainer' | 'operator_cetak' | 'finishing' | 'advertising';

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
  preview_url?: string | null;
  preview_version?: number | null;
  event_tag?: string | null;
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
  layout_json?: string | null;
  layout?: import('./printLayout').PrintLayoutResult | null;
  material_id?: number | null;
  material_name?: string | null;
  material_code?: string | null;
  material_width?: number | null;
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
  customer_file_note?: string | null;
  due_date?: string | null;
  deadline?: string | null;
  approval_token: string;
  nota_token?: string;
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
  qrcodes?: { self?: string; acc?: string };
  links?: { self: string; approval: string; pdf: string };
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
  status: 'hadir' | 'izin' | 'sakit' | 'alpha' | 'libur' | 'cuti';
  note?: string | null;
  check_in_lat?: number | string | null;
  check_in_lng?: number | string | null;
  check_in_accuracy?: number | string | null;
  check_out_lat?: number | string | null;
  check_out_lng?: number | string | null;
  check_out_accuracy?: number | string | null;
  check_in_photo_url?: string | null;
  check_out_photo_url?: string | null;
  leave_proof_url?: string | null;
  location_status?: 'dalam_radius' | 'luar_radius' | 'tidak_diketahui' | null;
  distance_m?: number | null;
  check_out_date?: string | null;
  session_count?: number;
  total_minutes?: number;
  overtime_minutes?: number;
  meal_count?: number;
}

export interface AttendanceSession {
  id: number;
  user_id: number;
  check_in_at: string;
  check_out_at?: string | null;
  check_in_lat?: number | null;
  check_in_lng?: number | null;
  check_in_accuracy?: number | null;
  check_in_photo_url?: string | null;
  check_in_location_status?: string | null;
  check_in_distance_m?: number | null;
  check_in_note?: string | null;
  check_out_lat?: number | null;
  check_out_lng?: number | null;
  check_out_accuracy?: number | null;
  check_out_photo_url?: string | null;
  check_out_location_status?: string | null;
  check_out_distance_m?: number | null;
  check_out_note?: string | null;
  duration_minutes?: number | null;
  overtime_minutes?: number | null;
  meal_count?: number;
}

export interface AttendanceOffice {
  lat: number | string;
  lng: number | string;
  radius_m: number | string;
  label?: string;
  accuracy_max_m?: number | string;
  configured?: boolean;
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
  scheduled_at?: string | null;
  batch_id?: string | null;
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

export interface WaTemplate {
  id: number;
  template_type: string;
  style: 'formal' | 'santai';
  name: string;
  body: string;
  is_active: number;
  is_system: number;
  updated_at?: string | null;
}

export interface WaTemplateMeta {
  types: Array<{ key: string; label: string }>;
  styles: Array<{ key: string; label: string }>;
  default_style: 'formal' | 'santai';
  app_url: string;
  app_url_warning: string;
  company_name: string;
  wa_signature: string;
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

/* ==========================================================================
   Modul Advertising — Reffo Digital Printing
   ========================================================================== */

export type AdvertisingSource = 'printing' | 'survey' | 'manual';

export type AdvertisingStatus =
  | 'survei'
  | 'produksi_rangka'
  | 'siap_pasang'
  | 'terjadwal'
  | 'pasang'
  | 'revisual_antrean'
  | 'selesai';

export type AdvertisingServiceType =
  | 'branding_outlet'
  | 'neonbox'
  | 'papan_nama'
  | 'banner_rangka'
  | 'revisual'
  | 'sticker_kaca'
  | 'lainnya';

export type AdvertisingMode = 'single_outlet' | 'multi_pin';

export interface AdvertisingStaff {
  id: string;
  user_id?: number;
  name: string;
  role_title: string;
  phone: string;
  specialty: string;
  active: boolean;
}

export interface AdvertisingItem {
  id: string;
  name: string;
  width_m: number;
  height_m: number;
  qty: number;
  frame_production: boolean;
  material?: string;
  notes?: string;
  photo_url?: string;
  photo_caption?: string;
  saved_for_repeat?: boolean;
  original_width_m?: number;
  original_height_m?: number;
}

export interface AdvertisingSchedule {
  install_date?: string;
  install_time?: string;
  team_ids: string[];
  notes?: string;
  sj_number?: string;
}

export interface AdvertisingRevisionLog {
  id: string;
  item_id: string;
  item_name: string;
  old_width_m: number;
  old_height_m: number;
  new_width_m: number;
  new_height_m: number;
  reason: string;
  updated_by: string;
  created_at: string;
}

export interface AdvertisingDocPin {
  id: string;
  label: string;
  address?: string;
  maps_url?: string;
  notes?: string;
  created_at: string;
}

export interface AdvertisingDocPhoto {
  id: string;
  kind: 'before' | 'after' | 'pin' | 'sketch';
  pin_id?: string;
  pin_label?: string;
  item_id?: string;
  item_label?: string;
  data_url: string;
  caption?: string;
  uploaded_by: string;
  created_at: string;
}

export interface AdvertisingPrintingOrder {
  id: number;
  no_nota: string;
  customer_id?: number;
  customer_name: string;
  customer_company?: string;
  customer_phone: string;
  location_address?: string;
  deadline?: string;
  items: Array<{
    id: string;
    name: string;
    width_m: number;
    height_m: number;
    qty: number;
    material?: string;
    notes?: string;
  }>;
  created_at: string;
}

export type AdvertisingTaskType = 'survei' | 'pasang' | 'revisual' | 'maintenance';

export type AdvertisingTaskStatus =
  | 'pending_survey'
  | 'in_progress'
  | 'submitted_to_owner'
  | 'converted_to_order'
  | 'completed';

export interface AdvertisingTask {
  id: string;
  code: string;
  type: AdvertisingTaskType;
  status: AdvertisingTaskStatus;
  title: string;
  customer_id?: number;
  customer_name: string;
  customer_company?: string;
  customer_phone: string;
  location_address: string;
  maps_url?: string;
  pic_name: string;
  pic_phone: string;
  assigned_staff_id: string;
  scheduled_date: string;
  notes?: string;
  survey_notes?: string;
  measured_items?: AdvertisingItem[];
  photos?: AdvertisingDocPhoto[];
  sketches?: AdvertisingDocPhoto[];
  linked_adv_id?: string;
  linked_printing_order_id?: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface AdvertisingOrder {
  id: string;
  spk_number: string;
  source: AdvertisingSource;
  printing_order_id?: number;
  printing_no_nota?: string;
  survey_task_id?: string;
  customer_id?: number;
  customer_name: string;
  customer_company?: string;
  customer_phone: string;
  location_address: string;
  maps_url?: string;
  pic_name: string;
  pic_phone: string;
  service_type: AdvertisingServiceType;
  mode: AdvertisingMode;
  status: AdvertisingStatus;
  frame_production: boolean;
  is_revisual: boolean;
  items: AdvertisingItem[];
  schedule: AdvertisingSchedule;
  revision_logs: AdvertisingRevisionLog[];
  photos: AdvertisingDocPhoto[];
  pins: AdvertisingDocPin[];
  survey_notes?: string;
  deadline?: string;
  repeat_saved?: boolean;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}
