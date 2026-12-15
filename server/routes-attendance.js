import fs from 'node:fs';
import { Router } from 'express';
import { query, one } from './db.js';
import {
  getSettings, audit, notifyRoles, notify,
} from './helpers.js';
import {
  ATTENDANCE_ROLES, DIVISION_ROLES, LEAVE_STATUSES, PAY_MODES, evaluateLocation, validateProof, isOfficeConfigured,
  attendancePhase, validateClockAction, validateLeaveRequest,
  normalizePaySettings, calcSessionStats, splitSessionByDate, blockedLeaveDates, earliestLeaveDate,
  calcPayrollPreview, addDaysISO,
} from './attendance.js';
import { auth, allow, ah, upload, fileUrl, todayStr } from './core.js';
import { broadcast } from './realtime.js';

const router = Router();
const LOCATION_KEYS = [
  'attendance_office_lat', 'attendance_office_lng', 'attendance_office_radius_m',
  'attendance_office_label', 'attendance_gps_required', 'attendance_accuracy_max_m',
];
const PAYROLL_KEYS = [
  'attendance_pay_mode', 'attendance_normal_hours', 'attendance_meal_threshold_hours',
  'attendance_hourly_rate', 'attendance_overtime_rate', 'attendance_meal_allowance',
  'attendance_meal_per_checkin', 'attendance_meal_bonus_enabled',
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

function payrollPayload(settings) {
  return normalizePaySettings(settings);
}

function cleanupUpload(file) {
  if (!file?.path) return;
  fs.unlink(file.path, () => {});
}

function broadcastAttendance({ userId, date, record, actorId = null, extra = {} }) {
  const base = {
    type: 'attendance:updated',
    userId: Number(userId),
    date,
    record: record || null,
    phase: attendancePhase(record).state,
    actorId,
    at: new Date().toISOString(),
    ...extra,
  };
  broadcast({ ...base, targetRoles: MANAGER_ROLES });
  broadcast({ ...base, targetUserId: Number(userId) });
}

function broadcastSettings(settings) {
  const office = officePayload(settings);
  broadcast({
    type: 'attendance:settings',
    targetRoles: ATTENDANCE_SSE_ROLES,
    ...office,
    payroll: payrollPayload(settings),
    at: new Date().toISOString(),
  });
}

const dayStart = (date) => `${date} 00:00:00`;
const dayEnd = (date) => `${addDaysISO(date, 1)} 00:00:00`;

/**
 * Hitung ulang rekap harian (tabel attendance) untuk tanggal-tanggal yang disentuh sesi.
 * - total_minutes dipecah per tanggal kalender
 * - overtime_minutes & meal_count dibukukan ke tanggal mulai sesi
 */
async function recalculateAttendanceDays(userId, dates) {
  const uniqueDates = [...new Set(dates.filter(Boolean).map((d) => String(d).slice(0, 10)))];
  for (const date of uniqueDates) {
    const sessions = await query(
      `SELECT * FROM attendance_sessions
       WHERE user_id=? AND check_in_at < ? AND (check_out_at IS NULL OR check_out_at >= ?)
       ORDER BY check_in_at ASC`,
      [userId, dayEnd(date), dayStart(date)],
    );
    const existing = await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [userId, date]);
    if (!sessions.length) {
      if (existing && existing.status === 'hadir') {
        await query(
          `UPDATE attendance SET check_in=NULL, check_out=NULL, check_out_date=NULL,
             session_count=0, total_minutes=0, overtime_minutes=0, meal_count=0 WHERE id=?`,
          [existing.id],
        );
      }
      continue;
    }
    let totalMinutes = 0;
    for (const session of sessions) {
      if (!session.check_out_at) continue;
      const pieces = splitSessionByDate(session.check_in_at, session.check_out_at);
      for (const piece of pieces) if (piece.date === date) totalMinutes += piece.minutes;
    }
    const startedOnDate = sessions.filter((s) => String(s.check_in_at).slice(0, 10) === date);
    const overtimeMinutes = startedOnDate.reduce((sum, s) => sum + Number(s.overtime_minutes || 0), 0);
    const mealCount = startedOnDate.reduce((sum, s) => sum + Number(s.meal_count || 0), 0);
    const withStart = sessions.filter((s) => String(s.check_in_at).slice(0, 10) === date && s.check_in_at);
    const withEnd = sessions.filter((s) => s.check_out_at && String(s.check_out_at).slice(0, 10) === date);
    const checkInTime = withStart.length ? String(withStart[0].check_in_at).slice(11, 19) : null;
    const lastEnd = withEnd.length
      ? withEnd.reduce((latest, s) => (String(s.check_out_at) > String(latest.check_out_at) ? s : latest))
      : null;
    const latest = sessions.reduce((acc, s) => (String(s.check_in_at) > String(acc.check_in_at) ? s : acc));
    const locationStatus = latest.check_out_location_status || latest.check_in_location_status || null;
    const distance = latest.check_out_distance_m ?? latest.check_in_distance_m ?? null;
    const note = latest.check_out_note || latest.check_in_note || existing?.note || null;

    await query(
      `INSERT INTO attendance
         (user_id,date,check_in,check_out,status,note,check_in_photo_url,check_out_photo_url,
          location_status,distance_m,check_out_date,session_count,total_minutes,overtime_minutes,meal_count)
       VALUES (?,?,?,?, 'hadir', ?,?,?,?, ?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         check_in=VALUES(check_in), check_out=VALUES(check_out), status='hadir', note=VALUES(note),
         check_in_photo_url=VALUES(check_in_photo_url), check_out_photo_url=VALUES(check_out_photo_url),
         location_status=VALUES(location_status), distance_m=VALUES(distance_m),
         check_out_date=VALUES(check_out_date), session_count=VALUES(session_count),
         total_minutes=VALUES(total_minutes), overtime_minutes=VALUES(overtime_minutes), meal_count=VALUES(meal_count)`,
      [
        userId, date, checkInTime, lastEnd ? String(lastEnd.check_out_at).slice(11, 19) : null,
        note, latest.check_in_photo_url || null, latest.check_out_photo_url || null,
        locationStatus, distance,
        lastEnd ? String(lastEnd.check_out_at).slice(0, 10) : null,
        sessions.length, totalMinutes, overtimeMinutes, mealCount,
      ],
    );
  }
}

