// Logika absensi berbasis lokasi — fungsi murni agar mudah diuji.
export const ATTENDANCE_ROLES = ['admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'];
export const LOCATION_STATUS = { INSIDE: 'dalam_radius', OUTSIDE: 'luar_radius', UNKNOWN: 'tidak_diketahui' };
export const ATTENDANCE_STATUSES = ['hadir', 'izin', 'sakit', 'alpha', 'libur', 'cuti'];
export const LEAVE_STATUSES = ['izin', 'sakit', 'cuti'];
export const MAX_LEAVE_DAYS = 30;
export const DIVISION_ROLES = ['admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'];

const STATUS_LABEL = {
  hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpha: 'Alpha', libur: 'Libur', cuti: 'Cuti',
};

const hm = (time) => String(time || '').slice(0, 5);

/** Fase absensi harian dari satu record (state machine masuk -> pulang). */
export function attendancePhase(record) {
  if (!record) {
    return { state: 'belum_masuk', canClockIn: true, canClockOut: false, label: 'Belum absen masuk' };
  }
  const status = record.status || 'hadir';
  if (LEAVE_STATUSES.includes(status) || status === 'libur') {
    return { state: status, canClockIn: false, canClockOut: false, label: STATUS_LABEL[status] || status };
  }
  if (record.check_in && record.check_out) {
    return { state: 'sudah_pulang', canClockIn: false, canClockOut: false, label: 'Absensi selesai' };
  }
  if (record.check_in) {
    return { state: 'sudah_masuk', canClockIn: false, canClockOut: true, label: 'Sedang kerja' };
  }
  return { state: 'belum_masuk', canClockIn: true, canClockOut: false, label: 'Belum absen masuk' };
}

/** Validasi urutan Clock In / Clock Out (murni). Null bila boleh. */
export function validateClockAction({ type, record, activeSession = null, hasSessionToday = false } = {}) {
  if (!['in', 'out', 'new'].includes(type)) {
    return { state: 'invalid', error: 'Jenis absensi tidak valid.' };
  }
  // Bila ada sesi aktif → hanya Clock Out yang boleh.
  if (activeSession) {
    if (type === 'out') return null;
    return { state: 'sedang_bekerja', error: 'Masih ada sesi kerja aktif. Tekan Clock Out terlebih dahulu.' };
  }
  // Tanpa sesi aktif: blokir hari yang tercatat izin/sakit/cuti/libur.
  if (record && (LEAVE_STATUSES.includes(record.status) || record.status === 'libur')) {
    const label = STATUS_LABEL[record.status] || record.status;
    return { state: record.status, error: `Hari ini tercatat ${label}. Absen masuk/pulang tidak tersedia.` };
  }
  if (type === 'out') {
    if (hasSessionToday) {
      return { state: 'sudah_pulang', error: 'Sesi kerja hari ini sudah selesai. Tekan Mulai Sesi Baru bila bekerja lagi.' };
    }
    return { state: 'belum_masuk', error: 'Tidak ada sesi kerja aktif. Silakan Clock In atau Mulai Sesi Baru terlebih dahulu.' };
  }
  if (type === 'in') {
    if (hasSessionToday) {
      return { state: 'sudah_pulang', error: 'Anda sudah menyelesaikan sesi hari ini. Gunakan tombol Mulai Sesi Baru.' };
    }
    if (record?.check_in && !hasSessionToday) {
      return { state: 'sudah_masuk', error: `Anda sudah Clock In pukul ${hm(record.check_in)}. Tekan Clock Out saat pulang.` };
    }
    return null;
  }
  // type === 'new'
  if (!hasSessionToday) {
    return { state: 'belum_masuk', error: 'Belum ada sesi selesai hari ini. Gunakan tombol Clock In untuk memulai.' };
  }
  return null;
}

function parseISODate(value) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [y, m, d] = text.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

