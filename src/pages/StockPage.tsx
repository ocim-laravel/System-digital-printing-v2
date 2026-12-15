import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowDownToLine, Boxes, Layers, PackagePlus, Plus, RefreshCw, Scissors, TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Material, Offcut } from '../lib/types';
import { fmtDateTime } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Badge, Button, Empty, Field, Modal, PageHeader, ErrorState, PageLoader, SearchBox, Tabs,
} from '../components/ui';

interface MaterialsData { materials: Material[]; offcuts: Offcut[] }
interface Movement {
  id: number; material_id: number; material_code?: string; material_name?: string;
  type: string; length_m: number; width_m: number; area_m2: number;
  ref_type?: string; note?: string; user_name?: string; created_at: string;
}

const TYPE_TONE: Record<string, string> = {
  masuk: 'green', keluar: 'blue', waste: 'red', offcut: 'amber', penyesuaian: 'gray',
};

export default function StockPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [offcuts, setOffcuts] = useState<Offcut[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('materials');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ code: '', name: '', type: '', width_m: '', initial_length_m: '', remaining_length_m: '', price_per_m: '' });
  const [saving, setSaving] = useState(false);
  const [restock, setRestock] = useState<Material | null>(null);
  const [restockForm, setRestockForm] = useState({ length_m: '', note: '' });

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [m, mv] = await Promise.all([
        api<MaterialsData>('/api/materials'),
        api<{ movements: Movement[] }>('/api/material-movements?limit=80'),
      ]);
      setMaterials(m.materials);
      setOffcuts(m.offcuts);
      setMovements(mv.movements);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat stok', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const role = user?.role || '';
  const canManageMaster = ['admin', 'super_admin', 'owner'].includes(role);
  const canRestock = ['admin', 'super_admin', 'owner', 'operator_cetak'].includes(role);

  const stats = useMemo(() => ({
    rolls: materials.filter((m) => m.active && Number(m.remaining_length_m) > 0.01).length,
    area: materials.reduce((sum, m) => sum + Number(m.remaining_m2 || Number(m.remaining_length_m) * Number(m.width_m)), 0),
    low: materials.filter((m) => m.active && Number(m.remaining_length_m) <= 5).length,
    offcuts: offcuts.filter((o) => o.status === 'tersedia').length,
    value: materials.reduce((sum, m) => sum + Number(m.remaining_length_m) * Number(m.price_per_m || 0), 0),
  }), [materials, offcuts]);

  const filteredMaterials = materials.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q) || m.type.toLowerCase().includes(q);
  });

  const addMaterial = async () => {
    if (!addForm.code || !addForm.name || !addForm.width_m) return toast.warning('Kode, nama, dan lebar wajib diisi');
    setSaving(true);
    try {
      await api('/api/materials', {
        method: 'POST',
        body: JSON.stringify({
          ...addForm,
          width_m: Number(addForm.width_m),
          initial_length_m: Number(addForm.initial_length_m || addForm.remaining_length_m || 0),
          remaining_length_m: Number(addForm.remaining_length_m || addForm.initial_length_m || 0),
          price_per_m: Number(addForm.price_per_m || 0),
        }),
      });
      toast.success('Bahan ditambahkan', addForm.code);
      setAddOpen(false);
      setAddForm({ code: '', name: '', type: '', width_m: '', initial_length_m: '', remaining_length_m: '', price_per_m: '' });
      await load();
    } catch (error) {
      toast.error('Gagal menambah bahan', (error as Error).message);
    } finally { setSaving(false); }
  };

  const submitRestock = async () => {
    if (!restock || !Number(restockForm.length_m)) return toast.warning('Panjang penambahan wajib diisi');
    setSaving(true);
    try {
      await api(`/api/materials/${restock.id}/restock`, { method: 'POST', body: JSON.stringify({ length_m: Number(restockForm.length_m), note: restockForm.note }) });
      toast.success('Stok ditambahkan', `${restock.code} +${restockForm.length_m} m`);
      setRestock(null);
      await load();
    } catch (error) {
      toast.error('Gagal menambah stok', (error as Error).message);
    } finally { setSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat stok bahan..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Inventori"
        title="Stok Bahan"
        subtitle="Roll bahan, sisa potongan (offcut), dan riwayat pergerakan stok."
        actions={<>
          <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>
          {canManageMaster && <Button icon={<PackagePlus size={16} />} onClick={() => setAddOpen(true)}>Tambah Bahan</Button>}
        </>}
      />

      {role === 'operator_cetak' && (
        <div className="alert alert-blue">
          <Boxes size={17} />
          <span>
            Sebagai operator Anda dapat menambah stok roll (<b>Restock</b>) dan mengoreksi sisa fisik bahan.
            Koreksi sisa fisik &amp; bahan sisa juga tersedia di menu <b>Operator Cetak → Proses Print → Koreksi Stok</b>.
          </span>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card stat-teal"><div className="stat-icon"><Boxes size={20} /></div><div className="stat-body"><span className="stat-label">Roll aktif</span><strong className="stat-value">{stats.rolls}</strong><span className="stat-sub">{materials.length} bahan terdaftar</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><Layers size={20} /></div><div className="stat-body"><span className="stat-label">Total luas</span><strong className="stat-value">{Math.round(stats.area)} m²</strong><span className="stat-sub">Sisa seluruh roll</span></div></div>
        <div className="stat-card stat-amber"><div className="stat-icon"><Scissors size={20} /></div><div className="stat-body"><span className="stat-label">Offcut tersedia</span><strong className="stat-value">{stats.offcuts}</strong><span className="stat-sub">Sisa potongan siap pakai</span></div></div>
        <div className="stat-card stat-red"><div className="stat-icon"><AlertTriangle size={20} /></div><div className="stat-body"><span className="stat-label">Stok menipis</span><strong className="stat-value">{stats.low}</strong><span className="stat-sub">≤ 5 meter</span></div></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <Tabs
            tabs={[
              { key: 'materials', label: 'Roll Bahan', count: materials.length },
              { key: 'offcuts', label: 'Offcut', count: offcuts.length },
              { key: 'movements', label: 'Pergerakan Stok', count: movements.length },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab !== 'movements' && <SearchBox value={search} onChange={setSearch} placeholder="Cari bahan..." />}
        </div>

        {tab === 'materials' && (
          filteredMaterials.length === 0 ? <Empty icon={<Boxes size={30} />} title="Belum ada bahan" /> : (
            <div className="material-grid">
              {filteredMaterials.map((material) => {
                const percent = Number(material.initial_length_m) > 0 ? Math.min(100, (Number(material.remaining_length_m) / Number(material.initial_length_m)) * 100) : 0;
                const low = Number(material.remaining_length_m) <= 5;
                const remainingM2 = material.remaining_m2 ?? (Number(material.width_m) * Number(material.remaining_length_m)).toFixed(2);
                return (
                  <article className={`material-card ${low ? 'low' : ''}`} key={material.id}>
                    <div className="material-head">
                      <div>
                        <strong>{material.name}</strong>
                        <span>{material.code}{material.type ? ` • ${material.type}` : ''}</span>
                      </div>
                      <Badge tone={material.active ? (low ? 'red' : 'green') : 'gray'}>{material.active ? (low ? 'Menipis' : 'Aktif') : 'Habis'}</Badge>
                    </div>
                    <div className="material-dims">
                      <div className="material-dim-box"><span>Lebar</span><b>{material.width_m} m</b></div>
                      <div className="material-dim-box"><span>Sisa panjang</span><b>{material.remaining_length_m} m</b></div>
                      <div className="material-dim-box material-dim-area"><span>Luas sisa</span><b>{remainingM2} m²</b></div>
                    </div>
                    <div className="stock-bar"><div style={{ width: `${Math.max(2, percent)}%` }} /></div>
                    <div className="material-foot">
                      <span>{percent.toFixed(0)}% dari {material.initial_length_m} m</span>
                      {canRestock && <Button size="sm" variant="soft" icon={<ArrowDownToLine size={13} />} onClick={() => { setRestock(material); setRestockForm({ length_m: '', note: '' }); }}>Restock</Button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}

        {tab === 'offcuts' && (
          offcuts.length === 0 ? <Empty icon={<Scissors size={30} />} title="Belum ada offcut" message="Sisa bahan otomatis tercatat saat operator menyelesaikan print." /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Kode</th><th>Bahan</th><th>Ukuran</th><th>Luas</th><th>Status</th><th>Dibuat</th></tr></thead>
                <tbody>
                  {offcuts.map((offcut) => (
                    <tr key={offcut.id}>
                      <td><strong>{offcut.code}</strong></td>
                      <td>{offcut.material_code || '—'}<div className="cell-sub">{offcut.type}</div></td>
                      <td>{offcut.width_m} × {offcut.length_m} m</td>
                      <td>{(Number(offcut.width_m) * Number(offcut.length_m)).toFixed(2)} m²</td>
                      <td><Badge tone={offcut.status === 'tersedia' ? 'green' : 'gray'}>{offcut.status}</Badge></td>
                      <td>{fmtDateTime(offcut.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'movements' && (
          movements.length === 0 ? <Empty icon={<TrendingUp size={30} />} title="Belum ada pergerakan" /> : (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead><tr><th>Waktu</th><th>Bahan</th><th>Tipe</th><th>Panjang</th><th>Lebar</th><th>Luas</th><th>Referensi</th><th>Catatan</th></tr></thead>
                <tbody>
                  {movements.map((move) => (
                    <tr key={move.id}>
                      <td>{fmtDateTime(move.created_at)}</td>
                      <td><strong>{move.material_code || '—'}</strong><div className="cell-sub">{move.material_name}</div></td>
                      <td><Badge tone={TYPE_TONE[move.type] || 'gray'}>{move.type}</Badge></td>
                      <td>{move.length_m} m</td>
                      <td>{move.width_m} m</td>
                      <td>{move.area_m2} m²</td>
                      <td>{move.ref_type || '—'}</td>
                      <td className="muted-cell">{move.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Bahan" subtitle="Data roll bahan baru." size="md"
        footer={<><Button variant="secondary" onClick={() => setAddOpen(false)}>Batal</Button><Button loading={saving} onClick={addMaterial}>Simpan Bahan</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Kode bahan" required><input className="input" value={addForm.code} onChange={(e) => setAddForm({ ...addForm, code: e.target.value })} placeholder="ROLL-FLEXI-320" /></Field>
            <Field label="Nama bahan" required><input className="input" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} placeholder="Flexi China 320" /></Field>
            <Field label="Tipe"><input className="input" value={addForm.type} onChange={(e) => setAddForm({ ...addForm, type: e.target.value })} placeholder="flexi / vinyl / albatros" /></Field>
            <Field label="Lebar roll (m)" required><input className="input" type="number" step="0.01" value={addForm.width_m} onChange={(e) => setAddForm({ ...addForm, width_m: e.target.value })} /></Field>
            <Field label="Panjang awal (m)"><input className="input" type="number" step="0.01" value={addForm.initial_length_m} onChange={(e) => setAddForm({ ...addForm, initial_length_m: e.target.value })} /></Field>
            <Field label="Sisa saat ini (m)"><input className="input" type="number" step="0.01" value={addForm.remaining_length_m} onChange={(e) => setAddForm({ ...addForm, remaining_length_m: e.target.value })} /></Field>
            <Field label="Harga per meter"><input className="input" type="number" value={addForm.price_per_m} onChange={(e) => setAddForm({ ...addForm, price_per_m: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>

      <Modal open={!!restock} onClose={() => setRestock(null)} title="Tambah Stok" subtitle={restock ? `${restock.code} • sisa ${restock.remaining_length_m} m` : ''} size="sm"
        footer={<><Button variant="secondary" onClick={() => setRestock(null)}>Batal</Button><Button loading={saving} onClick={submitRestock}>Tambah Stok</Button></>}>
        <div className="stack">
          <Field label="Panjang penambahan (m)" required><input className="input" type="number" step="0.01" min="0.01" value={restockForm.length_m} onChange={(e) => setRestockForm({ ...restockForm, length_m: e.target.value })} /></Field>
          <Field label="Catatan"><input className="input" value={restockForm.note} onChange={(e) => setRestockForm({ ...restockForm, note: e.target.value })} placeholder="Pembelian baru, supplier, dll." /></Field>
        </div>
      </Modal>
    </div>
  );
}
