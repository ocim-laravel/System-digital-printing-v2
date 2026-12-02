import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Building2, Download, Mail, MapPin, Phone, Printer, QrCode, ReceiptText, ShieldCheck,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Order } from '../lib/types';
import { fmtDate, fmtDateTime, rp } from '../lib/format';
import {
  Button, CopyButton, OrderStatusBadge, PageLoader, PaymentBadge,
} from '../components/ui';

const STATUS_TEXT: Record<string, string> = {
  baru: 'Order diterima', desain: 'Dalam proses desain', menunggu_acc: 'Menunggu persetujuan desain',
  revisi: 'Revisi desain', siap_cetak: 'Siap cetak', antrean_cetak: 'Antrean cetak',
  proses_cetak: 'Sedang dicetak', antrean_finishing: 'Antrean finishing',
  proses_finishing: 'Proses finishing', siap_diambil: 'Siap diambil', selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

export default function NotaPage() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [orderData, settingsData] = await Promise.all([
        api<{ order: Order }>(`/api/orders/${id}`),
        api<{ settings: Record<string, string> }>('/api/settings').catch(() => ({ settings: {} })),
      ]);
      setOrder(orderData.order);
      setSettings(settingsData.settings || {});
    } catch (error) {
      toast.error('Gagal memuat nota', (error as Error).message);
    } finally { setLoading(false); }
  }, [id, toast]);

  useEffect(() => { load(); }, [load]);

  if (loading || !order) return <PageLoader label="Menyiapkan nota..." />;

  const company = {
    name: settings.company_name || 'Reffo Digital Printing',
    tagline: settings.company_tagline || 'Digital Printing & Advertising',
    address: settings.company_address || '',
    phone: settings.company_phone || '',
    email: settings.company_email || '',
  };

  const download = () => apiDownload(`/api/orders/${order.id}/nota.pdf`, `${order.no_nota}.pdf`)
    .catch((e) => toast.error('Gagal mengunduh PDF', e.message));

  return (
    <div className="nota-page">
      <div className="nota-toolbar no-print">
        <button className="back-btn" onClick={() => navigate(-1)}><ArrowLeft size={17} /> Kembali</button>
        <div className="nota-toolbar-actions">
          <CopyButton value={order.links?.self} label="Link pelanggan" />
          <Button variant="secondary" size="sm" icon={<Printer size={15} />} onClick={() => window.print()}>Cetak</Button>
          <Button size="sm" icon={<Download size={15} />} onClick={download}>Unduh PDF A4</Button>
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
            <span className="nota-eyebrow"><ReceiptText size={14} /> NOTA DIGITAL</span>
            <h2>{order.no_nota}</h2>
            <p>Diterbitkan {fmtDateTime(order.created_at)}</p>
          </div>
          <div className="nota-status">
            <OrderStatusBadge status={order.status} />
            <PaymentBadge status={order.payment_status} />
            {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
          </div>
        </div>

        <div className="nota-parties">
          <div className="nota-party">
            <span>DITUJUKAN KEPADA</span>
            <strong>{order.customer_name}</strong>
            {order.customer_company && <p>{order.customer_company}</p>}
            <p>{order.customer_phone}</p>
            {order.customer_address && <p>{order.customer_address}</p>}
          </div>
          <div className="nota-party right">
            <span>INFORMASI ORDER</span>
            <div><small>Deadline</small><b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></div>
            <div><small>Jatuh tempo</small><b>{order.due_date ? fmtDate(order.due_date) : '—'}</b></div>
            <div><small>Desainer</small><b>{order.designer_name || '—'}</b></div>
            <div><small>Pembuat order</small><b>{order.creator_name || 'Admin'}</b></div>
          </div>
        </div>

        <table className="nota-table">
          <thead>
            <tr>
              <th>Deskripsi item</th>
              <th className="center">Ukuran</th>
              <th className="center">Qty</th>
              <th className="right">Harga</th>
              <th className="right">Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.name}</strong>
                  {item.finishing_name && <small>Finishing: {item.finishing_name}</small>}
                  {item.notes && <small>{item.notes}</small>}
                </td>
                <td className="center">{Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : '—'}</td>
                <td className="center">{item.qty}</td>
                <td className="right">{rp(item.unit_price)}</td>
                <td className="right">{rp(item.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="nota-bottom">
          <div className="nota-note">
            {order.notes && <><strong>Catatan</strong><p>{order.notes}</p></>}
            <div className="nota-verify">
              <ShieldCheck size={15} />
              <span>Keaslian nota dapat diverifikasi melalui QR atau halaman <b>/verify/{order.no_nota}</b>.</span>
            </div>
            <div className="nota-payments">
              <strong>Riwayat pembayaran</strong>
              {order.payments.length === 0 && <p>Belum ada pembayaran.</p>}
              {order.payments.map((pay) => (
                <div className="nota-payment-line" key={pay.id}>
                  <span>{fmtDate(pay.date)} • {pay.method}</span>
                  <b>{rp(pay.amount)}</b>
                </div>
              ))}
            </div>
          </div>

          <div className="nota-totals">
            <div><span>Subtotal</span><b>{rp(order.subtotal)}</b></div>
            {Number(order.discount) > 0 && <div><span>Diskon</span><b>- {rp(order.discount)}</b></div>}
            {Number(order.tax_amount) > 0 && <div><span>Pajak</span><b>{rp(order.tax_amount)}</b></div>}
            <div className="grand"><span>Total</span><b>{rp(order.total)}</b></div>
            <div className="paid"><span>Dibayar</span><b>{rp(order.paid)}</b></div>
            <div className="remaining"><span>Sisa tagihan</span><b>{rp(order.remaining)}</b></div>
          </div>
        </div>

        <div className="nota-foot">
          <div className="nota-qrs">
            {order.qrcodes?.nota && <div><img src={order.qrcodes.nota} alt="QR verifikasi" /><span>Verifikasi nota</span></div>}
            {order.qrcodes?.self && <div><img src={order.qrcodes.self} alt="QR pelanggan" /><span>Portal pelanggan</span></div>}
          </div>
          <div className="nota-sign">
            <div>
              <span>Status produksi</span>
              <strong>{STATUS_TEXT[order.status] || order.status}</strong>
            </div>
            <div className="nota-thanks">
              <QrCode size={18} />
              <p>Terima kasih telah mempercayakan kebutuhan cetak Anda kepada {company.name}.</p>
              <span>{company.address}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