/** Daftar tanggal inklusif YYYY-MM-DD dari start s.d. end (maks maxDays). */
export function dateRange(start, end, maxDays = MAX_LEAVE_DAYS) {
  const s = parseISODate(start);
  const e = parseISODate(end);
  if (!s || !e) return { error: 'Format tanggal tidak valid (YYYY-MM-DD).' };
  if (s > e) return { error: 'Tanggal selesai harus sama atau setelah tanggal mulai.' };
  const days = Math.round((e - s) / 86400000) + 1;
  if (days > maxDays) return { error: `Rentang tanggal maksimal ${maxDays} hari.` };
  const dates = [];
  for (let i = 0; i < days; i += 1) {
    dates.push(new Date(s.getTime() + i * 86400000).toISOString().slice(0, 10));
  }
  return { dates };
}

/** Validasi penandaan izin/sakit/cuti oleh staf (murni). */
export function validateLeaveRequest({ type, start, end, note, photoUrl, today, earliest }) {
  if (!LEAVE_STATUSES.includes(type)) {
    return { error: 'Jenis penandaan harus izin, sakit, atau cuti.' };
  }
  const noteText = String(note || '').trim();
  if (noteText.length < 3) return { error: 'Keterangan wajib diisi (minimal 3 karakter).' };
  if (type === 'sakit' && !photoUrl) {
    return { error: 'Lampiran bukti sakit wajib diunggah (surat dokter/foto).', code: 'proof_required' };
  }
  const minDate = earliest || today;
  if (minDate && start < minDate) {
    if (today && minDate > today) {
      return { error: `Tanggal mulai paling cepat ${minDate} karena masih ada sesi kerja / absen hari ini.`, code: 'earliest_date', earliest: minDate };
    }
    return { error: 'Tanggal mulai tidak boleh sebelum hari ini. Hubungi admin untuk koreksi tanggal lampau.' };
  }
  const range = dateRange(start, end);
  if (range.error) return range;
  return { dates: range.dates, note: noteText.slice(0, 250) };
}

// ── Paket O: sesi kerja, lembur, uang makan, payroll & izin ──────────────────
export const PAY_MODES = ['sessions', 'overtime'];
export const DEFAULT_PAY_SETTINGS = {
  pay_mode: 'sessions',
  normal_hours: 8,
  meal_threshold_hours: 10,
  hourly_rate: null,
  overtime_rate: null,
  meal_allowance: null,
  meal_per_checkin: true,
  meal_bonus_enabled: true,
};

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const clampHours = (value, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(24, Math.max(0.5, n));
};

/** Normalisasi pengaturan payroll/lembur/uang makan dari setting mentah. */
export function normalizePaySettings(raw = {}) {
  const mode = String(raw.attendance_pay_mode || raw.pay_mode || 'sessions').toLowerCase();
  return {
    pay_mode: PAY_MODES.includes(mode) ? mode : 'sessions',
    normal_hours: clampHours(raw.attendance_normal_hours ?? raw.normal_hours, DEFAULT_PAY_SETTINGS.normal_hours),
    meal_threshold_hours: clampHours(raw.attendance_meal_threshold_hours ?? raw.meal_threshold_hours, DEFAULT_PAY_SETTINGS.meal_threshold_hours),
    hourly_rate: toNumberOrNull(raw.attendance_hourly_rate ?? raw.hourly_rate),
    overtime_rate: toNumberOrNull(raw.attendance_overtime_rate ?? raw.overtime_rate),
    meal_allowance: toNumberOrNull(raw.attendance_meal_allowance ?? raw.meal_allowance),
    meal_per_checkin: String(raw.attendance_meal_per_checkin ?? (raw.meal_per_checkin ?? '1')) !== '0'
      && raw.meal_per_checkin !== false,
    meal_bonus_enabled: String(raw.attendance_meal_bonus_enabled ?? (raw.meal_bonus_enabled ?? '1')) !== '0'
      && raw.meal_bonus_enabled !== false,
  };
}

const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