async function activeSessionOf(userId) {
  return one(
    'SELECT * FROM attendance_sessions WHERE user_id=? AND check_out_at IS NULL ORDER BY check_in_at DESC LIMIT 1',
    [userId],
  );
}

async function sessionsTouchingToday(userId, date) {
  return query(
    `SELECT * FROM attendance_sessions
     WHERE user_id=? AND check_in_at < ? AND (check_out_at IS NULL OR check_out_at >= ?)
     ORDER BY check_in_at ASC`,
    [userId, dayEnd(date), dayStart(date)],
  );
}

async function relevantSessionsForLeave(userId, date) {
  return query(
    `SELECT * FROM attendance_sessions
     WHERE user_id=? AND (check_out_at IS NULL OR check_out_at >= ?)
     ORDER BY check_in_at ASC`,
    [userId, dayStart(date)],
  );
}

function buildPhase(activeSession, todaySessions, todayRecord, date) {
  if (activeSession) {
    const crossDay = String(activeSession.check_in_at).slice(0, 10) < date;
    return {
      state: 'sedang_bekerja',
      canClockIn: false,
      canClockOut: true,
      canNewSession: false,
      cross_day: crossDay,
      label: crossDay ? 'Sedang kerja (lintas hari)' : 'Sedang kerja',
    };
  }
  if (todayRecord && (LEAVE_STATUSES.includes(todayRecord.status) || todayRecord.status === 'libur')) {
    const state = todayRecord.status;
    const label = { izin: 'Izin', sakit: 'Sakit', cuti: 'Cuti', libur: 'Libur' }[state] || state;
    return { state, canClockIn: false, canClockOut: false, canNewSession: false, label };
  }
  const hasClosedToday = todaySessions.some((s) => s.check_out_at);
  if (hasClosedToday) {
    return { state: 'sudah_pulang', canClockIn: false, canClockOut: false, canNewSession: true, label: 'Sudah pulang' };
  }
  return { state: 'belum_masuk', canClockIn: true, canClockOut: false, canNewSession: false, label: 'Belum absen masuk' };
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
  broadcastSettings(settings);
  await audit(req, 'ubah_lokasi_absensi', 'settings', null,
    `${values.attendance_office_label || 'Kantor'} - radius ${values.attendance_office_radius_m} m`);
  res.json({ ok: true, ...payload });
}));

// Pengaturan payroll/lembur/uang makan (owner & super_admin).
router.get('/attendance/payroll-settings', auth, allow('owner', 'super_admin'), ah(async (_req, res) => {
  const settings = await getSettings(true);
  res.json({ pay: payrollPayload(settings) });
}));

