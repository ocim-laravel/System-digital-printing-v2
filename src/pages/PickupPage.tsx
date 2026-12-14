import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Camera, CheckCircle2, ClipboardCheck,
  ExternalLink, FolderOpen, Image as ImageIcon, Package, PackageCheck,
  QrCode, RefreshCw, Search, ShieldCheck, Upload, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { parseScanInput } from '../lib/barcode';
import { fmtDate, fmtDateTime, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import type { Order } from '../lib/types';
import ScanNotaModal from '../components/ScanNotaModal';
import {
  Badge, Button, Empty, ErrorState, Field, Modal, OrderStatusBadge, PageHeader, PageLoader, PaymentBadge,
} from '../components/ui';

interface PickupListResponse {
  orders: Order[];
  total: number;
  counts: { ready: number; done: number };
}

export default function PickupPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const role = user?.role || 'admin';
  const isAdmin = role === 'admin';

  const [tab, setTab] = useState<'ready' | 'done'>('ready');
  const [q, setQ] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState({ ready: 0, done: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<1 | 2>(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Order | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Handover form state
  const [pickupName, setPickupName] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  const [pickupNote, setPickupNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; title: string } | null>(null);
  const [qrScanOpen, setQrScanOpen] = useState(false);
  const storageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearchTerm(q.trim()), 200);
    return () => window.clearTimeout(t);
  }, [q]);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const qs = new URLSearchParams({ tab, limit: '50' });
      if (searchTerm) qs.set('q', searchTerm);
      const data = await api<PickupListResponse>(`/api/pickup/orders?${qs.toString()}`);
      setOrders(data.orders || []);
      setCounts(data.counts || { ready: 0, done: 0 });
      setLoadError('');
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat daftar serah terima', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [tab, searchTerm, toast]);

  useEffect(() => { loadList(); }, [loadList]);

  const loadDetail = useCallback(async (orderId: number) => {
    try {
      setDetailLoading(true);
      const data = await api<{ order: Order }>(`/api/pickup/orders/${orderId}`);
      setDetail(data.order);
    } catch (error) {
      toast.error('Gagal memuat detail order', (error as Error).message);
      setModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }, [toast]);

  const resetForm = useCallback(() => {
    setPickupName('');
    setPickupPhone('');
    setPickupNote('');
    setPhoto(null);
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setIsDragging(false);
  }, []);

  const openOrderModal = useCallback((orderId: number) => {
    resetForm();
    setSelectedId(orderId);
    setDetail(null);
    setActiveSubTab(1);
    setModalOpen(true);
    void loadDetail(orderId);
  }, [loadDetail, resetForm]);

  const closeOrderModal = () => {
    setModalOpen(false);
    setSelectedId(null);
    setDetail(null);
    resetForm();
  };

  const handleScannedOrder = useCallback((order: Order) => {
    setQ(order.no_nota);
    if (order.status === 'siap_diambil' || order.status === 'selesai') {
      setTab(order.status === 'selesai' ? 'done' : 'ready');
      openOrderModal(order.id);
      return;
    }
    toast.warning(
      'Order belum siap serah terima',
      `${order.no_nota} saat ini masih berstatus "${order.status.replace(/_/g, ' ')}".`,
    );
  }, [openOrderModal, toast]);

  const handleSearchKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const raw = q.trim();
    if (!raw) return;
    e.preventDefault();
    const parsed = parseScanInput(raw);
    if (parsed.kind !== 'text') {
      try {
        const res = await api<{ orders: Order[]; exact: boolean }>(`/api/orders/scan?code=${encodeURIComponent(raw)}`);
        if (res.orders?.length === 1) {
          handleScannedOrder(res.orders[0]);
          return;
        }
        if (res.orders?.length) {
          setQ(parsed.query);
          return;
        }
      } catch {
        // fallback to normal search
      }
    }
    const exact = orders.find((o) => o.no_nota.toLowerCase() === raw.toLowerCase());
    if (exact) {
      openOrderModal(exact.id);
    } else if (orders.length === 1) {
      openOrderModal(orders[0].id);
    }
  };

  useRealtime((event) => {
    if (event.type === 'order:changed' || event.type === 'production:changed') {
      loadList();
      if (modalOpen && selectedId && Number(event.orderId) === selectedId) {
        loadDetail(selectedId);
      }
    }
  }, [loadList, loadDetail, modalOpen, selectedId]);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const handleSelectedFile = (file: File | null) => {
    if (!file) {
      setPhoto(null);
      setPhotoPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error('Format file tidak valid', 'Pilih file gambar (JPG, PNG, WEBP) untuk foto bukti.');
      return;
    }
    setPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setPhoto(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] || null;
    if (file) handleSelectedFile(file);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!detail) return;
    if (!pickupName.trim()) {
      toast.error('Nama pengambil wajib diisi');
      return;
    }
    if (!photo) {
      toast.error('Foto bukti pengambilan wajib diunggah');
      return;
    }
    try {
      setSubmitting(true);
      const fd = new FormData();
      fd.append('pickup_name', pickupName.trim());
      if (isAdmin && pickupPhone.trim()) fd.append('pickup_phone', pickupPhone.trim());
      if (pickupNote.trim()) fd.append('note', pickupNote.trim());
      fd.append('photo', photo);
      await api(`/api/orders/${detail.id}/pickup`, { method: 'POST', body: fd });
      toast.success('Serah terima selesai', `${detail.no_nota} telah diambil oleh ${pickupName.trim()}.`);
      closeOrderModal();
      await loadList();
    } catch (error) {
      toast.error('Gagal menyelesaikan serah terima', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  // Collect all unique preview images (design preview + item previews + packing photos)
  const previewGallery = useMemo(() => {
    if (!detail) return [];
    const seen = new Set<string>();
    const list: Array<{ url: string; label: string }> = [];
    const pushImg = (url?: string | null, label = 'Preview') => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ url, label });
    };
    if (detail.preview_active?.file_url) {
      pushImg(detail.preview_active.file_url, `Preview Desain v${detail.preview_active.version}`);
    }
    for (const item of detail.items || []) {
      pushImg(item.preview_url, `Item: ${item.name}`);
    }
    for (const pk of detail.packing || []) {
      pushImg(pk.photo_url, `Packing${pk.packed_by_name ? ` (${pk.packed_by_name})` : ''}`);
    }
    return list;
  }, [detail]);

  const modalFooter = !detail ? null : activeSubTab === 1 ? (
    <>
      <Button variant="secondary" onClick={closeOrderModal}>Tutup</Button>
      <Button
        variant="primary"
        icon={<ArrowRight size={15} />}
        onClick={() => setActiveSubTab(2)}
      >
        {detail.status === 'siap_diambil' ? 'Sesuai & Lanjut' : 'Lihat Bukti Pengambilan'}
      </Button>
    </>
  ) : detail.status === 'siap_diambil' ? (
    <>
      <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => setActiveSubTab(1)}>
        Kembali
      </Button>
      <Button
        variant="primary"
        loading={submitting}
        icon={<CheckCircle2 size={15} />}
        onClick={() => void handleSubmit()}
      >
        Konfirmasi & Selesaikan Orderan
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => setActiveSubTab(1)}>
        Kembali
      </Button>
      <Button variant="primary" onClick={closeOrderModal}>Tutup</Button>
    </>
  );

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Operasional Pengambilan"
        title="Serah Terima Pesanan"
        subtitle={isAdmin
          ? 'Cari nomor nota, periksa daftar item & preview, lalu selesaikan serah terima pelanggan.'
          : 'Cari nomor nota, cek kesesuaian item & preview, lalu unggah bukti foto serta nama pengambil.'}
        actions={(
          <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={loadList} loading={loading}>
            Muat Ulang
          </Button>
        )}
      />

      {/* Search & Status Tabs */}
      <div className="pickup-toolbar">
        <div className="pickup-search-group">
          <button
            type="button"
            className="pickup-qr-btn"
            onClick={() => setQrScanOpen(true)}
            title="Scan QR Code / Barcode Nota"
            aria-label="Scan QR Code / Barcode Nota"
          >
            <QrCode size={18} />
            <span>Scan QR</span>
          </button>
          <div className="search-box pickup-search">
            <Search size={16} />
            <input
              placeholder="Cari nomor nota (INV-...) atau nama pelanggan…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { void handleSearchKeyDown(e); }}
            />
            {q && (
              <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label="Hapus pencarian">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="segmented-tabs">
          <button
            type="button"
            className={`seg-tab ${tab === 'ready' ? 'active' : ''}`}
            onClick={() => setTab('ready')}
          >
            <Package size={15} />
            <span>Siap Diambil</span>
            <strong className="seg-count">{counts.ready}</strong>
          </button>
          <button
            type="button"
            className={`seg-tab ${tab === 'done' ? 'active' : ''}`}
            onClick={() => setTab('done')}
          >
            <CheckCircle2 size={15} />
            <span>Sudah Diambil</span>
            <strong className="seg-count">{counts.done}</strong>
          </button>
        </div>
      </div>

      {/* Orders Summary Table */}
      <section className="card">
        <div className="card-head">
          <div>
            <h3><ClipboardCheck size={17} /> {tab === 'ready' ? 'Daftar Order Siap Diambil' : 'Riwayat Serah Terima'}</h3>
            <p>Klik baris order untuk membuka popup cek preview &amp; item serta form serah terima.</p>
          </div>
          {!isAdmin && <Badge tone="teal"><ShieldCheck size={12} /> Tanpa Info Harga</Badge>}
        </div>

        {loading && orders.length === 0 ? (
          <PageLoader label="Memuat daftar order serah terima…" />
        ) : loadError && orders.length === 0 ? (
          <ErrorState message={loadError} onRetry={() => loadList()} />
        ) : orders.length === 0 ? (
          <Empty
            icon={<PackageCheck size={28} />}
            title={tab === 'ready' ? 'Tidak ada pesanan siap diambil' : 'Belum ada riwayat pengambilan'}
            message={searchTerm ? `Nomor nota atau pelanggan "${searchTerm}" tidak ditemukan.` : 'Order yang telah selesai proses finishing & packing akan otomatis tampil di sini.'}
            action={searchTerm ? <Button size="sm" variant="secondary" onClick={() => setQ('')}>Reset Pencarian</Button> : undefined}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>No. Nota</th>
                  <th>Pelanggan</th>
                  <th className="right">Item / Qty</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  {isAdmin && <th>Pembayaran</th>}
                  {tab === 'done' && <th>Penerima</th>}
                  <th className="right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="row-click" onClick={() => openOrderModal(o.id)}>
                    <td>
                      <div className="row-gap">
                        <strong className="mono">{o.no_nota}</strong>
                        {o.priority === 'express' && <Badge tone="red">Express</Badge>}
                      </div>
                    </td>
                    <td>
                      <strong>{o.customer_name}</strong>
                      {o.customer_company && <div className="muted small">{o.customer_company}</div>}
                    </td>
                    <td className="right money">
                      <strong>{o.item_count || 0} item</strong>
                      <div className="muted small">{o.total_qty || 0} pcs</div>
                    </td>
                    <td className="mono small">{fmtDate(o.deadline)}</td>
                    <td><OrderStatusBadge status={o.status} /></td>
                    {isAdmin && (
                      <td>{o.payment_status ? <PaymentBadge status={o.payment_status} /> : '-'}</td>
                    )}
                    {tab === 'done' && (
                      <td>
                        <strong>{o.pickup_name || '-'}</strong>
                        {o.picked_up_at && <div className="muted small">{fmtDateTime(o.picked_up_at)}</div>}
                      </td>
                    )}
                    <td className="right">
                      <Button
                        size="sm"
                        variant={o.status === 'siap_diambil' ? 'primary' : 'secondary'}
                        onClick={(e) => { e.stopPropagation(); openOrderModal(o.id); }}
                      >
                        {o.status === 'siap_diambil' ? 'Proses' : 'Lihat'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2-Step Serah Terima Modal */}
      <Modal
        open={modalOpen}
        onClose={closeOrderModal}
        size="lg"
        title={detail ? (
          <div className="pickup-modal-title">
            <span className="mono">{detail.no_nota}</span>
            <OrderStatusBadge status={detail.status} />
            {detail.priority === 'express' && <Badge tone="red">Express</Badge>}
            {isAdmin && detail.payment_status && <PaymentBadge status={detail.payment_status} />}
          </div>
        ) : 'Memuat Detail Order…'}
        subtitle={detail ? (
          <span>
            Pelanggan: <strong>{detail.customer_name}</strong>
            {detail.customer_company ? ` (${detail.customer_company})` : ''}
            {isAdmin && detail.customer_phone ? ` • ${detail.customer_phone}` : ''}
          </span>
        ) : undefined}
        footer={modalFooter}
      >
        {detailLoading && !detail ? (
          <PageLoader label="Memuat preview & daftar item…" />
        ) : !detail ? (
          <Empty title="Data order tidak ditemukan" />
        ) : (
          <div className="stack">
            {/* 2 Sub-tabs */}
            <div className="finishing-modal-tabs">
              <button
                type="button"
                className={`finishing-modal-tab ${activeSubTab === 1 ? 'active' : ''}`}
                onClick={() => setActiveSubTab(1)}
              >
                <span>1</span>
                <div>
                  <strong>Cek Preview &amp; Daftar Item</strong>
                  <small>Nama item, ukuran P × L, qty &amp; jenis finishing</small>
                </div>
              </button>
              <button
                type="button"
                className={`finishing-modal-tab ${activeSubTab === 2 ? 'active' : ''}`}
                onClick={() => setActiveSubTab(2)}
              >
                <span>2</span>
                <div>
                  <strong>{detail.status === 'siap_diambil' ? 'Isi Penerima & Foto Bukti' : 'Bukti Serah Terima'}</strong>
                  <small>{detail.status === 'siap_diambil' ? 'Nama pengambil, catatan & bukti serah terima' : 'Catatan & dokumentasi pengambilan'}</small>
                </div>
              </button>
            </div>

            {activeSubTab === 1 ? (
              <div className="stack">
                {/* Admin Payment Summary */}
                {isAdmin && (
                  <div className={`pickup-finance-box ${detail.payment_status === 'lunas' ? 'lunas' : 'unpaid'}`}>
                    <div>
                      <span>Total Tagihan</span>
                      <strong className="money">{rp(detail.total)}</strong>
                    </div>
                    <div>
                      <span>Sudah Dibayar</span>
                      <strong className="money text-green">{rp(detail.paid)}</strong>
                    </div>
                    <div>
                      <span>Sisa Tagihan</span>
                      <strong className={`money ${Number(detail.remaining) > 0 ? 'text-danger' : 'text-green'}`}>
                        {rp(detail.remaining)}
                      </strong>
                    </div>
                    {detail.payment_status !== 'lunas' && (
                      <div className="pickup-finance-warn">
                        <AlertTriangle size={15} />
                        <span>Order belum lunas. Pastikan pembayaran diselesaikan atau disetujui sebelum serah terima.</span>
                      </div>
                    )}
                    <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<ExternalLink size={14} />}
                        onClick={() => { closeOrderModal(); navigate(`/orders/${detail.id}`); }}
                      >
                        Buka Detail Order Lengkap
                      </Button>
                    </div>
                  </div>
                )}

                {/* Preview Gallery */}
                <div>
                  <div className="section-mini-head">
                    <strong><ImageIcon size={15} /> Preview Gambar Hasil / Desain</strong>
                    <span className="muted small">Klik gambar untuk memperbesar</span>
                  </div>
                  {previewGallery.length === 0 ? (
                    <div className="pickup-preview-empty">
                      <ImageIcon size={20} />
                      <span>Tidak ada preview gambar tersimpan untuk order ini.</span>
                    </div>
                  ) : (
                    <div className="pickup-preview-grid">
                      {previewGallery.map((img) => (
                        <button
                          key={img.url}
                          type="button"
                          className="pickup-preview-card"
                          onClick={() => setZoomPhoto({ url: img.url, title: `${detail.no_nota} — ${img.label}` })}
                        >
                          <img src={img.url} alt={img.label} />
                          <span>{img.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Item Checklist Table */}
                <div>
                  <div className="section-mini-head">
                    <strong><Package size={15} /> Daftar Item Pesanan ({detail.items?.length || 0})</strong>
                    {!isAdmin && <span className="muted small">Harga disembunyikan untuk peran produksi</span>}
                  </div>
                  <div className="table-wrap">
                    <table className="table compact">
                      <thead>
                        <tr>
                          <th>Nama Item</th>
                          <th>Ukuran (P × L)</th>
                          <th className="right">Qty</th>
                          <th>Jenis Finishing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detail.items || []).map((item) => {
                          const hasSize = item.product_category === 'meteran' || Number(item.width_m) > 0 || Number(item.height_m) > 0;
                          return (
                            <tr key={item.id}>
                              <td>
                                <strong>{item.name}</strong>
                                {item.notes && <div className="muted small">{item.notes}</div>}
                              </td>
                              <td className="mono">
                                {hasSize ? `${item.width_m} m × ${item.height_m} m` : 'Satuan'}
                              </td>
                              <td className="right money"><strong>{item.qty}</strong></td>
                              <td>{item.finishing_name || <span className="muted">Tanpa finishing</span>}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : detail.status === 'siap_diambil' ? (
              <form className="stack" onSubmit={handleSubmit}>
                <div className={isAdmin ? 'form-grid-2' : 'stack-sm'}>
                  <Field label="Nama Pengambil / Penerima" required>
                    <input
                      className="input"
                      placeholder="Masukkan nama lengkap penerima pesanan…"
                      value={pickupName}
                      onChange={(e) => setPickupName(e.target.value)}
                      required
                    />
                  </Field>
                  {isAdmin && (
                    <Field label="No. HP Penerima (opsional)">
                      <input
                        className="input"
                        placeholder="08xxxxxxxxxx"
                        value={pickupPhone}
                        onChange={(e) => setPickupPhone(e.target.value)}
                      />
                    </Field>
                  )}
                </div>

                <Field label="Catatan Serah Terima (opsional)">
                  <textarea
                    className="input"
                    rows={2}
                    placeholder="Contoh: Pesanan diterima lengkap sesuai qty & ukuran…"
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                  />
                </Field>

                <Field label="Foto Bukti Pengambilan" required>
                  <input
                    ref={storageInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleSelectedFile(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleSelectedFile(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />

                  <div
                    className={`pickup-upload-box ${isDragging ? 'dragover' : ''}`}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                  >
                    {photoPreview ? (
                      <div className="pickup-photo-preview">
                        <img
                          src={photoPreview}
                          alt="Preview bukti pengambilan"
                          onClick={() => setZoomPhoto({ url: photoPreview, title: `Preview Bukti — ${detail.no_nota}` })}
                          style={{ cursor: 'pointer' }}
                        />
                        <div className="stack-sm">
                          <div className="small"><strong>{photo?.name}</strong></div>
                          <div className="pickup-photo-actions">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={<FolderOpen size={14} />}
                              onClick={() => storageInputRef.current?.click()}
                            >
                              Pilih dari Storage HP
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={<Camera size={14} />}
                              onClick={() => cameraInputRef.current?.click()}
                            >
                              Foto Langsung
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleSelectedFile(null)}
                            >
                              Hapus
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="pickup-drop-zone">
                        <Upload size={24} />
                        <strong>Seret &amp; Lepas (Drag &amp; Drop) foto bukti ke sini</strong>
                        <span className="muted small">Atau pilih metode unggah di bawah ini:</span>
                        <div className="pickup-upload-triggers">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            icon={<FolderOpen size={15} />}
                            onClick={() => storageInputRef.current?.click()}
                          >
                            Pilih dari Storage HP / File
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            icon={<Camera size={15} />}
                            onClick={() => cameraInputRef.current?.click()}
                          >
                            Foto Langsung (Kamera)
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </Field>
              </form>
            ) : (
              <div className="pickup-done-box">
                <div className="section-mini-head">
                  <strong><CheckCircle2 size={16} className="text-green" /> Pesanan Sudah Diambil</strong>
                  <span className="muted small">{fmtDateTime(detail.picked_up_at || detail.completed_at)}</span>
                </div>
                <div className="pickup-done-grid">
                  <div>
                    <span className="muted small">Nama Pengambil / Penerima</span>
                    <div><strong>{detail.pickup_name || '-'}</strong></div>
                    {isAdmin && detail.pickup_phone && (
                      <div className="muted small">{detail.pickup_phone}</div>
                    )}
                    {detail.pickup_note && (
                      <p className="muted small" style={{ marginTop: 6 }}>Catatan: {detail.pickup_note}</p>
                    )}
                  </div>
                  {detail.pickup_photo && (
                    <button
                      type="button"
                      className="pickup-proof-thumb"
                      onClick={() => setZoomPhoto({ url: detail.pickup_photo!, title: `Bukti Serah Terima ${detail.no_nota}` })}
                    >
                      <img src={detail.pickup_photo} alt="Bukti serah terima" />
                      <span>Klik untuk perbesar</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {zoomPhoto && (
        <div className="lightbox" onClick={() => setZoomPhoto(null)}>
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <strong>{zoomPhoto.title}</strong>
              <button type="button" className="icon-btn" onClick={() => setZoomPhoto(null)}><X size={18} /></button>
            </div>
            <img src={zoomPhoto.url} alt={zoomPhoto.title} />
          </div>
        </div>
      )}

      <ScanNotaModal
        open={qrScanOpen}
        onClose={() => setQrScanOpen(false)}
        defaultMode="camera"
        pickupMode
        onPickOrder={handleScannedOrder}
      />
    </div>
  );
}
