import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, BadgeCheck, Banknote, CalendarDays, Camera, CheckCircle2, Clock, Copy, Download,
  ExternalLink, FileCheck2, FileImage, Info, Layers, MessageCircle, PackageCheck, Palette, Pencil, PencilRuler,
  Plus, Printer, QrCode, ReceiptText, RotateCcw, Ruler, Scissors, Send, ShieldCheck, ShoppingBag, Trash2, Truck, Upload, User, XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Finishing, Order, OrderItem, Product, WaTemplate } from '../lib/types';
import {
  finishExtra, fmtDate, fmtDateTime, grossSize, itemSize, rp,
} from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Avatar, Badge, Button, CopyButton, DesignStatusBadge, Empty, Field, ItemStatusBadge, Modal,
  OrderStatusBadge, PageLoader, PaymentBadge, Stepper, Thumb,
} from '../components/ui';
import Barcode128 from '../components/Barcode128';

type UploadMode = 'preview' | 'ready' | null;

interface EditItemDraft {
  id?: number;
  product_id: number;
  name: string;
  finishing_id: number | '';
  width_m: string;
  height_m: string;
  qty: string;
  unit_price: string;
  notes: string;
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [upload, setUpload] = useState<{ mode: UploadMode; item: OrderItem | null }>({ mode: null, item: null });
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payment, setPayment] = useState({ amount: '', method: 'Transfer', date: new Date().toISOString().slice(0, 10), note: '' });
  const [proof, setProof] = useState<File | null>(null);
  const [paying, setPaying] = useState(false);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [pickup, setPickup] = useState({ pickup_name: '', pickup_phone: '', note: '' });
  const [pickupPhoto, setPickupPhoto] = useState<File | null>(null);
  const [savingPickup, setSavingPickup] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waTemplate, setWaTemplate] = useState('nota');
  const [waStyle, setWaStyle] = useState<'formal' | 'santai'>('formal');
  const [waTemplateId, setWaTemplateId] = useState('');
  const [waTemplates, setWaTemplates] = useState<WaTemplate[]>([]);
  const [waMessage, setWaMessage] = useState<{ id: number; wa_url: string; message: string } | null>(null);
  const [waLoading, setWaLoading] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveName, setApproveName] = useState('');
  const [reviseOpen, setReviseOpen] = useState(false);
  const [reviseNote, setReviseNote] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelRefund, setCancelRefund] = useState(false);
  const [voidTarget, setVoidTarget] = useState<{ id: number; amount: number; method: string } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [catalogFinishings, setCatalogFinishings] = useState<Finishing[]>([]);
  const [editForm, setEditForm] = useState({
    priority: 'normal',
    deadline: '',
    due_date: '',
    discount: '0',
    tax_percent: '0',
    design_brief: '',
    notes: '',
  });
  const [editItems, setEditItems] = useState<EditItemDraft[]>([]);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const data = await api<{ order: Order }>(`/api/orders/${id}`);
      setOrder(data.order);
      setApproveName((prev) => prev || data.order.customer_name || '');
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
  useRealtime((event) => { if (!event.orderId || Number(event.orderId) === Number(id)) load(); }, [load, id]);

  if (loading) return <PageLoader label="Memuat detail order..." />;
  if (!order) {
    return (
      <div className="card">
        <Empty
          icon={<AlertTriangle size={28} />}
          title="Order tidak dapat dibuka"
          message={loadError || 'Data order tidak ditemukan atau Anda tidak memiliki akses.'}
          action={(
            <div className="row-gap">
              <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => navigate('/orders')}>
                Daftar Order
              </Button>
              <Button onClick={() => { setLoading(true); load(); }}>Coba Lagi</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const role = user?.role || '';
  const canAdmin = ['admin', 'super_admin'].includes(role);
  const canFinance = ['admin', 'owner', 'super_admin'].includes(role);
  const canDesign = ['desainer', 'admin', 'super_admin'].includes(role);
  const canApprove = ['admin', 'super_admin', 'owner'].includes(role);
  const canWa = ['admin', 'super_admin', 'owner'].includes(role);
  const canSeeDesignPanel = canDesign || canApprove;
  const canSeePreview = canSeeDesignPanel || role === 'finishing' || role === 'operator_cetak';
  const locked = ['antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status);
  const preProduction = ['baru', 'desain', 'menunggu_acc', 'revisi', 'siap_cetak'].includes(order.status);
  const designWaiting = ['menunggu_acc', 'revisi'].includes(order.design_status);

  const action = async (key: string, fn: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(key);
    try {
      await fn();
      toast.success(success);
      await load();
      return true;
    } catch (error) {
      toast.error('Aksi gagal', (error as Error).message);
      return false;
    } finally { setBusy(''); }
  };

  const submitUpload = async () => {
    if (!upload.item || !uploadFile) return toast.warning('File belum dipilih');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('item_id', String(upload.item.id));
      if (upload.mode === 'preview' && uploadNote) form.append('note', uploadNote);
      const endpoint = upload.mode === 'preview'
        ? `/api/orders/${order.id}/design/preview`
        : `/api/orders/${order.id}/design/ready`;
      const data = await api<{ order: Order }>(endpoint, { method: 'POST', body: form });
      setOrder(data.order);
      setUpload({ mode: null, item: null }); setUploadFile(null); setUploadNote('');
      toast.success(upload.mode === 'preview' ? 'Preview diunggah' : 'File cetak siap', upload.mode === 'preview' ? 'Link ACC pelanggan siap dikirim.' : 'Order masuk antrean operator.');
    } catch (error) {
      toast.error('Gagal mengunggah', (error as Error).message);
    } finally { setUploading(false); }
  };

  const submitPayment = async () => {
    if (!Number(payment.amount)) return toast.warning('Nominal belum diisi');
    setPaying(true);
    try {
      const form = new FormData();
      form.append('amount', payment.amount);
      form.append('method', payment.method);
      form.append('date', payment.date);
      if (payment.note) form.append('note', payment.note);
      if (proof) form.append('proof', proof);
      const data = await api<{ order: Order }>(`/api/orders/${order.id}/payments`, { method: 'POST', body: form });
      setOrder(data.order);
      setPaymentOpen(false);
      setPayment({ amount: '', method: 'Transfer', date: new Date().toISOString().slice(0, 10), note: '' });
      setProof(null);
      toast.success('Pembayaran dicatat', 'Status tagihan diperbarui.');
    } catch (error) {
      toast.error('Gagal mencatat pembayaran', (error as Error).message);
    } finally { setPaying(false); }
  };

  const submitPickup = async () => {
    if (!pickup.pickup_name.trim()) return toast.warning('Nama pengambil wajib diisi');
    if (!pickupPhoto) return toast.warning('Foto bukti wajib diunggah');
    setSavingPickup(true);
    try {
      const form = new FormData();
      form.append('pickup_name', pickup.pickup_name);
      form.append('pickup_phone', pickup.pickup_phone);
      form.append('note', pickup.note);
      form.append('photo', pickupPhoto);
      const data = await api<{ order: Order }>(`/api/orders/${order.id}/pickup`, { method: 'POST', body: form });
      setOrder(data.order);
      setPickupOpen(false);
      toast.success('Serah terima selesai', 'Order selesai, notifikasi WhatsApp dibuat.');
    } catch (error) {
      toast.error('Gagal menyimpan serah terima', (error as Error).message);
    } finally { setSavingPickup(false); }
  };

  const sendWaRequest = async (template: string, source = 'order', sendPdf = template === 'nota' || template === 'completed') => {
    setWaLoading(true);
    try {
      const data = await api<{ sent: boolean; error?: string; message: { id: number; wa_url: string; message: string } }>(
        `/api/orders/${order.id}/send-wa`,
        {
          method: 'POST',
          body: JSON.stringify({
            template,
            source,
            deliver: true,
            send_pdf: sendPdf,
            style: waStyle,
            template_id: waTemplateId ? Number(waTemplateId) : null,
          }),
        },
      );
      if (data.sent) {
        toast.success('WhatsApp terkirim otomatis', `${order.customer_name} (${order.customer_phone})`);
        setWaOpen(false);
        setWaMessage(null);
      } else {
        setWaTemplate(template);
        setWaMessage(data.message);
        setWaOpen(true);
        toast.warning('WhatsApp belum terhubung', data.error || 'Kirim manual lewat wa.me atau scan QR di WhatsApp Center.');
      }
    } catch (error) {
      toast.error('Gagal mengirim WhatsApp', (error as Error).message);
    } finally { setWaLoading(false); }
  };

  const generateWa = () => sendWaRequest(waTemplate, 'order', waTemplate === 'nota' || waTemplate === 'completed');

  const openWa = () => {
    setWaOpen(true);
    setWaMessage(null);
    setWaTemplateId('');
    setWaTemplate(order.design_status === 'menunggu_acc' ? 'preview_acc' : order.payment_status !== 'lunas' ? 'tagihan' : 'nota');
    api<{ templates: WaTemplate[]; default_style: 'formal' | 'santai' }>('/api/wa/templates')
      .then((res) => {
        setWaTemplates(res.templates || []);
        setWaStyle(res.default_style === 'santai' ? 'santai' : 'formal');
      })
      .catch(() => { /* desainer / tanpa akses template */ });
  };

  const openCrmChat = async () => {
    try {
      const res = await api<{ chat: { id: number } }>('/api/wa/chats/start', {
        method: 'POST',
        body: JSON.stringify({ customer_id: order.customer_id, phone: order.customer_phone, name: order.customer_name }),
      });
      navigate(`/whatsapp?chat=${res.chat.id}`);
    } catch (error) {
      toast.error('Gagal membuka chat CRM', (error as Error).message);
    }
  };

  const openEditModal = async () => {
    setEditForm({
      priority: order.priority || 'normal',
      deadline: order.deadline ? String(order.deadline).slice(0, 10) : '',
      due_date: order.due_date ? String(order.due_date).slice(0, 10) : '',
      discount: String(order.discount || 0),
      tax_percent: String(order.tax_percent || 0),
      design_brief: order.design_brief || '',
      notes: order.notes || '',
    });
    setEditItems(order.items.map((it) => ({
      id: it.id,
      product_id: Number(it.product_id),
      name: it.name,
      finishing_id: it.finishing_id ? Number(it.finishing_id) : '',
      width_m: String(it.width_m || 1),
      height_m: String(it.height_m || 1),
      qty: String(it.qty || 1),
      unit_price: String(it.unit_price || 0),
      notes: it.notes || '',
    })));
    setEditOpen(true);
    try {
      const [pRes, fRes] = await Promise.all([
        api<{ products: Product[] }>('/api/products?active=1'),
        api<{ finishings: Finishing[] }>('/api/finishings?active=1'),
      ]);
      setCatalogProducts(pRes.products);
      setCatalogFinishings(fRes.finishings);
    } catch { /* silent */ }
  };

  const calcEditItemSubtotal = (draft: EditItemDraft) => {
    const product = catalogProducts.find((p) => Number(p.id) === Number(draft.product_id));
    const finishing = draft.finishing_id ? catalogFinishings.find((f) => Number(f.id) === Number(draft.finishing_id)) : null;
    const isMeteran = product ? product.category === 'meteran' : Number(draft.width_m) > 0 && Number(draft.height_m) > 0;
    const w = Math.max(0, Number(draft.width_m || 0));
    const h = Math.max(0, Number(draft.height_m || 0));
    const q = Math.max(1, Math.floor(Number(draft.qty || 1)));
    const price = Math.max(0, Number(draft.unit_price || 0));
    const base = isMeteran ? w * h * q * price : q * price;
    const fin = finishing ? (finishing.price_unit === 'm2' ? w * h * q * Number(finishing.price) : q * Number(finishing.price)) : 0;
    return Math.round(base + fin);
  };

  const editSubtotal = editItems.reduce((sum, it) => sum + calcEditItemSubtotal(it), 0);
  const editDiscount = Math.max(0, Math.min(editSubtotal, Number(editForm.discount || 0)));
  const editTax = Math.round(((editSubtotal - editDiscount) * Math.max(0, Number(editForm.tax_percent || 0))) / 100);
  const editTotal = Math.max(0, editSubtotal - editDiscount + editTax);

  const submitEdit = async () => {
    if (!editItems.length) return toast.warning('Minimal satu item order harus ada');
    setEditSaving(true);
    try {
      const data = await api<{ order: Order }>(`/api/orders/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          priority: editForm.priority,
          deadline: editForm.deadline || null,
          due_date: editForm.due_date || null,
          discount: Number(editForm.discount || 0),
          tax_percent: Number(editForm.tax_percent || 0),
          design_brief: editForm.design_brief,
          notes: editForm.notes,
          items: editItems.map((it) => ({
            id: it.id,
            product_id: Number(it.product_id),
            name: it.name,
            finishing_id: it.finishing_id ? Number(it.finishing_id) : null,
            width_m: Number(it.width_m || 0),
            height_m: Number(it.height_m || 0),
            qty: Math.max(1, Math.floor(Number(it.qty || 1))),
            unit_price: Math.max(0, Number(it.unit_price || 0)),
            notes: it.notes || null,
          })),
        }),
      });
      setOrder(data.order);
      setEditOpen(false);
      toast.success('Order diperbarui', order.no_nota);
    } catch (error) {
      toast.error('Gagal memperbarui order', (error as Error).message);
    } finally { setEditSaving(false); }
  };

  const submitVoidPayment = async () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) return toast.warning('Alasan void pembayaran wajib diisi');
    await action('voidPay', async () => {
      const res = await api<{ order: Order }>(`/api/orders/${order.id}/payments/${voidTarget.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      setOrder(res.order);
      setVoidTarget(null);
      setVoidReason('');
    }, 'Pembayaran di-void');
  };

  const approveDesign = () => action('approve', () => api(`/api/orders/${order.id}/design/approve`, { method: 'POST', body: JSON.stringify({ name: approveName.trim() || order.customer_name || 'Admin' }) }), 'Desain disetujui');
  const reviseDesign = () => action('revise', () => api(`/api/orders/${order.id}/design/revise`, { method: 'POST', body: JSON.stringify({ note: reviseNote }) }), 'Revisi dikirim ke desainer');
  const cancelOrder = () => action('cancel', () => api(`/api/orders/${order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: cancelReason, refund_dp: cancelRefund }) }), 'Order dibatalkan');

  const latestStage = order.timeline[order.timeline.length - 1];
  const isFinishingRole = role === 'finishing';
  const isOperatorRole = role === 'operator_cetak';
  const orderPreviewUrl = order.preview_active?.file_url || order.items.find((i) => i.preview_url)?.preview_url || null;
  const approvedTimeLabel = order.approved_at
    ? fmtDateTime(order.approved_at)
    : order.preview_active?.created_at
      ? `${fmtDateTime(order.preview_active.created_at)} (Preview)`
      : 'Belum tercatat';
  const orderPreviewNote = [order.preview_active?.note, order.notes].filter(Boolean).join(' • ') || 'Tidak ada catatan';

  const customerProfileCard = (
    <section className="card">
      <div className="card-head"><div><h3><User size={17} /> Pelanggan</h3><p>Informasi kontak &amp; order.</p></div></div>
      <div className="customer-profile">
        <Avatar name={order.customer_name} size={44} />
        <div><strong>{order.customer_name}</strong><span>{order.customer_company || 'Pelanggan umum'}</span><span>{order.customer_phone}</span></div>
        <span className={`badge badge-${order.customer_category === 'prioritas' ? 'amber' : order.customer_category === 'reseller' ? 'indigo' : 'gray'}`}>{order.customer_category || 'umum'}</span>
      </div>
      {order.customer_address && <p className="address">{order.customer_address}</p>}
      <div className="card-actions">
        {canWa ? (
          <Button size="sm" variant="secondary" icon={<MessageCircle size={14} />} onClick={openCrmChat}>Chat WA CRM</Button>
        ) : (
          <a className="btn btn-secondary btn-sm" href={`https://wa.me/${String(order.customer_phone).replace(/^0/, '62').replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Chat WA</a>
        )}
        {order.links?.self && (
          <a className="btn btn-ghost btn-sm" href={order.links.self} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Buka portal</a>
        )}
      </div>

      {isFinishingRole ? (
        <div className="order-meta-list">
          <div><span>Prioritas</span><b className={order.priority === 'express' ? 'text-danger' : ''}>{order.priority}</b></div>
          <div><span>Waktu ACC desain</span><b>{approvedTimeLabel}</b></div>
          <div><span>Deadline produksi</span><b>{order.deadline ? fmtDate(order.deadline) : 'Tanpa deadline'}</b></div>
          {latestStage && <div><span>Aktivitas terakhir</span><b>{latestStage.title}</b></div>}
        </div>
      ) : (preProduction || order.status === 'siap_diambil') && (
        <div className="order-action-block">
          <div className="card-head"><div><h3><ShieldCheck size={17} /> Aksi Order</h3><p>Kontrol khusus admin.</p></div></div>
          <div className="stack-sm">
            {canAdmin && order.status === 'siap_diambil' && <Button icon={<Truck size={15} />} onClick={() => { setPickup({ pickup_name: order.customer_name, pickup_phone: order.customer_phone, note: '' }); setPickupOpen(true); }}>Serah Terima & Selesai</Button>}
            {canAdmin && preProduction && <Button variant="secondary" icon={<Pencil size={15} />} onClick={openEditModal}>Edit Detail & Item</Button>}
            {canAdmin && preProduction && <Button variant="danger" icon={<XCircle size={15} />} onClick={() => { setCancelReason(''); setCancelRefund(Number(order.paid) > 0); setCancelOpen(true); }}>Batalkan Order</Button>}
            {!canAdmin && <p className="muted small">Aksi administrasi hanya tersedia untuk admin.</p>}
          </div>
          <div className="order-meta-list">
            <div><span>Prioritas</span><b className={order.priority === 'express' ? 'text-danger' : ''}>{order.priority}</b></div>
            <div><span>Deadline produksi</span><b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></div>
            <div><span>Jatuh tempo</span><b>{order.due_date ? fmtDate(order.due_date) : '—'}</b></div>
            {latestStage && <div><span>Aktivitas terakhir</span><b>{latestStage.title}</b></div>}
          </div>
        </div>
      )}
    </section>
  );

  const previewOrderCard = canSeePreview ? (
    <section className="card">
      <div className="card-head">
        <div><h3><FileImage size={17} /> Preview Order</h3><p>Satu preview mewakili seluruh order.</p></div>
        {order.preview_active && <span className="badge badge-teal">v{order.preview_active.version}</span>}
      </div>
      {isFinishingRole || isOperatorRole ? (
        <div className="finishing-order-preview">
          {orderPreviewUrl ? (
            <a href={orderPreviewUrl} target="_blank" rel="noreferrer" className="finishing-order-preview-link" title="Buka gambar ukuran penuh">
              <img src={orderPreviewUrl} alt="Preview order" className="finishing-order-preview-img" />
            </a>
          ) : (
            <div className="finishing-card-preview-empty">
              <FileImage size={26} />
              <span>Belum ada preview order</span>
            </div>
          )}
          <div className="finishing-preview-meta">
            <div>
              <span>Waktu ACC Desain</span>
              <strong>{approvedTimeLabel}</strong>
            </div>
            <div>
              <span>Waktu Deadline</span>
              <strong className={order.priority === 'express' ? 'text-danger' : ''}>
                {order.deadline ? fmtDate(order.deadline) : 'Tanpa deadline'}
              </strong>
            </div>
            <div className="finishing-preview-note">
              <span>Catatan</span>
              <strong>{orderPreviewNote}</strong>
            </div>
          </div>
          {(order.previews || []).length > 1 && (
            <div className="preview-history">
              {(order.previews || []).map((rev) => (
                <a key={rev.id} href={rev.file_url} target="_blank" rel="noreferrer" className={`preview-history-item ${Number(rev.is_active) === 1 ? 'active' : ''}`} title={`Versi ${rev.version}`}>
                  <img src={rev.file_url} alt={`Preview v${rev.version}`} />
                  <span>v{rev.version}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      ) : order.preview_active ? (
        <div className="order-preview">
          <a href={order.preview_active.file_url} target="_blank" rel="noreferrer"><img src={order.preview_active.file_url} alt="Preview order" /></a>
          <div>
            <strong>Preview aktif v{order.preview_active.version}</strong>
            <span className="muted small">{fmtDateTime(order.preview_active.created_at)}</span>
            {order.preview_active.note && <p>{order.preview_active.note}</p>}
            {(order.previews || []).length > 1 && (
              <div className="preview-history">
                {(order.previews || []).map((rev) => (
                  <a key={rev.id} href={rev.file_url} target="_blank" rel="noreferrer" className={`preview-history-item ${Number(rev.is_active) === 1 ? 'active' : ''}`} title={`Versi ${rev.version}`}>
                    <img src={rev.file_url} alt={`Preview v${rev.version}`} />
                    <span>v{rev.version}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="muted">Belum ada preview order.</p>
      )}
    </section>
  ) : null;

  return (
    <div className="stack-lg">
      <div className="detail-head">
        <button className="back-btn" onClick={() => navigate(-1)}><ArrowLeft size={17} /> Kembali</button>
        <div className="detail-title">
          <div className="detail-title-main">
            <h1>{order.no_nota}</h1>
            {order.priority === 'express' && <Badge tone="orange">Express</Badge>}
            <OrderStatusBadge status={order.status} />
            {canFinance && order.payment_status && <PaymentBadge status={order.payment_status} />}
          </div>
          <p>{order.customer_name} {order.customer_company ? `• ${order.customer_company}` : ''} • dibuat {fmtDateTime(order.created_at)} oleh {order.creator_name || 'Admin'}</p>
        </div>
        <div className="detail-actions">
          {isFinishingRole && ['antrean_finishing', 'proses_finishing'].includes(order.status) && (
            <Button variant="primary" size="sm" icon={<PackageCheck size={15} />} onClick={() => navigate('/finishing')}>Finishing &amp; Packing</Button>
          )}
          {isOperatorRole && ['siap_cetak', 'antrean_cetak', 'proses_cetak'].includes(order.status) && (
            <Button variant="primary" size="sm" icon={<Printer size={15} />} onClick={() => navigate(`/operator/orders/${order.id}`)}>Unduh TIF / Proses</Button>
          )}
          {canAdmin && preProduction && <Button variant="secondary" size="sm" icon={<Pencil size={15} />} onClick={openEditModal}>Edit Order</Button>}
          {canAdmin && <Button variant="secondary" size="sm" icon={<Copy size={15} />} onClick={() => navigate(`/orders/new?repeat=${order.id}`)}>Duplikat</Button>}
          {canFinance && <Button variant="secondary" size="sm" icon={<ReceiptText size={15} />} onClick={() => navigate(`/nota/${order.nota_token || ''}`)}>Nota</Button>}
          {canWa && <Button variant="secondary" size="sm" icon={<MessageCircle size={15} />} onClick={openWa}>WhatsApp</Button>}
          {canFinance && <Button variant="secondary" size="sm" icon={<Download size={15} />} onClick={() => apiDownload(`/api/orders/${order.id}/nota.pdf`, `${order.no_nota}.pdf`).catch((e) => toast.error('Gagal unduh PDF', e.message))}>PDF</Button>}
          {canAdmin && order.status === 'siap_diambil' && <Button variant="primary" size="sm" icon={<Truck size={15} />} onClick={() => { setPickup({ pickup_name: order.customer_name, pickup_phone: order.customer_phone, note: '' }); setPickupOpen(true); }}>Serah Terima</Button>}
        </div>
      </div>

      <section className="card stepper-card"><Stepper status={order.status} /></section>

      {designWaiting && canApprove && (
        <div className="alert alert-amber">
          <Palette size={19} />
          <div>
            <strong>Desain menunggu ACC pelanggan</strong>
            <p>Kirim link ACC melalui WhatsApp, atau bantu pelanggan menyetujui/merevisi langsung dari sini.</p>
          </div>
          <div className="alert-actions">
            <Button size="sm" loading={waLoading} icon={<Send size={14} />} onClick={() => sendWaRequest('preview_acc', 'design', false)}>Kirim Link</Button>
            <Button size="sm" variant="dark" icon={<BadgeCheck size={14} />} onClick={() => setApproveOpen(true)}>ACC Manual</Button>
            <Button size="sm" variant="secondary" icon={<PencilRuler size={14} />} onClick={() => setReviseOpen(true)}>Revisi</Button>
          </div>
        </div>
      )}

      <div className={`detail-grid ${isFinishingRole ? 'is-finishing-layout' : ''}`}>
        <div className="stack">
          {isFinishingRole && customerProfileCard}
          {(isFinishingRole || isOperatorRole) && previewOrderCard}

          <section className="card">
            <div className="card-head">
              <div><h3><ShoppingBag size={17} /> Detail Item</h3><p>{order.items.length} item • ukuran netto & kotor (ekstra finishing).</p></div>
              <span className="badge badge-gray">{order.items.reduce((sum, i) => sum + Number(i.qty), 0)} qty</span>
            </div>
            {isFinishingRole ? (
              <div className="finishing-detail-list">
                {order.items.map((item, idx) => {
                  const finishingLabel = item.finishing_name || 'Tanpa Finishing';
                  const hasFinishing = Boolean(item.finishing_name && item.finishing_name.toLowerCase() !== 'tanpa finishing');
                  const extra = finishExtra(item);
                  const gross = grossSize(item);
                  const printedOk = Number(item.printed_qty) >= Number(item.qty);
                  return (
                    <article className="finishing-detail-item" key={item.id}>
                      <div className="finishing-detail-item-head">
                        <span className="finishing-item-no">#{idx + 1}</span>
                        <div className="finishing-detail-item-title">
                          <strong>{item.name}</strong>
                        </div>
                        <ItemStatusBadge status={item.status} />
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
                          <span className="finishing-spec-label"><Layers size={12} /> Qty</span>
                          <strong className="finishing-spec-val">{item.qty} pcs</strong>
                          <span className={`finishing-spec-sub ${printedOk ? 'text-green' : 'text-amber'}`}>
                            Cetak {item.printed_qty || 0}/{item.qty}
                          </span>
                        </div>
                      </div>
                      <div className={`finishing-detail-finishing ${hasFinishing ? 'has-finishing' : ''}`}>
                        <span className="finishing-spec-label"><Scissors size={12} /> Jenis Finishing</span>
                        <strong>{finishingLabel}</strong>
                      </div>
                      {item.notes && <p className="item-note">{item.notes}</p>}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="item-list">
                {order.items.map((item) => {
                  const extra = finishExtra(item);
                  const gross = grossSize(item);
                  const itemPreview = order.preview_active?.file_url || item.preview_url;
                  return (
                    <div className="item-row" key={item.id}>
                      <Thumb src={itemPreview} size={66} alt={item.name} />
                      <div className="item-row-main">
                        <div className="item-row-title">
                          <strong>{item.name}</strong>
                          <ItemStatusBadge status={item.status} />
                          {Number(item.revision_count) > 0 && <Badge tone="orange">Revisi {item.revision_count}×</Badge>}
                        </div>
                        <div className="item-meta">
                          <span><Ruler size={13} /> Netto {itemSize(item)}</span>
                          <span>Kotor {gross}</span>
                          <span>Finishing: {item.finishing_name || '—'}</span>
                          {extra && <span className="text-teal">Ekstra {extra}</span>}
                        </div>
                        {item.notes && <p className="item-note">{item.notes}</p>}
                        <div className="item-file-actions">
                          {itemPreview && <a className="text-link" href={itemPreview} target="_blank" rel="noreferrer"><FileImage size={13} /> Preview</a>}
                          {item.file_print && <a className="text-link" href={item.file_print} target="_blank" rel="noreferrer"><Download size={13} /> File cetak</a>}
                          {canDesign && !locked && (
                            <>
                              <button className="text-link" onClick={() => { setUpload({ mode: 'preview', item }); setUploadFile(null); setUploadNote(''); }}>
                                <Upload size={13} /> {itemPreview ? 'Ganti preview' : 'Upload preview'}
                              </button>
                              {(['disetujui', 'siap_cetak'].includes(item.status) || order.design_status === 'disetujui') && (
                                <button className="text-link" onClick={() => { setUpload({ mode: 'ready', item }); setUploadFile(null); }}>
                                  <FileCheck2 size={13} /> {item.file_print ? 'Ganti TIF' : 'Upload TIF & siap'}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      <div className="item-row-price">
                        {canFinance ? (
                          <>
                            <span>{item.qty} × {rp(item.unit_price)}</span>
                            {Number(item.finishing_cost) > 0 && <small>+ finishing {rp(item.finishing_cost)}</small>}
                            <strong>{rp(item.subtotal)}</strong>
                          </>
                        ) : (
                          <span className="badge badge-gray">{item.qty} qty</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {canSeeDesignPanel && (
          <section className="card">
            <div className="card-head"><div><h3><Palette size={17} /> Desain & ACC</h3><p>Preview desain, revisi, dan persetujuan pelanggan.</p></div><DesignStatusBadge status={order.design_status} /></div>
            <div className="design-panel">
              <div className="design-info">
                <div><span>Desainer</span><strong>{order.designer_name || 'Belum ditugaskan'}</strong></div>
                <div><span>Disetujui oleh</span><strong>{order.approved_name || 'Belum'}</strong></div>
                <div><span>Waktu ACC</span><strong>{order.approved_at ? fmtDateTime(order.approved_at) : '—'}</strong></div>
                <div><span>Brief desain</span><strong className="wrap">{order.design_brief || order.notes || '—'}</strong></div>
              </div>
              <div className="link-box">
                <div><span>Link self-service pelanggan</span><code>{order.links?.self}</code></div>
                <div className="link-actions">
                  <CopyButton value={order.links?.self} label="Copy link pelanggan" />
                  <CopyButton value={order.links?.approval} label="Copy link ACC" />
                  {canWa && <Button size="sm" variant="soft" loading={waLoading} icon={<Send size={14} />} onClick={() => sendWaRequest('preview_acc', 'design', false)}>Kirim via WA</Button>}
                </div>
              </div>
              {order.revision_note && <div className="revision-note"><Info size={15} /><p><strong>Catatan revisi terakhir:</strong> {order.revision_note}</p></div>}
              {order.revisions.length > 0 && (
                <div className="revision-list">
                  <h4>Riwayat revisi</h4>
                  {order.revisions.map((rev) => (
                    <div className="revision-item" key={rev.id}>
                      <span className={`badge badge-${rev.status === 'selesai' ? 'green' : 'orange'}`}>{rev.status}</span>
                      <div><p>{rev.note}</p><span>{rev.requested_by || 'Admin'} • {fmtDateTime(rev.created_at)}</span></div>
                    </div>
                  ))}
                </div>
              )}
              <div className="design-actions">
                {canDesign && order.design_status === 'belum' && (
                  <Button variant="soft" size="sm" loading={busy === 'accept'} onClick={() => action('accept', () => api(`/api/orders/${order.id}/design/accept`, { method: 'POST' }), 'Desain diterima')}>Terima Order Desain</Button>
                )}
                {canApprove && !locked && order.status !== 'dibatalkan' && (
                  <>
                    {!['disetujui', 'siap_cetak'].includes(order.design_status) && (
                      <Button variant="dark" size="sm" icon={<BadgeCheck size={14} />} onClick={() => { setApproveName((prev) => prev || order.customer_name || ''); setApproveOpen(true); }}>ACC Manual</Button>
                    )}
                    <Button variant="secondary" size="sm" icon={<PencilRuler size={14} />} onClick={() => setReviseOpen(true)}>Minta Revisi</Button>
                  </>
                )}
              </div>
            </div>
          </section>
          )}

          {!isFinishingRole && !isOperatorRole && previewOrderCard}

          {(order.attachments || []).length > 0 && (
            <section className="card">
              <div className="card-head"><div><h3><FileImage size={17} /> File dari Pelanggan</h3><p>Desain/draft yang diunggah saat order dibuat.</p></div></div>
              <div className="attachment-list">
                {(order.attachments || []).map((file) => (
                  <div className="attachment-item" key={file.id}>
                    <FileImage size={15} />
                    <a href={file.file_url} target="_blank" rel="noreferrer">{file.file_name || file.file_url}</a>
                    <span className="muted small">{file.size ? `${(Number(file.size) / 1024).toFixed(0)} KB` : ''}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {order.print_groups && order.print_groups.length > 0 && (
            <section className="card">
              <div className="card-head"><div><h3><Printer size={17} /> Grup & Pemakaian Bahan</h3><p>Grup cetak, efisiensi, dan waste.</p></div></div>
              <div className="group-list">
                {order.print_groups.map((group) => (
                  <div className="group-card" key={group.id}>
                    <div className="group-head">
                      <div><strong>{group.code} — {group.name}</strong><span>{group.material_name || 'Material belum dipilih'} • {group.operator_name || 'Operator'}</span></div>
                      <span className={`badge badge-${group.status === 'selesai' ? 'green' : group.status === 'proses' ? 'blue' : 'gray'}`}>{group.status}</span>
                    </div>
                    <div className="group-items">
                      {group.items?.map((gi) => <span key={gi.id}>{gi.item_name} <b>{gi.qty}×</b></span>)}
                    </div>
                    {group.runs && group.runs.length > 0 && (
                      <div className="run-list">
                        {group.runs.map((run) => (
                          <div key={run.id} className={`run-row ${run.status === 'gagal' ? 'failed' : ''}`}>
                            <span>{run.status === 'gagal' ? <XCircle size={14} /> : <CheckCircle2 size={14} />} {run.source === 'roll' ? 'Roll' : 'Sisa bahan'}</span>
                            <span>{Number(run.used_length_m)}m × {Number(run.used_width_m)}m = {Number(run.used_m2)} m²</span>
                            <span>Efisiensi <b>{Number(run.efficiency)}%</b></span>
                            {run.status === 'gagal' && <span className="text-danger">Waste: {run.reason}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-head"><div><h3><Clock size={17} /> Timeline Produksi</h3><p>Jejak setiap tahap dari order hingga selesai, termasuk versi revisi &amp; gambar ACC.</p></div><span className="badge badge-teal">{order.timeline.length} aktivitas</span></div>
            <div className="timeline">
              {[...order.timeline].reverse().map((event) => {
                const tagMeta = event.event_tag === 'acc_disetujui'
                  ? { label: 'Gambar di-ACC', tone: 'green' as const, caption: `Gambar yang di-ACC${event.preview_version ? ` • Preview v${event.preview_version}` : ''}` }
                  : event.event_tag === 'revisi_diminta'
                    ? { label: 'Direvisi', tone: 'orange' as const, caption: `Gambar yang direvisi${event.preview_version ? ` • Preview v${event.preview_version}` : ''}` }
                    : event.event_tag === 'revisi_preview'
                      ? { label: 'Hasil Revisi', tone: 'teal' as const, caption: `Preview hasil revisi${event.preview_version ? ` v${event.preview_version}` : ''}` }
                      : event.event_tag === 'preview'
                        ? { label: 'Preview', tone: 'blue' as const, caption: `Preview desain${event.preview_version ? ` v${event.preview_version}` : ''}` }
                        : null;
                return (
                  <div className="timeline-item" key={event.id}>
                    <span className={`timeline-dot stage-${event.stage}`} />
                    <div className="timeline-content">
                      <div className="timeline-head-row">
                        <div className="timeline-title"><strong>{event.title}</strong></div>
                        <div className="timeline-badges">
                          {event.preview_version != null && <Badge tone="indigo">v{event.preview_version}</Badge>}
                          {tagMeta && <Badge tone={tagMeta.tone}>{tagMeta.label}</Badge>}
                          <span className="timeline-time">{fmtDateTime(event.created_at)}</span>
                        </div>
                      </div>
                      {event.description && <p>{event.description}</p>}
                      {event.preview_url && (
                        <a className="timeline-media" href={event.preview_url} target="_blank" rel="noreferrer" title="Klik untuk melihat gambar penuh">
                          <img src={event.preview_url} alt={tagMeta?.caption || event.title} />
                          <div className="timeline-media-meta">
                            <strong>{tagMeta?.caption || 'Gambar desain'}</strong>
                            <span>Klik untuk memperbesar</span>
                          </div>
                        </a>
                      )}
                      <small>{event.actor_name || 'Sistem'}</small>
                    </div>
                  </div>
                );
              })}
              {order.timeline.length === 0 && <p className="muted">Belum ada aktivitas.</p>}
            </div>
          </section>

          {(order.packing?.length || order.picked_up_at) && (
            <section className="card">
              <div className="card-head"><div><h3><PackageCheck size={17} /> Packing & Pengambilan</h3><p>Bukti finishing dan serah terima.</p></div></div>
              <div className="packing-grid">
                {order.packing?.map((pack) => (
                  <div className="packing-card" key={pack.id}>
                    <a href={pack.photo_url} target="_blank" rel="noreferrer"><img src={pack.photo_url} alt="Bukti packing" /></a>
                    <div><strong>{pack.note || 'Packing selesai'}</strong><span>{pack.packed_by_name} • {fmtDateTime(pack.created_at)}</span></div>
                  </div>
                ))}
                {order.picked_up_at && (
                  <div className="pickup-proof">
                    {order.pickup_photo && <a href={order.pickup_photo} target="_blank" rel="noreferrer"><img src={order.pickup_photo} alt="Bukti pengambilan" /></a>}
                    <div>
                      <strong>Diambil oleh {order.pickup_name}</strong>
                      <span>{order.pickup_phone || '—'} • {fmtDateTime(order.picked_up_at)}</span>
                      {order.pickup_note && <p>{order.pickup_note}</p>}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {!isFinishingRole && (
        <aside className="stack">
          {canFinance && (
            <section className="card qr-card">
              <div className="card-head"><div><h3><QrCode size={17} /> Portal Pelanggan &amp; Barcode</h3><p>Scan QR untuk portal pelanggan dan barcode kasir.</p></div></div>
              <div className="qr-grid qr-grid-single">
                {order.qrcodes?.self && <div className="qr-item"><img src={order.qrcodes.self} alt="QR self service" /><strong>Self-Service</strong><span>ACC desain &amp; tagihan pelanggan</span></div>}
              </div>
              <div className="qr-barcode-wrap">
                <Barcode128 value={order.no_nota} height={40} />
                <span>Barcode 1D untuk alat scanner kasir / kamera</span>
              </div>
              <div className="qr-links">
                <CopyButton value={order.links?.self} label="Link pelanggan" />
              </div>
            </section>
          )}

          {customerProfileCard}

          {canFinance && (
            <section className="card payment-card">
              <div className="card-head"><div><h3><Banknote size={17} /> Tagihan</h3><p>{order.payments.filter((p) => p.status !== 'void').length} pembayaran aktif.</p></div><PaymentBadge status={order.payment_status} /></div>
              <div className="totals">
                <div><span>Subtotal</span><b>{rp(order.subtotal)}</b></div>
                {Number(order.discount) > 0 && <div><span>Diskon</span><b>- {rp(order.discount)}</b></div>}
                {Number(order.tax_amount) > 0 && <div><span>Pajak</span><b>{rp(order.tax_amount)}</b></div>}
                <div className="total-row"><span>Total</span><b>{rp(order.total)}</b></div>
                <div><span>Dibayar</span><b className="text-green">{rp(order.paid)}</b></div>
                <div className="remaining-row"><span>Sisa</span><b>{rp(order.remaining)}</b></div>
              </div>
              {order.payments.length > 0 && (
                <div className="payment-list">
                  {order.payments.map((pay) => {
                    const isVoid = pay.status === 'void';
                    return (
                      <div className={`payment-item ${isVoid ? 'voided' : ''}`} key={pay.id}>
                        <span className="payment-icon"><Banknote size={15} /></span>
                        <div className="payment-item-info">
                          <strong>{rp(pay.amount)} {isVoid && <Badge tone="red">Void</Badge>}</strong>
                          <span>{pay.method} • {fmtDate(pay.date)}</span>
                          {isVoid && pay.void_reason && <span className="text-danger">Alasan: {pay.void_reason}</span>}
                        </div>
                        <div className="payment-item-side">
                          <small>{pay.note || pay.user_name}</small>
                          {!isVoid && canFinance && (
                            <button
                              type="button"
                              className="text-link danger"
                              onClick={() => { setVoidTarget({ id: pay.id, amount: pay.amount, method: pay.method }); setVoidReason(''); }}
                              title="Batalkan / Void pembayaran"
                            >
                              <RotateCcw size={12} /> Void
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="card-actions">
                {canAdmin && <Button size="sm" variant="primary" icon={<Banknote size={14} />} onClick={() => { setPayment({ amount: String(order.remaining || ''), method: 'Transfer', date: new Date().toISOString().slice(0, 10), note: '' }); setPaymentOpen(true); }}>Catat Pembayaran</Button>}
                <Button size="sm" variant="secondary" icon={<Download size={14} />} onClick={() => apiDownload(`/api/orders/${order.id}/nota.pdf`, `${order.no_nota}.pdf`).catch((e) => toast.error('Gagal unduh', e.message))}>Nota PDF</Button>
              </div>
            </section>
          )}
        </aside>
        )}
      </div>

      <Modal
        open={upload.mode !== null}
        onClose={() => { setUpload({ mode: null, item: null }); setUploadFile(null); }}
        title={upload.mode === 'preview' ? 'Upload Preview Desain' : 'Upload File Cetak TIF'}
        subtitle={upload.item?.name}
        footer={<><Button variant="secondary" onClick={() => setUpload({ mode: null, item: null })}>Batal</Button><Button loading={uploading} onClick={submitUpload} icon={<Upload size={15} />}>{upload.mode === 'preview' ? 'Unggah Preview' : 'Simpan & Siap Cetak'}</Button></>}
      >
        <div className="stack">
          <div className="upload-drop">
            <Upload size={26} />
            <strong>{uploadFile ? uploadFile.name : 'Pilih file desain'}</strong>
            <span>{upload.mode === 'preview' ? 'JPG/PNG/PDF, maks 50 MB' : 'TIF/TIFF/PDF, maks 50 MB'}</span>
            <input type="file" accept={upload.mode === 'preview' ? 'image/*,.pdf' : '.tif,.tiff,.pdf,.psd,.ai,.cdr,.zip'} onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
          </div>
          {upload.mode === 'preview' && (
            <Field label="Catatan desain (opsional)"><textarea className="input textarea" rows={2} value={uploadNote} onChange={(e) => setUploadNote(e.target.value)} placeholder="Versi warna, penyesuaian, dll." /></Field>
          )}
          {upload.mode === 'ready' && <div className="alert alert-teal"><Info size={17} /><p>Pastikan desain sudah disetujui pelanggan. Setelah file TIF diunggah, item masuk antrean operator.</p></div>}
        </div>
      </Modal>

      <Modal open={paymentOpen} onClose={() => setPaymentOpen(false)} title="Catat Pembayaran" subtitle={`Sisa tagihan ${rp(order.remaining)}`} size="sm"
        footer={<><Button variant="secondary" onClick={() => setPaymentOpen(false)}>Batal</Button><Button loading={paying} onClick={submitPayment}>Simpan Pembayaran</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nominal" required><input className="input" type="number" min="1" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></Field>
            <Field label="Metode"><select className="input" value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}><option>Tunai</option><option>Transfer</option><option>QRIS</option></select></Field>
            <Field label="Tanggal"><input className="input" type="date" value={payment.date} onChange={(e) => setPayment({ ...payment, date: e.target.value })} /></Field>
            <Field label="Bukti bayar (opsional)"><input className="input" type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] || null)} /></Field>
          </div>
          <Field label="Catatan"><input className="input" value={payment.note} onChange={(e) => setPayment({ ...payment, note: e.target.value })} placeholder="DP, pelunasan, dll." /></Field>
        </div>
      </Modal>

      <Modal open={pickupOpen} onClose={() => setPickupOpen(false)} title="Serah Terima Pesanan" subtitle="Wajib catat nama pengambil dan bukti foto." size="md"
        footer={<><Button variant="secondary" onClick={() => setPickupOpen(false)}>Batal</Button><Button loading={savingPickup} onClick={submitPickup} icon={<Camera size={15} />}>Selesaikan Order</Button></>}>
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama pengambil" required><input className="input" value={pickup.pickup_name} onChange={(e) => setPickup({ ...pickup, pickup_name: e.target.value })} /></Field>
            <Field label="No. WhatsApp pengambil"><input className="input" value={pickup.pickup_phone} onChange={(e) => setPickup({ ...pickup, pickup_phone: e.target.value })} /></Field>
          </div>
          <Field label="Catatan (opsional)"><textarea className="input textarea" rows={2} value={pickup.note} onChange={(e) => setPickup({ ...pickup, note: e.target.value })} placeholder="Diambil oleh kurir, atas nama..., dll." /></Field>
          <div className="upload-drop">
            <Camera size={26} />
            <strong>{pickupPhoto ? pickupPhoto.name : 'Foto bukti pengambilan'}</strong>
            <span>Wajib • JPG/PNG</span>
            <input type="file" accept="image/*" capture="environment" onChange={(e) => setPickupPhoto(e.target.files?.[0] || null)} />
          </div>
        </div>
      </Modal>

      <Modal open={waOpen} onClose={() => setWaOpen(false)} title="Kirim WhatsApp" subtitle={`Ke ${order.customer_name} • ${order.customer_phone}`} size="md"
        footer={waMessage ? (
          <>
            <Button variant="secondary" onClick={() => setWaOpen(false)}>Tutup</Button>
            <Button variant="soft" icon={<QrCode size={15} />} onClick={() => navigate('/whatsapp')}>Scan QR WA</Button>
            <a className="btn btn-primary btn-md" href={waMessage.wa_url} target="_blank" rel="noreferrer" onClick={() => api(`/api/wa-messages/${waMessage.id}/sent`, { method: 'POST' }).catch(() => {})}><Send size={15} /><span>Buka wa.me</span></a>
          </>
        ) : (
          <><Button variant="secondary" onClick={() => setWaOpen(false)}>Batal</Button><Button loading={waLoading} onClick={generateWa} icon={<Send size={15} />}>Kirim Otomatis</Button></>
        )}>
        <div className="stack">
          <Field label="Template pesan">
            <select className="input" value={waTemplate} onChange={(e) => { setWaTemplate(e.target.value); setWaMessage(null); }}>
              <option value="nota">Nota baru + PDF</option>
              <option value="tagihan">Rincian tagihan</option>
              <option value="reminder">Pengingat pembayaran</option>
              <option value="preview_acc">Preview desain — minta ACC</option>
              <option value="ready">Pesanan siap diambil</option>
              <option value="completed">Pesanan selesai + link nota PDF</option>
              <option value="approved">Konfirmasi desain disetujui</option>
              <option value="revision">Revisi sedang diproses</option>
            </select>
          </Field>
          {waTemplate !== 'manual' && (
            <div className="form-grid g-2">
              <Field label="Gaya bahasa" hint="Template bawaan Formal / Santai">
                <select
                  className="input"
                  value={waStyle}
                  onChange={(e) => { setWaStyle(e.target.value as 'formal' | 'santai'); setWaTemplateId(''); setWaMessage(null); }}
                >
                  <option value="formal">Formal</option>
                  <option value="santai">Santai</option>
                </select>
              </Field>
              <Field label="Template khusus" hint="Opsional — pilih template kustom dari WhatsApp Center">
                <select
                  className="input"
                  value={waTemplateId}
                  onChange={(e) => { setWaTemplateId(e.target.value); setWaMessage(null); }}
                >
                  <option value="">Ikuti gaya default</option>
                  {waTemplates
                    .filter((tpl) => tpl.template_type === waTemplate && Number(tpl.is_active))
                    .map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                    ))}
                </select>
              </Field>
            </div>
          )}
          {waMessage ? (
            <>
              <Field label="Isi pesan (otomatis)"><textarea className="input textarea" rows={9} readOnly value={waMessage.message} /></Field>
              <div className="alert alert-amber"><MessageCircle size={17} /><p>WhatsApp toko belum terhubung. Tekan <b>Buka wa.me</b> untuk kirim manual atau hubungkan QR di WhatsApp Center.</p></div>
            </>
          ) : (
            <div className="alert alert-teal"><Info size={17} /><p>Pesan langsung dikirim otomatis ke WhatsApp pelanggan jika sesi QR sudah terhubung.</p></div>
          )}
        </div>
      </Modal>

      <Modal open={approveOpen} onClose={() => setApproveOpen(false)} title="ACC Manual / Setujui Desain" subtitle="ACC atas nama pelanggan (via konfirmasi WhatsApp / langsung)." size="sm"
        footer={<><Button variant="secondary" onClick={() => setApproveOpen(false)}>Batal</Button><Button loading={busy === 'approve'} onClick={async () => { const ok = await approveDesign(); if (ok) setApproveOpen(false); }}>Setujui Desain</Button></>}>
        <div className="stack">
          <Field label="Nama penyetuju" required><input className="input" value={approveName} onChange={(e) => setApproveName(e.target.value)} placeholder={order.customer_name} /></Field>
          {order.preview_active ? (
            <div className="alert alert-teal">
              <FileImage size={17} />
              <p>Gambar yang akan di-ACC: <b>Preview v{order.preview_active.version}</b>.</p>
            </div>
          ) : (
            <div className="alert alert-amber">
              <Info size={17} />
              <p>Preview desain belum diunggah ke sistem. ACC manual tetap dapat disimpan bila pelanggan sudah menyetujui langsung / via WhatsApp.</p>
            </div>
          )}
          <p className="muted small">Tindakan ini tercatat pada timeline produksi beserta keterangan gambar/versi yang disetujui.</p>
        </div>
      </Modal>

      <Modal open={reviseOpen} onClose={() => setReviseOpen(false)} title="Minta Revisi Desain" size="sm"
        footer={<><Button variant="secondary" onClick={() => setReviseOpen(false)}>Batal</Button><Button loading={busy === 'revise'} onClick={async () => { if (!reviseNote.trim()) { toast.warning('Detail revisi wajib diisi'); return; } const ok = await reviseDesign(); if (ok) { setReviseOpen(false); setReviseNote(''); } }}>Kirim Revisi</Button></>}>
        <Field label="Detail revisi" required><textarea className="input textarea" rows={4} value={reviseNote} onChange={(e) => setReviseNote(e.target.value)} placeholder="Contoh: Tanggal kurang besar, warna logo diganti..." /></Field>
      </Modal>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Batalkan Order" subtitle={order.no_nota} size="sm"
        footer={<><Button variant="secondary" onClick={() => setCancelOpen(false)}>Batal</Button><Button variant="danger" loading={busy === 'cancel'} onClick={async () => { await cancelOrder(); setCancelOpen(false); }}>Batalkan Order</Button></>}>
        <div className="stack">
          <Field label="Alasan pembatalan" required><textarea className="input textarea" rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></Field>
          {Number(order.paid) > 0 && (
            <label className="checkbox-row">
              <input type="checkbox" checked={cancelRefund} onChange={(e) => setCancelRefund(e.target.checked)} />
              <span>Catat refund / kembalikan DP ({rp(order.paid)}) dan void pembayaran</span>
            </label>
          )}
        </div>
      </Modal>

      <Modal open={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="Void Pembayaran" subtitle={voidTarget ? `${voidTarget.method} • ${rp(voidTarget.amount)}` : ''} size="sm"
        footer={<><Button variant="secondary" onClick={() => setVoidTarget(null)}>Batal</Button><Button variant="danger" loading={busy === 'voidPay'} onClick={submitVoidPayment}>Konfirmasi Void</Button></>}>
        <div className="stack">
          <Field label="Alasan void pembayaran" required>
            <textarea className="input textarea" rows={3} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Contoh: Salah input nominal atau transfer gagal." />
          </Field>
          <p className="muted small">Pembayaran yang di-void tetap tercatat di riwayat audit, namun tidak dihitung ke total pemasukan atau pelunasan.</p>
        </div>
      </Modal>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={`Edit Order ${order.no_nota}`} subtitle="Hanya dapat diubah sebelum pesanan masuk tahap cetak." size="lg"
        footer={<><Button variant="secondary" onClick={() => setEditOpen(false)}>Batal</Button><Button loading={editSaving} onClick={submitEdit}>Simpan Perubahan</Button></>}>
        <div className="stack">
          <div className="form-grid g-3">
            <Field label="Prioritas">
              <select className="input" value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="express">Express</option>
              </select>
            </Field>
            <Field label="Deadline produksi"><input className="input" type="date" value={editForm.deadline} onChange={(e) => setEditForm({ ...editForm, deadline: e.target.value })} /></Field>
            <Field label="Jatuh tempo bayar"><input className="input" type="date" value={editForm.due_date} onChange={(e) => setEditForm({ ...editForm, due_date: e.target.value })} /></Field>
            <Field label="Diskon (Rp)"><input className="input" type="number" min="0" value={editForm.discount} onChange={(e) => setEditForm({ ...editForm, discount: e.target.value })} /></Field>
            <Field label="Pajak (%)"><input className="input" type="number" min="0" step="0.5" value={editForm.tax_percent} onChange={(e) => setEditForm({ ...editForm, tax_percent: e.target.value })} /></Field>
            <Field label="Estimasi Total"><div className="edit-total-box"><strong>{rp(editTotal)}</strong></div></Field>
          </div>
          <div className="form-grid g-2">
            <Field label="Brief desain"><textarea className="input textarea" rows={2} value={editForm.design_brief} onChange={(e) => setEditForm({ ...editForm, design_brief: e.target.value })} /></Field>
            <Field label="Catatan order"><textarea className="input textarea" rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} /></Field>
          </div>
          <div className="edit-items-head">
            <strong>Daftar Item ({editItems.length})</strong>
            <Button
              size="sm"
              variant="soft"
              icon={<Plus size={14} />}
              onClick={() => {
                const first = catalogProducts[0];
                setEditItems((prev) => [...prev, {
                  product_id: first ? first.id : (editItems[0]?.product_id || 1),
                  name: '',
                  finishing_id: '',
                  width_m: '1',
                  height_m: '1',
                  qty: '1',
                  unit_price: String(first?.price || 0),
                  notes: '',
                }]);
              }}
            >
              Tambah Item
            </Button>
          </div>
          <div className="stack-sm">
            {editItems.map((it, idx) => {
              const prod = catalogProducts.find((p) => Number(p.id) === Number(it.product_id));
              const isMeteran = prod ? prod.category === 'meteran' : Number(it.width_m) > 0;
              return (
                <div className="edit-item-row" key={it.id ? `existing-${it.id}` : `new-${idx}`}>
                  <div className="form-grid g-3">
                    <Field label="Produk">
                      <select
                        className="input"
                        value={it.product_id}
                        onChange={(e) => {
                          const pid = Number(e.target.value);
                          const p = catalogProducts.find((x) => Number(x.id) === pid);
                          setEditItems((prev) => prev.map((row, i) => i === idx ? {
                            ...row, product_id: pid, unit_price: p ? String(p.price) : row.unit_price,
                          } : row));
                        }}
                      >
                        {catalogProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        {!catalogProducts.some((p) => Number(p.id) === Number(it.product_id)) && (
                          <option value={it.product_id}>{it.name}</option>
                        )}
                      </select>
                    </Field>
                    <Field label="Nama item">
                      <input className="input" value={it.name} placeholder={prod?.name || 'Contoh: Spanduk Gate Depan'} onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, name: e.target.value } : row))} />
                    </Field>
                    <Field label="Finishing">
                      <select
                        className="input"
                        value={it.finishing_id}
                        onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, finishing_id: e.target.value ? Number(e.target.value) : '' } : row))}
                      >
                        <option value="">Tanpa Finishing</option>
                        {catalogFinishings.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div className="form-grid g-4">
                    {isMeteran && (
                      <>
                        <Field label="Lebar (m)"><input className="input" type="number" step="0.01" min="0.01" value={it.width_m} onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, width_m: e.target.value } : row))} /></Field>
                        <Field label="Tinggi (m)"><input className="input" type="number" step="0.01" min="0.01" value={it.height_m} onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, height_m: e.target.value } : row))} /></Field>
                      </>
                    )}
                    <Field label="Qty"><input className="input" type="number" min="1" value={it.qty} onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, qty: e.target.value } : row))} /></Field>
                    <Field label="Harga satuan"><input className="input" type="number" min="0" value={it.unit_price} onChange={(e) => setEditItems((prev) => prev.map((row, i) => i === idx ? { ...row, unit_price: e.target.value } : row))} /></Field>
                  </div>
                  <div className="edit-item-foot">
                    <span>Subtotal item: <b>{rp(calcEditItemSubtotal(it))}</b></span>
                    {editItems.length > 1 && (
                      <button type="button" className="text-link danger" onClick={() => setEditItems((prev) => prev.filter((_, i) => i !== idx))}>
                        <Trash2 size={13} /> Hapus item
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
