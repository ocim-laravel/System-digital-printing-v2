import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, Pencil, Plus, Scissors, Search, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { rp } from '../lib/format';
import type { Finishing, Product } from '../lib/types';
import { Badge, Button, Empty, Field, Modal, PageHeader, ErrorState, PageLoader, Tabs } from '../components/ui';

const emptyProduct = {
  name: '',
  category: 'meteran',
  unit: 'm2',
  price: '25000',
  cost: '12000',
  stock: '0',
  min_stock: '0',
  description: '',
  active: true,
};

const emptyFinishing = {
  name: '',
  extra_left_cm: '0',
  extra_right_cm: '0',
  extra_top_cm: '0',
  extra_bottom_cm: '0',
  price: '0',
  price_unit: 'pcs',
  description: '',
  active: true,
};

export default function CatalogPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [finishings, setFinishings] = useState<Finishing[]>([]);
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  const [productModal, setProductModal] = useState<{ open: boolean; id?: number }>({ open: false });
  const [productForm, setProductForm] = useState(emptyProduct);
  const [finishingModal, setFinishingModal] = useState<{ open: boolean; id?: number }>({ open: false });
  const [finishingForm, setFinishingForm] = useState(emptyFinishing);

  const canEdit = ['admin', 'super_admin'].includes(user?.role || '');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [pRes, fRes] = await Promise.all([
        api<{ products: Product[] }>('/api/products'),
        api<{ finishings: Finishing[] }>('/api/finishings'),
      ]);
      setProducts(pRes.products);
      setFinishings(fRes.finishings);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat katalog', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (activeOnly && !p.active) return false;
      if (!q) return true;
      return `${p.name} ${p.category} ${p.unit} ${p.description || ''}`.toLowerCase().includes(q);
    });
  }, [products, search, activeOnly]);

  const filteredFinishings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return finishings.filter((f) => {
      if (activeOnly && !f.active) return false;
      if (!q) return true;
      return `${f.name} ${f.price_unit} ${f.description || ''}`.toLowerCase().includes(q);
    });
  }, [finishings, search, activeOnly]);

  const openProduct = (product?: Product) => {
    setProductForm(product ? {
      name: product.name,
      category: product.category,
      unit: product.unit,
      price: String(product.price),
      cost: String(product.cost),
      stock: String(product.stock),
      min_stock: String(product.min_stock),
      description: product.description || '',
      active: !!product.active,
    } : { ...emptyProduct });
    setProductModal({ open: true, id: product?.id });
  };

  const saveProduct = async () => {
    if (!productForm.name.trim()) return toast.warning('Nama produk wajib diisi');
    setSaving(true);
    try {
      const body = {
        ...productForm,
        name: productForm.name.trim(),
        price: Math.max(0, Number(productForm.price || 0)),
        cost: Math.max(0, Number(productForm.cost || 0)),
        stock: Math.max(0, Number(productForm.stock || 0)),
        min_stock: Math.max(0, Number(productForm.min_stock || 0)),
      };
      if (productModal.id) await api(`/api/products/${productModal.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/products', { method: 'POST', body: JSON.stringify(body) });
      toast.success('Produk disimpan', productForm.name);
      setProductModal({ open: false });
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan produk', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openFinishing = (finishing?: Finishing) => {
    setFinishingForm(finishing ? {
      name: finishing.name,
      extra_left_cm: String(finishing.extra_left_cm),
      extra_right_cm: String(finishing.extra_right_cm),
      extra_top_cm: String(finishing.extra_top_cm),
      extra_bottom_cm: String(finishing.extra_bottom_cm),
      price: String(finishing.price),
      price_unit: finishing.price_unit,
      description: finishing.description || '',
      active: !!finishing.active,
    } : { ...emptyFinishing });
    setFinishingModal({ open: true, id: finishing?.id });
  };

  const saveFinishing = async () => {
    if (!finishingForm.name.trim()) return toast.warning('Nama finishing wajib diisi');
    setSaving(true);
    try {
      const body = {
        ...finishingForm,
        name: finishingForm.name.trim(),
        price: Math.max(0, Number(finishingForm.price || 0)),
        extra_left_cm: Math.max(0, Number(finishingForm.extra_left_cm || 0)),
        extra_right_cm: Math.max(0, Number(finishingForm.extra_right_cm || 0)),
        extra_top_cm: Math.max(0, Number(finishingForm.extra_top_cm || 0)),
        extra_bottom_cm: Math.max(0, Number(finishingForm.extra_bottom_cm || 0)),
      };
      if (finishingModal.id) await api(`/api/finishings/${finishingModal.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/finishings', { method: 'POST', body: JSON.stringify(body) });
      toast.success('Finishing disimpan', finishingForm.name);
      setFinishingModal({ open: false });
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan finishing', (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader label="Memuat katalog produk & finishing..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Katalog & Harga"
        title="Produk & Finishing"
        subtitle="Kelola daftar layanan cetak, harga jual/pokok, dan tambahan ukuran finishing."
        actions={canEdit && (
          <Button
            icon={<Plus size={16} />}
            onClick={() => (tab === 'products' ? openProduct() : openFinishing())}
          >
            {tab === 'products' ? 'Tambah Produk' : 'Tambah Finishing'}
          </Button>
        )}
      />

      <div className="toolbar">
        <Tabs
          tabs={[
            { key: 'products', label: 'Produk & Layanan', count: products.length },
            { key: 'finishings', label: 'Jenis Finishing', count: finishings.length },
          ]}
          active={tab}
          onChange={setTab}
        />
        <div className="toolbar-right">
          <label className="checkbox-row">
            <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
            <span>Hanya yang aktif</span>
          </label>
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder={tab === 'products' ? 'Cari produk...' : 'Cari finishing...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {tab === 'products' && (
        <section className="card">
          <div className="card-head">
            <div><h3><Layers size={17} /> Daftar Produk</h3><p>{filteredProducts.length} produk ditampilkan.</p></div>
          </div>
          {filteredProducts.length === 0 ? (
            <Empty icon={<Layers size={30} />} title="Produk tidak ditemukan" message="Coba ubah kata kunci pencarian atau tambah produk baru." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Produk</th><th>Kategori</th><th>Satuan</th><th>Harga jual</th><th>Harga pokok</th><th>Stok</th><th>Status</th>{canEdit && <th />}</tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => (
                    <tr key={product.id}>
                      <td><strong>{product.name}</strong><div className="cell-sub">{product.description || '—'}</div></td>
                      <td><Badge tone={product.category === 'meteran' ? 'blue' : 'gray'}>{product.category}</Badge></td>
                      <td>{product.unit}</td>
                      <td className="money">{rp(product.price)}</td>
                      <td className="money">{rp(product.cost)}</td>
                      <td>{product.stock}</td>
                      <td><Badge tone={product.active ? 'green' : 'gray'}>{product.active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                      {canEdit && (
                        <td className="row-action">
                          <button className="icon-btn" onClick={() => openProduct(product)} title="Edit produk"><Pencil size={16} /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'finishings' && (
        <section className="card">
          <div className="card-head">
            <div><h3><Wrench size={17} /> Jenis Finishing</h3><p>Ekstra ukuran otomatis ditambahkan ke ukuran kotor operator.</p></div>
          </div>
          {filteredFinishings.length === 0 ? (
            <Empty icon={<Scissors size={30} />} title="Finishing tidak ditemukan" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Finishing</th><th>Ekstra kiri/kanan</th><th>Ekstra atas/bawah</th><th>Harga</th><th>Satuan</th><th>Status</th>{canEdit && <th />}</tr>
                </thead>
                <tbody>
                  {filteredFinishings.map((finishing) => (
                    <tr key={finishing.id}>
                      <td><strong>{finishing.name}</strong><div className="cell-sub">{finishing.description || '—'}</div></td>
                      <td>{finishing.extra_left_cm} / {finishing.extra_right_cm} cm</td>
                      <td>{finishing.extra_top_cm} / {finishing.extra_bottom_cm} cm</td>
                      <td className="money">{rp(finishing.price)}</td>
                      <td>{finishing.price_unit}</td>
                      <td><Badge tone={finishing.active ? 'green' : 'gray'}>{finishing.active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                      {canEdit && (
                        <td className="row-action">
                          <button className="icon-btn" onClick={() => openFinishing(finishing)} title="Edit finishing"><Pencil size={16} /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <Modal
        open={productModal.open}
        onClose={() => setProductModal({ open: false })}
        title={productModal.id ? 'Edit Produk' : 'Produk Baru'}
        footer={<><Button variant="secondary" onClick={() => setProductModal({ open: false })}>Batal</Button><Button loading={saving} onClick={saveProduct}>Simpan Produk</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama produk" required className="span-2"><input className="input" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></Field>
            <Field label="Kategori">
              <select className="input" value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value, unit: e.target.value === 'satuan' ? 'pcs' : 'm2' })}>
                <option value="meteran">Meteran (m²)</option>
                <option value="satuan">Satuan (pcs)</option>
              </select>
            </Field>
            <Field label="Satuan"><input className="input" value={productForm.unit} onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })} /></Field>
            <Field label="Harga jual"><input className="input" type="number" min="0" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} /></Field>
            <Field label="Harga pokok"><input className="input" type="number" min="0" value={productForm.cost} onChange={(e) => setProductForm({ ...productForm, cost: e.target.value })} /></Field>
            <Field label="Stok"><input className="input" type="number" min="0" value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} /></Field>
            <Field label="Stok minimum"><input className="input" type="number" min="0" value={productForm.min_stock} onChange={(e) => setProductForm({ ...productForm, min_stock: e.target.value })} /></Field>
          </div>
          <Field label="Deskripsi"><textarea className="input textarea" rows={2} value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></Field>
          <label className="checkbox-row"><input type="checkbox" checked={productForm.active} onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })} /><span>Produk aktif</span></label>
        </div>
      </Modal>

      <Modal
        open={finishingModal.open}
        onClose={() => setFinishingModal({ open: false })}
        title={finishingModal.id ? 'Edit Finishing' : 'Finishing Baru'}
        footer={<><Button variant="secondary" onClick={() => setFinishingModal({ open: false })}>Batal</Button><Button loading={saving} onClick={saveFinishing}>Simpan Finishing</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama finishing" required className="span-2"><input className="input" value={finishingForm.name} onChange={(e) => setFinishingForm({ ...finishingForm, name: e.target.value })} placeholder="Mata ayam, selongsong, dll." /></Field>
            <Field label="Ekstra kiri (cm)"><input className="input" type="number" min="0" value={finishingForm.extra_left_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_left_cm: e.target.value })} /></Field>
            <Field label="Ekstra kanan (cm)"><input className="input" type="number" min="0" value={finishingForm.extra_right_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_right_cm: e.target.value })} /></Field>
            <Field label="Ekstra atas (cm)"><input className="input" type="number" min="0" value={finishingForm.extra_top_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_top_cm: e.target.value })} /></Field>
            <Field label="Ekstra bawah (cm)"><input className="input" type="number" min="0" value={finishingForm.extra_bottom_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_bottom_cm: e.target.value })} /></Field>
            <Field label="Harga"><input className="input" type="number" min="0" value={finishingForm.price} onChange={(e) => setFinishingForm({ ...finishingForm, price: e.target.value })} /></Field>
            <Field label="Satuan harga">
              <select className="input" value={finishingForm.price_unit} onChange={(e) => setFinishingForm({ ...finishingForm, price_unit: e.target.value })}>
                <option value="m2">per m²</option>
                <option value="pcs">per pcs</option>
              </select>
            </Field>
          </div>
          <Field label="Deskripsi"><textarea className="input textarea" rows={2} value={finishingForm.description} onChange={(e) => setFinishingForm({ ...finishingForm, description: e.target.value })} /></Field>
          <label className="checkbox-row"><input type="checkbox" checked={finishingForm.active} onChange={(e) => setFinishingForm({ ...finishingForm, active: e.target.checked })} /><span>Finishing aktif</span></label>
        </div>
      </Modal>
    </div>
  );
}
