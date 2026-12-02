import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, BadgeCheck, BarChart3, CalendarDays, CheckCircle2, Clock, Palette, Printer,
  RefreshCw, Scissors, TrendingUp, Users, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { fmtDate, ORDER_STATUS, rp, todayISO } from '../lib/format';
import {
  BarChart, Badge, Empty, PageHeader, PageLoader, ProgressBar,
} from '../components/ui';

interface ReportsData {
  range: { from: string; to: string };
  stats: {
    revenue: number; sales: number; orders: number; completed: number;
    outstanding: number; avg_order: number; payroll_paid: number;
  };
  by_day: Array<{ date: string; total: number }>;
  by_method: Array<{ method: string; total: number; count: number }>;
  top_products: Array<{ name: string; qty: number; omzet: number }>;
  staff: {
    designers: Array<{ name: string; jobs: number }>;
    operators: Array<{ name: string; jobs: number; used_m2: number; efficiency: number }>;
    finishers: Array<{ name: string; jobs: number }>;
  };
  pipeline: Array<{ status: string; total: number }>;
  attendance: Array<{ status: string; total: number }>;
}

const firstOfMonth = () => `${todayISO().slice(0, 7)}-01`;

export default function ReportsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setData(await api<ReportsData>(`/api/reports/summary?from=${from}&to=${to}`));
    } catch (error) {
      toast.error('Gagal memuat laporan', (error as Error).message);
    } finally { setLoading(false); }
  }, [from, to, toast]);

  useEffect(() => { load(); }, [load]);

  const chart = useMemo(() => (data?.by_day || []).map((item) => ({
    label: new Date(item.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
    value: Number(item.total),
  })), [data]);

  const totalPipeline = useMemo(() => (data?.pipeline || []).reduce((sum, row) => sum + Number(row.total), 0), [data]);
  const attendanceTotal = useMemo(() => (data?.attendance || []).reduce((sum, row) => sum + Number(row.total), 0), [data]);
  const compact = (value: number) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

  if (loading && !data) return <PageLoader label="Menyusun laporan..." />;
  if (!data) return <Empty title="Laporan tidak tersedia" />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Business Intelligence"
        title="Laporan & Analitik"
        subtitle="Performa penjualan, produksi, bahan, karyawan, dan pembayaran."
        actions={<>
          <label className="date-field"><CalendarDays size={16} /><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="date-field"><span>s/d</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={15} /><span>Terapkan</span></button>
        </>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-teal"><div className="stat-icon"><TrendingUp size={20} /></div><div className="stat-body"><span className="stat-label">Pendapatan diterima</span><strong className="stat-value">{rp(data.stats.revenue)}</strong><span className="stat-sub">Pembayaran {fmtDate(from)} – {fmtDate(to)}</span></div></div>
        <div className="stat-card stat-indigo"><div className="stat-icon"><BarChart3 size={20} /></div><div className="stat-body"><span className="stat-label">Nilai order</span><strong className="stat-value">{rp(data.stats.sales)}</strong><span className="stat-sub">{data.stats.orders} order</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Order selesai</span><strong className="stat-value">{data.stats.completed}</strong><span className="stat-sub">Rata-rata {rp(data.stats.avg_order)}</span></div></div>
        <div className="stat-card stat-amber"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Piutang berjalan</span><strong className="stat-value">{rp(data.stats.outstanding)}</strong><span className="stat-sub">Payroll dibayar {rp(data.stats.payroll_paid)}</span></div></div>
      </div>

      <div className="reports-grid">
        <section className="card">
          <div className="card-head"><div><h3><TrendingUp size={17} /> Arus Pembayaran</h3><p>Pembayaran harian dalam rentang laporan.</p></div><Badge tone="teal">{rp(data.stats.revenue)}</Badge></div>
          {chart.length ? <BarChart data={chart} height={190} format={compact} /> : <Empty icon={<TrendingUp size={26} />} title="Belum ada pembayaran" />}
        </section>

        <section className="card">
          <div className="card-head"><div><h3><Wallet size={17} /> Metode Pembayaran</h3><p>Distribusi transaksi.</p></div></div>
          <div className="method-list">
            {data.by_method.length === 0 && <Empty title="Belum ada data" />}
            {data.by_method.map((method) => {
              const percent = data.stats.revenue > 0 ? (Number(method.total) / data.stats.revenue) * 100 : 0;
              return (
                <div className="method-row" key={method.method}>
                  <div className="method-top"><strong>{method.method}</strong><span>{method.count} transaksi</span><b>{rp(method.total)}</b></div>
                  <div className="method-bar"><div style={{ width: `${Math.max(2, percent)}%` }} /></div>
                  <small>{percent.toFixed(1)}% dari pendapatan</small>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="reports-grid">
        <section className="card">
          <div className="card-head"><div><h3><BadgeCheck size={17} /> Produk Terlaris</h3><p>Berdasarkan omzet periode ini.</p></div></div>
          <div className="rank-list">
            {data.top_products.length === 0 && <Empty title="Belum ada produk terjual" />}
            {data.top_products.map((product, index) => (
              <div className="rank-item" key={product.name}>
                <span className={`rank-no rank-${index + 1}`}>{index + 1}</span>
                <div><strong>{product.name}</strong><span>{Number(product.qty)} qty</span></div>
                <b>{rp(product.omzet)}</b>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h3><Activity size={17} /> Pipeline Produksi</h3><p>Distribusi order per tahap.</p></div><Badge tone="gray">{totalPipeline} order</Badge></div>
          <div className="pipeline-list">
            {data.pipeline.map((row) => (
              <button className="pipeline-row" key={row.status} onClick={() => navigate('/production')}>
                <div className="pipeline-top"><span>{ORDER_STATUS[row.status]?.label || row.status}</span><b>{row.total}</b></div>
                <ProgressBar value={totalPipeline > 0 ? (Number(row.total) / totalPipeline) * 100 : 0} tone={ORDER_STATUS[row.status]?.tone || 'teal'} />
              </button>
            ))}
            {data.pipeline.length === 0 && <Empty title="Belum ada order" />}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><div><h3><Users size={17} /> Performa Karyawan</h3><p>Produktivitas desainer, operator, dan finishing.</p></div></div>
        <div className="staff-grid">
          <div className="staff-panel">
            <div className="staff-head"><Palette size={16} /><strong>Desainer</strong></div>
            {data.staff.designers.map((row) => (
              <div className="staff-row" key={row.name}><span>{row.name}</span><b>{row.jobs} order</b></div>
            ))}
            {data.staff.designers.length === 0 && <p className="muted small">Belum ada data.</p>}
          </div>
          <div className="staff-panel">
            <div className="staff-head"><Printer size={16} /><strong>Operator Cetak</strong></div>
            {data.staff.operators.map((row) => (
              <div className="staff-row" key={row.name}>
                <span>{row.name}</span>
                <div className="staff-metrics"><b>{row.jobs} grup</b><small>{Math.round(Number(row.used_m2))} m² • eff {Math.round(Number(row.efficiency))}%</small></div>
              </div>
            ))}
            {data.staff.operators.length === 0 && <p className="muted small">Belum ada data.</p>}
          </div>
          <div className="staff-panel">
            <div className="staff-head"><Scissors size={16} /><strong>Finishing</strong></div>
            {data.staff.finishers.map((row) => (
              <div className="staff-row" key={row.name}><span>{row.name}</span><b>{row.jobs} order</b></div>
            ))}
            {data.staff.finishers.length === 0 && <p className="muted small">Belum ada data.</p>}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3><CheckCircle2 size={17} /> Kehadiran Bulan Ini</h3><p>Rekap absensi seluruh karyawan.</p></div><Badge tone="blue">{attendanceTotal} catatan</Badge></div>
        <div className="month-grid">
          {data.attendance.map((row) => (
            <div className={`month-cell tone-${row.status === 'hadir' ? 'green' : row.status === 'alpha' ? 'red' : row.status === 'sakit' ? 'amber' : 'blue'}`} key={row.status}>
              <span>{row.status}</span><strong>{row.total}</strong><small>hari / catatan</small>
            </div>
          ))}
          {data.attendance.length === 0 && <Empty title="Belum ada absensi" />}
        </div>
      </section>

      <div className="reports-note"><Clock size={15} /> Laporan dihitung dari data transaksi, pembayaran, dan produksi yang tercatat pada rentang tanggal di atas.</div>
    </div>
  );
}
