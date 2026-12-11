import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Clock, Download, FileImage, Layers, Printer, RefreshCw, Ruler,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Order } from '../lib/types';
import { fmtDate, fmtDateTime, itemSize } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, Empty, Modal, OrderStatusBadge, PageLoader, Thumb } from '../components/ui';

export default function OperatorOrderPage() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [acceptOpen, setAcceptOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const data = await api<{ order: Order }>(`/api/operator/orders/${id}`);
      setOrder(data.order);
    } catch (error) {
      const msg = (error as Error).message || 'Order tidak ditemukan.';
      setLoadError(msg);
      toast.error('Gagal memuat order', msg);
    } finally { setLoading(false); }
  }, [id, toast]);

  useEffect(() => {
    setLoading(true);
    setOrder(null);
    load();
  }, [load]);
  useRealtime(() => load(), [load]);

  const items = order?.items || [];
  const selectedIds = useMemo(() => items.filter((item) => selected[item.id] && item.file_print).map((item) => item.id), [items, selected]);
  const downloadable = items.filter((item) => item.file_print);
  const accepted = !!order?.operator_id;

  const downloadOne = async (itemId: number, name: string) => {
    try {
      await apiDownload(`/api/orders/${order?.id}/items/${itemId}/file`, name);
      await load();
    } catch (error) {
      toast.error('Gagal mengunduh TIF', (error as Error).message);
    }
  };

  const downloadZip = async () => {
    if (!selectedIds.length) return toast.warning('Pilih minimal satu item', 'Centang item yang file TIF-nya ingin diunduh.');
    setBusy('zip');
    try {
      await apiDownload(`/api/operator/orders/${order?.id}/download-zip`, `${order?.no_nota}-files-cetak.zip`, {
        method: 'POST',
        body: JSON.stringify({ item_ids: selectedIds }),
      });
      setSelected({});
      await load();
      toast.success('ZIP TIF diunduh', `${selectedIds.length} file siap dicetak.`);
    } catch (error) {
      toast.error('Gagal mengunduh ZIP', (error as Error).message);
    } finally { setBusy(''); }
  };

  const acceptOrder = async () => {
    if (!order) return;
    setBusy('accept');
    try {
      await api('/api/operator/accept', { method: 'POST', body: JSON.stringify({ order_id: order.id }) });
      toast.success('Order diterima', `${order.no_nota} masuk antrean cetak.`);
      setAcceptOpen(false);
      await load();
    } catch (error) {
      toast.error('Gagal menerima order', (error as Error).message);
    } finally { setBusy(''); }
  };

  if (loading) return <PageLoader label="Memuat order operator..." />;
  if (!order) {
    return (
      <div className="card">
        <Empty
          icon={<AlertTriangle size={28} />}
          title="Order operator tidak ditemukan"
          message={loadError || 'Data order tidak ditemukan atau Anda tidak memiliki akses.'}
          action={(
            <div className="row-gap">
              <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => navigate('/operator')}>
                Workspace Operator
              </Button>
              <Button onClick={() => { setLoading(true); load(); }}>Coba Lagi</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const timeline = order.timeline || [];
  const materialCounts = items.reduce<Record<string, number>>((acc, item) => {
    const key = (item as { material_type?: string }).material_type || 'Lainnya';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="stack-lg">
      <div className="detail-head">
        <button className="back-btn" onClick={() => navigate('/operator')}><ArrowLeft size={17} /> Workspace Operator</button>
        <div className="detail-title">
          <div className="detail-title-main">
            <h1>{order.no_nota}</h1>
            {order.priority === 'express' && <Badge tone="orange">Express</Badge>}
            <OrderStatusBadge status={order.status} />
            <Badge tone={accepted ? 'green' : 'amber'}>{accepted ? 'Sudah diterima' : 'Belum diterima'}</Badge>
          </div>
          <p>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''} • deadline {order.deadline ? fmtDate(order.deadline) : '—'}</p>
        </div>
        <div className="detail-actions">
          <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={load}>Muat ulang</Button>
          {!accepted && <Button size="sm" icon={<ArrowRight size={15} />} onClick={() => setAcceptOpen(true)}>Terima Order</Button>}
        </div>
      </div>

      <div className="operator-detail-grid">
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div><h3><FileImage size={17} /> Preview Order</h3><p>Preview desain sesuai lebar layar untuk verifikasi cetak.</p></div>
              {order.preview_active && <span className="badge badge-teal">v{order.preview_active.version}</span>}
            </div>
            <div className="finishing-order-preview">
              {(() => {
                const previewUrl = order.preview_active?.file_url || items.find((i) => i.preview_url)?.preview_url || null;
                return previewUrl ? (
                  <a href={previewUrl} target="_blank" rel="noreferrer" className="finishing-order-preview-link" title="Buka gambar ukuran penuh">
                    <img src={previewUrl} alt={`Preview ${order.no_nota}`} className="finishing-order-preview-img" />
                  </a>
                ) : (
                  <div className="finishing-card-preview-empty">
                    <FileImage size={24} />
                    <span>Belum ada preview order</span>
                  </div>
                );
              })()}
              <div className="finishing-preview-meta">
                <div>
                  <span>Waktu ACC Desain</span>
                  <strong>
                    {order.approved_at
                      ? fmtDateTime(order.approved_at)
                      : order.preview_active?.created_at
                        ? `${fmtDateTime(order.preview_active.created_at)} (Preview)`
                        : 'Belum tercatat'}
                  </strong>
                </div>
                <div>
                  <span>Deadline Produksi</span>
                  <strong className={order.priority === 'express' ? 'text-danger' : ''}>
                    {order.deadline ? fmtDate(order.deadline) : 'Tanpa deadline'}
                  </strong>
                </div>
                {(order.preview_active?.note || order.notes) && (
                  <div className="finishing-preview-note">
                    <span>Catatan</span>
                    <strong>{[order.preview_active?.note, order.notes].filter(Boolean).join(' • ')}</strong>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div><h3><Layers size={17} /> Item & File Cetak</h3><p>Centang item lalu unduh sekaligus dalam satu ZIP, atau unduh per item.</p></div>
              <Badge tone="blue">{items.length} item</Badge>
            </div>
            <div className="operator-material-chips">
              {Object.entries(materialCounts).map(([material, count]) => (
                <span className="badge badge-indigo" key={material}>{material}: {count} item</span>
              ))}
            </div>
          <div className="operator-download-toolbar">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={downloadable.length > 0 && downloadable.every((item) => selected[item.id])}
                onChange={(e) => setSelected(e.target.checked ? Object.fromEntries(downloadable.map((item) => [item.id, true])) : {})}
              />
              <span>Pilih semua file TIF</span>
            </label>
            <Button size="sm" loading={busy === 'zip'} icon={<Download size={14} />} onClick={downloadZip}>Unduh ZIP ({selectedIds.length})</Button>
          </div>
          <div className="stack-sm">
            {items.map((item) => (
              <div className={`operator-file-row ${selected[item.id] ? 'selected' : ''}`} key={item.id}>
                <input
                  type="checkbox"
                  disabled={!item.file_print}
                  checked={!!selected[item.id]}
                  onChange={(e) => setSelected((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                />
                <Thumb src={item.preview_url} size={46} alt={item.name} />
                <div className="operator-file-main">
                  <strong>{item.name}</strong>
                  <span><Ruler size={12} /> {itemSize(item)} • {item.qty} qty • {item.finishing_name || 'tanpa finishing'}</span>
                  <span className="muted small">{item.file_print ? (item.tiff_downloaded_at ? `Sudah diunduh ${fmtDateTime(item.tiff_downloaded_at)}${Number(item.download_count || 0) > 1 ? ` • ${item.download_count}×` : ''}` : 'File TIF siap diunduh') : 'File TIF belum tersedia'}</span>
                </div>
                {item.file_print ? (
                  <Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={() => downloadOne(item.id, `${order.no_nota}-${item.name}.tif`)}>TIF</Button>
                ) : (
                  <Badge tone="gray">Belum ada</Badge>
                )}
              </div>
            ))}
            {items.length === 0 && <Empty icon={<Printer size={28} />} title="Belum ada item" message="Item muncul setelah file TIF diunggah desainer." />}
          </div>
        </section>
        </div>

        <aside className="stack">
          <section className="card">
            <div className="card-head"><div><h3><Clock size={17} /> Timeline Cetak</h3><p>Alur proses print order ini.</p></div></div>
            <div className="print-timeline">
              {timeline.length === 0 && <p className="muted small">Belum ada aktivitas cetak.</p>}
              {timeline.map((event) => (
                <div className="print-timeline-row" key={event.id}>
                  <span className="print-timeline-dot"><CheckCircle2 size={14} /></span>
                  <div>
                    <strong>{event.title}</strong>
                    {event.description && <p>{event.description}</p>}
                    <span className="muted small">{event.actor_name || 'Sistem'} • {fmtDateTime(event.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><div><h3><FileImage size={17} /> Ringkasan Order</h3><p>Data produksi tanpa informasi keuangan.</p></div></div>
            <div className="order-meta-list">
              <div><span>Pelanggan</span><b>{order.customer_name}</b></div>
              <div><span>Deadline</span><b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></div>
              <div><span>Prioritas</span><b className={order.priority === 'express' ? 'text-danger' : ''}>{order.priority}</b></div>
              <div><span>Total qty</span><b>{items.reduce((sum, item) => sum + Number(item.qty), 0)}</b></div>
              <div><span>File siap</span><b>{downloadable.length} / {items.length}</b></div>
            </div>
          </section>
        </aside>
      </div>

      <Modal
        open={acceptOpen}
        onClose={() => setAcceptOpen(false)}
        title="Terima Order?"
        subtitle={order.no_nota}
        footer={<><Button variant="secondary" onClick={() => setAcceptOpen(false)}>Batal</Button><Button loading={busy === 'accept'} onClick={acceptOrder}>Ya, Terima Order</Button></>}
      >
        <div className="alert alert-teal"><Printer size={17} /><p>Setelah diterima, desain tidak dapat direvisi lagi. Pastikan semua file TIF sudah diunduh dan sesuai.</p></div>
      </Modal>
    </div>
  );
}
