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
export function validateClockAction({ type, record }) {
  if (type !== 'in' && type !== 'out') {
    return { state: 'invalid', error: 'Jenis absensi tidak valid.' };
  }
  if (record && (LEAVE_STATUSES.includes(record.status) || record.status === 'libur')) {
    const label = STATUS_LABEL[record.status] || record.status;
    return { state: record.status, error: `Hari ini tercatat ${label}. Absen masuk/pulang tidak tersedia.` };
  }
  if (type === 'in') {
    if (record?.check_in) {
      return {
        state: 'sudah_masuk',
        error: `Anda sudah Clock In pukul ${hm(record.check_in)}. Tekan Clock Out saat pulang.`,
      };
    }
    return null;
  }
  if (!record?.check_in) {
    return { state: 'belum_masuk', error: 'Silakan Clock In terlebih dahulu sebelum Clock Out.' };
  }
  if (record?.check_out) {
    return { state: 'sudah_pulang', error: `Anda sudah Clock Out pukul ${hm(record.check_out)}.` };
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
export function validateLeaveRequest({ type, start, end, note, photoUrl, today }) {
  if (!LEAVE_STATUSES.includes(type)) {
    return { error: 'Jenis penandaan harus izin, sakit, atau cuti.' };
  }
  const noteText = String(note || '').trim();
  if (noteText.length < 3) return { error: 'Keterangan wajib diisi (minimal 3 karakter).' };
  if (type === 'sakit' && !photoUrl) {
    return { error: 'Lampiran bukti sakit wajib diunggah (surat dokter/foto).', code: 'proof_required' };
  }
  if (today && start < today) {
    return { error: 'Tanggal mulai tidak boleh sebelum hari ini. Hubungi admin untuk koreksi tanggal lampau.' };
  }
  const range = dateRange(start, end);
  if (range.error) return range;
  return { dates: range.dates, note: noteText.slice(0, 250) };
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
