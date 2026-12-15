import fs from 'node:fs';
import { Router } from 'express';
import { query, one } from './db.js';
import {
  getSettings, audit, notifyRoles,
} from './helpers.js';
import {
  ATTENDANCE_ROLES, DIVISION_ROLES, LEAVE_STATUSES, evaluateLocation, validateProof, isOfficeConfigured,
  attendancePhase, validateClockAction, validateLeaveRequest,
} from './attendance.js';
import { auth, allow, ah, upload, fileUrl, todayStr } from './core.js';
import { broadcast } from './realtime.js';

const router = Router();
const LOCATION_KEYS = [
  'attendance_office_lat', 'attendance_office_lng', 'attendance_office_radius_m',
  'attendance_office_label', 'attendance_gps_required', 'attendance_accuracy_max_m',
];
const ATTENDANCE_SSE_ROLES = ['admin', 'owner', 'super_admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'];
const MANAGER_ROLES = ['admin', 'owner', 'super_admin'];

function officePayload(settings) {
  return {
    office: {
      lat: settings.attendance_office_lat || '',
      lng: settings.attendance_office_lng || '',
      radius_m: settings.attendance_office_radius_m || '100',
      label: settings.attendance_office_label || '',
    },
    gps_required: settings.attendance_gps_required || '1',
    accuracy_max_m: settings.attendance_accuracy_max_m || '100',
    configured: isOfficeConfigured(settings),
  };
}

function cleanupUpload(file) {
  if (!file?.path) return;
  fs.unlink(file.path, () => {});
}

function broadcastAttendance({ userId, date, record, actorId = null }) {
  const base = {
    type: 'attendance:updated',
    userId: Number(userId),
    date,
    record: record || null,
    phase: attendancePhase(record).state,
    actorId,
    at: new Date().toISOString(),
  };
  broadcast({ ...base, targetRoles: MANAGER_ROLES });
  broadcast({ ...base, targetUserId: Number(userId) });
}

router.get('/attendance/location-settings', auth, allow('owner', 'super_admin'), ah(async (_req, res) => {
  res.json(officePayload(await getSettings()));
}));

router.put('/attendance/location-settings', auth, allow('owner', 'super_admin'), ah(async (req, res) => {
  const body = req.body || {};
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const radius = Number(body.radius_m);
  const accuracy = Number(body.accuracy_max_m || 100);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return res.status(400).json({ error: 'Latitude harus berada antara -90 dan 90.' });
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Longitude harus berada antara -180 dan 180.' });
  }
  if (!Number.isFinite(radius) || radius < 10 || radius > 10000) {
    return res.status(400).json({ error: 'Radius harus antara 10 dan 10000 meter.' });
  }
  if (!Number.isFinite(accuracy) || accuracy < 10 || accuracy > 500) {
    return res.status(400).json({ error: 'Batas akurasi GPS harus antara 10 dan 500 meter.' });
  }

  const values = {
    attendance_office_lat: String(lat),
    attendance_office_lng: String(lng),
    attendance_office_radius_m: String(Math.round(radius)),
    attendance_office_label: String(body.label || '').slice(0, 160),
    attendance_accuracy_max_m: String(Math.round(accuracy)),
    attendance_gps_required: body.gps_required === false || body.gps_required === '0' ? '0' : '1',
  };
  for (const [key, value] of Object.entries(values)) {
    await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [key, value]);
  }
  const settings = await getSettings(true);
  const payload = officePayload(settings);
  broadcast({
    type: 'attendance:settings',
    targetRoles: ATTENDANCE_SSE_ROLES,
    office: payload.office,
    accuracy_max_m: payload.accuracy_max_m,
    configured: payload.configured,
    at: new Date().toISOString(),
  });
  await audit(req, 'ubah_lokasi_absensi', 'settings', null,
    `${values.attendance_office_label || 'Kantor'} - radius ${values.attendance_office_radius_m} m`);
  res.json({ ok: true, ...payload });
}));

// Ringkasan absensi milik sendiri (5 role yang boleh clock).
router.get('/attendance/me', auth, allow(...ATTENDANCE_ROLES), ah(async (req, res) => {
  const date = todayStr();
  const month = date.slice(0, 7);
  const settings = await getSettings();
  const [today, monthSummary, recent] = await Promise.all([
    one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]),
    query("SELECT status,COUNT(*) AS total FROM attendance WHERE user_id=? AND DATE_FORMAT(date,'%Y-%m')=? GROUP BY status", [req.user.id, month]),
    query('SELECT * FROM attendance WHERE user_id=? AND date >= DATE_SUB(?, INTERVAL 6 DAY) ORDER BY date DESC', [req.user.id, date]),
  ]);
  res.json({
    date,
    month,
    today: today || null,
    phase: attendancePhase(today),
    month_summary: monthSummary,
    recent,
    location: {
      ...officePayload(settings).office,
      accuracy_max_m: settings.attendance_accuracy_max_m || '100',
      configured: isOfficeConfigured(settings),
    },
  });
}));

