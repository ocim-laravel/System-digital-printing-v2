import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2, ReceiptText, ShieldCheck, ShieldX, Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import { fmtDate, rp } from '../../lib/format';
import PublicShell from '../../components/PublicShell';

interface VerifyOrder {
  id: number; no_nota: string; status: string; payment_status: string;
  total: number; paid: number; remaining: number; created_at: string; due_date?: string;
  customer_name: string; customer_company?: string; customer_phone?: string;
}

export default function PublicVerifyPage() {
  const { no_nota = '' } = useParams();
  const [order, setOrder] = useState<VerifyOrder | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api<{ order: VerifyOrder }>(`/api/public/verify/${encodeURIComponent(no_nota)}`);
      setOrder(data.order);
    } catch (err) {
      setError((err as Error).message);
    } finally { setLoading(false); }
  }, [no_nota]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return <PublicShell company={{ name: 'Reffo Digital Printing' }}><div className="public-loading">Memverifikasi nota…</div></PublicShell>;
  }

  if (error || !order) {
    return (
      <PublicShell company={{ name: 'Reffo Digital Printing' }}>
        <div className="verify-page">
          <div className="verify-icon invalid"><ShieldX size={44} /></div>
          <h1>Nota tidak ditemukan</h1>
          <p>{error || 'Nomor nota tidak terdaftar pada sistem kami.'}</p>
          <p className="muted">Periksa kembali nomor nota atau hubungi admin Reffo Digital Printing.</p>
        </div>
      </PublicShell>
    );
  }

  const statusLabel: Record<string, string> = {
    baru: 'Order diterima', desain: 'Proses desain', menunggu_acc: 'Menunggu ACC', revisi: 'Revisi desain',
    siap_cetak: 'Siap cetak', antrean_cetak: 'Antrean cetak', proses_cetak: 'Proses cetak',
    antrean_finishing: 'Antrean finishing', proses_finishing: 'Proses finishing',
    siap_diambil: 'Siap diambil', selesai: 'Selesai', dibatalkan: 'Dibatalkan',
  };

  return (
    <PublicShell company={{ name: 'Reffo Digital Printing' }}>
      <div className="verify-page">
        <div className="verify-icon valid"><ShieldCheck size={44} /></div>
        <span className="verify-eyebrow">NOTA TERVERIFIKASI</span>
        <h1>{order.no_nota}</h1>
        <p className="verify-sub">Nota ini tercatat resmi pada sistem Reffo Digital Printing.</p>

        <div className="verify-card">
          <div className="verify-head"><CheckCircle2 size={18} /><strong>Data Nota Valid</strong><span className="badge badge-green">Asli</span></div>
          <div className="verify-row"><span>Pelanggan</span><b>{order.customer_name}</b></div>
          {order.customer_company && <div className="verify-row"><span>Perusahaan</span><b>{order.customer_company}</b></div>}
          {order.customer_phone && <div className="verify-row"><span>Kontak</span><b>{order.customer_phone}</b></div>}
          <div className="verify-row"><span>Tanggal nota</span><b>{fmtDate(order.created_at)}</b></div>
          <div className="verify-row"><span>Status produksi</span><b>{statusLabel[order.status] || order.status}</b></div>
          <div className="verify-row"><span>Status pembayaran</span><b className={order.payment_status === 'lunas' ? 'text-green' : 'text-amber'}>{order.payment_status === 'lunas' ? 'Lunas' : order.payment_status === 'dp' ? 'DP / sebagian' : 'Belum lunas'}</b></div>
          <div className="verify-row total"><span>Total nota</span><b>{rp(order.total)}</b></div>
          <div className="verify-row"><span>Dibayar</span><b>{rp(order.paid)}</b></div>
          <div className="verify-row"><span>Sisa</span><b>{rp(order.remaining)}</b></div>
        </div>

        <div className="verify-note"><ReceiptText size={15} /> <span>Untuk melihat detail lengkap dan status produksi, gunakan link portal pelanggan yang dikirimkan admin.</span></div>
        <div className="verify-wallet"><Wallet size={15} /> Pembayaran hanya sah jika dilakukan ke rekening/resmi {order.customer_company ? '' : ''}Reffo Digital Printing.</div>
      </div>
    </PublicShell>
  );
}
