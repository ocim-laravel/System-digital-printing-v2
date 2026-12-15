import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BadgeCheck, BarChart3, Bell, BookOpen, Boxes, CalendarCheck, ChevronDown, ClipboardCheck, ClipboardList, Compass,
  LayoutDashboard, Layers, LogOut, Menu, MessageCircle, PackageCheck, Palette, PanelLeftClose, PanelLeftOpen, Printer, ReceiptText,
  Search, Settings, ShieldCheck, ShoppingBag, Users, Wallet, Wifi, Wrench, X, KeyRound, Plus, Command, ScanLine, Moon, Sun, MapPin,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAdvertising } from '../context/AdvertisingContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { parseScanInput, playScanBeep } from '../lib/barcode';
import type { NotificationItem, Order } from '../lib/types';
import { ROLE_DESC, ROLE_LABEL, relativeTime, rp } from '../lib/format';
import { emitRealtime, useRealtime } from '../lib/realtime';
import { Avatar, Button, Field, Modal, OrderStatusBadge, PaymentBadge, Skeleton } from './ui';
import ErrorBoundary from './ErrorBoundary';
import ScanNotaModal from './ScanNotaModal';

interface NavItem { to: string; label: string; icon: React.ReactNode; roles: string[]; badge?: 'design' | 'operator' | 'finishing' | 'pickup' | 'wa'; end?: boolean }
interface NavGroup { title: string; items: NavItem[] }

const ALL = ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing', 'advertising'];

