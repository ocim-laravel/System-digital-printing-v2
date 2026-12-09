import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, Clock, Download,
  FileImage, PackageCheck, ReceiptText, Ruler, ShieldCheck, Truck, Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import { fmtDate, fmtDateTime, rp } from '../../lib/format';
import PublicShell, { type CompanyInfo } from '../../components/PublicShell';

interface PublicItem {
  id: number; name: string; qty: number; width_m: number; height_m: number;
  unit_price: number; subtotal: number; notes?: string; status: string;
  preview_url?: string; finishing_name?: string; revision_count?: number;
}
interface PublicOrder {
  id: number; no_nota: string; status: string; payment_status: string; design_status: string;
  subtotal: number; discount: number; tax_amount: number; total: number; paid: number; remaining: number;
  priority: string; notes?: string; design_brief?: string; due_date?: string; deadline?: string;
  approval_token: string; approved_name?: string; approved_at?: string; revision_note?: string;
  picked_up_at?: string; created_at: string;
  preview_active?: { id: number; file_url: string; note?: string | null; version: number; is_active: number; created_at: string } | null;
  customer: { name: string; phone: string; company?: string; address?: string; category?: string };
  items: PublicItem[];
  payments: Array<{ id: number; amount: number; method: string; date: string; note?: string }>;
  revisions: Array<{ id: number; note: string; requested_by?: string; status: string; created_at: string }>;
  timeline: Array<{
    id: number; stage: string; title: string; description?: string; actor_name?: string;
    preview_url?: string | null; preview_version?: number | null; event_tag?: string | null; created_at: string;
  }>;
  links: { self: string; approval: string; pdf: string };
  can_download_nota: boolean;
}
interface CustomerData {
  customer: { name: string; company?: string; phone: string; email?: string; address?: string; category?: string };
  orders: PublicOrder[];
  summary: { active: number; outstanding: number; total_orders: number };
  company: CompanyInfo;
}

const STATUS_LABEL: Record<string, string> = {
  baru: 'Order diterima', desain: 'Proses desain', menunggu_acc: 'Menunggu persetujuan Anda',
  revisi: 'Revisi desain', siap_cetak: 'Siap cetak', antrean_cetak: 'Antrean cetak',
  proses_cetak: 'Sedang dicetak', antrean_finishing: 'Antrean finishing',
  proses_finishing: 'Finishing', siap_diambil: 'Siap diambil', selesai: 'Selesai', dibatalkan: 'Dibatalkan',
};
const STEPS = ['Order', 'Desain', 'ACC', 'Cetak', 'Finishing', 'Siap'];
const STATUS_STEP: Record<string, number> = {
  baru: 0, desain: 1, menunggu_acc: 2, revisi: 2, siap_cetak: 3, antrean_cetak: 3,
  proses_cetak: 3, antrean_finishing: 4, proses_finishing: 4, siap_diambil: 5, selesai: 5, dibatalkan: 0,
};

