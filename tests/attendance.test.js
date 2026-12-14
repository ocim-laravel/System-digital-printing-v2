import { describe, it, expect } from 'vitest';
import {
  haversineMeters, evaluateLocation, validateProof, parseCoordinate, isOfficeConfigured,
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
