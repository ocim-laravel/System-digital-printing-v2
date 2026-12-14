import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, CalendarClock, FileDown, FileUp, Filter, Plus, ReceiptText, ShoppingBag, Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, apiDownload } from '../lib/api';
import type { Order } from '../lib/types';
import {
  fmtDate, orderProgress, ORDER_STATUS, rp, todayISO,
} from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Button, Empty, ErrorState, OrderStatusBadge, PageHeader, PageLoader, PaymentBadge, ProgressBar, SearchBox,
} from '../components/ui';
import ImportOrderModal from '../components/ImportOrderModal';

const FILTERS = [
  { key: 'all', label: 'Semua', status: 'all' },
  { key: 'active', label: 'Aktif', status: 'active' },
  { key: 'design', label: 'Desain', status: 'baru,desain,menunggu_acc,revisi' },
  { key: 'print', label: 'Cetak', status: 'siap_cetak,antrean_cetak,proses_cetak' },
  { key: 'finishing', label: 'Finishing', status: 'antrean_finishing,proses_finishing' },
  { key: 'pickup', label: 'Siap Diambil', status: 'siap_diambil' },
  { key: 'done', label: 'Selesai', status: 'selesai' },
  { key: 'cancel', label: 'Dibatalkan', status: 'dibatalkan' },
];

