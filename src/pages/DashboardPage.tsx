import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, BadgeCheck, Boxes, CalendarDays, CheckCircle2, Clock,
  Compass, Layers, Palette, PackageCheck, Plus, Printer, ReceiptText, Ruler, ShoppingBag, Sparkles, TrendingUp, Users, Wallet, Wrench,
} from 'lucide-react';
import { useAdvertising } from '../context/AdvertisingContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Order } from '../lib/types';
import { fmtDate, greeting, orderProgress, ORDER_STATUS, relativeTime, rp, todayISO } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  BarChart, Button, Empty, OrderStatusBadge, ErrorState, PageLoader, ProgressBar, Thumb,
} from '../components/ui';
import { AdvStatusBadge } from './advertising/shared';
import DivisionAttendance from '../components/DivisionAttendance';

interface DashboardData {
  stats: {
    orders_today: number; active_orders: number; revenue_month: number; outstanding: number;
    design_queue: number; print_queue: number; finishing_queue: number; ready_pickup: number;
    low_stock: number; pending_payroll: number; wa_pending: number;
    overdue_deadline: number; due_soon: number; stuck_orders: number; waiting_acc_count: number;
  };
  recent_orders: Order[];
  overdue_orders: Array<{
    id: number; no_nota: string; deadline: string; status: string; priority?: string;
    customer_name: string; days_late: number;
  }>;
  chart: Array<{ date: string; total: number }>;
  pipeline: Array<{ status: string; total: number }>;
  top_products: Array<{ name: string; qty: number; omzet: number }>;
}

