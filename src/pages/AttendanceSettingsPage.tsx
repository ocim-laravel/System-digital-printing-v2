import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Crosshair, MapPin, Save, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { mapsLink } from '../lib/geo';
import {
  Badge, Button, ErrorState, Field, PageHeader, PageLoader,
} from '../components/ui';

interface LocationSettings {
  office: { lat: string; lng: string; radius_m: string; label: string };
  gps_required: string;
  accuracy_max_m: string;
  configured: boolean;
}

interface PaySettings {
  pay_mode: 'sessions' | 'overtime';
  normal_hours: number;
  meal_threshold_hours: number;
  hourly_rate: number | null;
  overtime_rate: number | null;
  meal_allowance: number | null;
  meal_per_checkin: boolean;
  meal_bonus_enabled: boolean;
}

const DEFAULT_PAY: PaySettings = {
  pay_mode: 'sessions',
  normal_hours: 8,
  meal_threshold_hours: 10,
  hourly_rate: null,
  overtime_rate: null,
  meal_allowance: null,
  meal_per_checkin: true,
  meal_bonus_enabled: true,
};

const numOrEmpty = (value: number | null) => (value === null || value === undefined ? '' : String(value));

export default function AttendanceSettingsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [form, setForm] = useState({ lat: '', lng: '', radius_m: '100', label: '', accuracy_max_m: '100', gps_required: '1' });
  const [payForm, setPayForm] = useState({
    pay_mode: 'sessions' as 'sessions' | 'overtime',
    normal_hours: '8',
    meal_threshold_hours: '10',
    hourly_rate: '',
    overtime_rate: '',
    meal_allowance: '',
    meal_per_checkin: true,
    meal_bonus_enabled: true,
  });

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [data, payData] = await Promise.all([
        api<LocationSettings>('/api/attendance/location-settings'),
        api<{ pay: PaySettings }>('/api/attendance/payroll-settings'),
      ]);
      setForm({
        lat: String(data.office.lat || ''),
        lng: String(data.office.lng || ''),
        radius_m: String(data.office.radius_m || '100'),
        label: data.office.label || '',
        accuracy_max_m: String(data.accuracy_max_m || '100'),
        gps_required: data.gps_required || '1',
      });
      const pay = payData.pay || DEFAULT_PAY;
      setPayForm({
        pay_mode: pay.pay_mode === 'overtime' ? 'overtime' : 'sessions',
        normal_hours: String(pay.normal_hours ?? 8),
        meal_threshold_hours: String(pay.meal_threshold_hours ?? 10),
        hourly_rate: numOrEmpty(pay.hourly_rate),
        overtime_rate: numOrEmpty(pay.overtime_rate),
        meal_allowance: numOrEmpty(pay.meal_allowance),
        meal_per_checkin: pay.meal_per_checkin !== false,
        meal_bonus_enabled: pay.meal_bonus_enabled !== false,
      });
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const useMyLocation = () => {
    if (!window.isSecureContext || !('geolocation' in navigator)) {
      toast.warning('GPS tidak tersedia', 'Buka lewat HTTPS atau http://localhost:3000 untuk memakai lokasi perangkat.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({ ...prev, lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) }));
        toast.success('Lokasi terisi', `Akurasi ±${Math.round(pos.coords.accuracy)} m`);
        setLocating(false);
      },
      () => {
        toast.error('Gagal membaca lokasi', 'Isi koordinat secara manual.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/api/attendance/location-settings', {
        method: 'PUT',
        body: JSON.stringify({
          lat: Number(form.lat),
          lng: Number(form.lng),
          radius_m: Number(form.radius_m),
          label: form.label,
          accuracy_max_m: Number(form.accuracy_max_m),
          gps_required: form.gps_required,
        }),
      });
      await api('/api/attendance/payroll-settings', {
        method: 'PUT',
        body: JSON.stringify({
          pay_mode: payForm.pay_mode,
          normal_hours: Number(payForm.normal_hours || 8),
          meal_threshold_hours: Number(payForm.meal_threshold_hours || 10),
          hourly_rate: payForm.hourly_rate === '' ? '' : Number(payForm.hourly_rate),
          overtime_rate: payForm.overtime_rate === '' ? '' : Number(payForm.overtime_rate),
          meal_allowance: payForm.meal_allowance === '' ? '' : Number(payForm.meal_allowance),
          meal_per_checkin: payForm.meal_per_checkin,
          meal_bonus_enabled: payForm.meal_bonus_enabled,
        }),
      });
      toast.success('Pengaturan absensi & payroll disimpan', `Radius ${form.radius_m} m • mode ${payForm.pay_mode === 'overtime' ? 'Lembur' : 'Sesi'}`);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader label="Memuat pengaturan absensi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const mapHref = mapsLink(form.lat, form.lng);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Absensi & Penggajian"
        title="Pengaturan Absensi & Payroll"
        subtitle="Atur lokasi/radius kantor, aturan lembur, uang makan, dan mode hitung payroll. Dapat diubah owner & super admin."
        actions={<Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate('/attendance')}>Kembali</Button>}
      />

      <form className="stack-lg" onSubmit={save}>
        <section className="card stack">
          <div className="card-head">
            <div>
              <h3><MapPin size={17} /> Lokasi & Radius Kantor</h3>
              <p>Absensi di luar radius wajib menyertakan keterangan dan foto lokasi.</p>
            </div>
          </div>
          <div className="form-grid g-2">
            <Field label="Nama lokasi" hint="Ditampilkan pada status absensi karyawan.">
              <input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Contoh: Kantor Reffo Malang" />
            </Field>
            <Field label="Radius (meter)" hint="10–10.000 m. Di luar radius wajib keterangan + foto.">
              <input className="input" type="number" min={10} max={10000} value={form.radius_m} onChange={(e) => setForm({ ...form, radius_m: e.target.value })} />
            </Field>
            <Field label="Latitude" hint="-90 s.d. 90">
              <input className="input" value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} placeholder="-7.966600" />
            </Field>
            <Field label="Longitude" hint="-180 s.d. 180">
              <input className="input" value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} placeholder="112.632600" />
            </Field>
            <Field label="Batas akurasi GPS (meter)" hint="Absensi dengan akurasi lebih buruk akan dianggap 'lokasi tidak diketahui'.">
              <input className="input" type="number" min={10} max={500} value={form.accuracy_max_m} onChange={(e) => setForm({ ...form, accuracy_max_m: e.target.value })} />
            </Field>
            <Field label="Wajib GPS" hint="Bila dimatikan, absensi tetap meminta bukti saat lokasi tidak tersedia.">
              <select className="input" value={form.gps_required} onChange={(e) => setForm({ ...form, gps_required: e.target.value })}>
                <option value="1">Ya (disarankan)</option>
                <option value="0">Tidak</option>
              </select>
            </Field>
          </div>

          <div className="row-gap">
            <Button type="button" variant="secondary" icon={<Crosshair size={15} />} loading={locating} onClick={useMyLocation}>
              Gunakan lokasi perangkat saya
            </Button>
            {mapHref && (
              <a className="btn btn-ghost btn-sm" href={mapHref} target="_blank" rel="noreferrer">
                <MapPin size={14} /> Pratinjau di Maps
              </a>
            )}
            {form.lat && form.lng ? <Badge tone="green">Koordinat terisi</Badge> : <Badge tone="amber">Koordinat belum diisi</Badge>}
          </div>
          <p className="muted small">
            Tips: buka halaman ini dari perangkat di kantor lalu tekan "Gunakan lokasi perangkat saya" agar koordinat akurat.
            Radius 100 m cocok untuk gedung tunggal; naikkan bila area kantor lebih luas.
          </p>
        </section>

        <section className="card stack">
          <div className="card-head">
            <div>
              <h3><Wallet size={17} /> Aturan Lembur & Uang Makan</h3>
              <p>Hitungan otomatis dari sesi kerja; nominal boleh dikosongkan dan diisi kapan saja.</p>
            </div>
            <Badge tone="blue">{payForm.pay_mode === 'overtime' ? 'Mode: Lembur' : 'Mode: Jumlah Sesi'}</Badge>
          </div>

          <div className="form-grid g-2">
            <Field label="Mode hitung payroll" hint="Lembur: kelebihan dari jam normal per sesi dihitung lembur. Sesi: total akumulasi durasi sesi × nominal per jam.">
              <select className="input" value={payForm.pay_mode} onChange={(e) => setPayForm({ ...payForm, pay_mode: e.target.value as 'sessions' | 'overtime' })}>
                <option value="sessions">Jumlah Sesi (akumulasi durasi)</option>
                <option value="overtime">Lembur (lebih dari jam normal per sesi)</option>
              </select>
            </Field>
            <Field label="Jam normal per sesi" hint="Default 8 jam. Kelebihan dari angka ini = lembur (mode Lembur).">
              <input className="input" type="number" min={0.5} max={24} step={0.5} value={payForm.normal_hours} onChange={(e) => setPayForm({ ...payForm, normal_hours: e.target.value })} />
            </Field>
            <Field label="Nominal per jam (Rp)" hint="Opsional. Dipakai mode Jumlah Sesi (dan fallback lembur bila nominal lembur kosong).">
              <input className="input" type="number" min={0} value={payForm.hourly_rate} onChange={(e) => setPayForm({ ...payForm, hourly_rate: e.target.value })} placeholder="Kosongkan bila belum diatur" />
            </Field>
            <Field label="Nominal lembur per jam (Rp)" hint="Opsional. Bila kosong memakai nominal per jam.">
              <input className="input" type="number" min={0} value={payForm.overtime_rate} onChange={(e) => setPayForm({ ...payForm, overtime_rate: e.target.value })} placeholder="Kosongkan bila belum diatur" />
            </Field>
            <Field label="Nominal uang makan (Rp)" hint="Opsional. Nominal per 1 uang makan.">
              <input className="input" type="number" min={0} value={payForm.meal_allowance} onChange={(e) => setPayForm({ ...payForm, meal_allowance: e.target.value })} placeholder="Kosongkan bila belum diatur" />
            </Field>
            <Field label="Ambang bonus uang makan (jam)" hint="Satu sesi lebih dari angka ini mendapat tambahan 1 uang makan.">
              <input className="input" type="number" min={0.5} max={24} step={0.5} value={payForm.meal_threshold_hours} onChange={(e) => setPayForm({ ...payForm, meal_threshold_hours: e.target.value })} />
            </Field>
          </div>

          <div className="form-grid g-2">
            <label className="wa-check-row">
              <input
                type="checkbox"
                checked={payForm.meal_per_checkin}
                onChange={(e) => setPayForm({ ...payForm, meal_per_checkin: e.target.checked })}
              />
              <span>Uang makan otomatis <b>+1 setiap absen masuk</b> (mulai sesi)</span>
            </label>
            <label className="wa-check-row">
              <input
                type="checkbox"
                checked={payForm.meal_bonus_enabled}
                onChange={(e) => setPayForm({ ...payForm, meal_bonus_enabled: e.target.checked })}
              />
              <span>Tambah <b>+1 uang makan</b> bila satu sesi melebihi ambang jam di atas</span>
            </label>
          </div>

          <div className="alert alert-indigo">
            <Wallet size={17} />
            <span>
              Aturan inti terkunci di sistem: Clock In → Clock Out → <b>Mulai Sesi Baru</b>; sesi lintas hari tetap memakai aturan GPS/bukti;
              uang makan & lembur dihitung dari sesi utuh; izin/sakit/cuti diblokir pada tanggal yang disentuh sesi kerja; tanpa persetujuan admin.
            </span>
          </div>

          <div className="row-gap">
            <Button type="submit" icon={<Save size={15} />} loading={saving}>Simpan Pengaturan</Button>
          </div>
        </section>
      </form>
    </div>
  );
}
