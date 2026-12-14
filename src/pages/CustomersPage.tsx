import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, ExternalLink, MessageCircle, Pencil, Plus, RefreshCw, UserPlus, Users, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Customer } from '../lib/types';
import { fmtDate, relativeTime, rp } from '../lib/format';
import {
  Avatar, Button, CopyButton, Empty, Field, Modal, PageHeader, ErrorState, PageLoader, SearchBox,
} from '../components/ui';

interface CustomerOrder {
  id: number; no_nota: string; status: string; payment_status: string;
  total: number; paid: number; created_at: string; deadline?: string;
}

const emptyForm = { name: '', phone: '', company: '', email: '', address: '', category: 'umum', notes: '' };

export default function CustomersPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<{ customer: Customer; orders: CustomerOrder[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<Customer | null>(null);
  const [rotating, setRotating] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const data = await api<{ customers: Customer[] }>(`/api/customers?q=${encodeURIComponent(search)}`);
      setCustomers(data.customers);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat pelanggan', (error as Error).message);
    } finally { setLoading(false); }
  }, [search, toast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const openCreate = () => { setEditing(null); setForm({ ...emptyForm }); setModalOpen(true); };
  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      name: customer.name, phone: customer.phone, company: customer.company || '', email: customer.email || '',
      address: customer.address || '', category: customer.category, notes: customer.notes || '',
    });
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.phone.trim()) return toast.warning('Data belum lengkap', 'Nama dan nomor WhatsApp wajib diisi.');
    setSaving(true);
    try {
      if (editing) {
        await api(`/api/customers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast.success('Pelanggan diperbarui', form.name);
      } else {
        await api('/api/customers', { method: 'POST', body: JSON.stringify(form) });
        toast.success('Pelanggan ditambahkan', form.name);
      }
      setModalOpen(false);
      load();
    } catch (error) {
      toast.error('Gagal menyimpan', (error as Error).message);
    } finally { setSaving(false); }
  };

  const openDetail = async (customer: Customer) => {
    setDetailLoading(true);
    setDetail({ customer, orders: [] });
    try {
      const data = await api<{ customer: Customer; orders: CustomerOrder[] }>(`/api/customers/${customer.id}`);
      setDetail(data);
    } catch (error) {
      toast.error('Gagal memuat detail', (error as Error).message);
      setDetail(null);
    } finally { setDetailLoading(false); }
  };

  const confirmRotate = async () => {
    if (!rotateTarget) return;
    setRotating(true);
    try {
      const data = await api<{ access_token: string }>(`/api/customers/${rotateTarget.id}/rotate-token`, { method: 'POST' });
      toast.success('Link diperbarui', 'Bagikan link baru ke pelanggan.');
      setCustomers((prev) => prev.map((c) => c.id === rotateTarget.id ? { ...c, access_token: data.access_token } : c));
      if (detail && detail.customer.id === rotateTarget.id) {
        setDetail({ ...detail, customer: { ...detail.customer, access_token: data.access_token } });
      }
      setRotateTarget(null);
    } catch (error) {
      toast.error('Gagal membuat ulang link', (error as Error).message);
    } finally { setRotating(false); }
  };

  const selfUrl = (token: string) => `${window.location.origin}/self/c/${token}`;

  const openCrmChat = async (customer: Customer) => {
    try {
      const res = await api<{ chat: { id: number } }>('/api/wa/chats/start', {
        method: 'POST',
        body: JSON.stringify({ customer_id: customer.id }),
      });
      navigate(`/whatsapp?chat=${res.chat.id}`);
    } catch (error) {
      toast.error('Gagal membuka chat WhatsApp', (error as Error).message);
    }
  };

  if (loading) return <PageLoader label="Memuat pelanggan..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Database Pelanggan"
        title="Pelanggan"
        subtitle="Data kontak, kategori, piutang, dan portal self-service pelanggan."
        actions={<Button icon={<UserPlus size={16} />} onClick={openCreate}>Tambah Pelanggan</Button>}
      />

      <div className="mini-stats">
        <div className="mini-stat"><span><Users size={16} /> Total pelanggan</span><strong>{customers.length}</strong></div>
        <div className="mini-stat"><span><Building2 size={16} /> Perusahaan</span><strong>{customers.filter((c) => c.company).length}</strong></div>
        <div className="mini-stat"><span><Wallet size={16} /> Total piutang</span><strong>{rp(customers.reduce((sum, c) => sum + Number(c.outstanding || 0), 0))}</strong></div>
        <div className="mini-stat"><span><RefreshCw size={16} /> Reseller</span><strong>{customers.filter((c) => c.category === 'reseller').length}</strong></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <SearchBox value={search} onChange={setSearch} placeholder="Cari nama, perusahaan, telepon, kode..." />
          <Button variant="secondary" size="sm" icon={<Plus size={15} />} onClick={openCreate}>Pelanggan Baru</Button>
        </div>
        {customers.length === 0 ? (
          <Empty icon={<Users size={30} />} title="Belum ada pelanggan" message="Tambahkan pelanggan pertama untuk membuat order."
            action={<Button icon={<UserPlus size={15} />} onClick={openCreate}>Tambah Pelanggan</Button>} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Pelanggan</th><th>Kontak</th><th>Kategori</th><th>Order</th><th>Piutang</th><th>Order terakhir</th><th /></tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id} className="clickable" onClick={() => openDetail(customer)}>
                    <td>
                      <div className="customer-row">
                        <Avatar name={customer.company || customer.name} size={38} />
                        <div>
                          <strong>{customer.company || customer.name}</strong>
                          <span>{customer.name} • {customer.code}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="stack-tight">
                        <span>{customer.phone}</span>
                        <small>{customer.email || 'Tanpa email'}</small>
                      </div>
                    </td>
                    <td><span className={`badge badge-${customer.category === 'prioritas' ? 'amber' : customer.category === 'reseller' ? 'indigo' : customer.category === 'pegawai' ? 'teal' : 'gray'}`}>{customer.category}</span></td>
                    <td><b>{customer.order_count || 0}</b></td>
                    <td className={Number(customer.outstanding) > 0 ? 'text-danger' : ''}>{Number(customer.outstanding) > 0 ? rp(customer.outstanding) : '—'}</td>
                    <td className="muted-cell">{customer.last_order ? relativeTime(customer.last_order) : '—'}</td>
                    <td className="row-action" onClick={(e) => e.stopPropagation()}>
                      <button className="icon-btn" title="Chat WhatsApp CRM" onClick={() => openCrmChat(customer)}><MessageCircle size={16} /></button>
                      <button className="icon-btn" title="Edit" onClick={() => openEdit(customer)}><Pencil size={16} /></button>
                      <a className="icon-btn" title="Buka portal" href={selfUrl(customer.access_token)} target="_blank" rel="noreferrer"><ExternalLink size={16} /></a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Pelanggan' : 'Pelanggan Baru'}
        subtitle={editing ? editing.code : 'Data pelanggan untuk nota dan portal self-service.'}
        footer={<><Button variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button><Button loading={saving} onClick={save}>{editing ? 'Simpan Perubahan' : 'Simpan Pelanggan'}</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama pelanggan" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="No. WhatsApp" required><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="08xxxxxxxxxx" /></Field>
            <Field label="Perusahaan / instansi"><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Kategori">
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="umum">Umum</option><option value="reseller">Reseller</option>
                <option value="prioritas">Prioritas</option><option value="pegawai">Pegawai</option>
              </select>
            </Field>
          </div>
          <Field label="Alamat"><textarea className="input textarea" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <Field label="Catatan internal"><textarea className="input textarea" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? (detail.customer.company || detail.customer.name) : 'Pelanggan'}
        subtitle={detail ? `${detail.customer.code} • ${detail.customer.phone}` : ''}
        size="lg"
        footer={<><Button variant="secondary" onClick={() => setDetail(null)}>Tutup</Button>{detail && <Button icon={<Pencil size={15} />} onClick={() => { openEdit(detail.customer); setDetail(null); }}>Edit Data</Button>}</>}
      >
        {detail && (
          <div className="stack">
            <div className="customer-detail-head">
              <Avatar name={detail.customer.name} size={52} />
              <div>
                <strong>{detail.customer.name}</strong>
                <span>{detail.customer.email || 'Tanpa email'} • {detail.customer.category}</span>
                {detail.customer.address && <span>{detail.customer.address}</span>}
              </div>
              <div className="customer-detail-actions">
                <Button variant="soft" size="sm" icon={<MessageCircle size={14} />} onClick={() => openCrmChat(detail.customer)}>Chat WA</Button>
                <CopyButton value={selfUrl(detail.customer.access_token)} label="Link portal" />
                <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={() => setRotateTarget(detail.customer)}>Reset link</Button>
              </div>
            </div>
            <div className="link-box">
              <div><span>Portal self-service pelanggan</span><code>{selfUrl(detail.customer.access_token)}</code></div>
              <div className="link-actions">
                <CopyButton value={selfUrl(detail.customer.access_token)} label="Copy" />
                <a className="btn btn-ghost btn-sm" href={selfUrl(detail.customer.access_token)} target="_blank" rel="noreferrer"><ExternalLink size={14} /><span>Buka</span></a>
              </div>
            </div>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead><tr><th>Nota</th><th>Status</th><th>Total</th><th>Tanggal</th><th /></tr></thead>
                <tbody>
                  {detailLoading && <tr><td colSpan={5} className="center">Memuat...</td></tr>}
                  {!detailLoading && detail.orders.length === 0 && <tr><td colSpan={5} className="center muted">Belum ada order.</td></tr>}
                  {detail.orders.map((order) => (
                    <tr key={order.id} className="clickable" onClick={() => navigate(`/orders/${order.id}`)}>
                      <td><strong>{order.no_nota}</strong></td>
                      <td><span className={`badge badge-${order.status === 'selesai' ? 'green' : order.status === 'dibatalkan' ? 'red' : 'blue'}`}>{order.status}</span></td>
                      <td className="money">{rp(order.total)}</td>
                      <td>{fmtDate(order.created_at)}</td>
                      <td><ExternalLink size={15} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!rotateTarget}
        onClose={() => setRotateTarget(null)}
        title="Reset Link Portal Pelanggan?"
        subtitle={rotateTarget ? (rotateTarget.company || rotateTarget.name) : ''}
        size="sm"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setRotateTarget(null)}>Batal</Button>
            <Button variant="danger" loading={rotating} icon={<RefreshCw size={14} />} onClick={confirmRotate}>
              Buat Link Baru
            </Button>
          </>
        )}
      >
        <p className="muted">Link akses pelanggan yang lama tidak akan berlaku lagi setelah direset. Pastikan Anda membagikan link yang baru ke pelanggan.</p>
      </Modal>
    </div>
  );
}