const compact = (value: number) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export default function DashboardPage() {
  const { user } = useAuth();
  const { orders: advOrders, tasks: advTasks } = useAdvertising();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [finishingOrders, setFinishingOrders] = useState<Order[]>([]);
  const [operatorOrders, setOperatorOrders] = useState<Array<Order & {
    item_count?: number;
    total_qty?: number;
    ready_items?: number;
    queue_items?: number;
    accepted?: boolean;
    files_ready?: number;
    files_downloaded?: number;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const role = user?.role || 'admin';

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [dashRes, finRes, opRes] = await Promise.all([
        api<DashboardData>('/api/dashboard'),
        role === 'finishing' ? api<{ orders: Order[] }>('/api/finishing/queue') : Promise.resolve(null),
        role === 'operator_cetak' ? api<{ orders: Order[] }>('/api/operator/orders') : Promise.resolve(null),
      ]);
      setData(dashRes);
      if (finRes) setFinishingOrders(finRes.orders || []);
      if (opRes) setOperatorOrders(opRes.orders || []);
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat dashboard', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast, role]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  if (loading) return <PageLoader label="Menyiapkan dashboard..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;
  if (!data) return <Empty title="Data belum tersedia" />;
  const isAdvOnly = role === 'advertising';
  const isFinishing = role === 'finishing';
  const isOperator = role === 'operator_cetak';
  const canFinance = ['super_admin', 'owner', 'admin'].includes(role);
  const s = data.stats;
  const activeOperatorOrders = operatorOrders.filter(
    (o) => ['siap_cetak', 'antrean_cetak', 'proses_cetak'].includes(o.status)
      || (o.items || []).some((i) => ['siap_cetak', 'antrean_cetak', 'proses_cetak'].includes(i.status)),
  );
  const chartData = data.chart.map((item) => ({
    label: new Date(item.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
    value: Number(item.total),
  }));

  const today = todayISO();
  const advSurveyActive = advTasks.filter((t) => t.type === 'survei' && !['completed', 'converted_to_order'].includes(t.status)).length;
  const advSurveySubmitted = advTasks.filter((t) => t.type === 'survei' && t.status === 'submitted_to_owner').length;
  const advTodayInstall = advOrders.filter((o) => o.schedule.install_date === today && o.status !== 'selesai').length;
  const advFrameQueue = advOrders.filter((o) => o.status === 'produksi_rangka').length;
  const advRevisualQueue = advOrders.filter((o) => o.is_revisual && o.status !== 'selesai').length;
  const advScheduled = advOrders.filter((o) => ['terjadwal', 'pasang'].includes(o.status)).length;
  const advPipeline = [
    { key: 'survei', label: 'Survei', total: advOrders.filter((o) => o.status === 'survei').length },
    { key: 'produksi_rangka', label: 'Produksi Rangka', total: advOrders.filter((o) => o.status === 'produksi_rangka').length },
    { key: 'terjadwal', label: 'Terjadwal', total: advOrders.filter((o) => o.status === 'terjadwal').length },
    { key: 'pasang', label: 'Sedang Pasang', total: advOrders.filter((o) => o.status === 'pasang').length },
    { key: 'revisual_antrean', label: 'Antrean Revisual', total: advOrders.filter((o) => o.status === 'revisual_antrean').length },
  ].filter((item) => item.total > 0);

  const kpis = role === 'owner'
    ? [
      { label: 'Pendapatan bulan ini', value: rp(s.revenue_month), sub: `${s.orders_today} order hari ini`, icon: <TrendingUp size={20} />, tone: 'teal' },
      { label: 'Order aktif', value: s.active_orders, sub: 'Sedang diproses', icon: <Activity size={20} />, tone: 'indigo' },
      { label: 'Piutang berjalan', value: rp(s.outstanding), sub: 'Belum lunas', icon: <Wallet size={20} />, tone: 'amber' },
      { label: 'Siap diambil', value: s.ready_pickup, sub: 'Menunggu pelanggan', icon: <PackageCheck size={20} />, tone: 'green' },
    ]
    : role === 'desainer'
      ? [
        { label: 'Antrean desain', value: s.design_queue, sub: 'Termasuk ACC & revisi', icon: <Palette size={20} />, tone: 'purple' },
        { label: 'Order aktif', value: s.active_orders, sub: 'Di seluruh divisi', icon: <Activity size={20} />, tone: 'indigo' },
        { label: 'Siap cetak', value: s.print_queue, sub: 'Item siap produksi', icon: <Printer size={20} />, tone: 'blue' },
        { label: 'Siap diambil', value: s.ready_pickup, sub: 'Order selesai', icon: <CheckCircle2 size={20} />, tone: 'green' },
      ]
      : role === 'operator_cetak'
        ? [
          {
            label: 'Selesai desain (Siap cetak)',
            value: activeOperatorOrders.filter((o) => o.status === 'siap_cetak' || Number(o.ready_items) > 0).length,
            sub: 'Menunggu diterima operator',
            icon: <Palette size={20} />,
            tone: 'blue',
          },
          {
            label: 'Antrean & proses cetak',
            value: activeOperatorOrders.filter((o) => ['antrean_cetak', 'proses_cetak'].includes(o.status) || Number(o.queue_items) > 0).length,
            sub: `${s.print_queue} item di produksi`,
            icon: <Printer size={20} />,
            tone: 'indigo',
          },
          { label: 'Stok menipis', value: s.low_stock, sub: 'Bahan di bawah batas', icon: <Boxes size={20} />, tone: s.low_stock ? 'red' : 'teal' },
          { label: 'Siap diambil', value: s.ready_pickup, sub: 'Order selesai', icon: <CheckCircle2 size={20} />, tone: 'green' },
        ]
        : role === 'finishing'
          ? [
            {
              label: 'Selesai cetak (Antrean)',
              value: finishingOrders.filter((o) => o.status === 'antrean_finishing').length,
              sub: 'Siap diterima finishing',
              icon: <Printer size={20} />,
              tone: 'blue',
            },
            {
              label: 'Sedang dikerjakan',
              value: finishingOrders.filter((o) => o.status === 'proses_finishing').length,
              sub: 'Dalam proses finishing',
              icon: <PackageCheck size={20} />,
              tone: 'indigo',
            },
            {
              label: 'Total qty item',
              value: finishingOrders.reduce((sum, o) => sum + o.items.reduce((acc, i) => acc + Number(i.qty || 0), 0), 0),
              sub: `${finishingOrders.length} order harus dikerjakan`,
              icon: <Layers size={20} />,
              tone: 'teal',
            },
            { label: 'Siap diambil', value: s.ready_pickup, sub: 'Sudah selesai packing', icon: <CheckCircle2 size={20} />, tone: 'green' },
          ]
          : role === 'advertising'
            ? [
              { label: 'Survei aktif', value: advSurveyActive, sub: 'Menunggu ukur / review', icon: <Compass size={20} />, tone: 'teal' },
              { label: 'Jadwal pasang hari ini', value: advTodayInstall, sub: `${advScheduled} SPK terjadwal`, icon: <CalendarDays size={20} />, tone: 'indigo' },
              { label: 'Produksi rangka', value: advFrameQueue, sub: 'Las & konstruksi workshop', icon: <Wrench size={20} />, tone: 'blue' },
              { label: 'Antrean revisual', value: advRevisualQueue, sub: 'Pasang visual ulang', icon: <Ruler size={20} />, tone: 'amber' },
            ]
            : [
              { label: 'Order hari ini', value: s.orders_today, sub: `${s.active_orders} order aktif`, icon: <ShoppingBag size={20} />, tone: 'teal' },
              { label: 'Pendapatan bulan ini', value: rp(s.revenue_month), sub: 'Pembayaran masuk', icon: <TrendingUp size={20} />, tone: 'indigo' },
              { label: 'Piutang berjalan', value: rp(s.outstanding), sub: 'Perlu ditagih', icon: <Wallet size={20} />, tone: 'amber' },
              { label: 'Antrean cetak', value: s.print_queue, sub: 'Item di produksi', icon: <Printer size={20} />, tone: 'blue' },
            ];

  const tasks = [
    { show: ['super_admin', 'desainer', 'owner'].includes(role), label: 'Order desain', count: s.design_queue, desc: 'Baru, proses, ACC, revisi', icon: <Palette size={19} />, tone: 'purple', to: '/design' },
    { show: ['super_admin', 'operator_cetak', 'owner'].includes(role), label: 'Antrean cetak', count: s.print_queue, desc: 'Item siap / proses cetak', icon: <Printer size={19} />, tone: 'blue', to: '/operator' },
    { show: ['super_admin', 'finishing', 'owner'].includes(role), label: 'Finishing', count: s.finishing_queue, desc: 'Cek, finishing & packing', icon: <PackageCheck size={19} />, tone: 'indigo', to: '/finishing' },
    { show: role === 'advertising', label: 'Survei & tugas tim', count: advSurveyActive, desc: 'Perlu ukur / proses lapangan', icon: <Compass size={19} />, tone: 'teal', to: '/advertising/tasks' },
    { show: ['super_admin', 'owner', 'admin', 'advertising'].includes(role), label: 'Hasil survei siap proses', count: advSurveySubmitted, desc: isAdvOnly ? 'Menunggu Owner buat Order / SPK' : 'Menunggu konversi SPK / cetak', icon: <Ruler size={19} />, tone: 'amber', to: '/advertising/tasks' },
    { show: role === 'advertising', label: 'SPK siap / terjadwal', count: advScheduled, desc: 'Jadwal pemasangan & Surat Jalan', icon: <Wrench size={19} />, tone: 'indigo', to: '/advertising' },
    { show: ['super_admin', 'admin', 'owner'].includes(role), label: 'Siap diambil', count: s.ready_pickup, desc: 'Serah terima pelanggan', icon: <CheckCircle2 size={19} />, tone: 'green', to: '/orders?status=siap_diambil' },
    { show: ['super_admin', 'owner'].includes(role), label: 'Approval payroll', count: s.pending_payroll, desc: 'Menunggu persetujuan owner', icon: <BadgeCheck size={19} />, tone: 'amber', to: '/approvals' },
    { show: ['super_admin', 'admin', 'owner'].includes(role), label: 'WhatsApp pending', count: s.wa_pending, desc: 'Pesan siap dikirim', icon: <ReceiptText size={19} />, tone: 'teal', to: '/whatsapp' },
  ].filter((task) => task.show && task.count > 0);

  return (
    <div className="stack-lg">
      <section className="welcome">
        <div className="welcome-copy">
          <span className="welcome-eyebrow"><Sparkles size={14} /> {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          <h1>{greeting()}, {user?.name?.split(' ')[0]} 👋</h1>
          <p>{role === 'owner'
            ? 'Pantau performa produksi, pendapatan, dan persetujuan dalam satu tampilan.'
            : role === 'desainer'
              ? 'Fokus ke antrean desain. Preview yang siap akan otomatis dikirim ke pelanggan.'
              : role === 'operator_cetak'
                ? 'Terima order, tata item ke grup bahan, lalu catat pemakaian roll dengan efisiensi.'
                : role === 'finishing'
                  ? 'Cek kualitas, jumlah, lalu packing pesanan dengan bukti foto.'
                  : role === 'advertising'
                    ? 'Fokus survei lokasi, pengerjaan rangka, pemasangan & dokumentasi lapangan. Proses cetak, pembuatan SPK & komunikasi pelanggan ditangani Owner.'
                    : 'Kelola order, pelanggan, tagihan, dan produksi hari ini dengan cepat.'}</p>
          <div className="welcome-actions">
            {['admin', 'super_admin', 'owner'].includes(role) && <Button variant="dark" icon={<Plus size={16} />} onClick={() => navigate('/orders/new')}>Buat Order Baru</Button>}
            {isAdvOnly ? (
              <>
                <Button variant="dark" icon={<Wrench size={16} />} onClick={() => navigate('/advertising')}>SPK Advertising</Button>
                <Button variant="ghost" icon={<Compass size={16} />} onClick={() => navigate('/advertising/tasks')}>Survei & Tugas Tim</Button>
              </>
            ) : isFinishing ? (
              <>
                <Button variant="dark" icon={<PackageCheck size={16} />} onClick={() => navigate('/finishing')}>Finishing & Packing</Button>
                <Button variant="ghost" icon={<Activity size={16} />} onClick={() => navigate('/production')}>Monitoring Produksi</Button>
              </>
            ) : isOperator ? (
              <>
                <Button variant="dark" icon={<Printer size={16} />} onClick={() => navigate('/operator')}>Operator Cetak</Button>
                <Button variant="ghost" icon={<Boxes size={16} />} onClick={() => navigate('/stock')}>Stok Bahan</Button>
              </>
            ) : (
              <Button variant="ghost" icon={<ScrollIcon />} onClick={() => navigate('/orders')}>Lihat Semua Order</Button>
            )}
          </div>
        </div>
        <div className="welcome-poster">
          <div className="poster-tag">{isAdvOnly ? 'ADVERTISING' : 'PIPELINE'}</div>
          <div className="poster-stages">
            {isAdvOnly ? (
              <>
                {advPipeline.map((item) => (
                  <div className="poster-row" key={item.key}>
                    <span>{item.label}</span>
                    <b>{item.total}</b>
                  </div>
                ))}
                {advPipeline.length === 0 && <span className="poster-empty">Belum ada SPK lapangan aktif</span>}
              </>
            ) : (
              <>
                {data.pipeline.filter((p) => !['selesai', 'dibatalkan'].includes(p.status)).slice(0, 5).map((p) => (
                  <div className="poster-row" key={p.status}>
                    <span>{ORDER_STATUS[p.status]?.label || p.status}</span>
                    <b>{p.total}</b>
                  </div>
                ))}
                {data.pipeline.length === 0 && <span className="poster-empty">Belum ada produksi aktif</span>}
              </>
            )}
          </div>
          <div className="poster-foot"><Activity size={14} /> Update realtime</div>
        </div>
      </section>

      <DivisionAttendance title="Kehadiran Hari Ini" />

      {isAdvOnly && (
        <div className="alert alert-indigo">
          <Compass size={18} />
          <div>
            <strong>Ruang Kerja Advertising:</strong> Role Advertising berfokus pada survei ukuran, pengerjaan rangka, pemasangan di lokasi &amp; dokumentasi Before/After. Akses proses cetak, pembuatan SPK baru, dan notifikasi langsung ke pelanggan dikelola oleh Owner.
          </div>
        </div>
      )}

      {!isAdvOnly && !isFinishing && !isOperator && (s.overdue_deadline > 0 || s.due_soon > 0 || s.stuck_orders > 0) && (
        <section className="deadline-alerts">
          <button className={`deadline-chip ${s.overdue_deadline > 0 ? 'danger' : ''}`} onClick={() => navigate('/orders?overdue=1')}>
            <AlertTriangle size={18} />
            <span><strong>{s.overdue_deadline}</strong> order lewat deadline</span>
            <ArrowRight size={15} />
          </button>
          <button className="deadline-chip amber" onClick={() => navigate('/orders?status=active')}>
            <Clock size={18} />
            <span><strong>{s.due_soon}</strong> deadline ≤ 2 hari</span>
            <ArrowRight size={15} />
          </button>
          <button className="deadline-chip indigo" onClick={() => navigate('/production')}>
            <Activity size={18} />
            <span><strong>{s.stuck_orders}</strong> order tidak bergerak &gt; 3 hari</span>
            <ArrowRight size={15} />
          </button>
        </section>
      )}

      {!isAdvOnly && (() => {
        const visibleOverdue = isFinishing
          ? (data.overdue_orders || []).filter((o) => ['antrean_finishing', 'proses_finishing'].includes(o.status))
          : isOperator
            ? (data.overdue_orders || []).filter((o) => ['siap_cetak', 'antrean_cetak', 'proses_cetak'].includes(o.status))
            : (data.overdue_orders || []);
        if (!visibleOverdue.length) return null;
        return (
          <section className="card overdue-card">
            <div className="card-head">
              <div><h3><AlertTriangle size={17} /> Perlu tindakan — lewat deadline</h3><p>{isFinishing ? 'Order finishing yang sudah melewati deadline.' : isOperator ? 'Order cetak yang sudah melewati deadline.' : 'Order aktif yang sudah melewati tanggal deadline.'}</p></div>
              {!isFinishing && !isOperator && <Button variant="ghost" size="sm" onClick={() => navigate('/orders?overdue=1')}>Lihat semua <ArrowRight size={14} /></Button>}
            </div>
            <div className="overdue-list">
              {visibleOverdue.map((order) => (
                <button key={order.id} className="overdue-item" onClick={() => navigate(`/orders/${order.id}`)}>
                  <span className="overdue-days">{order.days_late} hari</span>
                  <div>
                    <strong>{order.no_nota}</strong>
                    <span>{order.customer_name} • deadline {fmtDate(order.deadline)}</span>
                  </div>
                  <OrderStatusBadge status={order.status} />
                  <ArrowRight size={15} />
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      <div className="stat-grid">
        {kpis.map((kpi) => (
          <div className={`stat-card stat-${kpi.tone}`} key={kpi.label}>
            <div className="stat-icon">{kpi.icon}</div>
            <div className="stat-body">
              <span className="stat-label">{kpi.label}</span>
              <strong className="stat-value">{kpi.value}</strong>
              <span className="stat-sub">{kpi.sub}</span>
            </div>
            <ArrowUpRight size={16} className="stat-arrow" />
          </div>
        ))}
      </div>

      {tasks.length > 0 && (
        <div className="task-grid">
          {tasks.map((task) => (
            <button key={task.label} className={`task-card tone-${task.tone}`} onClick={() => navigate(task.to)}>
              <span className="task-icon">{task.icon}</span>
              <span className="task-info">
                <strong>{task.count}</strong>
                <span>{task.label}</span>
                <small>{task.desc}</small>
              </span>
              <ArrowRight size={16} className="task-arrow" />
            </button>
          ))}
        </div>
      )}

      {isAdvOnly ? (
        <div className="dashboard-grid">
          <section className="card">
            <div className="card-head">
              <div><h3>SPK Advertising Aktif</h3><p>Fokus pengerjaan rangka, pemasangan &amp; Surat Jalan.</p></div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/advertising')}>Semua SPK <ArrowRight size={14} /></Button>
            </div>
            <div className="rank-list">
              {advOrders.filter((o) => o.status !== 'selesai').slice(0, 6).map((adv) => (
                <button
                  type="button"
                  key={adv.id}
                  className="rank-item clickable"
                  style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer' }}
                  onClick={() => navigate(`/advertising/${adv.id}`)}
                >
                  <span className="rank-no">{adv.items.length}</span>
                  <div>
                    <strong>{adv.spk_number} • {adv.customer_company || adv.customer_name}</strong>
                    <span>{adv.schedule.install_date ? `Pasang ${fmtDate(adv.schedule.install_date)}` : adv.location_address}</span>
                  </div>
                  <AdvStatusBadge status={adv.status} />
                </button>
              ))}
              {advOrders.filter((o) => o.status !== 'selesai').length === 0 && (
                <Empty title="Tidak ada SPK aktif" message="SPK baru dibuat dan dijadwalkan oleh Owner." />
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div><h3>Tugas & Survei Tim</h3><p>Agenda survei ukuran dan pekerjaan lapangan.</p></div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/advertising/tasks')}>Lihat tugas <ArrowRight size={14} /></Button>
            </div>
            <div className="rank-list">
              {advTasks.filter((t) => !['completed', 'converted_to_order'].includes(t.status)).slice(0, 6).map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className="rank-item clickable"
                  style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer' }}
                  onClick={() => navigate('/advertising/tasks')}
                >
                  <span className="rank-no"><Compass size={13} /></span>
                  <div>
                    <strong>{t.code} • {t.title}</strong>
                    <span>{t.customer_company || t.customer_name} • {fmtDate(t.scheduled_date)}</span>
                  </div>
                </button>
              ))}
              {advTasks.filter((t) => !['completed', 'converted_to_order'].includes(t.status)).length === 0 && (
                <Empty title="Semua tugas selesai" message="Belum ada survei atau tugas aktif." />
              )}
            </div>
          </section>
        </div>
      ) : isFinishing ? (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><PackageCheck size={17} /> Order Selesai Cetak — Harus Dikerjakan Finishing</h3>
              <p>Menampilkan order berstatus selesai cetak (antrean finishing) dan yang sedang dikerjakan oleh divisi finishing.</p>
            </div>
            <Button variant="soft" size="sm" onClick={() => navigate('/finishing')}>
              Buka Finishing &amp; Packing <ArrowRight size={14} />
            </Button>
          </div>

          {finishingOrders.length === 0 ? (
            <Empty
              icon={<PackageCheck size={28} />}
              title="Belum ada order selesai cetak"
              message="Order otomatis muncul di sini setelah operator cetak menyelesaikan proses cetak."
            />
          ) : (
            <div className="finishing-dash-grid">
              {finishingOrders.map((order) => {
                const previewUrl = order.preview_active?.file_url || order.items.find((i) => i.preview_url)?.preview_url || null;
                const totalQty = order.items.reduce((sum, i) => sum + Number(i.qty || 0), 0);
                const finishTypes = new Set(
                  order.items
                    .map((i) => (i.finishing_name || '').trim())
                    .filter((n) => n && n.toLowerCase() !== 'tanpa finishing'),
                );
                const waiting = order.status === 'antrean_finishing';
                return (
                  <article className="finishing-dash-card" key={order.id}>
                    <div className="finishing-dash-head">
                      <Thumb src={previewUrl} size={58} alt={order.no_nota} />
                      <div className="finishing-dash-title">
                        <div className="row-gap">
                          <strong>{order.no_nota}</strong>
                          <OrderStatusBadge status={order.status} />
                          {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                        </div>
                        <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                        <small className="muted">
                          {waiting ? 'Selesai cetak — menunggu diterima finishing' : `Sedang dikerjakan${order.finisher_name ? ` (${order.finisher_name})` : ''}`}
                        </small>
                      </div>
                    </div>

                    <div className="finishing-card-summary">
                      <div className="finishing-summary-box">
                        <span>Jumlah Item</span>
                        <strong>{order.items.length} item ({totalQty} pcs)</strong>
                      </div>
                      <div className="finishing-summary-box">
                        <span>Jenis Finishing</span>
                        <strong>{finishTypes.size > 0 ? `${finishTypes.size} jenis` : 'Tanpa Finishing'}</strong>
                      </div>
                    </div>

                    <div className="finishing-dash-foot">
                      <span className="muted small">
                        <Clock size={12} style={{ verticalAlign: 'middle' }} /> Deadline: <b>{order.deadline ? fmtDate(order.deadline) : '—'}</b>
                      </span>
                      <div className="row-gap">
                        <Button variant="secondary" size="sm" onClick={() => navigate(`/orders/${order.id}`)}>
                          Detail Order
                        </Button>
                        <Button size="sm" onClick={() => navigate('/finishing')}>
                          {waiting ? 'Kerjakan' : 'Packing'} <ArrowRight size={14} />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : isOperator ? (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><Printer size={17} /> Order Selesai Desain &amp; Proofing — Siap / Proses Cetak</h3>
              <p>Menampilkan order yang sudah selesai proses desain dan proofing (ACC) untuk segera diterima dan dicetak.</p>
            </div>
            <Button variant="soft" size="sm" onClick={() => navigate('/operator')}>
              Buka Operator Cetak <ArrowRight size={14} />
            </Button>
          </div>

          {activeOperatorOrders.length === 0 ? (
            <Empty
              icon={<Printer size={28} />}
              title="Belum ada order siap cetak"
              message="Order otomatis tampil di sini setelah desainer mengunggah file cetak dan proofing disetujui."
            />
          ) : (
            <div className="finishing-dash-grid">
              {activeOperatorOrders.map((order) => {
                const previewUrl = order.preview_active?.file_url || order.items.find((i) => i.preview_url)?.preview_url || null;
                const totalQty = Number(order.total_qty) || order.items.reduce((sum, i) => sum + Number(i.qty || 0), 0);
                const itemCount = Number(order.item_count) || order.items.length;
                const filesReady = Number(order.files_ready ?? order.items.filter((i) => i.file_print).length);
                const matTypes = Array.from(
                  new Set(order.items.map((i) => (i as { material_type?: string }).material_type || 'Lainnya')),
                );
                const waitingAccept = !order.accepted || order.status === 'siap_cetak';
                return (
                  <article className="finishing-dash-card" key={order.id}>
                    <div className="finishing-dash-head">
                      <div className="finishing-dash-title">
                        <div className="row-gap">
                          <strong>{order.no_nota}</strong>
                          <OrderStatusBadge status={order.status} />
                          {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                        </div>
                        <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                        <small className="muted">
                          {waitingAccept
                            ? 'Selesai desain & proofing — menunggu diterima operator'
                            : order.status === 'proses_cetak'
                              ? 'Sedang dalam proses cetak'
                              : 'Sudah diterima — siap ditata ke grup cetak'}
                        </small>
                      </div>
                    </div>

                    {previewUrl && (
                      <a
                        href={previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="operator-card-preview"
                        title="Lihat preview ukuran penuh"
                      >
                        <img src={previewUrl} alt={`Preview ${order.no_nota}`} />
                      </a>
                    )}

                    <div className="finishing-card-summary">
                      <div className="finishing-summary-box">
                        <span>Jumlah Item</span>
                        <strong>{itemCount} item ({totalQty} pcs)</strong>
                      </div>
                      <div className="finishing-summary-box">
                        <span>File Cetak TIF</span>
                        <strong>{filesReady}/{itemCount} siap</strong>
                        {matTypes.length > 0 && <small>{matTypes.join(', ')}</small>}
                      </div>
                    </div>

                    <div className="finishing-dash-foot">
                      <span className="muted small">
                        <Clock size={12} style={{ verticalAlign: 'middle' }} /> Deadline: <b>{order.deadline ? fmtDate(order.deadline) : '—'}</b>
                      </span>
                      <div className="row-gap">
                        <Button variant="secondary" size="sm" onClick={() => navigate(`/orders/${order.id}`)}>
                          Detail Order
                        </Button>
                        <Button size="sm" onClick={() => navigate(`/operator/orders/${order.id}`)}>
                          {waitingAccept ? 'Terima & TIF' : 'Proses Cetak'} <ArrowRight size={14} />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="dashboard-grid">
            <section className="card">
              <div className="card-head">
                <div><h3>Order terbaru</h3><p>8 order terakhir masuk ke sistem.</p></div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/orders')}>Semua order <ArrowRight size={14} /></Button>
              </div>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr><th>Nota</th><th>Pelanggan</th><th>Status</th>{canFinance && <th>Total</th>}<th>Masuk</th></tr>
                  </thead>
                  <tbody>
                    {data.recent_orders.map((order) => (
                      <tr key={order.id} className="clickable" onClick={() => navigate(`/orders/${order.id}`)}>
                        <td>
                          <div className="nota-cell">
                            <strong>{order.no_nota}</strong>
                            <span>{order.item_count} item</span>
                          </div>
                        </td>
                        <td>
                          <div className="customer-cell"><strong>{order.customer_name}</strong><span>{order.customer_company || '—'}</span></div>
                        </td>
                        <td><OrderStatusBadge status={order.status} /></td>
                        {canFinance && <td className="money">{rp(order.total)}</td>}
                        <td className="muted-cell">{relativeTime(order.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.recent_orders.length === 0 && <Empty title="Belum ada order" message="Buat order pertama Anda." />}
              </div>
            </section>

            <div className="stack">
              {canFinance && (
                <section className="card">
                  <div className="card-head">
                    <div><h3>Arus kas 14 hari</h3><p>Pembayaran yang diterima.</p></div>
                    <span className="badge badge-teal">{rp(data.chart.reduce((sum, item) => sum + Number(item.total), 0))}</span>
                  </div>
                  {chartData.length ? <BarChart data={chartData} height={150} format={compact} /> : <Empty title="Belum ada pembayaran" icon={<TrendingUp size={24} />} />}
                </section>
              )}
              <section className="card">
                <div className="card-head"><div><h3>Produk terlaris</h3><p>30 hari terakhir.</p></div></div>
                <div className="rank-list">
                  {data.top_products.map((product, index) => (
                    <div className="rank-item" key={product.name}>
                      <span className={`rank-no rank-${index + 1}`}>{index + 1}</span>
                      <div><strong>{product.name}</strong><span>{Number(product.qty)} qty</span></div>
                      {canFinance && <b>{rp(product.omzet)}</b>}
                    </div>
                  ))}
                  {data.top_products.length === 0 && <Empty title="Belum ada data produk" />}
                </div>
              </section>
            </div>
          </div>

          <section className="card">
            <div className="card-head">
              <div><h3>Progress produksi aktif</h3><p>Ringkasan order yang sedang berjalan.</p></div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/production')}>Monitoring <ArrowRight size={14} /></Button>
            </div>
            <div className="order-mini-grid">
              {data.recent_orders.filter((order) => !['selesai', 'dibatalkan'].includes(order.status)).slice(0, 4).map((order) => (
                <button key={order.id} className="order-mini" onClick={() => navigate(`/orders/${order.id}`)}>
                  <div className="order-mini-top">
                    <strong>{order.no_nota}</strong>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <span>{order.customer_name} • {order.customer_company}</span>
                  <ProgressBar value={orderProgress(order)} />
                  <div className="order-mini-foot">
                    <span><Clock size={13} /> {order.deadline ? fmtDate(order.deadline) : 'Tanpa deadline'}</span>
                    {canFinance ? <b>{rp(order.total)}</b> : <span>{order.item_count} item</span>}
                  </div>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function ScrollIcon() {
  return <ReceiptText size={15} />;
}
