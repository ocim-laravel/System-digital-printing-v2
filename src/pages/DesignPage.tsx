import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, BadgeCheck, CheckCircle2, ChevronDown, ChevronUp, Clock, Download, ExternalLink,
  FileCheck2, FileImage, Layers, MessageCircle, Palette, PencilRuler, RefreshCw, Send, Upload, User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Order, OrderItem } from '../lib/types';
import { fmtDate, fmtDateTime } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import DivisionAttendance from '../components/DivisionAttendance';
import {
  Button, DesignStatusBadge, Empty, Field, Modal, OrderStatusBadge, PageHeader, ErrorState, PageLoader,
  SearchBox, Thumb,
} from '../components/ui';

interface QueueData {
  orders: Order[];
  stats: { baru: number; proses: number; menunggu_acc: number; revisi: number; revisi_baru?: number };
}

const TABS = [
  { key: 'all', label: 'Semua' },
  { key: 'baru', label: 'Belum Dikerjakan' },
  { key: 'proses', label: 'Dikerjakan' },
  { key: 'menunggu_acc', label: 'Menunggu ACC' },
  { key: 'revisi', label: 'Revisi' },
];

interface BulkRow { file: File; item_id: number | ''; }

const normalize = (value: string) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function matchItem(fileName: string, items: OrderItem[]): number | '' {
  const target = normalize(fileName.replace(/\.[a-z0-9]+$/i, ''));
  let best: number | '' = '';
  let bestScore = 0;
  for (const item of items) {
    const name = normalize(item.name);
    if (!name) continue;
    let score = 0;
    if (target === name) score = 100;
    else if (target.includes(name)) score = 80;
    else if (name.includes(target) && target.length > 2) score = 60;
    if (score > bestScore) { bestScore = score; best = item.id; }
  }
  return best;
}