export function parseDbTime(value) {
  if (!value) return null;
  if (value instanceof Date) return new Date(value.getTime());
  const text = String(value).trim();
  const iso = text.includes('T') ? text : text.replace(' ', 'T');
  const withZone = /Z|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(withZone);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function addDaysISO(iso, n) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function calcSessionStats(checkIn, checkOut, settings = DEFAULT_PAY_SETTINGS) {
  const start = parseDbTime(checkIn);
  const end = parseDbTime(checkOut);
  if (!start || !end) return { duration_minutes: 0, overtime_minutes: 0, meal_count: 0 };
  const duration = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
  const cfg = settings.pay_mode ? settings : normalizePaySettings(settings);
  const overtime = Math.max(0, duration - Math.round(cfg.normal_hours * 60));
  let meal = 0;
  if (cfg.meal_per_checkin) meal += 1;
  if (cfg.meal_bonus_enabled && duration > Math.round(cfg.meal_threshold_hours * 60)) meal += 1;
  return { duration_minutes: duration, overtime_minutes: overtime, meal_count: meal };
}

/** Pecah satu sesi menjadi porsi menit per tanggal kalender (tampilan rekap harian). */
export function splitSessionByDate(checkIn, checkOut) {
  const start = parseDbTime(checkIn);
  const end = parseDbTime(checkOut);
  if (!start || !end || end <= start) return [];
  const pieces = [];
  let cursor = new Date(start.getTime());
  const guard = 0;
  while (cursor < end) {
    const dayStart = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate()));
    const nextDay = new Date(dayStart.getTime() + 86400000);
    const sliceEnd = end < nextDay ? end : nextDay;
    const minutes = Math.max(0, Math.round((sliceEnd.getTime() - cursor.getTime()) / 60000));
    if (minutes > 0) pieces.push({ date: dayStart.toISOString().slice(0, 10), minutes });
    cursor = sliceEnd;
    if (pieces.length > 400 + guard) break;
  }
  return pieces;
}

/** Tanggal-tanggal yang disentuh sesi (untuk blokir izin/sakit/cuti). */
export function blockedLeaveDates(sessions = [], today) {
  const dates = new Set();
  for (const session of sessions) {
    if (!session?.check_in_at) continue;
    const start = parseDbTime(session.check_in_at);
    const end = session.check_out_at ? parseDbTime(session.check_out_at) : (today ? parseDbTime(`${today}T00:00:00Z`) : new Date());
    if (!start || !end) continue;
    let day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
    const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
    let guard = 0;
    while (day <= last && guard < 370) {
      dates.add(day.toISOString().slice(0, 10));
      day = new Date(day.getTime() + 86400000);
      guard += 1;
    }
  }
  return [...dates].sort();
}

export function earliestLeaveDate({ sessions = [], today }) {
  const blocked = blockedLeaveDates(sessions, today);
  const relevant = blocked.filter((d) => d >= today);
  if (!relevant.length) return today;
  const latest = relevant[relevant.length - 1];
  return addDaysISO(latest, 1);
}

/** Hitungan pratinjau payroll dari daftar sesi (mode sessions / overtime). */
export function calcPayrollPreview(sessions = [], settings = DEFAULT_PAY_SETTINGS) {
  const cfg = settings.pay_mode ? settings : normalizePaySettings(settings);
  let totalMinutes = 0;
  let overtimeMinutes = 0;
  let mealCount = 0;
  let closedSessions = 0;
  for (const session of sessions) {
    if (!session?.check_in_at || !session?.check_out_at) continue;
    closedSessions += 1;
    const stats = calcSessionStats(session.check_in_at, session.check_out_at, cfg);
    totalMinutes += stats.duration_minutes;
    overtimeMinutes += stats.overtime_minutes;
    mealCount += stats.meal_count;
  }
  const totalHours = round2(totalMinutes / 60);
  const overtimeHours = round2(overtimeMinutes / 60);
  const normalMinutes = Math.max(0, totalMinutes - (cfg.pay_mode === 'overtime' ? overtimeMinutes : 0));
  const normalHours = round2(normalMinutes / 60);

  const mealAmount = cfg.meal_allowance !== null ? round2(mealCount * cfg.meal_allowance) : null;
  const workAmount = cfg.hourly_rate !== null ? round2(totalHours * cfg.hourly_rate) : null;
  const overtimeAmount = cfg.pay_mode === 'overtime' && cfg.overtime_rate !== null
    ? round2(overtimeHours * cfg.overtime_rate)
    : (cfg.pay_mode === 'overtime' && cfg.hourly_rate !== null ? round2(overtimeHours * cfg.hourly_rate) : null);

  let suggested = 0;
  let hasComponent = false;
  if (cfg.pay_mode === 'overtime') {
    if (overtimeAmount !== null) { suggested += overtimeAmount; hasComponent = true; }
  } else if (workAmount !== null) {
    suggested += workAmount;
    hasComponent = true;
  }
  if (mealAmount !== null) { suggested += mealAmount; hasComponent = true; }

  return {
    pay_mode: cfg.pay_mode,
    total_sessions: closedSessions,
    total_minutes: totalMinutes,
    total_hours: totalHours,
    normal_minutes: normalMinutes,
    normal_hours: normalHours,
    overtime_minutes: overtimeMinutes,
    overtime_hours: overtimeHours,
    meal_count: mealCount,
    settings: cfg,
    hourly_rate: cfg.hourly_rate,
    overtime_rate: cfg.overtime_rate,
    meal_allowance: cfg.meal_allowance,
    work_amount: workAmount,
    overtime_amount: overtimeAmount,
    meal_amount: mealAmount,
    suggested_allowance: hasComponent ? round2(suggested) : null,
    missing_settings: [
      ...(cfg.pay_mode === 'overtime' && cfg.overtime_rate === null && cfg.hourly_rate === null ? ['overtime_rate'] : []),
      ...(cfg.pay_mode === 'sessions' && cfg.hourly_rate === null ? ['hourly_rate'] : []),
      ...(cfg.meal_allowance === null ? ['meal_allowance'] : []),
    ],
  };
}

