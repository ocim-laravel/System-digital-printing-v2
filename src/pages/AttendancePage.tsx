import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck, Camera, CheckCircle2, Clock, LogIn, LogOut, MapPin, Save, Settings, UserCheck, Users, UserX, XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Attendance, AttendanceOffice, User } from '../lib/types';
import { fmtDate, fmtTime, ROLE_LABEL, todayISO } from '../lib/format';
import { LOCATION_LABEL, dataUrlToBlob, haversineMeters, mapsLink, type LocationStatus } from '../lib/geo';
import { compressImageToDataUrl } from '../lib/imageCompressor';
import {
  Avatar, Badge, Button, Empty, ErrorState, Field, PageHeader, PageLoader, SearchBox, Skeleton, Thumb,
} from '../components/ui';

const CLOCK_ROLES = ['admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'];
const MANAGE_ROLES = ['admin', 'owner', 'super_admin'];

interface AttendanceData {
  users: User[];
  records: Attendance[];
  date: string;
  month: string;
  month_summary: Array<{ user_id: number; status: string; total: number }>;
  today_summary: Array<{ status: string; total: number }>;
  location: AttendanceOffice;
}

interface MyAttendance {
  date: string;
  month: string;
  today: Attendance | null;
  month_summary: Array<{ status: string; total: number }>;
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
];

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
  const photoInput = useRef<HTMLInputElement>(null);

  const office = (canManage ? data?.location : mine?.location) || null;
  const today = canManage ? data?.records.find((row) => row.user_id === user?.id) || null : mine?.today || null;

  const distance = useMemo(() => {
    if (gps.status !== 'ready' || !office || !office.configured) return null;
    const lat = Number(office.lat);
    const lng = Number(office.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || gps.lat === undefined || gps.lng === undefined) return null;
    return Math.round(haversineMeters(lat, lng, gps.lat, gps.lng));
  }, [gps, office]);

  const radius = Number(office?.radius_m || 100);
  const outside = distance !== null && distance > radius;
  const noGps = gps.status !== 'ready';
  const needsProof = noGps || outside;
  const proofReady = !needsProof || (note.trim().length >= 10 && Boolean(photo));

  const load = useCallback(async () => {
    setLoadError('');
    try {
      if (canManage) {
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
      }
      if (canClock) {
        setMine(await api<MyAttendance>('/api/attendance/me'));
      }
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat absensi', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [canClock, canManage, date, toast]);

  useEffect(() => { load(); }, [load]);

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

  const clock = async (type: 'in' | 'out') => {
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
      if (note.trim()) form.append('note', note.trim());
      if (photo) form.append('photo', dataUrlToBlob(photo.dataUrl), photo.name || 'lokasi.jpg');
      const result = await api<{ time: string; location_status: string; distance_m: number | null }>('/api/attendance/clock', {
        method: 'POST',
        body: form,
      });
      toast.success(
        type === 'in' ? 'Clock in berhasil' : 'Clock out berhasil',
        `Pukul ${result.time} • ${LOCATION_LABEL[result.location_status as LocationStatus] || result.location_status}`
          + (result.distance_m !== null ? ` (${result.distance_m} m)` : ''),
      );
      setNote('');
      setPhoto(null);
      await load();
    } catch (error) {
      toast.error('Gagal absen', (error as Error).message);
    } finally {
      setClocking('');
    }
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
      toast.success('Absensi disimpan', `${staff.name} • ${draft.status}`);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan absensi', (error as Error).message);
    } finally { setSaving(''); }
  };

  if (loading) return <PageLoader label="Memuat absensi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const filtered = (() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) => u.name.toLowerCase().includes(q) || (ROLE_LABEL[u.role] || '').toLowerCase().includes(q));
  })();

  const monthCount = (userId: number, status: string) =>
    Number(data?.month_summary.find((row) => row.user_id === userId && row.status === status)?.total || 0);

  const todayMap = Object.fromEntries(STATUS.map((s) => [s.key, Number(data?.today_summary.find((row) => row.status === s.key)?.total || 0)]));
  const present = todayMap.hadir || 0;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Kehadiran"
        title="Absensi Karyawan"
        subtitle={canManage ? 'Rekap kehadiran harian dan bulanan seluruh divisi.' : 'Catat kehadiran Anda dengan lokasi GPS.'}
        actions={canManage ? (
          <Button variant="secondary" icon={<Settings size={16} />} onClick={() => navigate('/attendance/settings')}>Lokasi Kantor</Button>
        ) : undefined}
      />

      {canClock && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><MapPin size={17} /> Absensi Saya</h3>
              <p>{fmtDate(mine?.date || todayISO(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </div>
            <div className="row-gap">
              {today?.check_in && <Badge tone="green"><CheckCircle2 size={12} /> Masuk {fmtTime(today.check_in)}</Badge>}
              {today?.check_out && <Badge tone="blue"><CheckCircle2 size={12} /> Keluar {fmtTime(today.check_out)}</Badge>}
            </div>
          </div>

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
              {needsProof && (
                <div className="alert alert-amber">
                  <XCircle size={16} />
                  <span>
                    {noGps ? 'GPS tidak tersedia. ' : ''}
                    {outside ? 'Anda di luar radius kantor. ' : ''}
                    Wajib mengisi <b>keterangan</b> (min. 10 karakter) dan <b>foto lokasi</b>.
                  </span>
                </div>
              )}
              <Field label="Keterangan" hint={needsProof ? 'Wajib: jelaskan alasan/tujuan berada di luar kantor.' : 'Opsional.'}>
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
                  {photo ? 'Ganti foto' : needsProof ? 'Ambil foto lokasi' : 'Foto (opsional)'}
                </Button>
                {photo && (
                  <div className="attendance-photo-preview">
                    <img src={photo.dataUrl} alt="Foto lokasi" />
                    <button type="button" className="icon-btn danger" onClick={() => setPhoto(null)} aria-label="Hapus foto"><XCircle size={14} /></button>
                  </div>
                )}
              </div>
              <div className="row-gap">
                <Button icon={<LogIn size={16} />} loading={clocking === 'in'} disabled={!proofReady} onClick={() => clock('in')}>Clock In</Button>
                <Button variant="secondary" icon={<LogOut size={16} />} loading={clocking === 'out'} disabled={!proofReady} onClick={() => clock('out')}>Clock Out</Button>
              </div>
              {!proofReady && needsProof && <p className="muted small">Lengkapi keterangan & foto untuk mengaktifkan tombol absen.</p>}
            </div>
          </div>
        </section>
      )}

      {canManage && data && (
        <>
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
            </div>

            {filtered.length === 0 ? (
              <Empty icon={<Users size={30} />} title="Tidak ada karyawan" />
            ) : (
              <div className="table-wrap">
                <table className="table attendance-table">
                  <thead>
                    <tr>
                      <th>Karyawan</th><th>Masuk</th><th>Keluar</th><th>Status</th><th>Lokasi</th><th>Catatan</th>
                      <th>Rekap bulan ini</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((staff) => {
                      const draft = drafts[staff.id] || { check_in: '', check_out: '', status: 'hadir', note: '' };
                      const record = data.records.find((r) => r.user_id === staff.id);
                      const photoUrl = record?.check_in_photo_url || record?.check_out_photo_url;
                      const mapHref = mapsLink(record?.check_in_lat ?? record?.check_out_lat, record?.check_in_lng ?? record?.check_out_lng);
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
                          <td>
                            <div className="attendance-location-cell">
                              {locationBadge(record?.location_status)}
                              {record?.distance_m !== null && record?.distance_m !== undefined && <small>{record.distance_m} m</small>}
                              {photoUrl && <Thumb src={photoUrl} alt="Foto absensi" size={34} />}
                              {mapHref && <a className="link-btn" href={mapHref} target="_blank" rel="noreferrer">Peta</a>}
                            </div>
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
    </div>
  );
}