export default function DesignPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<QueueData>({ orders: [], stats: { baru: 0, proses: 0, menunggu_acc: 0, revisi: 0 } });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [bulkOrder, setBulkOrder] = useState<Order | null>(null);
  const [bulkRows, setBulkRows] = useState<BulkRow[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [approve, setApprove] = useState<Order | null>(null);
  const [approveName, setApproveName] = useState('');
  const [revise, setRevise] = useState<Order | null>(null);
  const [reviseNote, setReviseNote] = useState('');
  const [busy, setBusy] = useState('');
  const [openHistory, setOpenHistory] = useState<Record<number, boolean>>({});
  const [wa, setWa] = useState<{ id: number; wa_url: string; message: string } | null>(null);
  const [waLoading, setWaLoading] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setData(await api<QueueData>('/api/design/queue'));
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat antrean desain', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  useEffect(() => {
    if (!previewFile) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(previewFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [previewFile]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.orders.filter((order) => {
      if (tab === 'proses' && order.design_status !== 'proses' && order.design_status !== 'disetujui') return false;
      if (tab !== 'all' && tab !== 'proses' && order.design_status !== tab) return false;
      if (!q) return true;
      return order.no_nota.toLowerCase().includes(q)
        || order.customer_name?.toLowerCase().includes(q)
        || (order.customer_company || '').toLowerCase().includes(q);
    });
  }, [data.orders, tab, search]);

  const markSeen = async (order: Order) => {
    try { await api(`/api/orders/${order.id}/design/previews/seen`, { method: 'POST' }); } catch { /* silent */ }
  };

  const accept = async (order: Order) => {
    setBusy(`accept-${order.id}`);
    try {
      await api(`/api/orders/${order.id}/design/accept`, { method: 'POST' });
      toast.success('Order desain diterima', order.no_nota);
      await markSeen(order);
      load();
    } catch (error) {
      toast.error('Gagal menerima order', (error as Error).message);
    } finally { setBusy(''); }
  };

  const openPreview = (order: Order) => {
    setPreviewOrder(order);
    setPreviewFile(null);
    setNote(order.preview_active?.note || '');
    markSeen(order);
  };

  const submitPreview = async () => {
    if (!previewOrder || !previewFile) return toast.warning('File preview belum dipilih');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', previewFile);
      if (note) form.append('note', note);
      await api(`/api/orders/${previewOrder.id}/design/preview`, { method: 'POST', body: form });
      toast.success('Preview terkirim', 'Satu preview mewakili seluruh order. Link ACC pelanggan siap dikirim.');
      setPreviewOrder(null);
      setPreviewFile(null);
      setNote('');
      load();
    } catch (error) {
      toast.error('Gagal mengunggah preview', (error as Error).message);
    } finally { setUploading(false); }
  };

  const openBulk = (order: Order) => {
    setBulkOrder(order);
    setBulkRows([]);
  };

  const pickBulkFiles = (files: FileList | null) => {
    if (!bulkOrder || !files) return;
    const rows: BulkRow[] = Array.from(files).map((file) => ({ file, item_id: matchItem(file.name, bulkOrder.items) }));
    setBulkRows(rows);
  };

  const submitBulk = async () => {
    if (!bulkOrder) return;
    const rows = bulkRows.filter((row) => row.item_id);
    if (!rows.length) return toast.warning('Belum ada file yang dipetakan', 'Pilih item tujuan untuk setiap file TIF.');
    setBulkBusy(true);
    let success = 0;
    try {
      for (const row of rows) {
        const form = new FormData();
        form.append('file', row.file);
        form.append('item_id', String(row.item_id));
        try {
          await api(`/api/orders/${bulkOrder.id}/design/ready`, { method: 'POST', body: form });
          success += 1;
        } catch (error) {
          toast.error(`Gagal upload ${row.file.name}`, (error as Error).message);
        }
      }
      toast.success('Upload TIF selesai', `${success} dari ${rows.length} file berhasil dipetakan.`);
      setBulkOrder(null);
      setBulkRows([]);
      load();
    } finally { setBulkBusy(false); }
  };

  const uploadOneTif = (order: Order, item: OrderItem) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.tif,.tiff,.pdf,.psd,.ai,.cdr,.zip';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      form.append('item_id', String(item.id));
      try {
        await api(`/api/orders/${order.id}/design/ready`, { method: 'POST', body: form });
        toast.success('File TIF tersimpan', `${item.name} siap dicetak.`);
        load();
      } catch (error) {
        toast.error('Gagal upload TIF', (error as Error).message);
      }
    };
    input.click();
  };

  const submitApprove = async () => {
    if (!approve) return;
    setBusy('approve');
    try {
      await api(`/api/orders/${approve.id}/design/approve`, { method: 'POST', body: JSON.stringify({ name: approveName }) });
      toast.success('Desain disetujui', approve.no_nota);
      setApprove(null);
      load();
    } catch (error) {
      toast.error('Gagal menyetujui desain', (error as Error).message);
    } finally { setBusy(''); }
  };

  const submitRevise = async () => {
    if (!revise) return;
    if (reviseNote.trim().length < 3) return toast.warning('Tulis detail revisi');
    setBusy('revise');
    try {
      await api(`/api/orders/${revise.id}/design/revise`, { method: 'POST', body: JSON.stringify({ note: reviseNote }) });
      toast.success('Revisi dikirim', revise.no_nota);
      setRevise(null);
      load();
    } catch (error) {
      toast.error('Gagal mengirim revisi', (error as Error).message);
    } finally { setBusy(''); }
  };

  const sendWa = async (order: Order) => {
    setWaLoading(true);
    setWa(null);
    try {
      const result = await api<{ sent: boolean; error?: string; message: { id: number; wa_url: string; message: string } }>(`/api/orders/${order.id}/send-wa`, {
        method: 'POST', body: JSON.stringify({ template: 'preview_acc', source: 'design', deliver: true }),
      });
      if (result.sent) {
        toast.success('Link ACC terkirim otomatis via WA', `${order.no_nota} ke ${order.customer_phone}`);
      } else {
        setWa(result.message);
        toast.warning('WhatsApp belum terhubung', result.error || 'Kirim manual lewat wa.me atau minta admin scan QR.');
      }
    } catch (error) {
      toast.error('Gagal mengirim link ACC', (error as Error).message);
    } finally { setWaLoading(false); }
  };

  if (loading) return <PageLoader label="Memuat workspace desain..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const revisiBaru = data.stats.revisi_baru || 0;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Desain"
        title="Workspace Desain"
        subtitle="Satu preview untuk seluruh order. Unggah TIF manual atau massal, pantau revisi, dan siapkan file cetak."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>}
      />

      <DivisionAttendance role="desainer" />

      {revisiBaru > 0 && (
        <div className="alert alert-amber">
          <PencilRuler size={19} />
          <div>
            <strong>{revisiBaru} order memiliki revisi baru</strong>
            <p>Buka kartu berlabel “Revisi baru” untuk membaca catatan pelanggan dan mengunggah preview pengganti.</p>
          </div>
          <div className="alert-actions">
            <Button size="sm" variant="soft" onClick={() => setTab('revisi')}>Lihat Revisi</Button>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card stat-amber"><div className="stat-icon"><Clock size={20} /></div><div className="stat-body"><span className="stat-label">Belum dikerjakan</span><strong className="stat-value">{data.stats.baru}</strong><span className="stat-sub">Order baru masuk</span></div></div>
        <div className="stat-card stat-purple"><div className="stat-icon"><Palette size={20} /></div><div className="stat-body"><span className="stat-label">Sedang dikerjakan</span><strong className="stat-value">{data.stats.proses}</strong><span className="stat-sub">Desain & ACC</span></div></div>
        <div className="stat-card stat-blue"><div className="stat-icon"><BadgeCheck size={20} /></div><div className="stat-body"><span className="stat-label">Menunggu ACC</span><strong className="stat-value">{data.stats.menunggu_acc}</strong><span className="stat-sub">Preview terkirim</span></div></div>
        <div className="stat-card stat-red"><div className="stat-icon"><PencilRuler size={20} /></div><div className="stat-body"><span className="stat-label">Revisi</span><strong className="stat-value">{data.stats.revisi}</strong><span className="stat-sub">{revisiBaru} belum dibaca</span></div></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="filter-pills">
            {TABS.map((item) => (
              <button key={item.key} className={`pill ${tab === item.key ? 'active' : ''}`} onClick={() => setTab(item.key)}>
                {item.label}
                {item.key !== 'all' && <b>{data.stats[item.key as keyof QueueData['stats']] || 0}</b>}
                {item.key === 'revisi' && revisiBaru > 0 && <span className="pill-dot" />}
              </button>
            ))}
          </div>
          <SearchBox value={search} onChange={setSearch} placeholder="Cari nota / pelanggan..." />
        </div>

        {filtered.length === 0 ? (
          <Empty icon={<Palette size={30} />} title="Antrean desain bersih" message="Tidak ada order pada filter ini." />
        ) : (
          <div className="design-grid">
            {filtered.map((order) => {
              const active = order.preview_active;
              const history = order.previews || [];
              const openRevs = (order.revisions || []).filter((rev) => rev.status !== 'selesai');
              const newRev = (order.revisions || []).some((rev) => Number((rev as { is_new?: number }).is_new) === 1);
              const approved = ['disetujui', 'siap_cetak'].includes(order.design_status);
              const readyItems = order.items.filter((item) => item.file_print).length;
              const isOpen = !!openHistory[order.id];
              return (
                <article className={`design-card ${newRev ? 'has-revision' : ''}`} key={order.id}>
                  <div className="design-card-head">
                    <div>
                      <div className="design-card-title">
                        <strong>{order.no_nota}</strong>
                        <OrderStatusBadge status={order.status} />
                        {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                        {newRev && <span className="badge badge-red">Revisi baru</span>}
                      </div>
                      <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                    </div>
                    <DesignStatusBadge status={order.design_status} />
                  </div>

                  {openRevs.length > 0 && (
                    <div className="revision-highlight">
                      <PencilRuler size={16} />
                      <div>
                        <strong>Catatan revisi</strong>
                        {openRevs.map((rev) => (
                          <p key={rev.id}>{rev.note} <span className="muted small">— {rev.requested_by || 'Pelanggan'} • {fmtDateTime(rev.created_at)}</span></p>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="design-card-meta">
                    <span><User size={13} /> {order.designer_name || 'Belum ada desainer'}</span>
                    <span><Clock size={13} /> Deadline {order.deadline ? fmtDate(order.deadline) : '—'}</span>
                    <span><FileImage size={13} /> Preview v{active?.version || 0} ({history.length} riwayat)</span>
                    <span><FileCheck2 size={13} /> {readyItems}/{order.items.length} TIF</span>
                  </div>

                  {order.design_brief && <p className="design-brief">“{order.design_brief}”</p>}

                  <div className="design-preview-box">
                    {active ? (
                      <a className="design-preview-link" href={active.file_url} target="_blank" rel="noreferrer">
                        <img src={active.file_url} alt={`Preview ${order.no_nota}`} />
                        <span className="preview-version">v{active.version} • {fmtDateTime(active.created_at)}</span>
                      </a>
                    ) : (
                      <div className="design-preview-empty"><FileImage size={26} /><span>Belum ada preview order</span></div>
                    )}
                    <div className="design-preview-side">
                      <p className="muted small">{active?.note || 'Satu preview digunakan untuk seluruh item order ini.'}</p>
                      {history.length > 0 && (
                        <button className="text-link" onClick={() => setOpenHistory((prev) => ({ ...prev, [order.id]: !isOpen }))}>
                          {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />} Riwayat preview ({history.length})
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && history.length > 0 && (
                    <div className="preview-history">
                      {history.map((rev) => (
                        <a key={rev.id} href={rev.file_url} target="_blank" rel="noreferrer" className={`preview-history-item ${Number(rev.is_active) === 1 ? 'active' : ''}`}>
                          <img src={rev.file_url} alt={`Preview v${rev.version}`} />
                          <span>v{rev.version}{Number(rev.is_active) === 1 ? ' • aktif' : ''}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="design-items">
                    {order.items.map((item) => (
                      <div className="design-item" key={item.id}>
                        <Thumb src={active?.file_url || item.preview_url} size={44} alt={item.name} />
                        <div className="design-item-info">
                          <strong>{item.name}</strong>
                          <span>{item.qty} qty • {Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : 'satuan'} • {(item as { material_type?: string }).material_type || '—'}</span>
                          <small>{item.status.replace(/_/g, ' ')}{Number(item.revision_count) > 0 ? ` • ${item.revision_count} revisi` : ''}</small>
                        </div>
                        <div className="design-item-actions">
                          {approved && (
                            <Button size="sm" variant={item.file_print ? 'ghost' : 'soft'} icon={<FileCheck2 size={13} />} onClick={() => uploadOneTif(order, item)}>
                              {item.file_print ? 'Ganti TIF' : 'TIF'}
                            </Button>
                          )}
                          {item.file_print && <a className="text-link" href={item.file_print} target="_blank" rel="noreferrer"><Download size={13} /> File</a>}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="design-card-foot">
                    {order.design_status === 'belum' && (
                      <Button size="sm" loading={busy === `accept-${order.id}`} onClick={() => accept(order)}>Terima Order</Button>
                    )}
                    {!approved && (
                      <Button size="sm" variant="soft" icon={<Upload size={14} />} onClick={() => openPreview(order)}>
                        {active ? 'Upload Preview Baru' : 'Upload Preview'}
                      </Button>
                    )}
                    {['menunggu_acc', 'revisi'].includes(order.design_status) && (
                      <>
                        <Button size="sm" variant="soft" icon={<Send size={14} />} onClick={() => sendWa(order)} loading={waLoading}>Kirim link ACC</Button>
                        {['admin', 'owner', 'super_admin'].includes(user?.role || '') && (
                          <>
                            <Button size="sm" variant="dark" icon={<BadgeCheck size={14} />} onClick={() => { setApprove(order); setApproveName(order.customer_name || ''); }}>ACC Manual</Button>
                            <Button size="sm" variant="ghost" icon={<PencilRuler size={14} />} onClick={() => { setRevise(order); setReviseNote(''); }}>Revisi</Button>
                          </>
                        )}
                      </>
                    )}
                    {approved && (
                      <Button size="sm" variant="soft" icon={<Layers size={14} />} onClick={() => openBulk(order)}>Upload TIF Massal</Button>
                    )}
                    <a className="btn btn-ghost btn-sm" href={order.preview_active?.file_url || order.items[0]?.preview_url || '#'} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} /> Preview
                    </a>
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${order.id}`)}>Detail</Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={!!previewOrder}
        onClose={() => { setPreviewOrder(null); setPreviewFile(null); }}
        title="Upload Preview Desain"
        subtitle={previewOrder ? `${previewOrder.no_nota} • satu preview untuk seluruh order` : ''}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => { setPreviewOrder(null); setPreviewFile(null); }}>Batal</Button><Button loading={uploading} onClick={submitPreview} icon={<Upload size={15} />}>Unggah Preview</Button></>}
      >
        <div className="stack">
          {previewOrder && (
            <div className="upload-context">
              <Thumb src={previewOrder.preview_active?.file_url} size={52} />
              <div><strong>{previewOrder.no_nota}</strong><span>{previewOrder.customer_name} • {previewOrder.items.length} item</span></div>
              <DesignStatusBadge status={previewOrder.design_status} />
            </div>
          )}
          <div className="upload-drop">
            <Upload size={26} />
            <strong>{previewFile ? previewFile.name : 'Pilih file preview'}</strong>
            <span>JPG / PNG / TIF • maksimal 50 MB</span>
            <input type="file" accept=".jpg,.jpeg,.png,.tif,.tiff,.pdf" onChange={(e) => setPreviewFile(e.target.files?.[0] || null)} />
          </div>
          {previewUrl && (
            <div className="preview-check">
              <span className="muted small">Pratinjau sebelum disimpan</span>
              <img src={previewUrl} alt="Pratinjau desain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <span className="muted small">Jika TIF tidak tampil di browser, file tetap dapat disimpan dan diunduh operator.</span>
            </div>
          )}
          <Field label="Catatan desain (opsional)"><textarea className="input textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Versi warna, penyesuaian, dll." /></Field>
          <div className="alert alert-teal"><MessageCircle size={17} /><p>Setelah preview diunggah, seluruh item mengikuti status ACC order dan link ACC pelanggan siap dikirim.</p></div>
        </div>
      </Modal>

      <Modal
        open={!!bulkOrder}
        onClose={() => { setBulkOrder(null); setBulkRows([]); }}
        title="Upload TIF Massal"
        subtitle={bulkOrder ? `${bulkOrder.no_nota} • ${bulkRows.length} file dipilih` : ''}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => { setBulkOrder(null); setBulkRows([]); }}>Batal</Button><Button loading={bulkBusy} onClick={submitBulk} icon={<Upload size={15} />}>Simpan Pemetaan</Button></>}
      >
        <div className="stack">
          <div className="upload-drop">
            <FileCheck2 size={26} />
            <strong>Pilih beberapa file TIF sekaligus</strong>
            <span>Nama file otomatis dicocokkan dengan nama item. Perbaiki pemetaan bila perlu.</span>
            <input type="file" multiple accept=".tif,.tiff,.pdf,.psd,.ai,.cdr,.zip" onChange={(e) => pickBulkFiles(e.target.files)} />
          </div>
          {bulkRows.length > 0 && (
            <div className="bulk-map">
              {bulkRows.map((row, index) => (
                <div className={`bulk-map-row ${row.item_id ? 'matched' : 'unmatched'}`} key={`${row.file.name}-${index}`}>
                  <div className="bulk-map-file">
                    <strong>{row.file.name}</strong>
                    <span className="muted small">{(row.file.size / 1024).toFixed(0)} KB</span>
                  </div>
                  <select
                    className="input select-sm"
                    value={row.item_id}
                    onChange={(e) => setBulkRows((prev) => prev.map((r, i) => i === index ? { ...r, item_id: e.target.value ? Number(e.target.value) : '' } : r))}
                  >
                    <option value="">— Tidak dipetakan —</option>
                    {bulkOrder?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <span className={`badge badge-${row.item_id ? 'green' : 'gray'}`}>{row.item_id ? 'Cocok' : 'Manual'}</span>
                </div>
              ))}
            </div>
          )}
          {bulkRows.length > 0 && bulkRows.some((row) => !row.item_id) && (
            <div className="alert alert-amber"><AlertTriangle size={17} /><p>Beberapa file belum dipetakan. Pilih item tujuan lewat dropdown sebelum menyimpan.</p></div>
          )}
        </div>
      </Modal>

      <Modal open={!!approve} onClose={() => setApprove(null)} title="Setujui Desain" subtitle="ACC atas nama pelanggan (konfirmasi via WhatsApp)." size="sm"
        footer={<><Button variant="secondary" onClick={() => setApprove(null)}>Batal</Button><Button loading={busy === 'approve'} onClick={submitApprove}>Setujui Desain</Button></>}>
        <div className="stack">
          <Field label="Nama penyetuju" required><input className="input" value={approveName} onChange={(e) => setApproveName(e.target.value)} /></Field>
          {approve?.revision_note && <div className="alert alert-amber"><PencilRuler size={17} /><p>Catatan revisi: {approve.revision_note}</p></div>}
          <p className="muted small">Pastikan pelanggan sudah mengonfirmasi. Tindakan ini tercatat pada timeline order.</p>
        </div>
      </Modal>

      <Modal open={!!revise} onClose={() => setRevise(null)} title="Minta Revisi Desain" size="sm"
        footer={<><Button variant="secondary" onClick={() => setRevise(null)}>Batal</Button><Button loading={busy === 'revise'} onClick={submitRevise}>Kirim Revisi</Button></>}>
        <Field label="Detail revisi" required><textarea className="input textarea" rows={4} value={reviseNote} onChange={(e) => setReviseNote(e.target.value)} placeholder="Contoh: Tanggal kurang besar, warna logo diganti, tambah nomor telepon..." /></Field>
      </Modal>

      <Modal open={!!wa} onClose={() => setWa(null)} title="Kirim Link ACC Manual" subtitle="Sesi WhatsApp toko belum terhubung."
        footer={<><Button variant="secondary" onClick={() => setWa(null)}>Tutup</Button><a className="btn btn-primary btn-md" href={wa?.wa_url} target="_blank" rel="noreferrer" onClick={() => wa && api(`/api/wa-messages/${wa.id}/sent`, { method: 'POST' }).catch(() => {})}><Send size={15} /><span>Buka wa.me</span></a></>}>
        <div className="stack">
          <div className="alert alert-amber"><MessageCircle size={17} /><p>Tekan <b>Buka wa.me</b> untuk mengirim pesan ke pelanggan secara manual dari perangkat Anda.</p></div>
          {wa && <Field label="Isi pesan"><textarea className="input textarea" rows={9} readOnly value={wa.message} /></Field>}
        </div>
      </Modal>
    </div>
  );
}
