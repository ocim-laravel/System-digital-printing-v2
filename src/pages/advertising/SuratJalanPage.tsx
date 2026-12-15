import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
type QrEncoder = { toDataURL: (text: string, options?: Record<string, unknown>) => Promise<string> };
let qrPromise: Promise<QrEncoder> | null = null;
const loadQr = (): Promise<QrEncoder> => {
  if (!qrPromise) {
    qrPromise = import('qrcode').then((mod) => (mod as unknown as { default?: QrEncoder }).default ?? (mod as unknown as QrEncoder));
  }
  return qrPromise;
};
import {
  ArrowLeft, ExternalLink, Mail, MapPin, Phone, Printer, Truck,
} from 'lucide-react';
import { useAdvertising } from '../../context/AdvertisingContext';
import { api } from '../../lib/api';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { Button, CopyButton, Empty } from '../../components/ui';
import { ADV_SERVICE_LABELS, AdvStatusBadge, fmtDim } from './shared';

export default function SuratJalanPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getOrder, staff } = useAdvertising();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [qrUrl, setQrUrl] = useState('');

  const order = id ? getOrder(id) : undefined;

  useEffect(() => {
    api<{ company_name?: string; company_tagline?: string; company_address?: string; company_phone?: string; company_email?: string }>('/api/public/settings')
      .then((res) => setSettings({ ...res }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!order) return;
    const qrTarget = order.maps_url || `${window.location.origin}/advertising/${order.id}`;
    let cancelled = false;
    loadQr()
      .then((qr) => qr.toDataURL(qrTarget, { width: 160, margin: 1 }))
      .then((url) => { if (!cancelled) setQrUrl(url); })
      .catch(() => { if (!cancelled) setQrUrl(''); });
    return () => { cancelled = true; };
  }, [order]);

  if (!order) {
    return (
      <div className="stack-lg">
        <Empty
          icon={<Truck size={26} />}
          title="Surat Jalan tidak ditemukan"
          message="SPK Advertising tidak ditemukan atau telah dihapus."
          action={<Button icon={<ArrowLeft size={16} />} onClick={() => navigate('/advertising')}>Kembali</Button>}
        />
      </div>
    );
  }

  const company = {
    name: settings.company_name || 'Reffo Digital Printing',
    tagline: settings.company_tagline || 'Digital Printing & Advertising',
    address: settings.company_address || 'Jl. Raya Digital Printing No. 88, Malang',
    phone: settings.company_phone || '0812-3456-7890',
    email: settings.company_email || 'hello@reffo.id',
  };

  const sjNumber = order.schedule.sj_number || `SJ-${order.spk_number}`;
  const assignedTeam = order.schedule.team_ids
    .map((tid) => staff.find((s) => s.id === tid))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div className="nota-page">
      <div className="nota-toolbar no-print">
        <button className="back-btn" onClick={() => navigate(`/advertising/${order.id}`)}>
          <ArrowLeft size={17} /> Kembali ke Detail SPK
        </button>
        <div className="nota-toolbar-actions">
          {order.maps_url && <CopyButton value={order.maps_url} label="Link Maps" />}
          <Button variant="primary" size="sm" icon={<Printer size={15} />} onClick={() => window.print()}>
            Cetak Surat Jalan
          </Button>
        </div>
      </div>

      <div className="nota-sheet">
        <header className="nota-head">
          <div className="nota-brand">
            <div className="nota-logo">R</div>
            <div>
              <h1>{company.name}</h1>
              <p>{company.tagline}</p>
            </div>
          </div>
          <div className="nota-company">
            {company.address && <span><MapPin size={13} /> {company.address}</span>}
            {company.phone && <span><Phone size={13} /> {company.phone}</span>}
            {company.email && <span><Mail size={13} /> {company.email}</span>}
          </div>
        </header>

        <div className="nota-title-row">
          <div>
            <span className="nota-eyebrow"><Truck size={14} /> SURAT JALAN PEMASANGAN ADVERTISING</span>
            <h2>{sjNumber}</h2>
            <p>Referensi SPK: <b>{order.spk_number}</b> • Dicetak {fmtDateTime(new Date().toISOString())}</p>
          </div>
          <div className="nota-status">
            <AdvStatusBadge status={order.status} />
            <span className={`badge ${order.is_revisual ? 'badge-orange' : 'badge-indigo'}`}>
              {order.is_revisual ? 'REVISUAL' : 'PRODUKSI RANGKA'}
            </span>
          </div>
        </div>

        <div className="nota-parties">
          <div className="nota-party">
            <span>LOKASI TUJUAN & PIC OUTLET</span>
            <strong>{order.customer_company || order.customer_name}</strong>
            <p>Pelanggan: {order.customer_name} ({order.customer_phone})</p>
            <p>Alamat: {order.location_address}</p>
            <p>PIC Lapangan: <b>{order.pic_name}</b> ({order.pic_phone})</p>
            {order.maps_url && (
              <p className="no-print" style={{ marginTop: 4 }}>
                <a className="link-inline" href={order.maps_url} target="_blank" rel="noreferrer">
                  Buka Titik Google Maps <ExternalLink size={12} />
                </a>
              </p>
            )}
          </div>
          <div className="nota-party right">
            <span>JADWAL & TIM LAPANGAN</span>
            <div><small>Layanan</small><b>{ADV_SERVICE_LABELS[order.service_type]}</b></div>
            <div><small>Tanggal Pasang</small><b>{order.schedule.install_date ? fmtDate(order.schedule.install_date) : '—'}</b></div>
            <div><small>Jam</small><b>{order.schedule.install_time || '—'}</b></div>
            <div><small>Mode Dok</small><b>{order.mode === 'multi_pin' ? 'Multi-Pin Area' : 'Single Outlet'}</b></div>
          </div>
        </div>

        <div className="nota-table-wrap">
          <table className="nota-table">
            <thead>
              <tr>
                <th style={{ width: 42 }} className="center">No</th>
                <th>Item Pekerjaan & Spesifikasi</th>
                <th className="center">Ukuran</th>
                <th className="center">Qty</th>
                <th className="center">Kategori Kerja</th>
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, idx) => (
                <tr key={item.id}>
                  <td className="center">{idx + 1}</td>
                  <td>
                    <strong>{item.name}</strong>
                    {item.material && <small>Bahan: {item.material}</small>}
                  </td>
                  <td className="center">{fmtDim(item.width_m, item.height_m)}</td>
                  <td className="center">{item.qty}</td>
                  <td className="center">
                    <span className={`badge ${item.frame_production ? 'badge-indigo' : 'badge-orange'}`}>
                      {item.frame_production ? 'PRODUKSI RANGKA' : 'REVISUAL'}
                    </span>
                  </td>
                  <td>{item.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {order.mode === 'multi_pin' && order.pins.length > 0 && (
          <div className="stack-xs" style={{ marginTop: 14, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8 }}>
            <strong>Daftar Titik Lokasi Pemasangan ({order.pins.length} Pin)</strong>
            <ol style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
              {order.pins.map((pin) => (
                <li key={pin.id} style={{ marginBottom: 3 }}>
                  <b>{pin.label}</b>
                  {pin.address ? ` — ${pin.address}` : ''}
                  {pin.notes ? ` (${pin.notes})` : ''}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="adv-sj-extra">
          <div className="stack-xs" style={{ flex: 1 }}>
            <strong>Tim Lapangan Bertugas</strong>
            <p className="small" style={{ margin: 0 }}>
              {assignedTeam.length > 0
                ? assignedTeam.map((m) => `${m.name} (${m.role_title})`).join(', ')
                : 'Belum ditentukan'}
            </p>
            {(order.schedule.notes || order.survey_notes) && (
              <>
                <strong style={{ marginTop: 6 }}>Instruksi & Catatan Teknis</strong>
                <p className="small" style={{ margin: 0 }}>
                  {[order.schedule.notes, order.survey_notes].filter(Boolean).join(' • ')}
                </p>
              </>
            )}
          </div>
          {qrUrl && (
            <div className="adv-sj-qr">
              <img src={qrUrl} alt="QR Lokasi" />
              <span>{order.maps_url ? 'Scan Google Maps' : 'Scan Detail SPK'}</span>
            </div>
          )}
        </div>

        <div className="adv-sj-signatures">
          <div className="adv-sj-sign-box">
            <span>Dibuat Oleh (Admin / Koordinator)</span>
            <div className="adv-sj-sign-line" />
            <small>{company.name}</small>
          </div>
          <div className="adv-sj-sign-box">
            <span>Tim Pemasangan Lapangan</span>
            <div className="adv-sj-sign-line" />
            <small>{assignedTeam[0]?.name || 'Koordinator Lapangan'}</small>
          </div>
          <div className="adv-sj-sign-box">
            <span>Diterima & Diperiksa (PIC Outlet)</span>
            <div className="adv-sj-sign-line" />
            <small>{order.pic_name} ({order.pic_phone})</small>
          </div>
        </div>
      </div>
    </div>
  );
}