const NAV: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: <LayoutDashboard size={18} />, roles: ALL, end: true },
      { to: '/command-center', label: 'Pusat Kendali Admin', icon: <Activity size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/orders', label: 'Manajemen Order', icon: <ShoppingBag size={18} />, roles: ['super_admin', 'owner', 'admin', 'operator_cetak', 'finishing'] },
      { to: '/pickup', label: 'Serah Terima', icon: <ClipboardCheck size={18} />, roles: ['admin', 'operator_cetak', 'finishing'], badge: 'pickup' },
      { to: '/customers', label: 'Pelanggan', icon: <Users size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/cashier', label: 'Kasir & Piutang', icon: <ReceiptText size={18} />, roles: ['super_admin', 'owner', 'admin'] },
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
    title: 'Advertising',
    items: [
      { to: '/advertising', label: 'SPK Advertising', icon: <Wrench size={18} />, roles: ['super_admin', 'owner', 'admin', 'advertising'], end: true },
      { to: '/advertising/tasks', label: 'Survei & Tugas Tim', icon: <ClipboardList size={18} />, roles: ['super_admin', 'owner', 'admin', 'advertising'] },
      { to: '/advertising/create', label: 'Buat SPK Lapangan', icon: <Compass size={18} />, roles: ['super_admin', 'owner'] },
    ],
  },
  {
    title: 'Operasional',
    items: [
      { to: '/attendance', label: 'Absensi', icon: <CalendarCheck size={18} />, roles: ['super_admin', 'owner', 'admin', 'operator_cetak', 'desainer', 'finishing', 'advertising'] },
      { to: '/attendance/settings', label: 'Absensi & Payroll', icon: <MapPin size={18} />, roles: ['super_admin', 'owner'] },
      { to: '/payroll', label: 'Penggajian', icon: <Wallet size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/stock', label: 'Stok Bahan', icon: <Boxes size={18} />, roles: ['super_admin', 'owner', 'admin', 'operator_cetak'] },
      { to: '/catalog', label: 'Produk & Finishing', icon: <Layers size={18} />, roles: ['super_admin', 'owner', 'admin'] },
      { to: '/whatsapp', label: 'WhatsApp Center', icon: <MessageCircle size={18} />, roles: ['super_admin', 'owner', 'admin'], badge: 'wa' },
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
  {
    title: 'Panduan',
    items: [
      { to: '/about', label: 'Tentang Aplikasi', icon: <BookOpen size={18} />, roles: ALL },
    ],
  },
];

const PAGE_TITLE: Record<string, string> = {
  '/': 'Dashboard',
  '/orders': 'Manajemen Order',
  '/command-center': 'Pusat Kendali Admin',
  '/cashier': 'Kasir & Piutang',
  '/orders/new': 'Buat Order Baru',
  '/pickup': 'Serah Terima',
  '/customers': 'Pelanggan',
  '/billing': 'Tagihan & Nota',
  '/design': 'Workspace Desain',
  '/operator': 'Operator Cetak',
  '/finishing': 'Finishing & Packing',
  '/production': 'Monitoring Produksi',
  '/attendance': 'Absensi',
  '/attendance/settings': 'Absensi & Payroll',
  '/payroll': 'Penggajian',
  '/stock': 'Stok Bahan',
  '/catalog': 'Produk & Finishing',
  '/whatsapp': 'WhatsApp Center',
  '/reports': 'Laporan & Analitik',
  '/approvals': 'Persetujuan Owner',
  '/settings': 'Pengaturan Sistem',
  '/advertising': 'SPK Advertising',
  '/advertising/tasks': 'Survei & Tugas Tim',
  '/advertising/create': 'Buat SPK Advertising',
  '/about': 'Tentang Aplikasi',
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
    const source = new EventSource('/api/events');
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
  const [theme, setTheme] = React.useState<"light" | "dark">(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem("reffo_theme") : null;
    return saved === "dark" ? "dark" : "light";
  });
  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("reffo_theme", theme);
  }, [theme]);
  const toggleTheme = () => setTheme((value) => (value === "dark" ? "light" : "dark"));
  const { user, logout } = useAuth();
  const { orders: advOrders } = useAdvertising();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tabletHidden, setTabletHidden] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInitialQuery, setScanInitialQuery] = useState('');
  const [waUnread, setWaUnread] = useState(0);
  const [pickupReady, setPickupReady] = useState(0);
  const [live, setLive] = useState(false);
  const { items, unread, markAll, markOne, refresh } = useNotificationFeed();
  const bellRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const hidBufferRef = useRef<{ chars: string; lastAt: number }>({ chars: '', lastAt: 0 });

  const role = user?.role || 'admin';
  const canGlobalSearch = ['super_admin', 'owner', 'admin'].includes(role);
  const canAdvertising = ['super_admin', 'owner', 'admin', 'advertising'].includes(role);
  const canPickup = ['admin', 'operator_cetak', 'finishing'].includes(role);
  const groups = useMemo(
    () => NAV.map((group) => ({ ...group, items: group.items.filter((item) => item.roles.includes(role)) })).filter((group) => group.items.length),
    [role],
  );

  const refreshWaUnread = useCallback(async () => {
    if (!user || !['super_admin', 'owner', 'admin'].includes(user.role)) return;
    try {
      const data = await api<{ unread: number }>('/api/wa/chats?limit=1');
      setWaUnread(Number(data.unread || 0));
    } catch { /* silent */ }
  }, [user]);

  const refreshPickupCount = useCallback(async () => {
    if (!user || !['admin', 'operator_cetak', 'finishing'].includes(user.role)) return;
    try {
      const data = await api<{ counts?: { ready?: number } }>('/api/pickup/orders?tab=ready&limit=1');
      setPickupReady(Number(data.counts?.ready || 0));
    } catch { /* silent */ }
  }, [user]);

  useEffect(() => { refreshWaUnread(); refreshPickupCount(); }, [refreshWaUnread, refreshPickupCount]);

  useRealtime((event) => {
    if (event.type === 'wa:chat' || event.type === 'wa:changed') refreshWaUnread();
    if (canPickup && (event.type === 'order:changed' || event.type === 'production:changed')) refreshPickupCount();
  }, [refreshWaUnread, refreshPickupCount, canPickup]);

  const pageTitle = useMemo(() => {
    if (PAGE_TITLE[location.pathname]) return PAGE_TITLE[location.pathname];
    if (location.pathname.startsWith('/operator/orders/')) return 'Detail Order Cetak';
    if (location.pathname.startsWith('/orders/')) return 'Detail Order';
    if (location.pathname.startsWith('/nota/')) return 'Nota & Invoice';
    if (location.pathname.endsWith('/surat-jalan')) return 'Surat Jalan Advertising';
    if (location.pathname.startsWith('/advertising/')) return 'Detail SPK Advertising';
    return 'Reffo Digital Printing';
  }, [location.pathname]);

  useEffect(() => {
    setSidebarOpen(false);
    setBellOpen(false);
    setProfileOpen(false);
    refreshWaUnread();
  }, [location.pathname, refreshWaUnread]);

  useEffect(() => {
    const listener = () => setLive(true);
    window.addEventListener('reffo:realtime', listener);
    return () => window.removeEventListener('reffo:realtime', listener);
  }, []);

  const handleGlobalScan = useCallback(async (rawScan: string) => {
    const parsed = parseScanInput(rawScan);
    const query = parsed.query || rawScan;
    if (!query) return;

    if (canAdvertising) {
      const exactAdv = advOrders.find((o) =>
        o.spk_number.toLowerCase() === query.toLowerCase()
        || (o.schedule.sj_number || '').toLowerCase() === query.toLowerCase()
        || (parsed.kind === 'advertising_id' && o.id.toLowerCase() === query.toLowerCase()),
      );
      if (exactAdv) {
        playScanBeep('success');
        toast.success('SPK ditemukan', `${exactAdv.spk_number} • ${exactAdv.customer_name}`);
        navigate(`/advertising/${exactAdv.id}`);
        return;
      }
    }

    if (role === 'advertising') {
      playScanBeep('error');
      setScanInitialQuery(rawScan);
      setScanOpen(true);
      return;
    }

    try {
      const data = await api<{ orders: Order[]; exact: boolean }>(`/api/orders/scan?code=${encodeURIComponent(rawScan)}`);
      if (data.exact && data.orders[0]) {
        const order = data.orders[0];
        playScanBeep('success');
        toast.success('Nota ditemukan', `${order.no_nota} • ${order.customer_name}`);
        navigate(role === 'operator_cetak' ? `/operator/orders/${order.id}` : `/orders/${order.id}`);
        return;
      }
      if (data.orders.length > 0) {
        playScanBeep('success');
      } else {
        playScanBeep('error');
      }
      setScanInitialQuery(rawScan);
      setScanOpen(true);
    } catch {
      setScanInitialQuery(rawScan);
      setScanOpen(true);
    }
  }, [advOrders, canAdvertising, navigate, role, toast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (canGlobalSearch && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }

      if (event.key === 'F2' || (event.altKey && event.key.toLowerCase() === 's')) {
        event.preventDefault();
        setScanInitialQuery('');
        setScanOpen((v) => !v);
        return;
      }

      // Always-ready cashier HID barcode scanner listener when not typing in a form field or modal
      if (scanOpen || searchOpen || passwordOpen) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if (inEditable || event.ctrlKey || event.metaKey || event.altKey) return;

      const now = Date.now();
      const buf = hidBufferRef.current;

      if (event.key === 'Enter') {
        if (buf.chars.length >= 5 && now - buf.lastAt < 90) {
          event.preventDefault();
          const scanned = buf.chars;
          hidBufferRef.current = { chars: '', lastAt: 0 };
          void handleGlobalScan(scanned);
          return;
        }
        hidBufferRef.current = { chars: '', lastAt: 0 };
        return;
      }

      if (event.key.length === 1) {
        if (now - buf.lastAt < 65) {
          buf.chars += event.key;
        } else {
          buf.chars = event.key;
        }
        buf.lastAt = now;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canGlobalSearch, handleGlobalScan, passwordOpen, scanOpen, searchOpen]);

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
                  {item.badge === 'pickup' && pickupReady > 0 && (
                    <span className="nav-count">{pickupReady > 99 ? '99+' : pickupReady}</span>
                  )}
                  {item.badge === 'wa' && waUnread > 0 && (
                    <span className="nav-count">{waUnread > 99 ? '99+' : waUnread}</span>
                  )}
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
            {canGlobalSearch && (
              <button
                type="button"
                className="quick-search-trigger"
                onClick={() => setSearchOpen(true)}
                title="Pencarian Cepat (Ctrl+K)"
              >
                <Search size={14} />
                <span>Cari nota / pelanggan…</span>
                <kbd><Command size={11} />K</kbd>
              </button>
            )}
            <button
              type="button"
              className="icon-btn scan-btn"
              onClick={() => { setScanInitialQuery(''); setScanOpen(true); }}
              title={role === 'advertising' ? 'Scan SPK / Surat Jalan Advertising (F2)' : 'Scan Nota via kamera, alat scanner kasir, atau nomor nota (F2)'}
              aria-label={role === 'advertising' ? 'Scan SPK Advertising' : 'Scan Nota'}
            >
              <ScanLine size={19} />
            </button>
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
                  <button
                    className="popover-foot"
                    onClick={() => {
                      setBellOpen(false);
                      navigate(role === 'advertising' ? '/advertising' : '/orders');
                    }}
                  >
                    {role === 'advertising' ? 'Lihat semua SPK Advertising' : 'Lihat semua order'}
                  </button>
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
                  <button onClick={() => { setPasswordOpen(true); setProfileOpen(false); }}><KeyRound size={16} /> Ubah Password</button>                  <button onClick={toggleTheme}><Sun size={16} className={"theme-icon" + (theme === "light" ? " active" : "")} /><Moon size={16} className={"theme-icon" + (theme === "dark" ? " active" : "")} /> Tema: {theme === "dark" ? "Gelap" : "Terang"}</button>
                  <button className="danger" onClick={() => { logout(); navigate('/login'); }}><LogOut size={16} /> Keluar</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page">
          <ErrorBoundary key={location.pathname} compact>
            <Suspense fallback={<div className="page-skeleton"><Skeleton lines={8} /></div>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <PasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <ScanNotaModal open={scanOpen} onClose={() => { setScanOpen(false); setScanInitialQuery(''); }} initialQuery={scanInitialQuery} />
      {canGlobalSearch && <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />}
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

interface SearchResult {
  orders: Array<{ id: number; no_nota: string; nota_token?: string; status: string; payment_status: string; total: number; paid: number; customer_name: string; customer_company?: string | null }>;
  customers: Array<{ id: number; code: string; name: string; company?: string | null; phone: string; category: string }>;
}

function QuickSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchResult>({ orders: [], customers: [] });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setResult({ orders: [], customers: [] });
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = q.trim();
    if (!trimmed) {
      setResult({ orders: [], customers: [] });
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api<SearchResult>(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (!cancelled) setResult(data);
      } catch { /* silent */ } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [q, open]);

  const jump = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <Modal open={open} onClose={onClose} title="Pencarian Cepat" subtitle="Cari nomor nota, nama pelanggan, perusahaan, atau nomor telepon." size="md">
      <div className="stack">
        <div className="search-box quick-search-input">
          <Search size={16} />
          <input
            ref={inputRef}
            placeholder="Ketik INV-..., nama pelanggan, atau no. HP..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {!q.trim() ? (
          <p className="muted small">Tips: tekan <b>Ctrl+K</b> kapan saja untuk melompat cepat ke detail order, nota, atau pelanggan.</p>
        ) : loading ? (
          <p className="muted small">Mencari…</p>
        ) : result.orders.length === 0 && result.customers.length === 0 ? (
          <p className="muted small">Tidak ada order atau pelanggan yang cocok dengan "{q.trim()}".</p>
        ) : (
          <div className="quick-search-results">
            {result.orders.length > 0 && (
              <div className="quick-search-group">
                <div className="quick-search-label">Order & Nota</div>
                {result.orders.map((order) => (
                  <div key={order.id} className="quick-search-item" onClick={() => jump(`/orders/${order.id}`)}>
                    <div>
                      <strong>{order.no_nota}</strong>
                      <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                    </div>
                    <div className="quick-search-meta">
                      <OrderStatusBadge status={order.status} />
                      <PaymentBadge status={order.payment_status} />
                      <strong>{rp(order.total)}</strong>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={(e) => { e.stopPropagation(); jump(`/nota/${order.nota_token || ''}`); }}
                      >
                        Nota
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {result.customers.length > 0 && (
              <div className="quick-search-group">
                <div className="quick-search-label">Pelanggan</div>
                {result.customers.map((c) => (
                  <div key={c.id} className="quick-search-item" onClick={() => jump('/customers')}>
                    <div>
                      <strong>{c.name}</strong>
                      <span>{c.code} • {c.phone}{c.company ? ` • ${c.company}` : ''}</span>
                    </div>
                    <div className="quick-search-meta">
                      <span className="badge badge-gray">{c.category}</span>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={(e) => { e.stopPropagation(); jump(`/orders/new?customer=${c.id}`); }}
                      >
                        Order Baru
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