// Jarak dua koordinat (meter) memakai formula Haversine.
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2) - toRad(lat1);
  const dLng = toRad(lng2) - toRad(lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function parseCoordinate(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

export function isOfficeConfigured(settings = {}) {
  return parseCoordinate(settings.attendance_office_lat, -90, 90) !== null
    && parseCoordinate(settings.attendance_office_lng, -180, 180) !== null;
}

/**
 * Menentukan status lokasi absensi.
 * @returns {{ status: string, distance: number|null, reason: string|null }}
 */
export function evaluateLocation({ lat, lng, accuracy }, settings = {}) {
  const officeLat = parseCoordinate(settings.attendance_office_lat, -90, 90);
  const officeLng = parseCoordinate(settings.attendance_office_lng, -180, 180);
  const radius = Number(settings.attendance_office_radius_m || 100);
  const maxAccuracy = Number(settings.attendance_accuracy_max_m || 100);

  const pointLat = parseCoordinate(lat, -90, 90);
  const pointLng = parseCoordinate(lng, -180, 180);
  if (pointLat === null || pointLng === null) {
    return { status: LOCATION_STATUS.UNKNOWN, distance: null, reason: 'Koordinat perangkat tidak tersedia.' };
  }
  if (officeLat === null || officeLng === null) {
    return { status: LOCATION_STATUS.UNKNOWN, distance: null, reason: 'Lokasi kantor belum diatur owner.' };
  }
  const accuracyValue = Number(accuracy);
  if (Number.isFinite(accuracyValue) && accuracyValue > maxAccuracy) {
    return { status: LOCATION_STATUS.UNKNOWN, distance: null, reason: `Akurasi GPS ${Math.round(accuracyValue)} m melebihi batas ${maxAccuracy} m.` };
  }
  const distance = Math.round(haversineMeters(officeLat, officeLng, pointLat, pointLng));
  if (distance <= radius) {
    return { status: LOCATION_STATUS.INSIDE, distance, reason: null };
  }
  return { status: LOCATION_STATUS.OUTSIDE, distance, reason: `Berada ${distance} m dari kantor (radius ${radius} m).` };
}

/** Validasi bukti wajib untuk absensi di luar radius / tanpa GPS. */
export function validateProof({ status, note, photoUrl }) {
  if (status === LOCATION_STATUS.INSIDE) return null;
  const text = String(note || '').trim();
  if (text.length < 10) return 'Keterangan wajib diisi minimal 10 karakter untuk absensi di luar radius / tanpa GPS.';
  if (!photoUrl) return 'Foto lokasi wajib diunggah untuk absensi di luar radius / tanpa GPS.';
  return null;
}
