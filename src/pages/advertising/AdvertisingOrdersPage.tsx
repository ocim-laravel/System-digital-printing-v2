import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarClock, ClipboardList, Compass, FileText, Hammer, MapPin, Plus,
  RefreshCw, RotateCcw, Wrench,
} from 'lucide-react';
import { useAdvertising } from '../../context/AdvertisingContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { fmtDate, todayISO } from '../../lib/format';
import {
  Badge, Button, ConfirmDialog, Empty, ErrorState, PageHeader, SearchBox, StatCard, Tabs,
} from '../../components/ui';
import DivisionAttendance from '../../components/DivisionAttendance';
import {
  ADV_SERVICE_LABELS, AdvSourceBadge, AdvStatusBadge, AdvTeam,
} from './shared';

export default function AdvertisingOrdersPage() {
  const { orders, tasks, staff, resetDemo, error } = useAdvertising();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState('semua');
  const [q, setQ] = useState('');
  const isOwner = ['owner', 'super_admin'].includes(user?.role || '');
  const isSuperAdmin = user?.role === 'super_admin';

  const today = todayISO();

  const stats = useMemo(() => {
    const activeSurveys =
      tasks.filter((t) => t.type === 'survei' && ['pending_survey', 'in_progress', 'submitted_to_owner'].includes(t.status)).length +
      orders.filter((o) => o.status === 'survei').length;
    const scheduledToday = orders.filter((o) => o.schedule?.install_date === today && o.status !== 'selesai').length;
    const frameProduction = orders.filter((o) => o.status === 'produksi_rangka' || (o.frame_production && o.status !== 'selesai')).length;
    const revisualQueue = orders.filter((o) => o.status === 'revisual_antrean' || (o.is_revisual && o.status !== 'selesai')).length;
    return { activeSurveys, scheduledToday, frameProduction, revisualQueue };
  }, [orders, tasks, today]);

  const filtered = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (tab === 'survei' && o.status !== 'survei') return false;
      if (tab === 'produksi_rangka' && o.status !== 'produksi_rangka') return false;
      if (tab === 'pasang' && !['siap_pasang', 'terjadwal', 'pasang'].includes(o.status)) return false;
      if (tab === 'revisual' && !o.is_revisual && o.status !== 'revisual_antrean') return false;
      if (tab === 'selesai' && o.status !== 'selesai') return false;
      if (!keyword) return true;
      return [
        o.spk_number,
        o.customer_name,
        o.customer_company,
        o.location_address,
        o.printing_no_nota,
        o.pic_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword));
    });
  }, [orders, tab, q]);

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetDemo();
      toast.info('Data demo Advertising direset', 'Seluruh SPK dan tugas survei dikembalikan ke kondisi awal.');
      setConfirmReset(false);
    } catch (error) {
      toast.error('Gagal mereset data', (error as Error).message);
    } finally {
      setResetting(false);
    }
  };

  if (error && orders.length === 0) {
    return <ErrorState message={error} onRetry={() => window.location.reload()} />;
  }

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Advertising"
        title="SPK & Pekerjaan Lapangan"
        subtitle="Fokus pada survei lokasi, pengerjaan rangka, pemasangan outlet, revisi ukuran lapangan & dokumentasi serah terima."
        actions={(
          <>
            {isSuperAdmin && (
              <Button variant="ghost" size="sm" icon={<RotateCcw size={15} />} onClick={() => setConfirmReset(true)}>Reset Demo</Button>
            )}
            <Button variant="secondary" icon={<ClipboardList size={16} />} onClick={() => navigate('/advertising/tasks')}>
              Survei & Tugas Tim
            </Button>
            {isOwner && (
              <Button icon={<Plus size={16} />} onClick={() => navigate('/advertising/create')}>
                Buat SPK Advertising
              </Button>
            )}
          </>
        )}
      />

      {!isOwner && (
        <div className="alert alert-indigo">
          <Compass size={18} />
          <div>
            <strong>Role Advertising:</strong> Fokus pada survei lapangan, pengerjaan rangka, pemasangan &amp; dokumentasi Before/After/Surat Jalan. Akses proses cetak, pembuatan SPK baru, dan notifikasi langsung ke pelanggan dikelola oleh Owner.
          </div>
        </div>
      )}

      <DivisionAttendance role="advertising" />

      <div className="stat-grid">
        <StatCard
          label="Survei Aktif"
          value={stats.activeSurveys}
          sub="Permintaan ukur & survei outlet berjalan"
          icon={<Compass size={20} />}
          tone="purple"
          onClick={() => navigate('/advertising/tasks')}
        />
        <StatCard
          label="Jadwal Pasang Hari Ini"
          value={stats.scheduledToday}
          sub={`Tanggal ${fmtDate(today)}`}
          icon={<CalendarClock size={20} />}
          tone="blue"
          onClick={() => setTab('pasang')}
        />
        <StatCard
          label="Produksi Rangka"
          value={stats.frameProduction}
          sub="SPK dengan fabrikasi rangka besi/neonbox"
          icon={<Hammer size={20} />}
          tone="indigo"
          onClick={() => setTab('produksi_rangka')}
        />
        <StatCard
          label="Antrean Revisual"
          value={stats.revisualQueue}
          sub="Ganti visual dari cetak ke rangka eksisting"
          icon={<RefreshCw size={20} />}
          tone="amber"
          onClick={() => setTab('revisual')}
        />
      </div>

      <section className="card">
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              { key: 'semua', label: 'Semua SPK', count: orders.length },
              { key: 'survei', label: 'Survei', count: orders.filter((o) => o.status === 'survei').length },
              { key: 'produksi_rangka', label: 'Produksi Rangka', count: orders.filter((o) => o.status === 'produksi_rangka').length },
              { key: 'pasang', label: 'Terjadwal & Pasang', count: orders.filter((o) => ['siap_pasang', 'terjadwal', 'pasang'].includes(o.status)).length },
              { key: 'revisual', label: 'Revisual', count: orders.filter((o) => o.is_revisual || o.status === 'revisual_antrean').length },
              { key: 'selesai', label: 'Selesai', count: orders.filter((o) => o.status === 'selesai').length },
            ]}
          />
          <SearchBox value={q} onChange={setQ} placeholder="Cari SPK, pelanggan, lokasi, nota..." />
        </div>

        {filtered.length === 0 ? (
          <Empty
            icon={<Wrench size={26} />}
            title="Belum ada SPK Advertising"
            message={isOwner
              ? 'Buat SPK baru dari order printing, hasil survei lapangan, atau input mandiri.'
              : 'Belum ada SPK Advertising yang perlu dikerjakan. Owner akan membuat SPK dari hasil survei atau order.'}
            action={isOwner ? <Button icon={<Plus size={16} />} onClick={() => navigate('/advertising/create')}>Buat SPK Advertising</Button> : undefined}
          />
        ) : (
          <div className="table-wrap">
            <table className="table orders-table">
              <thead>
                <tr>
                  <th>SPK & Sumber</th>
                  <th>Pelanggan & Lokasi</th>
                  <th>Layanan & Item</th>
                  <th>Jadwal & Tim</th>
                  <th>Status</th>
                  <th className="right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((order) => (
                  <tr key={order.id} className="row-click" onClick={() => navigate(`/advertising/${order.id}`)}>
                    <td>
                      <div className="stack-xs">
                        <div className="row-gap">
                          <strong>{order.spk_number}</strong>
                          {order.is_revisual ? (
                            <Badge tone="orange">REVISUAL</Badge>
                          ) : order.frame_production ? (
                            <Badge tone="indigo">RANGKA</Badge>
                          ) : null}
                        </div>
                        <div className="row-gap">
                          <AdvSourceBadge source={order.source} />
                          {order.printing_no_nota && <span className="muted small">{order.printing_no_nota}</span>}
                        </div>
                        {order.repeat_saved && <Badge tone="teal">Repeat Tersimpan</Badge>}
                      </div>
                    </td>
                    <td>
                      <div className="stack-xs">
                        <strong>{order.customer_company || order.customer_name}</strong>
                        <span className="muted small">{order.customer_name} • PIC: {order.pic_name}</span>
                        <span className="muted small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={12} /> {order.location_address}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="stack-xs">
                        <strong>{ADV_SERVICE_LABELS[order.service_type]}</strong>
                        <div className="row-gap">
                          <Badge tone={order.mode === 'multi_pin' ? 'blue' : 'gray'}>
                            {order.mode === 'multi_pin' ? `Multi-Pin (${order.pins.length})` : 'Single Outlet'}
                          </Badge>
                          <span className="muted small">{order.items.length} item</span>
                          {order.revision_logs.length > 0 && (
                            <Badge tone="amber">{order.revision_logs.length} revisi ukuran</Badge>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="stack-xs">
                        <span className="small">
                          {order.schedule.install_date
                            ? `${fmtDate(order.schedule.install_date)}${order.schedule.install_time ? ` • ${order.schedule.install_time}` : ''}`
                            : 'Belum dijadwalkan'}
                        </span>
                        <AdvTeam teamIds={order.schedule.team_ids} staff={staff} compact />
                      </div>
                    </td>
                    <td>
                      <AdvStatusBadge status={order.status} />
                    </td>
                    <td className="right" onClick={(e) => e.stopPropagation()}>
                      <div className="row-gap" style={{ justifyContent: 'flex-end' }}>
                        <Link className="btn btn-ghost btn-sm" to={`/advertising/${order.id}/surat-jalan`} title="Surat Jalan">
                          <FileText size={14} /> SJ
                        </Link>
                        <Link className="btn btn-soft btn-sm" to={`/advertising/${order.id}`}>
                          Detail
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset data demo Advertising?"
        message="Seluruh SPK dan tugas survei akan dikembalikan ke kondisi awal. Perubahan yang sudah dibuat akan hilang."
        confirmLabel="Reset demo"
        loading={resetting}
        onClose={() => { if (!resetting) setConfirmReset(false); }}
        onConfirm={() => { void handleReset(); }}
      />
    </div>
  );
}
