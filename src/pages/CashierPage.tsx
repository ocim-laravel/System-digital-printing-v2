import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BadgeCheck, Banknote, CheckCircle2, Download, RefreshCw, ShieldCheck, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import { fmtDate, rp, todayISO } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, Empty, ErrorState, Field, PageHeader, PageLoader, Thumb } from '../components/ui';

interface PaymentRow {
  id: number; order_id: number; no_nota?: string; customer_name?: string; customer_company?: string;
  amount: number; method: string; date: string; note?: string | null; proof_url?: string | null;
  status: 'aktif' | 'void'; verified?: number; verified_by?: number | null; verified_at?: string | null;
  user_name?: string; void_reason?: string | null;
}
interface Summary {
  date: string; gross_total: number; void_total: number; count: number;
  by_method: { Tunai: number; Transfer: number; QRIS: number };
  payments: PaymentRow[];
}
interface Closing {
  id: number; date: string; opening_cash: number; cash_in: number; non_cash: number;
  expected_cash: number; actual_cash: number; difference: number; note?: string | null;
  closed_by_name?: string | null; closed_at?: string | null;
}
interface PiutangOrder {
  id: number; no_nota: string; status: string; payment_status: string; total: number; paid: number; remaining: number;
  due_date?: string | null; deadline?: string | null; customer_name: string; customer_company?: string; days_overdue: number;
}
interface PiutangData { total: number; count: number; overdue_count: number; overdue_total: number; orders: PiutangOrder[]; }

