import React, { useCallback, useEffect, useState } from 'react';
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
  ArrowLeft, Bell, Download, ExternalLink, Mail, MapPin, MessageCircle, Phone, Printer,
  QrCode, ReceiptText, Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Order, WaMessage } from '../lib/types';
import { fmtDate, fmtDateTime, rp } from '../lib/format';
import {
  Button, CopyButton, Empty, Field, Modal, PageLoader,
} from '../components/ui';
import Barcode128 from '../components/Barcode128';

const STATUS_TEXT: Record<string, string> = {
  baru: 'Order diterima', desain: 'Dalam proses desain', menunggu_acc: 'Menunggu persetujuan desain',
  revisi: 'Revisi desain', siap_cetak: 'Siap cetak', antrean_cetak: 'Antrean cetak',
  proses_cetak: 'Sedang dicetak', antrean_finishing: 'Antrean finishing',
  proses_finishing: 'Proses finishing', siap_diambil: 'Siap diambil', selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

const NOTIFY_TEMPLATES = [
  { value: 'nota', label: 'Nota Digital + PDF' },
  { value: 'tagihan', label: 'Rincian Tagihan & Sisa Pembayaran' },
  { value: 'reminder', label: 'Pengingat Jatuh Tempo' },
  { value: 'preview_acc', label: 'Preview Desain — Minta ACC' },
  { value: 'ready', label: 'Pesanan Siap Diambil' },
  { value: 'completed', label: 'Pesanan Selesai + Link Nota' },
  { value: 'manual', label: 'Pemberitahuan Kustom' },
];

export default function NotaPage() {
  const { token } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sendingNota, setSendingNota] = useState(false);

  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyTemplate, setNotifyTemplate] = useState('tagihan');
  const [notifyCustom, setNotifyCustom] = useState('');
  const [attachPdf, setAttachPdf] = useState(true);
  const [notifySending, setNotifySending] = useState(false);
  const [fallbackMsg, setFallbackMsg] = useState<WaMessage | null>(null);
  const [kasirQrUrl, setKasirQrUrl] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError('');
      const [orderData, settingsData] = await Promise.all([
        api<{ order: Order }>(`/api/orders/by-nota-token/${encodeURIComponent(token || '')}`),
        api<{ settings: Record<string, string> }>('/api/settings').catch(() => ({ settings: {} })),
      ]);
      setOrder(orderData.order);
      setSettings(settingsData.settings || {});
    } catch (error) {
      const msg = (error as Error).message || 'Nota tidak ditemukan.';
      setOrder(null);
      setLoadError(msg);
      toast.error('Gagal memuat nota', msg);
    } finally { setLoading(false); }
  }, [token, toast]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!order?.no_nota) {
      setKasirQrUrl('');
      return;
    }
    let cancelled = false;
    loadQr()
      .then((qr) => qr.toDataURL(order.no_nota, { width: 160, margin: 1 }))
      .then((url) => { if (!cancelled) setKasirQrUrl(url); })
      .catch(() => { if (!cancelled) setKasirQrUrl(''); });
    return () => { cancelled = true; };
  }, [order?.no_nota]);

  if (loading) return <PageLoader label="Menyiapkan nota..." />;
  if (!order) {
    return (
      <div className="card">
        <Empty
          icon={<ReceiptText size={30} />}
          title="Nota tidak ditemukan"
          message={loadError || 'Kode akses nota tidak valid atau sudah tidak tersedia.'}
          action={<Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => navigate('/orders')}>Kembali ke Order</Button>}
        />
      </div>
    );
  }

  const canWa = ['super_admin', 'admin', 'owner'].includes(user?.role || '');

  const company = {
    name: settings.company_name || 'Reffo Digital Printing',
    tagline: settings.company_tagline || 'Digital Printing & Advertising',
    address: settings.company_address || '',
    phone: settings.company_phone || '',
    email: settings.company_email || '',
  };

  const download = () => apiDownload(`/api/orders/${order.id}/nota.pdf`, `${order.no_nota}.pdf`)
    .catch((e) => toast.error('Gagal mengunduh PDF', e.message));

  const sendNotaAuto = async () => {
    setSendingNota(true);
    setFallbackMsg(null);
    try {
      const res = await api<{ sent: boolean; message: WaMessage; error?: string }>(`/api/orders/${order.id}/send-wa`, {
        method: 'POST',
        body: JSON.stringify({
          template: 'nota',
          source: 'nota',
          deliver: true,
          send_pdf: true,
        }),
      });
      if (res.sent) {
        toast.success('Nota terkirim otomatis via WA', `${order.no_nota} + PDF dikirim ke ${order.customer_phone}`);
      } else {
        setNotifyTemplate('nota');
        setFallbackMsg(res.message);
        setNotifyOpen(true);
        toast.warning('WhatsApp belum terhubung', res.error || 'Scan QR di WhatsApp Center atau kirim manual lewat wa.me.');
      }
    } catch (error) {
      toast.error('Gagal mengirim nota WA', (error as Error).message);
    } finally {
      setSendingNota(false);
    }
  };

  const openNotifyModal = () => {
    setFallbackMsg(null);
    setNotifyTemplate(order.payment_status !== 'lunas' ? 'tagihan' : order.status === 'siap_diambil' ? 'ready' : 'nota');
    setNotifyCustom('');
    setAttachPdf(true);
    setNotifyOpen(true);
  };

  const sendNotification = async () => {
    if (notifyTemplate === 'manual' && !notifyCustom.trim()) {
      return toast.warning('Tulis isi pemberitahuan terlebih dahulu');
    }
    setNotifySending(true);
    try {
      const res = await api<{ sent: boolean; message: WaMessage; error?: string }>(`/api/orders/${order.id}/send-wa`, {
        method: 'POST',
        body: JSON.stringify({
          template: notifyTemplate,
          source: 'nota',
          deliver: true,
          send_pdf: attachPdf,
          message: notifyTemplate === 'manual' ? notifyCustom.trim() : undefined,
        }),
      });
      if (res.sent) {
        toast.success('Pemberitahuan terkirim via WA', `Dikirim ke ${order.customer_name} (${order.customer_phone})`);
        setNotifyOpen(false);
        setFallbackMsg(null);
      } else {
        setFallbackMsg(res.message);
        toast.warning('WhatsApp belum terhubung', res.error || 'Kirim manual lewat wa.me atau scan QR di WhatsApp Center.');
      }
    } catch (error) {
      toast.error('Gagal mengirim pemberitahuan', (error as Error).message);
    } finally {
      setNotifySending(false);
    }
  };

  return (
    <div className="nota-page">
      <div className="nota-toolbar no-print">
        <button className="back-btn" onClick={() => navigate(-1)}><ArrowLeft size={17} /> Kembali</button>
        <div className="nota-toolbar-actions">
          <CopyButton value={order.links?.self} label="Link pelanggan" />
          {canWa && (
            <>
              <Button
                size="sm"
                loading={sendingNota}
                icon={<Send size={15} />}
                onClick={sendNotaAuto}
              >
                Kirim Nota WA
              </Button>
              <Button
                variant="soft"
                size="sm"
                icon={<Bell size={15} />}
                onClick={openNotifyModal}
              >
                Pemberitahuan WA
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" icon={<Printer size={15} />} onClick={() => window.print()}>Cetak</Button>
          <Button variant="secondary" size="sm" icon={<Download size={15} />} onClick={download}>Unduh PDF A4</Button>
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
          <div className="nota-title-info">
            <span className="nota-eyebrow"><ReceiptText size={14} /> NOTA DIGITAL</span>
            <h2>{order.no_nota}</h2>
            <p>Diterbitkan {fmtDateTime(order.created_at)}</p>
          </div>
          <div className="nota-barcode-box">
            <Barcode128 value={order.no_nota} height={44} />
            <span>Barcode scan kasir</span>
          </div>
          {(kasirQrUrl || order.qrcodes?.self) && (
            <div className="nota-title-qrs">
              {kasirQrUrl && (
                <div className="nota-title-qr">
                  <img src={kasirQrUrl} alt={`QR scan kasir ${order.no_nota}`} />
                  <span>QR scan kasir</span>
                </div>
              )}
              {order.qrcodes?.self && (
                <div className="nota-title-qr">
                  <img src={order.qrcodes.self} alt="QR pelanggan" />
                  <span>Portal pelanggan</span>
                </div>
              )}
            </div>
          )}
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

        <div className="nota-table-wrap">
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
        </div>

        <div className="nota-bottom">
          <div className="nota-note">
            {order.notes && <><strong>Catatan</strong><p>{order.notes}</p></>}
            <div className="nota-payments">
              <strong>Riwayat pembayaran</strong>
              {(order.payments || []).length === 0 && <p>Belum ada pembayaran.</p>}
              {(order.payments || []).map((pay) => (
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

      <Modal
        open={notifyOpen}
        onClose={() => { setNotifyOpen(false); setFallbackMsg(null); }}
        title="Kirim Pemberitahuan WhatsApp"
        subtitle={`${order.no_nota} • ${order.customer_name} (${order.customer_phone})`}
        size="md"
        footer={fallbackMsg ? (
          <>
            <Button variant="secondary" onClick={() => { setNotifyOpen(false); setFallbackMsg(null); }}>Tutup</Button>
            <Button variant="soft" icon={<QrCode size={15} />} onClick={() => navigate('/whatsapp')}>Scan QR WA</Button>
            <a
              className="btn btn-primary btn-md"
              href={fallbackMsg.wa_url}
              target="_blank"
              rel="noreferrer"
              onClick={() => api(`/api/wa-messages/${fallbackMsg.id}/sent`, { method: 'POST' }).catch(() => {})}
            >
              <ExternalLink size={15} /><span>Buka wa.me</span>
            </a>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setNotifyOpen(false)}>Batal</Button>
            <Button loading={notifySending} icon={<Send size={15} />} onClick={sendNotification}>
              Kirim Sekarang
            </Button>
          </>
        )}
      >
        <div className="stack">
          {!fallbackMsg ? (
            <>
              <Field label="Jenis pemberitahuan">
                <select className="input" value={notifyTemplate} onChange={(e) => setNotifyTemplate(e.target.value)}>
                  {NOTIFY_TEMPLATES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </Field>
              {notifyTemplate === 'manual' && (
                <Field label="Isi pesan pemberitahuan" required>
                  <textarea
                    className="input textarea"
                    rows={4}
                    value={notifyCustom}
                    onChange={(e) => setNotifyCustom(e.target.value)}
                    placeholder="Tulis pemberitahuan untuk pelanggan..."
                  />
                </Field>
              )}
              <label className="wa-check-row">
                <input type="checkbox" checked={attachPdf} onChange={(e) => setAttachPdf(e.target.checked)} />
                <span>Lampirkan file PDF Nota A4 ({order.no_nota}.pdf)</span>
              </label>
              <div className="alert alert-teal">
                <MessageCircle size={17} />
                <p>Jika WhatsApp toko sudah terhubung lewat QR Code, pesan dan PDF langsung terkirim otomatis ke pelanggan.</p>
              </div>
            </>
          ) : (
            <>
              <div className="alert alert-amber">
                <MessageCircle size={17} />
                <p>Sesi WhatsApp belum terhubung. Anda dapat mengirim pesan ini secara manual lewat <b>wa.me</b> atau hubungkan QR di WhatsApp Center.</p>
              </div>
              <Field label="Isi pesan"><textarea className="input textarea" rows={8} readOnly value={fallbackMsg.message} /></Field>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
