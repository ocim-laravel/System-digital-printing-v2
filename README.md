# Reffo Digital Printing — Sistem Manajemen Order & Divisi

Aplikasi produksi percetakan digital: order, desain, cetak, finishing, pengambilan,
nota/QR, portal pelanggan, WhatsApp, absensi, payroll, stok, laporan, dan approval owner.
Dibangun dengan **React + Vite + Express + MySQL (MariaDB)** dan realtime **SSE** (ringan, tanpa socket.io).

## Menjalankan

```bash
npm install
npm run dev        # build frontend lalu jalankan server
```

- Aplikasi (frontend + API): http://localhost:3000
- Mode pengembangan frontend terpisah (opsional): `npx vite` → http://localhost:5173 (proxy ke API 3000)
- Database dibuat otomatis: `DB-reffo_digital_printing` (MySQL lokal)

Build produksi:

```bash
npm run build
npm start
```

Verifikasi wajib sebelum commit/deploy:

```bash
npm run check      # tsc --noEmit
npm test           # unit & integrasi (Vitest)
npm run test:e2e   # alur order end-to-end di database uji terisolasi
npm run build
```

Reset database + data demo:

```bash
npm run db:reset
```

> Salin `.env.example` menjadi `.env` lalu sesuaikan. Pastikan MySQL/MariaDB aktif (XAMPP).
> Default proyek ini: host `127.0.0.1`, user `root`, password kosong.
> Saat `NODE_ENV=production`, `JWT_SECRET` **wajib** diisi (server menolak start bila kosong).

## Akun Demo

| Divisi | Email | Password |
|---|---|---|
| Super Admin | superadmin@reffo.id | admin123 |
| Owner | owner@reffo.id | owner123 |
| Admin | admin@reffo.id | admin123 |
| Desainer | designer@reffo.id | designer123 |
| Operator Cetak | operator@reffo.id | operator123 |
| Finishing | finishing@reffo.id | finishing123 |
| Advertising | advertising@reffo.id | advertising123 |

Pada database yang sudah berisi data, akun demo untuk role baru hanya ditambahkan bila `SEED_DEMO_USERS=1`.

## Link Demo Pelanggan

Portal self-service (ACC desain, tagihan, nota PDF):

- `http://localhost:3000/self/c/demo-cust-maju`
- `http://localhost:3000/self/c/demo-cust-kreatif`
- `http://localhost:3000/self/c/demo-cust-berkah`
- `http://localhost:3000/self/c/demo-cust-nusantara`
- `http://localhost:3000/self/c/demo-cust-selera`
- `http://localhost:3000/self/c/demo-cust-lari`

Halaman ACC: `http://localhost:3000/acc/acc-demo-maju-001` (token lain ada di detail order).
Nota internal: `/nota/<nota_token>` (menu admin). Pelanggan mengunduh PDF lewat portal atau
`/api/public/orders/<id>/nota.pdf?token=<customer_token>` setelah lunas & selesai.
Panduan aplikasi: `http://localhost:3000/about`.

## Alur Produksi

1. **Admin** membuat order + item (ukuran netto, finishing, qty) → nota & link pelanggan otomatis.
2. **Desainer** menerima order, unggah preview → link ACC dikirim WhatsApp ke pelanggan.
3. **Pelanggan** membuka halaman self-service: lihat detail, setujui desain / minta revisi.
4. **Desainer** unggah file TIF + tandai siap cetak (setelah ACC).
5. **Operator** 3 fase: terima order & unduh TIF → pilih item/qty & buat grup → Proses Print → Selesai Print
   (input bahan roll/sisa, panjang & lebar, efisiensi, update stok otomatis).
   Gagal cetak tetap mengurangi stok dan dicatat sebagai **waste**, lalu cetak ulang.
6. **Finishing** cek item/qty, packing + foto bukti.
7. **Admin** serah terima: nama pengambil + foto + catatan. Nota PDF A4 bisa diunduh setelah lunas.

## Fitur Utama