// Data kehadiran satu divisi / semua divisi (panel Kehadiran Divisi, realtime).
router.get('/attendance/division', auth, allow(...ATTENDANCE_ROLES, 'admin', 'owner'), ah(async (req, res) => {
  const role = req.user.role;
  const requested = String(req.query.role || '').toLowerCase();
  let roles;
  if (MANAGER_ROLES.includes(role)) {
    roles = requested && requested !== 'all' ? [requested] : [...DIVISION_ROLES];
    if (roles.some((item) => !DIVISION_ROLES.includes(item))) {
      return res.status(400).json({ error: 'Divisi tidak valid.' });
    }
  } else if (DIVISION_ROLES.includes(role)) {
    roles = [role];
  } else {
    return res.status(403).json({ error: 'Tidak memiliki akses data kehadiran divisi.' });
  }
  const date = String(req.query.date || todayStr());
  const placeholders = roles.map(() => '?').join(',');
  const [users, records] = await Promise.all([
    query(
      `SELECT id,name,role,phone FROM users WHERE active=1 AND role IN (${placeholders})
       ORDER BY FIELD(role,'admin','desainer','operator_cetak','finishing','advertising'), name`,
      roles,
    ),
    query(
      `SELECT a.* FROM attendance a JOIN users u ON u.id=a.user_id
       WHERE a.date=? AND u.active=1 AND u.role IN (${placeholders})`,
      [date, ...roles],
    ),
  ]);
  const recordByUser = new Map(records.map((row) => [Number(row.user_id), row]));
  const summary = {
    total: users.length,
    hadir: 0,
    sedang_kerja: 0,
    sudah_pulang: 0,
    izin: 0,
    sakit: 0,
    cuti: 0,
    libur: 0,
    alpha: 0,
    belum_tercatat: 0,
  };
  for (const staff of users) {
    const rec = recordByUser.get(Number(staff.id));
    if (!rec) {
      summary.belum_tercatat += 1;
      continue;
    }
    const status = rec.status || 'hadir';
    if (status === 'hadir') {
      summary.hadir += 1;
      if (rec.check_in && rec.check_out) summary.sudah_pulang += 1;
      else if (rec.check_in) summary.sedang_kerja += 1;
    } else if (Object.prototype.hasOwnProperty.call(summary, status)) {
      summary[status] += 1;
    }
  }
  res.json({
    date,
    role: roles.length === 1 ? roles[0] : 'all',
    roles,
    users,
    records,
    summary,
  });
}));

// Riwayat absensi harian (admin & owner).
router.get('/attendance', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const date = String(req.query.date || todayStr());
  const month = date.slice(0, 7);
  const settings = await getSettings();
  const [users, records, monthSummary, todaySummary] = await Promise.all([
    query("SELECT id,name,role,phone,base_salary FROM users WHERE active=1 AND role<>'owner' AND role<>'super_admin' ORDER BY FIELD(role,'admin','desainer','operator_cetak','finishing','advertising'), name"),
    query('SELECT * FROM attendance WHERE date=?', [date]),
    query("SELECT user_id,status,COUNT(*) AS total FROM attendance WHERE DATE_FORMAT(date,'%Y-%m')=? GROUP BY user_id,status", [month]),
    query('SELECT status,COUNT(*) AS total FROM attendance WHERE date=? GROUP BY status', [date]),
  ]);
  res.json({
    users,
    records,
    date,
    month,
    month_summary: monthSummary,
    today_summary: todaySummary,
    location: {
      ...officePayload(settings).office,
      accuracy_max_m: settings.attendance_accuracy_max_m || '100',
      configured: isOfficeConfigured(settings),
    },
  });
}));

