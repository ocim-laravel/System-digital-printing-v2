// E2E: alur order penuh pada API Reffo Digital Printing.
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
let pass = 0, fail = 0;
const log = (ok, label, extra = '') => {
  console.log(`${ok ? '[OK]  ' : '[FAIL]'} ${label}${extra ? ' :: ' + extra : ''}`);
  ok ? pass++ : fail++;
};
const expect = (cond, label, extra) => log(!!cond, label, extra);

async function req(path, { token, method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, text, ct: res.headers.get('content-type') || '' };
}

async function login(email, password) {
  const r = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} gagal: ${r.status} ${r.text.slice(0, 200)}`);
  return r.data.token;
}

const blob = (bytes, type, name, field = 'file') => {
  const form = new FormData();
  form.append(field, new Blob([bytes], { type }), name);
  return form;
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  try {
    // 0. Login semua role
    const admin = await login('admin@reffo.id', 'admin123');
    const designer = await login('designer@reffo.id', 'designer123');
    const operator = await login('operator@reffo.id', 'operator123');
    const finishing = await login('finishing@reffo.id', 'finishing123');
    expect(true, '0. Login 4 role (admin, desainer, operator, finishing)');

    // 1. Data referensi
    const products = (await req('/api/products', { token: admin })).data.products;
    const customers = (await req('/api/customers', { token: admin })).data.customers;
    const finishings = (await req('/api/finishings', { token: admin })).data.finishings;
    const product = products.find((p) => p.category === 'meteran') || products[0];
    const customer = customers[0];
    const finishingRef = finishings[0];
    expect(product && customer, '1. Referensi produk/pelanggan tersedia', `produk=${product?.name}, pelanggan=${customer?.name}`);

    // 2. Admin buat order + DP
    const created = await req('/api/orders', {
      token: admin, method: 'POST',
      body: {
        customer_id: customer.id,
        priority: 'normal',
        notes: 'E2E test otomatis',
        items: [{ product_id: product.id, width_m: 1, height_m: 2, qty: 1, finishing_id: finishingRef?.id || null }],
        dp_amount: 25000, dp_method: 'Transfer', send_wa: false,
      },
    });
    expect(created.status === 201, '2. Admin membuat order', `status=${created.status} ${created.status !== 201 ? created.text.slice(0, 160) : ''}`);
    const order = created.data.order;
    const orderId = order.id;
    const itemId = order.items[0].id;
    expect(order.status === 'baru' && order.design_status === 'belum', '2b. Status awal order baru / desain belum', `${order.status}/${order.design_status}`);
    expect(order.payment_status === 'dp' && Number(order.paid) === 25000, '2c. DP tercatat', `${order.payment_status} / paid=${order.paid}`);
    console.log(`       no_nota=${order.no_nota} total=${order.total} approval_token=${order.approval_token ? 'ada' : 'TIDAK ADA'}`);

    // 3. Desainer terima order
    const acc = await req(`/api/orders/${orderId}/design/accept`, { token: designer, method: 'POST', body: {} });
    expect(acc.status === 200, '3. Desainer menerima order', `status=${acc.status}`);

    // 3b. Negatif: TIF sebelum ACC harus ditolak
    const early = await req(`/api/orders/${orderId}/design/ready`, {
      token: designer, method: 'POST', form: (() => { const f = blob(PNG, 'image/png', 'cetak.png'); f.append('item_id', String(itemId)); return f; })(),
    });
    expect(early.status === 400, '3b. Validasi: TIF ditolak sebelum ACC', `status=${early.status}`);

    // 4. Desainer unggah preview
    const preview = await req(`/api/orders/${orderId}/design/preview`, {
      token: designer, method: 'POST', form: (() => { const f = blob(PNG, 'image/png', 'preview-v1.png'); f.append('note', 'Preview E2E'); return f; })(),
    });
    expect(preview.status === 200, '4. Desainer unggah preview', `status=${preview.status}`);
    expect(preview.data?.order?.design_status === 'menunggu_acc', '4b. Status desain menunggu ACC', preview.data?.order?.design_status);

    // 5. Pelanggan ACC lewat link publik
    const approvalToken = order.approval_token;
    const pubOrder = await req(`/api/public/order/${approvalToken}`);
    expect(pubOrder.status === 200, '5. Halaman publik pelanggan terbuka', `status=${pubOrder.status}`);
    const publicApprove = await req(`/api/public/order/${approvalToken}/approve`, { method: 'POST', body: { name: customer.name } });
    expect(publicApprove.status === 200, '5b. Pelanggan menyetujui desain', `status=${publicApprove.status}`);

    // 6. Desainer unggah TIF
    const ready = await req(`/api/orders/${orderId}/design/ready`, {
      token: designer, method: 'POST', form: (() => { const f = blob(PNG, 'image/tiff', 'cetak.tif'); f.append('item_id', String(itemId)); return f; })(),
    });
    expect(ready.status === 200, '6. Desainer unggah file TIF', `status=${ready.status}`);
    const readyItem = ready.data?.order?.items?.find((i) => i.id === itemId);
    expect(readyItem?.status === 'siap_cetak', '6b. Item siap cetak', readyItem?.status);

    // 7. Operator terima order + download file
    const opAccept = await req('/api/operator/accept', { token: operator, method: 'POST', body: { order_id: orderId } });
    expect(opAccept.status === 200, '7. Operator menerima order', `status=${opAccept.status}`);

    const available = (await req('/api/operator/available', { token: operator })).data;
    const availItem = available.items.find((i) => i.order_id === orderId);
    expect(!!availItem, '7b. Item muncul di antrean bahan', availItem ? `gross=${availItem.gross_width_m}x${availItem.gross_height_m}m` : 'tidak muncul');

    const dl = await fetch(`${BASE}/api/orders/${orderId}/items/${itemId}/file`, { headers: { Authorization: `Bearer ${operator}` } });
    expect(dl.status === 200, '7c. Operator unduh file TIF', `status=${dl.status} bytes=${(await dl.arrayBuffer()).byteLength}`);

    // 8. Operator buat grup & proses cetak
    const material = (available.materials || []).find((m) => Number(m.width_m) >= Number(availItem.gross_width_m) && Number(m.remaining_length_m) > 1);
    expect(!!material, '8. Bahan roll yang cukup tersedia', material ? `${material.code} ${material.width_m}m sisa ${material.remaining_length_m}m` : 'tidak ada bahan');

    const groupLayout = {
      version: 1, mode: 'padat', material_width_m: Number(material.width_m), gap_m: 0.01, allow_rotate: true,
      placements: [{ item_id: itemId, copy: 1, x: 0, y: 0, w: Number(availItem.gross_width_m), h: Number(availItem.gross_height_m), rotated: false, name: availItem.name || 'Item', color_index: 0 }],
      warnings: [],
    };
    const badLayoutRes = await req('/api/operator/groups', {
      token: operator, method: 'POST',
      body: { name: 'Layout Salah', material_id: material.id, items: [{ id: itemId, qty: 1 }], layout: { ...groupLayout, placements: [{ ...groupLayout.placements[0], w: 99 }] } },
    });
    expect(badLayoutRes.status === 400, '8a. Layout penataan tidak valid ditolak (400)', `status=${badLayoutRes.status}`);
    const group = await req('/api/operator/groups', {
      token: operator, method: 'POST',
      body: { name: `E2E ${Date.now()}`, material_id: material.id, items: [{ id: itemId, qty: 1 }], layout: groupLayout },
    });
    expect(group.status === 201, '8b. Operator membuat grup cetak', `status=${group.status}`);
    expect(Boolean(group.data?.group?.layout?.placements?.length) && Number(group.data?.group?.layout?.gap_m) === 0.01 && Number(group.data?.group?.layout?.used_length_m) > 0,
      '8b2. Layout penataan tersimpan di grup', `panjang=${group.data?.group?.layout?.used_length_m}m`);
    const groupId = group.data.group.id;

    const start = await req(`/api/operator/groups/${groupId}/start`, { token: operator, method: 'POST', body: {} });
    expect(start.status === 200, '8c. Proses print dimulai', `status=${start.status}`);

    const usedLength = Math.min(Number(material.remaining_length_m) - 0.1, 2.2);
    const usedWidth = Math.min(Number(material.width_m), Number(availItem.gross_width_m) + 0.05);
    const done = await req(`/api/operator/groups/${groupId}/complete`, {
      token: operator, method: 'POST',
      body: { material_id: material.id, source: 'roll', used_length_m: usedLength, used_width_m: usedWidth },
    });
    expect(done.status === 200, '8d. Cetak selesai & stok terpotong', `status=${done.status}${done.status !== 200 ? ' ' + done.text.slice(0, 160) : ''}`);
    if (done.status === 200) console.log(`       efisiensi=${done.data.run.efficiency}% waste=${done.data.run.wasteM2}m2`);
    if (done.status === 200) {
      const runRow = (done.data?.group?.runs || [])[0] || {};
      expect(Boolean(runRow.layout_json), '8d2. Snapshot penataan tersimpan di print run', runRow.layout_json ? 'ada' : 'tidak ada');
    }

    // 9. Finishing
    const orderAfterPrint = (await req(`/api/orders/${orderId}`, { token: admin })).data.order;
    expect(orderAfterPrint.status === 'antrean_finishing', '9. Order masuk antrean finishing', orderAfterPrint.status);

    const finAccept = await req('/api/finishing/accept', { token: finishing, method: 'POST', body: { order_id: orderId } });
    expect(finAccept.status === 200, '9b. Finishing menerima order', `status=${finAccept.status}`);

    const finDetail = await req(`/api/finishing/orders/${orderId}`, { token: finishing });
    const finItem = finDetail.data.order.items[0];
    expect(!!finItem && finItem.price === undefined && finItem.subtotal === undefined, '9c. Finishing tidak melihat harga', finItem ? 'data harga disembunyikan' : 'item kosong');

    const noCheck = await req('/api/finishing/complete', {
      token: finishing, method: 'POST', form: (() => { const f = blob(PNG, 'image/png', 'packing.png', 'photo'); f.append('order_id', String(orderId)); return f; })(),
    });
    expect(noCheck.status === 400, '9d. Validasi: complete ditolak sebelum checklist', `status=${noCheck.status}`);

    const check = await req('/api/finishing/check', {
      token: finishing, method: 'POST',
      body: { order_id: orderId, items: [{ item_id: finItem.id, qty_checked: finItem.qty, checked: true }] },
    });
    expect(check.status === 200 && check.data.all_match === true, '9e. Checklist item & qty cocok', `all_match=${check.data?.all_match}`);

    const finDone = await req('/api/finishing/complete', {
      token: finishing, method: 'POST',
      form: (() => { const f = blob(PNG, 'image/png', 'packing.png', 'photo'); f.append('order_id', String(orderId)); f.append('note', 'Packing E2E'); return f; })(),
    });
    expect(finDone.status === 200, '9f. Finishing & packing selesai', `status=${finDone.status}${finDone.status !== 200 ? ' ' + finDone.text.slice(0, 160) : ''}`);

    // 10. Pembayaran pelunasan
    const detail = (await req(`/api/orders/${orderId}`, { token: admin })).data.order;
    expect(detail.status === 'siap_diambil', '10. Order siap diambil', detail.status);
    const remaining = Number(detail.total) - Number(detail.paid);
    const pay = await req(`/api/orders/${orderId}/payments`, { token: admin, method: 'POST', body: { amount: remaining, method: 'Tunai', note: 'Pelunasan E2E' } });
    expect(pay.status === 201 && pay.data.order.payment_status === 'lunas', '10b. Pelunasan -> lunas', `status=${pay.status} / ${pay.data?.order?.payment_status}`);

    // 11. Nota PDF
    const pdf = await fetch(`${BASE}/api/orders/${orderId}/nota.pdf`, { headers: { Authorization: `Bearer ${admin}` } });
    const pdfBuf = Buffer.from(await pdf.arrayBuffer());
    expect(pdf.status === 200 && pdfBuf.slice(0, 4).toString() === '%PDF', '11. Nota PDF terunduh', `status=${pdf.status} ${pdfBuf.length} bytes`);

    // 12. Serah terima
    const pickup = await req(`/api/orders/${orderId}/pickup`, {
      token: admin, method: 'POST',
      form: (() => { const f = blob(PNG, 'image/png', 'pickup.png', 'photo'); f.append('pickup_name', 'Pelanggan E2E'); f.append('note', 'Diambil langsung'); return f; })(),
    });
    expect(pickup.status === 200, '12. Serah terima + foto bukti', `status=${pickup.status}`);

    const finalOrder = (await req(`/api/orders/${orderId}`, { token: admin })).data.order;
    expect(finalOrder.status === 'selesai', '12b. Status akhir selesai', finalOrder.status);
    expect(Array.isArray(finalOrder.timeline) && finalOrder.timeline.length >= 8, '12c. Timeline lengkap', `${finalOrder.timeline?.length} entri`);

    // 13. Portal pelanggan & laporan
    const portal = await req(`/api/public/customer/${customer.access_token}`);
    expect(portal.status === 200, '13. Portal pelanggan terbuka', `status=${portal.status}`);
    const found = (portal.data?.orders || []).some((o) => o.id === orderId);
    expect(found, '13b. Order tampil di portal pelanggan');

    const report = await req('/api/reports/summary', { token: await login('owner@reffo.id', 'owner123') });
    expect(report.status === 200, '13c. Laporan owner terbuka', `status=${report.status}`);

    // 14. Absensi berbasis lokasi + state machine + izin/sakit/cuti + divisi (paket N)
    const owner = await login('owner@reffo.id', 'owner123');
    const advertising = await login('advertising@reffo.id', 'advertising123');
    const addDays = (iso, n) => {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const setOffice = await req('/api/attendance/location-settings', {
      token: owner, method: 'PUT',
      body: { lat: -7.9666, lng: 112.6326, radius_m: 150, label: 'Kantor E2E', accuracy_max_m: 100 },
    });
    expect(setOffice.status === 200, '14. Owner menyimpan lokasi & radius kantor', `status=${setOffice.status}`);

    const adminRead = await req('/api/attendance/location-settings', { token: admin });
    expect(adminRead.status === 403, '14b. Admin ditolak membaca pengaturan lokasi (403)', `status=${adminRead.status}`);

    const outFirst = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'out', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(outFirst.status === 409 && outFirst.data?.state === 'belum_masuk', '14c. Clock Out sebelum Clock In ditolak (409)', `status=${outFirst.status}`);

    const insideClock = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'in', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(insideClock.status === 200 && insideClock.data?.location_status === 'dalam_radius' && insideClock.data?.state === 'sedang_bekerja' && Boolean(insideClock.data?.record?.check_in),
      '14d. Clock In dalam radius tanpa keterangan & foto', `status=${insideClock.status} / ${insideClock.data?.state}`);

    const secondIn = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'in', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(secondIn.status === 409 && secondIn.data?.state === 'sedang_bekerja', '14e. Clock In kedua ditolak (409)', `status=${secondIn.status}`);

    // Designer sudah punya Clock In dari seed → uji Clock Out luar radius & bukti.
    const outsideNoProof = await req('/api/attendance/clock', { token: designer, method: 'POST', body: { type: 'out', lat: -7.95, lng: 112.65, accuracy: 10 } });
    expect(outsideNoProof.status === 400, '14f. Luar radius tanpa bukti ditolak (400)', `status=${outsideNoProof.status}`);

    const outsideProof = await req('/api/attendance/clock', {
      token: designer, method: 'POST',
      form: (() => {
        const form = new FormData();
        form.append('type', 'out');
        form.append('lat', '-7.95');
        form.append('lng', '112.65');
        form.append('accuracy', '10');
        form.append('note', 'Kunjungan klien di luar kantor');
        form.append('photo', new Blob([PNG], { type: 'image/png' }), 'lokasi.png');
        return form;
      })(),
    });
    expect(outsideProof.status === 200 && outsideProof.data?.location_status === 'luar_radius', '14g. Clock Out luar radius dengan keterangan + foto diterima', `status=${outsideProof.status} / ${outsideProof.data?.location_status}`);
    const photoUrl = outsideProof.data?.photo_url || '';
    expect(/^\/uploads\/attendance\//.test(photoUrl), '14h. Foto absensi tersimpan di folder privat', photoUrl);

    const photoNoAuth = await fetch(`${BASE}${photoUrl}`);
    expect(photoNoAuth.status === 401, '14i. Foto absensi tanpa login ditolak (401)', `status=${photoNoAuth.status}`);

    const photoWithAuth = await fetch(`${BASE}${photoUrl}`, { headers: { Authorization: `Bearer ${admin}` } });
    expect(photoWithAuth.status === 200, '14j. Foto absensi dapat diakses admin', `status=${photoWithAuth.status}`);

    const insideOut = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'out', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(insideOut.status === 200 && insideOut.data?.state === 'sudah_pulang' && Boolean(insideOut.data?.record?.check_out),
      '14k. Clock Out setelah Clock In berhasil (tanpa form)', `status=${insideOut.status}`);

    const outAgain = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'out', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(outAgain.status === 409 && outAgain.data?.state === 'sudah_pulang', '14l. Clock Out kedua ditolak (409)', `status=${outAgain.status}`);

    const ownerClock = await req('/api/attendance/clock', { token: owner, method: 'POST', body: { type: 'in', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(ownerClock.status === 403, '14m. Owner tidak boleh clock in (403)', `status=${ownerClock.status}`);

    const noGpsNoProof = await req('/api/attendance/clock', { token: finishing, method: 'POST', body: { type: 'out' } });
    expect(noGpsNoProof.status === 400, '14n. Tanpa GPS & tanpa bukti ditolak (400)', `status=${noGpsNoProof.status}`);

    const noGpsWithProof = await req('/api/attendance/clock', {
      token: finishing, method: 'POST',
      form: (() => {
        const form = new FormData();
        form.append('type', 'out');
        form.append('note', 'GPS tidak aktif di perangkat ini');
        form.append('photo', new Blob([PNG], { type: 'image/png' }), 'lokasi.png');
        return form;
      })(),
    });
    expect(noGpsWithProof.status === 200 && noGpsWithProof.data?.location_status === 'tidak_diketahui', '14o. Tanpa GPS dengan keterangan + foto diterima', `status=${noGpsWithProof.status} / ${noGpsWithProof.data?.location_status}`);

    const myAttendance = await req('/api/attendance/me', { token: advertising });
    expect(myAttendance.status === 200 && Boolean(myAttendance.data?.today) && Array.isArray(myAttendance.data?.recent) && myAttendance.data?.phase?.state === 'sudah_pulang',
      '14p. Ringkasan absensi pribadi + riwayat 7 hari tersedia', `status=${myAttendance.status} phase=${myAttendance.data?.phase?.state}`);

    const today = insideClock.data.date;
    const tomorrow = addDays(today, 1);
    const dayAfter = addDays(today, 2);

    const sickNoProof = await req('/api/attendance/leave', {
      token: designer, method: 'POST',
      body: { type: 'sakit', date_start: tomorrow, date_end: dayAfter, note: 'Demam tinggi' },
    });
    expect(sickNoProof.status === 400 && sickNoProof.data?.code === 'proof_required', '14q. Sakit tanpa lampiran ditolak (400)', `status=${sickNoProof.status}`);

    const sickProof = await req('/api/attendance/leave', {
      token: designer, method: 'POST',
      form: (() => {
        const form = new FormData();
        form.append('type', 'sakit');
        form.append('date_start', tomorrow);
        form.append('date_end', dayAfter);
        form.append('note', 'Demam tinggi, istirahat');
        form.append('photo', new Blob([PNG], { type: 'image/png' }), 'surat-dokter.png');
        return form;
      })(),
    });
    expect(sickProof.status === 201 && sickProof.data?.dates?.length === 2 && sickProof.data?.records?.[0]?.status === 'sakit' && Boolean(sickProof.data?.records?.[0]?.leave_proof_url),
      '14r. Sakit multi-hari dengan lampiran tersimpan', `status=${sickProof.status} dates=${sickProof.data?.dates?.length}`);

    const leaveProofNoAuth = await fetch(`${BASE}${sickProof.data?.records?.[0]?.leave_proof_url || ''}`);
    expect(leaveProofNoAuth.status === 401, '14s. Lampiran sakit privat (401 tanpa login)', `status=${leaveProofNoAuth.status}`);

    const conflictLeave = await req('/api/attendance/leave', {
      token: designer, method: 'POST',
      body: { type: 'izin', date_start: today, date_end: today, note: 'Keperluan keluarga' },
    });
    expect(conflictLeave.status === 409, '14t. Penandaan pada tanggal yang sudah ada jam absen ditolak (409)', `status=${conflictLeave.status}`);

    const cutiLeave = await req('/api/attendance/leave', {
      token: advertising, method: 'POST',
      body: { type: 'cuti', date_start: tomorrow, date_end: tomorrow, note: 'Cuti tahunan' },
    });
    expect(cutiLeave.status === 201 && cutiLeave.data?.records?.[0]?.status === 'cuti', '14u. Cuti langsung tersimpan (tanpa persetujuan)', `status=${cutiLeave.status}`);

    const futureSick = sickProof.data?.records?.find((row) => String(row.date).slice(0, 10) === dayAfter);
    const cancelLeave = await req(`/api/attendance/leave/${futureSick?.id}`, { token: designer, method: 'DELETE' });
    expect(cancelLeave.status === 200, '14v. Staf dapat membatalkan penandaan hari mendatang', `status=${cancelLeave.status}`);

    const adminDivision = await req('/api/attendance/division?role=desainer', { token: admin });
    expect(adminDivision.status === 200 && adminDivision.data?.role === 'desainer' && Array.isArray(adminDivision.data?.users) && Boolean(adminDivision.data?.summary),
      '14w. Panel kehadiran divisi dapat dibaca admin', `status=${adminDivision.status} users=${adminDivision.data?.users?.length}`);

    const designerDivision = await req('/api/attendance/division', { token: designer });
    expect(designerDivision.status === 200 && designerDivision.data?.role === 'desainer', '14x. Staf hanya melihat kehadiran divisinya sendiri', `role=${designerDivision.data?.role}`);

    const advertisingDivision = await req('/api/attendance/division?role=admin', { token: advertising });
    expect(advertisingDivision.status === 200 && advertisingDivision.data?.role === 'advertising', '14y. Staf tidak dapat membaca divisi lain lewat query role', `role=${advertisingDivision.data?.role}`);

    // 14z. Sesi kerja kedua (Mulai Sesi Baru), pengaturan payroll owner/super_admin, pratinjau
    const inAfterDone = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'in', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(inAfterDone.status === 409 && /Mulai Sesi Baru/i.test(inAfterDone.data?.error || ''),
      '14z. Clock In ulang diarahkan ke Mulai Sesi Baru (409)', `status=${inAfterDone.status}`);

    const secondSession = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'new', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(secondSession.status === 200 && secondSession.data?.type === 'new' && secondSession.data?.state === 'sedang_bekerja' && secondSession.data?.session?.id !== insideClock.data?.session?.id,
      '14aa. Mulai Sesi Baru membuka sesi ke-2', `status=${secondSession.status}`);

    const closeSecond = await req('/api/attendance/clock', { token: advertising, method: 'POST', body: { type: 'out', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
    expect(closeSecond.status === 200 && closeSecond.data?.phase?.canNewSession === true, '14ab. Clock Out sesi ke-2 berhasil', `status=${closeSecond.status}`);

    const meMulti = await req('/api/attendance/me', { token: advertising });
    expect((meMulti.data?.today_sessions || []).length >= 2 && Number(meMulti.data?.today?.session_count || 0) >= 2 && Number(meMulti.data?.today?.meal_count || 0) >= 2,
      '14ac. Rekap mencatat 2 sesi & 2 uang makan', `sesi=${meMulti.data?.today?.session_count} makan=${meMulti.data?.today?.meal_count}`);

    const earliestLeave = meMulti.data?.earliest_leave_date || '';
    expect(earliestLeave === tomorrow, '14ad. Izin paling cepat mulai besok setelah ada sesi hari ini', earliestLeave);

    const superAdmin = await login('superadmin@reffo.id', 'admin123');
    const payOwnerRead = await req('/api/attendance/payroll-settings', { token: owner });
    const payAdminRead = await req('/api/attendance/payroll-settings', { token: admin });
    const paySuperRead = await req('/api/attendance/payroll-settings', { token: superAdmin });
    expect(payOwnerRead.status === 200 && payAdminRead.status === 403 && paySuperRead.status === 200,
      '14ae. Pengaturan payroll hanya owner & super admin (admin 403)', `owner=${payOwnerRead.status} admin=${payAdminRead.status} super=${paySuperRead.status}`);

    const payUpdate = await req('/api/attendance/payroll-settings', {
      token: owner, method: 'PUT',
      body: { pay_mode: 'overtime', normal_hours: 8, meal_threshold_hours: 10, hourly_rate: 20000, overtime_rate: 30000, meal_allowance: 15000, meal_per_checkin: true, meal_bonus_enabled: true },
    });
    expect(payUpdate.status === 200 && payUpdate.data?.pay?.pay_mode === 'overtime' && payUpdate.data?.pay?.meal_allowance === 15000,
      '14af. Owner mengubah mode lembur & nominal', `mode=${payUpdate.data?.pay?.pay_mode}`);

    const payAdminWrite = await req('/api/attendance/payroll-settings', { token: admin, method: 'PUT', body: { pay_mode: 'sessions' } });
    expect(payAdminWrite.status === 403, '14ag. Admin ditolak mengubah pengaturan payroll (403)', `status=${payAdminWrite.status}`);

    const payPreview = await req(`/api/attendance/payroll-preview?period=${today.slice(0, 7)}&user_id=${insideClock.data?.record?.user_id || 7}`, { token: admin });
    expect(payPreview.status === 200 && payPreview.data?.pay_mode === 'overtime' && payPreview.data?.meal_count >= 2 && Number(payPreview.data?.suggested_allowance || 0) >= 30000,
      '14ah. Pratinjau payroll menghitung uang makan & saran tunjangan', `makan=${payPreview.data?.meal_count} saran=${payPreview.data?.suggested_allowance}`);

    const payRestore = await req('/api/attendance/payroll-settings', {
      token: superAdmin, method: 'PUT',
      body: { pay_mode: 'sessions', normal_hours: 8, meal_threshold_hours: 10, hourly_rate: '', overtime_rate: '', meal_allowance: '', meal_per_checkin: true, meal_bonus_enabled: true },
    });
    expect(payRestore.status === 200 && payRestore.data?.pay?.pay_mode === 'sessions' && payRestore.data?.pay?.meal_allowance === null,
      '14ai. Super admin mengembalikan pengaturan payroll', `mode=${payRestore.data?.pay?.pay_mode}`);

    // 15. Laporan per pelanggan (paket J)
    const allReport = await req('/api/reports/summary?from=2000-01-01&to=2100-12-31', { token: owner });
    const custReport = await req(`/api/reports/summary?from=2000-01-01&to=2100-12-31&customer_id=${customer.id}`, { token: owner });
    expect(allReport.status === 200, '15. Laporan semua pelanggan terbuka', `status=${allReport.status}`);
    expect(custReport.status === 200 && custReport.data.filter?.active === true, '15b. Filter pelanggan aktif', `label=${custReport.data?.filter?.label}`);
    expect(
      Number(custReport.data.stats.orders) < Number(allReport.data.stats.orders),
      '15c. Jumlah order terfilter lebih kecil dari keseluruhan',
      `${custReport.data.stats.orders} < ${allReport.data.stats.orders}`,
    );
    const detailSum = (custReport.data.orders_detail || []).reduce((sum, row) => sum + Number(row.total || 0), 0);
    expect(
      Math.abs(detailSum - Number(custReport.data.profit_loss.sales)) < 1,
      '15d. Total omzet = penjumlahan detail order',
      `${detailSum} vs ${custReport.data.profit_loss.sales}`,
    );
    const payrollSame = Math.abs(Number(custReport.data.profit_loss.payroll_paid) - Number(allReport.data.profit_loss.payroll_paid)) < 1;
    expect(payrollSame, '15e. Payroll tetap global (tidak ikut filter)');

    const badCustomer = await req('/api/reports/summary?from=2026-01-01&to=2026-12-31&customer_id=999999', { token: owner });
    expect(badCustomer.status === 400, '15f. customer_id tidak valid ditolak (400)', `status=${badCustomer.status}`);

    const searchReport = await req(`/api/reports/summary?from=2000-01-01&to=2100-12-31&q=${encodeURIComponent(String(customer.name).slice(0, 6))}`, { token: owner });
    expect(searchReport.status === 200 && searchReport.data.filter?.active === true, '15g. Pencarian nama/instansi berfungsi', `query=${searchReport.data?.filter?.query}`);

    const csvReport = await fetch(`${BASE}/api/reports/export.csv?from=2000-01-01&to=2100-12-31&customer_id=${customer.id}`, {
      headers: { Authorization: `Bearer ${owner}` },
    });
    const csvText = await csvReport.text();
    expect(csvReport.status === 200 && /Filter Pelanggan/.test(csvText), '15h. CSV memuat label filter pelanggan');
    const disposition = csvReport.headers.get('content-disposition') || '';
    expect(
      disposition.includes('laporan-') && !disposition.includes('laporan-laba-rugi-'),
      '15i. Nama file ekspor memakai label pelanggan',
      disposition,
    );

    const designerToken = await login('designer@reffo.id', 'designer123');
    const designerReport = await req('/api/reports/summary?from=2026-01-01&to=2026-12-31', { token: designerToken });
    expect(designerReport.status === 403, '15j. Desainer tidak boleh mengakses laporan (403)', `status=${designerReport.status}`);

    // 16. Daftar transaksi per pelanggan + item (paket K)
    const grouped = await req('/api/reports/summary?from=2000-01-01&to=2100-12-31', { token: owner });
    const transactions = grouped.data.transactions || [];
    expect(transactions.length > 0, '16. Transaksi dikelompokkan per pelanggan', `${transactions.length} pelanggan`);
    expect(
      transactions.every((group) => group.orders.every((order) => Array.isArray(order.items))),
      '16b. Setiap order memiliki daftar item',
    );
    const sumOrders = transactions.reduce((sum, group) => sum + group.orders.reduce((s, order) => s + Number(order.total), 0), 0);
    const sumGroups = transactions.reduce((sum, group) => sum + Number(group.totals.total), 0);
    expect(Math.abs(sumOrders - sumGroups) < 1, '16c. Subtotal pelanggan = jumlah order', `${sumGroups} vs ${sumOrders}`);
    expect(
      Math.abs(sumGroups - Number(grouped.data.profit_loss.sales)) < 1,
      '16d. Total transaksi = omzet laporan',
      `${sumGroups} vs ${grouped.data.profit_loss.sales}`,
    );
    const companies = transactions.map((group) => `${group.company}|${group.name}`);
    const sortedOk = companies.every((value, index) => index === 0 || companies[index - 1].localeCompare(value, 'id') <= 0);
    expect(sortedOk, '16e. Urutan pelanggan deterministik (instansi → nama)');

    const csvK = await fetch(`${BASE}/api/reports/export.csv?from=2000-01-01&to=2100-12-31`, {
      headers: { Authorization: `Bearer ${owner}` },
    });
    const csvBody = await csvK.text();
    expect(csvBody.includes('LEVEL,Pelanggan / Instansi,No Nota'), '16f. CSV memuat header LEVEL');
    const csvRows = csvBody.split(/\r?\n/);
    expect(csvRows.filter((row) => row.startsWith('CUSTOMER,')).length === transactions.length, '16g. Jumlah baris CUSTOMER sesuai');
    expect(csvRows.some((row) => row.startsWith('ITEM,')), '16h. CSV memuat baris ITEM');
    expect(csvRows.some((row) => row.startsWith('GRAND TOTAL,')), '16i. CSV memuat GRAND TOTAL');

    const pdfK = await fetch(`${BASE}/api/reports/export.pdf?from=2000-01-01&to=2100-12-31`, {
      headers: { Authorization: `Bearer ${owner}` },
    });
    const pdfBytes = await pdfK.arrayBuffer();
    expect(pdfK.status === 200 && Buffer.from(pdfBytes).slice(0, 4).toString() === '%PDF', '16j. PDF transaksi per pelanggan terunduh', `${Buffer.from(pdfBytes).length} bytes`);

    // 17. Nota gabungan satu pelanggan (paket L)
    const allOrders = (await req('/api/orders?limit=100', { token: admin })).data.orders || [];
    const activeOrders = allOrders.filter((row) => row.status !== 'dibatalkan');
    const byCustomer = new Map();
    for (const row of activeOrders) {
      const list = byCustomer.get(Number(row.customer_id)) || [];
      list.push(row);
      byCustomer.set(Number(row.customer_id), list);
    }
    const groupPair = [...byCustomer.values()].find((list) => list.length >= 2);
    expect(Boolean(groupPair), '17. Ada pelanggan dengan minimal 2 nota aktif');
    const mixed = groupPair.find((o) => o.payment_status === 'lunas') || groupPair[0];
    const other = groupPair.find((o) => o.id !== mixed.id);
    const pairIds = `${mixed.id},${other.id}`;

    const combinedRes = await fetch(`${BASE}/api/orders/nota-gabungan.pdf?order_ids=${pairIds}`, {
      headers: { Authorization: `Bearer ${admin}` },
    });
    const combinedBuf = Buffer.from(await combinedRes.arrayBuffer());
    expect(combinedRes.status === 200 && combinedBuf.slice(0, 4).toString() === '%PDF', '17b. Nota gabungan satu pelanggan terunduh (PDF)', `${combinedBuf.length} bytes`);
    const combinedText = combinedBuf.toString('latin1');
    const pageCount = [...combinedText.matchAll(/\/Type\s*\/Page\b/g)].length;
    expect(pageCount >= 3, '17c. PDF berisi halaman ringkasan + nota masing-masing', `${pageCount} halaman`);

    const singleRes = await fetch(`${BASE}/api/orders/${mixed.id}/nota.pdf`, { headers: { Authorization: `Bearer ${admin}` } });
    const singleText = Buffer.from(await singleRes.arrayBuffer()).toString('latin1');
    const singlePages = [...singleText.matchAll(/\/Type\s*\/Page\b/g)].length;
    expect(singlePages === 1, '17d. Nota tunggal tidak lagi punya halaman kosong', `${singlePages} halaman`);

    const otherCustomer = activeOrders.find((row) => Number(row.customer_id) !== Number(groupPair[0].customer_id));
    if (otherCustomer) {
      const crossRes = await req(`/api/orders/nota-gabungan.pdf?order_ids=${groupPair[0].id},${otherCustomer.id}`, { token: admin });
      expect(crossRes.status === 400, '17e. Gabungan lintas pelanggan ditolak (400)', `status=${crossRes.status}`);
    } else {
      expect(true, '17e. Hanya tersedia satu pelanggan pada data uji (dilewati)');
    }

    const emptyRes = await req('/api/orders/nota-gabungan.pdf', { token: admin });
    expect(emptyRes.status === 400, '17f. Tanpa pilihan nota ditolak (400)', `status=${emptyRes.status}`);

    const designerCombined = await fetch(`${BASE}/api/orders/nota-gabungan.pdf?order_ids=${pairIds}`, {
      headers: { Authorization: `Bearer ${designerToken}` },
    });
    expect(designerCombined.status === 403, '17g. Desainer tidak boleh cetak nota gabungan (403)', `status=${designerCombined.status}`);

    const anonCombined = await fetch(`${BASE}/api/orders/nota-gabungan.pdf?order_ids=${pairIds}`);
    expect(anonCombined.status === 401, '17h. Tanpa login ditolak (401)', `status=${anonCombined.status}`);

    // 18. Template WhatsApp 2 gaya + CRUD admin (paket M)
    const tplList = await req('/api/wa/templates?include_inactive=1', { token: admin });
    expect(tplList.status === 200 && (tplList.data.templates || []).length >= 18 && (tplList.data.types || []).length === 9,
      '18a. Daftar template WhatsApp: 9 tipe × 2 gaya', `n=${tplList.data.templates?.length} warn=${Boolean(tplList.data.app_url_warning)}`);
    const sysTemplate = tplList.data.templates.find((t) => Number(t.is_system) === 1);

    const createdTpl = await req('/api/wa/templates', {
      token: admin, method: 'POST',
      body: { template_type: 'nota', style: 'santai', name: 'Template Uji E2E', body: 'Hai {nama}, nota *{no_nota}* versi uji. Total {total}, sisa {sisa}.' },
    });
    expect(createdTpl.status === 201 && createdTpl.data.id > 0, '18b. Admin membuat template baru', `id=${createdTpl.data?.id}`);
    const customTplId = createdTpl.data.id;

    const tplPreview = await req('/api/wa/templates/preview', {
      token: admin, method: 'POST', body: { body: 'Hai {nama}, sisa {sisa} di {perusahaan}. {link_nota}' },
    });
    expect(tplPreview.status === 200 && tplPreview.data.preview.includes('Nama Pelanggan') && !/\{[^}]+\}/.test(tplPreview.data.preview),
      '18c. Pratinjau template ter-render dari app_url settings');

    const updatedTpl = await req(`/api/wa/templates/${customTplId}`, {
      token: admin, method: 'PUT', body: { name: 'Template Uji E2E v2', body: 'Hai {nama}, nota {no_nota} versi uji 2.' },
    });
    expect(updatedTpl.status === 200 && updatedTpl.data.template?.name?.endsWith('v2'), '18d. Admin mengubah template kustom');

    const styleSantai = await req('/api/wa/template-settings', { token: admin, method: 'PUT', body: { default_style: 'santai' } });
    expect(styleSantai.status === 200 && styleSantai.data.default_style === 'santai', '18e. Admin memilih gaya default santai');

    const waDefault = await req(`/api/orders/${orderId}/send-wa`, { token: admin, method: 'POST', body: { template: 'nota', deliver: false, send_pdf: false } });
    expect(waDefault.status === 201 && /^Halo Kak /m.test(waDefault.data.message?.message || ''), '18f. Kirim WA memakai gaya default (santai)', String(waDefault.data.message?.message || '').split('\n')[0]);

    const waFormal = await req(`/api/orders/${orderId}/send-wa`, { token: admin, method: 'POST', body: { template: 'tagihan', style: 'formal', deliver: false, send_pdf: false } });
    expect(waFormal.status === 201 && /^Yth\. Bapak\/Ibu /m.test(waFormal.data.message?.message || ''), '18g. Kirim WA dengan pilihan gaya formal', String(waFormal.data.message?.message || '').split('\n')[0]);

    const waCustom = await req(`/api/orders/${orderId}/send-wa`, { token: admin, method: 'POST', body: { template: 'nota', template_id: customTplId, deliver: false, send_pdf: false } });
    expect(waCustom.status === 201 && /versi uji 2/.test(waCustom.data.message?.message || ''), '18h. Kirim WA memakai template kustom');

    const delSysTpl = await req(`/api/wa/templates/${sysTemplate.id}`, { token: admin, method: 'DELETE' });
    expect(delSysTpl.status === 400, '18i. Template bawaan tidak dapat dihapus (400)', `status=${delSysTpl.status}`);

    const delCustomTpl = await req(`/api/wa/templates/${customTplId}`, { token: admin, method: 'DELETE' });
    expect(delCustomTpl.status === 200, '18j. Template kustom dapat dihapus');

    const styleFormal = await req('/api/wa/template-settings', { token: admin, method: 'PUT', body: { default_style: 'formal' } });
    expect(styleFormal.status === 200 && styleFormal.data.default_style === 'formal', '18k. Gaya default dikembalikan ke formal');

    const designerTpl = await req('/api/wa/templates', { token: designerToken });
    const anonTpl = await req('/api/wa/templates');
    expect(designerTpl.status === 403 && anonTpl.status === 401, '18l. Kelola template hanya admin/owner (desainer 403, anonim 401)', `des=${designerTpl.status} anon=${anonTpl.status}`);

    // 19. Paket P: Pusat Kendali Admin + penugasan produksi
    const ccRes = await req('/api/admin/command-center', { token: admin });
    expect(ccRes.status === 200 && Boolean(ccRes.data.counts) && Array.isArray(ccRes.data.unpaid_orders),
      '19a. Pusat Kendali Admin terbuka (admin)', `unpaid=${ccRes.data?.counts?.unpaid} sesi=${ccRes.data?.counts?.open_sessions}`);
    const ccDesigner = await req('/api/admin/command-center', { token: designer });
    expect(ccDesigner.status === 403, '19b. Desainer ditolak membuka pusat kendali (403)', `status=${ccDesigner.status}`);
    const assignList = await req('/api/production/assignments', { token: admin });
    const designerStaff = (assignList.data?.staff || []).find((s) => s.role === 'desainer');
    const operatorStaff = (assignList.data?.staff || []).find((s) => s.role === 'operator_cetak');
    expect(assignList.status === 200 && Boolean(designerStaff) && Boolean(operatorStaff), '19c. Daftar penugasan & staf produksi tersedia');
    const assignSave = await req(`/api/orders/${orderId}/assignment`, {
      token: admin, method: 'PUT',
      body: { designer_id: designerStaff.id, operator_id: operatorStaff.id, priority: 'express', deadline: tomorrow },
    });
    expect(assignSave.status === 200 && assignSave.data.order?.priority === 'express' && assignSave.data.order?.designer_id === designerStaff.id,
      '19d. Admin menyimpan penugasan order', `priority=${assignSave.data?.order?.priority}`);
    const assignWrongRole = await req(`/api/orders/${orderId}/assignment`, { token: admin, method: 'PUT', body: { designer_id: operatorStaff.id } });
    expect(assignWrongRole.status === 400, '19e. Staf dengan role salah ditolak (400)', `status=${assignWrongRole.status}`);
    const assignDenied = await req(`/api/orders/${orderId}/assignment`, { token: designer, method: 'PUT', body: { priority: 'normal' } });
    expect(assignDenied.status === 403, '19f. Desainer tidak boleh mengubah penugasan (403)', `status=${assignDenied.status}`);

    // 20. Paket Q: Kasir & piutang + kwitansi PDF
    const payToday = insideClock.data.date;
    const payForm = new FormData();
    payForm.append('amount', '1000');
    payForm.append('method', 'Transfer');
    payForm.append('date', payToday);
    payForm.append('note', 'Uji E2E kasir');
    const qPayment = await req(`/api/orders/${orderId}/payments`, { token: admin, method: 'POST', form: payForm });
    const qPaymentId = qPayment.data?.payment_id;
    expect(qPayment.status === 201 && Boolean(qPaymentId), '20a. Pembayaran baru dicatat', `id=${qPaymentId}`);
    const qVerify = await req(`/api/payments/${qPaymentId}/verify`, { token: admin, method: 'PUT', body: { verified: true } });
    expect(qVerify.status === 200 && Number(qVerify.data.payment?.verified) === 1, '20b. Verifikasi bukti pembayaran', `status=${qVerify.status}`);
    const qReceipt = await fetch(`${BASE}/api/payments/${qPaymentId}/receipt.pdf`, { headers: { Authorization: `Bearer ${admin}` } });
    const qReceiptBuf = Buffer.from(await qReceipt.arrayBuffer());
    expect(qReceipt.status === 200 && qReceiptBuf.slice(0, 4).toString() === '%PDF' && qReceiptBuf.length > 1000, '20c. Kwitansi PDF terunduh', `${qReceiptBuf.length} bytes`);
    const qClosingGet = await req(`/api/cashier/closing?date=${payToday}`, { token: admin });
    expect(qClosingGet.status === 200 && Boolean(qClosingGet.data.summary?.by_method), '20d. Ringkasan kas harian tersedia');
    const qTunai = Number(qClosingGet.data.summary.by_method.Tunai || 0);
    const qClosing = await req('/api/cashier/closing', { token: admin, method: 'POST', body: { date: payToday, opening_cash: 50000, actual_cash: 50000 + qTunai, note: 'E2E closing' } });
    expect(qClosing.status === 200 && Number(qClosing.data.closing?.difference) === 0, '20e. Closing kas harian tersimpan (selisih 0)', `selisih=${qClosing.data?.closing?.difference}`);
    const qPiutang = await req('/api/cashier/piutang', { token: admin });
    expect(qPiutang.status === 200 && Array.isArray(qPiutang.data.orders) && typeof qPiutang.data.total === 'number', '20f. Daftar piutang terbaca', `total=${qPiutang.data?.total}`);
    const qReceiptAnon = await fetch(`${BASE}/api/payments/${qPaymentId}/receipt.pdf`);
    expect(qReceiptAnon.status === 401, '20g. Kwitansi tanpa login ditolak (401)', `status=${qReceiptAnon.status}`);

    // 21. Paket R: Audit/koreksi sesi + kalender hari libur
    const holidayDate = '2026-12-25';
    const holAdd = await req('/api/attendance/holidays', { token: admin, method: 'POST', body: { date: holidayDate, name: 'Hari Raya Natal' } });
    const holAgain = await req('/api/attendance/holidays', { token: admin, method: 'POST', body: { date: holidayDate, name: 'Duplikat' } });
    expect(holAdd.status === 201 && holAgain.status === 409, '21a. Tambah hari libur & duplikat ditolak (409)', `${holAdd.status}/${holAgain.status}`);
    const holRead = await req('/api/attendance/holidays?year=2026&month=12', { token: designer });
    expect(holRead.status === 200 && (holRead.data.holidays || []).some((h) => String(h.date).slice(0, 10) === holidayDate), '21b. Kalender hari libur terbaca staf');
    const auditRes = await req('/api/attendance/audit?from=2026-12-01&to=2026-12-31', { token: admin });
    expect(auditRes.status === 200 && Array.isArray(auditRes.data.sessions) && Boolean(auditRes.data.summary), '21c. Audit sesi absensi terbuka', `flagged=${auditRes.data?.sessions?.length}`);
    await req('/api/attendance', { token: admin, method: 'POST', body: { user_id: advertising?.user?.id || 0, date: payToday, reset_sessions: true, status: 'hadir' } }).catch(() => {});
    // Buat sesi baru untuk advertising via admin correction reset + clock-in (ambil user id dari daftar absensi)
    const advUsers = await req('/api/attendance?date=' + payToday, { token: admin });
    const advStaff = (advUsers.data?.users || []).find((u) => u.role === 'advertising');
    if (advStaff) {
      await req('/api/attendance', { token: admin, method: 'POST', body: { user_id: advStaff.id, date: payToday, reset_sessions: true, status: 'hadir' } });
      const advLogin = await login('advertising@reffo.id', 'advertising123');
      const rClock = await req('/api/attendance/clock', { token: advLogin, method: 'POST', body: { type: 'in', lat: -7.9666, lng: 112.6326, accuracy: 10 } });
      const rSessId = rClock.data?.session?.id;
      const rCorrect = await req(`/api/attendance/sessions/${rSessId}/correct`, {
        token: admin, method: 'POST',
        body: { check_in_at: String(rClock.data?.session?.check_in_at || '').slice(0, 16), check_out_at: null, reason: 'E2E koreksi admin' },
      });
      const rVoid = await req(`/api/attendance/sessions/${rSessId}/void`, { token: admin, method: 'POST', body: { reason: 'E2E hapus sesi' } });
      expect(Boolean(rSessId) && rCorrect.status === 200 && rVoid.status === 200, '21d. Admin koreksi lalu hapus sesi absensi', `koreksi=${rCorrect.status} hapus=${rVoid.status}`);
    } else {
      expect(false, '21d. Admin koreksi lalu hapus sesi absensi', 'staf advertising tidak ditemukan');
    }
    const holId = holAdd.data?.holiday?.id || holRead.data?.holidays?.find((h) => String(h.date).slice(0, 10) === holidayDate)?.id;
    const holDelete = await req(`/api/attendance/holidays/${holId}`, { token: admin, method: 'DELETE' });
    expect(holDelete.status === 200, '21e. Hapus hari libur', `status=${holDelete.status}`);

    // 22. Paket S: WA massal, jadwal, laporan pengiriman, auto-reply, template live chat
    const autoGet = await req('/api/wa/auto-reply', { token: admin });
    const autoPut = await req('/api/wa/auto-reply', { token: admin, method: 'PUT', body: { enabled: true, message: 'Halo {nama}, pesan Anda kami terima.', template_id: '', style: 'formal' } });
    expect(autoGet.status === 200 && autoPut.status === 200 && autoPut.data?.enabled === true, '22a. Pengaturan balasan otomatis tersimpan');
    const tplListRes = await req('/api/wa/templates', { token: admin });
    const notaTplId = (tplListRes.data?.templates || []).find((t) => t.template_type === 'nota')?.id;
    const renderTpl = await req('/api/wa/templates/render', { token: admin, method: 'POST', body: { template_id: notaTplId, order_id: orderId } });
    expect(renderTpl.status === 200 && String(renderTpl.data?.message || '').includes(order?.no_nota || 'INV-'), '22b. Render template untuk live chat', `len=${renderTpl.data?.message?.length}`);
    const futureDate = new Date(Date.now() + 3600 * 1000);
    const pad2 = (n) => String(n).padStart(2, '0');
    const schedStr = `${futureDate.getFullYear()}-${pad2(futureDate.getMonth() + 1)}-${pad2(futureDate.getDate())}T${pad2(futureDate.getHours())}:${pad2(futureDate.getMinutes())}`;
    const bulkRes = await req('/api/wa/bulk', { token: admin, method: 'POST', body: { template: 'reminder', style: 'formal', order_ids: [orderId], scheduled_at: schedStr } });
    expect(bulkRes.status === 201 && bulkRes.data?.total >= 1 && Boolean(bulkRes.data?.batch_id), '22c. WA massal terjadwal dibuat', `total=${bulkRes.data?.total}`);
    const bulkPast = await req('/api/wa/bulk', { token: admin, method: 'POST', body: { template: 'reminder', order_ids: [orderId], scheduled_at: '2020-01-01T10:00' } });
    expect(bulkPast.status === 400, '22d. Jadwal lampau ditolak (400)', `status=${bulkPast.status}`);
    const deliveryReport = await req(`/api/wa/delivery-report?from=${payToday}&to=${payToday}`, { token: admin });
    expect(deliveryReport.status === 200 && deliveryReport.data.summary?.total >= 1 && deliveryReport.data.summary?.scheduled >= 1,
      '22e. Laporan pengiriman WA (terjadwal terhitung)', `total=${deliveryReport.data?.summary?.total} scheduled=${deliveryReport.data?.summary?.scheduled}`);
    await req('/api/wa/auto-reply', { token: admin, method: 'PUT', body: { enabled: false, message: 'Halo {nama}, pesan Anda sudah kami terima. Admin kami akan segera membalas. Terima kasih.', template_id: '', style: 'formal' } });

    // 23. Paket T: sanitasi token & data keuangan untuk desainer/operator
    const forbidden = ['approval_token', 'customer_token', 'verify_token', 'nota_token', 'payments', 'qrcodes', 'links',
      'subtotal', 'discount', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status',
      'customer_phone', 'customer_email', 'customer_address', 'customer_category'];
    const adminDetail = await req(`/api/orders/${orderId}`, { token: admin });
    expect(adminDetail.status === 200 && Boolean(adminDetail.data.order?.approval_token) && Number(adminDetail.data.order?.total) > 0,
      '23a. Admin tetap menerima detail lengkap (token & total)', `total=${adminDetail.data.order?.total}`);

    const designerDetail = await req(`/api/orders/${orderId}`, { token: designer });
    const leakedDesigner = forbidden.filter((f) => designerDetail.data?.order && Object.prototype.hasOwnProperty.call(designerDetail.data.order, f) && designerDetail.data.order[f] !== undefined);
    expect(designerDetail.status === 200 && leakedDesigner.length === 0 && designerDetail.data.order?.items?.every((it) => it.unit_price === undefined && it.subtotal === undefined),
      '23b. Detail order desainer tanpa token/finance', `bocor=${leakedDesigner.join(',') || '-'}`);

    const operatorDetail = await req(`/api/operator/orders/${orderId}`, { token: operator });
    const leakedOperator = forbidden.filter((f) => operatorDetail.data?.order && Object.prototype.hasOwnProperty.call(operatorDetail.data.order, f) && operatorDetail.data.order[f] !== undefined);
    expect(operatorDetail.status === 200 && leakedOperator.length === 0 && operatorDetail.data.order?.design_brief === undefined && operatorDetail.data.order?.revisions === undefined,
      '23c. Detail order operator tanpa token/finance/brief', `bocor=${leakedOperator.join(',') || '-'}`);

    const designQueueRes = await req('/api/design/queue', { token: designer });
    const queueLeak = (designQueueRes.data?.orders || []).some((o) => forbidden.some((f) => o[f] !== undefined));
    expect(designQueueRes.status === 200 && !queueLeak, '23d. Antrean desain tanpa token/finance', `orders=${designQueueRes.data?.orders?.length}`);

    const operatorList = await req('/api/operator/orders', { token: operator });
    const opListLeak = (operatorList.data?.orders || []).some((o) => ['approval_token', 'customer_token', 'verify_token', 'nota_token', 'total', 'paid', 'payment_status'].some((f) => o[f] !== undefined));
    expect(operatorList.status === 200 && !opListLeak, '23e. Daftar order operator tanpa token/field finance', `orders=${operatorList.data?.orders?.length}`);

    const scanAccUrl = encodeURIComponent(`http://contoh.local/acc/${order.approval_token}`);
    const designerScan = await req(`/api/orders/scan?code=${scanAccUrl}`, { token: designer });
    const adminScan = await req(`/api/orders/scan?code=${scanAccUrl}`, { token: admin });
    expect(designerScan.status === 403 && adminScan.status === 200, '23f. Scan QR ACC ditolak untuk desainer, diizinkan admin', `des=${designerScan.status} admin=${adminScan.status}`);

    const scanCustomerUrl = encodeURIComponent(`http://contoh.local/self/c/${customer.access_token}`);
    const operatorScan = await req(`/api/orders/scan?code=${scanCustomerUrl}`, { token: operator });
    expect(operatorScan.status === 403, '23g. Scan QR portal pelanggan ditolak untuk operator (403)', `status=${operatorScan.status}`);

    const scanOrderUrl = encodeURIComponent(`http://contoh.local/orders/${orderId}`);
    const designerOrderScan = await req(`/api/orders/scan?code=${scanOrderUrl}`, { token: designer });
    const scanOrderLeak = forbidden.filter((f) => designerOrderScan.data?.orders?.[0] && Object.prototype.hasOwnProperty.call(designerOrderScan.data.orders[0], f) && designerOrderScan.data.orders[0][f] !== undefined);
    expect(designerOrderScan.status === 200 && designerOrderScan.data?.orders?.length === 1 && scanOrderLeak.length === 0,
      '23h. Scan URL order oleh desainer tetap jalan tanpa token/finance', `bocor=${scanOrderLeak.join(',') || '-'}`);

    const listAllNonFinance = await req('/api/orders?limit=100', { token: designer });
    const listLeak = (listAllNonFinance.data?.orders || []).some((o) => ['approval_token', 'nota_token', 'verify_token', 'total', 'paid', 'payment_status', 'customer_phone'].some((f) => o[f] !== undefined));
    expect(listAllNonFinance.status === 200 && !listLeak, '23i. Daftar order desainer tanpa token/field finance', `orders=${listAllNonFinance.data?.orders?.length}`);

    const designerCustomer = await req('/api/customers', { token: designer });
    const operatorPayrolls = await req('/api/payrolls', { token: operator });
    const designerReports = await req('/api/reports/summary?from=2026-01-01&to=2026-12-31', { token: designer });
    expect(designerCustomer.status === 403 && operatorPayrolls.status === 403 && designerReports.status === 403,
      '23j. Desainer/operator ditolak menu manajemen (customer/payroll/laporan)', `${designerCustomer.status}/${operatorPayrolls.status}/${designerReports.status}`);

    // 24. Paket U: hardening endpoint bersama untuk role produksi/advertising
    const uDesignerUsers = await req('/api/users', { token: designer });
    const uOperatorUsers = await req('/api/users', { token: operator });
    const uFinishingUsers = await req('/api/users', { token: finishing });
    const uAdminUsers = await req('/api/users', { token: admin });
    expect(uDesignerUsers.status === 403 && uOperatorUsers.status === 403 && uFinishingUsers.status === 403 && uAdminUsers.status === 200,
      '24a. Daftar pengguna (email/gaji) hanya admin/owner', `des=${uDesignerUsers.status} op=${uOperatorUsers.status} fin=${uFinishingUsers.status} admin=${uAdminUsers.status}`);

    const uDesSettings = await req('/api/settings', { token: designer });
    const uAdvSettings = await req('/api/settings', { token: advertising });
    const uAdvPublic = await req('/api/public/settings', { token: advertising });
    const uAdminSettings = await req('/api/settings', { token: admin });
    expect(uDesSettings.status === 403 && uAdvSettings.status === 403 && uAdminSettings.status === 200 && uAdvPublic.status === 200 && Boolean(uAdvPublic.data?.company_name),
      '24b. /api/settings (token WA/rahasia) admin/owner; advertising cukup /api/public/settings', `des=${uDesSettings.status} adv=${uAdvSettings.status} pub=${uAdvPublic.status}`);

    const uDesProducts = await req('/api/products', { token: designer });
    const uDesFinishings = await req('/api/finishings', { token: designer });
    const uDesMaterials = await req('/api/materials', { token: designer });
    const uFinMaterials = await req('/api/materials', { token: finishing });
    const uOpMaterials = await req('/api/materials', { token: operator });
    const uOpProducts = await req('/api/products', { token: operator });
    expect(uDesProducts.status === 403 && uDesFinishings.status === 403 && uDesMaterials.status === 403 && uFinMaterials.status === 403
      && uOpProducts.status === 403 && uOpMaterials.status === 200,
      '24c. Harga katalog & stok bahan hanya admin/owner (operator hanya bahan)', `des=${uDesProducts.status}/${uDesMaterials.status} op=${uOpProducts.status}/${uOpMaterials.status}`);

    const uDesUpload = await req('/api/upload', { token: designer, method: 'POST' });
    const uOpUpload = await req('/api/upload', { token: operator, method: 'POST' });
    const uAdminCatalog = await req('/api/products', { token: admin });
    expect(uDesUpload.status === 403 && uOpUpload.status === 403 && uAdminCatalog.status === 200,
      '24d. Upload umum hanya admin/owner; katalog admin tetap jalan', `des=${uDesUpload.status} op=${uOpUpload.status} admin=${uAdminCatalog.status}`);

    // 25. Paket V: alur stok bahan role operator
    const vMaterialsAdmin = await req('/api/materials', { token: admin });
    const vMaterialsOp = await req('/api/materials', { token: operator });
    const vFirst = vMaterialsAdmin.data?.materials?.[0];
    expect(vMaterialsAdmin.status === 200 && vMaterialsOp.status === 200 && Boolean(vFirst)
      && vMaterialsAdmin.data.materials.some((m) => m.price_per_m !== undefined)
      && vMaterialsOp.data.materials.every((m) => m.price_per_m === undefined),
      '25a. Operator boleh baca bahan tanpa harga per meter', `op=${vMaterialsOp.data?.materials?.length}`);

    const beforeRestock = Number(vMaterialsOp.data.materials.find((m) => m.id === vFirst.id)?.remaining_length_m || 0);
    const vRestock = await req(`/api/materials/${vFirst.id}/restock`, { token: operator, method: 'POST', body: { length_m: 1.5, note: 'Uji operator restock E2E' } });
    expect(vRestock.status === 200 && Math.abs(Number(vRestock.data.material?.remaining_length_m) - (beforeRestock + 1.5)) < 0.001 && Number(vRestock.data.material?.active) === 1,
      '25b. Operator dapat restock roll', `${beforeRestock} → ${vRestock.data?.material?.remaining_length_m}`);

    const vCorrect = await req(`/api/materials/${vFirst.id}`, { token: operator, method: 'PUT', body: { remaining_length_m: 12, note: 'Koreksi fisik E2E' } });
    expect(vCorrect.status === 200 && Number(vCorrect.data.material?.remaining_length_m) === 12, '25c. Operator dapat koreksi sisa fisik roll', `sisa=${vCorrect.data?.material?.remaining_length_m}`);

    const vMovements = await req('/api/material-movements?limit=5', { token: operator });
    const latestMove = vMovements.data?.movements?.[0] || {};
    expect(vMovements.status === 200 && /Koreksi operator/i.test(latestMove.note || '') && /Koreksi fisik E2E/i.test(latestMove.note || '') && Number(latestMove.length_m) > 0,
      '25d. Pergerakan koreksi mencatat arah, selisih & catatan', `${latestMove.type} ${latestMove.length_m}m`);

    const vInvalid1 = await req(`/api/materials/${vFirst.id}`, { token: operator, method: 'PUT', body: { remaining_length_m: '' } });
    const vInvalid2 = await req(`/api/materials/${vFirst.id}`, { token: operator, method: 'PUT', body: { remaining_length_m: 'abc' } });
    expect(vInvalid1.status === 400 && vInvalid2.status === 400, '25e. Koreksi sisa tidak valid/kosong ditolak (400)', `${vInvalid1.status}/${vInvalid2.status}`);

    const vOwnerRestock = await req(`/api/materials/${vFirst.id}/restock`, { token: owner, method: 'POST', body: { length_m: 0.5, note: 'Uji owner restock' } });
    const vCreateOp = await req('/api/materials', { token: operator, method: 'POST', body: { code: 'X', name: 'X', width_m: 1 } });
    expect(vOwnerRestock.status === 200 && vCreateOp.status === 403, '25f. Owner dapat restock; operator tidak boleh tambah bahan master', `owner=${vOwnerRestock.status} op=${vCreateOp.status}`);

    const vOpOrders = await req('/api/operator/orders', { token: operator });
    const vPriceLeak = (vOpOrders.data?.materials || []).some((m) => m.price_per_m !== undefined);
    expect(vOpOrders.status === 200 && !vPriceLeak, '25g. Payload operator tidak memuat harga bahan (price_per_m)');

    console.log(`\n=== RINGKASAN: ${pass} OK, ${fail} GAGAL (order #${orderId} / ${order.no_nota}) ===`);
    process.exit(fail ? 1 : 0);
  } catch (err) {
    console.error('\n[FATAL]', err.message);
    process.exit(2);
  }
})();
