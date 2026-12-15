import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BadgeCheck, Boxes, CalendarClock, CheckCircle2, ClipboardList,
  Clock, MapPin, MessageCircle, PackageCheck, ReceiptText, RefreshCw, Save, Users, Wallet,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { fmtDate, fmtDateTime, rp, todayISO } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import { Badge, Button, Empty, ErrorState, PageHeader, PageLoader } from '../components/ui';

interface CmdOrder { id: number; no_nota: string; customer_name: string; status?: string; priority?: string; deadline?: string | null; due_date?: string | null; days_late?: number; total?: number; paid?: number; remaining?: number; designer_name?: string | null; payment_status?: string; }
interface CmdSession { id: number; user_name: string; role?: string; check_in_at: string; open_minutes?: number; day_offset?: number; check_in_location_status?: string; check_in_distance_m?: number | null; check_in_note?: string | null; }
interface CmdData {
  generated_at: string; today: string;
  counts: {
    overdue: number; due_soon: number; waiting_acc: number; ready_pickup: number; unpaid: number; unpaid_total: number;
    low_stock: number; open_sessions: number; outside_radius: number; belum_absen: number;
    wa_pending: number; wa_failed: number; payroll_pending: number; payroll_pending_nominal: number;
  };
  overdue_orders: CmdOrder[]; due_soon_orders: CmdOrder[]; waiting_acc_orders: CmdOrder[]; unpaid_orders: CmdOrder[];
  ready_pickup_orders: CmdOrder[]; low_stock_materials: Array<{ id: number; name: string; code?: string; remaining_length_m: number; min_length_m?: number }>;
  open_sessions: CmdSession[]; outside_radius_today: CmdSession[]; wa_failed_messages: Array<{ id: number; phone: string; template: string; error_message?: string; customer_name?: string; no_nota?: string }>;
  recent_orders: CmdOrder[];
}
interface StaffUser { id: number; name: string; role: string; }
interface AssignmentOrder extends CmdOrder {
  design_status?: string; created_at: string; updated_at?: string; item_count?: number;
  designer_id?: number | null; operator_id?: number | null; finisher_id?: number | null;
  operator_name?: string | null; finisher_name?: string | null; customer_company?: string | null;
}
interface AssignmentData {
  orders: AssignmentOrder[];
  staff: StaffUser[];
  workload: Record<string, Record<string, number>>;
}
interface Draft { priority: string; deadline: string; designer_id: string; operator_id: string; finisher_id: string; }

const ROLE_LABEL: Record<string, string> = {
  desainer: 'Desainer', operator_cetak: 'Operator Cetak', finishing: 'Finishing', admin: 'Admin', advertising: 'Advertising',
};