- Dashboard per divisi + notifikasi popup realtime (SSE).
- Manajemen order, pelanggan, tagihan/pembayaran, nota digital + QR (verifikasi & self-service).
- Portal pelanggan: ACC desain, revisi, rincian item, preview desain, tagihan, download nota PDF (lunas + selesai).
- WhatsApp: template pesan, outbox, klik `wa.me`; gateway opsional otomatis via `.env` / setting.
- Operator: ukuran netto & ukuran kotor (netto + ekstra finishing), 3 fase, grup, efisiensi bahan, stok roll/offcut, waste gagal cetak.
- Finishing: checklist qty, packing + foto bukti.
- Absensi, payroll (approval owner), stok bahan, laporan owner, monitoring produksi.
- Role-based dashboard: Super Admin, Owner, Admin, Desainer, Operator Cetak, Finishing.

## Konfigurasi WhatsApp

Tanpa gateway, tombol WA membuka `wa.me` dengan pesan siap kirim (gratis).
Untuk pengiriman otomatis, isi `WA_GATEWAY_URL` + `WA_GATEWAY_TOKEN` di `.env`,
atau melalui **Pengaturan** (Super Admin). Gateway menerima JSON:
`{ "target": "628...", "message": "..." }`.

## Revisi Alur & Hak Akses

- **Super Admin** tetap memiliki akses penuh ke semua menu dan aksi.
- **Admin** membuat order dengan unggahan file desain/draft pelanggan, mencatat DP langsung sebagai pembayaran, dan melihat ringkasan per item. Admin tidak lagi mengelola workspace desain/operator/finishing; monitoring produksi bersifat baca saja.
- **Desainer**: satu preview untuk seluruh order (riwayat versi tersimpan, versi aktif ditampilkan), unggah TIF manual atau massal dengan pencocokan nama file + koreksi manual, serta sorotan revisi baru (badge menu, kartu, dan notifikasi). Desainer tidak melihat harga/nota/QR.
- **Operator Cetak**: menerima order lalu membuka halaman detail untuk mengunduh TIF per item atau sekaligus dalam ZIP. Fase 2 hanya menggabungkan item dengan bahan yang sama (filter tab bahan, tanpa input roll utama). Hanya satu grup yang boleh berstatus `proses`. Stok roll/offcut dapat dikoreksi manual dengan catatan pergerakan.
- **Finishing**: detail order menampilkan item, ukuran, qty, jenis finishing, catatan, dan preview ACC sebagai panduan. Mode cek memakai checkbox + qty per item; baris berubah hijau dan popup “Jumlah dan item sudah sesuai” muncul hanya jika seluruh item dan qty cocok. Order Express tampil paling atas.

### Endpoint baru yang dipakai revisi

- `POST /api/orders` menerima `attachments[]`, `customer_file_note`, `dp_amount`, `dp_method`.
- `GET /api/operator/orders`, `GET /api/operator/orders/:id`, `POST /api/operator/orders/:id/download-zip`.
- `GET /api/finishing/orders/:id`, `POST /api/finishing/check`; `POST /api/finishing/complete` menolak bila cek item/qty belum cocok.
- `GET/POST/PUT/DELETE /api/offcuts` untuk bahan sisa; operator dapat mengoreksi sisa roll via `PUT /api/materials/:id`.



---

## Gambaran Sistem

**Reffo Digital Printing** adalah aplikasi manajemen order dan produksi percetakan digital. Alur utama dimulai dari order pelanggan, lanjut desain & ACC, cetak, finishing, hingga pengambilan. Setiap divisi memiliki workspace sendiri dan akses dibatasi sesuai peran. Super Admin memiliki akses penuh ke semua menu.

Teknologi: React + Vite + Express + MySQL (MariaDB), realtime SSE, tanpa socket.io.

## User Flow per Role

### Admin
1. Membuat order: pilih pelanggan, tambah item (nama item, produk, panjang x lebar, qty, finishing, catatan).
2. Unggah file desain/draft pelanggan + catatan file.
3. Meninjau ringkasan per item, subtotal, diskon, pajak, DP, dan total.
4. Mencatat DP langsung sebagai pembayaran (mengurangi sisa tagihan).
5. Memantau produksi (read-only) dan nota pelanggan.

