import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera, CheckCircle2, ClipboardCheck, Eye, FileImage, Layers, Lock,
  PackageCheck, RefreshCw, Ruler, Save, Scissors, ShieldCheck,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { FinishingCheck, Order } from '../lib/types';
import { finishExtra, fmtDate, fmtDateTime, grossSize, itemSize } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import DivisionAttendance from '../components/DivisionAttendance';
import {
  Button, Empty, Field, Modal, OrderStatusBadge, PageHeader, ErrorState, PageLoader,
} from '../components/ui';

interface FinishingData { orders: Order[] }
type ModalTab = 'checklist' | 'packing';

export default function FinishingPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<FinishingData>({ orders: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [complete, setComplete] = useState<Order | null>(null);
  const [modalTab, setModalTab] = useState<ModalTab>('checklist');
  const [checks, setChecks] = useState<Record<number, boolean>>({});
  const [qtyChecks, setQtyChecks] = useState<Record<number, number>>({});
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setData(await api<FinishingData>('/api/finishing/queue'));
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat antrean finishing', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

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
    const savedMap = new Map<number, FinishingCheck>(
      (order.finishing_checks || []).map((c) => [Number(c.order_item_id), c]),
    );
    const nextChecks: Record<number, boolean> = {};
    const nextQty: Record<number, number> = {};
    order.items.forEach((item) => {
      const saved = savedMap.get(Number(item.id));
      nextChecks[item.id] = Number(saved?.checked || 0) === 1;
      nextQty[item.id] = saved && Number(saved.checked) === 1 && Number(saved.qty_checked) > 0
        ? Number(saved.qty_checked)
        : Number(item.qty);
    });
    const savedAllMatch = order.items.length > 0 && order.items.every((item) => {
      const saved = savedMap.get(Number(item.id));
      return Number(saved?.checked || 0) === 1 && Number(saved?.qty_checked || 0) === Number(item.qty);
    });
    setComplete(order);
    setChecks(nextChecks);
    setQtyChecks(nextQty);
    setModalTab(savedAllMatch ? 'packing' : 'checklist');
    setNote('');
    setPhoto(null);
  };

  const allCheckedLocal = useMemo(
    () => !!complete && complete.items.length > 0 && complete.items.every(
      (item) => checks[item.id] && Number(qtyChecks[item.id]) === Number(item.qty),
    ),
    [complete, checks, qtyChecks],
  );

  const allSavedMatch = useMemo(() => {
    if (!complete || complete.items.length === 0) return false;
    const savedMap = new Map<number, FinishingCheck>(
      (complete.finishing_checks || []).map((c) => [Number(c.order_item_id), c]),
    );
    return complete.items.every((item) => {
      const saved = savedMap.get(Number(item.id));
      return Number(saved?.checked || 0) === 1 && Number(saved?.qty_checked || 0) === Number(item.qty);
    });
  }, [complete]);

  const checkedCountLocal = useMemo(
    () => (complete ? complete.items.filter((i) => !!checks[i.id]).length : 0),
    [complete, checks],
  );

  const saveCheckedItems = async () => {
    if (!complete) return;
    const prevCheckedIds = new Set(
      (complete.finishing_checks || [])
        .filter((c) => Number(c.checked) === 1)
        .map((c) => Number(c.order_item_id)),
    );
    const itemsToSave = complete.items.filter(
      (item) => !!checks[item.id] || prevCheckedIds.has(Number(item.id)),
    );
    if (itemsToSave.length === 0) {
      toast.warning('Belum ada item dicentang', 'Centang item yang sudah selesai dicek untuk disimpan.');
      return;
    }

    setVerifying(true);
    try {
      const res = await api<{
        all_match: boolean;
        checks: Array<{ item_id: number; qty: number; qty_checked: number; checked: boolean; match: boolean }>;
      }>('/api/finishing/check', {
        method: 'POST',
        body: JSON.stringify({
          order_id: complete.id,
          items: itemsToSave.map((item) => ({
            item_id: item.id,
            qty_checked: Number(qtyChecks[item.id] || 0),
            checked: !!checks[item.id],
          })),
        }),
      });

      const updatedChecks: FinishingCheck[] = (res.checks || []).map((c, idx) => ({
        id: idx + 1,
        order_item_id: Number(c.item_id),
        qty_checked: Number(c.qty_checked),
        checked: c.checked ? 1 : 0,
      }));
      setComplete((prev) => (prev ? { ...prev, finishing_checks: updatedChecks } : prev));
      await load();

      if (res.all_match) {
        toast.success('Semua item tercentang & sesuai', 'Lanjut ke tab ambil bukti packing (wajib).');
        setModalTab('packing');
      } else {
        const savedCheckedCount = (res.checks || []).filter((c) => c.checked).length;
        toast.success(
          `${savedCheckedCount} dari ${complete.items.length} item tersimpan`,
          'Centang seluruh item dengan qty sesuai untuk lanjut ke tab bukti packing.',
        );
      }
    } catch (error) {
      toast.error('Gagal menyimpan pengecekan', (error as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  const submitComplete = async () => {
    if (!complete) return;
    if (!allSavedMatch) {
      setModalTab('checklist');
      return toast.warning('Checklist belum lengkap', 'Centang dan simpan semua item terlebih dahulu.');
    }
    if (!photo) return toast.warning('Foto bukti packing wajib diunggah');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('order_id', String(complete.id));
      form.append('photo', photo);
      form.append('note', note || 'Packing selesai');
      form.append('checklist', complete.items.map((i) => i.id).join(','));
      await api('/api/finishing/complete', { method: 'POST', body: form });
      toast.success('Finishing & packing selesai', 'Status order diperbarui menjadi siap diambil.');
      setComplete(null);
      setPhoto(null);
      setNote('');
      await load();
    } catch (error) {
      toast.error('Gagal menyelesaikan packing', (error as Error).message);
    } finally { setSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat antrean finishing..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const modalPreviewUrl = complete
    ? (complete.preview_active?.file_url || complete.items.find((i) => i.preview_url)?.preview_url || null)
    : null;
  const modalApprovedTime = complete
    ? (complete.approved_at
      ? fmtDateTime(complete.approved_at)
      : complete.preview_active?.created_at
        ? `${fmtDateTime(complete.preview_active.created_at)} (Preview)`
        : 'Belum tercatat')
    : '—';
  const modalNote = complete
    ? ([complete.preview_active?.note, complete.notes].filter(Boolean).join(' • ') || 'Tidak ada catatan')
    : '—';

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Finishing"
        title="Finishing & Packing"
        subtitle="Cek setiap item dan jumlah, lakukan finishing, lalu packing dengan bukti foto wajib."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>}
      />

      <DivisionAttendance role="finishing" />

      <div className="stat-grid">
        <div className="stat-card stat-amber"><div className="stat-icon"><ClipboardCheck size={20} /></div><div className="stat-body"><span className="stat-label">Antrean finishing</span><strong className="stat-value">{stats.queue}</strong><span className="stat-sub">Order selesai cetak</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><PackageCheck size={20} /></div><div className="stat-body"><span className="stat-label">Sedang dikerjakan</span><strong className="stat-value">{stats.process}</strong><span className="stat-sub">Sedang finishing</span></div></div>
        <div className="stat-card stat-teal"><div className="stat-icon"><ShieldCheck size={20} /></div><div className="stat-body"><span className="stat-label">Total item</span><strong className="stat-value">{stats.items}</strong><span className="stat-sub">Perlu dicek kualitas</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Bukti packing</span><strong className="stat-value">Wajib</strong><span className="stat-sub">Foto sebelum selesai</span></div></div>
      </div>

      {data.orders.length === 0 ? (
        <section className="card"><Empty icon={<PackageCheck size={30} />} title="Antrean finishing kosong" message="Order muncul setelah operator menyelesaikan cetak." /></section>
      ) : (
        <div className="finishing-grid">
          {data.orders.map((order) => {
            const waiting = order.status === 'antrean_finishing';
            const previewUrl = order.preview_active?.file_url || order.items.find((i) => i.preview_url)?.preview_url || null;
            const totalQty = order.items.reduce((sum, i) => sum + Number(i.qty || 0), 0);
            const distinctFinishings = Array.from(
              new Set(
                order.items
                  .map((i) => (i.finishing_name || '').trim())
                  .filter((n) => n && n.toLowerCase() !== 'tanpa finishing'),
              ),
            );
            const savedCheckedCount = (order.finishing_checks || []).filter((c) => Number(c.checked) === 1).length;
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
                  {savedCheckedCount > 0 && (
                    <span className="badge badge-teal">Cek {savedCheckedCount}/{order.items.length}</span>
                  )}
                </div>

                <div className="finishing-meta">
                  <span>Deadline <b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></span>
                  <span>Masuk <b>{fmtDateTime(order.updated_at)}</b></span>
                  {order.finisher_name && <span>Finisher <b>{order.finisher_name}</b></span>}
                </div>

                {previewUrl ? (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="finishing-card-preview"
                    title="Lihat preview ukuran penuh"
                  >
                    <img src={previewUrl} alt={`Preview ${order.no_nota}`} />
                  </a>
                ) : (
                  <div className="finishing-card-preview-empty">
                    <FileImage size={24} />
                    <span>Belum ada preview order</span>
                  </div>
                )}

                <div className="finishing-card-summary">
                  <div className="finishing-summary-box">
                    <span><Layers size={12} /> Jumlah Item</span>
                    <strong>{order.items.length} item ({totalQty} pcs)</strong>
                  </div>
                  <div className="finishing-summary-box">
                    <span><Scissors size={12} /> Jenis Finishing</span>
                    <strong>{distinctFinishings.length > 0 ? `${distinctFinishings.length} jenis` : 'Tanpa Finishing'}</strong>
                    {distinctFinishings.length > 0 && (
                      <small>{distinctFinishings.join(', ')}</small>
                    )}
                  </div>
                </div>

                <div className="finishing-foot">
                  <Button variant="secondary" size="sm" icon={<Eye size={14} />} onClick={() => navigate(`/orders/${order.id}`)}>
                    Detail Order
                  </Button>
                  {waiting ? (
                    <Button size="sm" loading={busy === `accept-${order.id}`} onClick={() => accept(order)}>
                      Terima &amp; Mulai Finishing
                    </Button>
                  ) : (
                    <Button size="sm" icon={<Camera size={14} />} onClick={() => openComplete(order)}>
                      Selesai &amp; Packing
                    </Button>
                  )}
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
        footer={
          complete && modalTab === 'checklist' ? (
            <>
              <Button variant="secondary" onClick={() => setComplete(null)}>Tutup</Button>
              <Button
                loading={verifying}
                icon={<Save size={15} />}
                onClick={saveCheckedItems}
              >
                {allCheckedLocal ? 'Simpan & Lanjut Packing' : 'Simpan Item Tercentang'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setModalTab('checklist')}>Cek Item</Button>
              <Button loading={saving} icon={<CheckCircle2 size={15} />} onClick={submitComplete}>
                Simpan &amp; Selesai
              </Button>
            </>
          )
        }
      >
        {complete && (
          <div className="stack">
            <div className="finishing-modal-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === 'checklist'}
                className={`finishing-modal-tab ${modalTab === 'checklist' ? 'active' : ''}`}
                onClick={() => setModalTab('checklist')}
              >
                <span>1</span>
                <div>
                  <strong>Pengecekan Item</strong>
                  <small>{checkedCountLocal}/{complete.items.length} item dicentang</small>
                </div>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === 'packing'}
                className={`finishing-modal-tab ${modalTab === 'packing' ? 'active' : ''} ${!allSavedMatch ? 'locked' : ''}`}
                onClick={() => {
                  if (!allSavedMatch) {
                    toast.warning('Checklist belum lengkap', 'Centang dan simpan semua item terlebih dahulu untuk mengambil bukti packing.');
                    return;
                  }
                  setModalTab('packing');
                }}
              >
                <span>{allSavedMatch ? '2' : <Lock size={13} />}</span>
                <div>
                  <strong>Ambil Bukti Packing (Wajib)</strong>
                  <small>{allSavedMatch ? 'Siap unggah foto packing' : 'Terkunci hingga semua item tercentang'}</small>
                </div>
              </button>
            </div>

            {modalTab === 'checklist' ? (
              <>
                <div className="finishing-order-preview">
                  {modalPreviewUrl ? (
                    <a href={modalPreviewUrl} target="_blank" rel="noreferrer" className="finishing-order-preview-link" title="Buka gambar penuh">
                      <img src={modalPreviewUrl} alt={`Preview ${complete.no_nota}`} className="finishing-order-preview-img" />
                    </a>
                  ) : (
                    <div className="finishing-card-preview-empty">
                      <FileImage size={24} />
                      <span>Belum ada preview order</span>
                    </div>
                  )}
                  <div className="finishing-preview-meta">
                    <div>
                      <span>Waktu ACC Desain</span>
                      <strong>{modalApprovedTime}</strong>
                    </div>
                    <div>
                      <span>Waktu Deadline</span>
                      <strong className={complete.priority === 'express' ? 'text-danger' : ''}>
                        {complete.deadline ? fmtDate(complete.deadline) : 'Tanpa deadline'}
                      </strong>
                    </div>
                    <div className="finishing-preview-note">
                      <span>Catatan</span>
                      <strong>{modalNote}</strong>
                    </div>
                  </div>
                </div>

                <div className="alert alert-indigo">
                  <ShieldCheck size={17} />
                  <p>Centang item yang sudah selesai dicek lalu tekan simpan. Anda bisa menyimpan item yang tercentang saja; jika seluruh item sudah tercentang dan tersimpan, tab bukti packing akan terbuka otomatis.</p>
                </div>

                <div className="check-list">
                  {complete.items.map((item, idx) => {
                    const isChecked = !!checks[item.id];
                    const qtyOk = Number(qtyChecks[item.id]) === Number(item.qty);
                    const match = isChecked && qtyOk;
                    const finishingLabel = item.finishing_name || 'Tanpa Finishing';
                    const hasFinishing = Boolean(item.finishing_name && item.finishing_name.toLowerCase() !== 'tanpa finishing');
                    const extra = finishExtra(item);
                    const gross = grossSize(item);
                    return (
                      <label className={`check-item ${match ? 'done' : isChecked ? 'checked' : ''}`} key={item.id}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => setChecks((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                        />
                        <div className="check-item-main">
                          <div className="finishing-detail-item-head">
                            <span className="finishing-item-no">#{idx + 1}</span>
                            <div className="finishing-detail-item-title">
                              <strong>{item.name}</strong>
                            </div>
                            <span className={`badge badge-${match ? 'green' : isChecked ? 'amber' : 'gray'}`}>
                              {match ? 'Sesuai' : isChecked ? 'Qty beda' : 'Belum'}
                            </span>
                          </div>

                          <div className="finishing-detail-pair">
                            <div className="finishing-detail-box">
                              <span className="finishing-spec-label"><Ruler size={12} /> Ukuran</span>
                              <strong className="finishing-spec-val">{itemSize(item)}</strong>
                              {(extra || gross !== '—') && (
                                <span className="finishing-spec-sub">{extra ? `Ekstra ${extra}` : `Kotor ${gross}`}</span>
                              )}
                            </div>
                            <div className="finishing-detail-box">
                              <span className="finishing-spec-label"><Layers size={12} /> Qty Order</span>
                              <strong className="finishing-spec-val">{item.qty} pcs</strong>
                              <span className="finishing-spec-sub">Cetak {item.printed_qty || 0}/{item.qty}</span>
                            </div>
                          </div>

                          <div className={`finishing-detail-finishing ${hasFinishing ? 'has-finishing' : ''}`}>
                            <span className="finishing-spec-label"><Scissors size={12} /> Jenis Finishing</span>
                            <strong>{finishingLabel}</strong>
                          </div>

                          {item.notes && <span className="finishing-item-note">Catatan: {item.notes}</span>}
                        </div>

                        <div className="check-qty" onClick={(e) => e.stopPropagation()}>
                          <span className="muted small">Aktual / {item.qty}</span>
                          <input
                            className="input input-inline"
                            type="number"
                            min={0}
                            max={Number(item.qty)}
                            value={qtyChecks[item.id] ?? ''}
                            onChange={(e) => setQtyChecks((prev) => ({ ...prev, [item.id]: Number(e.target.value) }))}
                          />
                        </div>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="stack">
                <div className="alert alert-green">
                  <CheckCircle2 size={17} />
                  <p>Seluruh {complete.items.length} item sudah tercentang dan sesuai. Ambil foto bukti packing (wajib) lalu tekan <b>Simpan &amp; Selesai</b> untuk memperbarui status order.</p>
                </div>

                <div className="upload-drop">
                  <Camera size={28} />
                  <strong>{photo ? photo.name : 'Ambil / Pilih Foto Bukti Packing (Wajib)'}</strong>
                  <span>Gunakan kamera atau pilih foto seluruh pesanan yang sudah dipacking</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                  />
                </div>

                {photoPreview && (
                  <div className="finishing-pack-preview">
                    <img src={photoPreview} alt="Preview bukti packing" />
                    <button type="button" className="text-link danger" onClick={() => setPhoto(null)}>
                      Hapus foto &amp; ambil ulang
                    </button>
                  </div>
                )}

                <Field label="Catatan packing (opsional)">
                  <textarea
                    className="input textarea"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Jumlah paket, kondisi, atau catatan pengambilan..."
                  />
                </Field>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
