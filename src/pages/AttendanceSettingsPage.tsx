import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Crosshair, MapPin, Save } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { AttendanceOffice } from '../lib/types';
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

export default function AttendanceSettingsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [form, setForm] = useState({ lat: '', lng: '', radius_m: '100', label: '', accuracy_max_m: '100', gps_required: '1' });

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const data = await api<LocationSettings>('/api/attendance/location-settings');
      setForm({
        lat: String(data.office.lat || ''),
        lng: String(data.office.lng || ''),
        radius_m: String(data.office.radius_m || '100'),
        label: data.office.label || '',
        accuracy_max_m: String(data.accuracy_max_m || '100'),
        gps_required: data.gps_required || '1',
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
      toast.success('Lokasi kantor disimpan', `Radius ${form.radius_m} m`);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader label="Memuat pengaturan lokasi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const mapHref = mapsLink(form.lat, form.lng);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Absensi"
        title="Lokasi & Radius Kantor"
        subtitle="Absensi di luar radius wajib menyertakan keterangan dan foto lokasi."
        actions={<Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate('/attendance')}>Kembali</Button>}
      />

      <form className="card stack" onSubmit={save}>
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

        <div className="row-gap">
          <Button type="submit" icon={<Save size={15} />} loading={saving}>Simpan Pengaturan</Button>
        </div>
      </form>
    </div>
  );
}
