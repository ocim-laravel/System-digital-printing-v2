import type { Attendance } from './types';

export type AttendanceState =
  | 'belum_masuk'
  | 'sudah_masuk'
  | 'sedang_bekerja'
  | 'sudah_pulang'
  | 'izin'
  | 'sakit'
  | 'cuti'
  | 'libur';

export function formatMinutes(totalMinutes?: number | null): string {
  const total = Math.max(0, Math.round(Number(totalMinutes || 0)));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}j ${minutes}m`;
}

export const LEAVE_STATUSES: string[] = ['izin', 'sakit', 'cuti'];

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  hadir: { label: 'Hadir', tone: 'green' },
  izin: { label: 'Izin', tone: 'blue' },
  sakit: { label: 'Sakit', tone: 'amber' },
  alpha: { label: 'Alpha', tone: 'red' },
  libur: { label: 'Libur', tone: 'gray' },
  cuti: { label: 'Cuti', tone: 'indigo' },
};

export function statusMeta(status?: string | null) {
  return STATUS_META[String(status || 'hadir')] || { label: String(status || '-'), tone: 'gray' };
}

export function attendanceState(record?: Attendance | null): {
  state: AttendanceState;
  canClockIn: boolean;
  canClockOut: boolean;
  canNewSession?: boolean;
  label: string;
} {
  if (!record) {
    return { state: 'belum_masuk', canClockIn: true, canClockOut: false, label: 'Belum absen masuk' };
  }
  const status = record.status || 'hadir';
  if (LEAVE_STATUSES.includes(status) || status === 'libur') {
    return {
      state: status as AttendanceState,
      canClockIn: false,
      canClockOut: false,
      label: statusMeta(status).label,
    };
  }
  if (record.check_in && record.check_out) {
    return { state: 'sudah_pulang', canClockIn: false, canClockOut: false, canNewSession: true, label: 'Absensi selesai' };
  }
  if (record.check_in) {
    return { state: 'sudah_masuk', canClockIn: false, canClockOut: true, label: 'Sedang kerja' };
  }
  return { state: 'belum_masuk', canClockIn: true, canClockOut: false, label: 'Belum absen masuk' };
}

/** Durasi kerja "Xj Ym" dari dua jam HH:MM[:SS]; kosong bila belum lengkap. */
export function durationLabel(checkIn?: string | null, checkOut?: string | null): string {
  if (!checkIn || !checkOut) return '';
  const toMinutes = (value: string) => {
    const [h, m] = String(value).split(':').map(Number);
    return (Number(h) || 0) * 60 + (Number(m) || 0);
  };
  let diff = toMinutes(checkOut) - toMinutes(checkIn);
  if (diff < 0) diff += 24 * 60;
  const hours = Math.floor(diff / 60);
  const minutes = diff % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}j ${minutes}m`;
}

export function todayLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