// Input manual oleh admin (koreksi).
router.post('/attendance', auth, allow('admin'), ah(async (req, res) => {
  const b = req.body || {};
  const userId = Number(b.user_id);
  const date = String(b.date || todayStr());
  if (!userId) return res.status(400).json({ error: 'Karyawan wajib dipilih.' });
  const status = ['hadir', 'izin', 'sakit', 'alpha', 'libur', 'cuti'].includes(b.status) ? b.status : 'hadir';
  await query(
    `INSERT INTO attendance (user_id,date,check_in,check_out,status,note,created_by) VALUES (?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE check_in=VALUES(check_in),check_out=VALUES(check_out),status=VALUES(status),note=VALUES(note)`,
    [userId, date, b.check_in || null, b.check_out || null, status, b.note || null, req.user.id],
  );
  const record = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [userId, date]);
  broadcastAttendance({ userId, date, record, actorId: req.user.id });
  await audit(req, 'absensi', 'attendance', userId, `${date} - ${status}`);
  res.json({ ok: true, record });
}));

// Penandaan izin / sakit / cuti mandiri (multi-hari, langsung tersimpan).
router.post('/attendance/leave', auth, allow(...ATTENDANCE_ROLES), upload.single('photo'), ah(async (req, res) => {
  const b = req.body || {};
  const type = String(b.type || '').trim();
  const start = String(b.date_start || '').trim();
  const end = String(b.date_end || start).trim();
  const photoUrl = fileUrl(req.file);
  const result = validateLeaveRequest({ type, start, end, note: b.note, photoUrl, today: todayStr() });
  if (result.error) {
    cleanupUpload(req.file);
    return res.status(400).json({ error: result.error, code: result.code || null });
  }
  const dates = result.dates;
  const placeholders = dates.map(() => '?').join(',');
  const conflicts = await query(
    `SELECT date, check_in, check_out FROM attendance
     WHERE user_id=? AND date IN (${placeholders}) AND (check_in IS NOT NULL OR check_out IS NOT NULL)`,
    [req.user.id, ...dates],
  );
  if (conflicts.length) {
    cleanupUpload(req.file);
    const list = conflicts.map((row) => String(row.date).slice(0, 10)).join(', ');
    return res.status(409).json({
      error: `Tanggal ${list} sudah memiliki jam absensi. Minta admin mengoreksi terlebih dahulu.`,
      conflict_dates: conflicts.map((row) => String(row.date).slice(0, 10)),
    });
  }
  const records = [];
  for (const date of dates) {
    await query(
      `INSERT INTO attendance (user_id,date,check_in,check_out,status,note,leave_proof_url,created_by)
       VALUES (?,?,NULL,NULL,?,?,?,NULL)
       ON DUPLICATE KEY UPDATE status=VALUES(status), note=VALUES(note),
         leave_proof_url=COALESCE(VALUES(leave_proof_url), leave_proof_url),
         check_in=NULL, check_out=NULL`,
      [req.user.id, date, type, result.note, photoUrl],
    );
    const rec = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]);
    records.push(rec);
    broadcastAttendance({ userId: req.user.id, date, record: rec });
  }
  await notifyRoles(['admin', 'owner'], {
    title: 'Penandaan absensi staf',
    message: `${req.user.name} menandai ${type} untuk ${dates.length} hari (${start} s.d. ${end})`,
    type: 'info',
    link: '/attendance',
  });
  await audit(req, `absensi_${type}`, 'attendance', req.user.id,
    `${start} s.d. ${end} (${dates.length} hari) - ${result.note.slice(0, 80)}`);
  res.status(201).json({ ok: true, dates, records });
}));

// Batalkan penandaan izin/sakit/cuti milik sendiri (hari ini / mendatang, belum ada jam absen).
router.delete('/attendance/leave/:id', auth, allow(...ATTENDANCE_ROLES), ah(async (req, res) => {
  const id = Number(req.params.id);
  const row = await one('SELECT * FROM attendance WHERE id=?', [id]);
  if (!row) return res.status(404).json({ error: 'Data absensi tidak ditemukan.' });
  if (Number(row.user_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'Anda hanya dapat membatalkan penandaan absensi milik sendiri.' });
  }
  if (!LEAVE_STATUSES.includes(row.status)) {
    return res.status(400).json({ error: 'Data ini bukan izin/sakit/cuti.' });
  }
  const dateStr = String(row.date).slice(0, 10);
  if (dateStr < todayStr()) {
    return res.status(400).json({ error: 'Tanggal lampau hanya dapat dikoreksi admin.' });
  }
  if (row.check_in || row.check_out) {
    return res.status(400).json({ error: 'Sudah ada jam absensi. Hubungi admin untuk koreksi.' });
  }
  await query('DELETE FROM attendance WHERE id=?', [id]);
  broadcastAttendance({ userId: row.user_id, date: dateStr, record: null });
  await audit(req, 'batal_penandaan_absensi', 'attendance', row.user_id, `${dateStr} - ${row.status}`);
  res.json({ ok: true });
}));