router.put('/attendance/payroll-settings', auth, allow('owner', 'super_admin'), ah(async (req, res) => {
  const b = req.body || {};
  const mode = String(b.pay_mode ?? b.attendance_pay_mode ?? 'sessions').toLowerCase();
  if (!PAY_MODES.includes(mode)) return res.status(400).json({ error: 'Mode payroll harus sessions atau overtime.' });
  const normal = Number(b.normal_hours ?? b.attendance_normal_hours ?? 8);
  if (!Number.isFinite(normal) || normal < 0.5 || normal > 24) return res.status(400).json({ error: 'Jam normal harus antara 0,5 dan 24 jam.' });
  const threshold = Number(b.meal_threshold_hours ?? b.attendance_meal_threshold_hours ?? 10);
  if (!Number.isFinite(threshold) || threshold < 0.5 || threshold > 24) return res.status(400).json({ error: 'Ambang uang makan harus antara 0,5 dan 24 jam.' });
  const parseRate = (value) => {
    if (value === '' || value === null || value === undefined) return '';
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return null;
    return String(Math.round(num));
  };
  const hourly = parseRate(b.hourly_rate ?? b.attendance_hourly_rate ?? '');
  const overtime = parseRate(b.overtime_rate ?? b.attendance_overtime_rate ?? '');
  const meal = parseRate(b.meal_allowance ?? b.attendance_meal_allowance ?? '');
  if (hourly === null || overtime === null || meal === null) {
    return res.status(400).json({ error: 'Nominal per jam / uang makan harus berupa angka ≥ 0.' });
  }
  const values = {
    attendance_pay_mode: mode,
    attendance_normal_hours: String(normal),
    attendance_meal_threshold_hours: String(threshold),
    attendance_hourly_rate: hourly,
    attendance_overtime_rate: overtime,
    attendance_meal_allowance: meal,
    attendance_meal_per_checkin: (b.meal_per_checkin ?? b.attendance_meal_per_checkin ?? true) ? '1' : '0',
    attendance_meal_bonus_enabled: (b.meal_bonus_enabled ?? b.attendance_meal_bonus_enabled ?? true) ? '1' : '0',
  };
  for (const [key, value] of Object.entries(values)) {
    await query('INSERT INTO settings (setting_key,value) VALUES (?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)', [key, value]);
  }
  const settings = await getSettings(true);
  broadcastSettings(settings);
  await audit(req, 'ubah_pengaturan_payroll_absensi', 'settings', null,
    `mode=${mode}, normal=${normal}j, ambang=${threshold}j, lembur=${values.attendance_overtime_rate || '-'}, makan=${values.attendance_meal_allowance || '-'}`);
  res.json({ ok: true, pay: payrollPayload(settings) });
}));

// Pratinjau/saran tunjangan payroll dari data absensi (sesi kerja).
router.get('/attendance/payroll-preview', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const period = String(req.query.period || '').trim();
  if (!/^\d{4}-\d{2}$/.test(period)) return res.status(400).json({ error: 'Periode harus berformat YYYY-MM.' });
  const settings = await getSettings(true);
  const pay = payrollPayload(settings);
  const start = `${period}-01`;
  const [y, m] = period.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const userId = req.query.user_id ? Number(req.query.user_id) : null;
  const params = [`${start} 00:00:00`, `${dayEnd(end)}`];
  let userFilter = '';
  if (userId) { userFilter = ' AND s.user_id=?'; params.push(userId); }
  const sessions = await query(
    `SELECT s.* FROM attendance_sessions s
     WHERE s.check_out_at IS NOT NULL AND s.check_in_at >= ? AND s.check_in_at < ?${userFilter}
     ORDER BY s.user_id, s.check_in_at`,
    params,
  );
  if (userId) {
    const user = await one('SELECT id,name,role FROM users WHERE id=?', [userId]);
    if (!user) return res.status(404).json({ error: 'Karyawan tidak ditemukan.' });
    const own = sessions.filter((s) => Number(s.user_id) === userId);
    res.json({ period, user, pay, preview: calcPayrollPreview(own, pay), ...calcPayrollPreview(own, pay) });
    return;
  }
  const users = await query(
    "SELECT id,name,role FROM users WHERE active=1 AND role NOT IN ('owner','super_admin') ORDER BY name",
  );
  const grouped = new Map();
  for (const s of sessions) {
    const list = grouped.get(Number(s.user_id)) || [];
    list.push(s);
    grouped.set(Number(s.user_id), list);
  }
  const previews = users.map((user) => ({
    user,
    ...calcPayrollPreview(grouped.get(Number(user.id)) || [], pay),
  }));
  res.json({ period, pay, previews });
}));

