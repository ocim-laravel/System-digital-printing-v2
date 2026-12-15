import type {
  Customer, DueReminderSettings, Order, WaChat, WaChatMessage,
} from '../../lib/types';

export const TEMPLATE_LABEL: Record<string, string> = {
  nota: 'Nota baru',
  tagihan: 'Rincian tagihan',
  reminder: 'Pengingat tagihan',
  reminder_auto: 'Jatuh tempo otomatis',
  preview_acc: 'Preview desain',
  ready: 'Siap diambil',
  completed: 'Selesai',
  approved: 'Desain disetujui',
  revision: 'Revisi',
  chat: 'Chat CRM',
  manual: 'Manual',
};

export const QUICK_REPLIES = [
  { label: 'Sapaan', text: 'Halo {nama}, terima kasih sudah menghubungi kami. Ada yang bisa kami bantu?' },
  { label: 'Cek order', text: 'Halo {nama}, pesanan Anda sedang kami proses. Kami akan kabari lagi jika ada update produksi.' },
  { label: 'File kurang', text: 'Halo {nama}, file desain Anda belum lengkap. Mohon kirim ulang file dengan resolusi tinggi ya. Terima kasih.' },
  { label: 'Siap diambil', text: 'Halo {nama}, pesanan Anda sudah siap diambil di toko kami. Silakan datang pada jam operasional. Terima kasih.' },
  { label: 'Tagihan', text: 'Halo {nama}, berikut kami ingatkan sisa pembayaran pesanan Anda. Jika sudah transfer, mohon kirim bukti bayar ya. Terima kasih.' },
  { label: 'Terima kasih', text: 'Terima kasih {nama} sudah mempercayakan cetakan Anda kepada kami. Kami tunggu order berikutnya!' },
];

export const SOURCE_LABEL: Record<string, string> = {
  auto_order: 'Order baru',
  auto_due: 'Jatuh tempo',
  nota: 'Halaman Nota',
  billing: 'Tagihan',
  design: 'Desain',
  chat: 'Live Chat',
  bulk: 'Kirim Massal',
  manual: 'Manual',
};

export const TEMPLATE_VARS = [
  '{nama}', '{no_nota}', '{total}', '{dibayar}', '{sisa}', '{jatuh_tempo}', '{link_nota}', '{perusahaan}',
  '{alamat}', '{telepon}', '{link_acc}', '{link_pdf}', '{tanda_tangan}',
];

export const DEFAULT_DUE_SETTINGS: DueReminderSettings = {
  wa_auto_due_enabled: '0',
  wa_auto_due_days_before: '1',
  wa_auto_due_include_overdue: '1',
  wa_auto_due_hour: '09:00',
  wa_auto_due_cooldown_days: '3',
  wa_auto_due_template: '',
};

export interface ThreadData {
  chat: WaChat;
  messages: WaChatMessage[];
  customer: Customer | null;
  orders: Order[];
}
