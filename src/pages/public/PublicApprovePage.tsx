import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle, BadgeCheck, CheckCircle2, Clock, ExternalLink, FileImage, MessageCircle,
  PencilRuler, RefreshCw, Ruler, Send, ShieldCheck, X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { fmtDate, fmtDateTime, rp } from '../../lib/format';
import PublicShell, { type CompanyInfo } from '../../components/PublicShell';

interface PublicItem {
  id: number; name: string; qty: number; width_m: number; height_m: number; unit_price: number;
  subtotal: number; notes?: string; status: string; preview_url?: string; finishing_name?: string;
  gross_width_m?: number; gross_height_m?: number; revision_count?: number;
}
interface PublicPreview {
  id: number;
  file_url: string;
  note?: string | null;
  version: number;
  is_active: number;
  created_at: string;
}
interface PublicOrder {
  id: number; no_nota: string; status: string; payment_status: string; design_status: string;
  total: number; paid: number; remaining: number; approval_token: string;
  approved_name?: string; approved_at?: string; revision_note?: string; design_brief?: string;
  deadline?: string; created_at: string;
  preview_active?: PublicPreview | null;
  previews?: PublicPreview[];
  customer: { name: string; phone: string; company?: string };
  items: PublicItem[];
  revisions: Array<{ id: number; note: string; requested_by?: string; status: string; created_at: string }>;
  links: { self: string; approval: string; pdf: string };
}
interface ApproveData { order: PublicOrder; company: CompanyInfo }