export default function CashierPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [date, setDate] = useState(todayISO());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [closing, setClosing] = useState<Closing | null>(null);
  const [piutang, setPiutang] = useState<PiutangData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [closingForm, setClosingForm] = useState({ opening_cash: '0', actual_cash: '0', note: '' });
  const [lastSync, setLastSync] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoadError('');
    try {
      const [closingRes, piutangRes] = await Promise.all([
        api<{ date: string; closing: Closing | null; summary: Summary }>(`/api/cashier/closing?date=${date}`),
        api<PiutangData>('/api/cashier/piutang'),
      ]);
      setSummary(closingRes.summary);
      setClosing(closingRes.closing);
      if (closingRes.closing) {
        setClosingForm({
          opening_cash: String(closingRes.closing.opening_cash),
          actual_cash: String(closingRes.closing.actual_cash),
          note: closingRes.closing.note || '',
        });
      } else {
        setClosingForm((prev) => ({ ...prev, opening_cash: prev.opening_cash || '0', actual_cash: prev.actual_cash || '0', note: '' }));
      }
      setPiutang(piutangRes);
      setLastSync(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (error) {
      if (!silent) setLoadError((error as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [date]);

  useEffect(() => { void load(); }, [load]);

  useRealtime((event) => {
    if (['payment:changed', 'order:changed'].includes(event.type)) {
      window.setTimeout(() => { void load(true); }, 300);
    }
  }, [load]);

  const verify = async (payment: PaymentRow, verified: boolean) => {
    setBusy(`verify-${payment.id}`);
    try {
      await api(`/api/payments/${payment.id}/verify`, { method: 'PUT', body: JSON.stringify({ verified }) });
      toast.success(verified ? 'Pembayaran diverifikasi' : 'Verifikasi dibatalkan', `${payment.no_nota || payment.id} • ${rp(payment.amount)}`);
      await load(true);
    } catch (error) {
      toast.error('Gagal verifikasi', (error as Error).message);
    } finally { setBusy(''); }
  };

  const downloadReceipt = async (payment: PaymentRow) => {
    try {
      await apiDownload(`/api/payments/${payment.id}/receipt.pdf`, `kwitansi-${payment.no_nota || payment.id}.pdf`);
    } catch (error) {
      toast.error('Gagal unduh kwitansi', (error as Error).message);
    }
  };

  const opening = Number(closingForm.opening_cash || 0);
  const actual = Number(closingForm.actual_cash || 0);
  const expected = opening + Number(summary?.by_method.Tunai || 0);
  const difference = actual - expected;

  const saveClosing = async () => {
    if (closingForm.opening_cash === '' || closingForm.actual_cash === '') {
      toast.warning('Isi kas awal dan kas aktual');
      return;
    }
    setBusy('closing');
    try {
      await api('/api/cashier/closing', {
        method: 'POST',
        body: JSON.stringify({
          date, opening_cash: opening, actual_cash: actual, note: closingForm.note,
        }),
      });
      toast.success('Closing kas disimpan', `Selisih ${rp(difference)}`);
      await load(true);
    } catch (error) {
      toast.error('Gagal closing kas', (error as Error).message);
    } finally { setBusy(''); }
  };

  if (loading) return <PageLoader label="Memuat kasir & piutang..." />;
  if (loadError || !summary) return <ErrorState message={loadError || 'Data kasir tidak tersedia'} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Keuangan"
        title="Kasir & Piutang"
        subtitle="Kas harian, verifikasi bukti pembayaran, kwitansi PDF, closing kas, dan daftar piutang."
        actions={(
          <div className="row-gap">
            <span className="muted small">Diperbarui {lastSync || '-'}</span>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={15} />} onClick={() => { void load(true); }}>Muat ulang</Button>
          </div>
        )}
      />

      <div className="filter-bar">
        <label className="date-field">Tanggal <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></label>
        <span className="muted small">{summary.count} transaksi aktif • void {rp(summary.void_total)}</span>
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-teal"><div className="stat-icon"><Banknote size={20} /></div><div className="stat-body"><span className="stat-label">Total masuk ({date})</span><strong className="stat-value">{rp(summary.gross_total)}</strong><span className="stat-sub">{summary.count} pembayaran aktif</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Tunai</span><strong className="stat-value">{rp(summary.by_method.Tunai)}</strong><span className="stat-sub">Masuk laci kas</span></div></div>
        <div className="stat-card stat-blue"><div className="stat-icon"><ShieldCheck size={20} /></div><div className="stat-body"><span className="stat-label">Transfer + QRIS</span><strong className="stat-value">{rp(summary.by_method.Transfer + summary.by_method.QRIS)}</strong><span className="stat-sub">{rp(summary.by_method.Transfer)} transfer • {rp(summary.by_method.QRIS)} QRIS</span></div></div>
        <div className="stat-card stat-amber"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Piutang berjalan</span><strong className="stat-value">{rp(piutang?.total || 0)}</strong><span className="stat-sub">{piutang?.count || 0} nota • {piutang?.overdue_count || 0} lewat tempo</span></div></div>
      </div>

      <div className="cashier-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <h3><Banknote size={17} /> Pembayaran Hari Ini</h3>
              <p>Verifikasi bukti transfer/QRIS dan unduh kwitansi pembayaran PDF.</p>
            </div>
          </div>
          {summary.payments.length === 0 ? (
            <Empty icon={<Wallet size={28} />} title="Belum ada pembayaran" message={`Tidak ada transaksi pada ${fmtDate(date)}.`} />
          ) : (
            <div className="table-wrap">
              <table className="table" style={{ minWidth: 760 }}>
                <thead><tr><th>Nota / Pelanggan</th><th>Metode</th><th>Nominal</th><th>Status</th><th>Bukti</th><th /></tr></thead>
                <tbody>
                  {summary.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <button type="button" className="link-strong" onClick={() => navigate(`/orders/${payment.order_id}`)}>{payment.no_nota}</button>
                        <div className="cell-sub">{payment.customer_name}{payment.customer_company ? ` • ${payment.customer_company}` : ''}</div>
                        {payment.note && <div className="cell-sub">{payment.note}</div>}
                      </td>
                      <td>{payment.method}<div className="cell-sub">{payment.user_name || '-'}</div></td>
                      <td className="money">{rp(payment.amount)}</td>
                      <td>
                        <div className="cashier-verify">
                          {payment.status === 'void'
                            ? <Badge tone="red">Void</Badge>
                            : payment.verified
                              ? <Badge tone="green" dot>Terverifikasi</Badge>
                              : <Badge tone="amber" dot>Belum verifikasi</Badge>}
                          {payment.status === 'void' && payment.void_reason && <span className="cell-sub">{payment.void_reason}</span>}
                        </div>
                      </td>
                      <td>{payment.proof_url ? <Thumb src={payment.proof_url} alt="Bukti bayar" size={36} /> : '-'}</td>
                      <td className="row-action">
                        {payment.status !== 'void' && (
                          <Button size="sm" variant={payment.verified ? 'ghost' : 'soft'} icon={<BadgeCheck size={13} />} loading={busy === `verify-${payment.id}`} onClick={() => verify(payment, !payment.verified)}>
                            {payment.verified ? 'Batalkan' : 'Verifikasi'}
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" icon={<Download size={13} />} onClick={() => downloadReceipt(payment)}>Kwitansi</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card stack">
          <div className="card-head">
            <div>
              <h3><CheckCircle2 size={17} /> Closing Kas Harian</h3>
              <p>Hitung kas fisik laci dibanding sistem untuk tanggal {fmtDate(date)}.</p>
            </div>
            {closing && <Badge tone={Math.abs(Number(closing.difference)) < 0.01 ? 'green' : 'amber'}>Sudah closing</Badge>}
          </div>
          <Field label="Kas awal / saldo laci (Rp)">
            <input className="input" type="number" min="0" value={closingForm.opening_cash} onChange={(e) => setClosingForm({ ...closingForm, opening_cash: e.target.value })} />
          </Field>
          <Field label="Kas aktual di laci (Rp)">
            <input className="input" type="number" min="0" value={closingForm.actual_cash} onChange={(e) => setClosingForm({ ...closingForm, actual_cash: e.target.value })} />
          </Field>
          <div className="stack-tight">
            <div className="cc-item" style={{ cursor: 'default' }}><span>Kas awal</span><b>{rp(opening)}</b></div>
            <div className="cc-item" style={{ cursor: 'default' }}><span>Tunai masuk</span><b>{rp(summary.by_method.Tunai)}</b></div>
            <div className="cc-item" style={{ cursor: 'default' }}><span>Kas seharusnya</span><b>{rp(expected)}</b></div>
            <div className="cc-item" style={{ cursor: 'default' }}>
              <span>Selisih (aktual − seharusnya)</span>
              <b className={Math.abs(difference) < 0.01 ? 'text-success' : 'text-danger'}>{rp(difference)}</b>
            </div>
          </div>
          <Field label="Catatan closing">
            <input className="input" value={closingForm.note} onChange={(e) => setClosingForm({ ...closingForm, note: e.target.value })} placeholder="Contoh: selisih karena kembalian" />
          </Field>
          {closing && (
            <p className="muted small">
              Closing terakhir oleh {closing.closed_by_name || '-'}{closing.closed_at ? ` • ${closing.closed_at.slice(0, 16)}` : ''}
            </p>
          )}
          <Button icon={<CheckCircle2 size={15} />} loading={busy === 'closing'} onClick={saveClosing}>Simpan Closing Kas</Button>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h3><Wallet size={17} /> Daftar Piutang</h3>
            <p>Total {rp(piutang?.total || 0)} dari {piutang?.count || 0} nota; lewat tempo {rp(piutang?.overdue_total || 0)} ({piutang?.overdue_count || 0} nota).</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('/billing')}>Buka Tagihan &amp; Nota</Button>
        </div>
        {(piutang?.orders || []).length === 0 ? (
          <Empty icon={<CheckCircle2 size={28} />} title="Tidak ada piutang" message="Semua nota pelanggan sudah lunas." />
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 760 }}>
              <thead><tr><th>Nota</th><th>Pelanggan</th><th>Status</th><th>Total</th><th>Sisa</th><th>Jatuh tempo</th><th /></tr></thead>
              <tbody>
                {piutang!.orders.map((order) => (
                  <tr key={order.id}>
                    <td><button type="button" className="link-strong" onClick={() => navigate(`/orders/${order.id}`)}>{order.no_nota}</button></td>
                    <td><strong>{order.customer_name}</strong><div className="cell-sub">{order.customer_company || '-'}</div></td>
                    <td><Badge tone={order.payment_status === 'dp' ? 'blue' : 'amber'}>{order.payment_status === 'dp' ? 'DP' : 'Belum lunas'}</Badge></td>
                    <td className="money">{rp(order.total)}</td>
                    <td className="money text-danger">{rp(order.remaining)}</td>
                    <td>
                      {order.due_date || order.deadline ? fmtDate(order.due_date || order.deadline) : '-'}
                      {order.days_overdue > 0 && <div className="cell-sub text-danger">Lewat {order.days_overdue} hari</div>}
                    </td>
                    <td className="row-action">
                      <Button size="sm" variant="soft" onClick={() => navigate('/billing')}>Bayar</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