// Ringkasan absensi milik sendiri (5 role yang boleh clock).
router.get('/attendance/me', auth, allow(...ATTENDANCE_ROLES), ah(async (req, res) => {
  const date = todayStr();
  const month = date.slice(0, 7);
  const settings = await getSettings();
  const [activeSession, todayRecord, todaySessions, monthSummary, recent, leaveSessions] = await Promise.all([
    activeSessionOf(req.user.id),
    one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]),
    sessionsTouchingToday(req.user.id, date),
    query("SELECT status,COUNT(*) AS total FROM attendance WHERE user_id=? AND DATE_FORMAT(date,'%Y-%m')=? GROUP BY status", [req.user.id, month]),
    query('SELECT * FROM attendance WHERE user_id=? AND date >= DATE_SUB(?, INTERVAL 6 DAY) ORDER BY date DESC', [req.user.id, date]),
    relevantSessionsForLeave(req.user.id, date),
  ]);
  const phase = buildPhase(activeSession, todaySessions, todayRecord, date);
  const blockedDates = blockedLeaveDates(leaveSessions, date);
  res.json({
    date,
    month,
    today: todayRecord || null,
    phase,
    active_session: activeSession || null,
    today_sessions: todaySessions,
    earliest_leave_date: earliestLeaveDate({ sessions: leaveSessions, today: date }),
    leave_blocked_dates: blockedDates,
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
  const [users, records, openSessions] = await Promise.all([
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
    query(
      `SELECT s.* FROM attendance_sessions s JOIN users u ON u.id=s.user_id
       WHERE s.check_out_at IS NULL AND u.active=1 AND u.role IN (${placeholders})`,
      roles,
    ),
  ]);
  const recordByUser = new Map(records.map((row) => [Number(row.user_id), row]));
  const openByUser = new Map(openSessions.map((row) => [Number(row.user_id), row]));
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
    const active = openByUser.get(Number(staff.id));
    if (active) {
      summary.hadir += 1;
      summary.sedang_kerja += 1;
      continue;
    }
    if (!rec) {
      summary.belum_tercatat += 1;
      continue;
    }
    const status = rec.status || 'hadir';
    if (status === 'hadir') {
      summary.hadir += 1;
      if (Number(rec.total_minutes || 0) > 0 || rec.check_out) summary.sudah_pulang += 1;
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
    open_sessions: openSessions,
    summary,
  });
}));

