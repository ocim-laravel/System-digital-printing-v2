import { describe, it, expect } from 'vitest';
import {
  haversineMeters, evaluateLocation, validateProof, parseCoordinate, isOfficeConfigured,
  attendancePhase, validateClockAction, dateRange, validateLeaveRequest,
  LOCATION_STATUS,
} from '../server/attendance.js';

const OFFICE = { attendance_office_lat: '-7.9666', attendance_office_lng: '112.6326', attendance_office_radius_m: '150', attendance_accuracy_max_m: '100' };

describe('haversineMeters', () => {
  it('jarak titik yang sama = 0', () => {
    expect(haversineMeters(-7.9666, 112.6326, -7.9666, 112.6326)).toBe(0);
  });
  it('menghitung jarak ±111 km untuk selisih 1 derajat lintang', () => {
    const distance = haversineMeters(0, 0, 1, 0);
    expect(distance).toBeGreaterThan(110000);
    expect(distance).toBeLessThan(112000);
  });
  it('simetris', () => {
    const a = haversineMeters(-7.9, 112.6, -7.95, 112.65);
    const b = haversineMeters(-7.95, 112.65, -7.9, 112.6);
    expect(Math.abs(a - b)).toBeLessThan(0.01);
  });
});

describe('parseCoordinate', () => {
  it('menerima nilai valid', () => expect(parseCoordinate('-7.9666', -90, 90)).toBeCloseTo(-7.9666));
  it('menolak di luar rentang', () => expect(parseCoordinate('120', -90, 90)).toBeNull());
  it('menolak kosong', () => expect(parseCoordinate('', -90, 90)).toBeNull());
  it('menolak teks', () => expect(parseCoordinate('abc', -90, 90)).toBeNull());
});

describe('evaluateLocation', () => {
  it('dalam radius (tepat di kantor)', () => {
    const result = evaluateLocation({ lat: -7.9666, lng: 112.6326, accuracy: 10 }, OFFICE);
    expect(result.status).toBe(LOCATION_STATUS.INSIDE);
    expect(result.distance).toBe(0);
  });
  it('tepat pada batas radius dianggap dalam radius', () => {
    // ±0.001349 derajat lintang ≈ 150 m
    const result = evaluateLocation({ lat: -7.9666 + 0.001349, lng: 112.6326, accuracy: 5 }, OFFICE);
    expect(result.status).toBe(LOCATION_STATUS.INSIDE);
  });
  it('di luar radius', () => {
    const result = evaluateLocation({ lat: -7.95, lng: 112.65, accuracy: 10 }, OFFICE);
    expect(result.status).toBe(LOCATION_STATUS.OUTSIDE);
    expect(result.distance).toBeGreaterThan(150);
  });
  it('akurasi buruk → tidak diketahui', () => {
    const result = evaluateLocation({ lat: -7.9666, lng: 112.6326, accuracy: 500 }, OFFICE);
    expect(result.status).toBe(LOCATION_STATUS.UNKNOWN);
    expect(result.distance).toBeNull();
  });
  it('tanpa koordinat → tidak diketahui', () => {
    expect(evaluateLocation({}, OFFICE).status).toBe(LOCATION_STATUS.UNKNOWN);
    expect(evaluateLocation({ lat: '', lng: '' }, OFFICE).status).toBe(LOCATION_STATUS.UNKNOWN);
  });
  it('kantor belum diatur → tidak diketahui', () => {
    const result = evaluateLocation({ lat: -7.9666, lng: 112.6326, accuracy: 10 }, {});
    expect(result.status).toBe(LOCATION_STATUS.UNKNOWN);
    expect(result.reason).toMatch(/kantor belum diatur/i);
  });
});

describe('validateProof', () => {
  it('dalam radius tidak wajib bukti', () => {
    expect(validateProof({ status: LOCATION_STATUS.INSIDE, note: '', photoUrl: null })).toBeNull();
  });
  it('luar radius tanpa keterangan ditolak', () => {
    expect(validateProof({ status: LOCATION_STATUS.OUTSIDE, note: 'pendek', photoUrl: '/x.jpg' })).toMatch(/keterangan/i);
  });
  it('luar radius tanpa foto ditolak', () => {
    expect(validateProof({ status: LOCATION_STATUS.OUTSIDE, note: 'Kunjungan klien di luar kantor', photoUrl: null })).toMatch(/foto/i);
  });
  it('luar radius lengkap diterima', () => {
    expect(validateProof({ status: LOCATION_STATUS.OUTSIDE, note: 'Kunjungan klien di luar kantor', photoUrl: '/x.jpg' })).toBeNull();
  });
  it('tanpa GPS wajib bukti juga', () => {
    expect(validateProof({ status: LOCATION_STATUS.UNKNOWN, note: '', photoUrl: null })).toMatch(/keterangan/i);
  });
});

describe('isOfficeConfigured', () => {
  it('true bila lat & lng valid', () => expect(isOfficeConfigured(OFFICE)).toBe(true));
  it('false bila kosong', () => expect(isOfficeConfigured({})).toBe(false));
});

