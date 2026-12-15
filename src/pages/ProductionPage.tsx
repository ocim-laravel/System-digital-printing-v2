import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity, ArrowRight, Clock, Filter, Layers, PackageCheck, Palette, Printer, RefreshCw, Search,
  ShoppingBag, Truck, Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Order } from '../lib/types';
import { fmtDate, orderProgress, ORDER_STATUS, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import DivisionAttendance from '../components/DivisionAttendance';
import {
  Badge, Empty, OrderStatusBadge, PageHeader, ErrorState, PageLoader, ProgressBar, SearchBox, Thumb,
} from '../components/ui';

interface BoardData {
  orders: Order[];
  stage_counts: Record<string, number>;
}

const COLUMNS = [
  { key: 'desain', title: 'Desain & ACC', tone: 'purple', icon: <Palette size={16} />, statuses: ['baru', 'desain', 'menunggu_acc', 'revisi'] },
  { key: 'siap', title: 'Siap Cetak', tone: 'blue', icon: <Layers size={16} />, statuses: ['siap_cetak'] },
  { key: 'cetak', title: 'Cetak', tone: 'cyan', icon: <Printer size={16} />, statuses: ['antrean_cetak', 'proses_cetak'] },
  { key: 'finishing', title: 'Finishing', tone: 'indigo', icon: <PackageCheck size={16} />, statuses: ['antrean_finishing', 'proses_finishing'] },
  { key: 'ambil', title: 'Siap Diambil', tone: 'green', icon: <Truck size={16} />, statuses: ['siap_diambil'] },
];

export default function ProductionPage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<BoardData>({ orders: [], stage_counts: {} });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyExpress, setOnlyExpress] = useState(false);
  const isReadOnly = user?.role === 'finishing';
  const canFinance = ['super_admin', 'admin', 'owner'].includes(user?.role || '');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setData(await api<BoardData>('/api/production/board'));
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat monitoring', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.orders.filter((order) => {
      if (onlyExpress && order.priority !== 'express') return false;
      if (!q) return true;
      return (canFinance && (order.no_nota || '').toLowerCase().includes(q))
        || (order.customer_name || '').toLowerCase().includes(q)
        || (order.customer_company || '').toLowerCase().includes(q)
        || (order.items || []).some((item) => (item.name || '').toLowerCase().includes(q));
    });
  }, [data.orders, search, onlyExpress, canFinance]);

  const totalActive = data.orders.length;
  const wip = data.orders.filter((o) => ['proses_cetak', 'proses_finishing', 'antrean_cetak', 'antrean_finishing'].includes(o.status)).length;

  if (loading) return <PageLoader label="Memuat papan produksi..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Monitoring Realtime"
        title="Papan Produksi"
        subtitle="Pantau pergerakan setiap order dari desain hingga siap diambil."
        actions={<button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={15} /><span>Muat ulang</span></button>}
      />

      <DivisionAttendance />

      {isReadOnly && (
        <div className="alert alert-indigo">
          <Activity size={17} />
          <div>
            <strong>Mode Pantau (Baca Saja):</strong> Role Finishing hanya dapat melihat progres produksi di halaman monitoring tanpa mengubah data atau membuka aksi lain.
          </div>
        </div>
      )}

      <div className="mini-stats">
        <div className="mini-stat"><span><Activity size={16} /> Order aktif</span><strong>{totalActive}</strong></div>
        <div className="mini-stat"><span><Printer size={16} /> Dalam proses</span><strong>{wip}</strong></div>
        <div className="mini-stat"><span><Users size={16} /> Menunggu ACC</span><strong>{data.stage_counts.menunggu_acc || 0}</strong></div>
        <div className="mini-stat"><span><Truck size={16} /> Siap diambil</span><strong>{data.stage_counts.siap_diambil || 0}</strong></div>
      </div>

      <div className="board-toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder={canFinance ? 'Cari nota atau pelanggan...' : 'Cari pelanggan atau item...'} />
        <button className={`pill ${onlyExpress ? 'active' : ''}`} onClick={() => setOnlyExpress((v) => !v)}><Filter size={13} /> Express saja</button>
      </div>

      <div className="board">
        {COLUMNS.map((column) => {
          const orders = filtered.filter((order) => column.statuses.includes(order.status));
          return (
            <section className={`board-column tone-${column.tone}`} key={column.key}>
              <div className="board-head">
                <span className="board-icon">{column.icon}</span>
                <strong>{column.title}</strong>
                <Badge tone={column.tone}>{orders.length}</Badge>
              </div>
              <div className="board-cards">
                {orders.map((order) => {
                  const content = (
                    <>
                      <div className="board-card-top">
                        <strong>{canFinance ? order.no_nota : order.customer_name}</strong>
                        {order.priority === 'express' && <span className="badge badge-orange">Express</span>}
                      </div>
                      {canFinance && <span className="board-customer">{order.customer_name}</span>}
                      <span className="board-company">{order.customer_company || 'Pelanggan umum'}</span>
                      <div className="board-items">
                        {order.items.slice(0, 3).map((item) => (
                          <div key={item.id} className="board-item">
                            <Thumb src={item.preview_url} size={30} />
                            <span>{item.name}</span>
                            <b>{item.qty}×</b>
                          </div>
                        ))}
                        {order.items.length > 3 && <span className="board-more">+{order.items.length - 3} item lain</span>}
                      </div>
                      <OrderStatusBadge status={order.status} />
                      <ProgressBar value={orderProgress(order)} />
                      <div className="board-foot">
                        <span><Clock size={12} /> {order.deadline ? fmtDate(order.deadline) : 'Tanpa deadline'}</span>
                        {canFinance ? <b>{rp(order.total)}</b> : <span>{order.items.length} item</span>}
                      </div>
                    </>
                  );
                  return isReadOnly ? (
                    <article className="board-card is-readonly" key={order.id}>
                      {content}
                    </article>
                  ) : (
                    <button className="board-card" key={order.id} onClick={() => navigate(`/orders/${order.id}`)}>
                      {content}
                    </button>
                  );
                })}
                {orders.length === 0 && <div className="board-empty">Tidak ada order</div>}
              </div>
            </section>
          );
        })}
      </div>

      <section className="card">
        <div className="card-head"><div><h3><Activity size={17} /> Semua Order Aktif</h3><p>Daftar ringkas order yang belum selesai.</p></div></div>
        <div className="table-wrap">
          <table className="table table-compact">
            <thead>
              <tr>
                {canFinance && <th>Nota</th>}
                <th>Pelanggan</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Deadline</th>
                {canFinance && <th>Total</th>}
                {!isReadOnly && <th />}
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => (
                <tr
                  key={order.id}
                  className={isReadOnly ? undefined : 'clickable'}
                  onClick={isReadOnly ? undefined : () => navigate(`/orders/${order.id}`)}
                >
                  {canFinance && <td><strong>{order.no_nota}</strong></td>}
                  <td>{order.customer_name}<div className="cell-sub">{order.customer_company || '—'}</div></td>
                  <td><OrderStatusBadge status={order.status} /></td>
                  <td className="progress-cell"><ProgressBar value={orderProgress(order)} label={`${orderProgress(order)}%`} /></td>
                  <td>{order.deadline ? fmtDate(order.deadline) : '—'}</td>
                  {canFinance && <td className="money">{rp(order.total)}</td>}
                  {!isReadOnly && <td><ArrowRight size={16} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <Empty icon={<ShoppingBag size={30} />} title="Tidak ada order aktif" />}
        </div>
      </section>
    </div>
  );
}
