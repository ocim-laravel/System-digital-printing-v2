import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck, Clock, LogIn, LogOut, Save, UserCheck, Users, UserX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Attendance, User } from '../lib/types';
import { fmtDate, fmtTime, ROLE_LABEL, todayISO } from '../lib/format';
import {
  Avatar, Badge, Button, Empty, PageHeader, PageLoader, SearchBox,
} from '../components/ui';

interface AttendanceData {
  users: User[];
  records: Attendance[];
  date: string;
  month: string;
  month_summary: Array<{ user_id: number; status: string; total: number }>;
  today_summary: Array<{ status: string; total: number }>;
}

const STATUS = [
  { key: 'hadir', label: 'Hadir', tone: 'green' },
  { key: 'izin', label: 'Izin', tone: 'blue' },
  { key: 'sakit', label: 'Sakit', tone: 'amber' },
  { key: 'alpha', label: 'Alpha', tone: 'red' },
  { key: 'libur', label: 'Libur', tone: 'gray' },
];

export default function AttendancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<AttendanceData | null>(null);
  const [date, setDate] = useState(todayISO());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<number, { check_in: string; check_out: string; status: string; note: string }>>({});
  const [saving, setSaving] = useState('');
  const [clocking, setClocking] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await api<AttendanceData>(`/api/attendance?date=${date}`);
      setData(result);
      const next: Record<number, { check_in: string; check_out: string; status: string; note: string }> = {};
      for (const staff of result.users) {
        const record = result.records.find((r) => r.user_id === staff.id);
        next[staff.id] = {
          check_in: record?.check_in ? String(record.check_in).slice(0, 5) : '',
          check_out: record?.check_out ? String(record.check_out).slice(0, 5) : '',
          status: record?.status || 'hadir',
          note: record?.note || '',
        };
      }
      setDrafts(next);
    } catch (error) {
      toast.error('Gagal memuat absensi', (error as Error).message);
    } finally { setLoading(false); }
  }, [date, toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) => u.name.toLowerCase().includes(q) || (ROLE_LABEL[u.role] || '').toLowerCase().includes(q));
  }, [data, search]);

  const monthCount = (userId: number, status: string) =>
    Number(data?.month_summary.find((row) => row.user_id === userId && row.status === status)?.total || 0);

  const saveRow = async (staff: User) => {
    const draft = drafts[staff.id];
    if (!draft) return;
    setSaving(`row-${staff.id}`);
    try {
      await api('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({ user_id: staff.id, date, check_in: draft.check_in || null, check_out: draft.check_out || null, status: draft.status, note: draft.note }),
      });
      toast.success('Absensi disimpan', `${staff.name} • ${draft.status}`);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan absensi', (error as Error).message);
    } finally { setSaving(''); }
  };

  const clock = async (type: 'in' | 'out') => {
    setClocking(type);
    try {
      const result = await api<{ time: string }>('/api/attendance/clock', { method: 'POST', body: JSON.stringify({ type }) });
      toast.success(type === 'in' ? 'Clock in berhasil' : 'Clock out berhasil', `Pukul ${result.time}`);
      await load();
    } catch (error) {
      toast.error('Gagal absen', (error as Error).message);
    } finally { setClocking(''); }
  };

  if (loading || !data) return <PageLoader label="Memuat absensi..." />;

  const todayMap = Object.fromEntries(STATUS.map((s) => [s.key, Number(data.today_summary.find((row) => row.status === s.key)?.total || 0)]));
  const present = todayMap.hadir || 0;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Kehadiran"
        title="Absensi Karyawan"
        subtitle="Rekap kehadiran harian dan bulanan seluruh divisi."
        actions={<Button icon={<LogIn size={16} />} loading={clocking === 'in'} onClick={() => clock('in')}>Clock In Saya</Button>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-green"><div className="stat-icon"><UserCheck size={20} /></div><div className="stat-body"><span className="stat-label">Hadir hari ini</span><strong className="stat-value">{present}</strong><span className="stat-sub">Dari {data.users.length} karyawan</span></div></div>
        <div className="stat-card stat-blue"><div className="stat-icon"><Clock size={20} /></div><div className="stat-body"><span className="stat-label">Izin / sakit</span><strong className="stat-value">{(todayMap.izin || 0) + (todayMap.sakit || 0)}</strong><span className="stat-sub">{todayMap.izin || 0} izin • {todayMap.sakit || 0} sakit</span></div></div>
        <div className="stat-card stat-red"><div className="stat-icon"><UserX size={20} /></div><div className="stat-body"><span className="stat-label">Alpha</span><strong className="stat-value">{todayMap.alpha || 0}</strong><span className="stat-sub">Belum hadir</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><Users size={20} /></div><div className="stat-body"><span className="stat-label">Total karyawan</span><strong className="stat-value">{data.users.length}</strong><span className="stat-sub">Aktif di sistem</span></div></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <label className="date-field"><CalendarCheck size={16} /><input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></label>
          <SearchBox value={search} onChange={setSearch} placeholder="Cari karyawan..." />
          <Button variant="secondary" size="sm" icon={<LogOut size={15} />} loading={clocking === 'out'} onClick={() => clock('out')}>Clock Out Saya</Button>
        </div>

        {filtered.length === 0 ? (
          <Empty icon={<Users size={30} />} title="Tidak ada karyawan" />
        ) : (
          <div className="table-wrap">
            <table className="table attendance-table">
              <thead>
                <tr>
                  <th>Karyawan</th><th>Masuk</th><th>Keluar</th><th>Status</th><th>Catatan</th>
                  <th>Rekap bulan ini</th><th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((staff) => {
                  const draft = drafts[staff.id] || { check_in: '', check_out: '', status: 'hadir', note: '' };
                  return (
                    <tr key={staff.id}>
                      <td>
                        <div className="customer-row">
                          <Avatar name={staff.name} size={34} />
                          <div><strong>{staff.name}</strong><span>{ROLE_LABEL[staff.role]}</span></div>
                        </div>
                      </td>
                      <td><input className="input input-time" type="time" value={draft.check_in} onChange={(e) => setDrafts((prev) => ({ ...prev, [staff.id]: { ...draft, check_in: e.target.value } }))} /></td>
                      <td><input className="input input-time" type="time" value={draft.check_out} onChange={(e) => setDrafts((prev) => ({ ...prev, [staff.id]: { ...draft, check_out: e.target.value } }))} /></td>
                      <td>
                        <select className="input select-sm" value={draft.status} onChange={(e) => setDrafts((prev) => ({ ...prev, [staff.id]: { ...draft, status: e.target.value } }))}>
                          {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                      </td>
                      <td><input className="input input-note" value={draft.note} placeholder="Opsional" onChange={(e) => setDrafts((prev) => ({ ...prev, [staff.id]: { ...draft, note: e.target.value } }))} /></td>
                      <td>
                        <div className="attendance-badges">
                          <Badge tone="green">{monthCount(staff.id, 'hadir')} hadir</Badge>
                          <Badge tone="blue">{monthCount(staff.id, 'izin')} izin</Badge>
                          <Badge tone="amber">{monthCount(staff.id, 'sakit')} sakit</Badge>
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
    </div>
  );
}
