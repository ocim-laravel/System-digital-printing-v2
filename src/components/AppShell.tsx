import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BadgeCheck, BarChart3, Bell, Boxes, CalendarCheck, ChevronDown, ClipboardList,
  LayoutDashboard, LogOut, Menu, MessageCircle, PackageCheck, Palette, PanelLeftClose, PanelLeftOpen, Printer, ReceiptText,
  Settings, ShieldCheck, ShoppingBag, Users, Wallet, Wifi, X, KeyRound, Plus, Command,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, getToken } from '../lib/api';
import type { NotificationItem } from '../lib/types';
import { ROLE_DESC, ROLE_LABEL, relativeTime } from '../lib/format';
import { emitRealtime } from '../lib/realtime';
import { Avatar, Button, Field, Modal } from './ui';

interface NavItem { to: string; label: string; icon: React.ReactNode; roles: string[]; badge?: 'design' | 'operator' | 'finishing' | 'pickup'; end?: boolean }
interface NavGroup { title: string; items: NavItem[] }

const ALL = ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing'];

const NAV: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: <LayoutDashboard size={18} />, roles: ALL, end: true },
      { to: '/orders', label: 'Manajemen Order', icon: <ShoppingBag size={18} />, roles: ['super_admin', 'owner', 'admin', 'operator_cetak', 'finishing'] },
      { to: '/customers', label: 'Pelanggan', icon: <Users size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/billing', label: 'Tagihan & Nota', icon: <ReceiptText size={18} />, roles: ['super_admin', 'owner', 'admin'] },
    ],
  },
  {
    title: 'Produksi',
    items: [
      { to: '/design', label: 'Workspace Desain', icon: <Palette size={18} />, roles: ['super_admin', 'desainer', 'owner'], badge: 'design' },
      { to: '/operator', label: 'Operator Cetak', icon: <Printer size={18} />, roles: ['super_admin', 'operator_cetak', 'owner'], badge: 'operator' },
      { to: '/finishing', label: 'Finishing & Packing', icon: <PackageCheck size={18} />, roles: ['super_admin', 'finishing', 'owner'], badge: 'finishing' },
      { to: '/production', label: 'Monitoring Produksi', icon: <Activity size={18} />, roles: ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing'] },
    ],
  },
  {
    title: 'Operasional',
    items: [
      { to: '/attendance', label: 'Absensi', icon: <CalendarCheck size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/payroll', label: 'Penggajian', icon: <Wallet size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/stock', label: 'Stok Bahan', icon: <Boxes size={18} />, roles: ['super_admin', 'owner', 'admin', 'operator_cetak'] },
      { to: '/whatsapp', label: 'WhatsApp Center', icon: <MessageCircle size={18} />, roles: ['super_admin', 'owner', 'admin'] },
    ],
  },
  {
    title: 'Manajemen',
    items: [
      { to: '/reports', label: 'Laporan & Analitik', icon: <BarChart3 size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/approvals', label: 'Persetujuan Owner', icon: <BadgeCheck size={18} />, roles: ['super_admin', 'owner'] },
      { to: '/settings', label: 'Pengaturan Sistem', icon: <Settings size={18} />, roles: ['super_admin'] },
    ],
  },
];

const PAGE_TITLE: Record<string, string> = {
  '/': 'Dashboard',
  '/orders': 'Manajemen Order',
  '/orders/new': 'Buat Order Baru',
  '/customers': 'Pelanggan',
  '/billing': 'Tagihan & Nota',
  '/design': 'Workspace Desain',
  '/operator': 'Operator Cetak',
  '/finishing': 'Finishing & Packing',
  '/production': 'Monitoring Produksi',
  '/attendance': 'Absensi',
  '/payroll': 'Penggajian',
  '/stock': 'Stok Bahan',
  '/whatsapp': 'WhatsApp Center',
  '/reports': 'Laporan & Analitik',
  '/approvals': 'Persetujuan Owner',
  '/settings': 'Pengaturan Sistem',
};

function useNotificationFeed() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api<{ notifications: NotificationItem[]; unread: number }>('/api/notifications?limit=30');
      setItems(data.notifications);
      setUnread(data.unread);
    } catch { /* silent */ }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!user) return;
    const token = getToken();
    if (!token) return;
    const source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        emitRealtime(payload);
        if (payload.type === 'notification' && payload.notification) {
          const tone = payload.notification.type === 'danger' || payload.notification.type === 'warning' ? 'warning'
            : payload.notification.type === 'success' ? 'success'
              : payload.notification.type === 'acc' || payload.notification.type === 'order' ? 'info' : 'info';
          toast.push(payload.notification.title, payload.notification.message, tone);
          refresh();
        }
      } catch { /* ignore malformed */ }
    };
    const interval = window.setInterval(refresh, 60000);
    return () => { source.close(); window.clearInterval(interval); };
  }, [user?.id, refresh, toast]);

  const markAll = useCallback(async () => {
    await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({ all: true }) });
    setUnread(0);
    setItems((prev) => prev.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })));
  }, []);

  const markOne = useCallback(async (id: number) => {
    try {
      await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({ id }) });
      setItems((prev) => prev.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item));
      setUnread((prev) => Math.max(0, prev - 1));
    } catch { /* silent */ }
  }, []);

  return { items, unread, refresh, markAll, markOne };
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tabletHidden, setTabletHidden] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [live, setLive] = useState(false);
  const { items, unread, markAll, markOne, refresh } = useNotificationFeed();
  const bellRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const role = user?.role || 'admin';
  const groups = useMemo(
    () => NAV.map((group) => ({ ...group, items: group.items.filter((item) => item.roles.includes(role)) })).filter((group) => group.items.length),
    [role],
  );

  const pageTitle = useMemo(() => {
    if (PAGE_TITLE[location.pathname]) return PAGE_TITLE[location.pathname];
    if (location.pathname.startsWith('/operator/orders/')) return 'Detail Order Cetak';
    if (location.pathname.startsWith('/orders/')) return 'Detail Order';
    if (location.pathname.startsWith('/nota/')) return 'Nota & Invoice';
    return 'Reffo Digital Printing';
  }, [location.pathname]);

  useEffect(() => {
    setSidebarOpen(false);
    setBellOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const listener = () => setLive(true);
    window.addEventListener('reffo:realtime', listener);
    return () => window.removeEventListener('reffo:realtime', listener);
  }, []);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) setBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const openNotification = async (item: NotificationItem) => {
    if (!item.read_at) markOne(item.id);
    setBellOpen(false);
    if (item.link) navigate(item.link);
  };

  const closeSidebar = () => {
    if (window.innerWidth <= 960) {
      setSidebarOpen(false);
    } else {
      setTabletHidden(true);
    }
  };

  return (
    <div className={`app-shell ${tabletHidden ? 'tablet-sidebar-hidden' : ''}`}>
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark"><span>R</span></div>
          <div className="brand-text">
            <strong>Reffo</strong>
            <span>Digital Printing</span>
          </div>
          <button className="sidebar-close" onClick={closeSidebar} aria-label="Tutup menu"><X size={18} /></button>
        </div>
        <div className="sidebar-role">
          <ShieldCheck size={14} />
          <span>{ROLE_LABEL[role]}</span>
        </div>
        <nav className="sidebar-nav">
          {groups.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="nav-title">{group.title}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge === 'design' && <i className="nav-pulse purple" />}
                  {item.badge === 'operator' && <i className="nav-pulse blue" />}
                  {item.badge === 'finishing' && <i className="nav-pulse indigo" />}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-user">
            <Avatar name={user?.name} size={34} />
            <div>
              <strong>{user?.name}</strong>
              <span>{ROLE_LABEL[role]}</span>
            </div>
          </div>
          <p className="sidebar-note">v1.0 • Realtime SSE</p>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <button className="icon-btn mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Buka menu"><Menu size={20} /></button>
          <button
            className="icon-btn tablet-sidebar-toggle"
            onClick={() => setTabletHidden((v) => !v)}
            aria-label={tabletHidden ? 'Tampilkan sidebar' : 'Sembunyikan sidebar'}
            title={tabletHidden ? 'Tampilkan sidebar' : 'Sembunyikan sidebar'}
          >
            {tabletHidden ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <div className="topbar-title">
            <span className="breadcrumb">Reffo / {ROLE_LABEL[role]}</span>
            <h2>{pageTitle}</h2>
          </div>
          <div className="topbar-actions">
            <div className={`live-pill ${live ? 'on' : ''}`} title="Koneksi realtime">
              <Wifi size={13} /><span>Realtime</span>
            </div>
            {['admin', 'super_admin'].includes(role) && (
              <Button size="sm" icon={<Plus size={15} />} onClick={() => navigate('/orders/new')} className="topbar-new">Order Baru</Button>
            )}
            <div className="popover-wrap" ref={bellRef}>
              <button className={`icon-btn bell-btn ${bellOpen ? 'open' : ''}`} onClick={() => { setBellOpen((v) => !v); if (!bellOpen) refresh(); }} aria-label="Notifikasi">
                <Bell size={19} />
                {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
              </button>
              {bellOpen && (
                <div className="popover bell-popover">
                  <div className="popover-head">
                    <strong>Notifikasi</strong>
                    <button className="link-btn" onClick={markAll}>Tandai dibaca</button>
                  </div>
                  <div className="notif-list">
                    {items.length === 0 && <div className="notif-empty">Belum ada notifikasi.</div>}
                    {items.map((item) => (
                      <button key={item.id} className={`notif-item ${!item.read_at ? 'unread' : ''}`} onClick={() => openNotification(item)}>
                        <span className={`notif-dot tone-${item.type}`} />
                        <div>
                          <strong>{item.title}</strong>
                          {item.message && <p>{item.message}</p>}
                          <span>{relativeTime(item.created_at)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                  <button className="popover-foot" onClick={() => { setBellOpen(false); navigate('/orders'); }}>Lihat semua order</button>
                </div>
              )}
            </div>
            <div className="popover-wrap" ref={profileRef}>
              <button className="profile-btn" onClick={() => setProfileOpen((v) => !v)}>
                <Avatar name={user?.name} size={34} />
                <span className="profile-meta"><strong>{user?.name}</strong><small>{ROLE_LABEL[role]}</small></span>
                <ChevronDown size={15} />
              </button>
              {profileOpen && (
                <div className="popover profile-popover">
                  <div className="profile-head">
                    <Avatar name={user?.name} size={44} />
                    <div><strong>{user?.name}</strong><span>{user?.email}</span><small>{ROLE_DESC[role]}</small></div>
                  </div>
                  <button onClick={() => { setPasswordOpen(true); setProfileOpen(false); }}><KeyRound size={16} /> Ubah Password</button>
                  <button className="danger" onClick={() => { logout(); navigate('/login'); }}><LogOut size={16} /> Keluar</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
      <PasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}

function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current_password: current, new_password: next }) });
      toast.success('Password diperbarui', 'Gunakan password baru pada login berikutnya.');
      setCurrent(''); setNext(''); onClose();
    } catch (error) {
      toast.error('Gagal mengubah password', (error as Error).message);
    } finally { setLoading(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Ubah Password" subtitle="Minimal 6 karakter." size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={loading} onClick={submit}>Simpan</Button></>}>
      <form className="stack" onSubmit={submit}>
        <Field label="Password saat ini" required><input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label="Password baru" required><input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={6} /></Field>
      </form>
    </Modal>
  );
}