// Riwayat absensi harian (admin & owner).
router.get('/attendance', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const date = String(req.query.date || todayStr());
  const month = date.slice(0, 7);
  const settings = await getSettings();
  const [users, records, monthSummary, todaySummary, openSessions, monthHolidays, monthLeaves] = await Promise.all([
    query("SELECT id,name,role,phone,base_salary FROM users WHERE active=1 AND role<>'owner' AND role<>'super_admin' ORDER BY FIELD(role,'admin','desainer','operator_cetak','finishing','advertising'), name"),
    query('SELECT * FROM attendance WHERE date=?', [date]),
    query("SELECT user_id,status,COUNT(*) AS total FROM attendance WHERE DATE_FORMAT(date,'%Y-%m')=? GROUP BY user_id,status", [month]),
    query('SELECT status,COUNT(*) AS total FROM attendance WHERE date=? GROUP BY status', [date]),
    query('SELECT * FROM attendance_sessions WHERE check_out_at IS NULL'),
    query("SELECT id,date,name FROM attendance_holidays WHERE DATE_FORMAT(date,'%Y-%m')=? ORDER BY date", [month]),
    query(
      `SELECT a.id,a.user_id,a.date,a.status,a.note,a.leave_proof_url,u.name AS user_name
       FROM attendance a JOIN users u ON u.id=a.user_id
       WHERE DATE_FORMAT(a.date,'%Y-%m')=? AND a.status IN ('izin','sakit','cuti','libur')
       ORDER BY a.date ASC, u.name ASC`,
      [month],
    ),
  ]);
  res.json({
    users,
    records,
    open_sessions: openSessions,
    month_holidays: monthHolidays,
    month_leaves: monthLeaves,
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

// Input manual oleh admin (koreksi). reset_sessions=true menghapus sesi tanggal terkait (koreksi darurat).
router.post('/attendance', auth, allow('admin'), ah(async (req, res) => {
  const b = req.body || {};
  const userId = Number(b.user_id);
  const date = String(b.date || todayStr());
  if (!userId) return res.status(400).json({ error: 'Karyawan wajib dipilih.' });
  const status = ['hadir', 'izin', 'sakit', 'alpha', 'libur', 'cuti'].includes(b.status) ? b.status : 'hadir';
  if (b.reset_sessions) {
    const touched = await query(
      `SELECT * FROM attendance_sessions
       WHERE user_id=? AND check_in_at < ? AND (check_out_at IS NULL OR check_out_at >= ?)`,
      [userId, dayEnd(date), dayStart(date)],
    );
    const datesToRecalc = new Set([date]);
    for (const s of touched) {
      if (s.check_in_at) datesToRecalc.add(String(s.check_in_at).slice(0, 10));
      if (s.check_out_at) datesToRecalc.add(String(s.check_out_at).slice(0, 10));
    }
    await query(
      `DELETE FROM attendance_sessions
       WHERE user_id=? AND check_in_at < ? AND (check_out_at IS NULL OR check_out_at >= ?)`,
      [userId, dayEnd(date), dayStart(date)],
    );
    await query('DELETE FROM attendance WHERE user_id=? AND date=?', [userId, date]);
    for (const d of datesToRecalc) await recalculateAttendanceDays(userId, [d]);
    broadcastAttendance({
      userId, date, record: await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [userId, date]), actorId: req.user.id,
    });
    await audit(req, 'reset_absensi', 'attendance', userId, `${date} - sesi direset admin`);
    return res.json({ ok: true, record: await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [userId, date]) });
  }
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
  const today = todayStr();
  const photoUrl = fileUrl(req.file);
  const result = validateLeaveRequest({ type, start, end, note: b.note, photoUrl, today });
  if (result.error) {
    cleanupUpload(req.file);
    return res.status(400).json({ error: result.error, code: result.code || null });
  }
  const dates = result.dates;
  // Tanggal yang disentuh sesi kerja (termasuk lintas hari) tidak boleh ditandai izin/sakit/cuti.
  const sessions = await relevantSessionsForLeave(req.user.id, today);
  const blocked = new Set(blockedLeaveDates(sessions, today));
  const conflicts = dates.filter((d) => blocked.has(d));
  if (conflicts.length) {
    cleanupUpload(req.file);
    return res.status(409).json({
      error: `Tanggal ${conflicts.join(', ')} masih memiliki sesi kerja. Izin/sakit/cuti paling cepat mulai ${earliestLeaveDate({ sessions, today })}.`,
      conflict_dates: conflicts,
      earliest_leave_date: earliestLeaveDate({ sessions, today }),
    });
  }
  const placeholders = dates.map(() => '?').join(',');
  const legacyConflicts = await query(
    `SELECT date FROM attendance
     WHERE user_id=? AND date IN (${placeholders}) AND (check_in IS NOT NULL OR check_out IS NOT NULL)`,
    [req.user.id, ...dates],
  );
  if (legacyConflicts.length) {
    cleanupUpload(req.file);
    const list = legacyConflicts.map((row) => String(row.date).slice(0, 10)).join(', ');
    return res.status(409).json({
      error: `Tanggal ${list} sudah memiliki jam absensi. Minta admin mengoreksi terlebih dahulu.`,
      conflict_dates: legacyConflicts.map((row) => String(row.date).slice(0, 10)),
    });
  }
  const records = [];
  for (const date of dates) {
    await query(
      `INSERT INTO attendance (user_id,date,check_in,check_out,status,note,leave_proof_url,created_by)
       VALUES (?,?,NULL,NULL,?,?,?,NULL)
       ON DUPLICATE KEY UPDATE status=VALUES(status), note=VALUES(note),
         leave_proof_url=COALESCE(VALUES(leave_proof_url), leave_proof_url),
         check_in=NULL, check_out=NULL, check_out_date=NULL,
         session_count=0, total_minutes=0, overtime_minutes=0, meal_count=0`,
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

// Batalkan penandaan izin/sakit/cuti milik sendiri (hari ini / mendatang, belum ada jam absen/sesi).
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
  const sessionTouch = await one(
    `SELECT id FROM attendance_sessions
     WHERE user_id=? AND check_in_at < ? AND (check_out_at IS NULL OR check_out_at >= ?) LIMIT 1`,
    [req.user.id, dayEnd(dateStr), dayStart(dateStr)],
  );
  if (row.check_in || row.check_out || sessionTouch) {
    return res.status(400).json({ error: 'Sudah ada sesi/jam absensi. Hubungi admin untuk koreksi.' });
  }
  await query('DELETE FROM attendance WHERE id=?', [id]);
  broadcastAttendance({ userId: row.user_id, date: dateStr, record: null });
  await audit(req, 'batal_penandaan_absensi', 'attendance', row.user_id, `${dateStr} - ${row.status}`);
  res.json({ ok: true });
}));

// Clock in / clock out / mulai sesi baru dengan GPS + bukti bila di luar radius.
router.post('/attendance/clock', auth, allow(...ATTENDANCE_ROLES), upload.single('photo'), ah(async (req, res) => {
  const settings = await getSettings();
  const pay = normalizePaySettings(settings);
  const rawType = String(req.body?.type || 'in');
  const type = rawType === 'out' ? 'out' : rawType === 'new' ? 'new' : 'in';
  const date = todayStr();
  const [activeSession, todayRecord, todaySessions] = await Promise.all([
    activeSessionOf(req.user.id),
    one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]),
    sessionsTouchingToday(req.user.id, date),
  ]);
  const hasSessionToday = todaySessions.length > 0;

  // State machine berbasis sesi kerja: Clock In -> Clock Out -> Mulai Sesi Baru.
  const actionError = validateClockAction({ type, record: todayRecord, activeSession, hasSessionToday });
  if (actionError) {
    cleanupUpload(req.file);
    return res.status(409).json({
      error: actionError.error,
      state: actionError.state,
      record: todayRecord || null,
      phase: buildPhase(activeSession, todaySessions, todayRecord, date),
    });
  }

  const note = String(req.body?.note || '').trim().slice(0, 250);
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

  const hasGps = location.status !== 'tidak_diketahui';
  const lat = hasGps ? Number(req.body?.lat) : null;
  const lng = hasGps ? Number(req.body?.lng) : null;
  const accuracy = hasGps && req.body?.accuracy !== '' && req.body?.accuracy !== undefined
    ? Number(req.body.accuracy) : null;

  let session;
  let responseTime;
  if (type === 'out') {
    await query(
      `UPDATE attendance_sessions SET check_out_at=NOW(),
         check_out_lat=?, check_out_lng=?, check_out_accuracy=?, check_out_photo_url=?,
         check_out_location_status=?, check_out_distance_m=?, check_out_note=?
       WHERE id=?`,
      [lat, lng, accuracy, photoUrl, location.status, location.distance, note || null, activeSession.id],
    );
    session = await one('SELECT * FROM attendance_sessions WHERE id=?', [activeSession.id]);
    const stats = calcSessionStats(session.check_in_at, session.check_out_at, pay);
    await query(
      'UPDATE attendance_sessions SET duration_minutes=?, overtime_minutes=?, meal_count=? WHERE id=?',
      [stats.duration_minutes, stats.overtime_minutes, stats.meal_count, session.id],
    );
    session = await one('SELECT * FROM attendance_sessions WHERE id=?', [activeSession.id]);
    const pieces = splitSessionByDate(session.check_in_at, session.check_out_at);
    const dates = [...new Set([String(session.check_in_at).slice(0, 10), String(session.check_out_at).slice(0, 10), ...pieces.map((p) => p.date)])];
    await recalculateAttendanceDays(req.user.id, dates);
    responseTime = String(session.check_out_at).slice(11, 19);
  } else {
    const initialMeal = pay.meal_per_checkin ? 1 : 0;
    const result = await query(
      `INSERT INTO attendance_sessions
         (user_id, check_in_at, check_in_lat, check_in_lng, check_in_accuracy, check_in_photo_url,
          check_in_location_status, check_in_distance_m, check_in_note, meal_count)
       VALUES (?,NOW(),?,?,?,?,?,?,?,?)`,
      [req.user.id, lat, lng, accuracy, photoUrl, location.status, location.distance, note || null, initialMeal],
    );
    session = await one('SELECT * FROM attendance_sessions WHERE id=?', [result.insertId]);
    await recalculateAttendanceDays(req.user.id, [String(session.check_in_at).slice(0, 10)]);
    responseTime = String(session.check_in_at).slice(11, 19);
  }

  const [nextActive, nextRecord, nextSessions] = await Promise.all([
    activeSessionOf(req.user.id),
    one('SELECT * FROM attendance WHERE user_id=? AND date=?', [req.user.id, date]),
    sessionsTouchingToday(req.user.id, date),
  ]);
  const phase = buildPhase(nextActive, nextSessions, nextRecord, date);
  const outside = location.status !== 'dalam_radius';
  const actionLabel = type === 'in' ? 'masuk' : type === 'out' ? 'keluar' : 'sesi baru';
  await audit(
    req,
    outside ? 'absensi_luar_radius' : 'absensi',
    'attendance',
    req.user.id,
    `${date} - ${actionLabel} - ${location.status}`
      + (location.distance !== null ? ` - ${location.distance} m` : '')
      + (note ? ` - ${note.slice(0, 80)}` : ''),
  );
  await notifyRoles(outside ? ['admin', 'owner'] : ['admin'], {
    title: outside ? 'Absensi di luar radius' : (type === 'out' ? 'Absensi karyawan' : type === 'new' ? 'Sesi kerja baru' : 'Absensi karyawan'),
    message: `${req.user.name} ${type === 'in' ? 'clock in' : type === 'out' ? 'clock out' : 'mulai sesi baru'} pukul ${responseTime} - ${location.status}`
      + (location.distance !== null ? ` (${location.distance} m)` : '')
      + (note ? ` - ${note.slice(0, 60)}` : ''),
    type: outside ? 'warning' : 'info',
    link: '/attendance',
  });
  broadcastAttendance({ userId: req.user.id, date, record: nextRecord || null, extra: { action: type, session_id: session.id } });
  res.json({
    ok: true,
    time: responseTime,
    type,
    date,
    distance_m: location.distance,
    location_status: location.status,
    photo_url: photoUrl,
    state: phase.state,
    phase,
    session,
    record: nextRecord || null,
  });
}));

// ── Paket R: Audit/koreksi sesi absensi, kalender cuti & hari libur ──────────
function normalizeDbDateTime(value) {
  const text = String(value || '').trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text)) return `${text}:00`;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) return text;
  return null;
}

