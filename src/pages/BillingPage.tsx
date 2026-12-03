import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Banknote, Download, FileText, MessageCircle, ReceiptText, Send, TrendingUp, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Order } from '../lib/types';
import { fmtDate, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Button, CopyButton, Empty, Field, Modal, OrderStatusBadge, PageHeader, PageLoader,
  PaymentBadge, SearchBox, Tabs,
} from '../components/ui';

const TABS = [
  { key: 'all', label: 'Semua' },
  { key: 'belum_lunas', label: 'Belum Lunas' },
  { key: 'dp', label: 'DP / Sebagian' },
  { key: 'lunas', label: 'Lunas' },
];

export default function BillingPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [payment, setPayment] = useState({ amount: '', method: 'Transfer', date: new Date().toISOString().slice(0, 10), note: '' });
  const [proof, setProof] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [waOrder, setWaOrder] = useState<Order | null>(null);
  const [waResult, setWaResult] = useState<{ id: number; wa_url: string; message: string } | null>(null);
  const [waLoading, setWaLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ orders: Order[] }>('/api/orders?limit=100');
      setOrders(data.orders);
    } catch (error) {
      toast.error('Gagal memuat tagihan', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (tab !== 'all' && order.payment_status !== tab) return false;
      if (!q) return true;
      return order.no_nota.toLowerCase().includes(q)
        || order.customer_name?.toLowerCase().includes(q)
        || (order.customer_company || '').toLowerCase().includes(q)
        || order.customer_phone?.includes(q);
    });
  }, [orders, tab, search]);

  const stats = useMemo(() => ({
    billed: orders.reduce((sum, o) => sum + Number(o.total), 0),
    paid: orders.reduce((sum, o) => sum + Number(o.paid), 0),
    outstanding: orders.filter((o) => o.payment_status !== 'lunas' && o.status !== 'dibatalkan').reduce((sum, o) => sum + Number(o.remaining), 0),
    count: orders.filter((o) => o.payment_status !== 'lunas' && o.status !== 'dibatalkan').length,
  }), [orders]);

  const openPay = (order: Order) => {
    setPayOrder(order);
    setPayment({ amount: String(order.remaining || ''), method: 'Transfer', date: new Date().toISOString().slice(0, 10), note: '' });
    setProof(null);
  };

  const submitPayment = async () => {
    if (!payOrder) return;
    if (!Number(payment.amount)) return toast.warning('Nominal belum diisi');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('amount', payment.amount);
      form.append('method', payment.method);
      form.append('date', payment.date);
      if (payment.note) form.append('note', payment.note);
      if (proof) form.append('proof', proof);
      const data = await api<{ order: Order }>(`/api/orders/${payOrder.id}/payments`, { method: 'POST', body: form });
      setOrders((prev) => prev.map((o) => o.id === data.order.id ? { ...o, ...data.order } : o));
      setPayOrder(null);
      toast.success('Pembayaran dicatat', `${rp(payment.amount)} untuk ${payOrder.no_nota}.`);
    } catch (error) {
      toast.error('Gagal mencatat pembayaran', (error as Error).message);
    } finally { setSaving(false); }
  };

  const openWa = async (order: Order, template: string) => {
    setWaOrder(order);
    setWaResult(null);
    setWaLoading(true);
    try {
      const data = await api<{ sent: boolean; error?: string; message: { id: number; wa_url: string; message: string } }>(
        `/api/orders/${order.id}/send-wa`,
        { method: 'POST', body: JSON.stringify({ template, source: 'billing', deliver: true }) },
      );
      if (data.sent) {
        toast.success('Pengingat tagihan terkirim otomatis', `${order.no_nota} ke ${order.customer_phone}`);
        setWaOrder(null);
      } else {
        setWaResult(data.message);
        toast.warning('WhatsApp belum terhubung', data.error || 'Kirim manual lewat wa.me atau scan QR di WhatsApp Center.');
      }
    } catch (error) {
      toast.error('Gagal mengirim pengingat', (error as Error).message);
      setWaOrder(null);
    } finally {
      setWaLoading(false);
    }
  };

  if (loading) return <PageLoader label="Memuat tagihan..." />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Keuangan"
        title="Tagihan & Nota"
        subtitle="Kelola piutang, catat pembayaran, kirim pengingat, dan unduh nota A4."
        actions={<Button variant="secondary" icon={<Download size={16} />} onClick={() => navigate('/orders?payment=belum_lunas')}>Order belum lunas</Button>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-teal"><div className="stat-icon"><ReceiptText size={20} /></div><div className="stat-body"><span className="stat-label">Total tagihan</span><strong className="stat-value">{rp(stats.billed)}</strong><span className="stat-sub">{orders.length} nota</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><TrendingUp size={20} /></div><div className="stat-body"><span className="stat-label">Sudah dibayar</span><strong className="stat-value">{rp(stats.paid)}</strong><span className="stat-sub">Seluruh pembayaran</span></div></div>
        <div className="stat-card stat-amber"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Piutang berjalan</span><strong className="stat-value">{rp(stats.outstanding)}</strong><span className="stat-sub">{stats.count} nota belum lunas</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><Banknote size={20} /></div><div className="stat-body"><span className="stat-label">Rata-rata nota</span><strong className="stat-value">{rp(orders.length ? stats.billed / orders.length : 0)}</strong><span className="stat-sub">Nilai transaksi</span></div></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <Tabs tabs={TABS.map((t) => ({ ...t, count: t.key === 'all' ? orders.length : orders.filter((o) => o.payment_status === t.key).length }))} active={tab} onChange={setTab} />
          <SearchBox value={search} onChange={setSearch} placeholder="Cari nota atau pelanggan..." />
        </div>

        {filtered.length === 0 ? (
          <Empty icon={<FileText size={30} />} title="Tidak ada tagihan" message="Ubah filter atau buat order baru." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nota</th><th>Pelanggan</th><th>Status</th><th>Total</th><th>Dibayar</th><th>Sisa</th><th>Jatuh tempo</th><th /></tr></thead>
              <tbody>
                {filtered.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <button className="link-strong" onClick={() => navigate(`/orders/${order.id}`)}>{order.no_nota}</button>
                      <div className="cell-sub">{fmtDate(order.created_at)}</div>
                    </td>
                    <td>
                      <strong>{order.customer_name}</strong>
                      <div className="cell-sub">{order.customer_company || order.customer_phone}</div>
                    </td>
                    <td><PaymentBadge status={order.payment_status} /><div className="cell-sub"><OrderStatusBadge status={order.status} /></div></td>
                    <td className="money">{rp(order.total)}</td>
                    <td className="money text-green">{rp(order.paid)}</td>
                    <td className={`money ${Number(order.remaining) > 0 ? 'text-danger' : 'muted'}`}>{rp(order.remaining)}</td>
                    <td>{order.due_date ? fmtDate(order.due_date) : '—'}</td>
                    <td className="row-action">
                      {Number(order.remaining) > 0 && order.status !== 'dibatalkan' && (
                        <Button size="sm" variant="soft" icon={<Banknote size={14} />} onClick={() => openPay(order)}>Bayar</Button>
                      )}
                      {Number(order.remaining) > 0 && (
                        <button className="icon-btn" title="Kirim pengingat WhatsApp" onClick={() => openWa(order, 'reminder')}><MessageCircle size={16} /></button>
                      )}
                      <button className="icon-btn" title="Nota" onClick={() => navigate(`/nota/${order.id}`)}><ReceiptText size={16} /></button>
                      <button className="icon-btn" title="Unduh PDF" onClick={() => apiDownload(`/api/orders/${order.id}/nota.pdf`, `${order.no_nota}.pdf`).catch((e) => toast.error('Gagal unduh', e.message))}><Download size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={!!payOrder}
        onClose={() => setPayOrder(null)}
        title="Catat Pembayaran"
        subtitle={payOrder ? `${payOrder.no_nota} • sisa ${rp(payOrder.remaining)}` : ''}
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setPayOrder(null)}>Batal</Button><Button loading={saving} onClick={submitPayment}>Simpan Pembayaran</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nominal" required><input className="input" type="number" min="1" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></Field>
            <Field label="Metode"><select className="input" value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}><option>Tunai</option><option>Transfer</option><option>QRIS</option></select></Field>
            <Field label="Tanggal"><input className="input" type="date" value={payment.date} onChange={(e) => setPayment({ ...payment, date: e.target.value })} /></Field>
            <Field label="Bukti bayar (opsional)"><input className="input" type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] || null)} /></Field>
          </div>
          <Field label="Catatan"><input className="input" value={payment.note} onChange={(e) => setPayment({ ...payment, note: e.target.value })} placeholder="DP, pelunasan, dll." /></Field>
          {payOrder && Number(payment.amount) >= Number(payOrder.remaining) && <div className="alert alert-teal"><Banknote size={17} /><p>Pembayaran ini akan melunasi nota dan mengubah status menjadi <b>lunas</b>.</p></div>}
        </div>
      </Modal>

      <Modal
        open={!!waOrder}
        onClose={() => setWaOrder(null)}
        title="Kirim WhatsApp"
        subtitle={waOrder ? `${waOrder.no_nota} • ${waOrder.customer_name}` : ''}
        footer={waResult ? (
          <>
            <Button variant="secondary" onClick={() => setWaOrder(null)}>Tutup</Button>
            <Button variant="soft" onClick={() => { setWaOrder(null); navigate('/whatsapp'); }}>Scan QR WA</Button>
            <a className="btn btn-primary btn-md" href={waResult.wa_url} target="_blank" rel="noreferrer" onClick={() => api(`/api/wa-messages/${waResult.id}/sent`, { method: 'POST' }).catch(() => {})}><Send size={15} /><span>Buka wa.me</span></a>
          </>
        ) : <Button variant="secondary" onClick={() => setWaOrder(null)}>Batal</Button>}
      >
        <div className="stack">
          {waLoading && <PageLoader label="Mengirim pengingat WhatsApp..." />}
          {waResult && (
            <>
              <div className="alert alert-amber"><MessageCircle size={17} /><p>WhatsApp toko belum terhubung. Kirim manual lewat <b>wa.me</b> atau hubungkan QR di WhatsApp Center.</p></div>
              <Field label="Pesan otomatis"><textarea className="input textarea" rows={9} readOnly value={waResult.message} /></Field>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
