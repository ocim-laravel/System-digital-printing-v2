import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera, CheckCircle2, ClipboardCheck, Layers, PackageCheck, RefreshCw, Ruler, Scissors, ShieldCheck, Truck,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Order } from '../lib/types';
import { finishExtra, fmtDate, fmtDateTime, grossSize, itemSize } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Button, Empty, Field, ItemStatusBadge, Modal, OrderStatusBadge, PageHeader, PageLoader, Thumb,
} from '../components/ui';

interface FinishingData { orders: Order[] }

export default function FinishingPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<FinishingData>({ orders: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [complete, setComplete] = useState<Order | null>(null);
  const [checks, setChecks] = useState<Record<number, boolean>>({});
  const [qtyChecks, setQtyChecks] = useState<Record<number, number>>({});
  const [passOpen, setPassOpen] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<FinishingData>('/api/finishing/queue'));
    } catch (error) {
      toast.error('Gagal memuat antrean finishing', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const stats = useMemo(() => ({
    queue: data.orders.filter((o) => o.status === 'antrean_finishing').length,
    process: data.orders.filter((o) => o.status === 'proses_finishing').length,
    items: data.orders.reduce((sum, o) => sum + o.items.reduce((s, i) => s + Number(i.qty), 0), 0),
  }), [data.orders]);

  const accept = async (order: Order) => {
    setBusy(`accept-${order.id}`);
    try {
      await api('/api/finishing/accept', { method: 'POST', body: JSON.stringify({ order_id: order.id }) });
      toast.success('Order diterima finishing', order.no_nota);
      await load();
    } catch (error) {
      toast.error('Gagal menerima order', (error as Error).message);
    } finally { setBusy(''); }
  };

  const openComplete = (order: Order) => {
    setComplete(order);
    setChecks(Object.fromEntries(order.items.map((item) => [item.id, false])));
    setQtyChecks(Object.fromEntries(order.items.map((item) => [item.id, Number(item.qty)])));
    setPassOpen(false);
    setNote('');
    setPhoto(null);
  };

  const allMatch = useMemo(
    () => !!complete && complete.items.length > 0 && complete.items.every((item) => checks[item.id] && Number(qtyChecks[item.id]) === Number(item.qty)),
    [complete, checks, qtyChecks],
  );

  const verifyChecks = async (): Promise<boolean> => {
    if (!complete) return false;
    setVerifying(true);
    try {
      const data = await api<{ all_match: boolean; checks: Array<{ item_id: number; match: boolean }> }>('/api/finishing/check', {
        method: 'POST',
        body: JSON.stringify({
          order_id: complete.id,
          items: complete.items.map((item) => ({ item_id: item.id, qty_checked: Number(qtyChecks[item.id] || 0), checked: !!checks[item.id] })),
        }),
      });
      if (data.all_match) setPassOpen(true);
      else toast.warning('Belum sesuai', 'Pastikan semua item dicentang dan jumlah aktual sama dengan jumlah order.');
      return data.all_match;
    } catch (error) {
      toast.error('Gagal memverifikasi', (error as Error).message);
      return false;
    } finally { setVerifying(false); }
  };

  const submitComplete = async () => {
    if (!complete) return;
    if (!allMatch) return toast.warning('Checklist belum sesuai', 'Centang semua item dan samakan jumlah aktual dengan jumlah order.');
    if (!photo) return toast.warning('Foto bukti packing wajib diunggah');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('order_id', String(complete.id));
      form.append('photo', photo);
      form.append('note', note || 'Packing selesai');
      form.append('checklist', Object.keys(checks).filter((id) => checks[Number(id)]).join(','));
      await api('/api/finishing/complete', { method: 'POST', body: form });
      toast.success('Finishing & packing selesai', 'Pelanggan otomatis menerima WhatsApp pesanan siap diambil.');
      setComplete(null);
      setPassOpen(false);
      await load();
    } catch (error) {
      toast.error('Gagal menyelesaikan packing', (error as Error).message);
    } finally { setSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat antrean finishing..." />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Finishing"
        title="Finishing & Packing"
        subtitle="Cek setiap item dan jumlah, lakukan finishing, lalu packing dengan bukti foto."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-amber"><div className="stat-icon"><ClipboardCheck size={20} /></div><div className="stat-body"><span className="stat-label">Antrean finishing</span><strong className="stat-value">{stats.queue}</strong><span className="stat-sub">Order menunggu</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><PackageCheck size={20} /></div><div className="stat-body"><span className="stat-label">Sedang dikerjakan</span><strong className="stat-value">{stats.process}</strong><span className="stat-sub">Sedang finishing</span></div></div>
        <div className="stat-card stat-teal"><div className="stat-icon"><ShieldCheck size={20} /></div><div className="stat-body"><span className="stat-label">Total item</span><strong className="stat-value">{stats.items}</strong><span className="stat-sub">Perlu dicek kualitas</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Packing otomatis</span><strong className="stat-value">A4</strong><span className="stat-sub">Foto bukti tersimpan</span></div></div>
      </div>

      {data.orders.length === 0 ? (
        <section className="card"><Empty icon={<PackageCheck size={30} />} title="Antrean finishing kosong" message="Order muncul setelah operator menyelesaikan cetak." /></section>
      ) : (
        <div className="finishing-grid">
          {data.orders.map((order) => {
            const waiting = order.status === 'antrean_finishing';
            return (
              <article className="finishing-card" key={order.id}>
                <div className="finishing-head">
                  <div>
                    <div className="finishing-title">
                      <strong>{order.no_nota}</strong>
                      <OrderStatusBadge status={order.status} />
                      {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                    </div>
                    <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                  </div>
                  <span className="badge badge-gray">{order.items.reduce((sum, i) => sum + Number(i.qty), 0)} qty</span>
                </div>

                <div className="finishing-meta">
                  <span>Deadline <b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></span>
                  <span>Masuk finishing <b>{fmtDateTime(order.updated_at)}</b></span>
                  <span>Finisher <b>{order.finisher_name || '—'}</b></span>
                </div>

                <div className="finishing-items">
                  {order.items.map((item) => {
                    const finishingLabel = item.finishing_name || 'Tanpa Finishing';
                    const hasFinishing = Boolean(item.finishing_name && item.finishing_name.toLowerCase() !== 'tanpa finishing');
                    const extra = finishExtra(item);
                    const gross = grossSize(item);
                    const printedOk = Number(item.printed_qty) >= Number(item.qty);
                    return (
                      <div className="finishing-item" key={item.id}>
                        <div className="finishing-item-head">
                          <Thumb src={item.preview_url} size={50} alt={item.name} />
                          <div className="finishing-item-title">
                            <strong>{item.name}</strong>
                            {item.notes && <p className="finishing-item-note">{item.notes}</p>}
                          </div>
                          <ItemStatusBadge status={item.status} />
                        </div>
                        <div className="finishing-specs">
                          <div className="finishing-spec is-size">
                            <span className="finishing-spec-label"><Ruler size={12} /> Ukuran</span>
                            <strong className="finishing-spec-val">{itemSize(item)}</strong>
                            {(extra || gross !== '—') && (
                              <span className="finishing-spec-sub">{extra ? `Ekstra ${extra}` : `Kotor ${gross}`}</span>
                            )}
                          </div>
                          <div className={`finishing-spec is-finishing ${hasFinishing ? 'has-finishing' : ''}`}>
                            <span className="finishing-spec-label"><Scissors size={12} /> Jenis Finishing</span>
                            <strong className="finishing-spec-val">{finishingLabel}</strong>
                          </div>
                          <div className="finishing-spec is-qty">
                            <span className="finishing-spec-label"><Layers size={12} /> Qty</span>
                            <strong className="finishing-spec-val">{item.qty} pcs</strong>
                            <span className={`finishing-spec-sub ${printedOk ? 'text-green' : 'text-amber'}`}>
                              Cetak {item.printed_qty || 0}/{item.qty}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="finishing-foot">
                  <Button variant="ghost" size="sm" icon={<Truck size={14} />} onClick={() => navigate(`/orders/${order.id}`)}>Detail order</Button>
                  {waiting
                    ? <Button size="sm" loading={busy === `accept-${order.id}`} onClick={() => accept(order)}>Terima & Mulai Finishing</Button>
                    : <Button size="sm" icon={<Camera size={14} />} onClick={() => openComplete(order)}>Selesai & Packing</Button>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={!!complete}
        onClose={() => setComplete(null)}
        title="Selesai Finishing & Packing"
        subtitle={complete ? `${complete.no_nota} • ${complete.customer_name}` : ''}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => setComplete(null)}>Batal</Button><Button loading={saving} icon={<Camera size={15} />} onClick={submitComplete}>Simpan & Selesaikan</Button></>}
      >
        {complete && (
          <div className="stack">
            <div className="alert alert-indigo"><ShieldCheck size={17} /><p>Periksa setiap item: jumlah, ukuran, kualitas cetak, dan finishing. Centang semua item sebelum packing.</p></div>
            <div className="check-list">
              {complete.items.map((item) => {
                const match = checks[item.id] && Number(qtyChecks[item.id]) === Number(item.qty);
                const finishingLabel = item.finishing_name || 'Tanpa Finishing';
                const hasFinishing = Boolean(item.finishing_name && item.finishing_name.toLowerCase() !== 'tanpa finishing');
                const extra = finishExtra(item);
                return (
                  <label className={`check-item ${match ? 'done' : ''}`} key={item.id}>
                    <input type="checkbox" checked={!!checks[item.id]} onChange={(e) => setChecks((prev) => ({ ...prev, [item.id]: e.target.checked }))} />
                    <Thumb src={item.preview_url || complete?.preview_active?.file_url} size={48} alt={item.name} />
                    <div className="check-item-main">
                      <strong>{item.name}</strong>
                      <div className="finishing-specs compact">
                        <div className="finishing-spec is-size">
                          <span className="finishing-spec-label">Ukuran</span>
                          <strong className="finishing-spec-val">{itemSize(item)}</strong>
                          {extra && <span className="finishing-spec-sub">{extra}</span>}
                        </div>
                        <div className={`finishing-spec is-finishing ${hasFinishing ? 'has-finishing' : ''}`}>
                          <span className="finishing-spec-label">Finishing</span>
                          <strong className="finishing-spec-val">{finishingLabel}</strong>
                        </div>
                        <div className="finishing-spec is-qty">
                          <span className="finishing-spec-label">Qty Order</span>
                          <strong className="finishing-spec-val">{item.qty} pcs</strong>
                        </div>
                      </div>
                      {item.notes && <span className="finishing-item-note">Catatan: {item.notes}</span>}
                    </div>
                    <div className="check-qty">
                      <span className="muted small">Aktual / {item.qty}</span>
                      <input
                        className="input input-inline"
                        type="number"
                        min={0}
                        max={Number(item.qty)}
                        value={qtyChecks[item.id] ?? ''}
                        onChange={(e) => setQtyChecks((prev) => ({ ...prev, [item.id]: Number(e.target.value) }))}
                      />
                      <span className={`badge badge-${match ? 'green' : 'gray'}`}>{match ? 'Sesuai' : 'Belum'}</span>
                    </div>
                  </label>
                );
              })}
            </div>
            <Button variant="soft" loading={verifying} icon={<ClipboardCheck size={15} />} onClick={verifyChecks}>Verifikasi Jumlah & Item</Button>
            <Field label="Catatan packing (opsional)"><textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Jumlah paket, kondisi, instruksi pengambilan..." /></Field>
            <div className="upload-drop">
              <Camera size={26} />
              <strong>{photo ? photo.name : 'Foto bukti packing wajib'}</strong>
              <span>Ambil foto seluruh pesanan yang sudah dipacking</span>
              <input type="file" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={passOpen}
        onClose={() => setPassOpen(false)}
        title="Jumlah dan item sudah sesuai"
        subtitle={complete ? `${complete.no_nota} • ${complete.customer_name}` : ''}
        size="sm"
        footer={<Button icon={<CheckCircle2 size={15} />} onClick={() => setPassOpen(false)}>Lanjut Packing</Button>}
      >
        <div className="check-pass">
          <span className="check-pass-icon"><CheckCircle2 size={32} /></span>
          <strong>Semua item sudah dicentang dengan jumlah yang cocok.</strong>
          <p>Silakan lanjut unggah foto bukti packing dan selesaikan order.</p>
        </div>
      </Modal>
    </div>
  );
}