router.get('/attendance/audit', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const today = todayStr();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? String(req.query.from) : addDaysISO(today, -30);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || '')) ? String(req.query.to) : today;
  const settings = await getSettings();
  const pay = payrollPayload(settings);
  const sessions = await query(
    `SELECT s.*, u.name AS user_name, u.role
     FROM attendance_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.check_in_at < ? AND (s.check_out_at IS NULL OR s.check_out_at >= ?)
     ORDER BY s.check_in_at DESC LIMIT 300`,
    [dayEnd(to), dayStart(from)],
  );
  const thresholdMinutes = Math.round(pay.meal_threshold_hours * 60);
  const list = [];
  for (const s of sessions) {
    const flags = [];
    if (s.check_in_location_status === 'luar_radius' || s.check_out_location_status === 'luar_radius') flags.push('luar_radius');
    if (s.check_out_at && String(s.check_out_at).slice(0, 10) > String(s.check_in_at).slice(0, 10)) flags.push('lintas_hari');
    if (!s.check_out_at && String(s.check_in_at).slice(0, 10) < today) flags.push('aktif_lintas_hari');
    if (Number(s.duration_minutes || 0) > thresholdMinutes) flags.push('uang_makan_double');
    if (Number(s.overtime_minutes || 0) > 0) flags.push('lembur');
    if (req.query.flagged_only !== '0' && !flags.length) continue;
    list.push({
      ...s,
      flags,
      location_note: s.check_out_location_status === 'luar_radius' ? s.check_out_note : s.check_in_note,
    });
  }
  const summary = {
    total: list.length,
    luar_radius: list.filter((s) => s.flags.includes('luar_radius')).length,
    lintas_hari: list.filter((s) => s.flags.includes('lintas_hari') || s.flags.includes('aktif_lintas_hari')).length,
    uang_makan_double: list.filter((s) => s.flags.includes('uang_makan_double')).length,
    lembur: list.filter((s) => s.flags.includes('lembur')).length,
  };
  res.json({ from, to, sessions: list, summary, pay });
}));