describe('attendancePhase', () => {
  it('belum ada record → belum_masuk, boleh Clock In', () => {
    const phase = attendancePhase(null);
    expect(phase.state).toBe('belum_masuk');
    expect(phase.canClockIn).toBe(true);
    expect(phase.canClockOut).toBe(false);
  });
  it('sudah Clock In → hanya Clock Out yang boleh', () => {
    const phase = attendancePhase({ status: 'hadir', check_in: '08:02:00', check_out: null });
    expect(phase.state).toBe('sudah_masuk');
    expect(phase.canClockIn).toBe(false);
    expect(phase.canClockOut).toBe(true);
  });
  it('sudah Clock Out → keduanya tidak boleh', () => {
    const phase = attendancePhase({ status: 'hadir', check_in: '08:02:00', check_out: '17:05:00' });
    expect(phase.state).toBe('sudah_pulang');
    expect(phase.canClockIn).toBe(false);
    expect(phase.canClockOut).toBe(false);
  });
  it('izin/sakit/cuti/libur memblokir kedua tombol', () => {
    for (const status of ['izin', 'sakit', 'cuti', 'libur']) {
      const phase = attendancePhase({ status });
      expect(phase.state).toBe(status);
      expect(phase.canClockIn).toBe(false);
      expect(phase.canClockOut).toBe(false);
    }
  });
});

describe('validateClockAction', () => {
  it('Clock Out sebelum Clock In ditolak', () => {
    const err = validateClockAction({ type: 'out', record: null });
    expect(err.state).toBe('belum_masuk');
    expect(err.error).toMatch(/Clock In terlebih dahulu/i);
  });
  it('Clock In kedua ditolak', () => {
    const err = validateClockAction({ type: 'in', record: { status: 'hadir', check_in: '08:00:00' } });
    expect(err.state).toBe('sudah_masuk');
    expect(err.error).toMatch(/sudah Clock In/i);
  });
  it('Clock Out kedua ditolak', () => {
    const err = validateClockAction({ type: 'out', record: { status: 'hadir', check_in: '08:00:00', check_out: '17:00:00' } });
    expect(err.state).toBe('sudah_pulang');
    expect(err.error).toMatch(/sudah Clock Out/i);
  });
  it('urutan sah tidak menghasilkan error', () => {
    expect(validateClockAction({ type: 'in', record: null })).toBeNull();
    expect(validateClockAction({ type: 'in', record: { status: 'hadir', check_in: null } })).toBeNull();
    expect(validateClockAction({ type: 'out', record: { status: 'hadir', check_in: '08:00:00', check_out: null } })).toBeNull();
  });
  it('record izin/cuti memblokir clock', () => {
    const err = validateClockAction({ type: 'in', record: { status: 'cuti' } });
    expect(err.state).toBe('cuti');
    expect(err.error).toMatch(/Cuti/i);
  });
  it('jenis tidak valid ditolak', () => {
    expect(validateClockAction({ type: 'x', record: null }).error).toMatch(/tidak valid/i);
  });
});

describe('dateRange', () => {
  it('rentang inklusif beberapa hari', () => {
    expect(dateRange('2026-12-15', '2026-12-17').dates).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
  });
  it('satu hari', () => {
    expect(dateRange('2026-12-15', '2026-12-15').dates).toEqual(['2026-12-15']);
  });
  it('selesai sebelum mulai ditolak', () => {
    expect(dateRange('2026-12-17', '2026-12-15').error).toMatch(/setelah/i);
  });
  it('format tidak valid ditolak', () => {
    expect(dateRange('2026-02-31', '2026-03-01').error).toMatch(/tidak valid/i);
    expect(dateRange('15-12-2026', '2026-12-16').error).toMatch(/tidak valid/i);
  });
  it('melebihi batas 30 hari ditolak', () => {
    expect(dateRange('2026-12-01', '2027-01-05').error).toMatch(/maksimal 30/i);
  });
});

describe('validateLeaveRequest', () => {
  const base = { type: 'izin', start: '2026-12-15', end: '2026-12-16', note: 'Keperluan keluarga', photoUrl: null, today: '2026-12-15' };
  it('izin tanpa lampiran diterima', () => {
    const result = validateLeaveRequest(base);
    expect(result.error).toBeUndefined();
    expect(result.dates).toEqual(['2026-12-15', '2026-12-16']);
  });
  it('cuti diterima', () => {
    const result = validateLeaveRequest({ ...base, type: 'cuti', note: 'Cuti tahunan' });
    expect(result.error).toBeUndefined();
  });
  it('sakit tanpa lampiran ditolak', () => {
    const result = validateLeaveRequest({ ...base, type: 'sakit' });
    expect(result.error).toMatch(/wajib diunggah/i);
    expect(result.code).toBe('proof_required');
  });
  it('sakit dengan lampiran diterima', () => {
    const result = validateLeaveRequest({ ...base, type: 'sakit', photoUrl: '/uploads/attendance/surat.jpg' });
    expect(result.error).toBeUndefined();
  });
  it('jenis tidak dikenal ditolak', () => {
    expect(validateLeaveRequest({ ...base, type: 'libur' }).error).toMatch(/izin, sakit, atau cuti/i);
  });
  it('keterangan wajib', () => {
    expect(validateLeaveRequest({ ...base, note: ' ' }).error).toMatch(/Keterangan wajib/i);
  });
  it('tanggal lampau ditolak', () => {
    const result = validateLeaveRequest({ ...base, start: '2026-12-14', end: '2026-12-14', today: '2026-12-15' });
    expect(result.error).toMatch(/sebelum hari ini/i);
  });
});
