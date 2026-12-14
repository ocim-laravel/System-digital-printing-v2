import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity, BadgeCheck, BarChart3, CalendarDays, CheckCircle2, Clock, Download,
  FileSpreadsheet, FileText, Layers, Palette, Printer, RefreshCw, Scissors,
  TrendingDown, TrendingUp, Users, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Customer } from '../lib/types';
import { fmtDate, ORDER_STATUS, ROLE_LABEL, rp, todayISO } from '../lib/format';
import {
  BarChart, Badge, Button, Empty, ErrorState, OrderStatusBadge, PageHeader, PageLoader, PaymentBadge, ProgressBar, SearchBox,
} from '../components/ui';

interface ProfitLoss {
  subtotal: number;
  discount: number;
  tax_amount: number;
  sales: number;
  revenue_cash: number;
  outstanding: number;
  cogs_products: number;
  cogs_material_fallback: number;
  waste_cost: number;
  total_cogs: number;
  gross_profit: number;
  gross_margin_pct: number;
  payroll_paid: number;
  payroll_count: number;
  net_profit: number;
  net_margin_pct: number;
}

interface MaterialStats {
  total_used_m2: number;
  total_netto_m2: number;
  total_waste_m2: number;
  avg_efficiency: number;
  actual_material_cost: number;
  failed_runs: number;
}

interface ProductMargin {
  name: string;
  qty: number;
  omzet: number;
  hpp: number;
  gross_profit: number;
  margin_pct: number;
}

interface PayrollReportRow {
  id: number;
  user_name: string;
  role: string;
  period: string;
  paid_date: string;
  total: number;
  note: string;
}

interface OrderReportRow {
  id: number;
  no_nota: string;
  tanggal: string;
  customer_name: string;
  customer_company?: string | null;
  status: string;
  payment_status: string;
  subtotal: number;
  discount: number;
  tax_amount: number;
  total: number;
  paid: number;
  remaining: number;
  hpp: number;
  gross_profit: number;
}

interface ReportsData {
  range: { from: string; to: string };
  filter?: { customer_id: number | null; query: string; label: string; active: boolean };
  stats: {
    revenue: number;
    sales: number;
    orders: number;
    completed: number;
    outstanding: number;
    avg_order: number;
    payroll_paid: number;
  };
  profit_loss: ProfitLoss;
  material_stats: MaterialStats;
  by_day: Array<{ date: string; total: number }>;
  by_method: Array<{ method: string; total: number; count: number }>;
  top_products: Array<{ name: string; qty: number; omzet: number }>;
  product_margins: ProductMargin[];
  staff: {
    designers: Array<{ name: string; jobs: number }>;
    operators: Array<{ name: string; jobs: number; used_m2: number; efficiency: number }>;
    finishers: Array<{ name: string; jobs: number }>;
  };
  pipeline: Array<{ status: string; total: number }>;
  attendance: Array<{ status: string; total: number }>;
  payrolls_detail: PayrollReportRow[];
  orders_detail: OrderReportRow[];
}

const firstOfMonth = () => `${todayISO().slice(0, 7)}-01`;

function shiftDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function lastMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(start), to: fmt(end) };
}

