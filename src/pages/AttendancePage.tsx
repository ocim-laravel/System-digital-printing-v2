import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck, Camera, CheckCircle2, Clock, LogIn, LogOut, MapPin, RefreshCw, Save, Settings, Trash2,
  UserCheck, Users, UserX, XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Attendance, AttendanceOffice, AttendanceSession, User } from '../lib/types';
import { fmtDate, fmtDateTime, fmtTime, ROLE_LABEL, todayISO } from '../lib/format';
import {
  LEAVE_STATUSES, attendanceState, durationLabel, formatMinutes, statusMeta,
} from '../lib/attendance';
import { LOCATION_LABEL, dataUrlToBlob, haversineMeters, mapsLink, type LocationStatus } from '../lib/geo';
import { compressImageToDataUrl } from '../lib/imageCompressor';
import { useRealtime } from '../lib/realtime';
import {
  Avatar, Badge, Button, Empty, ErrorState, Field, Modal, PageHeader, PageLoader, SearchBox, Skeleton, Thumb,
} from '../components/ui';

const CLOCK_ROLES = ['admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'];
const MANAGE_ROLES = ['admin', 'owner', 'super_admin'];
const LOCATION_ROLES = ['owner', 'super_admin'];

interface AttendanceData {
  users: User[];
  records: Attendance[];
  open_sessions?: AttendanceSession[];
  month_holidays?: Array<{ id: number; date: string; name: string }>;
  month_leaves?: Array<{ id: number; user_id: number; date: string; status: string; note?: string | null; leave_proof_url?: string | null; user_name: string }>;
  date: string;
  month: string;
  month_summary: Array<{ user_id: number; status: string; total: number }>;
  today_summary: Array<{ status: string; total: number }>;
  location: AttendanceOffice;
}

interface AuditSession extends AttendanceSession {
  user_name: string;
  role?: string;
  flags: string[];
  location_note?: string | null;
}

interface AuditData {
  from: string;
  to: string;
  sessions: AuditSession[];
  summary: { total: number; luar_radius: number; lintas_hari: number; uang_makan_double: number; lembur: number };
}

interface PhaseInfo {
  state: string;
  canClockIn: boolean;
  canClockOut: boolean;
  canNewSession?: boolean;
  cross_day?: boolean;
  label: string;
}

interface MyAttendance {
  date: string;
  month: string;
  today: Attendance | null;
  phase?: PhaseInfo;
  active_session?: AttendanceSession | null;
  today_sessions?: AttendanceSession[];
  earliest_leave_date?: string;
  leave_blocked_dates?: string[];
  month_summary: Array<{ status: string; total: number }>;
  recent: Attendance[];
  location: AttendanceOffice;
}

interface GpsState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  lat?: number;
  lng?: number;
  accuracy?: number;
  message?: string;
}

const STATUS = [
  { key: 'hadir', label: 'Hadir', tone: 'green' },
  { key: 'izin', label: 'Izin', tone: 'blue' },
  { key: 'sakit', label: 'Sakit', tone: 'amber' },
  { key: 'alpha', label: 'Alpha', tone: 'red' },
  { key: 'libur', label: 'Libur', tone: 'gray' },
  { key: 'cuti', label: 'Cuti', tone: 'indigo' },
];

const LEAVE_OPTIONS: Array<{ key: 'izin' | 'sakit' | 'cuti'; label: string; hint: string }> = [
  { key: 'izin', label: 'Izin', hint: 'Keperluan pribadi / keluarga / dinas luar' },
  { key: 'sakit', label: 'Sakit', hint: 'Wajib lampirkan surat dokter / bukti' },
  { key: 'cuti', label: 'Cuti', hint: 'Cuti terjadwal' },
];

const sessionTime = (value?: string | null) => (value ? String(value).slice(11, 16) : '-');
const sessionDate = (value?: string | null) => (value ? String(value).slice(0, 10) : '');

function locationBadge(status?: string | null) {
  if (status === 'dalam_radius') return <Badge tone="green" dot>Dalam radius</Badge>;
  if (status === 'luar_radius') return <Badge tone="amber" dot>Luar radius</Badge>;
  if (status === 'tidak_diketahui') return <Badge tone="red" dot>Lokasi tidak diketahui</Badge>;
  return <Badge tone="gray">Tanpa data lokasi</Badge>;
}

