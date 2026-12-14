import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BadgeCheck, CheckCircle2, Clock, ExternalLink, RefreshCw, Wallet, XCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Order, Payroll } from '../lib/types';
import { fmtDate, monthLabel, relativeTime, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Avatar, Badge, Button, Empty, OrderStatusBadge, PageHeader, ErrorState, PageLoader,
} from '../components/ui';

interface ApprovalData {
  payrolls: Payroll[];
  orders: Order[];
  pending: number;
}

export default function ApprovalsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<ApprovalData>({ payrolls: [], orders: [], pending: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setData(await api<ApprovalData>('/api/approvals'));
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat persetujuan', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const decide = async (payroll: Payroll, approve: boolean) => {
    setBusy(`${approve ? 'ok' : 'no'}-${payroll.id}`);
    try {
      await api(`/api/payrolls/${payroll.id}/approve`, { method: 'POST', body: JSON.stringify({ approve }) });
      toast.success(approve ? 'Payroll disetujui' : 'Payroll ditolak', `${payroll.user_name} • ${monthLabel(payroll.period)}`);
      await load();
    } catch (error) {
      toast.error('Gagal memproses', (error as Error).message);
    } finally { setBusy(''); }
  };

  if (loading) return <PageLoader label="Memuat daftar persetujuan..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const payrollTotal = data.payrolls.reduce((sum, p) => sum + Number(p.total), 0);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Persetujuan Owner"
        title="Approval Center"
        subtitle="Tinjau payroll yang diajukan admin dan order yang membutuhkan perhatian."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-amber"><div className="stat-icon"><BadgeCheck size={20} /></div><div className="stat-body"><span className="stat-label">Payroll menunggu</span><strong className="stat-value">{data.payrolls.length}</strong><span className="stat-sub">Total {rp(payrollTotal)}</span></div></div>
        <div className="stat-card stat-blue"><div className="stat-icon"><Clock size={20} /></div><div className="stat-body"><span className="stat-label">Order menunggu ACC desain</span><strong className="stat-value">{data.orders.length}</strong><span className="stat-sub">Perlu follow-up pelanggan</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Total persetujuan</span><strong className="stat-value">{data.payrolls.length + data.orders.length}</strong><span className="stat-sub">Item pada halaman ini</span></div></div>
        <div className="stat-card stat-teal"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Status owner</span><strong className="stat-value">Aktif</strong><span className="stat-sub">Akses laporan penuh</span></div></div>
      </div>

      <section className="card">
        <div className="card-head"><div><h3><Wallet size={17} /> Persetujuan Payroll</h3><p>Payroll yang diajukan admin untuk periode berjalan.</p></div><Badge tone="amber">{data.payrolls.length} pengajuan</Badge></div>
        {data.payrolls.length === 0 ? (
          <Empty icon={<BadgeCheck size={30} />} title="Tidak ada payroll menunggu" message="Semua pengajuan payroll sudah diproses." />
        ) : (
          <div className="approval-list">
            {data.payrolls.map((payroll) => (
              <article className="approval-card" key={payroll.id}>
                <div className="approval-head">
                  <Avatar name={payroll.user_name} size={40} />
                  <div>
                    <strong>{payroll.user_name}</strong>
                    <span>{payloadRole(payroll.role)} • {monthLabel(payroll.period)}</span>
                  </div>
                  <div className="approval-amount">
                    <span>Total gaji</span>
                    <b>{rp(payroll.total)}</b>
                  </div>
                </div>
                <div className="approval-breakdown">
                  <div><span>Gaji pokok</span><b>{rp(payroll.base_salary)}</b></div>
                  <div><span>Tunjangan</span><b className="text-green">+{rp(payroll.allowance)}</b></div>
                  <div><span>Potongan</span><b className="text-danger">−{rp(payroll.deduction)}</b></div>
                  <div><span>Diajukan</span><b>{relativeTime(payroll.created_at)}</b></div>
                </div>
                {payroll.note && <p className="approval-note">{payroll.note}</p>}
                <div className="approval-actions">
                  <Button size="sm" loading={busy === `ok-${payroll.id}`} icon={<CheckCircle2 size={14} />} onClick={() => decide(payroll, true)}>Setujui</Button>
                  <Button size="sm" variant="danger" loading={busy === `no-${payroll.id}`} icon={<XCircle size={14} />} onClick={() => decide(payroll, false)}>Tolak</Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head"><div><h3><Clock size={17} /> Order Menunggu ACC Desain</h3><p>Pantau order yang masih menunggu persetujuan pelanggan.</p></div><Badge tone="blue">{data.orders.length} order</Badge></div>
        {data.orders.length === 0 ? (
          <Empty icon={<CheckCircle2 size={30} />} title="Tidak ada order menunggu ACC" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nota</th><th>Pelanggan</th><th>Status</th><th>Item</th><th>Total</th><th>Masuk</th><th /></tr></thead>
              <tbody>
                {data.orders.map((order) => (
                  <tr key={order.id} className="clickable" onClick={() => navigate(`/orders/${order.id}`)}>
                    <td><strong>{order.no_nota}</strong></td>
                    <td>{order.customer_name}<div className="cell-sub">{order.customer_company || order.customer_phone}</div></td>
                    <td><OrderStatusBadge status={order.status} /></td>
                    <td>{order.item_count || order.items?.length || 0} item</td>
                    <td className="money">{rp(order.total)}</td>
                    <td>{fmtDate(order.created_at)}</td>
                    <td><ExternalLink size={16} /></td>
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

function payloadRole(role?: string) {
  const map: Record<string, string> = {
    super_admin: 'Super Admin', owner: 'Owner', admin: 'Admin', desainer: 'Desainer',
    operator_cetak: 'Operator Cetak', finishing: 'Finishing',
  };
  return map[role || ''] || role || 'Karyawan';
}