export default function ReportsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [loadError, setLoadError] = useState('');
  const [detailTab, setDetailTab] = useState<'orders' | 'payrolls' | 'products'>('orders');
  const [params, setParams] = useSearchParams();
  const [customerId, setCustomerId] = useState(params.get('customer_id') || '');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);

  useEffect(() => {
    api<{ customers: Customer[] }>('/api/customers')
      .then((res) => setCustomers(res.customers || []))
      .catch(() => setCustomers([]));
  }, []);

  const filterQuery = useCallback(() => {
    const qs = new URLSearchParams();
    if (customerId) qs.set('customer_id', customerId);
    return qs.toString();
  }, [customerId]);

  const loadWithRange = useCallback(async (f: string, t: string) => {
    try {
      setLoading(true);
      const extra = filterQuery();
      const summary = await api<ReportsData>(`/api/reports/summary?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}${extra ? '&' + extra : ''}`);
      setData(summary);
      setLoadError('');
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat laporan', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast, filterQuery]);

  const load = useCallback(() => loadWithRange(from, to), [loadWithRange, from, to]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const next: Record<string, string> = {};
    if (customerId) next.customer_id = customerId;
    setParams(next, { replace: true });
  }, [customerId, setParams]);

  const applyPreset = (f: string, t: string) => {
    setFrom(f);
    setTo(t);
  };

  const handleDownload = async (format: 'pdf' | 'csv') => {
    try {
      setExporting(format);
      const ext = format === 'pdf' ? 'pdf' : 'csv';
      const extra = filterQuery();
      const label = selectedCustomer
        ? String(selectedCustomer.company || selectedCustomer.name).replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
        : '';
      await apiDownload(
        `/api/reports/export.${ext}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${extra ? '&' + extra : ''}`,
        `${label ? `laporan-${label}-` : 'laporan-laba-rugi-'}${from}_sd_${to}.${ext}`,
      );
      toast.success(`Laporan ${format.toUpperCase()} diunduh`, `Periode ${fmtDate(from)} – ${fmtDate(to)}`);
    } catch (error) {
      toast.error(`Gagal mengunduh ${format.toUpperCase()}`, (error as Error).message);
    } finally {
      setExporting(null);
    }
  };

  const selectedCustomer = useMemo(
    () => customers.find((item) => String(item.id) === customerId) || null,
    [customers, customerId],
  );

  const customerOptions = useMemo(() => {
    const term = customerQuery.trim().toLowerCase();
    const list = term
      ? customers.filter((item) => `${item.name} ${item.company || ''} ${item.phone || ''}`.toLowerCase().includes(term))
      : customers;
    return list.slice(0, 60);
  }, [customers, customerQuery]);

  const chart = useMemo(() => (data?.by_day || []).map((item) => ({
    label: new Date(item.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
    value: Number(item.total),
  })), [data]);

  const totalPipeline = useMemo(() => (data?.pipeline || []).reduce((sum, row) => sum + Number(row.total), 0), [data]);
  const attendanceTotal = useMemo(() => (data?.attendance || []).reduce((sum, row) => sum + Number(row.total), 0), [data]);
  const compact = (value: number) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

  if (loading && !data) return <PageLoader label="Menyusun laporan & laba rugi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => loadWithRange(from, to)} />;
  if (!data) return <Empty title="Laporan tidak tersedia" />;

  const pl = data.profit_loss;
  const mat = data.material_stats;
  const netPositive = pl.net_profit >= 0;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Business Intelligence & Laba Rugi"
        title="Laporan & Analitik"
        subtitle="Analisis penjualan, HPP/bahan, payroll, perhitungan Laba Rugi otomatis, serta ekspor siap cetak."
        actions={(
          <div className="report-actions-wrap">
            <div className="report-presets">
              <button type="button" className="preset-chip" onClick={() => applyPreset(todayISO(), todayISO())}>Hari Ini</button>
              <button type="button" className="preset-chip" onClick={() => applyPreset(shiftDays(-6), todayISO())}>7 Hari</button>
              <button type="button" className="preset-chip" onClick={() => applyPreset(firstOfMonth(), todayISO())}>Bulan Ini</button>
              <button type="button" className="preset-chip" onClick={() => { const r = lastMonthRange(); applyPreset(r.from, r.to); }}>Bulan Lalu</button>
            </div>
            <div className="report-customer-filter">
              <SearchBox value={customerQuery} onChange={setCustomerQuery} placeholder="Cari instansi / pelanggan..." />
              <select
                className="input select-sm"
                aria-label="Filter pelanggan"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Semua pelanggan</option>
                {customerOptions.map((item) => (
                  <option key={item.id} value={String(item.id)}>
                    {item.company ? `${item.company} - ${item.name}` : item.name}
                  </option>
                ))}
              </select>
              {customerId && (
                <Button size="sm" variant="ghost" onClick={() => { setCustomerId(''); setCustomerQuery(''); }}>Reset</Button>
              )}
            </div>
            <div className="report-date-controls">
              <label className="date-field"><CalendarDays size={16} /><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="date-field"><span>s/d</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              <Button size="sm" variant="secondary" icon={<RefreshCw size={15} />} onClick={load} loading={loading}>
                Terapkan
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={<FileSpreadsheet size={15} />}
                onClick={() => handleDownload('csv')}
                loading={exporting === 'csv'}
              >
                CSV / Excel
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<FileText size={15} />}
                onClick={() => handleDownload('pdf')}
                loading={exporting === 'pdf'}
              >
                Unduh PDF
              </Button>
            </div>
          </div>
        )}
      />

      {data.filter?.active && (
        <div className="report-filter-note">
          <Badge tone="indigo">Filter pelanggan</Badge>
          <span>{data.filter.label || data.filter.query}</span>
          <small className="muted">Payroll & absensi tetap dihitung global (biaya internal perusahaan).</small>
        </div>
      )}

      {/* Primary KPI Row */}
      <div className="stat-grid">
        <div className="stat-card stat-indigo">
          <div className="stat-icon"><BarChart3 size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Penjualan (Omzet)</span>
            <strong className="stat-value money">{rp(pl.sales)}</strong>
            <span className="stat-sub">{data.stats.orders} order • Kas masuk {rp(pl.revenue_cash)}</span>
          </div>
        </div>
        <div className="stat-card stat-amber">
          <div className="stat-icon"><Layers size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Total HPP & Bahan</span>
            <strong className="stat-value money">{rp(pl.total_cogs)}</strong>
            <span className="stat-sub">Produk {rp(pl.cogs_products)} • Waste {rp(pl.waste_cost)}</span>
          </div>
        </div>
        <div className="stat-card stat-teal">
          <div className="stat-icon"><Wallet size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Payroll Dibayar</span>
            <strong className="stat-value money">{rp(pl.payroll_paid)}</strong>
            <span className="stat-sub">{pl.payroll_count} slip dibayar di periode</span>
          </div>
        </div>
        <div className={`stat-card ${netPositive ? 'stat-green' : 'stat-red'}`}>
          <div className="stat-icon">{netPositive ? <TrendingUp size={20} /> : <TrendingDown size={20} />}</div>
          <div className="stat-body">
            <span className="stat-label">Laba Bersih Periode</span>
            <strong className={`stat-value money ${netPositive ? 'text-green' : 'text-danger'}`}>{rp(pl.net_profit)}</strong>
            <span className="stat-sub">Margin bersih {pl.net_margin_pct}% • Laba kotor {pl.gross_margin_pct}%</span>
          </div>
        </div>
      </div>

      {/* Profit & Loss Statement + Material Efficiency */}
      <div className="reports-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <h3><TrendingUp size={17} /> Laporan Laba Rugi Otomatis</h3>
              <p>Periode {fmtDate(data.range.from)} – {fmtDate(data.range.to)} (Penjualan − HPP/Bahan − Payroll)</p>
            </div>
            <Badge tone={netPositive ? 'green' : 'red'}>
              {netPositive ? 'Surplus' : 'Defisit'} {pl.net_margin_pct}%
            </Badge>
          </div>
          <div className="pnl-table">
            <div className="pnl-row">
              <div><strong>Subtotal Penjualan Kotor</strong><span>{data.stats.orders} order non-batal</span></div>
              <b className="money">{rp(pl.subtotal)}</b>
            </div>
            {pl.discount > 0 && (
              <div className="pnl-row muted-row">
                <div><strong>Diskon Penjualan</strong><span>Potongan harga transaksi</span></div>
                <b className="money text-danger">- {rp(pl.discount)}</b>
              </div>
            )}
            {pl.tax_amount > 0 && (
              <div className="pnl-row muted-row">
                <div><strong>Pajak / PPN</strong><span>Pajak penjualan tercatat</span></div>
                <b className="money">{rp(pl.tax_amount)}</b>
              </div>
            )}
            <div className="pnl-row total-sub">
              <div><strong>Total Penjualan (Omzet)</strong><span>Rata-rata {rp(data.stats.avg_order)} / order</span></div>
              <b className="money">{rp(pl.sales)}</b>
            </div>

            <div className="pnl-row">
              <div><strong>HPP Produk Terjual</strong><span>Harga modal katalog × qty / luas m²</span></div>
              <b className="money text-danger">- {rp(pl.cogs_products)}</b>
            </div>
            {pl.cogs_material_fallback > 0 && (
              <div className="pnl-row muted-row">
                <div><strong>HPP Bahan Roll (Fallback)</strong><span>Estimasi roll untuk produk tanpa modal</span></div>
                <b className="money text-danger">- {rp(pl.cogs_material_fallback)}</b>
              </div>
            )}
            <div className="pnl-row">
              <div><strong>Biaya Waste & Cetak Gagal</strong><span>{mat.total_waste_m2} m² limbah & {mat.failed_runs} run gagal</span></div>
              <b className="money text-danger">- {rp(pl.waste_cost)}</b>
            </div>
            <div className="pnl-row total-sub">
              <div><strong>Laba Kotor (Gross Profit)</strong><span>Margin kotor {pl.gross_margin_pct}%</span></div>
              <b className={`money ${pl.gross_profit >= 0 ? 'text-green' : 'text-danger'}`}>{rp(pl.gross_profit)}</b>
            </div>

            <div className="pnl-row">
              <div><strong>Beban Payroll Dibayar</strong><span>{pl.payroll_count} gaji dibayarkan dalam rentang tanggal</span></div>
              <b className="money text-danger">- {rp(pl.payroll_paid)}</b>
            </div>
            <div className={`pnl-row grand-total ${netPositive ? 'positive' : 'negative'}`}>
              <div>
                <strong>LABA BERSIH (Net Profit)</strong>
                <span>Margin bersih {pl.net_margin_pct}% dari penjualan</span>
              </div>
              <b className="money">{rp(pl.net_profit)}</b>
            </div>
          </div>
          <div className="pnl-cash-strip">
            <div><span>Kas Masuk (Aktif):</span><strong className="money text-teal">{rp(pl.revenue_cash)}</strong></div>
            <div><span>Piutang Berjalan:</span><strong className="money text-amber">{rp(pl.outstanding)}</strong></div>
            <div><span>Order Siap/Selesai:</span><strong className="money">{data.stats.completed} / {data.stats.orders}</strong></div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3><Printer size={17} /> Efisiensi Bahan & Produksi</h3>
              <p>Pemakaian roll, netto tercetak, dan pemborosan periode ini.</p>
            </div>
            <Badge tone={mat.avg_efficiency >= 85 ? 'green' : mat.avg_efficiency >= 70 ? 'amber' : 'gray'}>
              Eff {mat.avg_efficiency}%
            </Badge>
          </div>
          <div className="mat-kpi-grid">
            <div className="mat-kpi-cell">
              <span>Roll Terpakai</span>
              <strong className="money">{mat.total_used_m2} m²</strong>
              <small>Nilai roll {rp(mat.actual_material_cost)}</small>
            </div>
            <div className="mat-kpi-cell">
              <span>Hasil Netto</span>
              <strong className="money text-green">{mat.total_netto_m2} m²</strong>
              <small>Efektif tercetak</small>
            </div>
            <div className="mat-kpi-cell">
              <span>Total Waste</span>
              <strong className="money text-amber">{mat.total_waste_m2} m²</strong>
              <small>Nilai limbah {rp(pl.waste_cost)}</small>
            </div>
            <div className="mat-kpi-cell">
              <span>Cetak Gagal</span>
              <strong className={`money ${mat.failed_runs > 0 ? 'text-danger' : ''}`}>{mat.failed_runs} run</strong>
              <small>Tercatat di log mesin</small>
            </div>
          </div>
          <div className="stack-sm" style={{ marginTop: 14 }}>
            <div className="pipeline-top">
              <span>Rata-rata Efisiensi Pemanfaatan Roll</span>
              <b className="money">{mat.avg_efficiency}%</b>
            </div>
            <ProgressBar value={Math.min(100, mat.avg_efficiency)} tone={mat.avg_efficiency >= 85 ? 'green' : mat.avg_efficiency >= 70 ? 'amber' : 'red'} />
          </div>
          <div className="reports-note" style={{ marginTop: 14 }}>
            <Download size={15} />
            <span>Gunakan tombol <b>Unduh PDF</b> atau <b>CSV / Excel</b> di kanan atas untuk mengarsipkan seluruh kalkulasi Laba Rugi dan rincian order periode ini.</span>
          </div>
        </section>
      </div>

      {/* Charts & Methods */}
      <div className="reports-grid">
        <section className="card">
          <div className="card-head"><div><h3><TrendingUp size={17} /> Arus Pembayaran</h3><p>Pembayaran harian dalam rentang laporan.</p></div><Badge tone="teal">{rp(data.stats.revenue)}</Badge></div>
          {chart.length ? <BarChart data={chart} height={190} format={compact} /> : <Empty icon={<TrendingUp size={26} />} title="Belum ada pembayaran" />}
        </section>

        <section className="card">
          <div className="card-head"><div><h3><Wallet size={17} /> Metode Pembayaran</h3><p>Distribusi transaksi kas masuk.</p></div></div>
          <div className="method-list">
            {data.by_method.length === 0 && <Empty title="Belum ada data" />}
            {data.by_method.map((method) => {
              const percent = data.stats.revenue > 0 ? (Number(method.total) / data.stats.revenue) * 100 : 0;
              return (
                <div className="method-row" key={method.method}>
                  <div className="method-top"><strong>{method.method}</strong><span>{method.count} transaksi</span><b className="money">{rp(method.total)}</b></div>
                  <div className="method-bar"><div style={{ width: `${Math.max(2, percent)}%` }} /></div>
                  <small>{percent.toFixed(1)}% dari pendapatan diterima</small>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Top Products & Pipeline */}
      <div className="reports-grid">
        <section className="card">
          <div className="card-head"><div><h3><BadgeCheck size={17} /> Produk Terlaris</h3><p>Berdasarkan omzet & estimasi margin periode ini.</p></div></div>
          <div className="rank-list">
            {data.product_margins.length === 0 && <Empty title="Belum ada produk terjual" />}
            {data.product_margins.slice(0, 6).map((product, index) => (
              <div className="rank-item" key={product.name}>
                <span className={`rank-no rank-${index + 1}`}>{index + 1}</span>
                <div>
                  <strong>{product.name}</strong>
                  <span>{Number(product.qty)} qty • Laba kotor {rp(product.gross_profit)} ({product.margin_pct}%)</span>
                </div>
                <b className="money">{rp(product.omzet)}</b>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h3><Activity size={17} /> Pipeline Produksi</h3><p>Distribusi order aktif saat ini.</p></div><Badge tone="gray">{totalPipeline} order</Badge></div>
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

      {/* Period Details Ledger Table */}
      <section className="card">
        <div className="card-head">
          <div>
            <h3><FileText size={17} /> Rincian Data Periode</h3>
            <p>Daftar transaksi order, margin produk, dan gaji dibayar pada rentang tanggal terpilih.</p>
          </div>
          <div className="segmented-tabs">
            <button type="button" className={`seg-tab ${detailTab === 'orders' ? 'active' : ''}`} onClick={() => setDetailTab('orders')}>
              Order ({data.orders_detail.length})
            </button>
            <button type="button" className={`seg-tab ${detailTab === 'products' ? 'active' : ''}`} onClick={() => setDetailTab('products')}>
              Margin Produk ({data.product_margins.length})
            </button>
            <button type="button" className={`seg-tab ${detailTab === 'payrolls' ? 'active' : ''}`} onClick={() => setDetailTab('payrolls')}>
              Payroll Dibayar ({data.payrolls_detail.length})
            </button>
          </div>
        </div>

        {detailTab === 'orders' && (
          data.orders_detail.length === 0 ? (
            <Empty title="Belum ada transaksi order pada periode ini" />
          ) : (
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>No Nota</th>
                    <th>Tanggal</th>
                    <th>Pelanggan</th>
                    <th>Status</th>
                    <th>Bayar</th>
                    <th className="right">Total</th>
                    <th className="right">Est. HPP</th>
                    <th className="right">Est. Laba Kotor</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders_detail.map((o) => (
                    <tr key={o.id} className="row-click" onClick={() => navigate(`/orders/${o.id}`)}>
                      <td className="mono"><strong>{o.no_nota}</strong></td>
                      <td className="mono small">{fmtDate(o.tanggal)}</td>
                      <td>
                        <strong>{o.customer_name}</strong>
                        {o.customer_company && <div className="muted small">{o.customer_company}</div>}
                      </td>
                      <td><OrderStatusBadge status={o.status} /></td>
                      <td><PaymentBadge status={o.payment_status} /></td>
                      <td className="right money"><strong>{rp(o.total)}</strong></td>
                      <td className="right money muted">{rp(o.hpp)}</td>
                      <td className={`right money ${o.gross_profit >= 0 ? 'text-green' : 'text-danger'}`}>
                        <strong>{rp(o.gross_profit)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {detailTab === 'products' && (
          data.product_margins.length === 0 ? (
            <Empty title="Belum ada penjualan produk pada periode ini" />
          ) : (
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Nama Produk</th>
                    <th className="right">Qty</th>
                    <th className="right">Omzet</th>
                    <th className="right">Est. HPP</th>
                    <th className="right">Laba Kotor</th>
                    <th className="right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {data.product_margins.map((p) => (
                    <tr key={p.name}>
                      <td><strong>{p.name}</strong></td>
                      <td className="right money">{p.qty}</td>
                      <td className="right money"><strong>{rp(p.omzet)}</strong></td>
                      <td className="right money muted">{rp(p.hpp)}</td>
                      <td className={`right money ${p.gross_profit >= 0 ? 'text-green' : 'text-danger'}`}><strong>{rp(p.gross_profit)}</strong></td>
                      <td className="right money">{p.margin_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {detailTab === 'payrolls' && (
          data.payrolls_detail.length === 0 ? (
            <Empty title="Tidak ada payroll dibayar pada rentang tanggal ini" />
          ) : (
            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th>Jabatan</th>
                    <th>Periode Gaji</th>
                    <th>Tanggal Bayar</th>
                    <th>Catatan</th>
                    <th className="right">Total Dibayar</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payrolls_detail.map((pr) => (
                    <tr key={pr.id}>
                      <td><strong>{pr.user_name}</strong></td>
                      <td>{ROLE_LABEL[pr.role] || pr.role}</td>
                      <td className="mono">{pr.period}</td>
                      <td className="mono small">{fmtDate(pr.paid_date)}</td>
                      <td className="muted small">{pr.note || '-'}</td>
                      <td className="right money"><strong>{rp(pr.total)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>

      {/* Staff Performance */}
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

      <div className="reports-note"><Clock size={15} /> Laporan dihitung otomatis dari order non-batal, HPP produk/waste mesin cetak, pembayaran aktif, dan payroll dibayar pada rentang tanggal di atas.</div>
    </div>
  );
}
