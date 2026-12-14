import { Router } from 'express';
import { query, one } from './db.js';
import {
  getSettings, audit, notifyRoles,
} from './helpers.js';
import {
  ATTENDANCE_ROLES, evaluateLocation, validateProof, isOfficeConfigured,
} from './attendance.js';
import { auth, allow, ah, upload, fileUrl, todayStr } from './core.js';

const router = Router();
const LOCATION_KEYS = [
  'attendance_office_lat', 'attendance_office_lng', 'attendance_office_radius_m',
  'attendance_office_label', 'attendance_gps_required', 'attendance_accuracy_max_m',
];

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
  await audit(req, 'ubah_lokasi_absensi', 'settings', null,
    `${values.attendance_office_label || 'Kantor'} - radius ${values.attendance_office_radius_m} m`);
  res.json({ ok: true, ...officePayload(settings) });
}));

// Ringkasan absensi milik sendiri (5 role yang boleh clock).
router.get('/attendance/me', auth, allow(...ATTENDANCE_ROLES), ah(async (req, res) => {
  const date = todayStr();
  const month = date.slice(0, 7);
  const settings = await getSettings();
  const [today, monthSummary] = await Promise.all([
    one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]),
    query("SELECT status,COUNT(*) AS total FROM attendance WHERE user_id=? AND DATE_FORMAT(date,'%Y-%m')=? GROUP BY status", [req.user.id, month]),
  ]);
  res.json({
    date,
    month,
    today: today || null,
    month_summary: monthSummary,
    location: {
      ...officePayload(settings).office,
      accuracy_max_m: settings.attendance_accuracy_max_m || '100',
      configured: isOfficeConfigured(settings),
    },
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

// Input manual oleh admin (tidak berubah perilakunya).
router.post('/attendance', auth, allow('admin'), ah(async (req, res) => {
  const b = req.body || {};
  const userId = Number(b.user_id);
  const date = String(b.date || todayStr());
  if (!userId) return res.status(400).json({ error: 'Karyawan wajib dipilih.' });
  const status = ['hadir', 'izin', 'sakit', 'alpha', 'libur'].includes(b.status) ? b.status : 'hadir';
  await query(
    `INSERT INTO attendance (user_id,date,check_in,check_out,status,note,created_by) VALUES (?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE check_in=VALUES(check_in),check_out=VALUES(check_out),status=VALUES(status),note=VALUES(note)`,
    [userId, date, b.check_in || null, b.check_out || null, status, b.note || null, req.user.id],
  );
  await audit(req, 'absensi', 'attendance', userId, `${date} - ${status}`);
  res.json({ ok: true });
}));

// Clock in/out mandiri dengan GPS + bukti bila di luar radius.
router.post('/attendance/clock', auth, allow(...ATTENDANCE_ROLES), upload.single('photo'), ah(async (req, res) => {
  const settings = await getSettings();
  const type = req.body?.type === 'out' ? 'out' : 'in';
  const note = String(req.body?.note || '').trim();
  const photoUrl = fileUrl(req.file);
  const location = evaluateLocation(
    { lat: req.body?.lat, lng: req.body?.lng, accuracy: req.body?.accuracy },
    settings,
  );
  const proofError = validateProof({ status: location.status, note, photoUrl });
  if (proofError) {
    return res.status(400).json({ error: proofError, location_status: location.status, distance_m: location.distance });
  }

  const date = todayStr();
  const nowTime = new Date().toTimeString().slice(0, 8);
  const exists = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]);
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
  res.json({
    ok: true,
    time: nowTime,
    type,
    distance_m: location.distance,
    location_status: location.status,
    photo_url: photoUrl,
  });
}));

export default router;

// Dipakai modul lain bila perlu membaca kunci lokasi.
export { LOCATION_KEYS };
