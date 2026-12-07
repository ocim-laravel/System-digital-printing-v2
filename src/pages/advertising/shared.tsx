import React from 'react';
import { Avatar, Badge } from '../../components/ui';
import type {
  AdvertisingServiceType,
  AdvertisingSource,
  AdvertisingStaff,
  AdvertisingStatus,
  AdvertisingTaskStatus,
  AdvertisingTaskType,
} from '../../lib/types';

export const ADV_STATUS_META: Record<AdvertisingStatus, { label: string; tone: string }> = {
  survei: { label: 'Survei Lokasi', tone: 'purple' },
  produksi_rangka: { label: 'Produksi Rangka', tone: 'indigo' },
  siap_pasang: { label: 'Siap Pasang', tone: 'cyan' },
  terjadwal: { label: 'Terjadwal', tone: 'blue' },
  pasang: { label: 'Sedang Pasang', tone: 'amber' },
  revisual_antrean: { label: 'Antrean Revisual', tone: 'orange' },
  selesai: { label: 'Selesai', tone: 'green' },
};

export const ADV_SOURCE_META: Record<AdvertisingSource, { label: string; tone: string }> = {
  printing: { label: 'Dari Printing', tone: 'blue' },
  survey: { label: 'Hasil Survei', tone: 'purple' },
  manual: { label: 'Mandiri', tone: 'teal' },
};

export const ADV_SERVICE_LABELS: Record<AdvertisingServiceType, string> = {
  branding_outlet: 'Branding Outlet',
  neonbox: 'Neonbox / Huruf Timbul',
  papan_nama: 'Papan Nama / Billboard',
  banner_rangka: 'Banner & Rangka Besi',
  revisual: 'Revisual / Ganti Visual',
  sticker_kaca: 'Sticker Kaca / One Way',
  lainnya: 'Pekerjaan Lapangan Lainnya',
};

export const ADV_TASK_TYPE_META: Record<AdvertisingTaskType, { label: string; tone: string }> = {
  survei: { label: 'Survei Outlet', tone: 'purple' },
  pasang: { label: 'Pemasangan', tone: 'blue' },
  revisual: { label: 'Revisual', tone: 'orange' },
  maintenance: { label: 'Maintenance', tone: 'amber' },
};

export const ADV_TASK_STATUS_META: Record<AdvertisingTaskStatus, { label: string; tone: string }> = {
  pending_survey: { label: 'Menunggu Survei', tone: 'amber' },
  in_progress: { label: 'Dikerjakan', tone: 'blue' },
  submitted_to_owner: { label: 'Dilaporkan ke Owner', tone: 'indigo' },
  converted_to_order: { label: 'Sudah Jadi Order', tone: 'teal' },
  completed: { label: 'Selesai', tone: 'green' },
};

export function AdvStatusBadge({ status }: { status: AdvertisingStatus }) {
  const meta = ADV_STATUS_META[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function AdvSourceBadge({ source }: { source: AdvertisingSource }) {
  const meta = ADV_SOURCE_META[source] || { label: source, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function AdvTaskTypeBadge({ type }: { type: AdvertisingTaskType }) {
  const meta = ADV_TASK_TYPE_META[type] || { label: type, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function AdvTaskStatusBadge({ status }: { status: AdvertisingTaskStatus }) {
  const meta = ADV_TASK_STATUS_META[status] || { label: status, tone: 'gray' };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function AdvTeam({
  teamIds,
  staff,
  compact = false,
}: {
  teamIds: string[];
  staff: AdvertisingStaff[];
  compact?: boolean;
}) {
  const members = teamIds
    .map((id) => staff.find((s) => s.id === id))
    .filter((s): s is AdvertisingStaff => Boolean(s));

  if (!members.length) {
    return <span className="muted small">Belum ada tim ditugaskan</span>;
  }

  if (compact) {
    return (
      <div className="adv-team-chips">
        {members.slice(0, 3).map((m) => (
          <span key={m.id} className="adv-team-chip" title={`${m.name} (${m.role_title})`}>
            <Avatar name={m.name} size={20} />
            <span>{m.name.split(' ')[0]}</span>
          </span>
        ))}
        {members.length > 3 && <span className="badge badge-gray">+{members.length - 3}</span>}
      </div>
    );
  }

  return (
    <div className="adv-team-chips">
      {members.map((m) => (
        <span key={m.id} className="adv-team-chip">
          <Avatar name={m.name} size={22} />
          <span>{m.name}</span>
          <small className="muted">{m.role_title}</small>
        </span>
      ))}
    </div>
  );
}

export function fmtDim(widthM: number, heightM: number) {
  const w = Number(widthM || 0);
  const h = Number(heightM || 0);
  return `${w.toFixed(2).replace(/\.00$/, '')} × ${h.toFixed(2).replace(/\.00$/, '')} m`;
}

export function captureGpsUrl(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Perangkat atau browser ini tidak mendukung GPS.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        resolve(`https://maps.google.com/?q=${lat},${lng}`);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Izin lokasi/GPS ditolak browser. Aktifkan izin lokasi lalu coba lagi.'));
        } else {
          reject(new Error('Gagal mengambil titik koordinat GPS. Pastikan GPS aktif.'));
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });
}

export function buildOwnerWaUrl(phone: string, text: string): string | null {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('8')
      ? `62${digits}`
      : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

