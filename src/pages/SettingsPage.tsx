import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2, Check, CreditCard, FileUp, Layers, Palette, Pencil, Plus, Scissors, Settings2,
  ShieldCheck, UserPlus, Users, Wallet, Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Finishing, Product, Role, User } from '../lib/types';
import { rp } from '../lib/format';
import {
  Avatar, Badge, Button, Empty, Field, Modal, PageHeader, ErrorState, PageLoader, Tabs,
} from '../components/ui';

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin', owner: 'Owner', admin: 'Admin', desainer: 'Desainer',
  operator_cetak: 'Operator Cetak', finishing: 'Finishing', advertising: 'Advertising',
};
const ROLES: Role[] = ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'];

const COMPANY_FIELDS: Array<{ key: string; label: string; hint?: string; type?: string; span?: boolean }> = [
  { key: 'company_name', label: 'Nama perusahaan', span: true },
  { key: 'company_tagline', label: 'Tagline', span: true },
  { key: 'company_email', label: 'Email', type: 'email' },
  { key: 'company_phone', label: 'Telepon / WhatsApp' },
  { key: 'company_address', label: 'Alamat', span: true },
  { key: 'app_url', label: 'URL aplikasi', hint: 'Dipakai pada link pelanggan, QR, dan WhatsApp.' },
  { key: 'tax_percent', label: 'Pajak default (%)', type: 'number' },
  { key: 'low_stock_m', label: 'Batas stok menipis (m)', type: 'number' },
];

const emptyUser = { name: '', email: '', password: '', role: 'admin' as Role, phone: '', base_salary: '', active: true };
const emptyProduct = { name: '', category: 'meteran', unit: 'm2', price: '', cost: '', stock: '', min_stock: '', description: '', active: true };
const emptyFinishing = { name: '', extra_left_cm: '', extra_right_cm: '', extra_top_cm: '', extra_bottom_cm: '', price: '', price_unit: 'm2', description: '', active: true };