### Desainer
1. Menerima order dari antrean desain.
2. Mengerjakan desain, lalu mengunggah preview (JPG/PNG/TIF) dengan pratinjau sebelum simpan.
3. Preview terbaru ditampilkan ke pelanggan untuk ACC; riwayat versi tersimpan.
4. Menerima permintaan revisi dari pelanggan/admin, menangani, dan menandai selesai.
5. Mengunggah file TIF manual atau massal (auto-match nama file + koreksi manual) untuk operator.
6. Tidak melihat harga, nota, atau QR.

### Operator Cetak
1. Menerima order (Fase 1) dan membuka halaman detail.
2. Mengunduh TIF per item atau sekaligus dalam ZIP.
3. Membuat grup cetak (Fase 2) hanya dari item berbahan sama (tanpa input roll utama).
4. Memproses cetak (Fase 3) satu grup pada satu waktu.
5. Melakukan koreksi stok roll/offcut secara manual dengan catatan pergerakan.
6. Tidak melihat informasi keuangan.

### Finishing
1. Menerima order dari antrean finishing (order Express tampil paling atas).
2. Melihat item, ukuran, qty, finishing, catatan, dan preview ACC sebagai panduan.
3. Melakukan cek per item + qty (checkbox); baris hijau saat terverifikasi.
4. Menyelesaikan finishing hanya jika semua item dan qty cocok (popup konfirmasi).
5. Tidak melihat harga, nota, atau QR.

### Pelanggan (Portal)
1. Melihat detail order dan status produksi.
2. Menyetujui atau meminta revisi desain melalui halaman ACC.
3. Melihat tagihan, DP, dan nota (PDF).

## Peran & Akses
- Super Admin: akses penuh.
- Owner: monitoring, laporan, approval.
- Admin: order, pelanggan, pembayaran, monitoring read-only.
- Desainer: desain, preview, TIF.
- Operator Cetak: cetak, grup, stok.
- Finishing: finishing & packing.

## Absensi Berbasis Lokasi