export default function OrdersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(params.get('status') || 'all');
  const [payment, setPayment] = useState(params.get('payment') || '');
  const [overdue, setOverdue] = useState(params.get('overdue') === '1');
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const role = user?.role || '';
  const canFinance = ['admin', 'owner', 'super_admin'].includes(role);
  const isOperator = role === 'operator_cetak';
  const filters = useMemo(
    () => (isOperator ? FILTERS.filter((f) => f.key !== 'design' && f.key !== 'cancel') : FILTERS),
    [isOperator],
  );
  const detailPath = (orderId: number) => (isOperator ? `/operator/orders/${orderId}` : `/orders/${orderId}`);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ limit: '100', status });
      if (search.trim()) query.set('q', search.trim());
      if (payment) query.set('payment_status', payment);
      if (overdue) query.set('overdue', '1');
      const data = await api<{ orders: Order[] }>(`/api/orders?${query}`);
      setOrders(data.orders);
      setLoadError('');
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat order', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, status, payment, overdue, toast]);

  useEffect(() => { setLoading(true); const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useRealtime(() => load(), [load]);

  useEffect(() => {
    const next: Record<string, string> = {};
    if (status !== 'all') next.status = status;
    if (payment) next.payment = payment;
    if (overdue) next.overdue = '1';
    setParams(next, { replace: true });
  }, [status, payment, overdue, setParams]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const query = new URLSearchParams({ status });
      if (search.trim()) query.set('q', search.trim());
      if (payment) query.set('payment_status', payment);
      if (overdue) query.set('overdue', '1');
      await apiDownload(`/api/orders/export.csv?${query}`, `order-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success('Export selesai', 'File CSV berhasil diunduh.');
    } catch (error) {
      toast.error('Gagal export', (error as Error).message);
    } finally { setExporting(false); }
  };

  const summary = useMemo(() => ({
    total: orders.length,
    active: orders.filter((o) => !['selesai', 'dibatalkan'].includes(o.status)).length,
    unpaid: orders.filter((o) => o.payment_status !== 'lunas' && o.status !== 'dibatalkan').reduce((sum, o) => sum + Number(o.remaining || 0), 0),
    express: orders.filter((o) => o.priority === 'express' && !['selesai', 'dibatalkan'].includes(o.status)).length,
    overdue: orders.filter((o) => o.deadline && String(o.deadline).slice(0, 10) < todayISO() && !['selesai', 'dibatalkan'].includes(o.status)).length,
  }), [orders]);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Order & Produksi"
        title="Manajemen Order"
        subtitle={isOperator ? 'Menampilkan order yang sudah memiliki file TIF siap cetak. Klik baris untuk membuka detail & unduh TIF.' : 'Semua order, status produksi, pembayaran, dan deadline dalam satu tempat.'}
        actions={
          <>
            {canFinance && (
              <Button variant="secondary" icon={<FileDown size={16} />} loading={exporting} onClick={exportCsv}>Export CSV</Button>
            )}
            {['admin', 'super_admin'].includes(role) && (
              <Button variant="secondary" icon={<FileUp size={16} />} onClick={() => setImportOpen(true)}>Import Excel</Button>
            )}
            {['admin', 'owner', 'super_admin'].includes(role) && <Button icon={<Plus size={16} />} onClick={() => navigate('/orders/new')}>Buat Order</Button>}
          </>
        }
      />

      <div className="mini-stats">
        <div className="mini-stat"><span><ShoppingBag size={16} /> Total tampil</span><strong>{summary.total}</strong></div>
        <div className="mini-stat"><span><CalendarClock size={16} /> Aktif</span><strong>{summary.active}</strong></div>
        {canFinance && <div className="mini-stat"><span><Wallet size={16} /> Piutang</span><strong>{rp(summary.unpaid)}</strong></div>}
        <div className="mini-stat"><span><Filter size={16} /> Express</span><strong>{summary.express}</strong></div>
        <button
          type="button"
          className={`mini-stat mini-stat-button ${overdue ? 'active' : ''}`}
          onClick={() => setOverdue((value) => !value)}
          title="Tampilkan hanya order yang melewati deadline"
        >
          <span><CalendarClock size={16} /> Terlambat</span><strong className={summary.overdue ? 'text-danger' : ''}>{summary.overdue}</strong>
        </button>
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="filter-pills">
            {filters.map((filter) => (
              <button key={filter.key} className={`pill ${status === filter.status ? 'active' : ''}`} onClick={() => setStatus(filter.status)}>
                {filter.label}
              </button>
            ))}
          </div>
          <div className="filter-actions">
            <SearchBox value={search} onChange={setSearch} placeholder="Cari nota, pelanggan, perusahaan..." />
            {canFinance && (
              <select className="input select-sm" value={payment} onChange={(e) => setPayment(e.target.value)}>
                <option value="">Semua pembayaran</option>
                <option value="belum_lunas">Belum lunas</option>
                <option value="dp">DP</option>
                <option value="lunas">Lunas</option>
              </select>
            )}
          </div>
        </div>

        {loading ? <PageLoader /> : loadError ? (
          <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />
        ) : (
          <div className="table-wrap">
            <table className="table orders-table">
              <thead>
                <tr>
                  <th>Nota & Pelanggan</th>
                  <th>Status Produksi</th>
                  <th>Progress</th>
                  {isOperator && <th>Diterima</th>}
                  {canFinance && <th>Pembayaran</th>}
                  <th>Deadline</th>
                  {canFinance && <th>Total</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="clickable" onClick={() => navigate(detailPath(order.id))}>
                    <td>
                      <div className="nota-cell">
                        <div className="nota-line">
                          <strong>{order.no_nota}</strong>
                          {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                        </div>
                        <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                        <small>{order.item_count} item • {order.total_qty} qty</small>
                      </div>
                    </td>
                    <td>
                      <OrderStatusBadge status={order.status} />
                      <div className="cell-sub">{order.designer_name || order.operator_name || order.finisher_name || '—'}</div>
                    </td>
                    <td className="progress-cell">
                      <ProgressBar value={orderProgress(order)} label={`${orderProgress(order)}%`} />
                    </td>
                    {isOperator && (
                      <td>
                        <span className={`badge badge-${order.operator_id ? 'green' : 'amber'}`}>{order.operator_id ? 'Diterima' : 'Belum'}</span>
                        <div className="cell-sub">{order.operator_id ? order.operator_name || 'Operator' : 'Menunggu diterima'}</div>
                      </td>
                    )}
                    {canFinance && (
                      <td>
                        <PaymentBadge status={order.payment_status} />
                        <div className="cell-sub">{order.remaining > 0 ? `Sisa ${rp(order.remaining)}` : 'Lunas'}</div>
                      </td>
                    )}
                    <td>
                      <span className={order.priority === 'express' ? 'text-danger' : ''}>{order.deadline ? fmtDate(order.deadline) : '—'}</span>
                      <div className="cell-sub">{fmtDate(order.created_at)}</div>
                    </td>
                    {canFinance && <td className="money">{rp(order.total)}</td>}
                    <td className="row-action">
                      <button
                        className="icon-btn"
                        title="Detail order"
                        onClick={(event) => { event.stopPropagation(); navigate(detailPath(order.id)); }}
                      ><ArrowRight size={17} /></button>
                      {canFinance && (
                        <>
                          <button
                            className="icon-btn"
                            title="Lihat nota"
                            onClick={(event) => { event.stopPropagation(); navigate(`/nota/${order.nota_token || ''}`); }}
                          ><ReceiptText size={16} /></button>
                          {Number(order.remaining) > 0 && order.status !== 'dibatalkan' && (
                            <button
                              className="icon-btn"
                              title="Catat pembayaran"
                              onClick={(event) => { event.stopPropagation(); navigate(`/billing?order=${order.id}`); }}
                            ><Wallet size={16} /></button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {orders.length === 0 && (
              <Empty
                icon={<ShoppingBag size={30} />}
                title="Tidak ada order"
                message={search ? 'Coba kata kunci lain atau ubah filter.' : isOperator ? 'Belum ada order dengan file TIF siap cetak.' : 'Order baru akan muncul di sini.'}
                action={['admin', 'owner', 'super_admin'].includes(role) ? <Button icon={<Plus size={16} />} onClick={() => navigate('/orders/new')}>Buat Order Baru</Button> : undefined}
              />
            )}
          </div>
        )}
      </section>

      <ImportOrderModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSaved={(orderId) => navigate(`/orders/${orderId}`)}
      />
    </div>
  );
}
