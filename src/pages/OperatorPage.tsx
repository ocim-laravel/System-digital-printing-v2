import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Download, FileImage, Layers,
  Package, Play, Plus, Printer, RefreshCw, Ruler, Save, Trash2, TrendingUp, Wrench, XCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Material, Offcut, Order, OrderItem, PrintGroup } from '../lib/types';
import { fmtDate, fmtDateTime, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import DivisionAttendance from '../components/DivisionAttendance';
import PrintLayoutPreview from '../components/PrintLayoutPreview';
import { buildPrintLayout, PRINT_LAYOUT_MODES, type PrintLayoutMode } from '../lib/printLayout';
import {
  Badge, Button, Empty, Field, GroupStatusBadge, Modal, PageHeader, ErrorState, PageLoader, Section, Thumb,
} from '../components/ui';

interface AvailableItem extends OrderItem {
  order_id: number;
  no_nota: string;
  order_status: string;
  deadline?: string;
  priority: string;
  customer_name: string;
  customer_company?: string;
  finishing_name?: string;
  material_type?: string;
  gross_width_m: number;
  gross_height_m: number;
  netto_m2: number;
  gross_m2: number;
  remaining_qty: number;
}

interface QueueData { orders: OperatorOrder[]; materials: Material[]; offcuts: Offcut[] }
interface AvailableData { items: AvailableItem[]; materials: Material[]; offcuts: Offcut[] }
interface GroupsData { groups: PrintGroup[] }

interface OperatorOrder extends Order {
  item_count: number;
  total_qty: number;
  ready_items: number;
  queue_items: number;
  material_count: number;
  accepted: boolean;
  files_ready: number;
  files_downloaded: number;
}

type Phase = 'terima' | 'grup' | 'cetak';

const TABS: Array<{ key: Phase; label: string; icon: React.ReactNode }> = [
  { key: 'terima', label: '1. Terima Order', icon: <Download size={15} /> },
  { key: 'grup', label: '2. Pilih & Grup', icon: <Layers size={15} /> },
  { key: 'cetak', label: '3. Proses Print', icon: <Printer size={15} /> },
];

const r2 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export default function OperatorPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>('terima');
  const [queue, setQueue] = useState<QueueData>({ orders: [], materials: [], offcuts: [] });
  const [available, setAvailable] = useState<AvailableData>({ items: [], materials: [], offcuts: [] });
  const [groups, setGroups] = useState<PrintGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [groupForm, setGroupForm] = useState({ name: '', notes: '', material_id: '' });
  const [layoutMode, setLayoutMode] = useState<PrintLayoutMode>('padat');
  const [layoutGapCm, setLayoutGapCm] = useState('1');
  const [layoutRotate, setLayoutRotate] = useState(true);
  const [materialFilter, setMaterialFilter] = useState('all');
  const [stockOpen, setStockOpen] = useState(false);
  const [stockTab, setStockTab] = useState<'roll' | 'offcut'>('roll');
  const [stockForm, setStockForm] = useState({ material_id: '', offcut_material_id: '', remaining_length_m: '', offcut_id: '', width_m: '', length_m: '', note: '' });
  const [allMaterials, setAllMaterials] = useState<Material[]>([]);
  const [stockSaving, setStockSaving] = useState(false);
  const [complete, setComplete] = useState<PrintGroup | null>(null);
  const [completeForm, setCompleteForm] = useState({
    source: 'roll' as 'roll' | 'offcut', material_id: '', offcut_id: '',
    used_length_m: '', used_width_m: '', create_offcut: true, notes: '',
  });
  const [fail, setFail] = useState<PrintGroup | null>(null);
  const [failForm, setFailForm] = useState({ reason: '', source: 'roll' as 'roll' | 'offcut', material_id: '', offcut_id: '', used_length_m: '', used_width_m: '' });
  const [deleteTarget, setDeleteTarget] = useState<PrintGroup | null>(null);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  const loadAll = useCallback(async () => {
    setLoadError('');
    try {
      const [q, a, g, m] = await Promise.all([
        api<QueueData>('/api/operator/orders'),
        api<AvailableData>('/api/operator/available'),
        api<GroupsData>('/api/operator/groups'),
        api<{ materials: Material[] }>('/api/materials').catch(() => ({ materials: [] as Material[] })),
      ]);
      setQueue(q);
      setAvailable(a);
      setGroups(g.groups);
      setAllMaterials(m.materials || []);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat data operator', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { loadAll(); }, [loadAll]);
  useRealtime(() => loadAll(), [loadAll]);

  const activeGroups = useMemo(() => groups.filter((g) => g.status === 'menunggu' || g.status === 'proses'), [groups]);
  const doneGroups = useMemo(() => groups.filter((g) => g.status === 'selesai' || g.status === 'gagal'), [groups]);
  const runningGroup = activeGroups.find((group) => group.status === 'proses');

  const materialTypes = useMemo(
    () => Array.from(new Set(available.items.map((item) => item.material_type || 'Lainnya'))),
    [available.items],
  );
  const pickedMaterial = useMemo(() => {
    const first = available.items.find((item) => picked[item.id] !== undefined);
    return first ? first.material_type || 'Lainnya' : '';
  }, [available.items, picked]);
  const visibleItems = useMemo(
    () => available.items.filter((item) => (materialFilter === 'all' || (item.material_type || 'Lainnya') === materialFilter)),
    [available.items, materialFilter],
  );

  const pickedList = useMemo(
    () => available.items.filter((item) => picked[item.id] !== undefined)
      .map((item) => ({ ...item, pick_qty: Math.min(Number(item.remaining_qty), Math.max(1, picked[item.id] || 1)) })),
    [available.items, picked],
  );
  const pickNetto = pickedList.reduce((sum, item) => sum + Number(item.netto_m2) * item.pick_qty, 0);
  const pickGross = pickedList.reduce((sum, item) => sum + Number(item.gross_m2) * item.pick_qty, 0);
  const widest = pickedList.length ? Math.max(...pickedList.map((item) => Number(item.gross_width_m))) : 0;
  const longest = pickedList.length ? Math.max(...pickedList.map((item) => Number(item.gross_height_m))) : 0;

  const layoutMaterials = useMemo(
    () => queue.materials.filter((m) => Number(m.remaining_length_m) > 0.01 || Number(m.active || 1) === 1),
    [queue.materials],
  );
  const layoutMaterial = useMemo(() => {
    if (groupForm.material_id) return layoutMaterials.find((m) => Number(m.id) === Number(groupForm.material_id)) || null;
    if (!layoutMaterials.length) return null;
    const fits = layoutMaterials.filter((m) => Number(m.width_m) >= widest - 0.001);
    const sorted = (fits.length ? fits : layoutMaterials).slice().sort((a, b) => Number(a.width_m) - Number(b.width_m));
    return sorted[0] || layoutMaterials[0];
  }, [groupForm.material_id, layoutMaterials, widest]);
  const layoutGapM = Math.min(0.1, Math.max(0, (Number(layoutGapCm) || 0) / 100));
  const printLayout = useMemo(() => {
    if (!pickedList.length) return null;
    const width = Number(layoutMaterial?.width_m || Math.max(widest, 0.1) || 1);
    return buildPrintLayout(
      pickedList.map((item) => ({
        id: Number(item.id),
        name: item.name,
        gross_width_m: Number(item.gross_width_m),
        gross_height_m: Number(item.gross_height_m),
        netto_m2: Number(item.netto_m2),
        qty: Number(item.pick_qty),
        order_id: Number(item.order_id),
        no_nota: item.no_nota,
      })),
      { material_width_m: width, gap_m: layoutGapM, allow_rotate: layoutRotate, mode: layoutMode },
    );
  }, [pickedList, layoutMaterial, layoutGapM, layoutRotate, layoutMode, widest]);

  const toggleItem = (item: AvailableItem) => {
    const itemMaterial = item.material_type || 'Lainnya';
    if (pickedMaterial && pickedMaterial !== itemMaterial && picked[item.id] === undefined) {
      return toast.warning('Bahan berbeda', `Satu grup hanya boleh berisi item dengan bahan yang sama (${pickedMaterial}).`);
    }
    setPicked((prev) => {
      const next = { ...prev };
      if (next[item.id] !== undefined) delete next[item.id];
      else next[item.id] = Number(item.remaining_qty) || 1;
      return next;
    });
  };

  const acceptOrder = async (order: Order, itemIds?: number[]) => {
    setBusy(`accept-${order.id}`);
    try {
      await api('/api/operator/accept', { method: 'POST', body: JSON.stringify({ order_id: order.id, item_ids: itemIds }) });
      toast.success('Order diterima', `${order.no_nota} siap ditata ke grup cetak. File TIF dapat diunduh.`);
      await loadAll();
      setPhase('grup');
    } catch (error) {
      toast.error('Gagal menerima order', (error as Error).message);
    } finally { setBusy(''); }
  };

  const createGroup = async () => {
    if (!groupForm.name.trim()) return toast.warning('Nama grup wajib diisi');
    if (!pickedList.length) return toast.warning('Pilih minimal satu item');
    setBusy('create-group');
    try {
      await api('/api/operator/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: groupForm.name.trim(),
          notes: groupForm.notes || null,
          material_id: layoutMaterial?.id || null,
          layout: printLayout,
          items: pickedList.map((item) => ({ id: item.id, qty: item.pick_qty })),
        }),
      });
      toast.success('Grup cetak dibuat', `${pickedList.length} item digabung.`);
      setPicked({});
      setGroupForm({ name: '', notes: '', material_id: '' });
      setMaterialFilter('all');
      await loadAll();
      setPhase('cetak');
    } catch (error) {
      toast.error('Gagal membuat grup', (error as Error).message);
    } finally { setBusy(''); }
  };

  const startGroup = async (group: PrintGroup) => {
    setBusy(`start-${group.id}`);
    try {
      await api(`/api/operator/groups/${group.id}/start`, { method: 'POST' });
      toast.success('Proses print dimulai', group.code);
      await loadAll();
    } catch (error) {
      toast.error('Gagal memulai print', (error as Error).message);
    } finally { setBusy(''); }
  };

  const confirmDeleteGroup = async () => {
    if (!deleteTarget) return;
    setBusy(`delete-${deleteTarget.id}`);
    try {
      await api(`/api/operator/groups/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Grup dihapus', deleteTarget.code);
      setDeleteTarget(null);
      await loadAll();
    } catch (error) {
      toast.error('Gagal menghapus grup', (error as Error).message);
    } finally { setBusy(''); }
  };

  const pickMaterialForGroup = (group: PrintGroup, maxGrossW: number) => (
    queue.materials.find((m) => m.id === group.material_id)
    || queue.materials.find((m) => Number(m.width_m) >= maxGrossW)
    || queue.materials[0]
  );

  const openComplete = (group: PrintGroup) => {
    const maxGrossW = group.items?.length ? Math.max(...group.items.map((i) => Number(i.gross_width_m))) : 1;
    const material = pickMaterialForGroup(group, maxGrossW);
    const usedWidth = material ? Math.min(Number(material.width_m), Math.max(maxGrossW, 0.5)) : maxGrossW;
    const netto = Number(group.netto_total_m2 || group.total_netto_m2 || 0);
    const hasLayout = Boolean(group.layout?.used_length_m);
    const usedLength = hasLayout
      ? Number(group.layout?.used_length_m)
      : (usedWidth > 0 ? r2(netto / usedWidth) : 0);
    const layoutWidth = hasLayout ? Number(group.layout?.material_width_m || usedWidth) : usedWidth;
    setComplete(group);
    setCompleteForm({
      source: 'roll', material_id: String(material?.id || ''), offcut_id: '',
      used_length_m: String(r2(usedLength) || ''), used_width_m: String(r2(layoutWidth) || ''), create_offcut: true, notes: '',
    });
  };

  const openFail = (group: PrintGroup) => {
    const maxGrossW = group.items?.length ? Math.max(...group.items.map((i) => Number(i.gross_width_m))) : 1;
    const material = pickMaterialForGroup(group, maxGrossW);
    setFail(group);
    setFailForm({
      reason: '', source: 'roll', material_id: String(material?.id || ''), offcut_id: '',
      used_length_m: '', used_width_m: String(r2(Math.min(Number(material?.width_m || maxGrossW), Math.max(maxGrossW, 0.5))) || ''),
    });
  };

  const submitComplete = async () => {
    if (!complete) return;
    setBusy('complete');
    try {
      const data = await api<{ group: PrintGroup; run: { efficiency: number; used_m2: number; waste_m2: number } }>(`/api/operator/groups/${complete.id}/complete`, {
        method: 'POST', body: JSON.stringify(completeForm),
      });
      toast.success('Print selesai', `Efisiensi ${data.run?.efficiency ?? 0}% • waste ${data.run?.waste_m2 ?? 0} m²`);
      setComplete(null);
      await loadAll();
    } catch (error) {
      toast.error('Gagal menyelesaikan print', (error as Error).message);
    } finally { setBusy(''); }
  };

  const submitFail = async () => {
    if (!fail) return;
    if (!failForm.reason.trim()) return toast.warning('Alasan gagal wajib diisi');
    setBusy('fail');
    try {
      await api(`/api/operator/groups/${fail.id}/fail`, { method: 'POST', body: JSON.stringify(failForm) });
      toast.warning('Gagal cetak dicatat', 'Bahan tercatat sebagai waste. Silakan cetak ulang.');
      setFail(null);
      await loadAll();
    } catch (error) {
      toast.error('Gagal mencatat kegagalan', (error as Error).message);
    } finally { setBusy(''); }
  };

  const rollMaterials = queue.materials.filter((m) => Number(m.remaining_length_m) > 0.01);
  const availableOffcuts = queue.offcuts.filter((o) => o.status === 'tersedia');

  const openStock = () => {
    const material = rollMaterials[0] || allMaterials.find((m) => Number(m.active || 1) === 1) || allMaterials[0];
    setStockTab('roll');
    setStockForm({
      material_id: material ? String(material.id) : '',
      offcut_material_id: '',
      remaining_length_m: material ? String(material.remaining_length_m) : '',
      offcut_id: '', width_m: '', length_m: '', note: '',
    });
    setStockOpen(true);
  };

  const submitStock = async () => {
    if (stockTab === 'roll') {
      if (!stockForm.material_id) return toast.warning('Pilih bahan roll');
      const remaining = Number(stockForm.remaining_length_m);
      if (stockForm.remaining_length_m === '' || !Number.isFinite(remaining) || remaining < 0) {
        return toast.warning('Sisa panjang aktual tidak valid', 'Isi angka ≥ 0 (contoh 0 untuk roll habis).');
      }
    } else {
      const width = Number(stockForm.width_m);
      const length = Number(stockForm.length_m);
      if (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0) {
        return toast.warning('Lebar dan panjang bahan sisa wajib diisi', 'Harus berupa angka lebih dari 0.');
      }
    }
    setStockSaving(true);
    try {
      if (stockTab === 'roll') {
        await api(`/api/materials/${stockForm.material_id}`, {
          method: 'PUT',
          body: JSON.stringify({ remaining_length_m: Number(stockForm.remaining_length_m), note: stockForm.note }),
        });
        toast.success('Sisa stok dikoreksi', 'Stok bahan berhasil diperbarui.');
      } else if (stockForm.offcut_id) {
        await api(`/api/offcuts/${stockForm.offcut_id}`, {
          method: 'PUT',
          body: JSON.stringify({ width_m: Number(stockForm.width_m), length_m: Number(stockForm.length_m), note: stockForm.note }),
        });
        toast.success('Bahan sisa diperbarui', 'Data offcut berhasil disimpan.');
      } else {
        await api('/api/offcuts', {
          method: 'POST',
          body: JSON.stringify({
            width_m: Number(stockForm.width_m), length_m: Number(stockForm.length_m), note: stockForm.note,
            material_id: stockForm.offcut_material_id ? Number(stockForm.offcut_material_id) : null,
          }),
        });
        toast.success('Bahan sisa ditambahkan', 'Offcut baru tercatat sebagai tersedia.');
      }
      setStockOpen(false);
      await loadAll();
    } catch (error) {
      toast.error('Gagal menyimpan stok', (error as Error).message);
    } finally { setStockSaving(false); }
  };

  const completePreview = useMemo(() => {
    const netto = Number(complete?.netto_total_m2 || complete?.total_netto_m2 || 0);
    const used = Number(completeForm.used_length_m) * Number(completeForm.used_width_m);
    return { netto, used: r2(used), waste: r2(Math.max(0, used - netto)), efficiency: used > 0 ? r2((netto / used) * 100) : 0 };
  }, [complete, completeForm.used_length_m, completeForm.used_width_m]);

  if (loading) return <PageLoader label="Menyiapkan workspace operator..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void loadAll(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Cetak"
        title="Operator Cetak"
        subtitle="Tiga fase: terima order & unduh TIF, tata item ke grup, lalu proses print dan catat pemakaian bahan."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={loadAll}>Muat ulang</Button>}
      />

      <DivisionAttendance role="operator_cetak" />

      <div className="phase-tabs">
        {TABS.map((tab, index) => (
          <button key={tab.key} className={`phase-tab ${phase === tab.key ? 'active' : ''}`} onClick={() => setPhase(tab.key)}>
            <span className="phase-no">{index + 1}</span>
            <span className="phase-label">{tab.label.replace(/^\d+\.\s*/, '')}</span>
            <span className="phase-icon">{tab.icon}</span>
            <b className="phase-count">
              {tab.key === 'terima' ? queue.orders.length : tab.key === 'grup' ? available.items.length : activeGroups.length}
            </b>
          </button>
        ))}
      </div>

      {phase === 'terima' && (
        <Section
          title="Fase 1 — Terima Order & Unduh TIF"
          subtitle="Order yang sudah siap dicetak. Terima order lalu buka detail untuk mengunduh file TIF per item atau sekaligus dalam ZIP."
          icon={<Download size={17} />}
          actions={<Badge tone="blue">{queue.orders.length} order</Badge>}
        >
          {queue.orders.length === 0 ? (
            <Empty icon={<Printer size={30} />} title="Tidak ada order siap cetak" message="Order baru muncul setelah desainer mengunggah file TIF dan desain disetujui." />
          ) : (
            <div className="operator-cards">
              {queue.orders.map((order) => {
                const materials = Array.from(new Set((order.items || []).map((item) => (item as { material_type?: string }).material_type || 'Lainnya')));
                return (
                  <article className="operator-card" key={order.id}>
                    <div className="operator-card-head">
                      <div>
                        <div className="operator-order-title">
                          <strong>{order.no_nota}</strong>
                          {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                          <Badge tone={order.accepted ? 'green' : 'amber'}>{order.accepted ? 'Diterima' : 'Belum diterima'}</Badge>
                        </div>
                        <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                      </div>
                      <div className="operator-card-deadline">
                        <span className="muted small">Deadline</span>
                        <b className={order.priority === 'express' ? 'text-danger' : ''}>{order.deadline ? fmtDate(order.deadline) : '—'}</b>
                      </div>
                    </div>

                    {(() => {
                      const previewUrl = order.preview_active?.file_url || order.items?.[0]?.preview_url || null;
                      return previewUrl ? (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="operator-card-preview"
                          title="Lihat preview ukuran penuh"
                        >
                          <img src={previewUrl} alt={`Preview ${order.no_nota}`} />
                        </a>
                      ) : (
                        <div className="finishing-card-preview-empty">
                          <FileImage size={22} />
                          <span>Belum ada preview desain</span>
                        </div>
                      );
                    })()}

                    <div className="operator-card-info">
                      <div className="operator-material-chips">
                        {materials.map((material) => (
                          <span className="badge badge-indigo" key={material}>
                            {material}: {(order.items || []).filter((item) => ((item as { material_type?: string }).material_type || 'Lainnya') === material).length} item
                          </span>
                        ))}
                      </div>
                      <div className="operator-card-meta">
                        <span>{order.item_count} item • {order.total_qty} qty</span>
                        <span>File TIF {order.files_ready}/{order.item_count} siap</span>
                        <span>{order.files_downloaded > 0 ? `${order.files_downloaded} sudah diunduh` : 'Belum ada file diunduh'}</span>
                      </div>
                      {order.preview_active?.note && <p className="muted small">Catatan desain: {order.preview_active.note}</p>}
                    </div>

                    <div className="operator-card-foot">
                      {order.accepted ? (
                        <Button size="sm" icon={<ArrowRight size={14} />} onClick={() => navigate(`/operator/orders/${order.id}`)}>Detail & Unduh TIF</Button>
                      ) : (
                        <>
                          <Button size="sm" loading={busy === `accept-${order.id}`} icon={<ArrowRight size={14} />} onClick={() => acceptOrder(order)}>Terima Order</Button>
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/operator/orders/${order.id}`)}>Lihat Detail</Button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {phase === 'grup' && (
        <div className="operator-grid">
          <section className="card">
            <div className="card-head">
              <div><h3><Layers size={17} /> Fase 2 — Pilih Item & Buat Grup</h3><p>Pilih bahan yang sama, tentukan jumlah cetak, lalu gabungkan dalam satu grup.</p></div>
              <Badge tone="cyan">{available.items.length} item</Badge>
            </div>
            <div className="material-tabs">
              <button className={materialFilter === 'all' ? 'active' : ''} onClick={() => setMaterialFilter('all')}>Semua bahan</button>
              {materialTypes.map((material) => (
                <button
                  key={material}
                  className={materialFilter === material ? 'active' : ''}
                  onClick={() => setMaterialFilter(material)}
                  disabled={!!pickedMaterial && pickedMaterial !== material}
                >
                  {material}
                </button>
              ))}
            </div>
            {pickedMaterial && <p className="muted small mb-8">Grup aktif memakai bahan <b>{pickedMaterial}</b>. Selesaikan grup ini sebelum mencampur bahan lain.</p>}
            {visibleItems.length === 0 ? (
              <Empty icon={<Layers size={30} />} title="Belum ada item dalam antrean" message="Terima order pada fase 1 untuk memunculkan item di sini." />
            ) : (
              <div className="pick-list">
                {visibleItems.map((item) => {
                  const selected = picked[item.id] !== undefined;
                  return (
                    <div className={`pick-item ${selected ? 'selected' : ''}`} key={item.id}>
                      <label className="pick-check">
                        <input type="checkbox" checked={selected} onChange={() => toggleItem(item)} />
                      </label>
                      <Thumb src={item.preview_url} size={48} alt={item.name} />
                      <div className="pick-info">
                        <strong>{item.name}</strong>
                        <span>{item.no_nota} • {item.customer_name}</span>
                        <div className="pick-dims">
                          <span title="Ukuran netto"><Ruler size={12} /> Netto {Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : 'satuan'}</span>
                          <span title="Ukuran termasuk ekstra finishing">Kotor {item.gross_width_m} × {item.gross_height_m} m</span>
                          <span>{item.netto_m2} m² / pcs</span>
                        </div>
                      </div>
                      <div className="pick-right">
                        <span className="badge badge-gray">sisa {item.remaining_qty}</span>
                        <div className="qty-input">
                          <button onClick={() => setPicked((p) => ({ ...p, [item.id]: Math.max(1, (p[item.id] || 1) - 1) }))} disabled={!selected}>−</button>
                          <input type="number" min={1} max={item.remaining_qty} value={selected ? picked[item.id] : ''} disabled={!selected}
                            onChange={(e) => setPicked((p) => ({ ...p, [item.id]: Math.min(item.remaining_qty, Math.max(1, Number(e.target.value))) }))} />
                          <button onClick={() => setPicked((p) => ({ ...p, [item.id]: Math.min(item.remaining_qty, (p[item.id] || 1) + 1) }))} disabled={!selected}>+</button>
                        </div>
                        <small>{selected ? r2(Number(item.netto_m2) * picked[item.id]) : 0} m² netto</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="card group-builder">
            <div className="card-head"><div><h3><Plus size={17} /> Grup Baru</h3><p>Gabungkan item terpilih.</p></div></div>
            <Field label="Nama grup" required><input className="input" value={groupForm.name} onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })} placeholder="Contoh: Banner Pak Budi + Backdrop" /></Field>
            <Field label="Catatan grup"><input className="input" value={groupForm.notes} onChange={(e) => setGroupForm({ ...groupForm, notes: e.target.value })} placeholder="Layout, urutan cetak, dll." /></Field>
            <Field label="Bahan roll untuk grup" hint="Lebar roll dipakai untuk menghitung rekomendasi penataan.">
              <select className="input" value={layoutMaterial ? String(layoutMaterial.id) : ''} onChange={(e) => setGroupForm({ ...groupForm, material_id: e.target.value })}>
                {layoutMaterials.length === 0 && <option value="">— Belum ada roll aktif —</option>}
                {layoutMaterials.map((m) => (
                  <option key={m.id} value={m.id}>{m.code} — {m.type} — lebar {m.width_m}m — sisa {m.remaining_length_m}m</option>
                ))}
              </select>
            </Field>
            <div className="group-layout-controls">
              <Field label="Gap potong (cm)" hint="0–10 cm; jarak antar kotak item.">
                <input className="input" type="number" min={0} max={10} step={0.5} value={layoutGapCm} onChange={(e) => setLayoutGapCm(e.target.value)} />
              </Field>
              <Field label="Mode penataan">
                <select className="input" value={layoutMode} onChange={(e) => setLayoutMode(e.target.value as PrintLayoutMode)}>
                  {PRINT_LAYOUT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </Field>
            </div>
            <label className="wa-check-row">
              <input type="checkbox" checked={layoutRotate} onChange={(e) => setLayoutRotate(e.target.checked)} />
              <span>Izinkan rotasi 90° bila membuat penataan lebih hemat</span>
            </label>
            {printLayout ? <PrintLayoutPreview layout={printLayout} /> : <p className="muted small">Pilih item untuk melihat rekomendasi penataan.</p>}
            <div className="group-summary">
              <div><span>Item terpilih</span><b>{pickedList.length}</b></div>
              <div><span>Total qty</span><b>{pickedList.reduce((sum, item) => sum + item.pick_qty, 0)}</b></div>
              <div><span>Netto</span><b>{r2(pickNetto)} m²</b></div>
              <div><span>Kotor (dengan ekstra)</span><b>{r2(pickGross)} m²</b></div>
              <div><span>Lebar maks</span><b>{r2(widest)} m</b></div>
              <div><span>Panjang maks</span><b>{r2(longest)} m</b></div>
            </div>
            <Button className="full" loading={busy === 'create-group'} icon={<Layers size={15} />} onClick={createGroup} disabled={!pickedList.length}>Buat Grup Cetak</Button>
            {pickedList.length > 0 && <Button variant="ghost" className="full" onClick={() => setPicked({})}>Kosongkan pilihan</Button>}
          </aside>
        </div>
      )}

      {phase === 'cetak' && (
        <div className="stack">
          <Section
            title="Fase 3 — Grup Aktif"
            subtitle="Hanya satu grup boleh berstatus proses print. Catat pemakaian bahan roll atau sisa bahan."
            icon={<Printer size={17} />}
            actions={(
              <>
                <Button size="sm" variant="secondary" icon={<Wrench size={14} />} onClick={openStock}>Koreksi Stok</Button>
                <Badge tone="blue">{activeGroups.length} grup aktif</Badge>
              </>
            )}
          >
            {activeGroups.length === 0 ? (
              <Empty icon={<Printer size={30} />} title="Tidak ada grup aktif" message="Buat grup pada fase 2 untuk mulai mencetak." />
            ) : (
              <div className="group-cards">
                {activeGroups.map((group) => {
                  const open = expanded[group.id] !== false;
                  return (
                    <article className="print-group" key={group.id}>
                      <div className="print-group-head">
                        <div>
                          <div className="print-group-title">
                            <strong>{group.code}</strong>
                            <GroupStatusBadge status={group.status} />
                            <span className="badge badge-gray">{group.items?.length || 0} item</span>
                          </div>
                          <span>{group.name} • {group.material_name || 'Bahan dipilih saat print'} • {group.operator_name || 'Operator'}</span>
                        </div>
                        <div className="print-group-actions">
                          {group.status === 'menunggu' && (
                            <>
                              <Button
                                size="sm"
                                loading={busy === `start-${group.id}`}
                                icon={<Play size={14} />}
                                disabled={!!runningGroup && runningGroup.id !== group.id}
                                title={runningGroup && runningGroup.id !== group.id ? `Selesaikan grup ${runningGroup.code} terlebih dahulu` : undefined}
                                onClick={() => startGroup(group)}
                              >
                                Proses Print
                              </Button>
                              <button className="icon-btn danger" title="Hapus grup" onClick={() => setDeleteTarget(group)}><Trash2 size={16} /></button>
                            </>
                          )}
                          {group.status === 'proses' && (
                            <>
                              <Button size="sm" icon={<CheckCircle2 size={14} />} onClick={() => openComplete(group)}>Selesai Print</Button>
                              <Button size="sm" variant="danger" icon={<AlertTriangle size={14} />} onClick={() => openFail(group)}>Gagal</Button>
                            </>
                          )}
                          <button className="icon-btn" onClick={() => setExpanded((prev) => ({ ...prev, [group.id]: !open }))}>{open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</button>
                        </div>
                      </div>

                      {open && (
                        <>
                          <div className="print-group-meta">
                            <span>Netto <b>{group.netto_total_m2 || group.total_netto_m2 || 0} m²</b></span>
                            <span>Dipakai <b>{group.total_used_m2 || 0} m²</b></span>
                            <span>Dibuat <b>{fmtDateTime(group.created_at)}</b></span>
                            {group.started_at && <span>Mulai <b>{fmtDateTime(group.started_at)}</b></span>}
                            {group.notes && <span className="muted">{group.notes}</span>}
                          </div>
                          <div className="table-wrap">
                            <table className="table table-compact">
                              <thead><tr><th>Item</th><th>Order</th><th>Netto</th><th>Kotor</th><th>Qty</th><th>Status</th></tr></thead>
                              <tbody>
                                {group.items?.map((item) => (
                                  <tr key={item.id}>
                                    <td><strong>{item.item_name}</strong></td>
                                    <td>{item.no_nota}<div className="cell-sub">{item.customer_name}</div></td>
                                    <td>{item.net_width_m} × {item.net_height_m} m<br /><small>{item.netto_m2} m²/pcs</small></td>
                                    <td>{item.gross_width_m} × {item.gross_height_m} m</td>
                                    <td><b>{item.qty}</b><div className="cell-sub">dari {item.order_qty}</div></td>
                                    <td><span className={`badge badge-${item.status === 'selesai' ? 'green' : item.status === 'kendala' ? 'red' : 'gray'}`}>{item.status}</span></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {group.runs && group.runs.length > 0 && (
                            <div className="run-list">
                              {group.runs.map((run) => (
                                <div key={run.id} className={`run-row ${run.status === 'gagal' ? 'failed' : ''}`}>
                                  <span>{run.status === 'gagal' ? <XCircle size={14} /> : <CheckCircle2 size={14} />} {run.source === 'roll' ? 'Roll' : 'Sisa bahan'}</span>
                                  <span>{run.used_length_m}m × {run.used_width_m}m • {run.used_m2} m²</span>
                                  <span>Efisiensi <b>{run.efficiency}%</b></span>
                                  <span>Waste {run.waste_m2} m²</span>
                                  {run.reason && <span className="text-danger">{run.reason}</span>}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </Section>

          {doneGroups.length > 0 && (
            <section className="card">
              <div className="card-head"><div><h3><Package size={17} /> Riwayat Grup</h3><p>Grup selesai dan catatan kegagalan.</p></div><Badge tone="gray">{doneGroups.length} grup</Badge></div>
              <div className="history-list">
                {doneGroups.map((group) => (
                  <button key={group.id} className="history-row" onClick={() => navigate('/production')}>
                    <div><strong>{group.code} — {group.name}</strong><span>{group.material_name || '—'} • {fmtDateTime(group.completed_at || group.created_at)}</span></div>
                    <span className={`badge badge-${group.status === 'selesai' ? 'green' : 'red'}`}>{group.status}</span>
                    <span className="muted">{group.items?.length || 0} item • {group.netto_total_m2 || 0} m² netto</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <Modal
        open={!!complete}
        onClose={() => setComplete(null)}
        title="Selesai Print — Pemakaian Bahan"
        subtitle={complete ? `${complete.code} • ${complete.name}` : ''}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => setComplete(null)}>Batal</Button><Button loading={busy === 'complete'} icon={<CheckCircle2 size={15} />} onClick={submitComplete}>Selesaikan Print</Button></>}
      >
        {complete && (
          <div className="stack">
            <div className="material-summary">
              <div><span>Netto item</span><b>{completePreview.netto} m²</b></div>
              <div><span>Pemakaian bahan</span><b>{completePreview.used} m²</b></div>
              <div><span>Efisiensi</span><b className={completePreview.efficiency >= 60 ? 'text-green' : completePreview.efficiency >= 35 ? 'text-amber' : 'text-danger'}>{completePreview.efficiency}%</b></div>
              <div><span>Waste</span><b>{completePreview.waste} m²</b></div>
            </div>

            <div className="form-grid g-2">
              <Field label="Sumber bahan">
                <select className="input" value={completeForm.source} onChange={(e) => setCompleteForm({ ...completeForm, source: e.target.value as 'roll' | 'offcut' })}>
                  <option value="roll">Roll baru / utama</option>
                  <option value="offcut">Sisa bahan (offcut)</option>
                </select>
              </Field>
              {completeForm.source === 'roll' ? (
                <Field label="Bahan roll" required>
                  <select className="input" value={completeForm.material_id} onChange={(e) => {
                    const material = rollMaterials.find((m) => m.id === Number(e.target.value));
                    setCompleteForm({ ...completeForm, material_id: e.target.value, used_width_m: material ? String(r2(Math.min(Number(material.width_m), Number(complete.items?.[0]?.gross_width_m || material.width_m)))) : completeForm.used_width_m });
                  }}>
                    <option value="">— Pilih bahan —</option>
                    {rollMaterials.map((m) => <option key={m.id} value={m.id}>{m.code} • {m.type} • lebar {m.width_m}m • sisa {m.remaining_length_m}m</option>)}
                  </select>
                </Field>
              ) : (
                <Field label="Sisa bahan" required>
                  <select className="input" value={completeForm.offcut_id} onChange={(e) => {
                    const offcut = availableOffcuts.find((o) => o.id === Number(e.target.value));
                    setCompleteForm({ ...completeForm, offcut_id: e.target.value, used_width_m: offcut ? String(Math.min(Number(offcut.width_m), Number(completeForm.used_width_m) || Number(offcut.width_m))) : completeForm.used_width_m });
                  }}>
                    <option value="">— Pilih sisa bahan —</option>
                    {availableOffcuts.map((o) => <option key={o.id} value={o.id}>{o.code} • {o.width_m} × {o.length_m} m {o.material_code ? `• ${o.material_code}` : ''}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Panjang terpakai (m)" required><input className="input" type="number" min="0.01" step="0.01" value={completeForm.used_length_m} onChange={(e) => setCompleteForm({ ...completeForm, used_length_m: e.target.value })} /></Field>
              <Field label="Lebar terpakai (m)" required hint="Tidak boleh melebihi lebar roll"><input className="input" type="number" min="0.01" step="0.01" value={completeForm.used_width_m} onChange={(e) => setCompleteForm({ ...completeForm, used_width_m: e.target.value })} /></Field>
            </div>

            <label className="checkbox-row">
              <input type="checkbox" checked={completeForm.create_offcut} onChange={(e) => setCompleteForm({ ...completeForm, create_offcut: e.target.checked })} />
              <span>Simpan sisa potongan samping sebagai bahan sisa (offcut) otomatis</span>
            </label>
            <Field label="Catatan produksi"><textarea className="input textarea" rows={2} value={completeForm.notes} onChange={(e) => setCompleteForm({ ...completeForm, notes: e.target.value })} /></Field>

            <div className="alert alert-teal"><TrendingUp size={17} /><p>Stok bahan akan otomatis berkurang sebesar panjang terpakai. Qty hasil cetak ditambahkan ke item order dan dikirim ke finishing.</p></div>
            {complete.layout ? (
              <div className="print-layout-complete">
                <PrintLayoutPreview layout={complete.layout} compact />
                <p className="muted small">Penataan di atas adalah rekomendasi yang dipilih dan disimpan saat grup dibuat (gap {Math.round(Number(complete.layout.gap_m || 0) * 100)} cm).</p>
              </div>
            ) : (
              <p className="muted small">Grup ini dibuat sebelum fitur pratinjau penataan tersedia.</p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!fail}
        onClose={() => setFail(null)}
        title="Gagal Cetak"
        subtitle={fail ? `${fail.code} • bahan tetap tercatat sebagai waste` : ''}
        footer={<><Button variant="secondary" onClick={() => setFail(null)}>Batal</Button><Button variant="danger" loading={busy === 'fail'} icon={<AlertTriangle size={15} />} onClick={submitFail}>Catat Gagal & Waste</Button></>}
      >
        <div className="stack">
          <Field label="Penyebab kegagalan" required>
            <select className="input" value={failForm.reason} onChange={(e) => setFailForm({ ...failForm, reason: e.target.value })}>
              <option value="">— Pilih penyebab —</option>
              <option>Hasil print rusak / tinta tidak keluar</option>
              <option>Listrik mati / mesin berhenti</option>
              <option>Bahan kusut atau tergores</option>
              <option>Warna tidak sesuai</option>
              <option>Kesalahan setting mesin</option>
              <option>Lainnya</option>
            </select>
          </Field>
          <div className="form-grid g-2">
            <Field label="Sumber bahan">
              <select className="input" value={failForm.source} onChange={(e) => setFailForm({ ...failForm, source: e.target.value as 'roll' | 'offcut' })}>
                <option value="roll">Roll</option><option value="offcut">Sisa bahan</option>
              </select>
            </Field>
            {failForm.source === 'roll' ? (
              <Field label="Bahan roll">
                <select className="input" value={failForm.material_id} onChange={(e) => setFailForm({ ...failForm, material_id: e.target.value })}>
                  <option value="">— Pilih —</option>
                  {rollMaterials.map((m) => <option key={m.id} value={m.id}>{m.code} • sisa {m.remaining_length_m}m</option>)}
                </select>
              </Field>
            ) : (
              <Field label="Sisa bahan">
                <select className="input" value={failForm.offcut_id} onChange={(e) => setFailForm({ ...failForm, offcut_id: e.target.value })}>
                  <option value="">— Pilih —</option>
                  {availableOffcuts.map((o) => <option key={o.id} value={o.id}>{o.code} • {o.width_m} × {o.length_m} m</option>)}
                </select>
              </Field>
            )}
            <Field label="Panjang terpakai (m)" required><input className="input" type="number" min="0.01" step="0.01" value={failForm.used_length_m} onChange={(e) => setFailForm({ ...failForm, used_length_m: e.target.value })} /></Field>
            <Field label="Lebar terpakai (m)" required><input className="input" type="number" min="0.01" step="0.01" value={failForm.used_width_m} onChange={(e) => setFailForm({ ...failForm, used_width_m: e.target.value })} /></Field>
          </div>
          <div className="alert alert-amber"><AlertTriangle size={17} /><p>Bahan yang terpakai tetap mengurangi stok dan dicatat sebagai <b>waste</b>. Qty hasil cetak tidak bertambah. Grup tetap aktif untuk dicetak ulang.</p></div>
        </div>
      </Modal>
      <Modal
        open={stockOpen}
        onClose={() => setStockOpen(false)}
        title="Koreksi Stok Bahan"
        subtitle="Perbarui sisa bahan roll atau data bahan sisa (offcut) secara manual."
        size="md"
        footer={<><Button variant="secondary" onClick={() => setStockOpen(false)}>Batal</Button><Button loading={stockSaving} icon={<Save size={15} />} onClick={submitStock}>Simpan Stok</Button></>}
      >
        <div className="stack">
          <div className="segmented">
            <button className={stockTab === 'roll' ? 'active' : ''} onClick={() => setStockTab('roll')}>Sisa Roll</button>
            <button className={stockTab === 'offcut' ? 'active' : ''} onClick={() => setStockTab('offcut')}>Bahan Sisa</button>
          </div>
          {stockTab === 'roll' ? (
            <>
              <Field label="Bahan roll" required>
                <select className="input" value={stockForm.material_id} onChange={(e) => {
                  const material = (allMaterials.length ? allMaterials : queue.materials).find((m) => m.id === Number(e.target.value));
                  setStockForm({ ...stockForm, material_id: e.target.value, remaining_length_m: material ? String(material.remaining_length_m) : '' });
                }}>
                  <option value="">— Pilih bahan —</option>
                  {(allMaterials.length ? allMaterials : queue.materials).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.type} — lebar {m.width_m}m — {Number(m.remaining_length_m) > 0.01 ? 'sisa ' + m.remaining_length_m + 'm' : 'HABIS'} {Number(m.active || 1) === 0 ? '(nonaktif)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Sisa panjang aktual (m)" required hint="Masukkan hasil hitung fisik, bukan pengurangan otomatis.">
                <input className="input" type="number" min="0" step="0.01" value={stockForm.remaining_length_m} onChange={(e) => setStockForm({ ...stockForm, remaining_length_m: e.target.value })} />
              </Field>
              <Field label="Catatan koreksi" hint="Opsional — alasan koreksi sisa fisik (contoh: sisa potongan, salah hitung).">
                <input className="input" value={stockForm.note} onChange={(e) => setStockForm({ ...stockForm, note: e.target.value })} placeholder="Catatan koreksi..." />
              </Field>
            </>
          ) : (
            <>
              <Field label="Pilih bahan sisa yang ada">
                <select className="input" value={stockForm.offcut_id} onChange={(e) => {
                  const offcut = availableOffcuts.find((o) => o.id === Number(e.target.value));
                  setStockForm({ ...stockForm, offcut_id: e.target.value, width_m: offcut ? String(offcut.width_m) : '', length_m: offcut ? String(offcut.length_m) : '' });
                }}>
                  <option value="">— Buat bahan sisa baru —</option>
                  {availableOffcuts.map((o) => <option key={o.id} value={o.id}>{o.code} • {o.width_m} × {o.length_m} m{o.material_code ? ` • ${o.material_code}` : ''}</option>)}
                </select>
              </Field>
              <Field label="Bahan roll asal (opsional)" hint="Kaitkan offcut baru dengan roll asalnya agar riwayat stok lengkap.">
                <select className="input" value={stockForm.offcut_material_id} onChange={(e) => setStockForm({ ...stockForm, offcut_material_id: e.target.value })}>
                  <option value="">— Tanpa roll asal —</option>
                  {(allMaterials.length ? allMaterials : queue.materials).map((m) => (
                    <option key={m.id} value={m.id}>{m.code} — {m.type}</option>
                  ))}
                </select>
              </Field>
              <div className="form-grid g-2">
                <Field label="Lebar (m)" required><input className="input" type="number" min="0" step="0.01" value={stockForm.width_m} onChange={(e) => setStockForm({ ...stockForm, width_m: e.target.value })} /></Field>
                <Field label="Panjang (m)" required><input className="input" type="number" min="0" step="0.01" value={stockForm.length_m} onChange={(e) => setStockForm({ ...stockForm, length_m: e.target.value })} /></Field>
              </div>
              <Field label="Catatan"><input className="input" value={stockForm.note} onChange={(e) => setStockForm({ ...stockForm, note: e.target.value })} placeholder="Asal potongan, kondisi, dll." /></Field>
            </>
          )}
          <div className="alert alert-amber"><AlertTriangle size={17} /><p>Koreksi manual akan tercatat pada riwayat pergerakan bahan agar stok fisik dan sistem tetap sinkron.</p></div>
        </div>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Grup Cetak?"
        subtitle={deleteTarget ? `${deleteTarget.code} • ${deleteTarget.name}` : ''}
        size="sm"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
            <Button variant="danger" loading={busy === `delete-${deleteTarget?.id}`} icon={<Trash2 size={15} />} onClick={confirmDeleteGroup}>
              Hapus Grup
            </Button>
          </>
        )}
      >
        <p className="muted">Item di dalam grup ini akan dikembalikan ke daftar antrean cetak untuk ditata ulang.</p>
      </Modal>
    </div>
  );
}