- Clock in/out dilakukan dari halaman **Absensi** (role admin, operator cetak, desainer, finishing, advertising).
- Lokasi kantor & radius diatur **owner/super admin** di /attendance/settings (atau tombol "Lokasi Kantor" di halaman Absensi).
- Absensi di luar radius, atau saat GPS tidak tersedia, **wajib** keterangan (min. 10 karakter) + foto lokasi.
- Foto absensi disimpan privat di /uploads/attendance/ (hanya admin/owner atau pemilik catatan).
- GPS browser hanya aktif pada **HTTPS atau localhost**; akses lewat IP LAN (http://192.168.x.x) tidak memberi lokasi.

## Laporan per Pelanggan / Instansi

- Di halaman **Laporan & Analitik**, owner/admin dapat memilih pelanggan atau mencari instansi.
- Pilihan berlaku untuk ringkasan, **unduh CSV**, dan **unduh PDF** (nama file memuat nama pelanggan).
- Payroll & absensi tetap dihitung **global** (biaya internal perusahaan), ditandai pada laporan.
- Filter juga tersimpan di URL (?customer_id=...) sehingga bisa dibagikan/di-bookmark.

## Ekspor Laporan: Daftar Transaksi

- CSV/Excel & PDF pada halaman **Laporan & Analitik** menyusun transaksi **per pelanggan/instansi**, lalu item di bawah setiap order.
- CSV memakai kolom LEVEL: CUSTOMER (subtotal pelanggan), ORDER, ITEM, ditutup baris **GRAND TOTAL**.
- PDF menampilkan sub-header pelanggan (jumlah order, total, laba) dan baris item (ukuran, qty, finishing).
- Angka konsisten: jumlah ORDER = jumlah CUSTOMER = GRAND TOTAL = Total Penjualan (Omzet).

## Nota Gabungan per Pelanggan

- Di halaman **Tagihan & Nota**, centang beberapa nota milik pelanggan yang sama (boleh campur **lunas** dan **belum lunas**), lalu klik **Nota Gabungan**.
- Hasil: satu PDF berisi halaman ringkasan tagihan (daftar nota, total, dibayar, sisa, jumlah lunas/belum) + salinan nota masing-masing.
- Nota gabungan hanya untuk **satu pelanggan**; lintas pelanggan ditolak. Tombol **Bayar terpilih** hanya memproses nota yang belum lunas.
- API: GET /api/orders/nota-gabungan.pdf?order_ids=1,2,3 (admin/owner).

## Template Pesan WhatsApp (2 Gaya)

- Template WhatsApp kini profesional dan tersedia dalam 2 gaya bahasa: **Formal** ("Yth. Bapak/Ibu") dan **Santai** ("Halo Kak") untuk 9 tipe pesan (nota, tagihan, pengingat, preview ACC, disetujui, revisi, siap diambil, selesai, jatuh tempo otomatis).
- **URL otomatis** diambil dari menu **Pengaturan → URL aplikasi** (Super Admin), bukan hardcode/localhost. Bila URL masih lokal, halaman WhatsApp menampilkan peringatan agar tautan bisa dibuka pelanggan.
- Admin/owner dapat memilih **gaya default** serta membuat, mengubah, menonaktifkan, dan menghapus **template kustom** di tab **Template Pesan** pada WhatsApp Center (dengan chip variabel dan pratinjau).
- Saat mengirim WhatsApp dari detail order, gaya bahasa dan template kustom juga dapat dipilih per pesan.
- API: GET/POST /api/wa/templates, PUT/DELETE /api/wa/templates/:id, POST /api/wa/templates/preview, PUT /api/wa/template-settings (admin/owner).

## Absensi Realtime, Izin/Sakit/Cuti & Kehadiran Divisi

- **State machine harian**: Clock In dulu → tombol Clock In nonaktif, hanya Clock Out aktif → setelah Clock Out keduanya nonaktif. Urutan terbalik/duplikat ditolak server (409).
- **Form bersyarat radius**: bila GPS terbaca dan berada di dalam radius kantor, keterangan & foto disembunyikan (tidak wajib); di luar radius / GPS gagal / kantor belum diatur, keterangan (min. 10 karakter) + foto wajib diisi.
- **Realtime tanpa refresh**: clock in/out, koreksi admin, izin/sakit/cuti, dan perubahan radius kantor langsung memperbarui kartu absensi, tabel admin, dan panel **Kehadiran Divisi** via SSE.
- **Izin / Sakit / Cuti multi-hari**: staf dapat menandai sendiri (tanpa persetujuan) untuk rentang tanggal; lampiran **wajib untuk Sakit**; staf dapat membatalkan tandaannya untuk hari ini/mendatang bila belum ada jam absen. Status **Cuti** terpisah; koreksi tanggal lampau lewat admin.
- **Riwayat 7 hari** pribadi + durasi kerja tampil di kartu Absensi Saya; user tanpa record ditandai **Belum tercatat**.
- **Panel Kehadiran Divisi** tampil di Dashboard, Papan Produksi, Desain, Operator Cetak, Finishing, dan Advertising (endpoint GET /api/attendance/division).
- API baru: POST /api/attendance/leave, DELETE /api/attendance/leave/:id, GET /api/attendance/division.

## Sesi Kerja, Lembur, Uang Makan & Aturan Izin

- **Sesi kerja**: Clock In → Clock Out → **Mulai Sesi Baru** (bila dipanggil bekerja lagi di hari yang sama). Sesi lintas hari (pulang lewat tengah malam/pagi) tetap mengikuti aturan GPS/bukti saat Clock Out. Tanpa persetujuan admin.
- **Rekap harian**: durasi dipecah per tanggal kalender untuk tampilan; lembur & uang makan dihitung per sesi utuh. Kartu Absensi Saya menampilkan daftar **Sesi Kerja Hari Ini** (masuk, keluar, durasi, lembur, uang makan) dan riwayat 7 hari.
- **Lembur & uang makan** (diatur owner/super admin di menu **Absensi & Payroll**): mode sessions atau overtime; lembur = kelebihan dari jam normal per sesi (default 8 jam); uang makan otomatis +1 per absen masuk +1 bila satu sesi melebihi ambang (default 10 jam); nominal per jam/lembur/uang makan dapat diisi kapan saja.
- **Payroll**: tombol **Hitung dari Absensi** di modal Payroll menampilkan pratinjau (jumlah sesi, durasi, lembur, uang makan, saran tunjangan) dan dapat dipakai untuk mengisi tunjangan.
- **Izin/Sakit/Cuti**: tanggal yang disentuh sesi kerja (termasuk lintas hari) diblokir; setelah absen hari ini, izin otomatis minimal mulai besok. Aturan pengaturan dapat diubah **owner & super_admin**.

## Pusat Kendali Admin & Penugasan Produksi (Paket P)

- Menu **Pusat Kendali Admin** (/command-center, admin/owner/super admin): kartu & daftar realtime untuk order lewat/mendekati deadline, menunggu ACC, piutang berjalan, siap diambil, stok menipis, sesi kerja aktif/luar radius/belum absen, WA pending/gagal, payroll menunggu ACC.
- **Penugasan & Antrean Produksi**: atur prioritas (Normal/Express), deadline, desainer, operator cetak, dan finishing per order aktif; lihat beban kerja tiap staf. Perubahan tercatat timeline, notifikasi staf, dan audit.

## Kasir & Piutang + Kwitansi PDF (Paket Q)

- Menu **Kasir & Piutang** (/cashier, admin/owner): pembayaran harian, **verifikasi bukti pembayaran**, **unduh kwitansi PDF** per pembayaran, **closing kas harian** (kas awal + tunai vs aktual + selisih), dan daftar piutang dengan aging.
- Modal pembayaran di Tagihan & Nota punya tombol cepat **DP 50%** dan **Lunasi (sisa)**.
- API: PUT /api/payments/:id/verify, GET /api/payments/:id/receipt.pdf, GET/POST /api/cashier/closing, GET /api/cashier/piutang.

## Audit/Koreksi Absensi + Kalender Cuti & Hari Libur (Paket R)

- Halaman **Absensi** (admin/owner): seksi **Audit & Koreksi Sesi** menandai sesi luar radius, lintas hari, lembur, uang makan double; admin dapat **Koreksi** waktu sesi atau **Hapus** sesi dengan alasan (rekap & payroll dihitung ulang, audit log, notifikasi karyawan).
- **Kalender Cuti & Hari Libur**: tampilan bulanan cuti/izin/sakit karyawan + hari libur; tambah/hapus hari libur (endpoint /api/attendance/holidays).

## WA Massal, Delivery Report & Balasan Otomatis (Paket S)

- Tab **Kirim Massal & Laporan** di WhatsApp Center: kirim massal berdasarkan filter order (status, pembayaran, lewat deadline, belum lunas, siap diambil) memakai template 2 gaya/kustom/pesan kustom, bisa **dijadwalkan** (maks 200 target/batch).
- **Laporan Pengiriman**: total/terkirim/pending/terjadwal/gagal, success rate, rincian per template & sumber, daftar kegagalan.
- **Balasan otomatis** untuk pesan masuk (teks variabel atau template) dan **pilih template di live chat** yang langsung mengisi kotak balasan.

## Keamanan Peran Produksi (Desainer & Operator)

- Response API untuk desainer/operator/finishing tidak memuat token publik (pproval_token, customer_token, 
ota_token, erify_token), data kontak pelanggan, maupun field keuangan (total, dibayar, sisa, pembayaran, harga item).
- /api/orders/scan menolak (403) pemindaian QR ACC/verifikasi/portal pelanggan/nota-token untuk non-admin/owner; scan nomor nota & URL order tetap berjalan dengan data tersanitasi.
- GET /api/customers dan /api/customers/:id hanya untuk admin/owner/super admin.
- Diuji oleh 
pm test (role-sanitize), 
pm run test:e2e, dan scripts/check-designer-operator-roles.mjs (API + UI desainer/operator di desktop/tablet/mobile).

### Matriks Field per Role (Paket T)

| Field | Admin/Owner/Super Admin | Desainer | Operator Cetak | Finishing/Advertising |
|---|---|---|---|---|
| Finance (	otal, paid, payment_status, payments, dll) | ✅ | ❌ | ❌ | ❌ |
| Token publik (pproval_token, customer_token, 
ota_token, erify_token) | ✅ | ❌ | ❌ | ❌ |
| Kontak pelanggan (phone, email, ddress, category) | ✅ | ❌ | ❌ | ❌ |
| design_brief, evisions | ✅ | ✅ | ❌ | ❌ |
| ttachments | ✅ | ✅ | ✅ | ❌ (finishing) |
| Timeline | semua | semua | hanya cetak | hanya inishing |

Aturan terpusat di server/role-policy.js; dipakai oleh sanitizeForRole (detail/antrean) dan stripFinance (daftar order/pickup).

### Pembatasan Endpoint Bersama (Paket U)

- GET /api/users dan GET /api/settings hanya admin/owner/super admin (data gaji, token gateway WA, bank).
- GET /api/products dan /api/finishings (harga/HPP) hanya admin/owner/super admin.
- GET /api/materials, /api/offcuts, /api/material-movements hanya admin/owner/operator cetak.
- POST /api/upload hanya admin/owner/super admin.
- Surat Jalan Advertising memakai GET /api/public/settings (identitas perusahaan saja).

## Update Stok Bahan untuk Operator (Paket V)

- **Stok Bahan** (/stock): operator dan owner kini melihat tombol **Restock** (tambah panjang roll, dengan catatan). Tombol **Tambah Bahan** (master) tetap admin/owner/super admin.
- **Operator Cetak → tab Proses Print → Koreksi Stok**: tersedia pilihan roll **aktif maupun HABIS**, field **Catatan koreksi**, validasi angka ≥ 0 (tidak bisa mengosongkan/menghapus stok tanpa sengaja), serta pilihan **bahan roll asal** untuk offcut baru.
- Riwayat pergerakan bahan mencatat arah koreksi (lama → baru (+/− selisih)) dan catatan; edit offcut juga tercatat. Harga bahan (price_per_m) tidak dikirim ke operator.

## Sketsa Rekomendasi Penataan Cetak (Paket W)

- Di **Operator Cetak → Fase 2 (Pilih & Grup)**, setelah memilih item tampil sketsa SVG **rekomendasi penataan** di roll: pilih **bahan roll**, **gap potong (cm, 0–10, diatur operator)**, **mode** (Padat / Urut Order / Rotasi) dan izin **rotasi 90°**. Ringkasan menampilkan panjang terpakai, luas kotor/netto, waste, dan efisiensi.
- Saat grup dibuat, layout penataan disimpan (print_groups.layout_json).
- Saat operator menekan **Selesai Print**, popup menampilkan **snapshot sketsa penataan yang dipilih** di bagian paling bawah dan **Panjang terpakai** otomatis terisi dari layout. Snapshot juga disimpan di print_runs.layout_json untuk audit efisiensi.
- Engine murni src/lib/printLayout.ts (deterministik, tanpa dependensi) + komponen src/components/PrintLayoutPreview.tsx; divalidasi server (item, qty, overlap, lebar roll, gap).

## Seeder Data Dummy

Tersedia skrip untuk mengisi database dengan data dummy (pelanggan, order + item + pembayaran + timeline, riwayat pesan WhatsApp, dan absensi sesi lampau) tanpa menyentuh data asli.

`ash
# isi default (30 order, rentang 30 hari, absensi 14 hari ke belakang)
npm run db:seed:dummy

# kustom (termasuk 10 item untuk setiap order)
npm run db:seed:dummy -- --orders 10 --items-per-order 10 --days 30 --attendance-days 0

# tambah tanpa menghapus dummy lama
npm run db:seed:dummy -- --append --orders 10

# hapus semua data dummy saja
npm run db:seed:dummy -- --clean-only
`

- Opsi --items-per-order N memaksa setiap order berisi tepat N item (1–30); tanpa opsi ini jumlah item acak 1–4.
- Data dummy ditandai: pelanggan kode DMY-CUST-*, order 
o_nota berawalan DMY-, WA atch_id DMY-SEED-*, absensi dengan catatan [DUMMY].
- Default menjalankan pembersihan data dummy lama lalu membuat ulang sesuai jumlah (--append untuk menambah).
- Aman: ditolak saat NODE_ENV=production kecuali --force; data asli tidak dihapus.
