import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, BadgeCheck, BookOpen, CheckCircle2, ChevronDown, ChevronUp,
  ClipboardCheck, Eye, HelpCircle, Info, Layers, Maximize2, PackageCheck,
  Palette, Printer, ScanLine, Settings, ShieldCheck, ShoppingBag, Users, Wrench, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_DESC, ROLE_LABEL } from '../lib/format';
import { Badge, Button, Empty, Modal, PageHeader, SearchBox } from '../components/ui';
import {
  GuideScreenPreview, SCREEN_PREVIEWS, ScreenPreviewId,
} from '../components/GuideScreenPreview';

type RoleKey = 'super_admin' | 'owner' | 'admin' | 'desainer' | 'operator_cetak' | 'finishing' | 'advertising';

interface GuideMenuLink {
  label: string;
  desc: string;
  previewId: ScreenPreviewId;
}

interface GuideStep {
  title: string;
  detail: string;
  previewId: ScreenPreviewId;
  previewLabel?: string;
  secondaryPreviewId?: ScreenPreviewId;
  actions?: string[];
  tip?: string;
}

interface GuideFaq {
  q: string;
  a: string;
}

interface RoleGuide {
  role: RoleKey;
  tagline: string;
  primaryPreviewLabel: string;
  primaryPreviewId: ScreenPreviewId;
  activeStages: number[];
  menus: GuideMenuLink[];
  steps: GuideStep[];
  rules: string[];
  faqs: GuideFaq[];
}

const PRODUCTION_FLOW = [
  { step: 1, label: 'Order & DP', detail: 'Input item, ukuran netto, lampiran, dan DP' },
  { step: 2, label: 'Desain & ACC', detail: 'Preview JPG/PNG, revisi, lalu ACC pelanggan' },
  { step: 3, label: 'Cetak & Stok', detail: 'File TIF, grup sejenis, potong stok roll/sisa' },
  { step: 4, label: 'Finishing', detail: 'Cek jumlah item, mata ayam/laminasi, foto packing' },
  { step: 5, label: 'Serah Terima', detail: 'Pelunasan tagihan, foto pengambil, Nota PDF' },
  { step: 6, label: 'Advertising', detail: 'Survei lapangan, rangka, pemasangan & surat jalan' },
];

