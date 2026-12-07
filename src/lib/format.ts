import type { Order, OrderItem } from './types';

export const rp = (value: number | string | null | undefined) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));

export const num = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const parseDate = (value?: string | null) => {
  if (!value) return null;
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const fmtDate = (value?: string | null, opts?: Intl.DateTimeFormatOptions) => {
  const date = parseDate(value);
  if (!date) return '-';
  return date.toLocaleDateString('id-ID', opts || { day: '2-digit', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (value?: string | null) => {
  const date = parseDate(value);
  if (!date) return '-';
  return date.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fmtTime = (value?: string | null) => {
  if (!value) return '-';
  return String(value).slice(0, 5);
};

export const relativeTime = (value?: string | null) => {
  const date = parseDate(value);
  if (!date) return '-';
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return fmtDate(value);
};

export const initials = (name?: string) =>
  (name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  baru: { label: 'Order Baru', tone: 'gray' },
  desain: { label: 'Proses Desain', tone: 'purple' },
  menunggu_acc: { label: 'Menunggu ACC', tone: 'amber' },
  revisi: { label: 'Revisi Desain', tone: 'orange' },
  siap_cetak: { label: 'Siap Cetak', tone: 'blue' },
  antrean_cetak: { label: 'Antrean Cetak', tone: 'cyan' },
  proses_cetak: { label: 'Proses Cetak', tone: 'blue' },
  antrean_finishing: { label: 'Antrean Finishing', tone: 'indigo' },
  proses_finishing: { label: 'Proses Finishing', tone: 'indigo' },
  siap_diambil: { label: 'Siap Diambil', tone: 'teal' },
  selesai: { label: 'Selesai', tone: 'green' },
  dibatalkan: { label: 'Dibatalkan', tone: 'red' },
};

export const ITEM_STATUS: Record<string, { label: string; tone: string }> = {
  menunggu_desain: { label: 'Menunggu desain', tone: 'gray' },
  proses_desain: { label: 'Proses desain', tone: 'purple' },
  menunggu_acc: { label: 'Menunggu ACC', tone: 'amber' },
  revisi: { label: 'Revisi', tone: 'orange' },
  disetujui: { label: 'Disetujui', tone: 'green' },
  siap_cetak: { label: 'Siap cetak', tone: 'blue' },
  antrean_cetak: { label: 'Antrean cetak', tone: 'cyan' },
  proses_cetak: { label: 'Proses cetak', tone: 'blue' },
  antrean_finishing: { label: 'Antrean finishing', tone: 'indigo' },
  proses_finishing: { label: 'Proses finishing', tone: 'indigo' },
  selesai: { label: 'Selesai', tone: 'green' },
  dibatalkan: { label: 'Dibatalkan', tone: 'red' },
};

export const DESIGN_STATUS: Record<string, { label: string; tone: string }> = {
  belum: { label: 'Belum desain', tone: 'gray' },
  proses: { label: 'Proses desain', tone: 'purple' },
  menunggu_acc: { label: 'Menunggu ACC', tone: 'amber' },
  revisi: { label: 'Revisi', tone: 'orange' },
  disetujui: { label: 'Disetujui', tone: 'green' },
  siap_cetak: { label: 'Siap cetak', tone: 'blue' },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  belum_lunas: { label: 'Belum lunas', tone: 'red' },
  dp: { label: 'DP', tone: 'amber' },
  lunas: { label: 'Lunas', tone: 'green' },
};

export const GROUP_STATUS: Record<string, { label: string; tone: string }> = {
  menunggu: { label: 'Menunggu', tone: 'gray' },
  proses: { label: 'Proses print', tone: 'blue' },
  selesai: { label: 'Selesai', tone: 'green' },
  gagal: { label: 'Gagal', tone: 'red' },
};

export const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  owner: 'Owner',
  admin: 'Admin',
  desainer: 'Desainer',
  operator_cetak: 'Operator Cetak',
  finishing: 'Finishing',
  advertising: 'Advertising',
};

export const ROLE_DESC: Record<string, string> = {
  super_admin: 'Konfigurasi sistem & pengguna',
  owner: 'Laporan, approval, dan monitoring',
  admin: 'Order, pelanggan, tagihan & operasional',
  desainer: 'Desain, revisi, ACC, hingga file cetak',
  operator_cetak: 'Penerimaan, grup, cetak & bahan',
  finishing: 'Cek item, finishing, dan packing',
  advertising: 'Fokus survei, pengerjaan rangka & pemasangan (tanpa akses proses cetak & pembuatan SPK)',
};

export const STAGES = [
  { key: 'order', label: 'Order' },
  { key: 'desain', label: 'Desain' },
  { key: 'acc', label: 'ACC' },
  { key: 'cetak', label: 'Cetak' },
  { key: 'finishing', label: 'Finishing' },
  { key: 'selesai', label: 'Selesai' },
];

const STATUS_STAGE: Record<string, number> = {
  baru: 0,
  desain: 1,
  menunggu_acc: 2,
  revisi: 2,
  siap_cetak: 3,
  antrean_cetak: 3,
  proses_cetak: 3,
  antrean_finishing: 4,
  proses_finishing: 4,
  siap_diambil: 5,
  selesai: 5,
  dibatalkan: 0,
};

export const stageIndex = (status: string) => STATUS_STAGE[status] ?? 0;

export const orderProgress = (order: Pick<Order, 'status'>) => {
  const index = stageIndex(order.status);
  if (order.status === 'selesai') return 100;
  return Math.min(96, Math.round((index / (STAGES.length - 1)) * 100));
};

export const itemSize = (item: OrderItem) => {
  if (Number(item.width_m) > 0) return `${Number(item.width_m)} × ${Number(item.height_m)} m`;
  return 'Satuan';
};

export const grossSize = (item: OrderItem) => {
  if (Number(item.gross_width_m) > 0) return `${Number(item.gross_width_m)} × ${Number(item.gross_height_m)} m`;
  return '—';
};

export const finishExtra = (item: OrderItem) => {
  const left = Number(item.extra_left_cm || 0);
  const right = Number(item.extra_right_cm || 0);
  const top = Number(item.extra_top_cm || 0);
  const bottom = Number(item.extra_bottom_cm || 0);
  const parts = [];
  if (left || right) parts.push(`K ${left}/${right} cm`);
  if (top || bottom) parts.push(`T ${top}/${bottom} cm`);
  return parts.length ? parts.join(' • ') : null;
};

export const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
};

export const monthLabel = (period: string) => {
  const [year, month] = period.split('-');
  if (!year || !month) return period;
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
};

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const thisMonth = () => todayISO().slice(0, 7);