router.post('/attendance/sessions/:id/correct', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const session = await one('SELECT * FROM attendance_sessions WHERE id=?', [id]);
  if (!session) return res.status(404).json({ error: 'Sesi absensi tidak ditemukan.' });
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 3) return res.status(400).json({ error: 'Alasan koreksi wajib diisi (minimal 3 karakter).' });
  const checkIn = normalizeDbDateTime(req.body?.check_in_at);
  if (!checkIn) return res.status(400).json({ error: 'Waktu masuk tidak valid.' });
  const rawOut = req.body?.check_out_at;
  const checkOut = rawOut === null || rawOut === '' || rawOut === undefined ? null : normalizeDbDateTime(rawOut);
  if (rawOut !== undefined && rawOut !== null && rawOut !== '' && !checkOut) {
    return res.status(400).json({ error: 'Waktu keluar tidak valid.' });
  }
  if (checkOut && checkOut <= checkIn) return res.status(400).json({ error: 'Waktu keluar harus setelah waktu masuk.' });
  if (!checkOut) {
    const otherOpen = await one(
      'SELECT id FROM attendance_sessions WHERE user_id=? AND check_out_at IS NULL AND id<>? LIMIT 1',
      [session.user_id, id],
    );
    if (otherOpen) return res.status(400).json({ error: 'Karyawan masih memiliki sesi aktif lain.' });
  }
  const settings = await getSettings();
  const pay = payrollPayload(settings);
  const stats = checkOut
    ? calcSessionStats(checkIn, checkOut, pay)
    : { duration_minutes: null, overtime_minutes: null, meal_count: pay.meal_per_checkin ? 1 : 0 };
  const oldDates = [
    String(session.check_in_at).slice(0, 10),
    session.check_out_at ? String(session.check_out_at).slice(0, 10) : null,
  ].filter(Boolean);
  const newDates = [String(checkIn).slice(0, 10), checkOut ? String(checkOut).slice(0, 10) : null].filter(Boolean);
  await query(
    `UPDATE attendance_sessions SET check_in_at=?, check_out_at=?, duration_minutes=?, overtime_minutes=?, meal_count=? WHERE id=?`,
    [checkIn, checkOut, stats.duration_minutes, stats.overtime_minutes, stats.meal_count, id],
  );
  await recalculateAttendanceDays(session.user_id, [...new Set([...oldDates, ...newDates])]);
  const updated = await one('SELECT * FROM attendance_sessions WHERE id=?', [id]);
  await audit(req, 'koreksi_sesi_absensi', 'attendance_sessions', id,
    `user=${session.user_id} ${session.check_in_at} -> ${checkIn}${checkOut ? ` s.d. ${checkOut}` : ''} - ${reason.slice(0, 100)}`);
  await notify({
    userId: session.user_id,
    title: 'Koreksi absensi',
    message: `Admin mengoreksi sesi absensi Anda: ${reason.slice(0, 100)}`,
    type: 'info',
    link: '/attendance',
  });
  for (const date of new Set([...oldDates, ...newDates])) {
    broadcastAttendance({
      userId: session.user_id,
      date,
      record: await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [session.user_id, date]),
      actorId: req.user.id,
    });
  }
  res.json({ ok: true, session: updated });
}));