export default function PublicApprovePage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<ApproveData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'view' | 'revision'>('view');
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [busy, setBusy] = useState('');
  const [flash, setFlash] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api<ApproveData>(`/api/public/order/${token}`);
      setData(result);
      setName((prev) => prev || result.order.customer.name || '');
    } catch (err) {
      setError((err as Error).message);
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const order = data?.order;
  const pending = order ? ['menunggu_acc', 'revisi'].includes(order.design_status) : false;
  const approved = order?.design_status === 'disetujui';
  const locked = order ? ['siap_cetak', 'antrean_cetak', 'proses_cetak', 'antrean_finishing', 'proses_finishing', 'siap_diambil', 'selesai'].includes(order.status) : false;

  const activePreview = order?.preview_active || null;
  const previewHistory = order?.previews || [];
  const missingPreview = useMemo(
    () => (activePreview?.file_url ? [] : (order?.items || []).filter((item) => !item.preview_url)),
    [order, activePreview],
  );

  const submitApprove = async () => {
    if (!order) return;
    if (!name.trim()) return;
    setBusy('approve');
    try {
      await api(`/api/public/order/${token}/approve`, { method: 'POST', body: JSON.stringify({ name }) });
      setConfirmApprove(false);
      setFlash('Desain berhasil disetujui. Terima kasih! Pesanan akan segera masuk proses produksi.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(''); }
  };

  const submitRevision = async () => {
    if (!order) return;
    if (note.trim().length < 3) return;
    setBusy('revision');
    try {
      await api(`/api/public/order/${token}/revision`, { method: 'POST', body: JSON.stringify({ name, note }) });
      setNote('');
      setMode('view');
      setFlash('Permintaan revisi terkirim. Tim desain akan segera mengerjakan dan mengirim preview baru.');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(''); }
  };

  if (loading) {
    return <PublicShell company={{ name: 'Reffo Digital Printing' }}><div className="public-loading">Memuat preview desain…</div></PublicShell>;
  }

  if (error || !order || !data) {
    return (
      <PublicShell company={{ name: 'Reffo Digital Printing' }}>
        <div className="public-error">
          <ShieldCheck size={40} />
          <h1>Link persetujuan tidak valid</h1>
          <p>{error || 'Link sudah kedaluwarsa atau tidak ditemukan.'}</p>
          <p className="muted">Silakan hubungi admin untuk mendapatkan link ACC terbaru.</p>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell company={data.company} wide>
      <section className="approve-hero">
        <div>
          <span className="portal-eyebrow"><BadgeCheck size={14} /> Persetujuan Desain</span>
          <h1>{approved ? 'Desain telah disetujui' : 'Tinjau desain Anda'}</h1>
          <p>Nota <b>{order.no_nota}</b> • {order.customer.name}{order.customer.company ? ` • ${order.customer.company}` : ''}</p>
        </div>
        <div className="approve-status">
          {approved ? <span className="badge badge-green"><CheckCircle2 size={13} /> Disetujui</span>
            : pending ? <span className="badge badge-amber"><Clock size={13} /> Menunggu persetujuan</span>
              : <span className={`badge badge-${order.design_status === 'revisi' ? 'orange' : 'gray'}`}>{order.design_status}</span>}
          <a className="text-link" href={order.links.self}><ExternalLink size={13} /> Portal pelanggan</a>
        </div>
      </section>

      {flash && <div className="public-flash"><CheckCircle2 size={18} /><div><strong>Berhasil</strong><p>{flash}</p></div><button onClick={() => setFlash('')}><X size={15} /></button></div>}

      {approved && (
        <div className="approve-approved">
          <CheckCircle2 size={26} />
          <div>
            <strong>Desain disetujui</strong>
            <p>Disetujui oleh {order.approved_name || order.customer.name}{order.approved_at ? ` pada ${fmtDateTime(order.approved_at)}` : ''}. Tim produksi akan menyiapkan file cetak.</p>
          </div>
        </div>
      )}

      {!approved && !pending && !locked && (
        <div className="public-flash amber"><Clock size={18} /><div><strong>Desain belum siap</strong><p>Preview desain belum diunggah oleh desainer. Silakan cek kembali nanti.</p></div></div>
      )}

      {locked && !approved && (
        <div className="public-flash amber"><AlertTriangle size={18} /><div><strong>Order sudah masuk produksi</strong><p>Desain tidak dapat diubah lagi. Hubungi admin jika ada kendala.</p></div></div>
      )}

      <div className="approve-grid">
        <section className="approve-previews">
          <div className="portal-section-head">
            <div>
              <h2>Preview Desain {activePreview ? `Terbaru (v${activePreview.version})` : ''}</h2>
              <p>Periksa ukuran, teks, warna, dan tata letak sebelum menyetujui.</p>
            </div>
            {activePreview && (
              <span className={`badge badge-${activePreview.version > 1 ? 'teal' : 'blue'}`}>
                {activePreview.version > 1 ? `Hasil Revisi • v${activePreview.version}` : `Versi ${activePreview.version}`}
              </span>
            )}
          </div>

          {activePreview && (
            <article className="approve-preview approve-active-card">
              <div className="approve-preview-head">
                <div>
                  <strong>Preview Aktif {activePreview.version > 1 ? `(Hasil Revisi v${activePreview.version})` : `(v${activePreview.version})`}</strong>
                  <span>Diunggah {fmtDateTime(activePreview.created_at)}</span>
                </div>
                <span className="badge badge-green">Versi Terbaru</span>
              </div>
              <a className="approve-image" href={activePreview.file_url} target="_blank" rel="noreferrer">
                <img src={activePreview.file_url} alt={`Preview v${activePreview.version}`} />
                <span>Klik untuk memperbesar</span>
              </a>
              {activePreview.note && <p className="approve-item-note">Catatan desainer: {activePreview.note}</p>}
              {previewHistory.length > 1 && (
                <div className="approve-history">
                  <span className="approve-history-label">Riwayat versi preview ({previewHistory.length})</span>
                  <div className="preview-history">
                    {previewHistory.map((pv) => (
                      <a
                        key={pv.id}
                        href={pv.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className={`preview-history-item ${Number(pv.is_active) === 1 ? 'active' : ''}`}
                        title={`Buka preview v${pv.version}`}
                      >
                        <img src={pv.file_url} alt={`Preview v${pv.version}`} />
                        <span>v{pv.version}{Number(pv.is_active) === 1 ? ' • aktif' : ''}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </article>
          )}

          {order.items.map((item) => {
            const itemPreview = activePreview?.file_url || item.preview_url;
            return (
              <article className="approve-preview" key={item.id}>
                <div className="approve-preview-head">
                  <div><strong>{item.name}</strong><span>{item.qty} qty • {Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : 'satuan'} • {item.finishing_name || 'tanpa finishing'}</span></div>
                  {item.revision_count ? <span className="badge badge-orange">{item.revision_count}× revisi</span> : null}
                </div>
                {itemPreview ? (
                  <a className="approve-image" href={itemPreview} target="_blank" rel="noreferrer">
                    <img src={itemPreview} alt={item.name} />
                    <span>{activePreview ? `v${activePreview.version} • Klik untuk memperbesar` : 'Klik untuk memperbesar'}</span>
                  </a>
                ) : (
                  <div className="approve-image empty"><FileImage size={36} /><span>Preview belum tersedia</span></div>
                )}
                <div className="approve-preview-meta">
                  <span><Ruler size={13} /> Netto {Number(item.width_m) > 0 ? `${item.width_m} × ${item.height_m} m` : 'satuan'}</span>
                  {Number(item.gross_width_m) > 0 && <span>Dengan finishing {item.gross_width_m} × {item.gross_height_m} m</span>}
                  <span>{rp(item.subtotal)}</span>
                </div>
                {item.notes && <p className="approve-item-note">{item.notes}</p>}
              </article>
            );
          })}
          {order.design_brief && (
            <div className="approve-brief"><strong>Brief desain</strong><p>{order.design_brief}</p></div>
          )}
        </section>

        <aside className="approve-side">
          <section className="approve-card">
            <h3>Ringkasan Order</h3>
            <div className="approve-info"><span>Nota</span><b>{order.no_nota}</b></div>
            <div className="approve-info"><span>Tanggal order</span><b>{fmtDate(order.created_at)}</b></div>
            <div className="approve-info"><span>Deadline</span><b>{order.deadline ? fmtDate(order.deadline) : '—'}</b></div>
            <div className="approve-info"><span>Jumlah item</span><b>{order.items.length} item</b></div>
            <div className="approve-info"><span>Total</span><b>{rp(order.total)}</b></div>
            <div className="approve-info"><span>Sisa tagihan</span><b className={Number(order.remaining) > 0 ? 'text-danger' : 'text-green'}>{rp(order.remaining)}</b></div>
            <div className="approve-info"><span>Status produksi</span><b>{order.status.replace(/_/g, ' ')}</b></div>
          </section>

          {pending && (
            <section className="approve-card sticky">
              <h3>Keputusan Anda</h3>
              {missingPreview.length > 0 && (
                <div className="public-flash amber small"><AlertTriangle size={15} /><div><p>Preview belum lengkap untuk: {missingPreview.map((i) => i.name).join(', ')}.</p></div></div>
              )}
              {mode === 'view' ? (
                <>
                  <p className="approve-copy">Jika desain sudah sesuai, setujui untuk melanjutkan produksi. Jika ada yang perlu diperbaiki, ajukan revisi dengan detail yang jelas.</p>
                  <button className="btn btn-primary btn-lg full" disabled={missingPreview.length > 0} onClick={() => setConfirmApprove(true)}>
                    <CheckCircle2 size={17} /> Setujui Desain
                  </button>
                  <button className="btn btn-secondary btn-md full" onClick={() => setMode('revision')}>
                    <PencilRuler size={15} /> Minta Revisi
                  </button>
                </>
              ) : (
                <>
                  <label className="field"><span className="field-label">Detail revisi <b>*</b></span>
                    <textarea className="input textarea" rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: teks alamat kurang jelas, warna background diganti biru, logo diperbesar..." />
                  </label>
                  <button className="btn btn-primary btn-md full" disabled={note.trim().length < 3 || busy === 'revision'} onClick={submitRevision}>
                    <Send size={15} /> {busy === 'revision' ? 'Mengirim…' : 'Kirim Permintaan Revisi'}
                  </button>
                  <button className="btn btn-ghost btn-sm full" onClick={() => { setMode('view'); setNote(''); }}>Batal</button>
                </>
              )}
              <div className="approve-help"><MessageCircle size={14} /><span>Butuh diskusi? Hubungi admin melalui WhatsApp yang tertera pada nota.</span></div>
            </section>
          )}

          {order.revisions.length > 0 && (
            <section className="approve-card">
              <h3>Riwayat Revisi</h3>
              {order.revisions.map((rev) => (
                <div className="portal-revision" key={rev.id}>
                  <span className={`badge badge-${rev.status === 'selesai' ? 'green' : 'amber'}`}>{rev.status}</span>
                  <div><p>{rev.note}</p><small>{rev.requested_by || 'Pelanggan'} • {fmtDateTime(rev.created_at)}</small></div>
                </div>
              ))}
            </section>
          )}

          <section className="approve-card">
            <h3>Informasi</h3>
            <p className="muted small">Dengan menyetujui desain, Anda menyatakan bahwa teks, ukuran, warna, dan tata letak sudah benar. Perubahan setelah produksi dimulai tidak dapat dilakukan.</p>
            <button className="btn btn-ghost btn-sm full" onClick={load}><RefreshCw size={14} /> Muat ulang halaman</button>
          </section>
        </aside>
      </div>

      {confirmApprove && (
        <div className="public-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmApprove(false); }}>
          <div className="public-modal">
            <div className="public-modal-head"><h2>Konfirmasi Persetujuan</h2><button onClick={() => setConfirmApprove(false)}><X size={18} /></button></div>
            <p>Pastikan seluruh preview desain sudah Anda periksa. Masukkan nama penyetuju sebagai konfirmasi.</p>
            <label className="field"><span className="field-label">Nama penyetuju</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" />
            </label>
            <div className="public-modal-actions">
              <button className="btn btn-secondary btn-md" onClick={() => setConfirmApprove(false)}>Batal</button>
              <button className="btn btn-primary btn-md" disabled={!name.trim() || busy === 'approve'} onClick={submitApprove}>
                <CheckCircle2 size={15} /> {busy === 'approve' ? 'Menyimpan…' : 'Ya, Setujui Desain'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PublicShell>
  );
}
