import React from 'react';
import {
  Activity, AlertTriangle, BadgeCheck, Banknote, BarChart3, Camera, CheckCircle2,
  Compass, Download, Eye, FileSpreadsheet, FileText, Image as ImageIcon, Layers,
  Lock, MessageCircle, Package, Plus, Printer, QrCode, Ruler, ScanLine, Send,
  ShieldCheck, Upload, Users, Wrench, XCircle,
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
  | 'owner-approvals'
  | 'owner-spk-create'
  | 'production-board'
  | 'design-workspace'
  | 'design-bulk-tif'
  | 'operator-workspace'
  | 'operator-order'
  | 'operator-print-run'
  | 'finishing-workspace'
  | 'finishing-packing'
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
    title: 'Tampilan Dashboard',
    caption: 'Ringkasan metrik operasional utama, peringatan deadline/stok, dan jalan pintas sesuai role yang login.',
    callouts: [
      'Kartu statistik atas menampilkan KPI khusus role yang login secara realtime.',
      'Panel peringatan menyorot order lewat deadline, order Express, atau tugas prioritas.',
      'Tombol aksi cepat di kanan atas langsung menuju workspace tugas utama.',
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
    caption: 'Daftar seluruh order dengan filter status, filter Terlambat, Import Excel (Admin), dan Export CSV.',
    callouts: [
      'Tombol atas kanan menyediakan Export CSV dan Buat Order (Admin juga memiliki Import Excel).',
      'Filter pill memisahkan order per tahap; untuk Operator Cetak filter Desain & Dibatalkan disembunyikan dan info harga ditutup untuk role produksi.',
      'Klik baris order untuk membuka Detail Order (khusus Operator Cetak langsung menuju Detail Cetak order).',
    ],
  },
  'order-detail': {
    id: 'order-detail',
    title: 'Tampilan Detail Order',
    caption: 'Pusat kontrol satu order: Preview Order, Timeline Produksi (gambar revisi/ACC), Edit/Batal, Pembayaran & Void.',
    callouts: [
      'Panel Desain & ACC menyediakan salin Link Self-Service, Kirim via WA, ACC Manual, dan Minta Revisi (untuk Admin & Owner).',
      'Timeline Produksi menampilkan urutan aktivitas lengkap beserta thumbnail gambar preview v1, revisi, dan ACC.',
      'Untuk role produksi (Desainer, Operator, Finishing), nominal harga, pembayaran, void, dan nota disembunyikan.',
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
    caption: 'Antrean order Siap Diambil dengan scan barcode dan modal verifikasi 2 langkah + foto bukti.',
    callouts: [
      'Klik Scan QR / Barcode atau tekan F2 dari halaman mana saja untuk memindai barcode nota.',
      'Langkah 1 menampilkan preview desain dan daftar item beserta ukuran & finishing (info harga/no. HP tampil khusus Admin).',
      'Langkah 2 mengisi nama pengambil serta wajib mengunggah/kamera Foto Bukti Serah Terima.',
    ],
  },
  nota: {
    id: 'nota',
    title: 'Tampilan Nota Digital & PDF A4',
    caption: 'Nota resmi berisi Barcode Scan Kasir, QR Portal Pelanggan, rincian item, pembayaran, dan ekspor PDF A4.',
    callouts: [
      'Header nota memuat Barcode Kasir untuk scan cepat kasir serta QR Code menuju Portal Self-Service pelanggan.',
      'Tombol di atas memungkinkan cetak langsung atau unduh versi PDF A4.',
      'Link Portal Pelanggan dapat disalin dan dikirim lewat WhatsApp langsung dari halaman ini.',
    ],
  },
  advertising: {
    id: 'advertising',
    title: 'Tampilan Survei & SPK Advertising',
    caption: 'Kelola daftar SPK pemasangan lapangan, terima/konversi hasil survei menjadi Order Cetak, dan pantau Surat Jalan.',
    callouts: [
      'Di Survei & Tugas Tim, tugas survei yang sudah diukur tim lapangan dapat disetujui, ditolak, atau dikonversi menjadi Order Cetak.',
      'Detail SPK Advertising menampilkan progres 4 langkah lapangan, foto lokasi, pin Maps, serta cetak Surat Jalan.',
      'Owner dapat langsung membuat SPK Lapangan baru dari tombol Buat SPK Lapangan.',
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
    caption: 'Atur harga produk meteran/satuan, ekstra finishing (cm), pantau roll bahan, offcut, & pergerakan stok.',
    callouts: [
      'Di Produk & Finishing, atur harga jual, harga pokok, kategori Meteran/Satuan, serta ekstra cm tiap finishing.',
      'Di Stok Bahan, lihat daftar Roll Bahan aktif (peringatan menipis <= 5 m), daftar Sisa Bahan (Offcut), serta log Pergerakan Stok (masuk/keluar/waste/offcut).',
    ],
  },
  'attendance-payroll-reports': {
    id: 'attendance-payroll-reports',
    title: 'Tampilan Absensi, Penggajian & Laporan Laba Rugi',
    caption: 'Clock In/Out harian, pengajuan & persetujuan Payroll, serta laporan penjualan, HPP/waste, performa staf & Laba Rugi.',
    callouts: [
      'Absensi: tekan Clock In Saya / Clock Out Saya atau pantau & koreksi status kehadiran staf per tanggal.',
      'Penggajian: Admin mengajukan Payroll -> Owner meninjau & menekan Setujui/Tolak -> Admin melakukan Bayar.',
      'Laporan & Analitik: pilih preset tanggal, tinjau Laba Kotor, HPP + Biaya Waste, Laba Bersih, Efisiensi Bahan, Performa Staf, lalu ekspor CSV/PDF.',
    ],
  },
  'owner-approvals': {
    id: 'owner-approvals',
    title: 'Tampilan Persetujuan Owner (Approval Center)',
    caption: 'Pusat peninjauan pengajuan gaji (Payroll) dari Admin beserta daftar order yang menunggu ACC desain pelanggan.',
    callouts: [
      'Kartu statistik atas merangkum total pengajuan payroll menunggu, total nominal gaji, serta order menunggu ACC desain.',
      'Setiap kartu Payroll menampilkan rincian Gaji Pokok, Tunjangan, Potongan, catatan Admin, serta tombol Setujui dan Tolak.',
      'Tabel Order Menunggu ACC Desain membantu Owner mengecek order yang tertahan dan langsung melakukan follow-up atau ACC Manual.',
    ],
  },
  'owner-spk-create': {
    id: 'owner-spk-create',
    title: 'Tampilan Buat SPK Lapangan Advertising',
    caption: 'Form khusus Owner untuk membuat SPK pemasangan dari Order Printing, Hasil Survei, atau Input Custom.',
    callouts: [
      'Pilih sumber data SPK: Tarik dari Order Printing, Tarik dari Hasil Survei Lapangan, atau Input Manual / Custom.',
      'Saat menarik Order Printing, sistem otomatis mengaktifkan penanda REVISUAL (Tim Lapangan Saja) jika seluruh item tidak butuh produksi rangka.',
      'Lengkapi jadwal pasang, alamat/Maps, PIC lokasi, serta centang anggota tim lapangan (hingga 6 personil).',
    ],
  },
  'production-board': {
    id: 'production-board',
    title: 'Tampilan Monitoring Produksi (5 Kolom)',
    caption: 'Papan Kanban real-time antrean Desain & ACC, Siap Cetak, Cetak, Finishing, hingga Siap Diambil.',
    callouts: [
      'Gunakan filter Hanya Express atau kolom pencarian untuk melacak order prioritas di tiap tahap.',
      'Finishing melihat halaman ini dalam Mode Baca-Saja (hanya pantau, kartu tidak bisa diklik) dan role produksi tidak melihat harga.',
      'Beralih antara tampilan Papan Kanban dan Daftar Tabel menggunakan tombol di kanan atas.',
    ],
  },
  'design-workspace': {
    id: 'design-workspace',
    title: 'Tampilan Workspace Desain',
    caption: 'Antrean desain, sorotan Revisi Baru, terima order, upload 1 Preview Order (JPG/PNG), dan kirim link ACC.',
    callouts: [
      'Banner & kartu Revisi di atas langsung menandai order yang baru mendapat catatan revisi dari pelanggan/Admin.',
      'Klik Terima Order untuk mengambil pekerjaan, lalu cek catatan brief & unduh lampiran pelanggan di Detail.',
      'Unggah 1 file Preview Order (JPG/PNG disarankan agar tampil di browser) lalu klik Kirim link ACC via WhatsApp atau modal wa.me.',
    ],
  },
  'design-bulk-tif': {
    id: 'design-bulk-tif',
    title: 'Tampilan Upload TIF Massal & Riwayat Revisi',
    caption: 'Unggah file final TIF per item atau Upload TIF Massal dengan pencocokan nama file otomatis setelah ACC.',
    callouts: [
      'Setelah pelanggan menyetujui desain, pilih beberapa file .tif/.tiff/.pdf sekaligus melalui tombol Upload TIF Massal.',
      'Sistem otomatis mencocokkan nama file dengan nama item (status Cocok), dan Desainer tetap bisa mengubah pasangan manual.',
      'Klik Simpan Pemetaan untuk mengunggah seluruh file TIF sekaligus dan mendorong order masuk ke antrean Operator Cetak.',
    ],
  },
  'operator-workspace': {
    id: 'operator-workspace',
    title: 'Tampilan Operator Cetak (Fase 1 & Fase 2)',
    caption: 'Alur Fase 1 terima order & pantau kelengkapan TIF, serta Fase 2 filter bahan sejenis untuk membuat Grup Cetak.',
    callouts: [
      'Fase 1 (Terima Order): Order Express tampil di paling atas lengkap dengan progress kelengkapan file TIF dan jumlah unduhan.',
      'Fase 2 (Pilih & Grup): Filter per jenis bahan (1 grup wajib 1 jenis bahan saja) lalu atur qty yang akan naik cetak.',
      'Panel kanan otomatis menghitung Total Netto m², Total Kotor m² (termasuk ekstra finishing), serta Lebar & Panjang maksimal.',
    ],
  },
  'operator-order': {
    id: 'operator-order',
    title: 'Tampilan Detail Order Cetak (/operator/orders/:id)',
    caption: 'Halaman khusus operator untuk melihat Preview ACC, memeriksa ekstra finishing, mengunduh TIF/ZIP, dan Terima Order.',
    callouts: [
      'Preview Order ditampilkan selebar layar agar mudah memeriksa desain sebelum mencetak.',
      'Centang beberapa item untuk klik Unduh ZIP sekaligus atau klik Unduh per baris item (setiap unduhan tercatat di log).',
      'Klik Terima Order untuk mengunci desain dari revisi dan memindahkan item masuk ke fase pengelompokan cetak.',
    ],
  },
  'operator-print-run': {
    id: 'operator-print-run',
    title: 'Tampilan Fase 3 Proses Print & Potong Stok',
    caption: 'Jalankan 1 grup cetak aktif, input pemakaian Roll/Offcut, hitung Efisiensi/Waste, simpan offcut samping, & Koreksi Stok.',
    callouts: [
      'Hanya 1 grup yang boleh berstatus Proses Print secara bersamaan agar perhitungan pemakaian roll akurat.',
      'Modal Selesai Print mendukung sumber Roll Baru maupun Offcut, otomatis menghitung Efisiensi (%) dan Waste (m²), serta menyimpan sisa potongan samping (>= 0,1 m) menjadi Offcut baru.',
      'Jika hasil rusak, gunakan tombol Gagal Cetak untuk mencatat waste ke stok tanpa menutup jatah cetak ulang item; gunakan Koreksi Stok untuk menyelaraskan fisik roll/offcut.',
    ],
  },
  'finishing-workspace': {
    id: 'finishing-workspace',
    title: 'Tampilan Antrean Finishing & Packing',
    caption: 'Antrean order selesai cetak dengan prioritas Express, jenis finishing, dan progres pengecekan item (Cek X/Y).',
    callouts: [
      'Order Express otomatis muncul di urutan paling atas antrean.',
      'Klik Terima & Mulai Finishing pada order baru agar status berubah menjadi Proses Finishing.',
      'Kartu menampilkan progress Cek X/Y serta catatan finishing sebelum membuka modal Selesai & Packing.',
    ],
  },
  'finishing-packing': {
    id: 'finishing-packing',
    title: 'Tampilan Modal Checklist 2-Tahap & Bukti Packing',
    caption: 'Tab 1 Pengecekan Item (simpan bertahap hingga 100% cocok) untuk membuka Tab 2 Bukti Packing wajib.',
    callouts: [
      'Tab 1 (Pengecekan Item) menampilkan preview ACC, ukuran Netto/Ekstra, jenis finishing, catatan item, serta input Qty Aktual.',
      'Klik Simpan Item Tercentang untuk menyimpan progres cek sebagian kapan saja tanpa menutup proses kerja.',
      'Tab 2 (Ambil Bukti Packing) otomatis terbuka kuncinya setelah semua item tersimpan 100% cocok; wajib unggah/foto bukti packing sebelum menekan Simpan & Selesai.',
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
              <span className="mock-title">Dashboard Operasional</span>
              <span className="mock-btn-primary"><Plus size={10} /> Aksi Utama Role</span>
            </div>
            <div className="mock-kpi-4">
              <div className="mock-kpi"><span>Antrean Aktif</span><b>12</b></div>
              <div className="mock-kpi"><span>Proses Hari Ini</span><b>6</b></div>
              <div className="mock-kpi warn"><span>Perlu Tindakan</span><b>3</b></div>
              <div className="mock-kpi danger"><span>Lewat Deadline</span><b>2</b></div>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title"><BarChart3 size={10} /> Tren / Ringkasan</div>
                <div className="mock-bars">
                  <i style={{ height: '40%' }} /><i style={{ height: '65%' }} /><i style={{ height: '50%' }} />
                  <i style={{ height: '85%' }} /><i style={{ height: '70%' }} /><i style={{ height: '95%' }} />
                </div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Prioritas &amp; Deadline</div>
                <div className="mock-row"><span>INV-260201-008 <em className="mock-express">Express</em></span><span className="mock-tag teal">Proses</span></div>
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
                <div className="mock-box-title">Aksi &amp; Audit Pembayaran</div>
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
              <div className="mock-actions-row">
                <span className="mock-tag teal"><ShieldCheck size={9} /> Mode Produksi: Tanpa Info Harga</span>
                <span className="mock-btn-primary"><ScanLine size={10} /> Scan QR (F2)</span>
              </div>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">1. Verifikasi Preview &amp; Item</div>
                <div className="mock-row"><span>Spanduk Gate (3×1 m) × 2</span><span className="mock-tag teal">Mata Ayam</span></div>
                <div className="mock-row"><span>Preview ACC Desain</span><span className="mock-tag green">Cocok</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">2. Penerima &amp; Foto Bukti (Wajib)</div>
                <div className="mock-input">Nama Pengambil: Budi</div>
                <div className="mock-upload-mini"><Camera size={11} /> Foto Bukti / Kamera Langsung</div>
                <div className="mock-btn-primary full">Konfirmasi &amp; Selesaikan Orderan</div>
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
              <span className="mock-title">SPK Advertising &amp; Survei Tim</span>
              <span className="mock-btn-primary"><Plus size={10} /> Buat SPK Lapangan</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><Wrench size={10} /> Survei Lapangan Masuk</div>
                <div className="mock-row"><span>Neon Box Toko A (2×1 m)</span><span className="mock-tag green">Disetujui</span></div>
                <div className="mock-btn-primary full">Buat Order Cetak / Buat SPK</div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Daftar SPK Aktif</div>
                <div className="mock-row"><span>SPK-014 · Branding Outlet</span><span className="mock-tag teal">Pemasangan</span></div>
                <div className="mock-row"><span>SPK-013 · Baliho Kota</span><span className="mock-tag indigo">REVISUAL</span></div>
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
              <span className="mock-title">Produk, Finishing &amp; Stok Bahan</span>
              <span className="mock-btn-primary"><Plus size={10} /> Roll / Offcut / Log</span>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title"><Layers size={10} /> Katalog Produk &amp; Ekstra Finishing</div>
                <div className="mock-row"><span>Flexi 340gr (Meteran)</span><b>Rp 28.000/m²</b></div>
                <div className="mock-row"><span>Selongsong (Ekstra T/B +5cm)</span><b>+5 cm</b></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">Stok Roll Bahan &amp; Offcut</div>
                <div className="mock-row"><span>Flexi 340gr · Sisa 18.4 m</span><span className="mock-tag green">Aman</span></div>
                <div className="mock-row"><span>Albatros · Sisa 3.2 m</span><span className="mock-tag danger">Menipis (&le;5m)</span></div>
              </div>
            </div>
          </div>
        );

      case 'attendance-payroll-reports':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Laporan, Laba Rugi, Absensi &amp; Payroll</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft"><FileSpreadsheet size={10} /> CSV/Excel</span>
                <span className="mock-btn-primary"><FileText size={10} /> Unduh PDF</span>
              </div>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><BarChart3 size={10} /> Laba Rugi &amp; Efisiensi</div>
                <div className="mock-row"><span>Penjualan - HPP - Waste - Payroll</span><b>Laba Bersih</b></div>
                <div className="mock-row"><span>Efisiensi Bahan &amp; Performa Staf</span><span className="mock-tag teal">Aktif</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Absensi &amp; Status Payroll</div>
                <div className="mock-row"><span>Clock In / Out &amp; Rekap Hadir</span><span className="mock-tag green">Hadir</span></div>
                <div className="mock-row"><span>Payroll Disetujui Owner</span><span className="mock-btn-soft">Bayar (Admin)</span></div>
              </div>
            </div>
          </div>
        );

      case 'owner-approvals':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Approval Center (Persetujuan Owner)</span>
              <span className="mock-tag amber">2 Menunggu Keputusan</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><BadgeCheck size={10} /> Pengajuan Payroll Admin</div>
                <div className="mock-row"><span><b>Andi</b> (Operator Cetak) · Maret</span><b>Rp 3.450.000</b></div>
                <div className="mock-row"><span>Pokok + Tunjangan − Potongan</span><span className="mock-tag amber">Menunggu</span></div>
                <div className="mock-actions-row">
                  <span className="mock-btn-primary"><CheckCircle2 size={10} /> Setujui</span>
                  <span className="mock-btn-soft"><XCircle size={10} /> Tolak</span>
                </div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Order Menunggu ACC Desain</div>
                <div className="mock-row"><span>INV-260201-009 · PT Karya</span><span className="mock-tag amber">Menunggu ACC</span></div>
                <div className="mock-row"><span>INV-260201-004 · Toko Sinar</span><span className="mock-tag teal">Buka Detail</span></div>
              </div>
            </div>
          </div>
        );

      case 'owner-spk-create':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Buat SPK Lapangan Advertising</span>
              <span className="mock-tag indigo"><Compass size={9} /> Khusus Owner / Super Admin</span>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">Dari Order Printing</span>
              <span className="mock-chip">Dari Hasil Survei</span>
              <span className="mock-chip">Input Custom</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title">Sumber Order &amp; Mode REVISUAL</div>
                <div className="mock-input">INV-260201-011 · Branding Toko Kopi</div>
                <div className="mock-row"><span>Tanpa produksi rangka?</span><span className="mock-tag indigo">Auto REVISUAL</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title"><Users size={10} /> Tim Lapangan &amp; Jadwal</div>
                <div className="mock-row"><span>☑ Teknisi A  ☑ Teknisi B</span><span className="mock-tag teal">2 dipilih</span></div>
                <div className="mock-btn-primary full"><CheckCircle2 size={10} /> Terbitkan SPK</div>
              </div>
            </div>
          </div>
        );

      case 'production-board':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Monitoring Produksi</span>
              <div className="mock-actions-row">
                <span className="mock-tag amber"><Eye size={9} /> Finishing: Mode Baca-Saja</span>
                <span className="mock-btn-soft">Papan / Tabel</span>
              </div>
            </div>
            <div className="mock-grid-4">
              <div className="mock-box">
                <div className="mock-box-title"><Activity size={10} /> Desain &amp; ACC</div>
                <div className="mock-row"><span>Toko Berkah</span><span className="mock-tag amber">3</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Siap Cetak</div>
                <div className="mock-row"><span>CV Maju</span><span className="mock-tag teal">2</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Cetak / Finishing</div>
                <div className="mock-row"><span>PT Jaya <em className="mock-express">Exp</em></span><span className="mock-tag indigo">4</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title">Siap Diambil</div>
                <div className="mock-row"><span>Sinta Dewi</span><span className="mock-tag green">5</span></div>
              </div>
            </div>
          </div>
        );

      case 'design-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Workspace Desain</span>
              <span className="mock-tag orange"><AlertTriangle size={9} /> 2 Revisi Baru Perlu Ditinjau</span>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">Semua</span>
              <span className="mock-chip">Belum Dikerjakan</span>
              <span className="mock-chip">Dikerjakan</span>
              <span className="mock-chip">Menunggu ACC</span>
              <span className="mock-chip danger">Revisi (2)</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><ImageIcon size={10} /> Preview Order (JPG / PNG)</div>
                <div className="mock-row"><span>1. Terima Order Desain</span><span className="mock-btn-soft">Terima</span></div>
                <div className="mock-row"><span>2. Upload Preview v1/v2</span><span className="mock-btn-primary"><Upload size={10} /> Upload Preview</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title"><Send size={10} /> Persetujuan Pelanggan</div>
                <div className="mock-row"><span>Kirim Link ACC WA / wa.me</span><span className="mock-btn-soft">Kirim link ACC</span></div>
                <div className="mock-row"><span>Catatan revisi tampil otomatis</span><span className="mock-tag orange">Revisi baru</span></div>
              </div>
            </div>
          </div>
        );

      case 'design-bulk-tif':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Upload TIF Satuan &amp; Upload TIF Massal</span>
              <span className="mock-tag green">Setelah ACC Pelanggan</span>
            </div>
            <div className="mock-box highlight">
              <div className="mock-box-title"><Upload size={10} /> Pemetaan File TIF Massal ke Item Order</div>
              <div className="mock-row"><span>spanduk-gate-depan.tif &rarr; Item #1 Spanduk Gate</span><span className="mock-tag green">Cocok Otomatis</span></div>
              <div className="mock-row"><span>banner-kanan.tif &rarr; Item #2 Standing Banner</span><span className="mock-tag amber">Pilih Manual</span></div>
              <div className="mock-btn-primary full"><CheckCircle2 size={10} /> Simpan Pemetaan &amp; Kirim ke Siap Cetak</div>
            </div>
          </div>
        );

      case 'operator-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Operator Cetak (Fase 1 &amp; Fase 2)</span>
              <span className="mock-tag teal">1 Grup = 1 Jenis Bahan</span>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">1. Terima Order</span>
              <span className="mock-chip">2. Pilih &amp; Grup</span>
              <span className="mock-chip">3. Proses Print</span>
            </div>
            <div className="mock-split">
              <div className="mock-box">
                <div className="mock-box-title">Antrean Order &amp; Kelengkapan TIF</div>
                <div className="mock-row"><span>INV-260201-012 <em className="mock-express">Express</em></span><span className="mock-tag green">TIF 2/2</span></div>
                <div className="mock-row"><span>Ukuran Kotor = Netto + Ekstra</span><span className="mock-btn-soft">Detail Order</span></div>
              </div>
              <div className="mock-box highlight">
                <div className="mock-box-title"><Layers size={10} /> Grup Baru (Filter Bahan)</div>
                <div className="mock-row"><span>Flexi 340gr • 3 item dipilih</span><b>14,5 m²</b></div>
                <div className="mock-btn-primary full"><Plus size={10} /> Buat Grup Cetak</div>
              </div>
            </div>
          </div>
        );

      case 'operator-order':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Detail Order Cetak (#INV-260201-012)</span>
              <div className="mock-actions-row">
                <span className="mock-btn-soft"><Download size={10} /> Unduh ZIP (2)</span>
                <span className="mock-btn-primary"><CheckCircle2 size={10} /> Terima Order</span>
              </div>
            </div>
            <div className="mock-box highlight">
              <div className="mock-box-title"><Ruler size={10} /> Preview ACC &amp; Daftar File TIF Siap Cetak</div>
              <div className="mock-row"><span>☑ Item 1 · Spanduk Gate (Kotor 3.1×1.1 m)</span><span className="mock-btn-soft">Unduh TIF</span></div>
              <div className="mock-row"><span>☑ Item 2 · Backdrop Event (Kotor 4.1×2.1 m)</span><span className="mock-btn-soft">Unduh TIF</span></div>
            </div>
          </div>
        );

      case 'operator-print-run':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Fase 3 — Proses Print, Potong Stok &amp; Koreksi</span>
              <span className="mock-btn-soft">Koreksi Stok Roll/Offcut</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title"><Printer size={10} /> Selesai Print Grup (1 Aktif)</div>
                <div className="mock-row"><span>Sumber: Roll Flexi 340gr / Offcut</span><span className="mock-tag teal">Efisiensi 91%</span></div>
                <div className="mock-row"><span>☑ Simpan sisa samping (&ge; 0,1m) ke Offcut</span><span className="mock-tag green">Otomatis</span></div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title"><AlertTriangle size={10} /> Gagal Cetak (Waste)</div>
                <div className="mock-row"><span>Alasan: Tinta rusak / Bahan kusut</span><span className="mock-tag danger">Catat Waste</span></div>
                <div className="mock-row"><span>Item tetap siap dicetak ulang</span><span className="mock-tag amber">Cetak Ulang</span></div>
              </div>
            </div>
          </div>
        );

      case 'finishing-workspace':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Finishing &amp; Packing</span>
              <span className="mock-express">Order Express Teratas</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title">Antrean Masuk (antrean_finishing)</div>
                <div className="mock-row"><span>INV-260201-012 <em className="mock-express">Express</em></span><span className="mock-tag amber">3 item</span></div>
                <div className="mock-btn-primary full">Terima &amp; Mulai Finishing</div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title">Proses Finishing (Cek Bertahap)</div>
                <div className="mock-row"><span>INV-260201-009 · Mata Ayam</span><span className="mock-tag teal">Cek 2/3</span></div>
                <div className="mock-btn-soft full">Lanjutkan Cek / Packing</div>
              </div>
            </div>
          </div>
        );

      case 'finishing-packing':
        return (
          <div className="mock-screen-body">
            <div className="mock-topbar">
              <span className="mock-title">Modal Selesai &amp; Packing (2 Tab)</span>
              <span className="mock-tag green">Simpan Bertahap Aktif</span>
            </div>
            <div className="mock-filter-strip">
              <span className="mock-chip active">1. Pengecekan Item (2/2)</span>
              <span className="mock-chip"><Lock size={9} /> 2. Ambil Bukti Packing (Wajib)</span>
            </div>
            <div className="mock-split">
              <div className="mock-box highlight">
                <div className="mock-box-title">Tab 1 — Checklist &amp; Qty Aktual</div>
                <div className="mock-row"><span>☑ Spanduk 3×1m · Mata Ayam</span><b>Aktual: 2 / 2</b></div>
                <div className="mock-btn-soft full">Simpan Item Tercentang</div>
              </div>
              <div className="mock-box">
                <div className="mock-box-title"><Camera size={10} /> Tab 2 — Foto Bukti Packing</div>
                <div className="mock-upload-mini"><Camera size={11} /> Kamera / File Packing</div>
                <div className="mock-btn-primary full">Simpan &amp; Selesai</div>
              </div>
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
