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
    tagline: 'Menerima antrean desain, mengunggah preview untuk ACC pelanggan, menangani revisi, dan menyiapkan file TIF cetak.',
    primaryPreviewLabel: 'Lihat Tampilan Desain',
    primaryPreviewId: 'design-workspace',
    activeStages: [2],
    menus: [
      { label: 'Dashboard', desc: 'Lihat ringkasan antrean desain baru dan permintaan revisi aktif.', previewId: 'dashboard' },
      { label: 'Workspace Desain', desc: 'Area kerja utama untuk menerima order, upload preview, kelola revisi, dan upload TIF.', previewId: 'design-workspace' },
      { label: 'Manajemen Order', desc: 'Daftar order dan detail brief/lampiran pelanggan (tanpa data harga/nota).', previewId: 'orders' },
      { label: 'Monitoring Produksi', desc: 'Pantau posisi order yang sudah lanjut ke proses cetak dan finishing.', previewId: 'advertising' },
    ],
    steps: [
      {
        title: 'Terima Order dari Antrean Desain',
        detail: 'Masuk ke Workspace Desain. Pilih order pada daftar menunggu desain, cek catatan brief serta file lampiran dari pelanggan, lalu klik Terima Order Desain agar status berubah menjadi Proses Desain.',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Antrean Desain',
      },
      {
        title: 'Unggah Preview Desain (JPG / PNG) untuk ACC',
        detail: 'Setelah desain selesai disusun, unggah gambar preview berformat JPG atau PNG (bukan TIF) melalui tombol Upload Preview. Sistem otomatis menaikkan versi preview (v1, v2, dst.) dan mengirim link persetujuan ke pelanggan.',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Upload Preview',
        tip: 'Satu preview aktif mewakili order dan seluruh riwayat versinya tercatat otomatis di Timeline Produksi.',
      },
      {
        title: 'Tangani Permintaan Revisi dengan Cepat',
        detail: 'Order yang mendapat permintaan revisi dari pelanggan atau admin akan ditandai highlight khusus beserta badge Revisi. Baca catatan revisi, perbaiki desain, lalu unggah preview versi baru agar status kembali Menunggu ACC.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Timeline Revisi',
      },
      {
        title: 'Unggah File TIF Siap Cetak Setelah ACC',
        detail: 'Setelah desain disetujui (status Disetujui), unggah file final berformat TIF untuk setiap item (bisa satu per satu atau Upload Massal dengan pencocokan nama file otomatis) lalu tandai Siap Cetak agar masuk antrean Operator Cetak.',
        previewId: 'design-workspace',
        previewLabel: 'Tampilan Upload TIF',
      },
    ],
    rules: [
      'Gunakan format JPG/PNG untuk Preview ACC agar bisa tampil di browser pelanggan, dan format TIF/TIFF untuk file siap cetak operator.',
      'Pastikan dimensi desain sudah memperhatikan keterangan ekstra finishing (misalnya selongsong atau lipatan mata ayam) yang tertera di item.',
      'Demi keamanan data perusahaan, tampilan Desainer tidak menampilkan nominal harga, pembayaran, nota, maupun QR tagihan.',
    ],
    faqs: [
      { q: 'Apakah preview versi lama hilang saat saya upload preview revisi?', a: 'Tidak. Versi sebelumnya tetap tersimpan di riwayat preview dan muncul beserta gambarnya di Timeline Produksi.' },
      { q: 'Bagaimana jika pelanggan meminta revisi berkali-kali?', a: 'Setiap permintaan revisi menambah hitungan revisi pada item dan menandai kartu order di Workspace Desain agar mudah diprioritaskan.' },
    ],
  },
  operator_cetak: {
    role: 'operator_cetak',
    tagline: 'Mengunduh file TIF, mengelompokkan item berbahan sama, menjalankan proses print, serta mencatat pemakaian bahan & waste.',
    primaryPreviewLabel: 'Lihat Tampilan Operator',
    primaryPreviewId: 'operator-workspace',
    activeStages: [3, 5],
    menus: [
      { label: 'Dashboard', desc: 'Antrean cetak masuk, status mesin aktif, dan pengingat deadline.', previewId: 'dashboard' },
      { label: 'Operator Cetak', desc: 'Workspace 3 fase: terima order, buat grup bahan, proses cetak & input stok.', previewId: 'operator-workspace' },
      { label: 'Stok Bahan', desc: 'Lihat stok roll utama, daftar sisa bahan (offcut), dan koreksi stok.', previewId: 'catalog-stock' },
      { label: 'Monitoring Produksi', desc: 'Pantau seluruh antrean cetak dan progres divisi lain.', previewId: 'advertising' },
      { label: 'Serah Terima', desc: 'Membantu penyerahan barang ke pelanggan apabila admin sedang sibuk.', previewId: 'pickup' },
    ],
    steps: [
      {
        title: 'Fase 1 — Terima Order & Unduh File TIF',
        detail: 'Buka menu Operator Cetak (atau scan barcode nota). Klik Terima Order pada order berstatus Siap Cetak, lalu buka detail order untuk mengunduh file TIF per item atau unduh sekaligus dalam satu file ZIP.',
        previewId: 'operator-workspace',
        previewLabel: 'Tampilan Fase 1',
      },
      {
        title: 'Fase 2 — Buat Grup Cetak per Jenis Bahan',
        detail: 'Gabungkan item-item yang memakai jenis bahan sama ke dalam satu Grup Cetak menggunakan filter bahan. Sistem menampilkan ukuran kotor (ukuran netto + ekstra finishing) sebagai acuan cetak.',
        previewId: 'operator-workspace',
        previewLabel: 'Tampilan Grup Bahan',
      },
      {
        title: 'Fase 3 — Jalankan Proses Print & Catat Pemakaian Bahan',
        detail: 'Klik Mulai Print pada grup yang dikerjakan (hanya 1 grup boleh berstatus Proses dalam satu waktu). Saat cetak selesai, pilih sumber bahan dari Roll atau Sisa Bahan (Offcut), lalu isi panjang & lebar bahan yang terpakai.',
        previewId: 'catalog-stock',
        previewLabel: 'Tampilan Stok Roll & Offcut',
        tip: 'Jika ada sisa bahan layak pakai, catat sebagai offcut di menu Stok Bahan agar bisa dipakai untuk cetak berikutnya.',
      },
      {
        title: 'Catat Gagal Cetak (Waste) Jika Terjadi Kesalahan',
        detail: 'Apabila hasil cetak rusak/gagal, gunakan tombol Gagal Cetak dan isi alasan serta ukuran bahan yang terbuang. Stok bahan tetap terpotong sebagai waste dan item otomatis kembali ke antrean untuk dicetak ulang.',
        previewId: 'operator-workspace',
        previewLabel: 'Tampilan Gagal Cetak',
      },
    ],
    rules: [
      'Satu grup cetak hanya boleh berisi item dengan jenis bahan yang sama.',
      'Maksimal 1 grup cetak yang berstatus Proses Print pada satu waktu agar pelacakan pemakaian bahan akurat.',
      'Jangan lupa memverifikasi pemakaian bahan (roll atau offcut) agar laporan efisiensi dan stok bahan selalu sesuai fisik gudang.',
    ],
    faqs: [
      { q: 'Apa beda ukuran netto dan ukuran kotor di detail cetak?', a: 'Ukuran netto adalah ukuran jadi pesanan pelanggan, sedangkan ukuran kotor sudah ditambah ekstra bahan untuk kebutuhan finishing (misal lebihan selongsong atau mata ayam).' },
      { q: 'Bagaimana jika jumlah roll di sistem tidak sesuai fisik di rak?', a: 'Buka menu Stok Bahan lalu gunakan fitur Koreksi Stok dan tulis catatan alasannya.' },
    ],
  },
  finishing: {
    role: 'finishing',
    tagline: 'Mengecek kesesuaian item dan jumlah hasil cetak, melakukan finishing, serta mengunggah foto bukti packing.',
    primaryPreviewLabel: 'Lihat Tampilan Finishing',
    primaryPreviewId: 'finishing-workspace',
    activeStages: [4, 5],
    menus: [
      { label: 'Dashboard', desc: 'Lihat daftar antrean finishing dan order Express yang harus didahulukan.', previewId: 'dashboard' },
      { label: 'Finishing & Packing', desc: 'Checklist verifikasi jumlah tiap item, panduan preview ACC, dan foto bukti packing.', previewId: 'finishing-workspace' },
      { label: 'Monitoring Produksi', desc: 'Pantau order yang masih dicetak sebelum masuk ke meja finishing.', previewId: 'advertising' },
      { label: 'Serah Terima', desc: 'Membantu serah terima order yang sudah siap diambil pelanggan.', previewId: 'pickup' },
    ],
    steps: [
      {
        title: 'Prioritaskan Order Express di Paling Atas',
        detail: 'Buka menu Finishing & Packing. Order dengan label Express otomatis muncul di urutan paling atas agar langsung dikerjakan lebih dulu.',
        previewId: 'finishing-workspace',
        previewLabel: 'Tampilan Antrean Finishing',
      },
      {
        title: 'Periksa Detail Finishing & Gambar Preview ACC',
        detail: 'Buka order untuk melihat daftar item, ukuran jadi (netto), jenis finishing (mata ayam, selongsong, potong pas, laminasi), catatan item, serta gambar preview ACC sebagai acuan hasil akhir.',
        previewId: 'order-detail',
        previewLabel: 'Tampilan Preview ACC',
      },
      {
        title: 'Lakukan Checklist Item & Qty sampai Lengkap',
        detail: 'Centang dan pastikan jumlah fisik setiap item cocok dengan qty order. Baris item akan berubah hijau bila sudah terverifikasi lengkap dan sistem menampilkan konfirmasi bahwa seluruh item sudah sesuai.',
        previewId: 'finishing-workspace',
        previewLabel: 'Tampilan Checklist Qty',
      },
      {
        title: 'Unggah Foto Bukti Packing & Tandai Siap Diambil',
        detail: 'Setelah proses finishing dan pengemasan selesai, klik Selesai Finishing & Packing lalu unggah foto bukti packing. Status order otomatis berubah menjadi Siap Diambil dan notifikasi terkirim ke bagian depan.',
        previewId: 'pickup',
        previewLabel: 'Tampilan Siap Diambil',
      },
    ],
    rules: [
      'Sistem menolak penyelesaian finishing apabila ada item yang belum dicentang atau jumlah cek belum sama dengan qty order.',
      'Selalu perhatikan catatan item (misalnya jarak mata ayam tiap 50 cm atau posisi selongsong atas-bawah) sebelum memotong/melubangi bahan.',
      'Tampilan Finishing fokus pada kualitas pengerjaan tanpa menampilkan data harga maupun tagihan pelanggan.',
    ],
    faqs: [
      { q: 'Mengapa tombol Selesai Finishing tidak bisa diklik?', a: 'Pastikan seluruh item pada order sudah dicentang sesuai qty yang dipesan dan foto bukti packing sudah dipilih.' },
      { q: 'Apakah saya bisa melihat contoh gambar desain jadi?', a: 'Bisa. Di halaman detail Finishing & Packing sudah tersedia thumbnail preview ACC yang bisa diklik untuk diperbesar.' },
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
    tagline: 'Memantau performa bisnis, laporan laba rugi, menyetujui penggajian & pengeluaran, serta membuat SPK Advertising.',
    primaryPreviewLabel: 'Lihat Tampilan Laporan',
    primaryPreviewId: 'attendance-payroll-reports',
    activeStages: [1, 2, 3, 4, 5, 6],
    menus: [
      { label: 'Laporan & Analitik', desc: 'Omzet, piutang, laporan Laba/Rugi, efisiensi bahan, dan ekspor Excel.', previewId: 'attendance-payroll-reports' },
      { label: 'Persetujuan Owner', desc: 'Setujui atau tolak pengajuan penggajian karyawan dan pengeluaran.', previewId: 'attendance-payroll-reports' },
      { label: 'Monitoring Produksi', desc: 'Pantau seluruh antrean desain, cetak, finishing, dan deadline order.', previewId: 'advertising' },
      { label: 'Buat SPK Lapangan', desc: 'Buat SPK Advertising baru dan tugaskan tim survei/pemasangan.', previewId: 'advertising' },
      { label: 'Penggajian & Absensi', desc: 'Lihat rekap kehadiran staf, lembur, dan perhitungan gaji bulanan.', previewId: 'attendance-payroll-reports' },
    ],
    steps: [
      {
        title: 'Pantau Kesehatan Bisnis & Deadline di Dashboard',
        detail: 'Dashboard menampilkan omzet berjalan, order mendekati/melewati deadline, antrean tiap divisi, serta tugas Advertising yang sedang berlangsung.',
        previewId: 'dashboard',
        previewLabel: 'Tampilan Dashboard',
      },
      {
        title: 'Tinjau Laporan & Laba Rugi Periodik',
        detail: 'Masuk ke Laporan & Analitik, pilih rentang tanggal cepat (Hari Ini, Bulan Ini, atau custom), lalu pantau pendapatan, HPP pemakaian bahan/waste, biaya operasional, dan ekspor laporan bila diperlukan.',
        previewId: 'attendance-payroll-reports',
        previewLabel: 'Tampilan Laporan Laba Rugi',
      },
      {
        title: 'Berikan Persetujuan Penggajian & Pengeluaran',
        detail: 'Buka menu Persetujuan Owner untuk meninjau daftar gaji atau pengajuan biaya yang masih menunggu persetujuan. Klik Setujui atau Tolak dengan catatan yang jelas.',
        previewId: 'attendance-payroll-reports',
        previewLabel: 'Tampilan Persetujuan Payroll',
      },
      {
        title: 'Koordinasi SPK Advertising & ACC/Revisi Order',
        detail: 'Owner dapat langsung membuat SPK Lapangan Advertising baru, meninjau hasil survei, serta membantu ACC atau memberi catatan revisi pada order printing.',
        previewId: 'advertising',
        previewLabel: 'Tampilan Advertising & Monitoring',
      },
    ],
    rules: [
      'Penggajian baru resmi disahkan setelah melewati persetujuan di menu Persetujuan Owner.',
      'Pantau persentase waste pada laporan bahan untuk mengevaluasi efisiensi produksi mesin cetak.',
      'Konfigurasi teknis sistem dan manajemen akun pengguna berada di hak akses Super Admin.',
    ],
    faqs: [
      { q: 'Apakah Owner bisa memantau pekerjaan desainer, operator, dan finishing?', a: 'Bisa. Owner memiliki akses baca & pantau ke seluruh workspace divisi serta Monitoring Produksi.' },
      { q: 'Bagaimana cara melihat order yang terlambat deadline?', a: 'Klik chip Deadline Terlewat di Dashboard atau gunakan filter Terlambat di halaman Manajemen Order.' },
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