const ROLE_GUIDES: Record<RoleKey, RoleGuide> = {
  admin: {
    role: 'admin',
    tagline: 'Mengelola order cetak, pelanggan, pembayaran & nota digital, serah terima, WhatsApp CRM, katalog, stok, absensi, payroll, serta laporan.',
    primaryPreviewLabel: 'Lihat Tampilan Dashboard',
    primaryPreviewId: 'dashboard',
    activeStages: [1, 2, 5],
    menus: [
      { label: 'Dashboard', desc: 'Ringkasan order hari ini, omzet bulan berjalan, piutang, order terlambat deadline, & jalan pintas cepat.', previewId: 'dashboard' },
      { label: 'Manajemen Order', desc: 'Filter status/pembayaran/terlambat, cari nota, Buat Order, Import Excel, dan Export CSV.', previewId: 'orders' },
      { label: 'Serah Terima', desc: 'Scan barcode (F2), cek pelunasan & preview item, isi pengambil, lalu unggah foto bukti serah terima.', previewId: 'pickup' },
      { label: 'Pelanggan', desc: 'Tambah/edit pelanggan, cek piutang & histori order, Chat WA CRM, dan reset link portal.', previewId: 'customers' },
      { label: 'Tagihan & Nota', desc: 'Catat bayar satuan/multi-nota, kirim pengingat WA, Buka Laci Kasir, dan Export CSV tagihan.', previewId: 'billing' },
      { label: 'Monitoring Produksi', desc: 'Pantau papan status order Desain, Cetak, dan Finishing secara baca-saja (read-only).', previewId: 'advertising' },
      { label: 'Survei & SPK Advertising', desc: 'Pantau SPK Advertising dan konversi hasil survei lapangan menjadi Order Cetak.', previewId: 'advertising' },
      { label: 'Produk & Finishing', desc: 'Tambah/edit produk meteran/satuan, harga jual/pokok, dan ukuran ekstra finishing (cm).', previewId: 'catalog-stock' },
      { label: 'Stok Bahan', desc: 'Pantau sisa roll & offcut, tambah master bahan baru, dan catat Restock panjang roll.', previewId: 'catalog-stock' },
      { label: 'WhatsApp Center', desc: 'Scan QR WhatsApp toko, Live Chat CRM, Riwayat Pengiriman, & Otomasi Jatuh Tempo.', previewId: 'whatsapp' },
      { label: 'Absensi & Penggajian', desc: 'Clock In/Out harian, koreksi absen staf, buat pengajuan Payroll, dan bayar gaji disetujui.', previewId: 'attendance-payroll-reports' },
      { label: 'Laporan & Analitik', desc: 'Analisis omzet, HPP/waste, payroll, Laba Rugi otomatis, serta unduh CSV/Excel & PDF.', previewId: 'attendance-payroll-reports' },
    ],
    steps: [
      {
        title: 'Membuat Order Baru, Duplikat Order, atau Import Excel',
        detail: 'Masuk ke Manajemen Order lalu pilih Buat Order (atau Import Excel untuk pesanan banyak sekaligus). Isi data pelanggan, item cetak, lampiran pelanggan, biaya, serta uang DP.',
        previewId: 'create-order',
        previewLabel: 'Tampilan Buat Order',
        secondaryPreviewId: 'orders',
        actions: [
          'Pelanggan: Ketik cari pelanggan terdaftar atau klik Pelanggan Baru untuk mendaftarkan langsung dari form order.',
          'Input Item: Isi Nama item sesuai kebutuhan pelanggan (tidak berubah mengikuti jenis bahan), pilih Produk (Meteran / Satuan), isi ukuran netto P × L (m) untuk meteran, Qty, Finishing, dan catatan item.',
          'File & Jadwal: Unggah file desain/draft pelanggan + catatan file, tentukan Prioritas (Normal / Express), Deadline produksi, dan Tanggal Jatuh Tempo.',
          'Pembayaran Awal: Atur Diskon, Pajak (%), lalu isi Uang DP dan metode (Transfer / Tunai / QRIS) agar langsung tercatat di riwayat pembayaran.',
          'Jalan Pintas Lain: Gunakan tombol Import Excel di Manajemen Order (unduh template, cocokkan produk/finishing, upload desain massal) atau tombol Duplikat Order dari Detail Order lama.',
        ],
        tip: 'Setelah order tersimpan, order otomatis masuk antrean Desainer dan draft notifikasi nota WhatsApp disiapkan.',
      },
      {
        title: 'Mengelola Detail Order, ACC Manual, Revisi, Edit & Pembatalan',
        detail: 'Klik baris order di Manajemen Order (atau cari cepat dengan Ctrl+K / scan barcode F2) untuk membuka halaman Detail Order lengkap.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Detail Order',
        actions: [
          'Preview & Timeline: Pantau status item, versi Preview Order (v1, v2, dst.), dan Timeline Produksi lengkap beserta thumbnail gambar preview, revisi, hingga ACC.',
          'ACC & Revisi: Bagikan link Self-Service / ACC via salin link atau Kirim via WA. Jika pelanggan konfirmasi via chat/offline, klik ACC Manual atau Minta Revisi agar tercatat ke Desainer.',
          'Edit & Batal (Sebelum Cetak): Selama status masih sebelum cetak (Baru s/d Siap Cetak), Admin bisa klik Edit Detail & Item atau Batalkan Order (tersedia opsi pengembalian/refund DP).',
        ],
        tip: 'Begitu order masuk Antrean Cetak, Edit Detail & Item dan Batalkan Order otomatis terkunci demi konsistensi produksi.',
      },
      {
        title: 'Mengelola Database Pelanggan & Portal Self-Service',
        detail: 'Kelola seluruh kontak pelanggan beserta kategori, piutang berjalan, histori transaksi, dan akses Portal Pelanggan di menu Pelanggan.',
        previewId: 'customers',
        previewLabel: 'Tampilan Pelanggan',
        actions: [
          'Tambah & Edit: Simpan data Nama, No. WhatsApp, Perusahaan, Email, Alamat, dan Kategori (Umum, Reseller, Prioritas, atau Pegawai).',
          'Chat & Portal: Klik ikon pesan untuk langsung membuka obrolan di Live Chat CRM WhatsApp, atau salin/buka Link Portal Self-Service pelanggan.',
          'Reset Link Portal: Jika link lama tidak ingin dipakai lagi, klik Reset Link pada detail pelanggan untuk membuat token akses baru.',
        ],
      },
      {
        title: 'Mencatat Pembayaran, Pelunasan Multi-Nota, Void & Laci Kasir',
        detail: 'Seluruh piutang dan pembayaran dapat dikelola dari menu Tagihan & Nota maupun langsung dari Detail Order.',
        previewId: 'billing',
        previewLabel: 'Tampilan Tagihan & Nota',
        actions: [
          'Pembayaran Satuan: Klik Bayar pada nota, masukkan nominal, metode, tanggal, catatan, serta unggah bukti transfer bila ada.',
          'Bayar Multi-Nota: Centang beberapa nota pelanggan yang belum lunas sekaligus lalu klik Bayar Terpilih untuk melunasi dalam satu proses.',
          'Void Pembayaran: Jika terjadi salah input nominal atau metode, buka Detail Order lalu klik Void pada riwayat pembayaran tersebut dan isi alasannya (jangan mengedit saldo secara manual).',
          'Laci Kasir & Export: Gunakan tombol Buka Laci (terhubung printer thermal Web Serial) atau Export CSV untuk rekap setoran harian.',
        ],
      },
      {
        title: 'Serah Terima Pesanan, Scan Barcode Kasir & Nota Digital / PDF A4',
        detail: 'Saat produksi & finishing selesai, status order otomatis menjadi Siap Diambil dan muncul di antrean Serah Terima.',
        previewId: 'pickup',
        previewLabel: 'Tampilan Serah Terima',
        secondaryPreviewId: 'nota',
        actions: [
          'Scan Cepat: Tekan F2 atau langsung scan barcode pada nota kasir untuk membuka detail order atau antrean Serah Terima.',
          'Langkah 1 (Verifikasi): Cek rincian tagihan (lunasi dulu bila masih ada sisa tagihan), periksa preview gambar hasil desain, serta daftar item/ukuran/finishing.',
          'Langkah 2 (Bukti Ambil): Isi nama & nomor HP pengambil, catatan serah terima, unggah Foto Bukti Serah Terima, lalu selesaikan order.',
          'Nota Digital & PDF A4: Dari Detail Order klik Lihat Nota untuk membuka tampilan Nota Digital (Barcode Kasir + QR Portal), Cetak, atau Unduh PDF A4.',
        ],
        tip: 'Pelanggan juga dapat mengunduh Nota PDF A4 secara mandiri lewat Portal Self-Service setelah status order Selesai dan pembayaran Lunas.',
      },
      {
        title: 'Mengonversi Hasil Survei Advertising & Memantau Produksi',
        detail: 'Admin menghubungkan hasil pekerjaan tim lapangan Advertising ke alur cetak serta memantau antrean seluruh divisi.',
        previewId: 'advertising',
        previewLabel: 'Tampilan Survei & Monitoring',
        actions: [
          'Konversi Survei ke Order: Di menu Survei & Tugas Tim, hasil survei yang sudah diukur tim lapangan dapat dikonversi menjadi Order Cetak baru (ukuran, catatan, dan lampiran foto ikut tertarik otomatis).',
          'Pantau SPK & Surat Jalan: Lihat progres SPK Advertising di menu SPK Advertising dan cetak Surat Jalan bila diperlukan.',
          'Monitoring Produksi: Pantau papan progres Desain, Cetak, dan Finishing serta filter order Express di menu Monitoring Produksi (mode baca-saja).',
        ],
      },
      {
        title: 'Mengelola WhatsApp Center (QR, Live Chat CRM & Jatuh Tempo)',
        detail: 'Hubungkan akun WhatsApp toko agar sistem bisa mengirim nota, link ACC desain, dan pengingat tagihan secara otomatis.',
        previewId: 'whatsapp',
        previewLabel: 'Tampilan WhatsApp Center',
        actions: [
          'Koneksi QR: Jika status belum terhubung, klik Scan QR untuk menautkan WhatsApp perangkat toko (saat belum terhubung, tombol kirim tetap menyediakan fallback buka wa.me).',
          'Live Chat CRM: Balas pesan masuk pelanggan atau mulai chat baru sambil melihat daftar nota aktif pelanggan di sisi kanan layar.',
          'Riwayat & Jatuh Tempo: Pantau/kirim ulang pesan gagal di tab Riwayat Pengiriman, serta atur jadwal & jalankan pengingat di tab Otomasi Jatuh Tempo.',
        ],
      },
      {
        title: 'Mengatur Katalog, Stok Bahan, Absensi, Penggajian & Laporan',
        detail: 'Kelola kebutuhan operasional harian serta laporan penjualan dan laba rugi toko.',
        previewId: 'catalog-stock',
        previewLabel: 'Tampilan Katalog & Stok',
        secondaryPreviewId: 'attendance-payroll-reports',
        actions: [
          'Produk & Finishing: Tambah/ubah produk (kategori Meteran atau Satuan, harga jual, harga pokok, stok) dan opsi Finishing beserta ekstra ukuran bahan (cm) untuk acuan cetak.',
          'Stok Bahan: Tambah master roll bahan baru dan catat penambahan panjang roll lewat tombol Restock.',
          'Absensi & Payroll: Lakukan Clock In / Clock Out Saya, koreksi absensi karyawan per tanggal di Absensi; buat dan ajukan Payroll ke Owner di menu Penggajian, lalu klik Bayar setelah disetujui.',
          'Laporan & Analitik: Pilih rentang tanggal (Hari Ini, 7 Hari, Bulan Ini, Bulan Lalu, atau custom) untuk meninjau omzet, HPP/waste, payroll, Laba Rugi, serta unduh CSV/Excel atau PDF.',
        ],
      },
    ],
    rules: [
      'Edit item, diskon, pajak, dan pembatalan order hanya berlaku sebelum order masuk proses cetak (status Baru hingga Siap Cetak).',
      'Monitoring Produksi bersifat baca-saja bagi Admin; pengerjaan teknis desain, cetak, dan finishing dilakukan di workspace masing-masing divisi.',
      'Pembuatan SPK Lapangan Advertising baru dan persetujuan (ACC) Penggajian berada di kewenangan Owner / Super Admin.',
      'Pengaturan profil toko, pajak default, format nomor nota, dan manajemen akun user berada di menu Pengaturan Sistem milik Super Admin.',
      'Selalu gunakan Void Pembayaran (wajib alasan) saat membatalkan transaksi pembayaran yang salah input agar audit kas tetap akurat.',
    ],
    faqs: [
      { q: 'Apa shortcut keyboard tercepat untuk Admin kasir?', a: 'Tekan Ctrl+K untuk pencarian global (nota, pelanggan, produk) dan tekan F2 — atau langsung tembak barcode scanner kasir — untuk memindai barcode nota.' },
      { q: 'Bagaimana jika WhatsApp toko belum tersambung saat kirim nota/ACC?', a: 'Sistem otomatis menyiapkan draft pesan dan link wa.me agar Admin tetap bisa mengirim manual lewat WhatsApp Web/HP, atau silakan tautkan QR di WhatsApp Center.' },
      { q: 'Bagaimana kalau pelanggan ingin mengulang order yang sama seperti sebelumnya?', a: 'Buka Detail Order lama lalu klik Duplikat Order; seluruh item, ukuran, bahan, dan catatan pelanggan otomatis disalin ke form Buat Order Baru.' },
      { q: 'Mengapa tombol Unduh PDF A4 tidak aktif di portal pelanggan?', a: 'Di portal pelanggan, Nota PDF A4 baru terbuka setelah status produksi Selesai dan pembayaran berstatus Lunas (Admin tetap bisa cetak/unduh dari Detail Order internal).' },
    ],
  },
  desainer: {
    role: 'desainer',
    tagline: 'Menerima antrean desain, meninjau brief & ekstra finishing, mengunggah 1 Preview Order (JPG/PNG) untuk ACC, menangani Revisi Baru, dan menyiapkan file TIF (satuan atau Upload TIF Massal).',
    primaryPreviewLabel: 'Lihat Tampilan Desain',
    primaryPreviewId: 'design-workspace',
    activeStages: [2],
    menus: [
      { label: 'Dashboard', desc: 'KPI Antrean desain, Order aktif, Siap cetak, Siap diambil, kartu tugas Order desain, & daftar order terbaru (tanpa harga).', previewId: 'dashboard' },
      { label: 'Workspace Desain', desc: 'Area kerja utama: filter Belum Dikerjakan / Dikerjakan / Menunggu ACC / Revisi, upload Preview Order, Kirim link ACC, & Upload TIF Massal.', previewId: 'design-workspace' },
      { label: 'Monitoring Produksi', desc: 'Pantau pergerakan order ke Operator Cetak & Finishing (Papan Kanban/Tabel tanpa nomor nota & tanpa info harga).', previewId: 'production-board' },
    ],
    steps: [
      {
        title: 'Pantau Antrean Desain & Sorotan "Revisi Baru"',
        detail: 'Buka Workspace Desain atau lihat kartu Antrean desain di Dashboard. Sistem menampilkan banner peringatan khusus apabila ada order yang mendapat permintaan revisi baru dari pelanggan atau Admin/Owner.',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Workspace Desain',
        actions: [
          'Gunakan filter pill di atas antrean: Semua, Belum Dikerjakan, Dikerjakan, Menunggu ACC, dan Revisi (bertanda titik merah bila ada revisi yang belum dibuka).',
          'Gunakan kotak pencarian Cari nota / pelanggan untuk melompat langsung ke pesanan tertentu.',
          'Order berstatus Revisi atau memiliki label Express selalu didahulukan agar tidak menghambat jadwal cetak.',
        ],
      },
      {
        title: 'Terima Order & Periksa Brief, Lampiran serta Ekstra Finishing',
        detail: 'Pada order baru (status belum dikerjakan), klik Terima Order agar order berpindah ke status dikerjakan dan terkunci untuk Anda kerjakan.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Detail Order',
        actions: [
          'Klik tombol Detail pada kartu order untuk membuka halaman Detail Order (tampilan Desainer menyembunyikan harga, pembayaran, dan nota).',
          'Baca catatan brief desain (design_brief) dan unduh file referensi/lampiran yang diunggah pelanggan atau Admin.',
          'Periksa daftar item: ukuran Netto (P × L), catatan khusus item, jenis Finishing, serta ekstra bahan (cm) agar komposisi desain aman dari lipatan/mata ayam/selongsong.',
        ],
        tip: 'Membuka atau menerima order yang memiliki Revisi Baru otomatis menandai catatan revisi tersebut sebagai sudah terbaca.',
      },
      {
        title: 'Unggah 1 Preview Order (JPG / PNG) & Catat Riwayat Versi',
        detail: 'Setelah desain selesai disusun, unggah 1 gambar Preview Order (mewakili keseluruhan order) lewat tombol Upload Preview atau Upload Preview Baru (maksimal 50 MB).',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Upload Preview',
        actions: [
          'Gunakan format JPG atau PNG untuk Preview ACC agar gambar bisa langsung tampil sempurna di browser Portal Self-Service pelanggan (hindari mengunggah TIF sebagai preview ACC).',
          'Tambahkan catatan singkat di kolom catatan preview bila ada penyesuaian ukuran/warna yang perlu diperhatikan pelanggan.',
          'Setiap upload otomatis menaikkan versi preview (v1, v2, dst.), mencatat riwayat lengkap, dan menampilkan thumbnail gambarnya di Timeline Produksi.',
        ],
      },
      {
        title: 'Kirim Link ACC ke Pelanggan & Tangani Revisi',
        detail: 'Setelah Preview Order terunggah dan status order menjadi Menunggu ACC, klik Kirim link ACC untuk membagikan tautan persetujuan ke pelanggan.',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Kirim Link ACC',
        secondaryPreviewId: 'order-detail',
        actions: [
          'Jika WhatsApp toko tersambung, sistem langsung mengirim pesan berisi Link ACC ke nomor pelanggan. Jika belum tersambung, muncul modal Kirim Link ACC Manual lengkap dengan draf pesan dan tombol Buka wa.me.',
          'Pelanggan dapat menekan Setujui Desain atau Minta Revisi langsung dari Portal Self-Service (atau lewat tombol ACC Manual / Revisi oleh Admin & Owner).',
          'Jika pelanggan meminta revisi, kartu revisi muncul dengan badge Revisi baru; perbaiki desain lalu unggah Preview versi terbaru.',
        ],
        tip: 'Desainer tidak memiliki tombol ACC Manual sendiri; persetujuan resmi berasal dari Portal Pelanggan atau dikonfirmasi oleh Admin/Owner.',
      },
      {
        title: 'Unggah File Final TIF Satuan atau "Upload TIF Massal" Hingga Siap Cetak',
        detail: 'Setelah desain berstatus Disetujui (ACC), unggah file final siap cetak berformat .tif / .tiff / .pdf / .psd / .ai / .cdr / .zip untuk setiap item.',
        previewId: 'design-bulk-tif',
        previewLabel: 'Tampilan Upload TIF Massal',
        secondaryPreviewId: 'production-board',
        actions: [
          'Satuan per item: klik tombol TIF (atau Ganti TIF selama belum masuk antrean cetak) pada baris item yang bersangkutan.',
          'Upload TIF Massal: klik Upload TIF Massal lalu pilih semua file cetak sekaligus. Sistem otomatis mencocokkan nama file ke nama item (status Cocok), atau pilih pasangan item secara manual lalu klik Simpan Pemetaan.',
          'Begitu file cetak terunggah, item & order otomatis berstatus Siap Cetak dan masuk ke antrean Fase 1 Operator Cetak.',
        ],
        tip: 'Setelah order diterima Operator Cetak / masuk proses cetak, upload dan penggantian file TIF otomatis terkunci demi menjaga konsistensi cetak.',
      },
    ],
    rules: [
      'Gunakan format JPG/PNG untuk Preview ACC agar tampil di browser pelanggan, dan format TIF/TIFF (atau file cetak resolusi penuh) untuk file final Operator Cetak.',
      'Menu sidebar Desainer terdiri dari Dashboard, Workspace Desain, dan Monitoring Produksi (Detail Order dapat dibuka langsung dari kartu order atau notifikasi tanpa menampilkan nominal harga/nota).',
      'Desainer tidak menekan ACC Manual secara sepihak; persetujuan desain dilakukan oleh Pelanggan via Portal ACC atau dicatat oleh Admin/Owner.',
      'Unggah dan penggantian file TIF hanya dapat dilakukan sebelum order diterima oleh Operator Cetak.',
    ],
    faqs: [
      { q: 'Apakah preview versi lama hilang saat saya mengunggah preview revisi baru?', a: 'Tidak. Seluruh preview versi sebelumnya (v1, v2, dst.) tersimpan di Riwayat Preview dan tetap muncul beserta thumbnail gambarnya di Timeline Produksi.' },
      { q: 'Bagaimana jika nama file saat Upload TIF Massal tidak otomatis cocok dengan nama item?', a: 'Pada jendela Upload TIF Massal, Anda cukup memilih target item yang sesuai lewat dropdown manual pada baris file tersebut sebelum menekan Simpan Pemetaan.' },
      { q: 'Mengapa tombol Ganti TIF tidak bisa diklik lagi?', a: 'Order tersebut sudah diterima atau sedang diproses oleh Operator Cetak. Koordinasikan dengan Operator Cetak/Admin bila ada koreksi file mendesak.' },
      { q: 'Apakah Desainer bisa melihat harga jual, DP, atau tagihan pelanggan?', a: 'Tidak. Seluruh nominal uang, status pembayaran, dan nomor nota disembunyikan dari workspace dan detail order Desainer.' },
    ],
  },
  operator_cetak: {
    role: 'operator_cetak',
    tagline: 'Menjalankan alur cetak 3 fase: terima order & unduh TIF/ZIP, kelompokkan item berbahan sejenis (hitung netto & kotor), jalankan proses print, potong stok roll/offcut, catat waste, hingga koreksi stok.',
    primaryPreviewLabel: 'Lihat Tampilan Operator',
    primaryPreviewId: 'operator-workspace',
    activeStages: [3, 5],
    menus: [
      { label: 'Dashboard', desc: 'KPI Siap cetak, Antrean & proses cetak, Stok menipis, order lewat deadline cetak, & daftar Order Selesai Desain.', previewId: 'dashboard' },
      { label: 'Operator Cetak', desc: 'Workspace 3 Fase: 1. Terima Order, 2. Pilih & Grup bahan sejenis, 3. Proses Print & pemakaian stok/waste.', previewId: 'operator-workspace' },
      { label: 'Manajemen Order', desc: 'Daftar antrean order aktif (tanpa tab Desain/Dibatalkan & tanpa harga); klik baris langsung membuka Detail Order Cetak.', previewId: 'orders' },
      { label: 'Stok Bahan', desc: 'Pantau sisa panjang Roll Bahan (peringatan <= 5 m), daftar Sisa Bahan (Offcut), dan riwayat Pergerakan Stok.', previewId: 'catalog-stock' },
      { label: 'Monitoring Produksi', desc: 'Pantau papan Kanban/Tabel progres desain hingga finishing (tanpa nomor nota & tanpa info harga).', previewId: 'production-board' },
      { label: 'Serah Terima', desc: 'Membantu penyerahan barang Siap Diambil lengkap dengan Scan Barcode (F2) & foto bukti dalam Mode Tanpa Info Harga.', previewId: 'pickup' },
    ],
    steps: [
      {
        title: 'Pantau Dashboard & Terima Order di Fase 1 (atau Scan Barcode F2)',
        detail: 'Buka Operator Cetak pada tab "1. Terima Order" (atau gunakan Manajemen Order / scan barcode nota F2). Order dengan prioritas Express otomatis tampil paling atas.',
        previewId: 'operator-workspace',
        previewLabel: 'Tampilan Fase 1 Operator',
        actions: [
          'Periksa ringkasan setiap kartu order: badge Belum diterima / Diterima, chip jenis bahan yang dipakai, kelengkapan File TIF X/Y siap, serta jumlah unduhan.',
          'Klik Detail Order untuk membuka halaman Detail Order Cetak (/operator/orders/:id).',
          'Di halaman Detail Order Cetak, Anda juga bisa langsung menekan Terima Order setelah mengecek desain dan kelengkapan file.',
        ],
        tip: 'Setelah Operator menekan Terima Order, desain terkunci sehingga Desainer tidak dapat lagi merevisi atau mengganti file secara sepihak.',
      },
      {
        title: 'Periksa Preview ACC & Unduh File TIF Satuan atau ZIP',
        detail: 'Pada halaman Detail Order Cetak, tinjau Preview Order (tampil selebar layar) dan catatan waktu ACC sebelum mengunduh file produksi.',
        previewId: 'operator-order',
        previewLabel: 'Tampilan Detail Order Cetak',
        actions: [
          'Unduh per file: klik Unduh di baris item yang diinginkan.',
          'Unduh sekaligus: centang beberapa item (atau klik Pilih semua) lalu tekan Unduh ZIP (N) untuk mengunduh seluruh file TIF dalam satu arsip ZIP.',
          'Cek rincian ukuran Netto, Ekstra Finishing (cm), dan Ukuran Kotor pada tiap item; setiap pengunduhan otomatis tercatat di log order.',
        ],
      },
      {
        title: 'Fase 2 — Filter Bahan Sejenis & Buat Grup Cetak',
        detail: 'Masuk ke tab "2. Pilih & Grup" untuk menggabungkan item-item dari berbagai order yang menggunakan jenis bahan sama ke dalam satu Grup Cetak.',
        previewId: 'operator-workspace',
        previewLabel: 'Tampilan Pilih & Grup',
        actions: [
          'Gunakan filter jenis bahan di atas daftar item. Begitu Anda mencentang/memilih 1 item, jenis bahan lain otomatis terkunci karena 1 grup wajib berisi 1 jenis bahan saja.',
          'Periksa Ukuran Netto, Ukuran Kotor (Netto + ekstra finishing), serta sisa qty yang belum dicetak; sesuaikan jumlah qty dengan tombol - / +.',
          'Panel kanan (Grup Baru) menghitung otomatis Item terpilih, Total qty, Netto m², Kotor m², Lebar maks, dan Panjang maks. Isi nama/catatan grup lalu klik Buat Grup Cetak.',
        ],
      },
      {
        title: 'Fase 3 — Jalankan Proses Print (Aturan 1 Grup Aktif)',
        detail: 'Buka tab "3. Proses Print" untuk melihat Grup Aktif (status Menunggu atau Proses) dan Riwayat Grup (Selesai / Gagal).',
        previewId: 'operator-print-run',
        previewLabel: 'Tampilan Proses Print',
        actions: [
          'Klik Proses Print pada grup berstatus Menunggu yang siap naik ke mesin cetak.',
          'Jika masih dalam status Menunggu dan ada salah pilih item, Anda dapat menekan Hapus Grup agar item kembali ke antrean Fase 2.',
          'Secara global hanya 1 grup yang boleh berstatus Proses Print pada waktu bersamaan agar pelacakan pemakaian bahan akurat.',
        ],
      },
      {
        title: 'Selesai Print — Input Roll/Offcut, Efisiensi/Waste & Offcut Samping Otomatis',
        detail: 'Begitu pencetakan selesai di mesin, klik Selesai Print pada grup yang aktif dan isi realisasi pemakaian bahan fisik.',
        previewId: 'operator-print-run',
        previewLabel: 'Tampilan Selesai Print',
        actions: [
          'Pilih sumber bahan: Roll baru / utama atau Sisa bahan (Offcut) yang sudah tersedia di gudang.',
          'Masukkan Panjang terpakai (m) dan Lebar terpakai (m); kalkulator langsung menampilkan Netto m², Pemakaian m², Efisiensi (%), dan Waste (m²).',
          'Centang "Simpan sisa potongan samping sebagai bahan sisa (offcut) otomatis" bila ada sisa lebar potongan layak pakai (>= 0,1 m × 0,1 m) agar langsung tersimpan di daftar Offcut.',
          'Saat disimpan, stok terpotong otomatis, item dengan qty cetak terpenuhi berpindah ke antrean Finishing, dan notifikasi stok menipis (<= 5 m) terkirim otomatis.',
        ],
      },
      {
        title: 'Catat Gagal Cetak (Waste) & Lakukan Koreksi Stok Fisik',
        detail: 'Jika terjadi kesalahan cetak di mesin atau selisih panjang roll fisik di rak, catat langsung dari tab "3. Proses Print".',
        previewId: 'operator-print-run',
        previewLabel: 'Tampilan Gagal & Koreksi Stok',
        secondaryPreviewId: 'catalog-stock',
        actions: [
          'Gagal Cetak: klik tombol Gagal, pilih alasan (Tinta rusak, Listrik mati, Bahan kusut, Warna tidak sesuai, Setting mesin, atau Lainnya), pilih sumber roll/offcut dan panjang × lebar terbuang. Stok tetap dipotong & dicatat sebagai waste, sementara grup tetap terbuka agar item dapat dicetak ulang.',
          'Koreksi Stok: klik tombol Koreksi Stok untuk memperbarui sisa panjang Roll Bahan atau menambah/mengubah stok Sisa Bahan (Offcut) lengkap dengan catatan alasan (otomatis tercatat di Pergerakan Stok).',
        ],
      },
      {
        title: 'Bantu Serah Terima Pelanggan & Pantau Progres Produksi',
        detail: 'Jika antrean depan sibuk, Operator Cetak dapat membantu menyerahkan pesanan Siap Diambil lewat menu Serah Terima serta memantau posisi order di Monitoring Produksi.',
        previewId: 'pickup',
        previewLabel: 'Tampilan Serah Terima',
        secondaryPreviewId: 'production-board',
        actions: [
          'Di Serah Terima, tekan F2 / Scan QR, verifikasi preview desain dan item pada Langkah 1, lalu isi nama pengambil + foto bukti pada Langkah 2 (tampilan Mode Tanpa Info Harga).',
          'Di Monitoring Produksi, pantau status order secara langsung (tanpa nomor nota dan tanpa nominal uang).',
        ],
      },
    ],
    rules: [
      'Satu Grup Cetak hanya boleh berisi item dengan jenis bahan yang sama.',
      'Maksimal hanya 1 Grup Cetak yang dapat berstatus Proses Print pada saat yang sama.',
      'Potongan samping dari proses cetak otomatis disimpan sebagai bahan sisa (Offcut) apabila ukuran sisanya minimal 0,1 m × 0,1 m dan opsi offcut dicentang.',
      'Penambahan master roll bahan baru & Restock masuk dilakukan oleh Admin di Stok Bahan; Operator bertugas memotong stok saat cetak, mencatat Offcut, dan melakukan Koreksi Stok.',
      'Seluruh harga jual, DP, tagihan, dan nomor HP pelanggan disembunyikan di halaman Operator Cetak, Monitoring Produksi, dan Serah Terima.',
    ],
    faqs: [
      { q: 'Apa perbedaan Ukuran Netto dan Ukuran Kotor pada antrean cetak?', a: 'Ukuran Netto adalah ukuran jadi pesanan pelanggan, sedangkan Ukuran Kotor sudah ditambah ekstra bahan finishing (seperti lebihan selongsong atau lipatan mata ayam) sebagai acuan cetak roll.' },
      { q: 'Mengapa tombol Proses Print pada grup kedua tidak bisa diklik?', a: 'Karena sudah ada 1 grup lain yang masih berstatus Proses Print. Selesaikan (atau catat gagal) grup aktif tersebut terlebih dahulu.' },
      { q: 'Apa yang terjadi pada stok dan qty order bila saya klik Gagal Cetak?', a: 'Panjang/luas bahan yang gagal tetap dipotong dari stok dan dicatat sebagai waste di laporan efisiensi, namun jatah cetak item tidak tertutup sehingga Anda bisa langsung mengulang pencetakan.' },
      { q: 'Bagaimana jika panjang roll fisik di mesin berbeda dengan angka di sistem?', a: 'Klik tombol Koreksi Stok di Fase 3 Operator Cetak (lalu pilih tab Roll atau Offcut), masukkan sisa panjang fisik sebenarnya dan tulis alasan koreksi.' },
    ],
  },
  finishing: {
    role: 'finishing',
    tagline: 'Mengerjakan antrean selesai cetak dengan prioritas Express, mengecek item & qty aktual secara bertahap, mengunggah foto bukti packing wajib, serta membantu serah terima.',
    primaryPreviewLabel: 'Lihat Tampilan Finishing',
    primaryPreviewId: 'finishing-workspace',
    activeStages: [4, 5],
    menus: [
      { label: 'Dashboard', desc: 'KPI Selesai cetak (Antrean), Sedang dikerjakan, Total qty item, Siap diambil, order lewat deadline finishing, & daftar antrean finishing.', previewId: 'dashboard' },
      { label: 'Finishing & Packing', desc: 'Workspace utama: terima antrean, checklist item & qty aktual (simpan bertahap), preview ACC, & unggah foto bukti packing wajib.', previewId: 'finishing-workspace' },
      { label: 'Serah Terima', desc: 'Bantu serah terima pesanan Siap Diambil (Scan QR/F2, verifikasi preview & item, foto bukti pengambil) dalam Mode Tanpa Info Harga.', previewId: 'pickup' },
      { label: 'Monitoring Produksi', desc: 'Pantau antrean Desain & Cetak yang akan masuk ke meja finishing dalam Mode Baca-Saja (Read-Only, kartu tidak diklik).', previewId: 'production-board' },
      { label: 'Manajemen Order', desc: 'Daftar status seluruh order & akses ke Detail Order khusus Finishing (menampilkan preview ACC & ukuran tanpa info harga).', previewId: 'orders' },
    ],
    steps: [
      {
        title: 'Pantau Dashboard Khusus Finishing & Prioritaskan Order Express',
        detail: 'Buka Dashboard atau langsung masuk ke menu Finishing & Packing. Order berlabel Express otomatis berada di paling atas antrean agar segera diproses.',
        previewId: 'finishing-workspace',
        previewLabel: 'Tampilan Antrean Finishing',
        actions: [
          'Pada Dashboard Finishing, kartu statistik menunjukkan Selesai cetak (Antrean), Sedang dikerjakan, Total qty item, dan Siap diambil.',
          'Order yang melewati deadline tahap finishing disorot di panel Perlu tindakan — lewat deadline.',
          'Untuk order baru berstatus antrean_finishing, klik Terima & Mulai Finishing agar berubah menjadi proses_finishing dan mulai dikerjakan tim.',
        ],
      },
      {
        title: 'Periksa Preview ACC, Ukuran Netto/Ekstra & Catatan Finishing',
        detail: 'Sebelum memotong atau memasang mata ayam/selongsong/laminasi, klik Detail Order atau buka modal Selesai & Packing untuk memeriksa spesifikasi setiap item.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Detail & Preview ACC',
        actions: [
          'Pada halaman Detail Order khusus Finishing, gambar Preview Order ACC dan profil pelanggan langsung ditampilkan di atas tanpa informasi harga.',
          'Periksa Ukuran Netto, Ukuran Kotor (+ ekstra finishing cm), jenis finishing, dan Catatan item (misalnya jarak lubang mata ayam atau sisi selongsong).',
          'Perhatikan juga Waktu ACC Desain dan Waktu Deadline di bagian atas modal kerja Finishing.',
        ],
      },
      {
        title: 'Tab 1 (Pengecekan Item) — Checklist & Simpan Progres Bertahap',
        detail: 'Di dalam modal Selesai & Packing, Tab 1 ("Pengecekan Item") dipakai untuk memverifikasi kesesuaian fisik setiap item beserta jumlah (qty) aktualnya.',
        previewId: 'finishing-packing',
        previewLabel: 'Tampilan Checklist Bertahap',
        actions: [
          'Centang setiap item yang sudah selesai difinishing dan pastikan angka Aktual sama persis dengan Qty Order.',
          'Gunakan tombol Simpan Item Tercentang untuk menyimpan progres pengecekan sebagian kapan saja — kartu order di antrean akan memperbarui lencana progres "Cek X/Y".',
          'Selama masih ada item belum dicentang atau Qty Aktual berbeda dengan Qty Order, Tab 2 tetap dalam keadaan terkunci (ikon gembok).',
        ],
        tip: 'Jika sebagian item dalam 1 order sudah selesai difinishing lebih dulu, Anda bisa menyimpannya tanpa harus menunggu seluruh item tuntas sekaligus.',
      },
      {
        title: 'Tab 2 (Ambil Bukti Packing Wajib) & Selesaikan Order',
        detail: 'Begitu seluruh item tersimpan 100% cocok pada Tab 1, Tab 2 ("Ambil Bukti Packing") otomatis terbuka dan siap menerima foto dokumentasi pengemasan.',
        previewId: 'finishing-packing',
        previewLabel: 'Tampilan Upload Bukti Packing',
        actions: [
          'Ambil foto langsung lewat kamera atau pilih file foto paket/packing yang rapi dan jelas (wajib diisi).',
          'Tambahkan catatan packing bila perlu (misalnya "Digulung 2 selongsong + plastik wrapping").',
          'Klik Simpan & Selesai: status order berubah menjadi Siap Diambil, notifikasi terkirim ke Admin/Owner, dan template WhatsApp info siap diambil disiapkan untuk pelanggan.',
        ],
      },
      {
        title: 'Bantu Proses Serah Terima Pelanggan (Tanpa Info Harga)',
        detail: 'Ketika pelanggan datang mengambil barang dan kasir/Admin membutuhkan bantuan, buka menu Serah Terima (atau tekan F2 untuk scan barcode nota).',
        previewId: 'pickup',
        previewLabel: 'Tampilan Serah Terima',
        actions: [
          'Halaman Serah Terima untuk Finishing bertanda lencana "Tanpa Info Harga" (nominal tagihan & nomor telepon pelanggan disembunyikan).',
          'Langkah 1: Verifikasi Preview Desain & kecocokan daftar item (ukuran P×L, qty, finishing).',
          'Langkah 2: Isi Nama Pengambil, catatan serah terima, ambil/unggah Foto Bukti Serah Terima wajib, lalu klik Konfirmasi & Selesaikan Orderan.',
        ],
      },
      {
        title: 'Pantau Antrean Cetak via Monitoring Produksi (Mode Baca-Saja)',
        detail: 'Gunakan menu Monitoring Produksi untuk mengantisipasi beban pekerjaan berikutnya yang masih berada di tahap Desain atau Operator Cetak.',
        previewId: 'production-board',
        previewLabel: 'Tampilan Monitoring (Read-Only)',
        actions: [
          'Khusus Finishing, Monitoring Produksi berjalan dalam Mode Pantau (Baca Saja): kartu & baris tabel tidak dapat diklik dan hanya menampilkan nama pelanggan serta jumlah item.',
          'Gunakan filter Hanya Express untuk mengetahui order kilat yang sebentar lagi masuk ke meja finishing.',
        ],
      },
    ],
    rules: [
      'Tab 2 (Ambil Bukti Packing) tidak dapat dibuka sebelum seluruh item pada Tab 1 dicentang, disimpan, dan Qty Aktual-nya sama persis dengan Qty Order.',
      'Foto bukti packing bersifat wajib untuk menyelesaikan proses Finishing & memindahkan status order ke Siap Diambil.',
      'Halaman Monitoring Produksi bagi Finishing bersifat baca-saja (read-only), dan seluruh tampilan Finishing/Serah Terima/Order tidak menampilkan harga maupun pembayaran.',
      'Selalu utamakan order Express dan cek catatan item (posisi selongsong, lipatan, atau jarak mata ayam) serta Preview ACC sebelum memotong.',
    ],
    faqs: [
      { q: 'Mengapa Tab "2. Ambil Bukti Packing" masih terkunci meskipun saya sudah centang semua item?', a: 'Pastikan Anda sudah menekan tombol "Simpan Item Tercentang" agar hasil pengecekan tersimpan ke server dan seluruh Qty Aktual persis sama dengan Qty Order.' },
      { q: 'Apakah saya harus menyelesaikan seluruh item dalam sekali duduk?', a: 'Tidak. Anda bisa mencentang item yang sudah beres lalu klik Simpan Item Tercentang; sistem akan menyimpan progres "Cek X/Y" sehingga bisa dilanjutkan nanti.' },
      { q: 'Mengapa kartu di Monitoring Produksi tidak bisa diklik oleh role Finishing?', a: 'Untuk menjaga fokus kerja, Monitoring Produksi bagi Finishing sengaja diatur sebagai Mode Pantau (Baca-Saja). Untuk melihat detail item/preview, buka dari Finishing & Packing atau Manajemen Order.' },
      { q: 'Apakah di menu Serah Terima saya harus mengecek status lunas pelanggan?', a: 'Role Finishing beroperasi dalam mode Tanpa Info Harga. Fokus verifikasi Anda adalah kecocokan barang fisik dengan preview/item, nama pengambil, dan foto bukti serah terima.' },
    ],
  },
  advertising: {
    role: 'advertising',
    tagline: 'Melaksanakan survei lapangan, pengerjaan rangka & pemasangan outdoor, dokumentasi foto lokasi, hingga surat jalan.',
    primaryPreviewLabel: 'Lihat Tampilan Survei & SPK',
    primaryPreviewId: 'advertising',
    activeStages: [6],
    menus: [
      { label: 'Dashboard', desc: 'Ringkasan jadwal survei, pemasangan aktif, dan tugas tim lapangan.', previewId: 'dashboard' },
      { label: 'SPK Advertising', desc: 'Daftar SPK pemasangan reklame, neon box, huruf timbul, dan konstruksi.', previewId: 'advertising' },
      { label: 'Survei & Tugas Tim', desc: 'Input hasil ukur survei lapangan, titik Google Maps, dan foto lokasi.', previewId: 'advertising' },
    ],
    steps: [
      {
        title: 'Cek Jadwal Survei & SPK Lapangan',
        detail: 'Buka menu Survei & Tugas Tim atau SPK Advertising untuk melihat lokasi kerja, kontak PIC pelanggan, link Google Maps, serta instruksi pekerjaan yang ditugaskan.',
        previewId: 'advertising',
        previewLabel: 'Tampilan Survei & SPK',
      },
      {
        title: 'Input Hasil Ukur, Catatan Lapangan & Foto Survei',
        detail: 'Saat berada di lokasi survei, masukkan hasil pengukuran dimensi, kondisi bidang pasang, kebutuhan material rangka, dan unggah foto/sketsa lokasi agar Admin dapat langsung mengonversinya menjadi order cetak atau SPK.',
        previewId: 'advertising',
        previewLabel: 'Tampilan Input Survei',
      },
      {
        title: 'Update Progres Rangka, Pemasangan & Pin Dokumentasi',
        detail: 'Pada halaman Detail SPK Advertising, perbarui progres pengerjaan (fabrikasi rangka hingga pemasangan lokasi) dan tambahkan dokumentasi foto beserta catatan titik lokasi.',
        previewId: 'advertising',
        previewLabel: 'Tampilan Progres SPK',
      },
      {
        title: 'Cetak Surat Jalan & Selesaikan SPK',
        detail: 'Gunakan fitur Surat Jalan saat tim membawa material ke lokasi pemasangan. Setelah pemasangan tuntas dan foto bukti terunggah, tandai SPK sebagai Selesai.',
        previewId: 'nota',
        previewLabel: 'Tampilan Dokumen Cetak',
      },
    ],
    rules: [
      'Role Advertising fokus pada pekerjaan lapangan (survei, rangka, dan pemasangan) tanpa akses ke antrean cetak internal atau pembuatan SPK baru.',
      'Pastikan foto survei dan foto sesudah pemasangan terunggah jelas beserta catatan ukuran aktual di lapangan.',
      'Lampirkan link atau koordinat Google Maps lokasi pemasangan agar tim di lapangan tidak kesulitan mencari titik pasang.',
    ],
    faqs: [
      { q: 'Bagaimana cara hasil survei saya menjadi order cetak?', a: 'Setelah data survei dan foto Anda simpan, Admin atau Owner tinggal menekan tombol konversi menjadi Order Cetak dari tugas survei tersebut.' },
      { q: 'Apakah Surat Jalan bisa dicetak langsung dari SPK?', a: 'Ya, buka Detail SPK Advertising lalu pilih menu Surat Jalan untuk mencetak atau menyimpannya.' },
    ],
  },
  owner: {
    role: 'owner',
    tagline: 'Mengawasi omzet & Laba Rugi, menyetujui pengajuan Payroll, menerbitkan SPK Lapangan Advertising, memantau antrean produksi & audit pembayaran, hingga menindaklanjuti ACC desain.',
    primaryPreviewLabel: 'Lihat Tampilan Laporan',
    primaryPreviewId: 'attendance-payroll-reports',
    activeStages: [1, 2, 3, 4, 5, 6],
    menus: [
      { label: 'Dashboard', desc: 'KPI Pendapatan bulan ini, Order aktif, Piutang berjalan, Siap diambil, chip deadline, Arus kas 14 hari, & tugas Approval payroll.', previewId: 'dashboard' },
      { label: 'Persetujuan Owner', desc: 'Approval Center: Setujui/Tolak pengajuan Payroll dari Admin & pantau daftar Order Menunggu ACC Desain.', previewId: 'owner-approvals' },
      { label: 'Laporan & Analitik', desc: 'Analisis Laba Rugi (Sales, HPP/Waste, Gross & Net Profit, Payroll), Efisiensi bahan, Performa staf, & Export CSV/PDF.', previewId: 'attendance-payroll-reports' },
      { label: 'Buat SPK Lapangan', desc: 'Terbitkan SPK Advertising baru (dari Order Printing, Hasil Survei, atau Custom) dengan deteksi Auto-REVISUAL.', previewId: 'owner-spk-create' },
      { label: 'SPK Advertising & Survei', desc: 'Pantau progres pemasangan SPK, setujui/tolak/konversi hasil survei lapangan, & kirim update WA pelanggan.', previewId: 'advertising' },
      { label: 'Manajemen Order', desc: 'Buat Order baru, filter order Terlambat, Export CSV, serta buka Detail Order untuk ACC Manual, Revisi, atau Void pembayaran.', previewId: 'orders' },
      { label: 'Pelanggan & Tagihan', desc: 'Tambah pelanggan, pantau total piutang berjalan, lihat daftar nota belum lunas/DP/lunas, & buka Nota Digital/PDF.', previewId: 'billing' },
      { label: 'Workspace Divisi & Monitoring', desc: 'Pantau langsung Workspace Desain (bisa ACC/Revisi), Operator Cetak, Finishing & Packing, serta papan Monitoring Produksi.', previewId: 'production-board' },
      { label: 'Stok Bahan & Katalog', desc: 'Pantau sisa roll, offcut, log Pergerakan Stok, serta daftar harga jual/pokok Produk & Finishing.', previewId: 'catalog-stock' },
      { label: 'Absensi, Penggajian & WA', desc: 'Pantau kehadiran staf, status Payroll setelah disetujui, serta aktivitas percakapan & outbox WhatsApp Center.', previewId: 'whatsapp' },
    ],
    steps: [
      {
        title: 'Pantau Kesehatan Bisnis, Piutang & Chip Deadline di Dashboard',
        detail: 'Dashboard Owner merangkum Pendapatan bulan ini, Order aktif, Piutang berjalan, dan Siap diambil beserta chip peringatan order lewat deadline atau tidak bergerak > 3 hari.',
        previewId: 'dashboard',
        previewLabel: 'Tampilan Dashboard Owner',
        actions: [
          'Pantau grafik Arus kas 14 hari, peringkat Produk terlaris, serta kartu pintas Approval payroll yang langsung menampilkan jumlah pengajuan gaji menunggu.',
          'Klik chip deadline (lewat deadline / deadline <= 2 hari / macet > 3 hari) untuk langsung memeriksa order bermasalah.',
        ],
      },
      {
        title: 'Tinjau & Putuskan Pengajuan Gaji di Persetujuan Owner (Approval Center)',
        detail: 'Buka menu Persetujuan Owner (atau menu Penggajian) setiap Admin mengajukan payroll bulanan staf.',
        previewId: 'owner-approvals',
        previewLabel: 'Tampilan Approval Center',
        actions: [
          'Periksa rincian setiap kartu Payroll: Gaji pokok, Tunjangan, Potongan, catatan Admin, dan Total gaji yang diajukan.',
          'Klik Setujui agar Admin dapat melanjutkan proses pembayaran gaji (Bayar), atau klik Tolak bila nominal masih perlu dikoreksi.',
          'Di bagian bawah halaman yang sama, pantau tabel Order Menunggu ACC Desain dan klik baris order untuk menindaklanjuti pelanggan.',
        ],
        tip: 'Owner memegang kewenangan persetujuan (Setujui/Tolak); pembuatan draf Payroll dan eksekusi pembayaran (Bayar) dilakukan oleh Admin.',
      },
      {
        title: 'Analisis Laporan Laba Rugi, HPP/Waste Bahan & Performa Staf',
        detail: 'Masuk ke Laporan & Analitik dan pilih rentang tanggal cepat (Hari Ini, 7 Hari, Bulan Ini, Bulan Lalu, atau tanggal custom) untuk mengevaluasi profitabilitas usaha.',
        previewId: 'attendance-payroll-reports',
        previewLabel: 'Tampilan Laporan & Analitik',
        actions: [
          'Tinjau ringkasan Laba Rugi: Total Penjualan, HPP Produk & Pemakaian Bahan + Biaya Waste, Laba Kotor (Gross Margin), Beban Payroll terbayar, hingga Laba Bersih (Net Margin).',
          'Periksa tabel Efisiensi Bahan & Waste per jenis roll untuk mendeteksi pemborosan mesin cetak.',
          'Pantau metrik Performa Staf (jumlah desain, cetak, finishing) lalu unduh laporan lengkap via Export CSV/Excel atau Unduh PDF.',
        ],
      },
      {
        title: 'Terbitkan SPK Lapangan Advertising & Tinjau Hasil Survei',
        detail: 'Owner memiliki menu khusus Buat SPK Lapangan untuk menginstruksikan pekerjaan pemasangan atau konstruksi ke tim Advertising.',
        previewId: 'owner-spk-create',
        previewLabel: 'Tampilan Buat SPK Lapangan',
        secondaryPreviewId: 'advertising',
        actions: [
          'Pilih salah satu dari 3 sumber SPK: tarik dari Order Printing aktif, tarik dari Hasil Survei Lapangan, atau Input Custom.',
          'Saat menarik Order Printing yang itemnya tidak butuh produksi rangka, sistem otomatis mengaktifkan mode REVISUAL (Tim Lapangan Saja).',
          'Atur tanggal/jam pasang, alamat & pin Maps, PIC lokasi, centang anggota tim lapangan (hingga 6 personil), lalu terbitkan SPK; Anda juga dapat menyetujui/mengonversi hasil survei di Survei & Tugas Tim.',
        ],
      },
      {
        title: 'Bantu ACC Manual / Revisi Desain, Buat Order & Audit Void Pembayaran',
        detail: 'Owner dapat membuat order baru, meninjau Detail Order, membantu persetujuan desain mendesak, serta membatalkan transaksi yang keliru.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Detail Order',
        secondaryPreviewId: 'orders',
        actions: [
          'Di Detail Order (maupun langsung dari Workspace Desain), Owner dapat menekan ACC Manual, Minta Revisi, atau Kirim link ACC via WhatsApp jika pelanggan meminta bantuan.',
          'Jika terdapat salah input pembayaran oleh kasir, Owner dapat melakukan Void Pembayaran dengan alasan tercatat (atau membatalkan order sebelum tahap cetak).',
          'Untuk melihat histori akses/aktivitas sensitif, data audit tersimpan pada log audit Owner/Super Admin.',
        ],
      },
      {
        title: 'Awasi Antrean Produksi, Stok Bahan, Pelanggan & Operasional Harian',
        detail: 'Owner memiliki visibilitas penuh ke antrean setiap divisi tanpa mengganggu alur kerja teknis masing-masing staf.',
        previewId: 'production-board',
        previewLabel: 'Tampilan Monitoring Produksi',
        secondaryPreviewId: 'catalog-stock',
        actions: [
          'Pantau antrean langsung di Workspace Desain, Operator Cetak, Finishing & Packing, serta papan Monitoring Produksi (Kanban 5 kolom).',
          'Periksa kesehatan stok roll & offcut di Stok Bahan, margin harga jual vs pokok di Produk & Finishing, serta rekap kehadiran di Absensi dan WhatsApp Center.',
        ],
      },
    ],
    rules: [
      'Pengajuan Payroll dari Admin baru bisa dibayarkan setelah Owner menekan Setujui di Persetujuan Owner / Penggajian.',
      'Menu Buat SPK Lapangan Advertising berada khusus di kewenangan Owner dan Super Admin.',
      'Pencatatan pembayaran kasir, Import Excel massal, Restock roll baru, ubah harga katalog, serta proses Serah Terima barang (/pickup) dijalankan oleh Admin (dan divisi terkait untuk pickup).',
      'Pengaturan sistem (profil toko, pajak default, prefix nota, serta pembuatan/reset akun karyawan) berada di menu Pengaturan Sistem milik Super Admin.',
    ],
    faqs: [
      { q: 'Apakah Owner yang membuat dan membayar Payroll di aplikasi?', a: 'Admin bertugas membuat draf pengajuan Payroll dan menekan Bayar; Owner bertugas meninjau nominal gaji lalu menekan Setujui atau Tolak di Persetujuan Owner.' },
      { q: 'Bisakah Owner memantau langsung pekerjaan Desainer, Operator, dan Finishing?', a: 'Ya. Menu Workspace Desain, Operator Cetak, Finishing & Packing, serta Monitoring Produksi semuanya tersedia di sidebar Owner untuk dipantau.' },
      { q: 'Bagaimana cara membuat SPK pemasangan untuk order spanduk/neon box yang sudah ada?', a: 'Buka menu Buat SPK Lapangan, pilih sumber "Dari Order Printing", pilih nomor nota order tersebut, lalu tentukan jadwal pasang dan anggota tim lapangannya.' },
      { q: 'Mengapa tidak ada menu Serah Terima atau Pengaturan Sistem di sidebar Owner?', a: 'Serah Terima kasir dikelola oleh Admin/Operator/Finishing saat penyerahan fisik, sedangkan Pengaturan Sistem (akun & konfigurasi toko) berada di kewenangan Super Admin.' },
    ],
  },
  super_admin: {
    role: 'super_admin',
    tagline: 'Akses penuh seluruh fitur sistem, pengaturan profil perusahaan, pajak, akun user/role, dan integrasi WhatsApp.',
    primaryPreviewLabel: 'Lihat Tampilan Pengaturan',
    primaryPreviewId: 'settings-workspace',
    activeStages: [1, 2, 3, 4, 5, 6],
    menus: [
      { label: 'Pengaturan Sistem', desc: 'Profil perusahaan, logo nota, pajak, prefix nota, manajemen user, & WhatsApp.', previewId: 'settings-workspace' },
      { label: 'Manajemen Order', desc: 'Akses penuh pemantauan order dari masuk hingga selesai.', previewId: 'orders' },
      { label: 'Produk & Finishing', desc: 'Atur katalog bahan meteran/satuan, harga jual, dan ekstra finishing.', previewId: 'catalog-stock' },
      { label: 'Stok Bahan', desc: 'Kelola master roll bahan, offcut, dan audit pergerakan stok.', previewId: 'catalog-stock' },
      { label: 'Laporan & Approval', desc: 'Akses seluruh laporan keuangan, produksi, dan persetujuan.', previewId: 'attendance-payroll-reports' },
      { label: 'WhatsApp Center', desc: 'Kelola template pesan otomatis, koneksi perangkat WA, dan outbox.', previewId: 'whatsapp' },
    ],
    steps: [
      {
        title: 'Lengkapi Profil Toko, Pajak & Format Nota',
        detail: 'Masuk ke Pengaturan Sistem untuk mengisi nama usaha, alamat, nomor WhatsApp toko, persentase pajak default, dan awalan nomor nota agar tampil rapi pada Nota Digital maupun PDF.',
        previewId: 'settings-workspace',
        previewLabel: 'Tampilan Pengaturan Toko',
      },
      {
        title: 'Buat Akun Karyawan Sesuai Divisi (Role)',
        detail: 'Pada tab Pengguna di Pengaturan Sistem, buat akun untuk Admin, Desainer, Operator Cetak, Finishing, Tim Advertising, dan Owner. Masing-masing akun otomatis hanya melihat menu sesuai perannya.',
        previewId: 'settings-workspace',
        previewLabel: 'Tampilan Manajemen Akun',
      },
      {
        title: 'Atur Katalog Produk, Finishing & Master Bahan',
        detail: 'Buka Produk & Finishing untuk menentukan produk kategori Meteran atau Satuan beserta harga per m²/pcs, dan tentukan ukuran ekstra bahan (cm) pada tiap opsi finishing.',
        previewId: 'catalog-stock',
        previewLabel: 'Tampilan Katalog & Stok',
      },
      {
        title: 'Hubungkan WhatsApp & Pantau Operasional',
        detail: 'Aktifkan WhatsApp Gateway atau koneksi WhatsApp di Pengaturan / WhatsApp Center agar notifikasi nota, link ACC, dan tagihan bisa terkirim lancar.',
        previewId: 'whatsapp',
        previewLabel: 'Tampilan WhatsApp Center',
      },
    ],
    rules: [
      'Berikan role sesuai tanggung jawab karyawan agar data keuangan tidak terbuka ke divisi produksi lapangan.',
      'Pastikan konfigurasi ekstra finishing (cm) terisi akurat karena otomatis dipakai Operator Cetak saat menghitung ukuran kotor.',
      'Untuk menjalankan proses Serah Terima langsung dari kasir, gunakan akun ber-role Admin (atau lihat riwayat pengambilan dari Detail Order).',
    ],
    faqs: [
      { q: 'Apakah panduan di halaman ini hanya menampilkan tugas role yang sedang login?', a: 'Ya. Setiap akun hanya melihat menu, langkah tutorial, aturan, dan tanya jawab sesuai rolenya masing-masing.' },
      { q: 'Bagaimana jika karyawan lupa password?', a: 'Super Admin dapat mereset password akun karyawan langsung melalui menu Pengaturan Sistem.' },
    ],
  },
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightMatches(text: string, tokens: string[]): React.ReactNode {
  if (!tokens.length || !text) return text;
  const pattern = tokens.map(escapeRegExp).filter(Boolean).join('|');
  if (!pattern) return text;
  const regex = new RegExp(`(${pattern})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    tokens.some((tok) => part.toLowerCase() === tok.toLowerCase()) ? (
      <mark className="guide-mark" key={idx}>{part}</mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

export default function AboutGuidePage() {
  const { user } = useAuth();
  const myRole = (user?.role as RoleKey) || 'admin';
  const [search, setSearch] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewModalId, setPreviewModalId] = useState<ScreenPreviewId | null>(null);

  useEffect(() => {
    setOpenFaq(0);
    setSearch('');
    setPreviewModalId(null);
  }, [myRole]);

  const guide = ROLE_GUIDES[myRole] || ROLE_GUIDES.admin;
  const roleLabel = ROLE_LABEL[myRole] || 'Pengguna';

  const query = search.trim().toLowerCase();
  const tokens = useMemo(
    () => query.split(/\s+/).filter(Boolean),
    [query],
  );

  const matchesTokens = (text: string) => {
    if (!tokens.length) return true;
    const lower = text.toLowerCase();
    return tokens.every((tok) => lower.includes(tok));
  };

  const roleStages = useMemo(
    () => PRODUCTION_FLOW.filter((stage) => guide.activeStages.includes(stage.step)),
    [guide.activeStages],
  );

  const filteredMenus = useMemo(() => {
    if (!tokens.length) return guide.menus;
    return guide.menus.filter((m) =>
      matchesTokens(`${m.label} ${m.desc} ${SCREEN_PREVIEWS[m.previewId].title}`),
    );
  }, [guide.menus, tokens]);

  const filteredStages = useMemo(() => {
    if (!tokens.length) return roleStages;
    return roleStages.filter((s) => matchesTokens(`${s.label} ${s.detail}`));
  }, [roleStages, tokens]);

  const filteredSteps = useMemo(() => {
    if (!tokens.length) return guide.steps;
    return guide.steps.filter((s) =>
      matchesTokens(`${s.title} ${s.detail} ${(s.actions || []).join(' ')} ${s.tip || ''} ${s.previewLabel || ''} ${SCREEN_PREVIEWS[s.previewId].title}`),
    );
  }, [guide.steps, tokens]);

  const filteredRules = useMemo(() => {
    if (!tokens.length) return guide.rules;
    return guide.rules.filter((r) => matchesTokens(r));
  }, [guide.rules, tokens]);

  const filteredFaqs = useMemo(() => {
    if (!tokens.length) return guide.faqs;
    return guide.faqs.filter((f) => matchesTokens(`${f.q} ${f.a}`));
  }, [guide.faqs, tokens]);

  const totalMatches = filteredMenus.length + filteredStages.length + filteredSteps.length + filteredRules.length + filteredFaqs.length;
  const isSearching = tokens.length > 0;
  const activePreviewMeta = previewModalId ? SCREEN_PREVIEWS[previewModalId] : null;

  const roleIcon = (r: RoleKey) => {
    switch (r) {
      case 'admin': return <ShoppingBag size={18} />;
      case 'desainer': return <Palette size={18} />;
      case 'operator_cetak': return <Printer size={18} />;
      case 'finishing': return <PackageCheck size={18} />;
      case 'advertising': return <Wrench size={18} />;
      case 'owner': return <BadgeCheck size={18} />;
      case 'super_admin': return <Settings size={18} />;
    }
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Tentang Aplikasi & Panduan"
        title={`Panduan Tugas ${roleLabel}`}
        subtitle={`Panduan khusus alur kerja, menu, tampilan layar, dan aturan operasional untuk role ${roleLabel}.`}
        actions={(
          <div className="guide-header-actions">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Cari menu, langkah, atau tanya jawab..."
            />
            <Button
              variant="secondary"
              icon={<Eye size={15} />}
              onClick={() => setPreviewModalId(guide.primaryPreviewId)}
            >
              {guide.primaryPreviewLabel}
            </Button>
          </div>
        )}
      />

      {isSearching && (
        <div className="guide-search-summary" role="status">
          <div className="guide-search-summary-text">
            <strong>Hasil pencarian untuk &ldquo;{search.trim()}&rdquo;</strong>
            <span>
              {totalMatches} kecocokan ({filteredMenus.length} menu • {filteredSteps.length} langkah • {filteredRules.length} aturan • {filteredFaqs.length} tanya jawab)
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={<X size={14} />}
            onClick={() => setSearch('')}
          >
            Reset Pencarian
          </Button>
        </div>
      )}

      {isSearching && totalMatches === 0 ? (
        <section className="card">
          <Empty
            title="Tidak ada panduan yang cocok"
            message={`Kata kunci "${search.trim()}" tidak ditemukan pada panduan ${roleLabel}. Coba kata kunci lain seperti order, revisi, barcode, stok, atau nota.`}
            action={<Button onClick={() => setSearch('')}>Tampilkan Semua Panduan</Button>}
          />
        </section>
      ) : (
        <>
          {(!isSearching || filteredMenus.length > 0) && (
            <section className="card">
              <div className="guide-role-banner">
                <div className="guide-role-heading">
                  <div className="guide-role-icon">{roleIcon(myRole)}</div>
                  <div>
                    <div className="guide-role-title-row">
                      <h2>Peran Anda: {roleLabel}</h2>
                      <Badge tone="teal">Panduan Khusus Role</Badge>
                    </div>
                    <p>{guide.tagline}</p>
                    <span className="muted small">Cakupan akses: {ROLE_DESC[myRole]} • Klik kartu menu untuk melihat contoh tampilannya.</span>
                  </div>
                </div>
              </div>

              <div className="guide-menu-strip">
                {filteredMenus.map((menu) => (
                  <button
                    key={menu.label}
                    type="button"
                    className="guide-menu-item clickable"
                    onClick={() => setPreviewModalId(menu.previewId)}
                  >
                    <div className="guide-menu-head">
                      <strong>{highlightMatches(menu.label, tokens)}</strong>
                      <span className="guide-menu-preview-tag">
                        <Eye size={13} />
                        <span>Tampilan</span>
                      </span>
                    </div>
                    <span>{highlightMatches(menu.desc, tokens)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(!isSearching || filteredStages.length > 0) && (
            <section className="card">
              <div className="card-head">
                <div>
                  <h3><Activity size={17} /> Tahap Pekerjaan {roleLabel}</h3>
                  <p>Bagian alur kerja sistem yang ditangani langsung oleh role {roleLabel}.</p>
                </div>
              </div>
              <div className="guide-flow-grid">
                {filteredStages.map((stage, idx) => (
                  <div key={stage.step} className="guide-flow-item active">
                    <div className="guide-flow-num">{String(idx + 1).padStart(2, '0')}</div>
                    <div className="guide-flow-body">
                      <strong>{highlightMatches(stage.label, tokens)}</strong>
                      <span>{highlightMatches(stage.detail, tokens)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="guide-columns">
            {(!isSearching || filteredSteps.length > 0) && (
              <section className="card">
                <div className="card-head">
                  <div>
                    <h3><BookOpen size={17} /> Langkah Kerja Harian ({roleLabel})</h3>
                    <p>Ikuti urutan langkah berikut. Klik contoh gambar layar di setiap langkah untuk memperbesar.</p>
                  </div>
                </div>
                <div className="guide-steps">
                  {filteredSteps.map((step, index) => (
                    <div className="guide-step-row" key={step.title}>
                      <div className="guide-step-index">{String(index + 1).padStart(2, '0')}</div>
                      <div className="guide-step-content">
                        <div className="guide-step-head">
                          <strong>{highlightMatches(step.title, tokens)}</strong>
                          <div className="guide-step-preview-actions">
                            <button
                              type="button"
                              className="text-link"
                              onClick={() => setPreviewModalId(step.previewId)}
                            >
                              <Eye size={13} />
                              <span>{step.previewLabel || 'Lihat Tampilan'}</span>
                            </button>
                            {step.secondaryPreviewId && (
                              <button
                                type="button"
                                className="text-link"
                                onClick={() => setPreviewModalId(step.secondaryPreviewId!)}
                              >
                                <Eye size={13} />
                                <span>{SCREEN_PREVIEWS[step.secondaryPreviewId].title.replace('Tampilan ', '')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p>{highlightMatches(step.detail, tokens)}</p>
                        {step.actions && step.actions.length > 0 && (
                          <ul className="guide-step-actions">
                            {step.actions.map((act) => (
                              <li key={act}>{highlightMatches(act, tokens)}</li>
                            ))}
                          </ul>
                        )}
                        <button
                          type="button"
                          className="guide-step-preview-btn"
                          onClick={() => setPreviewModalId(step.previewId)}
                          title={`Perbesar ${SCREEN_PREVIEWS[step.previewId].title}`}
                        >
                          <GuideScreenPreview id={step.previewId} compact />
                          <div className="guide-step-preview-cap">
                            <span>{SCREEN_PREVIEWS[step.previewId].title}</span>
                            <em><Maximize2 size={12} /> Perbesar tampilan</em>
                          </div>
                        </button>
                        {step.tip && (
                          <div className="guide-step-tip">
                            <Info size={14} />
                            <span>{highlightMatches(step.tip, tokens)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(!isSearching || filteredRules.length > 0 || filteredFaqs.length > 0) && (
              <div className="stack">
                {(!isSearching || filteredRules.length > 0) && (
                  <section className="card">
                    <div className="card-head">
                      <div>
                        <h3><CheckCircle2 size={17} /> Aturan &amp; Hal Penting</h3>
                        <p>Poin penting yang perlu diperhatikan saat bertugas.</p>
                      </div>
                    </div>
                    <ul className="guide-rule-list">
                      {filteredRules.map((rule) => (
                        <li key={rule}>
                          <ShieldCheck size={15} />
                          <span>{highlightMatches(rule, tokens)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {(!isSearching || filteredFaqs.length > 0) && (
                  <section className="card">
                    <div className="card-head">
                      <div>
                        <h3><HelpCircle size={17} /> Tanya Jawab Singkat</h3>
                        <p>Klik pertanyaan untuk melihat penjelasan.</p>
                      </div>
                    </div>
                    <div className="guide-faq-list">
                      {filteredFaqs.map((faq, idx) => {
                        const isOpen = isSearching || openFaq === idx;
                        return (
                          <div className="guide-faq-item" key={faq.q}>
                            <button
                              type="button"
                              className="guide-faq-trigger"
                              aria-expanded={isOpen}
                              onClick={() => setOpenFaq(isOpen && !isSearching ? null : idx)}
                            >
                              <span>{highlightMatches(faq.q, tokens)}</span>
                              {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            {isOpen && <p className="guide-faq-answer">{highlightMatches(faq.a, tokens)}</p>}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {!isSearching && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><Layers size={17} /> Tentang Aplikasi Reffo Production</h3>
              <p>Sistem terpadu manajemen order, produksi percetakan digital, advertising, stok bahan, keuangan, dan portal pelanggan.</p>
            </div>
          </div>
          <div className="guide-about-grid">
            <div className="guide-about-cell">
              <ScanLine size={18} />
              <div>
                <strong>Scan Barcode &amp; QR Cepat</strong>
                <span>Tekan tombol F2 atau langsung scan barcode pada nota kasir untuk membuka detail order dan proses serah terima.</span>
              </div>
            </div>
            <div className="guide-about-cell">
              <Users size={18} />
              <div>
                <strong>Portal Self-Service Pelanggan</strong>
                <span>Pelanggan dapat melihat progres produksi, timeline preview &amp; revisi, ACC desain, tagihan, serta mengunduh Nota PDF A4 setelah lunas.</span>
              </div>
            </div>
            <div className="guide-about-cell">
              <ClipboardCheck size={18} />
              <div>
                <strong>Pembaruan Realtime Antar Divisi</strong>
                <span>Perubahan status dari Admin, Desainer, Operator Cetak, Finishing, hingga Tim Advertising langsung muncul tanpa perlu muat ulang halaman.</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <Modal
        open={Boolean(previewModalId && activePreviewMeta)}
        onClose={() => setPreviewModalId(null)}
        title={activePreviewMeta?.title}
        subtitle={activePreviewMeta?.caption}
        size="lg"
        footer={(
          <Button variant="secondary" onClick={() => setPreviewModalId(null)}>
            Tutup Pratinjau
          </Button>
        )}
      >
        {previewModalId && activePreviewMeta && (
          <div className="stack">
            <GuideScreenPreview id={previewModalId} />
            <div className="guide-callouts-box">
              <strong>Penjelasan Bagian Layar</strong>
              <ol className="guide-callout-list">
                {activePreviewMeta.callouts.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
