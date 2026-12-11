import React from 'react';
import {
  Banknote, BarChart3, Camera, CheckCircle2, FileSpreadsheet, FileText,
  Image as ImageIcon, Layers, MessageCircle, Package, Plus, Printer,
  QrCode, ScanLine, Send, Upload, Users, Wrench,
} from 'lucide-react';

export type ScreenPreviewId =
  | 'dashboard'
  | 'create-order'
  | 'orders'
  | 'order-detail'
  | 'customers'
  | 'billing'
  | 'pickup'
  | 'nota'
  | 'advertising'
  | 'whatsapp'
  | 'catalog-stock'
  | 'attendance-payroll-reports'
  | 'design-workspace'
  | 'operator-workspace'
  | 'finishing-workspace'
  | 'settings-workspace';

export interface ScreenPreviewMeta {
  id: ScreenPreviewId;
  title: string;
  caption: string;
  callouts: string[];
}

export const SCREEN_PREVIEWS: Record<ScreenPreviewId, ScreenPreviewMeta> = {
  dashboard: {
    id: 'dashboard',
    title: 'Tampilan Dashboard Admin',
    caption: 'Ringkasan order hari ini, omzet bulan berjalan, piutang, order terlambat deadline, dan shortcut cepat.',
    callouts: [
      'Kartu statistik atas menampilkan jumlah Order Hari Ini, Omzet, Piutang, dan Antrean Produksi secara realtime.',
      'Chip Deadline Terlewat & Order Express memudahkan Admin memprioritaskan order yang harus segera ditindaklanjuti.',
      'Tombol Buat Order Baru di kanan atas langsung membuka form input order.',
    ],
  },
  'create-order': {
    id: 'create-order',
    title: 'Tampilan Buat Order Baru',
    caption: 'Form input pelanggan, item bebas (tidak tertimpa jenis bahan), ukuran netto, lampiran, dan DP.',
    callouts: [
      'Bagian Pelanggan bisa memilih pelanggan lama atau klik Pelanggan Baru tanpa keluar dari halaman.',
      'Kolom Nama item bebas diisi (mis. "Spanduk Gate Depan") dan tidak berubah saat memilih Produk/jenis bahan.',
      'Panel Ringkasan di kanan otomatis menghitung Subtotal, Diskon, Pajak, Uang DP, dan Sisa Tagihan.',
    ],
  },
  orders: {
    id: 'orders',
    title: 'Tampilan Manajemen Order',
    caption: 'Daftar seluruh order lengkap dengan filter status, filter Terlambat, Import Excel, dan Export CSV.',
    callouts: [
      'Tombol atas kanan menyediakan Export CSV, Import Excel (pesanan massal), dan Buat Order.',
      'Filter pill memisahkan order per tahap: Semua, Aktif, Desain, Cetak, Finishing, Siap Diambil, Selesai.',
      'Klik baris order mana saja untuk membuka Detail Order, atau klik ikon nota / dompet di kanan baris.',
    ],
  },
  'order-detail': {
    id: 'order-detail',
    title: 'Tampilan Detail Order',
    caption: 'Pusat kontrol satu order: Preview Order, Timeline Produksi (dengan gambar revisi/ACC), Edit/Batal, Pembayaran & Void.',
    callouts: [
      'Panel Desain & ACC menyediakan salin Link Self-Service, Kirim via WA, ACC Manual, dan Minta Revisi.',
      'Timeline Produksi menampilkan urutan aktivitas lengkap beserta thumbnail gambar preview v1, revisi, dan ACC.',
      'Aksi Edit Detail & Item serta Batalkan Order aktif selama order belum masuk tahap cetak.',
    ],
  },
  customers: {
    id: 'customers',
    title: 'Tampilan Database Pelanggan',
    caption: 'Daftar pelanggan, kategori, total piutang, chat WhatsApp CRM, dan pengaturan link Portal Self-Service.',
    callouts: [
      'Klik Tambah Pelanggan untuk mendaftarkan kontak baru lengkap dengan kategori (Umum/Reseller/Prioritas).',
      'Klik baris pelanggan untuk melihat histori seluruh order, menyalin Link Portal, atau Reset Link jika diperlukan.',
      'Ikon pesan di kanan baris langsung membuka percakapan pelanggan di WhatsApp Center.',
    ],
  },
  billing: {
    id: 'billing',
    title: 'Tampilan Tagihan & Nota',
    caption: 'Kelola piutang, bayar satuan atau centang multi-nota sekaligus, kirim pengingat WA, dan Buka Laci Kasir.',
    callouts: [
      'Tab memisahkan nota Belum Lunas, DP / Sebagian, dan Lunas.',
      'Centang beberapa nota belum lunas lalu klik Bayar Terpilih untuk melunasi sekaligus.',
      'Tombol Buka Laci mengirim perintah buka cash drawer ke printer thermal kasir.',
    ],
  },
  pickup: {
    id: 'pickup',
    title: 'Tampilan Serah Terima & Scan Barcode (F2)',
    caption: 'Antrean order Siap Diambil dengan scan barcode kasir dan modal konfirmasi 2 langkah + foto bukti.',
    callouts: [
      'Klik Scan QR / Barcode atau tekan F2 dari halaman mana saja untuk memindai barcode nota.',
      'Langkah 1 menampilkan status pelunasan, galeri preview hasil desain, dan daftar item pesanan.',
      'Langkah 2 mengisi nama & nomor HP pengambil serta wajib mengunggah Foto Bukti Serah Terima.',
    ],
  },
  nota: {
    id: 'nota',
    title: 'Tampilan Nota Digital & PDF A4',
    caption: 'Nota resmi berisi Barcode Scan Kasir, QR Portal Pelanggan, rincian item, pembayaran, dan ekspor PDF A4.',
    callouts: [
      'Header nota memuat Barcode Kasir untuk scan cepat kasir serta QR Code menuju Portal Self-Service pelanggan.',
      'Tombol di atas memungkinkan Admin mencetak nota langsung atau mengunduh versi PDF A4.',
      'Link Portal Pelanggan dapat disalin dan dikirim lewat WhatsApp langsung dari halaman ini.',
    ],
  },
  advertising: {
    id: 'advertising',
    title: 'Tampilan Survei Advertising & Monitoring Produksi',
    caption: 'Konversi hasil survei lapangan menjadi Order Cetak serta pantau papan produksi seluruh divisi (read-only).',
    callouts: [
      'Di Survei & Tugas Tim, tugas survei yang sudah diukur tim lapangan punya tombol Buat Order Cetak.',
      'Detail SPK Advertising menampilkan jadwal pemasangan, foto lokasi, titik Maps, dan cetak Surat Jalan.',
      'Monitoring Produksi menampilkan papan antrean Desain, Cetak, dan Finishing dalam mode baca-saja.',
    ],
  },
  whatsapp: {
    id: 'whatsapp',
    title: 'Tampilan WhatsApp Center',
    caption: 'Scan QR WhatsApp toko, balas pesan di Live Chat CRM, cek Riwayat Pengiriman, dan Otomasi Jatuh Tempo.',
    callouts: [
      'Panel atas menunjukkan status koneksi WhatsApp toko dan tombol Scan QR untuk menautkan perangkat.',
      'Tab Live Chat CRM menampilkan daftar percakapan di kiri, isi chat di tengah, dan nota aktif pelanggan di kanan.',
      'Tab Riwayat Pengiriman dan Otomasi Jatuh Tempo dipakai untuk kirim ulang pesan gagal & penagihan otomatis.',
    ],
  },
  'catalog-stock': {
    id: 'catalog-stock',
    title: 'Tampilan Katalog Produk, Finishing & Stok Bahan',
    caption: 'Atur harga produk meteran/satuan, ekstra finishing (cm), tambah bahan roll baru, dan catat Restock.',
    callouts: [
      'Di Produk & Finishing, atur harga jual, harga pokok, kategori Meteran/Satuan, serta ekstra cm tiap finishing.',
      'Di Stok Bahan, Admin dapat klik Tambah Bahan untuk roll baru atau klik Restock untuk menambah panjang bahan.',
    ],
  },
  'attendance-payroll-reports': {
    id: 'attendance-payroll-reports',
    title: 'Tampilan Absensi, Penggajian & Laporan Laba Rugi',
    caption: 'Clock In/Out harian, pengajuan & pembayaran Payroll, serta laporan penjualan, HPP, dan Laba Rugi.',
    callouts: [
      'Absensi: tekan Clock In Saya / Clock Out Saya atau koreksi status kehadiran staf per tanggal.',
      'Penggajian: klik Buat Payroll untuk membuat & mengajukan gaji ke Owner, lalu klik Bayar setelah disetujui.',
      'Laporan & Analitik: pilih preset tanggal (Hari Ini / 7 Hari / Bulan Ini) dan ekspor ke CSV/Excel atau PDF.',
    ],
  },
  'design-workspace': {
    id: 'design-workspace',
    title: 'Tampilan Workspace Desain',
    caption: 'Antrean desain, upload preview JPG/PNG untuk ACC, highlight revisi, dan upload file TIF siap cetak.',
    callouts: [
      'Order dengan permintaan revisi otomatis muncul dengan sorotan khusus agar langsung diprioritaskan.',
      'Upload Preview JPG/PNG mengirim link persetujuan ke pelanggan; setelah ACC baru unggah file TIF siap cetak.',
    ],
  },
  'operator-workspace': {
    id: 'operator-workspace',
    title: 'Tampilan Operator Cetak',
    caption: 'Alur 3 fase: terima order & unduh TIF/ZIP, buat grup per bahan, proses print & potong stok roll/sisa.',
    callouts: [
      'Fase 1 menerima order & mengunduh file TIF satuan atau ZIP.',
      'Fase 2 & 3 mengelompokkan item sejenis, menjalankan 1 grup aktif, lalu mencatat pemakaian roll/offcut atau waste.',
    ],
  },
  'finishing-workspace': {
    id: 'finishing-workspace',
    title: 'Tampilan Finishing & Packing',
    caption: 'Checklist qty tiap item dengan panduan preview ACC dan unggah foto bukti packing.',
    callouts: [
      'Order Express otomatis berada di paling atas antrean.',
      'Semua item dan qty wajib tercentang sesuai pesanan sebelum unggah foto bukti packing.',
    ],
  },
  'settings-workspace': {
    id: 'settings-workspace',
    title: 'Tampilan Pengaturan Sistem',
    caption: 'Konfigurasi profil toko, pajak, awalan nomor nota, dan manajemen akun/role karyawan.',
    callouts: [
      'Atur identitas usaha yang tampil di Nota Digital & PDF A4.',
      'Kelola akun dan role karyawan agar tiap divisi hanya mengakses menu sesuai tugasnya.',
    ],
  },
};