export default function CustomerPortalPage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<CustomerData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setData(await api<CustomerData>(`/api/public/customer/${token}`));
    } catch (err) {
      setError((err as Error).message);
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (data?.orders.length && open === null) {
      const active = data.orders.find((o) => !['selesai', 'dibatalkan'].includes(o.status));
      setOpen(active?.id ?? data.orders[0].id);
    }
  }, [data, open]);

  const orders = useMemo(() => data?.orders || [], [data]);

  if (loading) {
    return <PublicShell company={{ name: 'Reffo Digital Printing' }}><div className="public-loading">Memuat halaman pelanggan…</div></PublicShell>;
  }

  if (error || !data) {
    return (
      <PublicShell company={{ name: 'Reffo Digital Printing' }}>
        <div className="public-error">
          <ShieldCheck size={40} />
          <h1>Halaman tidak ditemukan</h1>
          <p>{error || 'Link pelanggan tidak valid atau sudah kedaluwarsa.'}</p>
          <p className="muted">Silakan hubungi admin Reffo Digital Printing untuk mendapatkan link terbaru.</p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell company={data.company} wide>
      <section className="portal-hero">
        <div>
          <span className="portal-eyebrow"><BadgeCheck size={14} /> Portal Pelanggan</span>
          <h1>Halo, {data.customer.name} 👋</h1>
          <p>{data.customer.company ? `${data.customer.company} • ` : ''}Pantau order, setujui desain, cek tagihan, dan unduh nota digital Anda di sini.</p>
        </div>
        <div className="portal-company">
          <strong>{data.company.name}</strong>
          <span>{data.company.address}</span>
          {data.company.phone && <span>{data.company.phone}</span>}
        </div>
      </section>

      <div className="portal-stats">
        <div className="portal-stat"><span><Truck size={17} /> Order aktif</span><strong>{data.summary.active}</strong><small>Sedang diproses</small></div>
        <div className="portal-stat"><span><Wallet size={17} /> Sisa tagihan</span><strong>{rp(data.summary.outstanding)}</strong><small>Belum lunas</small></div>
        <div className="portal-stat"><span><ReceiptText size={17} /> Total order</span><strong>{data.summary.total_orders}</strong><small>Riwayat transaksi</small></div>
      </div>

      <section className="portal-orders">
        <div className="portal-section-head">
          <div><h2>Order Anda</h2><p>Klik order untuk melihat detail, timeline, dan aksi yang tersedia.</p></div>
          <button className="btn btn-ghost btn-sm" onClick={load}><Clock size={14} /><span>Muat ulang</span></button>
        </div>

        {orders.length === 0 && <div className="public-empty">Belum ada order atas nama Anda.</div>}

        {orders.map((order) => {
          const isOpen = open === order.id;
          const pendingAcc = ['menunggu_acc', 'revisi'].includes(order.design_status) && !['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status);
          const step = STATUS_STEP[order.status] ?? 0;
          return (
            <article className={`portal-order ${isOpen ? 'open' : ''}`} key={order.id}>
              <button className="portal-order-head" onClick={() => setOpen(isOpen ? null : order.id)}>
                <div>
                  <div className="portal-order-title">
                    <strong>{order.no_nota}</strong>
                    {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                    <span className={`badge badge-${order.payment_status === 'lunas' ? 'green' : order.payment_status === 'dp' ? 'amber' : 'red'}`}>
                      {order.payment_status === 'lunas' ? 'Lunas' : order.payment_status === 'dp' ? 'DP' : 'Belum lunas'}
                    </span>
                  </div>
                  <span className="portal-order-sub">{fmtDate(order.created_at)} • {order.items.length} item • {rp(order.total)}</span>
                </div>
                <div className="portal-order-state">
                  <span className="portal-status">{STATUS_LABEL[order.status] || order.status}</span>
                  {order.deadline && <span className="portal-deadline"><CalendarDays size={13} /> {fmtDate(order.deadline)}</span>}
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </div>
              </button>

              <div className="portal-progress">
                {STEPS.map((label, index) => (
                  <React.Fragment key={label}>
                    <span className={`portal-step ${index <= step ? 'done' : ''} ${index === step ? 'current' : ''}`}>
                      <i>{index < step || order.status === 'selesai' ? <CheckCircle2 size={11} /> : index + 1}</i>
                      {label}
                    </span>
                    {index < STEPS.length - 1 && <span className={`portal-step-line ${index < step ? 'done' : ''}`} />}
                  </React.Fragment>
                ))}
              </div>

              {isOpen && (
                <div className="portal-order-body">
                  {pendingAcc && (
                    <div className="portal-action-banner">
                      <div>
                        <strong>Desain siap ditinjau</strong>
                        <p>Preview desain sudah diunggah. Mohon periksa dan setujui, atau ajukan revisi bila perlu.</p>
                      </div>
                      <a className="btn btn-primary btn-md" href={`/acc/${order.approval_token}`}>
                        Review Desain <ArrowRight size={15} />
                      </a>
                    </div>
                  )}

                  {order.approved_at && (
                    <div className="portal-approved"><CheckCircle2 size={16} /> Desain disetujui oleh <b>{order.approved_name}</b> • {fmtDateTime(order.approved_at)}</div>
                  )}

                  <div className="portal-items">
                    {order.items.map((item) => {
                      const itemPreview = order.preview_active?.file_url || item.preview_url;
                      return (
                      <div className="portal-item" key={item.id}>
                        {itemPreview ? (
                          <a href={itemPreview} target="_blank" rel="noreferrer" className="portal-thumb">
                            <img src={itemPreview} alt={item.name} />
                          </a>
                        ) : (
                          <div className="portal-thumb empty"><FileImage size={22} /></div>
                        )}
                        <div className="portal-item-info">
                          <strong>{item.name}</strong>
                          <span><Ruler size={13} /> {Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : 'Satuan'} • {item.qty} qty</span>
                          <span>{item.finishing_name ? `Finishing: ${item.finishing_name}` : 'Tanpa finishing'}{item.notes ? ` • ${item.notes}` : ''}</span>
                        </div>
                        <div className="portal-item-price">
                          <span>{rp(item.unit_price)} / unit</span>
                          <strong>{rp(item.subtotal)}</strong>
                          {item.revision_count ? <span className="text-amber">{item.revision_count}× revisi</span> : null}
                        </div>
                      </div>
                      );
                    })}
                  </div>

                  <div className="portal-columns">
                    <div className="portal-panel">
                      <h3><ReceiptText size={16} /> Rincian Tagihan</h3>
                      <div className="portal-money"><span>Subtotal</span><b>{rp(order.subtotal)}</b></div>
                      {Number(order.discount) > 0 && <div className="portal-money"><span>Diskon</span><b>− {rp(order.discount)}</b></div>}
                      {Number(order.tax_amount) > 0 && <div className="portal-money"><span>Pajak</span><b>{rp(order.tax_amount)}</b></div>}
                      <div className="portal-money total"><span>Total</span><b>{rp(order.total)}</b></div>
                      <div className="portal-money"><span>Dibayar</span><b className="text-green">{rp(order.paid)}</b></div>
                      <div className="portal-money remaining"><span>Sisa</span><b>{rp(order.remaining)}</b></div>
                      {order.payments.length > 0 && (
                        <div className="portal-payments">
                          <span>Pembayaran</span>
                          {order.payments.map((pay) => (
                            <div key={pay.id}><small>{fmtDate(pay.date)} • {pay.method}</small><b>{rp(pay.amount)}</b></div>
                          ))}
                        </div>
                      )}
                      {order.can_download_nota ? (
                        <a className="btn btn-secondary btn-sm full" href={order.links.pdf} target="_blank" rel="noreferrer"><Download size={14} /><span>Unduh Nota PDF A4</span></a>
                      ) : (
                        <div className="portal-note"><ShieldCheck size={14} /> Nota PDF dapat diunduh setelah produksi selesai dan pembayaran lunas.</div>
                      )}
                    </div>

                    <div className="portal-panel">
                      <h3><PackageCheck size={16} /> Timeline Produksi</h3>
                      <div className="portal-timeline">
                        {order.timeline.length === 0 && <p className="muted small">Belum ada aktivitas.</p>}
                        {[...order.timeline].reverse().map((event) => (
                          <div className="portal-timeline-item" key={event.id}>
                            <span className={`portal-dot stage-${event.stage}`} />
                            <div>
                              <strong>
                                {event.title}
                                {event.preview_version != null && <span className="badge badge-indigo"> v{event.preview_version}</span>}
                                {event.event_tag === 'acc_disetujui' && <span className="badge badge-green"> Gambar di-ACC</span>}
                                {event.event_tag === 'revisi_diminta' && <span className="badge badge-orange"> Direvisi</span>}
                              </strong>
                              {event.description && <p>{event.description}</p>}
                              {event.preview_url && (
                                <a className="timeline-media" href={event.preview_url} target="_blank" rel="noreferrer">
                                  <img src={event.preview_url} alt={event.title} />
                                  <div className="timeline-media-meta">
                                    <strong>{event.event_tag === 'acc_disetujui' ? 'Gambar yang di-ACC' : event.event_tag === 'revisi_diminta' ? 'Gambar yang direvisi' : 'Preview desain'}{event.preview_version ? ` v${event.preview_version}` : ''}</strong>
                                    <span>Klik untuk memperbesar</span>
                                  </div>
                                </a>
                              )}
                              <small>{fmtDateTime(event.created_at)}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {order.revisions.length > 0 && (
                    <div className="portal-panel">
                      <h3><Clock size={16} /> Riwayat Revisi</h3>
                      {order.revisions.map((rev) => (
                        <div className="portal-revision" key={rev.id}>
                          <span className={`badge badge-${rev.status === 'selesai' ? 'green' : 'amber'}`}>{rev.status}</span>
                          <div><p>{rev.note}</p><small>{rev.requested_by || 'Pelanggan'} • {fmtDateTime(rev.created_at)}</small></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      <div className="portal-help">
        <div><strong>Butuh bantuan?</strong><p>Hubungi kami untuk pertanyaan tentang order, desain, atau pembayaran.</p></div>
        <div className="portal-help-actions">
          {data.company.phone && <a className="btn btn-primary btn-sm" href={`https://wa.me/${String(data.company.phone).replace(/^0/, '62').replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp Admin</a>}
          {data.customer.phone && <span className="muted small">Terdaftar: {data.customer.phone}</span>}
        </div>
      </div>
    </PublicShell>
  );
}
