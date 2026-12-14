// Logika absensi berbasis lokasi — fungsi murni agar mudah diuji.
export const ATTENDANCE_ROLES = ['admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'];
export const LOCATION_STATUS = { INSIDE: 'dalam_radius', OUTSIDE: 'luar_radius', UNKNOWN: 'tidak_diketahui' };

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