export default function SettingsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState('company');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [finishings, setFinishings] = useState<Finishing[]>([]);
  const [saving, setSaving] = useState(false);

  const [userModal, setUserModal] = useState<{ open: boolean; id?: number }>({ open: false });
  const [userForm, setUserForm] = useState({ ...emptyUser });
  const [productModal, setProductModal] = useState<{ open: boolean; id?: number }>({ open: false });
  const [productForm, setProductForm] = useState({ ...emptyProduct });
  const [finishingModal, setFinishingModal] = useState<{ open: boolean; id?: number }>({ open: false });
  const [finishingForm, setFinishingForm] = useState({ ...emptyFinishing });

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [s, u, p, f] = await Promise.all([
        api<{ settings: Record<string, string> }>('/api/settings'),
        api<{ users: User[] }>('/api/users'),
        api<{ products: Product[] }>('/api/products'),
        api<{ finishings: Finishing[] }>('/api/finishings'),
      ]);
      setSettings(s.settings);
      setUsers(u.users);
      setProducts(p.products);
      setFinishings(f.finishings);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat pengaturan', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      for (const field of COMPANY_FIELDS) payload[field.key] = settings[field.key] ?? '';
      payload.wa_signature = settings.wa_signature || '';
      payload.wa_gateway_url = settings.wa_gateway_url || '';
      payload.wa_gateway_token = settings.wa_gateway_token || '';
      payload.max_import_file_mb = String(settings.max_import_file_mb || 5);
      payload.max_design_file_mb = String(settings.max_design_file_mb || 50);
      const result = await api<{ settings: Record<string, string> }>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) });
      setSettings(result.settings);
      toast.success('Pengaturan disimpan', 'Perubahan langsung diterapkan.');
    } catch (error) {
      toast.error('Gagal menyimpan pengaturan', (error as Error).message);
    } finally { setSaving(false); }
  };

  const openUser = (user?: User) => {
    setUserForm(user ? {
      name: user.name, email: user.email, password: '', role: user.role,
      phone: user.phone || '', base_salary: String(user.base_salary || ''), active: !!user.active,
    } : { ...emptyUser });
    setUserModal({ open: true, id: user?.id });
  };

  const saveUser = async () => {
    if (!userForm.name || !userForm.email) return toast.warning('Nama dan email wajib diisi');
    if (!userModal.id && !userForm.password) return toast.warning('Password wajib diisi untuk pengguna baru');
    setSaving(true);
    try {
      const body: Record<string, unknown> = { ...userForm, base_salary: Number(userForm.base_salary || 0) };
      if (userModal.id && !userForm.password) delete body.password;
      if (userModal.id) await api(`/api/users/${userModal.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/users', { method: 'POST', body: JSON.stringify(body) });
      toast.success(userModal.id ? 'Pengguna diperbarui' : 'Pengguna ditambahkan', userForm.name);
      setUserModal({ open: false });
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan pengguna', (error as Error).message);
    } finally { setSaving(false); }
  };

  const openProduct = (product?: Product) => {
    setProductForm(product ? {
      name: product.name, category: product.category, unit: product.unit, price: String(product.price),
      cost: String(product.cost), stock: String(product.stock), min_stock: String(product.min_stock),
      description: product.description || '', active: !!product.active,
    } : { ...emptyProduct });
    setProductModal({ open: true, id: product?.id });
  };

  const saveProduct = async () => {
    if (!productForm.name) return toast.warning('Nama produk wajib diisi');
    setSaving(true);
    try {
      const body = {
        ...productForm, price: Number(productForm.price || 0), cost: Number(productForm.cost || 0),
        stock: Number(productForm.stock || 0), min_stock: Number(productForm.min_stock || 0),
      };
      if (productModal.id) await api(`/api/products/${productModal.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/products', { method: 'POST', body: JSON.stringify(body) });
      toast.success('Produk disimpan', productForm.name);
      setProductModal({ open: false });
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan produk', (error as Error).message);
    } finally { setSaving(false); }
  };

  const openFinishing = (finishing?: Finishing) => {
    setFinishingForm(finishing ? {
      name: finishing.name, extra_left_cm: String(finishing.extra_left_cm), extra_right_cm: String(finishing.extra_right_cm),
      extra_top_cm: String(finishing.extra_top_cm), extra_bottom_cm: String(finishing.extra_bottom_cm),
      price: String(finishing.price), price_unit: finishing.price_unit, description: finishing.description || '', active: !!finishing.active,
    } : { ...emptyFinishing });
    setFinishingModal({ open: true, id: finishing?.id });
  };

  const saveFinishing = async () => {
    if (!finishingForm.name) return toast.warning('Nama finishing wajib diisi');
    setSaving(true);
    try {
      const body = {
        ...finishingForm, price: Number(finishingForm.price || 0),
        extra_left_cm: Number(finishingForm.extra_left_cm || 0), extra_right_cm: Number(finishingForm.extra_right_cm || 0),
        extra_top_cm: Number(finishingForm.extra_top_cm || 0), extra_bottom_cm: Number(finishingForm.extra_bottom_cm || 0),
      };
      if (finishingModal.id) await api(`/api/finishings/${finishingModal.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/api/finishings', { method: 'POST', body: JSON.stringify(body) });
      toast.success('Finishing disimpan', finishingForm.name);
      setFinishingModal({ open: false });
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan finishing', (error as Error).message);
    } finally { setSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat pengaturan sistem..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Super Admin"
        title="Pengaturan Sistem"
        subtitle="Identitas perusahaan, pengguna & divisi, produk, finishing, dan integrasi WhatsApp."
        actions={<Button icon={<Check size={16} />} loading={saving} onClick={saveSettings}>Simpan Pengaturan</Button>}
      />

      <Tabs
        tabs={[
          { key: 'company', label: 'Perusahaan & Sistem' },
          { key: 'users', label: 'Pengguna', count: users.length },
          { key: 'products', label: 'Produk', count: products.length },
          { key: 'finishings', label: 'Finishing', count: finishings.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'company' && (
        <div className="settings-grid">
          <section className="card">
            <div className="card-head"><div><h3><Building2 size={17} /> Identitas & Kontak</h3><p>Tampil pada nota PDF, portal pelanggan, dan pesan WhatsApp.</p></div></div>
            <div className="form-grid g-2">
              {COMPANY_FIELDS.map((field) => (
                <Field key={field.key} label={field.label} hint={field.hint} className={field.span ? 'span-2' : ''}>
                  {field.key === 'company_address' ? (
                    <textarea className="input textarea" rows={2} value={settings[field.key] || ''} onChange={(e) => setSettings({ ...settings, [field.key]: e.target.value })} />
                  ) : (
                    <input className="input" type={field.type || 'text'} value={settings[field.key] || ''} onChange={(e) => setSettings({ ...settings, [field.key]: e.target.value })} />
                  )}
                </Field>
              ))}
            </div>
          </section>

          <div className="stack">
            <section className="card">
              <div className="card-head"><div><h3><Wallet size={17} /> Keuangan & Stok</h3><p>Nilai default saat membuat order.</p></div></div>
              <div className="settings-list">
                <div><span>Pajak default</span><b>{settings.tax_percent || 0}%</b></div>
                <div><span>Batas stok menipis</span><b>{settings.low_stock_m || 0} m</b></div>
                <div><span>Mata uang</span><b>IDR (Rupiah)</b></div>
                <div><span>Zona waktu</span><b>Asia/Jakarta (WIB)</b></div>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><div><h3><CreditCard size={17} /> Pembayaran</h3><p>Metode yang tersedia di kasir.</p></div></div>
              <div className="chip-row">
                <Badge tone="teal">Tunai</Badge><Badge tone="indigo">Transfer</Badge><Badge tone="amber">QRIS</Badge>
              </div>
              <p className="muted small">Metode pembayaran dikelola fleksibel pada form pembayaran order.</p>
            </section>
          </div>

          <section className="card span-2">
            <div className="card-head"><div><h3><Settings2 size={17} /> Integrasi WhatsApp</h3><p>Opsional. Tanpa gateway, pesan dikirim manual melalui wa.me.</p></div><Badge tone={settings.wa_gateway_url ? 'green' : 'gray'}>{settings.wa_gateway_url ? 'Gateway aktif' : 'Mode manual'}</Badge></div>
            <div className="form-grid g-2">
              <Field label="URL gateway WhatsApp" hint="Endpoint menerima JSON { target, message }." className="span-2">
                <input className="input" value={settings.wa_gateway_url || ''} onChange={(e) => setSettings({ ...settings, wa_gateway_url: e.target.value })} placeholder="https://gateway.contoh.id/send" />
              </Field>
              <Field label="Token gateway"><input className="input" type="password" value={settings.wa_gateway_token || ''} onChange={(e) => setSettings({ ...settings, wa_gateway_token: e.target.value })} placeholder="Token rahasia" /></Field>
              <Field label="Signature pesan" hint="Ditambahkan di akhir setiap pesan."><input className="input" value={settings.wa_signature || ''} onChange={(e) => setSettings({ ...settings, wa_signature: e.target.value })} placeholder="Reffo Digital Printing" /></Field>
            </div>
          </section>

          {user?.role === 'super_admin' && (
            <section className="card span-2">
              <div className="card-head">
                <div><h3><FileUp size={17} /> Import & Upload Settings</h3><p>Batas ukuran file untuk import order dan lampiran materi desain.</p></div>
                <Badge tone="purple">Super Admin</Badge>
              </div>
              <div className="form-grid g-2">
                <Field label="Maksimal file import Excel/CSV (MB)" hint="Dipakai di modal Import Order dan validasi server.">
                  <input className="input" type="number" min="1" step="1" value={settings.max_import_file_mb || '5'} onChange={(e) => setSettings({ ...settings, max_import_file_mb: e.target.value })} />
                </Field>
                <Field label="Maksimal lampiran materi desain (MB)" hint="Dipakai saat upload materi desain pada order. Maksimum 500 MB.">
                  <input className="input" type="number" min="1" max="500" step="1" value={settings.max_design_file_mb || '50'} onChange={(e) => setSettings({ ...settings, max_design_file_mb: e.target.value })} />
                </Field>
              </div>
              <p className="muted small">Perubahan berlaku setelah tombol Simpan Pengaturan ditekan. Nilai default: import 5 MB, materi desain 50 MB.</p>
            </section>
          )}
        </div>
      )}

      {tab === 'users' && (
        <section className="card">
          <div className="card-head"><div><h3><Users size={17} /> Pengguna & Divisi</h3><p>Kelola akun, role, dan gaji pokok karyawan.</p></div><Button size="sm" icon={<UserPlus size={15} />} onClick={() => openUser()}>Tambah Pengguna</Button></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nama</th><th>Email</th><th>Divisi / Role</th><th>Telepon</th><th>Gaji pokok</th><th>Status</th><th /></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td><div className="customer-row"><Avatar name={user.name} size={34} /><strong>{user.name}</strong></div></td>
                    <td>{user.email}</td>
                    <td><Badge tone={user.role === 'super_admin' ? 'purple' : user.role === 'owner' ? 'amber' : user.role === 'admin' ? 'teal' : user.role === 'desainer' ? 'indigo' : user.role === 'operator_cetak' ? 'blue' : 'green'}>{ROLE_LABEL[user.role]}</Badge></td>
                    <td>{user.phone || '—'}</td>
                    <td className="money">{rp(user.base_salary || 0)}</td>
                    <td><Badge tone={user.active ? 'green' : 'gray'}>{user.active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="row-action"><button className="icon-btn" onClick={() => openUser(user)}><Pencil size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'products' && (
        <section className="card">
          <div className="card-head"><div><h3><Layers size={17} /> Produk & Layanan</h3><p>Daftar produk cetak beserta harga dasar.</p></div><Button size="sm" icon={<Plus size={15} />} onClick={() => openProduct()}>Tambah Produk</Button></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Produk</th><th>Kategori</th><th>Satuan</th><th>Harga jual</th><th>Harga pokok</th><th>Stok</th><th>Status</th><th /></tr></thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td><strong>{product.name}</strong><div className="cell-sub">{product.description || '—'}</div></td>
                    <td><Badge tone={product.category === 'meteran' ? 'blue' : 'gray'}>{product.category}</Badge></td>
                    <td>{product.unit}</td>
                    <td className="money">{rp(product.price)}</td>
                    <td className="money">{rp(product.cost)}</td>
                    <td>{product.stock}</td>
                    <td><Badge tone={product.active ? 'green' : 'gray'}>{product.active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="row-action"><button className="icon-btn" onClick={() => openProduct(product)}><Pencil size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'finishings' && (
        <section className="card">
          <div className="card-head"><div><h3><Wrench size={17} /> Jenis Finishing</h3><p>Ekstra ukuran otomatis ditambahkan ke ukuran kotor operator.</p></div><Button size="sm" icon={<Plus size={15} />} onClick={() => openFinishing()}>Tambah Finishing</Button></div>
          {finishings.length === 0 ? <Empty icon={<Scissors size={30} />} title="Belum ada finishing" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Finishing</th><th>Ekstra kiri/kanan</th><th>Ekstra atas/bawah</th><th>Harga</th><th>Satuan</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {finishings.map((finishing) => (
                    <tr key={finishing.id}>
                      <td><strong>{finishing.name}</strong><div className="cell-sub">{finishing.description || '—'}</div></td>
                      <td>{finishing.extra_left_cm} / {finishing.extra_right_cm} cm</td>
                      <td>{finishing.extra_top_cm} / {finishing.extra_bottom_cm} cm</td>
                      <td className="money">{rp(finishing.price)}</td>
                      <td>{finishing.price_unit}</td>
                      <td><Badge tone={finishing.active ? 'green' : 'gray'}>{finishing.active ? 'Aktif' : 'Nonaktif'}</Badge></td>
                      <td className="row-action"><button className="icon-btn" onClick={() => openFinishing(finishing)}><Pencil size={16} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <Modal open={userModal.open} onClose={() => setUserModal({ open: false })} title={userModal.id ? 'Edit Pengguna' : 'Pengguna Baru'} subtitle="Akses mengikuti role yang dipilih."
        footer={<><Button variant="secondary" onClick={() => setUserModal({ open: false })}>Batal</Button><Button loading={saving} onClick={saveUser}>Simpan Pengguna</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama lengkap" required><input className="input" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} /></Field>
            <Field label="Email" required><input className="input" type="email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></Field>
            <Field label={userModal.id ? 'Password baru (opsional)' : 'Password'} required={!userModal.id}><input className="input" type="password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} placeholder="Minimal 6 karakter" /></Field>
            <Field label="Divisi / Role" required>
              <select className="input" value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value as Role })}>
                {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
              </select>
            </Field>
            <Field label="Telepon"><input className="input" value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} /></Field>
            <Field label="Gaji pokok"><input className="input" type="number" value={userForm.base_salary} onChange={(e) => setUserForm({ ...userForm, base_salary: e.target.value })} /></Field>
          </div>
          <label className="checkbox-row"><input type="checkbox" checked={userForm.active} onChange={(e) => setUserForm({ ...userForm, active: e.target.checked })} /><span>Akun aktif dan dapat login</span></label>
        </div>
      </Modal>

      <Modal open={productModal.open} onClose={() => setProductModal({ open: false })} title={productModal.id ? 'Edit Produk' : 'Produk Baru'}
        footer={<><Button variant="secondary" onClick={() => setProductModal({ open: false })}>Batal</Button><Button loading={saving} onClick={saveProduct}>Simpan Produk</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama produk" required className="span-2"><input className="input" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></Field>
            <Field label="Kategori"><select className="input" value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value, unit: e.target.value === 'satuan' ? 'pcs' : 'm2' })}><option value="meteran">Meteran (m²)</option><option value="satuan">Satuan (pcs)</option></select></Field>
            <Field label="Satuan"><input className="input" value={productForm.unit} onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })} /></Field>
            <Field label="Harga jual"><input className="input" type="number" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} /></Field>
            <Field label="Harga pokok"><input className="input" type="number" value={productForm.cost} onChange={(e) => setProductForm({ ...productForm, cost: e.target.value })} /></Field>
            <Field label="Stok"><input className="input" type="number" value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} /></Field>
            <Field label="Stok minimum"><input className="input" type="number" value={productForm.min_stock} onChange={(e) => setProductForm({ ...productForm, min_stock: e.target.value })} /></Field>
          </div>
          <Field label="Deskripsi"><textarea className="input textarea" rows={2} value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></Field>
          <label className="checkbox-row"><input type="checkbox" checked={productForm.active} onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })} /><span>Produk aktif</span></label>
        </div>
      </Modal>

      <Modal open={finishingModal.open} onClose={() => setFinishingModal({ open: false })} title={finishingModal.id ? 'Edit Finishing' : 'Finishing Baru'}
        footer={<><Button variant="secondary" onClick={() => setFinishingModal({ open: false })}>Batal</Button><Button loading={saving} onClick={saveFinishing}>Simpan Finishing</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama finishing" required className="span-2"><input className="input" value={finishingForm.name} onChange={(e) => setFinishingForm({ ...finishingForm, name: e.target.value })} placeholder="Mata ayam, selongsong, dll." /></Field>
            <Field label="Ekstra kiri (cm)"><input className="input" type="number" value={finishingForm.extra_left_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_left_cm: e.target.value })} /></Field>
            <Field label="Ekstra kanan (cm)"><input className="input" type="number" value={finishingForm.extra_right_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_right_cm: e.target.value })} /></Field>
            <Field label="Ekstra atas (cm)"><input className="input" type="number" value={finishingForm.extra_top_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_top_cm: e.target.value })} /></Field>
            <Field label="Ekstra bawah (cm)"><input className="input" type="number" value={finishingForm.extra_bottom_cm} onChange={(e) => setFinishingForm({ ...finishingForm, extra_bottom_cm: e.target.value })} /></Field>
            <Field label="Harga"><input className="input" type="number" value={finishingForm.price} onChange={(e) => setFinishingForm({ ...finishingForm, price: e.target.value })} /></Field>
            <Field label="Satuan harga"><select className="input" value={finishingForm.price_unit} onChange={(e) => setFinishingForm({ ...finishingForm, price_unit: e.target.value })}><option value="m2">per m²</option><option value="pcs">per pcs</option></select></Field>
          </div>
          <Field label="Deskripsi"><textarea className="input textarea" rows={2} value={finishingForm.description} onChange={(e) => setFinishingForm({ ...finishingForm, description: e.target.value })} /></Field>
          <label className="checkbox-row"><input type="checkbox" checked={finishingForm.active} onChange={(e) => setFinishingForm({ ...finishingForm, active: e.target.checked })} /><span>Finishing aktif</span></label>
        </div>
      </Modal>

      <div className="settings-note"><ShieldCheck size={15} /> Pengaturan ini hanya dapat diubah oleh Super Admin. Perubahan role langsung memengaruhi menu dan akses pengguna.</div>
    </div>
  );
}