export default function CommandCenterPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState<CmdData | null>(null);
  const [assign, setAssign] = useState<AssignmentData | null>(null);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState('');
  const [lastSync, setLastSync] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoadError('');
    try {
      const [cmd, asg] = await Promise.all([
        api<CmdData>('/api/admin/command-center'),
        api<AssignmentData>('/api/production/assignments'),
      ]);
      setData(cmd);
      setAssign(asg);
      setDrafts((prev) => {
        const next: Record<number, Draft> = { ...prev };
        for (const order of asg.orders) {
          if (next[order.id] && silent) continue;
          next[order.id] = {
            priority: order.priority || 'normal',
            deadline: order.deadline ? String(order.deadline).slice(0, 10) : '',
            designer_id: order.designer_id ? String(order.designer_id) : '',
            operator_id: order.operator_id ? String(order.operator_id) : '',
            finisher_id: order.finisher_id ? String(order.finisher_id) : '',
          };
        }
        return next;
      });
      setLastSync(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (error) {
      if (!silent) setLoadError((error as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const schedule = useCallback(() => {
    window.setTimeout(() => { void load(true); }, 300);
  }, [load]);
  useRealtime((event) => {
    if (['order:changed', 'payment:changed', 'attendance:updated', 'wa:changed', 'notification', 'production:changed'].includes(event.type)) schedule();
  }, [schedule]);

  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  const staffByRole = useMemo(() => ({
    desainer: (assign?.staff || []).filter((s) => s.role === 'desainer'),
    operator_cetak: (assign?.staff || []).filter((s) => s.role === 'operator_cetak'),
    finishing: (assign?.staff || []).filter((s) => s.role === 'finishing'),
  }), [assign]);

  const updateDraft = (id: number, patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || { priority: 'normal', deadline: '', designer_id: '', operator_id: '', finisher_id: '' }), ...patch } }));
  };

  const saveAssignment = async (order: AssignmentOrder) => {
    const draft = drafts[order.id];
    if (!draft) return;
    setSaving(`order-${order.id}`);
    try {
      await api(`/api/orders/${order.id}/assignment`, {
        method: 'PUT',
        body: JSON.stringify({
          priority: draft.priority,
          deadline: draft.deadline || null,
          designer_id: draft.designer_id ? Number(draft.designer_id) : null,
          operator_id: draft.operator_id ? Number(draft.operator_id) : null,
          finisher_id: draft.finisher_id ? Number(draft.finisher_id) : null,
        }),
      });
      toast.success('Penugasan disimpan', order.no_nota);
      await load(true);
    } catch (error) {
      toast.error('Gagal menyimpan penugasan', (error as Error).message);
    } finally { setSaving(''); }
  };

  const refreshAssign = () => { setDrafts({}); void load(true); };

  if (loading) return <PageLoader label="Memuat pusat kendali admin..." />;
  if (loadError || !data) return <ErrorState message={loadError || 'Data tidak tersedia'} onRetry={() => { setLoading(true); void load(); }} />;

  const counts = data.counts;

  const listCard = (
    title: string, icon: React.ReactNode, count: number, to: string,
    rows: React.ReactNode, emptyText: string,
  ) => (
    <section className="card cc-card">
      <div className="card-head">
        <div><h3>{icon} {title}</h3><p>{count} item perlu ditangani</p></div>
        <Button size="sm" variant="ghost" onClick={() => navigate(to)}>Buka <ArrowRight size={13} /></Button>
      </div>
      {rows || <p className="muted small">{emptyText}</p>}
    </section>
  );

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Admin"
        title="Pusat Kendali Admin"
        subtitle="Kokpit harian: deadline, ACC, piutang, stok, absensi, WhatsApp, payroll, dan penugasan produksi — realtime."
        actions={(
          <div className="row-gap">
            <span className="muted small">Diperbarui {lastSync || '-'}</span>
            <Button variant="secondary" icon={<RefreshCw size={15} />} onClick={() => { void load(true); }}>Muat ulang</Button>
          </div>
        )}
      />

      <div className="stat-grid">
        <button type="button" className="stat-card stat-red cc-stat" onClick={() => navigate('/orders')}>
          <div className="stat-icon"><AlertTriangle size={20} /></div>
          <div className="stat-body"><span className="stat-label">Lewat deadline</span><strong className="stat-value">{counts.overdue}</strong><span className="stat-sub">{counts.due_soon} jatuh tempo ≤ 2 hari</span></div>
        </button>
        <button type="button" className="stat-card stat-amber cc-stat" onClick={() => navigate('/design')}>
          <div className="stat-icon"><BadgeCheck size={20} /></div>
          <div className="stat-body"><span className="stat-label">Menunggu ACC</span><strong className="stat-value">{counts.waiting_acc}</strong><span className="stat-sub">Perlu ditindaklanjuti</span></div>
        </button>
        <button type="button" className="stat-card stat-teal cc-stat" onClick={() => navigate('/cashier')}>
          <div className="stat-icon"><Wallet size={20} /></div>
          <div className="stat-body"><span className="stat-label">Piutang berjalan</span><strong className="stat-value">{rp(counts.unpaid_total)}</strong><span className="stat-sub">{counts.unpaid} nota belum lunas</span></div>
        </button>
        <button type="button" className="stat-card stat-green cc-stat" onClick={() => navigate('/pickup')}>
          <div className="stat-icon"><PackageCheck size={20} /></div>
          <div className="stat-body"><span className="stat-label">Siap diambil</span><strong className="stat-value">{counts.ready_pickup}</strong><span className="stat-sub">Menunggu pelanggan</span></div>
        </button>
        <button type="button" className="stat-card stat-amber cc-stat" onClick={() => navigate('/stock')}>
          <div className="stat-icon"><Boxes size={20} /></div>
          <div className="stat-body"><span className="stat-label">Stok menipis</span><strong className="stat-value">{counts.low_stock}</strong><span className="stat-sub">Bahan di bawah batas</span></div>
        </button>
        <button type="button" className="stat-card stat-indigo cc-stat" onClick={() => navigate('/attendance')}>
          <div className="stat-icon"><Clock size={20} /></div>
          <div className="stat-body"><span className="stat-label">Sedang kerja</span><strong className="stat-value">{counts.open_sessions}</strong><span className="stat-sub">{counts.outside_radius} luar radius • {counts.belum_absen} belum absen</span></div>
        </button>
        <button type="button" className="stat-card stat-purple cc-stat" onClick={() => navigate('/whatsapp')}>
          <div className="stat-icon"><MessageCircle size={20} /></div>
          <div className="stat-body"><span className="stat-label">WA pending / gagal</span><strong className="stat-value">{counts.wa_pending + counts.wa_failed}</strong><span className="stat-sub">{counts.wa_pending} pending • {counts.wa_failed} gagal</span></div>
        </button>
        <button type="button" className="stat-card stat-blue cc-stat" onClick={() => navigate('/payroll')}>
          <div className="stat-icon"><ReceiptText size={20} /></div>
          <div className="stat-body"><span className="stat-label">Payroll menunggu ACC</span><strong className="stat-value">{counts.payroll_pending}</strong><span className="stat-sub">{rp(counts.payroll_pending_nominal)}</span></div>
        </button>
      </div>

      <div className="cc-grid">
        {listCard('Order Lewat / Mendekati Deadline', <CalendarClock size={17} />, counts.overdue + counts.due_soon, '/orders',
          [...data.overdue_orders, ...data.due_soon_orders].length ? (
            <div className="cc-list">
              {data.overdue_orders.map((o) => (
                <button type="button" key={`late-${o.id}`} className="cc-item" onClick={() => navigate(`/orders/${o.id}`)}>
                  <span><b>{o.no_nota}</b> • {o.customer_name}{o.priority === 'express' ? ' • EXPRESS' : ''}</span>
                  <Badge tone="red">Telat {o.days_late} hari</Badge>
                </button>
              ))}
              {data.due_soon_orders.map((o) => (
                <button type="button" key={`soon-${o.id}`} className="cc-item" onClick={() => navigate(`/orders/${o.id}`)}>
                  <span><b>{o.no_nota}</b> • {o.customer_name}</span>
                  <Badge tone="amber">Deadline {fmtDate(o.deadline)}</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Tidak ada order mendesak.')}

        {listCard('Menunggu ACC Desain', <BadgeCheck size={17} />, counts.waiting_acc, '/design',
          data.waiting_acc_orders.length ? (
            <div className="cc-list">
              {data.waiting_acc_orders.map((o) => (
                <button type="button" key={o.id} className="cc-item" onClick={() => navigate(`/orders/${o.id}`)}>
                  <span><b>{o.no_nota}</b> • {o.customer_name} • {o.designer_name || 'belum ada desainer'}</span>
                  <Badge tone="amber">Menunggu ACC</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Tidak ada order menunggu ACC.')}

        {listCard('Piutang Berjalan', <Wallet size={17} />, counts.unpaid, '/cashier',
          data.unpaid_orders.length ? (
            <div className="cc-list">
              {data.unpaid_orders.map((o) => (
                <button type="button" key={o.id} className="cc-item" onClick={() => navigate('/billing')}>
                  <span><b>{o.no_nota}</b> • {o.customer_name} • sisa <b>{rp(o.remaining)}</b>{o.due_date ? ` • tempo ${fmtDate(o.due_date)}` : ''}</span>
                  <Badge tone={o.payment_status === 'dp' ? 'blue' : 'amber'}>{o.payment_status === 'dp' ? 'DP' : 'Belum lunas'}</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Tidak ada piutang.')}

        {listCard('Absensi Perlu Perhatian', <MapPin size={17} />, counts.open_sessions + counts.outside_radius, '/attendance',
          (data.open_sessions.length || data.outside_radius_today.length) ? (
            <div className="cc-list">
              {data.open_sessions.map((s) => (
                <button type="button" key={`open-${s.id}`} className="cc-item" onClick={() => navigate('/attendance')}>
                  <span><b>{s.user_name}</b> • masuk {fmtDateTime(s.check_in_at)}{Number(s.day_offset) > 0 ? ' (lintas hari)' : ''}</span>
                  <Badge tone={Number(s.day_offset) > 0 ? 'red' : 'green'}>Sedang kerja</Badge>
                </button>
              ))}
              {data.outside_radius_today.slice(0, 4).map((s) => (
                <button type="button" key={`out-${s.id}`} className="cc-item" onClick={() => navigate('/attendance')}>
                  <span><b>{s.user_name}</b> • {fmtDateTime(s.check_in_at)}{s.check_in_distance_m ? ` • ${s.check_in_distance_m} m` : ''}</span>
                  <Badge tone="amber">Luar radius</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Semua absensi terpantau normal.')}

        {listCard('Stok Bahan Menipis', <Boxes size={17} />, counts.low_stock, '/stock',
          data.low_stock_materials.length ? (
            <div className="cc-list">
              {data.low_stock_materials.map((m) => (
                <button type="button" key={m.id} className="cc-item" onClick={() => navigate('/stock')}>
                  <span><b>{m.code ? `${m.code} • ` : ''}{m.name}</b></span>
                  <Badge tone="amber">Sisa {Number(m.remaining_length_m).toFixed(1)} m</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Stok bahan aman.')}

        {listCard('WhatsApp Gagal / Pending', <MessageCircle size={17} />, counts.wa_failed + counts.wa_pending, '/whatsapp',
          data.wa_failed_messages.length ? (
            <div className="cc-list">
              {data.wa_failed_messages.map((w) => (
                <button type="button" key={w.id} className="cc-item" onClick={() => navigate('/whatsapp')}>
                  <span><b>{w.customer_name || w.phone}</b> • {w.template}{w.no_nota ? ` • ${w.no_nota}` : ''} — {w.error_message || 'gagal'}</span>
                  <Badge tone="red">Gagal</Badge>
                </button>
              ))}
            </div>
          ) : null, 'Tidak ada pesan gagal.')}
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h3><ClipboardList size={17} /> Penugasan &amp; Antrean Produksi</h3>
            <p>Atur prioritas, janji selesai (deadline), desainer, operator, dan finishing untuk order aktif.</p>
          </div>
          <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={refreshAssign}>Muat ulang penugasan</Button>
        </div>

        <div className="cc-workload">
          {(['desainer', 'operator_cetak', 'finishing'] as const).map((role) => (
            <div key={role} className="cc-workload-group">
              <strong><Users size={14} /> {ROLE_LABEL[role]}</strong>
              <div className="row-gap">
                {staffByRole[role].map((staff) => (
                  <Badge key={staff.id} tone={Number(assign?.workload?.[role]?.[staff.id] || 0) > 2 ? 'amber' : 'blue'}>
                    {staff.name}: {Number(assign?.workload?.[role]?.[staff.id] || 0)} order
                  </Badge>
                ))}
                {staffByRole[role].length === 0 && <span className="muted small">Belum ada staf aktif.</span>}
              </div>
            </div>
          ))}
        </div>

        {(assign?.orders || []).length === 0 ? (
          <Empty icon={<CheckCircle2 size={28} />} title="Tidak ada order aktif" message="Semua order sudah selesai atau dibatalkan." />
        ) : (
          <div className="table-wrap">
            <table className="table cc-assignment-table">
              <thead>
                <tr>
                  <th>Order / Pelanggan</th><th>Prioritas</th><th>Deadline</th>
                  <th>Desainer</th><th>Operator</th><th>Finishing</th><th />
                </tr>
              </thead>
              <tbody>
                {(assign?.orders || []).map((order) => {
                  const draft = drafts[order.id] || { priority: order.priority || 'normal', deadline: order.deadline ? String(order.deadline).slice(0, 10) : '', designer_id: order.designer_id ? String(order.designer_id) : '', operator_id: order.operator_id ? String(order.operator_id) : '', finisher_id: order.finisher_id ? String(order.finisher_id) : '' };
                  return (
                    <tr key={order.id}>
                      <td>
                        <button type="button" className="link-strong" onClick={() => navigate(`/orders/${order.id}`)}>{order.no_nota}</button>
                        <div className="cell-sub">{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</div>
                        <div className="cell-sub">{order.item_count || 0} item • {order.status}</div>
                      </td>
                      <td>
                        <select className="input select-sm" value={draft.priority} onChange={(e) => updateDraft(order.id, { priority: e.target.value })}>
                          <option value="normal">Normal</option>
                          <option value="express">Express</option>
                        </select>
                      </td>
                      <td>
                        <input className="input" type="date" value={draft.deadline} min={todayISO()} onChange={(e) => updateDraft(order.id, { deadline: e.target.value })} />
                      </td>
                      <td>
                        <select className="input select-sm" value={draft.designer_id} onChange={(e) => updateDraft(order.id, { designer_id: e.target.value })}>
                          <option value="">— Belum —</option>
                          {staffByRole.desainer.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="input select-sm" value={draft.operator_id} onChange={(e) => updateDraft(order.id, { operator_id: e.target.value })}>
                          <option value="">— Belum —</option>
                          {staffByRole.operator_cetak.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="input select-sm" value={draft.finisher_id} onChange={(e) => updateDraft(order.id, { finisher_id: e.target.value })}>
                          <option value="">— Belum —</option>
                          {staffByRole.finishing.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <Button size="sm" variant="soft" icon={<Save size={13} />} loading={saving === `order-${order.id}`} onClick={() => saveAssignment(order)}>Simpan</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