router.post('/attendance/sessions/:id/void', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const session = await one('SELECT * FROM attendance_sessions WHERE id=?', [id]);
  if (!session) return res.status(404).json({ error: 'Sesi absensi tidak ditemukan.' });
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 3) return res.status(400).json({ error: 'Alasan penghapusan sesi wajib diisi (minimal 3 karakter).' });
  const dates = [
    String(session.check_in_at).slice(0, 10),
    session.check_out_at ? String(session.check_out_at).slice(0, 10) : null,
  ].filter(Boolean);
  await query('DELETE FROM attendance_sessions WHERE id=?', [id]);
  await recalculateAttendanceDays(session.user_id, dates);
  await audit(req, 'hapus_sesi_absensi', 'attendance_sessions', id,
    `user=${session.user_id} ${session.check_in_at} - ${reason.slice(0, 100)}`);
  await notify({
    userId: session.user_id,
    title: 'Sesi absensi dihapus admin',
    message: `Sesi absensi ${String(session.check_in_at).slice(0, 16)} dihapus admin. Alasan: ${reason.slice(0, 100)}`,
    type: 'warning',
    link: '/attendance',
  });
  for (const date of dates) {
    broadcastAttendance({
      userId: session.user_id,
      date,
      record: await one('SELECT * FROM attendance WHERE user_id=? AND date=?', [session.user_id, date]),
      actorId: req.user.id,
    });
  }
  res.json({ ok: true });
}));

router.get('/attendance/holidays', auth, allow(...ATTENDANCE_ROLES, 'admin', 'owner'), ah(async (req, res) => {
  const year = String(req.query.year || todayStr().slice(0, 4));
  const month = String(req.query.month || '');
  if (/^\d{4}$/.test(year) && /^\d{2}$/.test(month)) {
    const rows = await query("SELECT id,date,name FROM attendance_holidays WHERE DATE_FORMAT(date,'%Y-%m')=? ORDER BY date", [`${year}-${month}`]);
    return res.json({ holidays: rows });
  }
  const rows = await query("SELECT id,date,name FROM attendance_holidays WHERE YEAR(date)=? ORDER BY date", [year]);
  res.json({ holidays: rows });
}));

router.post('/attendance/holidays', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const date = String(req.body?.date || '').trim();
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Format tanggal hari libur harus YYYY-MM-DD.' });
  if (!name) return res.status(400).json({ error: 'Nama hari libur wajib diisi.' });
  const exists = await one('SELECT id FROM attendance_holidays WHERE date=?', [date]);
  if (exists) return res.status(409).json({ error: 'Tanggal tersebut sudah tercatat sebagai hari libur.' });
  const result = await query('INSERT INTO attendance_holidays (date,name,created_by) VALUES (?,?,?)', [date, name, req.user.id]);
  await audit(req, 'tambah_hari_libur', 'attendance_holidays', result.insertId, `${date} - ${name}`);
  await notifyRoles(ATTENDANCE_SSE_ROLES, {
    title: 'Hari libur baru',
    message: `${date}: ${name}`,
    type: 'info',
    link: '/attendance',
  });
  broadcast({ type: 'attendance:settings', targetRoles: ATTENDANCE_SSE_ROLES, at: new Date().toISOString() });
  res.status(201).json({ holiday: await one('SELECT * FROM attendance_holidays WHERE id=?', [result.insertId]) });
}));

router.delete('/attendance/holidays/:id', auth, allow('admin', 'owner'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const row = await one('SELECT * FROM attendance_holidays WHERE id=?', [id]);
  if (!row) return res.status(404).json({ error: 'Hari libur tidak ditemukan.' });
  await query('DELETE FROM attendance_holidays WHERE id=?', [id]);
  await audit(req, 'hapus_hari_libur', 'attendance_holidays', id, `${String(row.date).slice(0, 10)} - ${row.name}`);
  broadcast({ type: 'attendance:settings', targetRoles: ATTENDANCE_SSE_ROLES, at: new Date().toISOString() });
  res.json({ ok: true });
}));

export default router;

// Dipakai modul lain bila perlu membaca kunci lokasi.
export { LOCATION_KEYS, PAYROLL_KEYS };
