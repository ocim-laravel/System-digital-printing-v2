import { describe, it, expect } from 'vitest';
import {
  haversineMeters, evaluateLocation, validateProof, parseCoordinate, isOfficeConfigured,
  attendancePhase, validateClockAction, dateRange, validateLeaveRequest,
  normalizePaySettings, calcSessionStats, splitSessionByDate, blockedLeaveDates, earliestLeaveDate,
  calcPayrollPreview,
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

describe('validateClockAction (sesi kerja)', () => {
  it('Clock Out tanpa sesi aktif ditolak', () => {
    const err = validateClockAction({ type: 'out', record: null });
    expect(err.state).toBe('belum_masuk');
    expect(err.error).toMatch(/Tidak ada sesi kerja aktif/i);
  });
  it('Clock In saat masih ada sesi aktif ditolak', () => {
    const err = validateClockAction({ type: 'in', activeSession: { id: 1 }, hasSessionToday: true });
    expect(err.state).toBe('sedang_bekerja');
    expect(err.error).toMatch(/sesi kerja aktif/i);
  });
  it('Clock Out saat ada sesi aktif diizinkan', () => {
    expect(validateClockAction({ type: 'out', activeSession: { id: 1 }, record: { status: 'hadir', check_in: '08:00:00' } })).toBeNull();
  });
  it('Clock In kedua setelah sesi selesai ditolak → harus Mulai Sesi Baru', () => {
    const err = validateClockAction({ type: 'in', record: { status: 'hadir', check_in: '08:00:00', check_out: '17:00:00' }, hasSessionToday: true });
    expect(err.state).toBe('sudah_pulang');
    expect(err.error).toMatch(/Mulai Sesi Baru/i);
  });
  it('Mulai Sesi Baru diizinkan setelah ada sesi selesai hari ini', () => {
    expect(validateClockAction({ type: 'new', record: { status: 'hadir', check_in: '08:00:00', check_out: '17:00:00' }, hasSessionToday: true })).toBeNull();
  });
  it('Mulai Sesi Baru ditolak bila belum ada sesi hari ini', () => {
    const err = validateClockAction({ type: 'new', record: null, hasSessionToday: false });
    expect(err.state).toBe('belum_masuk');
    expect(err.error).toMatch(/Clock In/i);
  });
  it('Clock In pertama tanpa sesi diizinkan', () => {
    expect(validateClockAction({ type: 'in', record: null, activeSession: null, hasSessionToday: false })).toBeNull();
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

describe('sesi kerja: durasi, lembur, uang makan', () => {
  it('normalizePaySettings default & parsing', () => {
    const cfg = normalizePaySettings({});
    expect(cfg.pay_mode).toBe('sessions');
    expect(cfg.normal_hours).toBe(8);
    expect(cfg.meal_threshold_hours).toBe(10);
    expect(cfg.meal_allowance).toBeNull();
    const custom = normalizePaySettings({
      attendance_pay_mode: 'overtime', attendance_normal_hours: '7', attendance_meal_threshold_hours: '9',
      attendance_hourly_rate: '25000', attendance_overtime_rate: '40000', attendance_meal_allowance: '15000',
    });
    expect(custom.pay_mode).toBe('overtime');
    expect(custom.normal_hours).toBe(7);
    expect(custom.meal_allowance).toBe(15000);
  });

  it('calcSessionStats: sesi 7 jam → tanpa lembur, 1 uang makan', () => {
    const stats = calcSessionStats('2026-12-15 07:00:00', '2026-12-15 14:00:00', normalizePaySettings({}));
    expect(stats.duration_minutes).toBe(420);
    expect(stats.overtime_minutes).toBe(0);
    expect(stats.meal_count).toBe(1);
  });
  it('calcSessionStats: sesi 11 jam → lembur 3 jam & uang makan 2', () => {
    const stats = calcSessionStats('2026-12-15 07:00:00', '2026-12-15 18:00:00', normalizePaySettings({}));
    expect(stats.duration_minutes).toBe(660);
    expect(stats.overtime_minutes).toBe(180);
    expect(stats.meal_count).toBe(2);
  });
  it('calcSessionStats: tepat 10 jam belum dapat tambahan uang makan (lebih dari 10)', () => {
    const stats = calcSessionStats('2026-12-15 07:00:00', '2026-12-15 17:00:00', normalizePaySettings({}));
    expect(stats.duration_minutes).toBe(600);
    expect(stats.meal_count).toBe(1);
  });

  it('splitSessionByDate memecah sesi lintas hari per tanggal kalender', () => {
    const pieces = splitSessionByDate('2026-12-15 07:00:00', '2026-12-16 08:00:00');
    expect(pieces).toEqual([
      { date: '2026-12-15', minutes: 17 * 60 },
      { date: '2026-12-16', minutes: 8 * 60 },
    ]);
  });

  it('blockedLeaveDates mencakup tanggal yang disentuh sesi lintas hari', () => {
    const dates = blockedLeaveDates([
      { check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-16 08:00:00' },
    ], '2026-12-16');
    expect(dates).toEqual(['2026-12-15', '2026-12-16']);
  });
  it('blockedLeaveDates sesi aktif memblokir sampai hari ini', () => {
    const dates = blockedLeaveDates([
      { check_in_at: '2026-12-14 22:00:00', check_out_at: null },
    ], '2026-12-16');
    expect(dates).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
  });
  it('earliestLeaveDate: sudah sesi hari ini → besok; sesi lintas hari sampai besok → lusa', () => {
    expect(earliestLeaveDate({ sessions: [{ check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-15 17:00:00' }], today: '2026-12-15' })).toBe('2026-12-16');
    expect(earliestLeaveDate({ sessions: [{ check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-16 08:00:00' }], today: '2026-12-16' })).toBe('2026-12-17');
    expect(earliestLeaveDate({ sessions: [], today: '2026-12-15' })).toBe('2026-12-15');
  });

  it('calcPayrollPreview mode overtime: lembur & uang makan dihitung per sesi utuh', () => {
    const cfg = normalizePaySettings({
      attendance_pay_mode: 'overtime', attendance_hourly_rate: '20000', attendance_overtime_rate: '30000', attendance_meal_allowance: '15000',
    });
    const sessions = [
      { check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-16 08:00:00' }, // 25j → lembur 17j, makan 2
      { check_in_at: '2026-12-16 14:00:00', check_out_at: '2026-12-16 17:00:00' }, // 3j → lembur 0, makan 1
    ];
    const preview = calcPayrollPreview(sessions, cfg);
    expect(preview.total_sessions).toBe(2);
    expect(preview.total_minutes).toBe(28 * 60);
    expect(preview.overtime_minutes).toBe(17 * 60);
    expect(preview.meal_count).toBe(3);
    expect(preview.overtime_amount).toBe(17 * 30000);
    expect(preview.meal_amount).toBe(3 * 15000);
    expect(preview.suggested_allowance).toBe(17 * 30000 + 3 * 15000);
  });

  it('calcPayrollPreview mode sessions: total jam × nominal per jam + uang makan', () => {
    const cfg = normalizePaySettings({
      attendance_pay_mode: 'sessions', attendance_hourly_rate: '20000', attendance_meal_allowance: '15000',
    });
    const sessions = [{ check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-15 17:00:00' }]; // 10j, makan 1
    const preview = calcPayrollPreview(sessions, cfg);
    expect(preview.work_amount).toBe(10 * 20000);
    expect(preview.overtime_amount).toBeNull();
    expect(preview.meal_amount).toBe(15000);
    expect(preview.suggested_allowance).toBe(10 * 20000 + 15000);
  });

  it('calcPayrollPreview tanpa nominal: suggested null & daftar kekurangan', () => {
    const preview = calcPayrollPreview([{ check_in_at: '2026-12-15 07:00:00', check_out_at: '2026-12-15 17:00:00' }], normalizePaySettings({}));
    expect(preview.suggested_allowance).toBeNull();
    expect(preview.missing_settings).toContain('hourly_rate');
    expect(preview.missing_settings).toContain('meal_allowance');
  });

  it('validateLeaveRequest mendukung earliest_date', () => {
    const result = validateLeaveRequest({
      type: 'izin', start: '2026-12-15', end: '2026-12-15', note: 'Keperluan', photoUrl: null,
      today: '2026-12-15', earliest: '2026-12-16',
    });
    expect(result.error).toMatch(/paling cepat 2026-12-16/i);
    expect(result.code).toBe('earliest_date');
  });
});
