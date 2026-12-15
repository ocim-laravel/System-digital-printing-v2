import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { Attendance, AttendanceSession } from '../lib/types';
import { fmtDate, fmtTime, ROLE_LABEL } from '../lib/format';
import { attendanceState, durationLabel, formatMinutes, statusMeta } from '../lib/attendance';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, PageLoader } from './ui';

interface DivisionUser {
  id: number;
  name: string;
  role: string;
  phone?: string;
}

interface DivisionSummary {
  total: number;
  hadir: number;
  sedang_kerja: number;
  sudah_pulang: number;
  izin: number;
  sakit: number;
  cuti: number;
  libur: number;
  alpha: number;
  belum_tercatat: number;
}

interface DivisionData {
  date: string;
  role: string;
  roles: string[];
  users: DivisionUser[];
  records: Attendance[];
  open_sessions?: AttendanceSession[];
  summary: DivisionSummary;
}

export default function DivisionAttendance({ role = '', title }: { role?: string; title?: string }) {
  const { user } = useAuth();
  const [data, setData] = useState<DivisionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastSync, setLastSync] = useState('');
  const timerRef = React.useRef<number | null>(null);

  const load = useCallback(async (silent = false) => {
    try {
      const query = role ? `?role=${encodeURIComponent(role)}` : '';
      const result = await api<DivisionData>(`/api/attendance/division${query}`);
      setData(result);
      setError('');
      setLastSync(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      if (!silent) setError((err as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [role]);

  useEffect(() => { void load(); }, [load]);

  const schedule = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void load(true); }, 250);
  }, [load]);

  useRealtime((event) => {
    if (event.type === 'attendance:updated' || event.type === 'attendance:settings') schedule();
  }, [schedule]);

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    const interval = window.setInterval(poll, 45000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [load]);

  const recordByUser = useMemo(() => {
    const map = new Map<number, Attendance>();
    for (const rec of data?.records || []) map.set(Number(rec.user_id), rec);
    return map;
  }, [data]);
  const openByUser = useMemo(() => {
    const map = new Map<number, AttendanceSession>();
    for (const rec of data?.open_sessions || []) map.set(Number(rec.user_id), rec);
    return map;
  }, [data]);

  if (loading) return <section className="card"><PageLoader label="Memuat kehadiran divisi..." /></section>;
  if (error || !data) return null;

  const roleTitle = data.role === 'all'
    ? 'Semua Divisi'
    : (ROLE_LABEL[data.role] || data.role);
  const summary = data.summary;
  const leaveTotal = summary.izin + summary.sakit + summary.cuti + summary.libur + summary.alpha;

  return (
    <section className="card division-attendance">
      <div className="card-head">
        <div>
          <h3><Users size={17} /> {title || 'Kehadiran Divisi'}{title ? '' : ` — ${roleTitle}`}</h3>
          <p>
            {fmtDate(data.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {lastSync ? ` • Diperbarui ${lastSync}` : ''} • realtime
          </p>
        </div>
        <div className="row-gap">
          <Badge tone="green">{summary.hadir} hadir</Badge>
          <Badge tone="indigo">{summary.sedang_kerja} sedang kerja</Badge>
          <Badge tone="blue">{summary.sudah_pulang} sudah pulang</Badge>
          {leaveTotal > 0 && (
            <Badge tone="amber">{summary.izin} izin • {summary.sakit} sakit • {summary.cuti} cuti</Badge>
          )}
          <Badge tone="gray">{summary.belum_tercatat} belum tercatat</Badge>
          <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => { void load(true); }}>Muat ulang</Button>
        </div>
      </div>

      {data.users.length === 0 ? (
        <p className="muted small">Belum ada karyawan aktif di divisi ini.</p>
      ) : (
        <div className="table-wrap">
          <table className="table division-attendance-table">
            <thead>
              <tr>
                <th>Nama</th>
                {data.role === 'all' && <th>Divisi</th>}
                <th>Status</th><th>Masuk</th><th>Keluar</th><th>Durasi</th><th>Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((staff) => {
                const rec = recordByUser.get(Number(staff.id));
                const open = openByUser.get(Number(staff.id));
                const isSelf = Number(staff.id) === Number(user?.id);
                let badge: React.ReactNode;
                let dur = '';
                let checkIn = rec?.check_in ? fmtTime(rec.check_in) : '-';
                if (open) {
                  const cross = String(open.check_in_at).slice(0, 10) < data.date;
                  badge = <Badge tone="green" dot>Sedang kerja{cross ? ' (lintas hari)' : ''}</Badge>;
                  checkIn = String(open.check_in_at).slice(11, 16);
                  dur = 'Berjalan';
                } else if (!rec) {
                  badge = <Badge tone="amber">Belum tercatat</Badge>;
                } else if (rec.status === 'hadir') {
                  const state = attendanceState(rec);
                  if (state.state === 'sudah_pulang' || Number(rec.total_minutes || 0) > 0) badge = <Badge tone="blue" dot>Sudah pulang</Badge>;
                  else if (state.state === 'sudah_masuk') badge = <Badge tone="green" dot>Sedang kerja</Badge>;
                  else badge = <Badge tone="green">Hadir</Badge>;
                  dur = Number(rec.total_minutes || 0) > 0
                    ? `${formatMinutes(rec.total_minutes)}${Number(rec.session_count || 0) > 1 ? ` • ${rec.session_count} sesi` : ''}`
                    : durationLabel(rec.check_in, rec.check_out);
                } else {
                  const meta = statusMeta(rec.status);
                  badge = <Badge tone={meta.tone} dot>{meta.label}</Badge>;
                }
                return (
                  <tr key={staff.id}>
                    <td>
                      <strong>{staff.name}</strong>{isSelf ? ' (Anda)' : ''}
                    </td>
                    {data.role === 'all' && <td>{ROLE_LABEL[staff.role] || staff.role}</td>}
                    <td>{badge}</td>
                    <td>{checkIn}</td>
                    <td>{rec?.check_out ? fmtTime(rec.check_out) : '-'}</td>
                    <td>{dur || '-'}</td>
                    <td>{open?.check_in_note || rec?.note || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