// Clock in/out mandiri dengan GPS + bukti bila di luar radius.
router.post('/attendance/clock', auth, allow(...ATTENDANCE_ROLES), upload.single('photo'), ah(async (req, res) => {
  const settings = await getSettings();
  const type = req.body?.type === 'out' ? 'out' : 'in';
  const date = todayStr();
  const exists = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]);

  // State machine: masuk dulu -> pulang -> selesai (tidak bisa diulang / dibalik).
  const actionError = validateClockAction({ type, record: exists });
  if (actionError) {
    cleanupUpload(req.file);
    return res.status(409).json({
      error: actionError.error,
      state: actionError.state,
      record: exists || null,
      phase: attendancePhase(exists).state,
    });
  }

  const note = String(req.body?.note || '').trim();
  const photoUrl = fileUrl(req.file);
  const location = evaluateLocation(
    { lat: req.body?.lat, lng: req.body?.lng, accuracy: req.body?.accuracy },
    settings,
  );
  const proofError = validateProof({ status: location.status, note, photoUrl });
  if (proofError) {
    cleanupUpload(req.file);
    return res.status(400).json({ error: proofError, location_status: location.status, distance_m: location.distance });
  }

  const nowTime = new Date().toTimeString().slice(0, 8);
  const hasGps = location.status !== 'tidak_diketahui';
  const lat = hasGps ? Number(req.body?.lat) : null;
  const lng = hasGps ? Number(req.body?.lng) : null;
  const accuracy = hasGps && req.body?.accuracy !== '' && req.body?.accuracy !== undefined
    ? Number(req.body.accuracy) : null;

  if (!exists) {
    await query(
      `INSERT INTO attendance
         (user_id,date,check_in,status,note,created_by,
          check_in_lat,check_in_lng,check_in_accuracy,check_in_photo_url,location_status,distance_m)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [req.user.id, date, nowTime, 'hadir', note || null, null,
        lat, lng, accuracy, photoUrl, location.status, location.distance],
    );
  } else if (type === 'in') {
    await query(
      `UPDATE attendance SET check_in=?,status='hadir',note=COALESCE(?,note),
         check_in_lat=?,check_in_lng=?,check_in_accuracy=?,check_in_photo_url=COALESCE(?,check_in_photo_url),
         location_status=?,distance_m=? WHERE id=?`,
      [nowTime, note || null, lat, lng, accuracy, photoUrl, location.status, location.distance, exists.id],
    );
  } else {
    await query(
      `UPDATE attendance SET check_out=?,note=COALESCE(?,note),
         check_out_lat=?,check_out_lng=?,check_out_accuracy=?,check_out_photo_url=COALESCE(?,check_out_photo_url),
         location_status=?,distance_m=? WHERE id=?`,
      [nowTime, note || null, lat, lng, accuracy, photoUrl, location.status, location.distance, exists.id],
    );
  }

  const record = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]);
  const outside = location.status !== 'dalam_radius';
  await audit(
    req,
    outside ? 'absensi_luar_radius' : 'absensi',
    'attendance',
    req.user.id,
    `${date} - ${type === 'in' ? 'masuk' : 'keluar'} - ${location.status}`
      + (location.distance !== null ? ` - ${location.distance} m` : '')
      + (note ? ` - ${note.slice(0, 80)}` : ''),
  );
  await notifyRoles(outside ? ['admin', 'owner'] : ['admin'], {
    title: outside ? 'Absensi di luar radius' : 'Absensi karyawan',
    message: `${req.user.name} clock ${type === 'in' ? 'in' : 'out'} pukul ${nowTime} - ${location.status}`
      + (location.distance !== null ? ` (${location.distance} m)` : '')
      + (note ? ` - ${note.slice(0, 60)}` : ''),
    type: outside ? 'warning' : 'info',
    link: '/attendance',
  });
  broadcastAttendance({ userId: req.user.id, date, record });
  res.json({
    ok: true,
    time: nowTime,
    type,
    date,
    distance_m: location.distance,
    location_status: location.status,
    photo_url: photoUrl,
    state: attendancePhase(record).state,
    phase: attendancePhase(record),
    record,
  });
}));

export default router;

// Dipakai modul lain bila perlu membaca kunci lokasi.
export { LOCATION_KEYS };