export default function AttendancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canManage = MANAGE_ROLES.includes(user?.role || '');
  const canClock = CLOCK_ROLES.includes(user?.role || '');
  const canManageLocation = LOCATION_ROLES.includes(user?.role || '');

  const [data, setData] = useState<AttendanceData | null>(null);
  const [mine, setMine] = useState<MyAttendance | null>(null);
  const [date, setDate] = useState(todayISO());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<number, { check_in: string; check_out: string; status: string; note: string }>>({});
  const [saving, setSaving] = useState('');
  const [clocking, setClocking] = useState('');
  const [gps, setGps] = useState<GpsState>({ status: 'idle' });
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<{ dataUrl: string; name: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState(false);
  const [lastSync, setLastSync] = useState('');
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [audit, setAudit] = useState<AuditData | null>(null);
  const [holidayForm, setHolidayForm] = useState({ date: todayISO(), name: '' });
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [sessionAction, setSessionAction] = useState<{
    mode: 'correct' | 'void';
    session: AuditSession;
    check_in_at: string;
    check_out_at: string;
    reason: string;
  } | null>(null);
  const [sessionSaving, setSessionSaving] = useState(false);
  const [leaveForm, setLeaveForm] = useState<{ type: 'izin' | 'sakit' | 'cuti'; date_start: string; date_end: string; note: string }>({
    type: 'izin', date_start: todayISO(), date_end: todayISO(), note: '',
  });
  const [leaveFile, setLeaveFile] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const dirtyRef = useRef<Set<number>>(new Set());
  const syncTimer = useRef<number | null>(null);

  const office = (canManage ? data?.location : mine?.location) || mine?.location || data?.location || null;
  const today = mine?.today ?? (canManage ? data?.records.find((row) => row.user_id === user?.id) || null : null);
  const phase: PhaseInfo = mine?.phase || attendanceState(today);
  const leaveActive = LEAVE_STATUSES.includes(phase.state) || phase.state === 'libur';
  const activeSession = mine?.active_session || null;
  const todaySessions = mine?.today_sessions || [];
  const earliestLeave = mine?.earliest_leave_date || todayISO();

  const distance = useMemo(() => {
    if (gps.status !== 'ready' || !office || !office.configured) return null;
    const lat = Number(office.lat);
    const lng = Number(office.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || gps.lat === undefined || gps.lng === undefined) return null;
    return Math.round(haversineMeters(lat, lng, gps.lat, gps.lng));
  }, [gps, office]);

  const radius = Number(office?.radius_m || 100);
  const insideRadius = gps.status === 'ready' && Boolean(office?.configured) && distance !== null && distance <= radius;
  const outside = distance !== null && distance > radius;
  const noGps = gps.status !== 'ready';
  const needsProof = !insideRadius;
  const proofReady = !needsProof || (note.trim().length >= 10 && Boolean(photo));

  const load = useCallback(async (opts: { silent?: boolean; preserveDirty?: boolean } = {}) => {
    const { silent = false, preserveDirty = false } = opts;
    if (!silent) {
      setLoadError('');
      setLoading(true);
    }
    try {
      if (canManage) {
        const monthStart = `${date.slice(0, 7)}-01`;
        const [result, auditResult] = await Promise.all([
          api<AttendanceData>(`/api/attendance?date=${date}`),
          api<AuditData>(`/api/attendance/audit?from=${monthStart}&to=${date}`).catch(() => null),
        ]);
        setData(result);
        if (auditResult) setAudit(auditResult);
        setDrafts((prev) => {
          const next: Record<number, { check_in: string; check_out: string; status: string; note: string }> = {};
          for (const staff of result.users) {
            if (preserveDirty && dirtyRef.current.has(staff.id) && prev[staff.id]) {
              next[staff.id] = prev[staff.id];
              continue;
            }
            const record = result.records.find((r) => r.user_id === staff.id);
            next[staff.id] = {
              check_in: record?.check_in ? String(record.check_in).slice(0, 5) : '',
              check_out: record?.check_out ? String(record.check_out).slice(0, 5) : '',
              status: record?.status || 'hadir',
              note: record?.note || '',
            };
          }
          return next;
        });
      }
      if (canClock) {
        setMine(await api<MyAttendance>('/api/attendance/me'));
      }
      setLastSync(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      if (!preserveDirty) {
        dirtyRef.current.clear();
        setPendingUpdate(false);
      }
    } catch (error) {
      if (!silent) {
        setLoadError((error as Error).message);
        toast.error('Gagal memuat absensi', (error as Error).message);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canClock, canManage, date, toast]);

  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  useEffect(() => { void load(); }, [load]);

  const scheduleSilentSync = useCallback(() => {
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      const preserve = dirtyRef.current.size > 0;
      if (preserve) setPendingUpdate(true);
      void loadRef.current({ silent: true, preserveDirty: preserve });
    }, 250);
  }, []);

  // Realtime: patch state lokal dulu, lalu sinkron senyap (tanpa refresh halaman).
  useRealtime((event) => {
    if (event.type === 'attendance:updated') {
      const rec = (event.record || null) as Attendance | null;
      const evDate = String(event.date || '').slice(0, 10);
      const evUserId = Number(event.userId);

      setMine((prev) => {
        if (!prev || evUserId !== Number(user?.id)) return prev;
        if (rec) {
          const recDate = String(rec.date).slice(0, 10);
          const recent = [rec, ...prev.recent.filter((row) => String(row.date).slice(0, 10) !== recDate)]
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
            .slice(0, 7);
          const nextToday = evDate === prev.date ? rec : prev.today;
          return { ...prev, today: nextToday, recent, phase: attendanceState(nextToday) };
        }
        const recent = prev.recent.filter((row) => String(row.date).slice(0, 10) !== evDate);
        const nextToday = evDate === prev.date ? null : prev.today;
        return { ...prev, today: nextToday, recent, phase: attendanceState(nextToday) };
      });

      setData((prev) => {
        if (!prev || evDate !== prev.date) return prev;
        const records = rec
          ? [...prev.records.filter((row) => Number(row.user_id) !== Number(rec.user_id)), rec]
          : prev.records.filter((row) => Number(row.user_id) !== evUserId);
        return { ...prev, records };
      });

      setDrafts((prev) => {
        if (evDate !== date || dirtyRef.current.has(evUserId)) return prev;
        const nextDraft = rec
          ? {
            check_in: rec.check_in ? String(rec.check_in).slice(0, 5) : '',
            check_out: rec.check_out ? String(rec.check_out).slice(0, 5) : '',
            status: rec.status || 'hadir',
            note: rec.note || '',
          }
          : { check_in: '', check_out: '', status: 'hadir', note: '' };
        return { ...prev, [evUserId]: nextDraft };
      });

      scheduleSilentSync();
      return;
    }
    if (event.type === 'attendance:settings' && event.office) {
      const incoming = event.office as AttendanceOffice;
      const apply = (loc: AttendanceOffice): AttendanceOffice => ({
        ...loc,
        ...incoming,
        configured: Boolean(event.configured),
        accuracy_max_m: (event.accuracy_max_m as string | number | undefined) ?? loc.accuracy_max_m,
      });
      setMine((prev) => (prev ? { ...prev, location: apply(prev.location) } : prev));
      setData((prev) => (prev ? { ...prev, location: apply(prev.location) } : prev));
    }
  }, [date, scheduleSilentSync, user?.id]);

  // Fallback polling + refresh saat tab kembali aktif.
  useEffect(() => {
    const refreshSilent = () => {
      if (document.visibilityState !== 'visible') return;
      const preserve = dirtyRef.current.size > 0;
      void loadRef.current({ silent: true, preserveDirty: preserve });
    };
    const timer = window.setInterval(refreshSilent, 45000);
    document.addEventListener('visibilitychange', refreshSilent);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshSilent);
      if (syncTimer.current) window.clearTimeout(syncTimer.current);
    };
  }, []);

  const requestLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGps({ status: 'error', message: 'Perangkat/browser ini tidak mendukung GPS.' });
      return;
    }
    if (!window.isSecureContext) {
      setGps({
        status: 'error',
        message: 'GPS hanya aktif pada HTTPS atau localhost. Buka aplikasi lewat https:// atau http://localhost:3000.',
      });
      return;
    }
    setGps({ status: 'loading' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          status: 'ready',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Izin lokasi ditolak. Aktifkan izin lokasi, lalu isi keterangan & foto.'
          : error.code === error.TIMEOUT
            ? 'Waktu membaca GPS habis. Coba lagi atau isi keterangan & foto.'
            : 'Lokasi tidak dapat dibaca. Isi keterangan & foto untuk melanjutkan.';
        setGps({ status: 'error', message });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }, []);

  useEffect(() => {
    if (!canClock) return;
    requestLocation();
  }, [canClock, requestLocation]);

  const pickPhoto = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setPreparing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 1024, 0.8);
      setPhoto({ dataUrl, name: file.name });
    } catch (error) {
      toast.error('Gagal memproses foto', (error as Error).message);
    } finally {
      setPreparing(false);
    }
  };

  const clock = async (type: 'in' | 'out' | 'new') => {
    if (leaveActive) {
      toast.warning('Hari ini tercatat ' + statusMeta(today?.status).label, 'Clock In/Out tidak tersedia.');
      return;
    }
    if (type === 'in' && !phase.canClockIn) {
      toast.warning('Tidak bisa Clock In', phase.state === 'sedang_bekerja'
        ? 'Masih ada sesi kerja aktif. Tekan Clock Out saat pulang.'
        : 'Anda sudah menyelesaikan sesi hari ini. Gunakan tombol Mulai Sesi Baru.');
      return;
    }
    if (type === 'out' && !phase.canClockOut) {
      toast.warning('Belum bisa Clock Out', 'Tidak ada sesi kerja aktif. Silakan Clock In terlebih dahulu.');
      return;
    }
    if (type === 'new' && !phase.canNewSession) {
      toast.warning('Belum bisa mulai sesi baru', 'Selesaikan sesi aktif / Clock In terlebih dahulu.');
      return;
    }
    if (!proofReady) {
      toast.warning('Bukti belum lengkap', 'Isi keterangan minimal 10 karakter dan unggah foto lokasi.');
      return;
    }
    setClocking(type);
    try {
      const form = new FormData();
      form.append('type', type);
      if (gps.status === 'ready' && gps.lat !== undefined && gps.lng !== undefined) {
        form.append('lat', String(gps.lat));
        form.append('lng', String(gps.lng));
        if (gps.accuracy !== undefined) form.append('accuracy', String(gps.accuracy));
      }
      if (needsProof) {
        if (note.trim()) form.append('note', note.trim());
        if (photo) form.append('photo', dataUrlToBlob(photo.dataUrl), photo.name || 'lokasi.jpg');
      }
      const result = await api<{ time: string; location_status: string; distance_m: number | null }>('/api/attendance/clock', {
        method: 'POST',
        body: form,
      });
      toast.success(
        type === 'in' ? 'Clock in berhasil' : type === 'out' ? 'Clock out berhasil' : 'Sesi baru dimulai',
        `Pukul ${result.time} • ${LOCATION_LABEL[result.location_status as LocationStatus] || result.location_status}`
          + (result.distance_m !== null ? ` (${result.distance_m} m)` : ''),
      );
      setNote('');
      setPhoto(null);
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal absen', (error as Error).message);
      await load({ silent: true });
    } finally {
      setClocking('');
    }
  };

  const openLeave = () => {
    const earliest = earliestLeave || todayISO();
    setLeaveForm({ type: 'izin', date_start: earliest, date_end: earliest, note: '' });
    setLeaveFile(null);
    setLeaveOpen(true);
  };

  const submitLeave = async () => {
    if (!leaveForm.date_start) {
      toast.warning('Tanggal mulai wajib diisi');
      return;
    }
    const dateEnd = leaveForm.date_end || leaveForm.date_start;
    if (dateEnd < leaveForm.date_start) {
      toast.warning('Tanggal selesai tidak boleh sebelum tanggal mulai');
      return;
    }
    if (leaveForm.note.trim().length < 3) {
      toast.warning('Keterangan wajib diisi', 'Minimal 3 karakter.');
      return;
    }
    if (leaveForm.type === 'sakit' && !leaveFile) {
      toast.warning('Lampiran sakit wajib', 'Unggah surat dokter atau bukti sakit.');
      return;
    }
    setLeaveSaving(true);
    try {
      const form = new FormData();
      form.append('type', leaveForm.type);
      form.append('date_start', leaveForm.date_start);
      form.append('date_end', dateEnd);
      form.append('note', leaveForm.note.trim());
      if (leaveFile) form.append('photo', leaveFile);
      await api('/api/attendance/leave', { method: 'POST', body: form });
      const label = statusMeta(leaveForm.type).label;
      toast.success(`${label} disimpan`, `${leaveForm.date_start}${dateEnd !== leaveForm.date_start ? ` s.d. ${dateEnd}` : ''}`);
      setLeaveOpen(false);
      setLeaveFile(null);
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal menyimpan penandaan', (error as Error).message);
      await load({ silent: true });
    } finally {
      setLeaveSaving(false);
    }
  };

  const cancelLeave = async (id: number) => {
    try {
      await api(`/api/attendance/leave/${id}`, { method: 'DELETE' });
      toast.success('Penandaan dibatalkan');
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal membatalkan penandaan', (error as Error).message);
    }
  };

  const updateDraft = (staffId: number, patch: Partial<{ check_in: string; check_out: string; status: string; note: string }>) => {
    dirtyRef.current.add(staffId);
    setDrafts((prev) => ({
      ...prev,
      [staffId]: {
        ...(prev[staffId] || { check_in: '', check_out: '', status: 'hadir', note: '' }),
        ...patch,
      },
    }));
  };

  const saveRow = async (staff: User) => {
    const draft = drafts[staff.id];
    if (!draft) return;
    setSaving(`row-${staff.id}`);
    try {
      await api('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({ user_id: staff.id, date, check_in: draft.check_in || null, check_out: draft.check_out || null, status: draft.status, note: draft.note }),
      });
      dirtyRef.current.delete(staff.id);
      toast.success('Absensi disimpan', `${staff.name} • ${draft.status}`);
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal menyimpan absensi', (error as Error).message);
    } finally { setSaving(''); }
  };

  const applyPending = async () => {
    dirtyRef.current.clear();
    setPendingUpdate(false);
    await load({ silent: true });
    toast.success('Pembaruan absensi diterapkan');
  };

  const saveHoliday = async () => {
    if (!holidayForm.date || !holidayForm.name.trim()) {
      toast.warning('Tanggal dan nama hari libur wajib diisi');
      return;
    }
    setHolidaySaving(true);
    try {
      await api('/api/attendance/holidays', { method: 'POST', body: JSON.stringify({ date: holidayForm.date, name: holidayForm.name.trim() }) });
      toast.success('Hari libur ditambahkan', holidayForm.name.trim());
      setHolidayForm({ date: holidayForm.date, name: '' });
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal menambah hari libur', (error as Error).message);
    } finally { setHolidaySaving(false); }
  };

  const removeHoliday = async (id: number, name: string) => {
    if (!window.confirm(`Hapus hari libur "${name}"?`)) return;
    try {
      await api(`/api/attendance/holidays/${id}`, { method: 'DELETE' });
      toast.success('Hari libur dihapus');
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal menghapus hari libur', (error as Error).message);
    }
  };

  const openSessionAction = (mode: 'correct' | 'void', session: AuditSession) => {
    setSessionAction({
      mode,
      session,
      check_in_at: String(session.check_in_at).slice(0, 16).replace(' ', 'T'),
      check_out_at: session.check_out_at ? String(session.check_out_at).slice(0, 16).replace(' ', 'T') : '',
      reason: '',
    });
  };

  const submitSessionAction = async () => {
    if (!sessionAction) return;
    if (sessionAction.reason.trim().length < 3) {
      toast.warning('Alasan wajib diisi (minimal 3 karakter)');
      return;
    }
    setSessionSaving(true);
    try {
      if (sessionAction.mode === 'correct') {
        await api(`/api/attendance/sessions/${sessionAction.session.id}/correct`, {
          method: 'POST',
          body: JSON.stringify({
            check_in_at: sessionAction.check_in_at,
            check_out_at: sessionAction.check_out_at || null,
            reason: sessionAction.reason.trim(),
          }),
        });
        toast.success('Sesi absensi dikoreksi', sessionAction.session.user_name);
      } else {
        await api(`/api/attendance/sessions/${sessionAction.session.id}/void`, {
          method: 'POST',
          body: JSON.stringify({ reason: sessionAction.reason.trim() }),
        });
        toast.success('Sesi absensi dihapus', sessionAction.session.user_name);
      }
      setSessionAction(null);
      await load({ silent: true });
    } catch (error) {
      toast.error('Gagal memproses koreksi sesi', (error as Error).message);
    } finally { setSessionSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat absensi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { void load(); }} />;

  const filtered = (() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) => u.name.toLowerCase().includes(q) || (ROLE_LABEL[u.role] || '').toLowerCase().includes(q));
  })();

  const monthCount = (userId: number, status: string) =>
    Number(data?.month_summary.find((row) => row.user_id === userId && row.status === status)?.total || 0);

  const staffRows = (data?.users || []).map((staff) => ({
    staff,
    record: data?.records.find((row) => row.user_id === staff.id) || null,
    active: data?.open_sessions?.find((row) => Number(row.user_id) === Number(staff.id)) || null,
  }));
  const present = staffRows.filter((row) => row.record?.status === 'hadir' || row.active).length;
  const workingCount = staffRows.filter((row) => Boolean(row.active)).length;
  const izinCount = staffRows.filter((row) => row.record?.status === 'izin').length;
  const sakitCount = staffRows.filter((row) => row.record?.status === 'sakit').length;
  const cutiCount = staffRows.filter((row) => row.record?.status === 'cuti').length;
  const alphaCount = staffRows.filter((row) => row.record?.status === 'alpha').length;
  const unrecordedCount = staffRows.filter((row) => !row.record).length;

  const duration = durationLabel(today?.check_in, today?.check_out);
  const monthDays = (() => {
    const [y, m] = date.slice(0, 7).split('-').map(Number);
    const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: total }, (_, i) => `${date.slice(0, 7)}-${String(i + 1).padStart(2, '0')}`);
  })();
  const holidayByDate: Record<string, { id: number; name: string }> = {};
  for (const h of data?.month_holidays || []) holidayByDate[String(h.date).slice(0, 10)] = { id: h.id, name: h.name };
  const leavesByDate: Record<string, Array<{ id: number; user_name: string; status: string; note?: string | null }>> = {};
  for (const l of data?.month_leaves || []) {
    const key = String(l.date).slice(0, 10);
    if (!leavesByDate[key]) leavesByDate[key] = [];
    leavesByDate[key].push(l);
  }
  const sessionBadgeTone = (flag: string) => flag === 'luar_radius' ? 'amber' : flag === 'lintas_hari' || flag === 'aktif_lintas_hari' ? 'indigo' : flag === 'uang_makan_double' ? 'green' : 'blue';
  const sessionFlagLabel: Record<string, string> = {
    luar_radius: 'Luar radius', lintas_hari: 'Lintas hari', aktif_lintas_hari: 'Aktif lintas hari',
    uang_makan_double: 'Uang makan double', lembur: 'Lembur',
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Kehadiran"
        title="Absensi Karyawan"
        subtitle={canManage ? 'Rekap kehadiran harian dan bulanan seluruh divisi.' : 'Catat kehadiran Anda dengan lokasi GPS.'}
        actions={(
          <div className="row-gap">
            {canManageLocation && (
              <Button variant="secondary" icon={<Settings size={16} />} onClick={() => navigate('/attendance/settings')}>Lokasi Kantor</Button>
            )}
            <Button variant="ghost" size="sm" icon={<RefreshCw size={15} />} onClick={() => { void load({ silent: true }); }}>
              Muat ulang
            </Button>
          </div>
        )}
      />

      {canClock && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><MapPin size={17} /> Absensi Saya</h3>
              <p>
                {fmtDate(mine?.date || todayISO(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                {lastSync ? ` • Diperbarui ${lastSync}` : ''}
              </p>
            </div>
            <div className="row-gap">
              {activeSession && (
                <Badge tone="green" dot>
                  Sedang kerja{sessionDate(activeSession.check_in_at) < (mine?.date || todayISO()) ? ' (lintas hari)' : ''}
                  {' '}• Masuk {sessionTime(activeSession.check_in_at)}
                  {sessionDate(activeSession.check_in_at) < (mine?.date || todayISO()) ? ` (${fmtDate(sessionDate(activeSession.check_in_at), { day: 'numeric', month: 'short' })})` : ''}
                </Badge>
              )}
              {!activeSession && today?.check_in && <Badge tone="green"><CheckCircle2 size={12} /> Masuk {fmtTime(today.check_in)}</Badge>}
              {!activeSession && today?.check_out && <Badge tone="blue"><CheckCircle2 size={12} /> Keluar {fmtTime(today.check_out)}</Badge>}
              {!activeSession && today?.total_minutes ? (
                <Badge tone="indigo"><Clock size={12} /> Durasi {formatMinutes(today.total_minutes)}</Badge>
              ) : (!activeSession && duration ? <Badge tone="indigo"><Clock size={12} /> Durasi {duration}</Badge> : null)}
              {LEAVE_STATUSES.includes(today?.status || '') && (
                <Badge tone={statusMeta(today?.status).tone}>{statusMeta(today?.status).label}</Badge>
              )}
            </div>
          </div>

          {leaveActive && (
            <div className="alert alert-amber">
              <CalendarCheck size={17} />
              <span>
                Hari ini tercatat <b>{statusMeta(today?.status).label}</b>
                {today?.note ? ` — ${today.note}` : ''}. Clock In/Out tidak tersedia.
                {today?.leave_proof_url ? ' Bukti terlampir.' : ''}
              </span>
            </div>
          )}

          <div className="attendance-self-grid">
            <div className={`attendance-gps ${gps.status === 'ready' ? 'ok' : gps.status === 'error' ? 'bad' : ''}`}>
              <div className="attendance-gps-head">
                {gps.status === 'ready' ? <CheckCircle2 size={16} /> : gps.status === 'error' ? <XCircle size={16} /> : <Clock size={16} />}
                <strong>
                  {gps.status === 'loading' ? 'Membaca lokasi…'
                    : gps.status === 'ready' ? 'Lokasi terbaca'
                      : gps.status === 'error' ? 'Lokasi tidak tersedia' : 'Menunggu lokasi'}
                </strong>
              </div>
              {gps.status === 'loading' ? <Skeleton lines={2} /> : null}
              {gps.status === 'ready' && (
                <div className="attendance-gps-meta">
                  <span>{gps.lat?.toFixed(6)}, {gps.lng?.toFixed(6)}</span>
                  <span>Akurasi ±{gps.accuracy} m</span>
                  {office?.configured && distance !== null && (
                    <span className={outside ? 'text-danger' : 'text-success'}>
                      {distance} m dari {office.label || 'kantor'} (radius {radius} m)
                    </span>
                  )}
                  {!office?.configured && <span className="text-danger">Lokasi kantor belum diatur owner.</span>}
                </div>
              )}
              {gps.status === 'error' && <p className="attendance-gps-error">{gps.message}</p>}
              <div className="row-gap">
                <Button size="sm" variant="secondary" icon={<MapPin size={14} />} onClick={requestLocation} loading={gps.status === 'loading'}>
                  {gps.status === 'ready' ? 'Perbarui lokasi' : 'Ambil lokasi'}
                </Button>
                {mapsLink(gps.lat, gps.lng) && (
                  <a className="btn btn-ghost btn-sm" href={mapsLink(gps.lat, gps.lng) as string} target="_blank" rel="noreferrer">
                    Buka di Maps
                  </a>
                )}
              </div>
            </div>

            <div className="attendance-form">
              {!leaveActive && insideRadius && (
                <div className="alert alert-teal">
                  <CheckCircle2 size={16} />
                  <span>
                    Anda berada <b>di dalam radius</b> {office?.label || 'kantor'} ({distance} m). Keterangan &amp; foto tidak diperlukan.
                  </span>
                </div>
              )}
              {!leaveActive && needsProof && (
                <>
                  <div className="alert alert-amber">
                    <XCircle size={16} />
                    <span>
                      {noGps ? 'GPS tidak tersedia. ' : ''}
                      {outside ? 'Anda di luar radius kantor. ' : ''}
                      {!office?.configured && !noGps && !outside ? 'Lokasi kantor belum diatur. ' : ''}
                      Wajib mengisi <b>keterangan</b> (min. 10 karakter) dan <b>foto lokasi</b>.
                    </span>
                  </div>
                  <Field label="Keterangan" hint="Wajib: jelaskan alasan/tujuan berada di luar kantor.">
                    <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: kunjungan klien di Jl. Soekarno-Hatta" />
                  </Field>
                  <div className="attendance-photo-row">
                    <input
                      ref={photoInput}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      hidden
                      onChange={(e) => { void pickPhoto(e.target.files); e.target.value = ''; }}
                    />
                    <Button size="sm" variant="secondary" icon={<Camera size={14} />} loading={preparing} onClick={() => photoInput.current?.click()}>
                      {photo ? 'Ganti foto' : 'Ambil foto lokasi'}
                    </Button>
                    {photo && (
                      <div className="attendance-photo-preview">
                        <img src={photo.dataUrl} alt="Foto lokasi" />
                        <button type="button" className="icon-btn danger" onClick={() => setPhoto(null)} aria-label="Hapus foto"><XCircle size={14} /></button>
                      </div>
                    )}
                  </div>
                </>
              )}
              <div className="row-gap">
                <Button
                  icon={<LogIn size={16} />}
                  loading={clocking === 'in'}
                  disabled={!phase.canClockIn || leaveActive || !proofReady}
                  onClick={() => clock('in')}
                >
                  Clock In
                </Button>
                <Button
                  variant="secondary"
                  icon={<LogOut size={16} />}
                  loading={clocking === 'out'}
                  disabled={!phase.canClockOut || leaveActive || !proofReady}
                  onClick={() => clock('out')}
                >
                  Clock Out
                </Button>
                {(phase.canNewSession || phase.state === 'sudah_pulang') && (
                  <Button
                    variant="soft"
                    icon={<LogIn size={16} />}
                    loading={clocking === 'new'}
                    disabled={!phase.canNewSession || leaveActive || !proofReady}
                    onClick={() => clock('new')}
                  >
                    Mulai Sesi Baru
                  </Button>
                )}
                <Button variant="ghost" icon={<CalendarCheck size={16} />} onClick={openLeave}>
                  Ajukan Izin / Sakit / Cuti
                </Button>
              </div>
              {leaveActive && (
                <p className="muted small">Hari ini tercatat {statusMeta(today?.status).label}. Tombol Clock In/Out dinonaktifkan.</p>
              )}
              {!leaveActive && phase.state === 'sedang_bekerja' && (
                <p className="muted small">
                  Sesi kerja aktif{activeSession ? ` sejak ${sessionTime(activeSession.check_in_at)}${sessionDate(activeSession.check_in_at) < (mine?.date || todayISO()) ? ' (lintas hari)' : ''}` : ''}.
                  {' '}Tekan Clock Out saat pulang; tombol Clock In nonaktif.
                </p>
              )}
              {!leaveActive && phase.state === 'sudah_masuk' && (
                <p className="muted small">Anda sudah Clock In pukul {fmtTime(today?.check_in)}. Tekan Clock Out saat pulang.</p>
              )}
              {!leaveActive && phase.state === 'sudah_pulang' && (
                <p className="muted small">
                  Absensi hari ini selesai{today?.check_out ? ` pukul ${fmtTime(today.check_out)}` : ''}
                  {today?.total_minutes ? ` (durasi ${formatMinutes(today.total_minutes)})` : (duration ? ` (durasi ${duration})` : '')}.
                  {' '}Bila dipanggil bekerja lagi, tekan <b>Mulai Sesi Baru</b>.
                </p>
              )}
              {!leaveActive && needsProof && !proofReady && (
                <p className="muted small">Lengkapi keterangan &amp; foto untuk mengaktifkan tombol absen.</p>
              )}
            </div>
          </div>

          {(activeSession || todaySessions.length > 0) && (
            <div style={{ marginTop: 16 }}>
              <div className="card-head">
                <div>
                  <h3><Clock size={17} /> Sesi Kerja Hari Ini</h3>
                  <p>Setiap sesi (masuk → pulang) tercatat terpisah; lembur &amp; uang makan dihitung per sesi.</p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="table attendance-table">
                  <thead>
                    <tr><th>Sesi</th><th>Masuk</th><th>Keluar</th><th>Durasi</th><th>Lembur</th><th>Uang makan</th><th>Keterangan</th></tr>
                  </thead>
                  <tbody>
                    {todaySessions.map((session, index) => {
                      const isOpen = !session.check_out_at;
                      const cross = sessionDate(session.check_in_at) < (mine?.date || todayISO());
                      return (
                        <tr key={session.id}>
                          <td><b>Sesi {index + 1}</b>{cross ? <Badge tone="amber">Lintas hari</Badge> : null}</td>
                          <td>
                            {sessionDate(session.check_in_at) < (mine?.date || todayISO())
                              ? `${fmtDate(sessionDate(session.check_in_at), { day: 'numeric', month: 'short' })} ${sessionTime(session.check_in_at)}`
                              : sessionTime(session.check_in_at)}
                          </td>
                          <td>{isOpen ? <Badge tone="green" dot>Sedang berjalan</Badge> : sessionTime(session.check_out_at)}</td>
                          <td>{isOpen ? '-' : formatMinutes(session.duration_minutes)}</td>
                          <td>{isOpen ? '-' : formatMinutes(session.overtime_minutes)}</td>
                          <td>{Number(session.meal_count || 0)}×</td>
                          <td>{session.check_out_note || session.check_in_note || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card-head" style={{ marginTop: 16 }}>
            <div>
              <h3><CalendarCheck size={17} /> Riwayat 7 Hari Terakhir</h3>
              <p>Data absensi pribadi Anda (Masuk, Keluar, Durasi, Izin/Sakit/Cuti).</p>
            </div>
          </div>
          {mine?.recent?.length ? (
            <div className="table-wrap">
              <table className="table attendance-table">
                <thead>
                  <tr>
                    <th>Tanggal</th><th>Status</th><th>Masuk</th><th>Keluar</th><th>Durasi</th><th>Keterangan</th><th>Bukti</th><th />
                  </tr>
                </thead>
                <tbody>
                  {mine.recent.map((rec) => {
                    const meta = statusMeta(rec.status);
                    const dur = Number(rec.total_minutes || 0) > 0
                      ? `${formatMinutes(rec.total_minutes)}${Number(rec.session_count || 0) > 1 ? ` • ${rec.session_count} sesi` : ''}`
                      : durationLabel(rec.check_in, rec.check_out);
                    const recDate = String(rec.date).slice(0, 10);
                    const canCancel = LEAVE_STATUSES.includes(rec.status) && recDate >= todayISO()
                      && !rec.check_in && !rec.check_out && !Number(rec.session_count || 0);
                    return (
                      <tr key={rec.id}>
                        <td>{fmtDate(recDate, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                        <td><Badge tone={meta.tone}>{meta.label}</Badge></td>
                        <td>{rec.check_in ? fmtTime(rec.check_in) : '-'}</td>
                        <td>{rec.check_out ? fmtTime(rec.check_out) : '-'}</td>
                        <td>
                          {dur || '-'}
                          {Number(rec.overtime_minutes || 0) > 0 && (
                            <div className="cell-sub">Lembur {formatMinutes(rec.overtime_minutes)} • {Number(rec.meal_count || 0)}× makan</div>
                          )}
                        </td>
                        <td>{rec.note || '-'}</td>
                        <td>{rec.leave_proof_url ? <Thumb src={rec.leave_proof_url} alt="Bukti izin/sakit" size={34} /> : '-'}</td>
                        <td>
                          {canCancel && (
                            <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => cancelLeave(rec.id)}>
                              Batalkan
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small" style={{ marginTop: 8 }}>Belum ada riwayat absensi 7 hari terakhir.</p>
          )}
        </section>
      )}

      {canManage && data && (
        <>
          <div className="stat-grid">
            <div className="stat-card stat-green"><div className="stat-icon"><UserCheck size={20} /></div><div className="stat-body"><span className="stat-label">Hadir hari ini</span><strong className="stat-value">{present}</strong><span className="stat-sub">Dari {data.users.length} karyawan • {workingCount} sedang kerja</span></div></div>
            <div className="stat-card stat-blue"><div className="stat-icon"><Clock size={20} /></div><div className="stat-body"><span className="stat-label">Izin / sakit / cuti</span><strong className="stat-value">{izinCount + sakitCount + cutiCount}</strong><span className="stat-sub">{izinCount} izin • {sakitCount} sakit • {cutiCount} cuti</span></div></div>
            <div className="stat-card stat-red"><div className="stat-icon"><UserX size={20} /></div><div className="stat-body"><span className="stat-label">Alpha / belum tercatat</span><strong className="stat-value">{alphaCount + unrecordedCount}</strong><span className="stat-sub">{alphaCount} alpha • {unrecordedCount} belum tercatat</span></div></div>
            <div className="stat-card stat-indigo"><div className="stat-icon"><Users size={20} /></div><div className="stat-body"><span className="stat-label">Total karyawan</span><strong className="stat-value">{data.users.length}</strong><span className="stat-sub">Aktif di sistem</span></div></div>
          </div>

          <section className="card">
            {pendingUpdate && (
              <div className="alert alert-amber" style={{ marginBottom: 12 }}>
                <RefreshCw size={16} />
                <span>Ada pembaruan absensi dari server. Draft baris yang sedang Anda edit tidak ditimpa.</span>
                <Button size="sm" variant="secondary" onClick={applyPending}>Terapkan Pembaruan</Button>
              </div>
            )}
            <div className="filter-bar">
              <label className="date-field"><CalendarCheck size={16} /><input type="date" value={date} max={todayISO()} onChange={(e) => { dirtyRef.current.clear(); setPendingUpdate(false); setDate(e.target.value); }} /></label>
              <SearchBox value={search} onChange={setSearch} placeholder="Cari karyawan..." />
              <span className="muted small">Diperbarui {lastSync || '-'} • realtime</span>
            </div>

            {filtered.length === 0 ? (
              <Empty icon={<Users size={30} />} title="Tidak ada karyawan" />
            ) : (
              <div className="table-wrap">
                <table className="table attendance-table">
                  <thead>
                    <tr>
                      <th>Karyawan</th><th>Masuk</th><th>Keluar</th><th>Status</th><th>Lokasi / Bukti</th><th>Catatan</th>
                      <th>Rekap bulan ini</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((staff) => {
                      const draft = drafts[staff.id] || { check_in: '', check_out: '', status: 'hadir', note: '' };
                      const record = data.records.find((r) => r.user_id === staff.id);
                      const activeOpen = data.open_sessions?.find((s) => Number(s.user_id) === Number(staff.id)) || null;
                      const photoUrl = record?.check_in_photo_url || record?.check_out_photo_url;
                      const proofUrl = record?.leave_proof_url;
                      const isLeaveRow = LEAVE_STATUSES.includes(record?.status || '') || record?.status === 'libur';
                      const mapHref = mapsLink(record?.check_in_lat ?? record?.check_out_lat, record?.check_in_lng ?? record?.check_out_lng);
                      const rowDuration = Number(record?.total_minutes || 0) > 0
                        ? `${formatMinutes(record?.total_minutes)}${Number(record?.session_count || 0) > 1 ? ` • ${record?.session_count} sesi` : ''}`
                        : durationLabel(record?.check_in, record?.check_out);
                      const crossDay = Boolean(record?.check_out_date && String(record.check_out_date).slice(0, 10) > date);
                      return (
                        <tr key={staff.id}>
                          <td>
                            <div className="customer-row">
                              <Avatar name={staff.name} size={34} />
                              <div>
                                <strong>{staff.name}</strong>
                                <span>
                                  {ROLE_LABEL[staff.role]}
                                  {activeOpen && <> <Badge tone="green" dot>Sedang kerja{String(activeOpen.check_in_at).slice(0, 10) < date ? ' • lintas hari' : ''}</Badge></>}
                                  {!activeOpen && !record && <> <Badge tone="amber">Belum tercatat</Badge></>}
                                  {crossDay && <> <Badge tone="indigo">Lintas hari</Badge></>}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td><input className="input input-time" type="time" value={draft.check_in} onChange={(e) => updateDraft(staff.id, { check_in: e.target.value })} /></td>
                          <td>
                            <input className="input input-time" type="time" value={draft.check_out} onChange={(e) => updateDraft(staff.id, { check_out: e.target.value })} />
                            {rowDuration && <div className="cell-sub">Durasi {rowDuration}</div>}
                          </td>
                          <td>
                            <select className="input select-sm" value={draft.status} onChange={(e) => updateDraft(staff.id, { status: e.target.value })}>
                              {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                            </select>
                          </td>
                          <td>
                            <div className="attendance-location-cell">
                              {isLeaveRow
                                ? <Badge tone={statusMeta(record?.status).tone} dot>{statusMeta(record?.status).label}</Badge>
                                : locationBadge(record?.location_status)}
                              {record?.distance_m !== null && record?.distance_m !== undefined && <small>{record.distance_m} m</small>}
                              {photoUrl && <Thumb src={photoUrl} alt="Foto absensi" size={34} />}
                              {proofUrl && <Thumb src={proofUrl} alt="Bukti izin/sakit" size={34} />}
                              {mapHref && <a className="link-btn" href={mapHref} target="_blank" rel="noreferrer">Peta</a>}
                            </div>
                          </td>
                          <td><input className="input input-note" value={draft.note} placeholder="Opsional" onChange={(e) => updateDraft(staff.id, { note: e.target.value })} /></td>
                          <td>
                            <div className="attendance-badges">
                              <Badge tone="green">{monthCount(staff.id, 'hadir')} hadir</Badge>
                              <Badge tone="blue">{monthCount(staff.id, 'izin')} izin</Badge>
                              <Badge tone="amber">{monthCount(staff.id, 'sakit')} sakit</Badge>
                              <Badge tone="indigo">{monthCount(staff.id, 'cuti')} cuti</Badge>
                              <Badge tone="red">{monthCount(staff.id, 'alpha')} alpha</Badge>
                            </div>
                          </td>
                          <td><Button size="sm" variant="soft" icon={<Save size={13} />} loading={saving === `row-${staff.id}`} onClick={() => saveRow(staff)}>Simpan</Button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head"><div><h3><CalendarCheck size={17} /> Ringkasan {fmtDate(`${data.month}-01`, { month: 'long', year: 'numeric' })}</h3><p>Total kehadiran seluruh karyawan bulan ini.</p></div></div>
            <div className="month-grid">
              {STATUS.map((s) => {
                const total = data.month_summary.filter((row) => row.status === s.key).reduce((sum, row) => sum + Number(row.total), 0);
                return (
                  <div className={`month-cell tone-${s.tone}`} key={s.key}>
                    <span>{s.label}</span>
                    <strong>{total}</strong>
                    <small>hari / catatan</small>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3><CalendarCheck size={17} /> Kalender Cuti &amp; Hari Libur — {fmtDate(`${data.month}-01`, { month: 'long', year: 'numeric' })}</h3>
                <p>Hari libur dan penandaan izin/sakit/cuti karyawan pada bulan terpilih.</p>
              </div>
            </div>
            <div className="calendar-month-grid">
              {monthDays.map((day) => {
                const holiday = holidayByDate[day];
                const leaves = leavesByDate[day] || [];
                const isToday = day === todayISO();
                return (
                  <div key={day} className={`calendar-day ${holiday ? 'holiday' : ''} ${isToday ? 'today' : ''}`}>
                    <strong>{fmtDate(day, { weekday: 'short', day: 'numeric' })}</strong>
                    {holiday && <Badge tone="amber">Libur: {holiday.name}</Badge>}
                    {leaves.map((lv) => (
                      <span key={lv.id} title={lv.note || ''} className="small">
                        {lv.user_name} • {statusMeta(lv.status).label}
                      </span>
                    ))}
                    {leaves.length === 0 && !holiday && <span className="muted small">-</span>}
                  </div>
                );
              })}
            </div>

            <div className="cc-grid" style={{ marginTop: 14 }}>
              <div className="stack-tight">
                <strong>Hari Libur Bulan Ini</strong>
                {data.month_holidays?.length ? (
                  <div className="holiday-list">
                    {data.month_holidays.map((h) => (
                      <span key={h.id} className="badge badge-amber" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        {fmtDate(h.date, { day: 'numeric', month: 'short' })} — {h.name}
                        <button type="button" className="link-btn" onClick={() => removeHoliday(h.id, h.name)}>Hapus</button>
                      </span>
                    ))}
                  </div>
                ) : <span className="muted small">Belum ada hari libur pada bulan ini.</span>}
              </div>
              <div className="stack-tight">
                <strong>Tambah Hari Libur</strong>
                <div className="form-grid g-2">
                  <Field label="Tanggal"><input className="input" type="date" value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} /></Field>
                  <Field label="Nama hari libur"><input className="input" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} placeholder="Contoh: Hari Raya / Libur Kantor" /></Field>
                </div>
                <div><Button size="sm" icon={<Save size={13} />} loading={holidaySaving} onClick={saveHoliday}>Tambah Hari Libur</Button></div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3><Clock size={17} /> Audit &amp; Koreksi Sesi Absensi</h3>
                <p>Sesi luar radius, lintas hari, lembur, atau uang makan double pada {fmtDate(`${date.slice(0, 7)}-01`, { month: 'long', year: 'numeric' })}. Koreksi &amp; penghapusan selalu memakai alasan dan tercatat di audit log.</p>
              </div>
              <div className="row-gap">
                <Badge tone="amber">Luar radius {audit?.summary.luar_radius || 0}</Badge>
                <Badge tone="indigo">Lintas hari {audit?.summary.lintas_hari || 0}</Badge>
                <Badge tone="green">Uang makan 2× {audit?.summary.uang_makan_double || 0}</Badge>
                <Badge tone="blue">Lembur {audit?.summary.lembur || 0}</Badge>
              </div>
            </div>
            {!audit || audit.sessions.length === 0 ? (
              <Empty icon={<CheckCircle2 size={28} />} title="Tidak ada sesi perlu ditinjau" message="Semua sesi absensi pada periode ini normal." />
            ) : (
              <div className="table-wrap">
                <table className="table attendance-table">
                  <thead>
                    <tr><th>Karyawan</th><th>Masuk</th><th>Keluar</th><th>Durasi</th><th>Lembur</th><th>Makan</th><th>Catatan / Flags</th><th /></tr>
                  </thead>
                  <tbody>
                    {audit.sessions.map((session) => (
                      <tr key={session.id}>
                        <td><strong>{session.user_name}</strong><div className="cell-sub">{ROLE_LABEL[session.role || ''] || session.role || ''}</div></td>
                        <td>{fmtDateTime(session.check_in_at)}</td>
                        <td>{session.check_out_at ? fmtDateTime(session.check_out_at) : <Badge tone="green" dot>Aktif</Badge>}</td>
                        <td>{session.check_out_at ? formatMinutes(session.duration_minutes) : '-'}</td>
                        <td>{formatMinutes(session.overtime_minutes)}</td>
                        <td>{Number(session.meal_count || 0)}×</td>
                        <td>
                          <div className="attendance-badges">
                            {session.flags.map((flag) => (
                              <Badge key={flag} tone={sessionBadgeTone(flag)}>{sessionFlagLabel[flag] || flag}</Badge>
                            ))}
                          </div>
                          {session.location_note && <div className="cell-sub">{session.location_note}</div>}
                        </td>
                        <td className="row-action">
                          <Button size="sm" variant="soft" onClick={() => openSessionAction('correct', session)}>Koreksi</Button>
                          <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => openSessionAction('void', session)}>Hapus</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {!canManage && canClock && mine && (
        <section className="card">
          <div className="card-head"><div><h3><CalendarCheck size={17} /> Rekap Bulan Ini</h3><p>Total catatan kehadiran Anda bulan ini.</p></div></div>
          <div className="month-grid">
            {STATUS.map((s) => (
              <div className={`month-cell tone-${s.tone}`} key={s.key}>
                <span>{s.label}</span>
                <strong>{Number(mine.month_summary.find((row) => row.status === s.key)?.total || 0)}</strong>
                <small>hari / catatan</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Ajukan Izin / Sakit / Cuti"
        subtitle="Tandai kehadiran untuk satu atau beberapa hari sekaligus."
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setLeaveOpen(false)}>Batal</Button>
            <Button icon={<Save size={15} />} loading={leaveSaving} onClick={submitLeave}>Simpan Penandaan</Button>
          </>
        )}
      >
        <div className="stack">
          {earliestLeave > todayISO() && (
            <div className="alert alert-amber">
              <CalendarCheck size={17} />
              <span>
                Hari ini / tanggal terdekat sudah tercatat <b>sesi kerja</b>. Izin/Sakit/Cuti paling cepat mulai{' '}
                <b>{fmtDate(earliestLeave, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>.
              </span>
            </div>
          )}
          <Field label="Jenis" required>
            <select
              className="input"
              value={leaveForm.type}
              onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value as 'izin' | 'sakit' | 'cuti' })}
            >
              {LEAVE_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>{option.label} — {option.hint}</option>
              ))}
            </select>
          </Field>
          <div className="form-grid g-2">
            <Field label="Tanggal mulai" required hint={earliestLeave > todayISO() ? `Minimal ${earliestLeave}` : undefined}>
              <input
                className="input"
                type="date"
                min={earliestLeave}
                value={leaveForm.date_start}
                onChange={(e) => setLeaveForm({ ...leaveForm, date_start: e.target.value, date_end: leaveForm.date_end < e.target.value ? e.target.value : leaveForm.date_end })}
              />
            </Field>
            <Field label="Tanggal selesai" required>
              <input
                className="input"
                type="date"
                min={leaveForm.date_start || earliestLeave}
                value={leaveForm.date_end}
                onChange={(e) => setLeaveForm({ ...leaveForm, date_end: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Keterangan" required hint="Contoh: izin keperluan keluarga, sakit demam, cuti tahunan.">
            <textarea
              className="input textarea"
              rows={3}
              value={leaveForm.note}
              onChange={(e) => setLeaveForm({ ...leaveForm, note: e.target.value })}
              placeholder="Tulis keterangan..."
            />
          </Field>
          <Field
            label={leaveForm.type === 'sakit' ? 'Lampiran bukti sakit (wajib)' : 'Lampiran (opsional)'}
            hint={leaveForm.type === 'sakit' ? 'Unggah foto surat dokter / bukti sakit.' : 'Mis. surat izin atau dokumen pendukung.'}
          >
            <div className="attendance-photo-row">
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setLeaveFile(e.target.files?.[0] || null)}
              />
              {leaveFile && (
                <span className="small muted">
                  {leaveFile.name}{' '}
                  <button type="button" className="link-btn" onClick={() => setLeaveFile(null)}>Hapus</button>
                </span>
              )}
            </div>
          </Field>
          {leaveForm.type === 'sakit' && !leaveFile && (
            <p className="small text-danger">Penandaan Sakit wajib menyertakan lampiran bukti.</p>
          )}
          <p className="muted small">
            Penandaan langsung tersimpan. Tombol Clock In/Out nonaktif pada tanggal yang ditandai. Tanggal yang sudah memiliki jam absensi perlu dikoreksi admin.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(sessionAction)}
        onClose={() => setSessionAction(null)}
        title={sessionAction?.mode === 'correct' ? 'Koreksi Sesi Absensi' : 'Hapus Sesi Absensi'}
        subtitle={sessionAction ? `${sessionAction.session.user_name} • ${fmtDateTime(sessionAction.session.check_in_at)}` : ''}
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setSessionAction(null)}>Batal</Button>
            <Button icon={<Save size={15} />} loading={sessionSaving} onClick={submitSessionAction}>
              {sessionAction?.mode === 'correct' ? 'Simpan Koreksi' : 'Hapus Sesi'}
            </Button>
          </>
        )}
      >
        {sessionAction && (
          <div className="stack">
            <div className="alert alert-amber">
              <XCircle size={17} />
              <span>Koreksi/penghapusan sesi akan menghitung ulang rekap harian, absensi, dan pratinjau payroll. Aksi tercatat di audit log dan diberitahukan ke karyawan.</span>
            </div>
            {sessionAction.mode === 'correct' && (
              <div className="form-grid g-2">
                <Field label="Waktu masuk" required>
                  <input
                    className="input"
                    type="datetime-local"
                    value={sessionAction.check_in_at}
                    onChange={(e) => setSessionAction({ ...sessionAction, check_in_at: e.target.value })}
                  />
                </Field>
                <Field label="Waktu keluar" hint="Kosongkan bila sesi masih aktif">
                  <input
                    className="input"
                    type="datetime-local"
                    value={sessionAction.check_out_at}
                    onChange={(e) => setSessionAction({ ...sessionAction, check_out_at: e.target.value })}
                  />
                </Field>
              </div>
            )}
            <Field label="Alasan" required hint="Contoh: lupa Clock Out, koreksi waktu lintas hari, salah klik.">
              <textarea
                className="input textarea"
                rows={3}
                value={sessionAction.reason}
                onChange={(e) => setSessionAction({ ...sessionAction, reason: e.target.value })}
                placeholder="Tulis alasan koreksi/penghapusan..."
              />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