export function GuideScreenPreview({ id, compact = false }: { id: ScreenPreviewId; compact?: boolean }) {
  const renderBody = () => {
    switch (id) {
      case 'dashboard':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Dashboard Admin</span>
              <span className="mock-btn-primary"><Plus size={10} /> Buat Order Baru</span>
            </div>
            <div className="mock-kpi-4">
              <div className="mock-kpi"><span>Order Hari Ini</span><b>12</b></div>
              <div className="mock-kpi"><span>Omzet Bulan Ini</span><b>Rp 48,5 jt</b></div>
              <div className="mock-kpi warn"><span>Piutang</span><b>Rp 9,2 jt</b></div>
              <div className="mock-kpi danger"><span>Terlambat</span><b>2</b></div>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">Grafik Pemasukan 14 Hari</div>
                <div className="mock-bars">
                  <i style={{ height: '40%' }} /><i style={{ height: '65%' }} /><i style={{ height: '50%' }} />
                  <i style={{ height: '85%' }} /><i style={{ height: '70%' }} /><i style={{ height: '95%' }} />
                </div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Order Terbaru</div>
                <div className="mock-row"><span>INV-260201-008</span><span className="mock-tag teal">Desain</span></div>
                <div className="mock-row"><span>INV-260201-007</span><span className="mock-tag amber">Menunggu ACC</span></div>
                <div className="mock-row"><span>INV-260201-006</span><span className="mock-tag green">Siap Diambil</span></div>
              </div>
            </div>
          </div>
        );

      case 'create-order':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Buat Order Baru</span>
              <span className="mock-btn-soft">Import Excel</span>
            </div>
            <div className="mock-split wide-left">
              <div className="mock-stack">
                <div className="mock-box">
                  <div className="mock-box-title"><Users size={10} /> Pelanggan <span className="mock-pill-action">+ Pelanggan Baru</span></div>
                  <div className="mock-input">PT Maju Jaya • 0812-xxxx-xxxx</div>
                </div>
                <div className="mock-box highlight">
                  <div className="mock-box-title"><Package size={10} /> Item Order</div>
                  <div className="mock-grid-2">
                    <div className="mock-field"><span>Nama item (bebas)</span><div className="mock-input focus">Spanduk Gate Depan</div></div>
                    <div className="mock-field"><span>Produk (jenis bahan)</span><div className="mock-input">Flexi 340gr • Rp 28.000/m²</div></div>
                  </div>
                  <div className="mock-grid-4">
                    <div className="mock-field"><span>Panjang</span><div className="mock-input">3 m</div></div>
                    <div className="mock-field"><span>Lebar</span><div className="mock-input">1 m</div></div>
                    <div className="mock-field"><span>Qty</span><div className="mock-input">2</div></div>
                    <div className="mock-field"><span>Finishing</span><div className="mock-input">Mata Ayam</div></div>
                  </div>
                </div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Ringkasan Tagihan</div>
                <div className="mock-row"><span>Subtotal</span><b>Rp 188.000</b></div>
                <div className="mock-row"><span>Diskon / Pajak</span><span>Rp 0</span></div>
                <div className="mock-row highlight-row"><span>Uang DP (Transfer)</span><b>Rp 100.000</b></div>
                <div className="mock-btn-primary full"><CheckCircle2 size={10} /> Simpan Order</div>
              </div>
            </div>
          </div>
        );

      case 'orders':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Manajemen Order</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft">Export CSV</span>
                <span className="mock-btn-soft">Import Excel</span>
                <span className="mock-btn-primary"><Plus size={10} /> Buat Order</span>
              </div>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">Semua</span>
              <span className="mock-chip">Desain</span>
              <span className="mock-chip">Cetak</span>
              <span className="mock-chip">Finishing</span>
              <span className="mock-chip">Siap Diambil</span>
              <span className="mock-chip danger">Terlambat (2)</span>
            </div>
            <div className="mock-box">
              <div className="mock-table-head">
                <span>Nota &amp; Pelanggan</span><span>Status</span><span>Pembayaran</span><span>Total</span>
              </div>
              <div className="mock-table-row">
                <span><b>INV-260201-008</b> · Toko Berkah</span>
                <span className="mock-tag amber">Menunggu ACC</span>
                <span className="mock-tag amber">DP</span>
                <b>Rp 350.000</b>
              </div>
              <div className="mock-table-row">
                <span><b>INV-260201-007</b> · CV Karya <em className="mock-express">Express</em></span>
                <span className="mock-tag teal">Siap Diambil</span>
                <span className="mock-tag green">Lunas</span>
                <b>Rp 640.000</b>
              </div>
            </div>
          </div>
        );

      case 'order-detail':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Detail INV-260201-008</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft">Lihat Nota</span>
                <span className="mock-btn-soft">Duplikat</span>
                <span className="mock-btn-primary">Catat Bayar</span>
              </div>
            </div>
            <div className="mock-split wide-left">
              <div className="mock-stack">
                <div className="mock-box">
                  <div className="mock-box-title"><ImageIcon size={10} /> Desain &amp; ACC <span className="mock-tag teal">v2</span></div>
                  <div className="mock-actions-row">
                    <span className="mock-btn-dark">ACC Manual</span>
                    <span className="mock-btn-soft">Minta Revisi</span>
                    <span className="mock-btn-soft"><Send size={10} /> Kirim via WA</span>
                  </div>
                </div>
                <div className="mock-box highlight">
                  <div className="mock-box-title">Timeline Produksi</div>
                  <div className="mock-timeline-mini">
                    <div><i className="dot teal" /><span>Preview revisi v2 dikirim</span><span className="mock-thumb-mini">IMG</span></div>
                    <div><i className="dot orange" /><span>Revisi diminta (Preview v1)</span><span className="mock-thumb-mini">IMG</span></div>
                  </div>
                </div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Aksi Admin &amp; Pembayaran</div>
                <div className="mock-btn-soft full">Edit Detail &amp; Item</div>
                <div className="mock-row"><span>DP Transfer</span><span className="mock-tag danger">Void</span></div>
                <div className="mock-qr-mini"><QrCode size={18} /><span>QR Portal + Barcode</span></div>
              </div>
            </div>
          </div>
        );

      case 'customers':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Pelanggan</span>
              <span className="mock-btn-primary"><Plus size={10} /> Tambah Pelanggan</span>
            </div>
            <div className="mock-box">
              <div className="mock-table-head">
                <span>Pelanggan</span><span>Kategori</span><span>Piutang</span><span>Aksi</span>
              </div>
              <div className="mock-table-row">
                <span><b>PT Nusantara</b> · 0813-xxxx</span>
                <span className="mock-tag indigo">Reseller</span>
                <b className="mock-danger-txt">Rp 1.250.000</b>
                <span className="mock-actions-row"><MessageCircle size={11} /> <QrCode size={11} /></span>
              </div>
              <div className="mock-table-row">
                <span><b>Sinta Dewi</b> · 0857-xxxx</span>
                <span className="mock-tag amber">Prioritas</span>
                <span>—</span>
                <span className="mock-actions-row"><MessageCircle size={11} /> <QrCode size={11} /></span>
              </div>
            </div>
            <div className="mock-box highlight">
              <div className="mock-box-title">Detail Portal Self-Service</div>
              <div className="mock-row"><span>https://app.../self/c/token</span><span className="mock-btn-soft">Reset Link</span></div>
            </div>
          </div>
        );

      case 'billing':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Tagihan &amp; Nota</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft">Buka Laci</span>
                <span className="mock-btn-soft">Export CSV</span>
              </div>
            </div>
            <div className="mock-bulk-bar">
              <span>2 nota dipilih · Sisa <b>Rp 490.000</b></span>
              <span className="mock-btn-primary"><Banknote size={10} /> Bayar Terpilih</span>
            </div>
            <div className="mock-box">
              <div className="mock-table-row">
                <span>☑ <b>INV-260201-008</b> · Toko Berkah</span>
                <span className="mock-tag amber">DP</span>
                <span className="mock-btn-soft">Bayar</span>
              </div>
              <div className="mock-table-row">
                <span>☑ <b>INV-260201-005</b> · CV Maju</span>
                <span className="mock-tag danger">Belum Lunas</span>
                <span className="mock-btn-soft">Bayar</span>
              </div>
            </div>
          </div>
        );

      case 'pickup':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Serah Terima</span>
              <span className="mock-btn-primary"><ScanLine size={10} /> Scan QR / Barcode (F2)</span>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">1. Cek Tagihan &amp; Preview</div>
                <div className="mock-row"><span>Status Bayar</span><span className="mock-tag green">Lunas</span></div>
                <div className="mock-row"><span>2× Spanduk Gate (3×1 m)</span><span className="mock-tag teal">Cocok</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">2. Penerima &amp; Foto Bukti</div>
                <div className="mock-input">Nama Pengambil: Budi</div>
                <div className="mock-upload-mini"><Camera size={11} /> Foto Bukti Serah Terima</div>
                <div className="mock-btn-primary full">Selesaikan Serah Terima</div>
              </div>
            </div>
          </div>
        );

      case 'nota':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Nota Digital</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft"><Printer size={10} /> Cetak</span>
                <span className="mock-btn-primary"><FileText size={10} /> Unduh PDF A4</span>
              </div>
            </div>
            <div className="mock-box">
              <div className="mock-nota-head">
                <div><b>NOTA DIGITAL</b><span>INV-260201-008</span></div>
                <div className="mock-barcode">|||||||||||||||</div>
                <div className="mock-qr-box"><QrCode size={16} /></div>
              </div>
              <div className="mock-row"><span>Spanduk Gate Depan (3×1 m × 2)</span><b>Rp 188.000</b></div>
              <div className="mock-row"><span>DP / Sisa Tagihan</span><b>Lunas</b></div>
            </div>
          </div>
        );

      case 'advertising':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Survei Advertising &amp; Monitoring</span>
              <span className="mock-tag indigo">Monitoring: Read-Only</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><Wrench size={10} /> Hasil Survei Lapangan</div>
                <div className="mock-row"><span>Neon Box Toko A (2×1 m)</span><span className="mock-tag green">Siap</span></div>
                <div className="mock-btn-primary full">Buat Order Cetak dari Survei</div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Papan Monitoring Produksi</div>
                <div className="mock-row"><span>Desain</span><b>4 order</b></div>
                <div className="mock-row"><span>Cetak</span><b>3 order</b></div>
                <div className="mock-row"><span>Finishing</span><b>2 order</b></div>
              </div>
            </div>
          </div>
        );

      case 'whatsapp':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">WhatsApp Center</span>
              <span className="mock-btn-primary"><QrCode size={10} /> Scan QR WA</span>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">Live Chat CRM</span>
              <span className="mock-chip">Riwayat Pengiriman</span>
              <span className="mock-chip">Otomasi Jatuh Tempo</span>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">Percakapan Pelanggan</div>
                <div className="mock-row"><span>Toko Berkah</span><span className="mock-tag teal">1 baru</span></div>
                <div className="mock-row"><span>Budi Santoso</span><span>Terkirim</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">Chat &amp; Nota Aktif</div>
                <div className="mock-input">Kirim link ACC / balas pesan...</div>
                <div className="mock-btn-primary full"><Send size={10} /> Kirim Pesan</div>
              </div>
            </div>
          </div>
        );

      case 'catalog-stock':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Produk, Finishing &amp; Stok</span>
              <span className="mock-btn-primary"><Plus size={10} /> Tambah Produk / Bahan</span>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title"><Layers size={10} /> Katalog Produk &amp; Finishing</div>
                <div className="mock-row"><span>Flexi 340gr (Meteran)</span><b>Rp 28.000/m²</b></div>
                <div className="mock-row"><span>Selongsong (Ekstra T/B 5cm)</span><b>Rp 5.000/pcs</b></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">Stok Roll Bahan</div>
                <div className="mock-row"><span>Flexi 340gr · 3.2m</span><span className="mock-btn-soft">Restock</span></div>
                <div className="mock-row"><span>Albatros · 1.5m</span><span className="mock-tag danger">Menipis</span></div>
              </div>
            </div>
          </div>
        );

      case 'attendance-payroll-reports':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Absensi, Payroll &amp; Laporan</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft"><FileSpreadsheet size={10} /> CSV/Excel</span>
                <span className="mock-btn-primary"><FileText size={10} /> Unduh PDF</span>
              </div>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">Absensi &amp; Payroll</div>
                <div className="mock-row"><span>Clock In / Out Saya</span><span className="mock-tag green">Hadir</span></div>
                <div className="mock-row"><span>Payroll Disetujui Owner</span><span className="mock-btn-soft">Bayar</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title"><BarChart3 size={10} /> Laba Rugi</div>
                <div className="mock-row"><span>Penjualan - HPP - Payroll</span><b>Laba Bersih</b></div>
                <div className="mock-row"><span>Preset: Hari Ini / Bulan Ini</span><span className="mock-tag teal">Aktif</span></div>
              </div>
            </div>
          </div>
        );

      case 'design-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Workspace Desain</span>
              <span className="mock-tag orange">2 Revisi Masuk</span>
            </div>
            <div className="mock-box highlight">
              <div className="mock-box-title">Antrean &amp; Upload Preview / TIF</div>
              <div className="mock-row"><span>Terima Order Desain</span><span className="mock-btn-soft">Upload Preview (JPG/PNG)</span></div>
              <div className="mock-row"><span>Setelah ACC Pelanggan</span><span className="mock-btn-primary"><Upload size={10} /> Upload TIF Siap Cetak</span></div>
            </div>
          </div>
        );

      case 'operator-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Operator Cetak (3 Fase)</span>
              <span className="mock-tag teal">1 Grup Proses</span>
            </div>
            <div className="mock-box highlight">
              <div className="mock-row"><span>1. Terima Order &amp; Unduh TIF / ZIP</span><span className="mock-btn-soft">Download ZIP</span></div>
              <div className="mock-row"><span>2. Grup Bahan Sejenis → Mulai Print</span><span className="mock-btn-primary">Selesai / Catat Waste</span></div>
            </div>
          </div>
        );

      case 'finishing-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Finishing &amp; Packing</span>
              <span className="mock-express">Express Teratas</span>
            </div>
            <div className="mock-box highlight">
              <div className="mock-row"><span>☑ Checklist Qty &amp; Preview ACC</span><span className="mock-tag green">Sesuai</span></div>
              <div className="mock-row"><span>Foto Bukti Packing</span><span className="mock-btn-primary">Selesai Finishing</span></div>
            </div>
          </div>
        );

      case 'settings-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Pengaturan Sistem</span>
              <span className="mock-btn-primary">Simpan Pengaturan</span>
            </div>
            <div className="mock-box">
              <div className="mock-row"><span>Profil Toko, Pajak, Prefix Nota</span><span className="mock-tag teal">Aktif</span></div>
              <div className="mock-row"><span>Manajemen User &amp; Role</span><span className="mock-btn-soft">Kelola Akun</span></div>
            </div>
          </div>
        );
    }
  };

  return (
    <div className={`mock-screen ${compact ? 'compact' : ''}`} aria-hidden="true">
      <div className="mock-browser-bar">
        <span className="mock-dots"><i /><i /><i /></span>
        <span className="mock-url">Reffo Production</span>
      </div>
      {renderBody()}
    </div>
  );
}
