import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, BellRing, CalendarClock, Check, CheckCircle2, Clock, ExternalLink, FileText,
  Loader2, LogOut, MessageCircle, MessageSquarePlus, Paperclip, QrCode, RefreshCw, Send,
  Smartphone, User, Wifi, WifiOff, X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type {
  Customer, DueReminderCandidate, DueReminderSettings, Order, WaChat, WaChatMessage, WaMessage, WaSession,
} from '../lib/types';
import { fmtDate, fmtDateTime, relativeTime, rp } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Avatar, Badge, Button, CopyButton, Empty, Field, Modal, OrderStatusBadge, PageHeader,
  PageLoader, PaymentBadge, SearchBox, Tabs,
} from '../components/ui';

const TEMPLATE_LABEL: Record<string, string> = {
  nota: 'Nota baru',
  tagihan: 'Rincian tagihan',
  reminder: 'Pengingat tagihan',
  reminder_auto: 'Jatuh tempo otomatis',
  preview_acc: 'Preview desain',
  ready: 'Siap diambil',
  completed: 'Selesai',
  approved: 'Desain disetujui',
  revision: 'Revisi',
  chat: 'Chat CRM',
  manual: 'Manual',
};

const QUICK_REPLIES = [
  { label: 'Sapaan', text: 'Halo {nama}, terima kasih sudah menghubungi Reffo Digital Printing. Ada yang bisa kami bantu?' },
  { label: 'Cek order', text: 'Halo {nama}, pesanan Anda sedang kami proses. Kami akan kabari lagi jika ada update produksi.' },
  { label: 'File kurang', text: 'Halo {nama}, file desain Anda belum lengkap. Mohon kirim ulang file dengan resolusi tinggi ya. Terima kasih.' },
  { label: 'Siap diambil', text: 'Halo {nama}, pesanan Anda sudah siap diambil di toko. Silakan datang pada jam operasional. Terima kasih.' },
  { label: 'Tagihan', text: 'Halo {nama}, berikut kami ingatkan sisa pembayaran pesanan Anda. Jika sudah transfer, mohon kirim bukti bayar ya. Terima kasih.' },
  { label: 'Terima kasih', text: 'Terima kasih {nama} sudah mempercayakan cetakan Anda ke Reffo Digital Printing. Kami tunggu order berikutnya!' },
];

const SOURCE_LABEL: Record<string, string> = {
  auto_order: 'Order baru',
  auto_due: 'Jatuh tempo',
  nota: 'Halaman Nota',
  billing: 'Tagihan',
  design: 'Desain',
  chat: 'Live Chat',
  manual: 'Manual',
};

const TEMPLATE_VARS = [
  '{nama}', '{no_nota}', '{total}', '{dibayar}', '{sisa}', '{jatuh_tempo}', '{link_nota}', '{perusahaan}',
];

const DEFAULT_DUE_SETTINGS: DueReminderSettings = {
  wa_auto_due_enabled: '0',
  wa_auto_due_days_before: '1',
  wa_auto_due_include_overdue: '1',
  wa_auto_due_hour: '09:00',
  wa_auto_due_cooldown_days: '3',
  wa_auto_due_template: '',
};

interface ThreadData {
  chat: WaChat;
  messages: WaChatMessage[];
  customer: Customer | null;
  orders: Order[];
}

export default function WhatsAppPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [mainTab, setMainTab] = useState<'chat' | 'history' | 'automation'>('chat');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  // Session state
  const [session, setSession] = useState<WaSession>({
    status: 'disconnected',
    qr: null,
    phone: null,
    name: null,
    lastError: null,
    updatedAt: '',
  });
  const [gatewayConfigured, setGatewayConfigured] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  // CRM Chat state
  const [chats, setChats] = useState<WaChat[]>([]);
  const [chatSearch, setChatSearch] = useState('');
  const [selectedChatId, setSelectedChatId] = useState<number | null>(() => {
    const fromUrl = Number(searchParams.get('chat'));
    return fromUrl > 0 ? fromUrl : null;
  });
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [attachOrderId, setAttachOrderId] = useState<number | ''>('');
  const [attachPdf, setAttachPdf] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [newChatMode, setNewChatMode] = useState<'customer' | 'manual'>('customer');
  const [newChatCustomerId, setNewChatCustomerId] = useState('');
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');

  // Delivery history state
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [historyTab, setHistoryTab] = useState('all');
  const [historySource, setHistorySource] = useState('all');
  const [historySearch, setHistorySearch] = useState('');
  const [viewMsg, setViewMsg] = useState<WaMessage | null>(null);

  // Due-date automation state
  const [dueSettings, setDueSettings] = useState<DueReminderSettings>(DEFAULT_DUE_SETTINGS);
  const [dueCandidates, setDueCandidates] = useState<DueReminderCandidate[]>([]);

  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const selectedChatRef = useRef<number | null>(selectedChatId);
  selectedChatRef.current = selectedChatId;

  const loadSession = useCallback(async () => {
    try {
      const res = await api<{ session: WaSession; gateway_configured: boolean }>('/api/wa/session');
      setSession(res.session);
      setGatewayConfigured(Boolean(res.gateway_configured));
      if (res.session.status === 'qr' || res.session.status === 'connecting') {
        setShowQrPanel(true);
      } else if (res.session.status === 'connected') {
        setShowQrPanel(false);
      }
    } catch { /* silent */ }
  }, []);

  const loadChats = useCallback(async () => {
    try {
      const res = await api<{ chats: WaChat[]; unread: number }>('/api/wa/chats');
      setChats(res.chats || []);
    } catch { /* silent */ }
  }, []);

  const loadThread = useCallback(async (chatId: number, silent = false) => {
    if (!silent) setThreadLoading(true);
    try {
      const res = await api<ThreadData>(`/api/wa/chats/${chatId}/messages`);
      setThread(res);
      setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unread_count: 0 } : c)));
    } catch (error) {
      if (!silent) toast.error('Gagal memuat percakapan', (error as Error).message);
    } finally {
      if (!silent) setThreadLoading(false);
    }
  }, [toast]);

  const loadHistory = useCallback(async () => {
    try {
      const wa = await api<{ messages: WaMessage[] }>('/api/wa-messages?limit=200');
      setMessages(wa.messages || []);
    } catch { /* silent */ }
  }, []);

  const loadDueReminders = useCallback(async () => {
    try {
      const res = await api<{ settings: DueReminderSettings; candidates: DueReminderCandidate[] }>('/api/wa/due-reminders');
      setDueSettings({ ...DEFAULT_DUE_SETTINGS, ...(res.settings || {}) });
      setDueCandidates(res.candidates || []);
    } catch { /* silent */ }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      await Promise.all([loadSession(), loadChats(), loadHistory(), loadDueReminders()]);
      if (selectedChatRef.current) {
        await loadThread(selectedChatRef.current, true);
      }
    } catch (error) {
      toast.error('Gagal memuat WhatsApp Center', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [loadSession, loadChats, loadHistory, loadDueReminders, loadThread, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Sync URL query param ?chat=<id>
  useEffect(() => {
    const fromUrl = Number(searchParams.get('chat'));
    if (fromUrl > 0 && fromUrl !== selectedChatId) {
      setSelectedChatId(fromUrl);
      setMainTab('chat');
    }
  }, [searchParams, selectedChatId]);

  // Load selected thread
  useEffect(() => {
    if (!selectedChatId) {
      if (chats.length > 0 && !selectedChatId) {
        // Do not force-select on mobile; select first chat on initial load
        setSelectedChatId(chats[0].id);
      }
      return;
    }
    loadThread(selectedChatId);
    setAttachOrderId('');
    setAttachPdf(false);
  }, [selectedChatId, loadThread]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto scroll chat thread to bottom when new messages arrive
  useEffect(() => {
    if (thread?.messages?.length) {
      msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [thread?.messages?.length]);

  // Light polling while QR/connecting so QR refreshes reliably
  useEffect(() => {
    if (session.status !== 'connecting' && session.status !== 'qr') return;
    const timer = setInterval(() => {
      loadSession();
    }, 2500);
    return () => clearInterval(timer);
  }, [session.status, loadSession]);

  // Realtime SSE listeners
  useRealtime((event) => {
    if (event.type === 'wa:session' && event.session) {
      const next = event.session as WaSession;
      setSession(next);
      if (next.status === 'connected') {
        setShowQrPanel(false);
        toast.success('WhatsApp terhubung', next.phone ? `Nomor +${next.phone}` : 'Siap kirim & terima pesan.');
      } else if (next.status === 'qr') {
        setShowQrPanel(true);
      }
      return;
    }
    if (event.type === 'wa:chat') {
      loadChats();
      const chatId = Number(event.chatId);
      if (chatId && selectedChatRef.current === chatId) {
        loadThread(chatId, true);
      }
      return;
    }
    if (event.type === 'wa:changed' || event.type === 'order:changed' || event.type === 'payment:changed') {
      loadHistory();
      loadDueReminders();
      if (selectedChatRef.current) loadThread(selectedChatRef.current, true);
    }
  }, [loadChats, loadHistory, loadDueReminders, loadThread, toast]);

  const connectQr = async (forceNew = false) => {
    setBusy('connect');
    setShowQrPanel(true);
    try {
      const res = await api<{ session: WaSession }>('/api/wa/session/connect', {
        method: 'POST',
        body: JSON.stringify({ forceNew }),
      });
      setSession(res.session);
    } catch (error) {
      toast.error('Gagal menghubungkan WhatsApp', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const confirmDisconnectWa = async () => {
    setBusy('logout');
    try {
      const res = await api<{ session: WaSession }>('/api/wa/session/logout', { method: 'POST' });
      setSession(res.session);
      setShowQrPanel(false);
      setDisconnectOpen(false);
      toast.info('Sesi WhatsApp diputus');
    } catch (error) {
      toast.error('Gagal memutus sesi', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const openNewChatModal = async () => {
    setNewChatOpen(true);
    setNewChatMode('customer');
    setNewChatCustomerId('');
    setNewChatPhone('');
    setNewChatName('');
    if (customers.length === 0) {
      try {
        const res = await api<{ customers: Customer[] }>('/api/customers');
        setCustomers(res.customers || []);
      } catch { /* silent */ }
    }
  };

  const startNewChat = async () => {
    setBusy('start-chat');
    try {
      const payload = newChatMode === 'customer'
        ? { customer_id: Number(newChatCustomerId) }
        : { phone: newChatPhone, name: newChatName };
      if (newChatMode === 'customer' && !newChatCustomerId) {
        setBusy('');
        return toast.warning('Pilih pelanggan terlebih dahulu');
      }
      if (newChatMode === 'manual' && !newChatPhone.trim()) {
        setBusy('');
        return toast.warning('Nomor WhatsApp wajib diisi');
      }
      const res = await api<{ chat: WaChat }>('/api/wa/chats/start', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setNewChatOpen(false);
      await loadChats();
      setSelectedChatId(res.chat.id);
      setSearchParams({ chat: String(res.chat.id) }, { replace: true });
      setMainTab('chat');
    } catch (error) {
      toast.error('Gagal memulai chat', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const sendReply = async () => {
    if (!selectedChatId) return;
    if (!replyText.trim() && !(attachOrderId && attachPdf)) {
      return toast.warning('Tulis pesan atau lampirkan Nota PDF');
    }
    setBusy('reply');
    try {
      const res = await api<{ sent: boolean; error?: string; driver?: string }>(`/api/wa/chats/${selectedChatId}/send`, {
        method: 'POST',
        body: JSON.stringify({
          message: replyText,
          order_id: attachOrderId ? Number(attachOrderId) : undefined,
          send_pdf: Boolean(attachOrderId && attachPdf),
        }),
      });
      setReplyText('');
      setAttachOrderId('');
      setAttachPdf(false);
      if (res.sent) {
        toast.success('Pesan terkirim ke WhatsApp');
      } else {
        toast.warning('Tersimpan sebagai pending', res.error || 'Hubungkan QR WhatsApp untuk mengirim langsung.');
      }
      await Promise.all([loadThread(selectedChatId, true), loadChats(), loadHistory()]);
    } catch (error) {
      toast.error('Gagal mengirim balasan', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const quickSendOrderFromCrm = async (order: Order, template: 'nota' | 'tagihan', sendPdf: boolean) => {
    const key = `crm-order-${order.id}-${template}`;
    setBusy(key);
    try {
      const res = await api<{ sent: boolean; message: WaMessage; error?: string }>(`/api/orders/${order.id}/send-wa`, {
        method: 'POST',
        body: JSON.stringify({ template, source: 'chat', deliver: true, send_pdf: sendPdf }),
      });
      if (res.sent) {
        toast.success(
          sendPdf ? 'Nota & PDF terkirim' : 'Tagihan terkirim',
          `${order.no_nota} ke ${order.customer_phone}`,
        );
      } else {
        toast.warning('Belum terhubung ke WhatsApp', res.error || 'Pesan dicatat sebagai pending. Scan QR WhatsApp untuk kirim otomatis.');
      }
      if (selectedChatId) await loadThread(selectedChatId, true);
      await Promise.all([loadChats(), loadHistory()]);
    } catch (error) {
      toast.error('Gagal mengirim via WA', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const deliverHistoryMsg = async (message: WaMessage) => {
    setBusy(`send-${message.id}`);
    try {
      const result = await api<{ sent: boolean; wa_url: string; status: string; error?: string }>(`/api/wa-messages/${message.id}/send`, { method: 'POST' });
      if (result.sent) {
        toast.success('Pesan terkirim otomatis', message.phone);
      } else {
        toast.info('Belum terhubung', result.error || 'Buka detail untuk kirim manual lewat wa.me atau scan QR WhatsApp.');
        setViewMsg({ ...message, error_message: result.error || message.error_message });
      }
      await loadHistory();
    } catch (error) {
      toast.error('Gagal mengirim pesan', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const markSent = async (message: WaMessage) => {
    try {
      await api(`/api/wa-messages/${message.id}/sent`, { method: 'POST' });
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, status: 'dikirim' } : m)));
      if (viewMsg?.id === message.id) setViewMsg({ ...viewMsg, status: 'dikirim' });
      toast.success('Ditandai terkirim');
    } catch (error) {
      toast.error('Gagal memperbarui status', (error as Error).message);
    }
  };

  const saveDueSettings = async () => {
    setBusy('save-due');
    try {
      const res = await api<{ settings: DueReminderSettings; candidates: DueReminderCandidate[] }>('/api/wa/due-reminders/settings', {
        method: 'PUT',
        body: JSON.stringify(dueSettings),
      });
      setDueSettings({ ...DEFAULT_DUE_SETTINGS, ...res.settings });
      setDueCandidates(res.candidates || []);
      toast.success('Pengaturan jatuh tempo disimpan');
    } catch (error) {
      toast.error('Gagal menyimpan pengaturan', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const runDueNow = async () => {
    setBusy('run-due');
    try {
      const res = await api<{ result: { total: number; sent: number; pending: number; failed: number }; candidates: DueReminderCandidate[] }>('/api/wa/due-reminders/run', {
        method: 'POST',
      });
      setDueCandidates(res.candidates || []);
      await loadHistory();
      if (res.result.total === 0) {
        toast.info('Tidak ada tagihan jatuh tempo', 'Semua tagihan memenuhi syarat atau masih dalam masa jeda.');
      } else if (res.result.sent > 0) {
        toast.success('Pengingat jatuh tempo dijalankan', `${res.result.sent} terkirim, ${res.result.pending} pending.`);
      } else {
        toast.warning('Pengingat dibuat (pending)', `${res.result.pending} masuk antrean. Hubungkan QR WhatsApp agar terkirim otomatis.`);
      }
    } catch (error) {
      toast.error('Gagal menjalankan pengingat', (error as Error).message);
    } finally {
      setBusy('');
    }
  };

  const insertDueVar = (token: string) => {
    setDueSettings((prev) => ({
      ...prev,
      wa_auto_due_template: `${prev.wa_auto_due_template}${prev.wa_auto_due_template && !prev.wa_auto_due_template.endsWith(' ') ? ' ' : ''}${token}`,
    }));
  };

  const filteredChats = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => (
      (c.customer_name || c.name || '').toLowerCase().includes(q)
      || (c.customer_company || '').toLowerCase().includes(q)
      || c.phone.includes(q)
      || (c.last_message || '').toLowerCase().includes(q)
    ));
  }, [chats, chatSearch]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return messages.filter((m) => {
      if (historyTab !== 'all' && m.status !== historyTab) return false;
      if (historySource !== 'all' && (m.source || 'manual') !== historySource) return false;
      if (!q) return true;
      return m.phone.includes(q)
        || (m.customer_name || '').toLowerCase().includes(q)
        || (m.no_nota || '').toLowerCase().includes(q)
        || m.message.toLowerCase().includes(q);
    });
  }, [messages, historyTab, historySource, historySearch]);

  const historyStats = useMemo(() => ({
    pending: messages.filter((m) => m.status === 'pending').length,
    sent: messages.filter((m) => m.status === 'dikirim').length,
    failed: messages.filter((m) => m.status === 'gagal').length,
    total: messages.length,
  }), [messages]);

  const unreadTotal = useMemo(() => chats.reduce((sum, c) => sum + Number(c.unread_count || 0), 0), [chats]);
  const eligibleDueCount = useMemo(() => dueCandidates.filter((c) => c.eligible).length, [dueCandidates]);
  const waConnected = session.status === 'connected';
  const waActive = waConnected || gatewayConfigured;

  if (loading) return <PageLoader label="Memuat WhatsApp CRM Center..." />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Komunikasi & CRM"
        title="WhatsApp Center"
        subtitle="Scan QR untuk menghubungkan WhatsApp toko, balas chat pelanggan langsung dari sistem, pantau riwayat pengiriman, dan atur pengingat jatuh tempo otomatis."
        actions={(
          <>
            {waConnected ? (
              <Button variant="danger" size="sm" loading={busy === 'logout'} icon={<LogOut size={15} />} onClick={() => setDisconnectOpen(true)}>
                Putuskan WA
              </Button>
            ) : (
              <Button size="sm" loading={busy === 'connect'} icon={<QrCode size={15} />} onClick={() => connectQr(false)}>
                Hubungkan QR WhatsApp
              </Button>
            )}
            <Button variant="secondary" size="sm" icon={<RefreshCw size={15} />} onClick={loadAll}>
              Muat ulang
            </Button>
          </>
        )}
      />

      {/* Device / QR Connection Card */}
      <section className="card">
        <div className="wa-conn-card">
          <div className="wa-conn-info">
            <div className={`wa-conn-badge ${session.status}`}>
              {waConnected ? <Wifi size={20} /> : session.status === 'qr' || session.status === 'connecting' ? <QrCode size={20} /> : <WifiOff size={20} />}
            </div>
            <div>
              <h3>
                <span>
                  {waConnected
                    ? `WhatsApp Terhubung${session.phone ? ` (+${session.phone})` : ''}`
                    : session.status === 'qr'
                      ? 'Menunggu Scan QR Code'
                      : session.status === 'connecting'
                        ? 'Menghubungkan ke WhatsApp Web...'
                        : 'WhatsApp Belum Terhubung'}
                </span>
                <Badge tone={waConnected ? 'green' : session.status === 'qr' || session.status === 'connecting' ? 'amber' : 'gray'} dot>
                  {waConnected ? (session.name || 'Online') : session.status === 'qr' ? 'Siap Scan' : session.status === 'connecting' ? 'Menyambung' : gatewayConfigured ? 'Gateway Aktif' : 'Offline'}
                </Badge>
              </h3>
              <p>
                {waConnected
                  ? 'Semua tombol WhatsApp (Nota, Tagihan, ACC Desain, Live Chat & Jatuh Tempo) mengirim pesan dan PDF secara otomatis ke pelanggan.'
                  : session.lastError
                    ? `Catatan terakhir: ${session.lastError}`
                    : gatewayConfigured
                      ? 'Gateway HTTP aktif untuk pengiriman keluar. Scan QR jika ingin mengaktifkan Live Chat 2-arah & lampiran Nota PDF langsung.'
                      : 'Klik Hubungkan QR WhatsApp lalu scan dengan aplikasi WhatsApp Anda agar pengiriman otomatis & balasan chat aktif.'}
              </p>
            </div>
          </div>

          <div className="wa-conn-actions">
            {!waConnected && (
              <>
                <Button size="sm" loading={busy === 'connect'} icon={<QrCode size={15} />} onClick={() => connectQr(false)}>
                  {session.qr ? 'Tampilkan QR' : 'Scan QR'}
                </Button>
                {(showQrPanel || session.status === 'qr') && (
                  <Button size="sm" variant="secondary" loading={busy === 'connect'} icon={<RefreshCw size={14} />} onClick={() => connectQr(true)}>
                    Buat QR Baru
                  </Button>
                )}
              </>
            )}
            {waConnected && (
              <Button size="sm" variant="secondary" icon={<MessageSquarePlus size={15} />} onClick={openNewChatModal}>
                Chat Baru
              </Button>
            )}
          </div>
        </div>

        {(showQrPanel || session.status === 'qr' || session.status === 'connecting') && !waConnected && (
          <div className="wa-qr-panel">
            <div className="wa-qr-box">
              {session.qr ? (
                <img className="wa-qr-img" src={session.qr} alt="QR Code WhatsApp Web" />
              ) : (
                <div className="stack-tight wa-qr-loading">
                  <Loader2 size={28} className="spin" />
                  <span>Membuat QR Code…</span>
                </div>
              )}
            </div>
            <div className="wa-qr-steps">
              <h4>Cara Menautkan WhatsApp Toko</h4>
              <ol>
                <li>Buka aplikasi <b>WhatsApp</b> di ponsel admin/toko.</li>
                <li>Ketuk menu <b>Perangkat Tertaut (Linked Devices)</b> lalu pilih <b>Tautkan Perangkat</b>.</li>
                <li>Arahkan kamera ke QR Code di samping. Status akan otomatis berubah menjadi <b>Online</b>.</li>
              </ol>
              <div className="wa-inline-actions">
                <Button size="sm" variant="secondary" loading={busy === 'connect'} icon={<RefreshCw size={14} />} onClick={() => connectQr(true)}>
                  Muat Ulang QR
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowQrPanel(false)}>
                  Sembunyikan
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Summary Stats */}
      <div className="stat-grid">
        <div className={`stat-card ${waActive ? 'stat-green' : 'stat-amber'}`}>
          <div className="stat-icon"><Smartphone size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Koneksi Pengiriman</span>
            <strong className="stat-value">{waConnected ? 'WA Web' : gatewayConfigured ? 'Gateway' : 'Manual'}</strong>
            <span className="stat-sub">{waActive ? 'Kirim otomatis aktif' : 'Scan QR untuk otomatis'}</span>
          </div>
        </div>
        <div className="stat-card stat-teal">
          <div className="stat-icon"><MessageCircle size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Chat CRM</span>
            <strong className="stat-value">{chats.length}</strong>
            <span className="stat-sub">{unreadTotal > 0 ? `${unreadTotal} pesan belum dibaca` : 'Semua chat terbaca'}</span>
          </div>
        </div>
        <div className="stat-card stat-green">
          <div className="stat-icon"><CheckCircle2 size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Terkirim</span>
            <strong className="stat-value">{historyStats.sent}</strong>
            <span className="stat-sub">{historyStats.pending} pending • {historyStats.failed} gagal</span>
          </div>
        </div>
        <div className="stat-card stat-indigo">
          <div className="stat-icon"><CalendarClock size={20} /></div>
          <div className="stat-body">
            <span className="stat-label">Otomasi Jatuh Tempo</span>
            <strong className="stat-value">{dueSettings.wa_auto_due_enabled === '1' ? 'Aktif' : 'Nonaktif'}</strong>
            <span className="stat-sub">{eligibleDueCount} order siap diingatkan</span>
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <Tabs
        tabs={[
          { key: 'chat', label: 'Live Chat CRM', count: unreadTotal > 0 ? unreadTotal : chats.length },
          { key: 'history', label: 'Riwayat Pengiriman', count: historyStats.total },
          { key: 'automation', label: 'Otomasi Jatuh Tempo', count: eligibleDueCount },
        ]}
        active={mainTab}
        onChange={(k) => setMainTab(k as 'chat' | 'history' | 'automation')}
      />

      {/* TAB 1: LIVE CHAT CRM */}
      {mainTab === 'chat' && (
        <div className="wa-crm-grid">
          <aside className="wa-chat-sidebar">
            <div className="wa-chat-sidebar-head">
              <div className="wa-chat-sidebar-top">
                <strong>Daftar Percakapan</strong>
                <Button size="sm" variant="soft" icon={<MessageSquarePlus size={14} />} onClick={openNewChatModal}>
                  Baru
                </Button>
              </div>
              <SearchBox value={chatSearch} onChange={setChatSearch} placeholder="Cari pelanggan atau nomor..." />
            </div>
            <div className="wa-chat-list">
              {filteredChats.length === 0 ? (
                <div className="wa-chat-empty">
                  <Empty
                    icon={<MessageCircle size={26} />}
                    title="Belum ada percakapan"
                    message="Chat masuk dari pelanggan atau pesan keluar dari sistem akan muncul di sini."
                  />
                </div>
              ) : (
                filteredChats.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    className={`wa-chat-item ${selectedChatId === chat.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedChatId(chat.id);
                      setSearchParams({ chat: String(chat.id) }, { replace: true });
                    }}
                  >
                    <Avatar name={chat.customer_name || chat.name || chat.phone} size={38} />
                    <div className="wa-chat-item-main">
                      <div className="wa-chat-item-top">
                        <strong>{chat.customer_name || chat.name || chat.phone}</strong>
                        <small>{relativeTime(chat.last_message_at)}</small>
                      </div>
                      <div className="wa-chat-item-bottom">
                        <p>
                          {chat.last_direction === 'out' ? 'Anda: ' : ''}
                          {chat.last_message || chat.phone}
                        </p>
                        {Number(chat.unread_count) > 0 && (
                          <span className="wa-unread-pill">{chat.unread_count}</span>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>

          <section className="wa-chat-thread">
            {!selectedChatId || !thread ? (
              <div className="wa-thread-empty">
                {threadLoading ? (
                  <PageLoader label="Memuat percakapan..." />
                ) : (
                  <Empty
                    icon={<MessageCircle size={30} />}
                    title="Pilih percakapan"
                    message="Pilih chat di sebelah kiri atau klik Baru untuk mulai menghubungi pelanggan."
                    action={<Button size="sm" icon={<MessageSquarePlus size={15} />} onClick={openNewChatModal}>Mulai Chat Baru</Button>}
                  />
                )}
              </div>
            ) : (
              <>
                <header className="wa-thread-head">
                  <div className="wa-thread-user">
                    <Avatar name={thread.customer?.name || thread.chat.name || thread.chat.phone} size={38} />
                    <div>
                      <strong>{thread.customer?.name || thread.chat.name || thread.chat.phone}</strong>
                      <span>
                        +{thread.chat.phone}
                        {thread.customer?.company ? ` • ${thread.customer.company}` : ''}
                      </span>
                    </div>
                    {thread.customer?.category && (
                      <Badge tone={thread.customer.category === 'prioritas' ? 'amber' : thread.customer.category === 'reseller' ? 'indigo' : 'gray'}>
                        {thread.customer.category}
                      </Badge>
                    )}
                  </div>
                  <div className="wa-inline-actions">
                    {thread.customer?.access_token && (
                      <CopyButton value={`${window.location.origin}/self/c/${thread.customer.access_token}`} label="Link Portal" />
                    )}
                  </div>
                </header>

                <div className="wa-chat-messages">
                  {thread.messages.length === 0 ? (
                    <div className="wa-thread-empty">
                      <Empty icon={<MessageCircle size={26} />} title="Belum ada riwayat chat" message="Tulis balasan di bawah untuk memulai percakapan WhatsApp." />
                    </div>
                  ) : (
                    thread.messages.map((m) => (
                      <div key={m.id} className={`wa-msg ${m.direction}`}>
                        {m.direction === 'out' && m.sender_name && (
                          <span className="wa-msg-sender">{m.sender_name}</span>
                        )}
                        {m.media_name && (
                          <span className="wa-msg-media">
                            <Paperclip size={12} /> {m.media_name}
                          </span>
                        )}
                        {m.body && <pre className="wa-msg-body">{m.body}</pre>}
                        <div className="wa-msg-foot">
                          <span>{fmtDateTime(m.created_at)}</span>
                          {m.direction === 'out' && (
                            m.status === 'dikirim'
                              ? <Check size={12} className="text-green" />
                              : m.status === 'gagal'
                                ? <AlertCircle size={12} className="text-danger" />
                                : <Clock size={12} />
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={msgEndRef} />
                </div>

                <div className="wa-composer">
                  {thread.orders.length > 0 && (
                    <div className="wa-composer-tools">
                      <select
                        className="input select-sm"
                        aria-label="Lampirkan Nota PDF dari Order"
                        value={attachOrderId}
                        onChange={(e) => {
                          const v = e.target.value ? Number(e.target.value) : '';
                          setAttachOrderId(v);
                          setAttachPdf(Boolean(v));
                        }}
                      >
                        <option value="">+ Lampirkan Nota PDF dari Order...</option>
                        {thread.orders.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.no_nota} ({rp(o.total)} • {o.payment_status})
                          </option>
                        ))}
                      </select>
                      {attachOrderId && (
                        <div className="wa-composer-attach">
                          <span><FileText size={13} /> PDF Nota akan ikut terkirim</span>
                          <button type="button" className="icon-btn" onClick={() => { setAttachOrderId(''); setAttachPdf(false); }} title="Hapus lampiran">
                            <X size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="wa-quick-replies">
                    <span className="wa-quick-label">Balasan cepat:</span>
                    {QUICK_REPLIES.map((quick) => (
                      <button
                        key={quick.label}
                        type="button"
                        className="wa-quick-chip"
                        title={quick.text}
                        onClick={() => setReplyText(quick.text.replace(/\{nama\}/g, thread?.customer?.name || 'Kak'))}
                      >
                        {quick.label}
                      </button>
                    ))}
                  </div>
                  <div className="wa-composer-row">
                    <textarea
                      className="input textarea"
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          sendReply();
                        }
                      }}
                      placeholder={waConnected ? 'Ketik balasan WhatsApp... (Enter untuk kirim)' : 'Ketik balasan (scan QR untuk kirim langsung)...'}
                    />
                    <Button loading={busy === 'reply'} icon={<Send size={15} />} onClick={sendReply}>
                      Kirim
                    </Button>
                  </div>
                </div>
              </>
            )}
          </section>

          <aside className="wa-crm-side">
            <div className="wa-crm-side-card">
              <h4><User size={14} /> Konteks Pelanggan</h4>
              {thread?.customer ? (
                <>
                  <strong>{thread.customer.name}</strong>
                  {thread.customer.company && <span className="muted small">{thread.customer.company}</span>}
                  <span className="muted small">{thread.customer.phone}</span>
                  {thread.customer.address && <span className="muted small">{thread.customer.address}</span>}
                </>
              ) : (
                <p className="muted small">
                  {thread ? 'Nomor ini belum terdaftar di database pelanggan.' : 'Pilih chat untuk melihat profil & order pelanggan.'}
                </p>
              )}
            </div>

            {thread && thread.orders.length > 0 && (
              <div className="stack-sm">
                <strong className="wa-crm-orders-title">Order Pelanggan ({thread.orders.length})</strong>
                {thread.orders.map((order) => (
                  <div className="wa-crm-order" key={order.id}>
                    <div className="wa-crm-order-top">
                      <button className="link-strong" onClick={() => navigate(`/orders/${order.id}`)}>{order.no_nota}</button>
                      <PaymentBadge status={order.payment_status} />
                    </div>
                    <div className="wa-crm-order-meta">
                      <OrderStatusBadge status={order.status} />
                      <b>{rp(order.total)}</b>
                    </div>
                    <div className="wa-crm-order-actions">
                      <Button
                        size="sm"
                        variant="soft"
                        loading={busy === `crm-order-${order.id}-nota`}
                        icon={<FileText size={12} />}
                        onClick={() => quickSendOrderFromCrm(order, 'nota', true)}
                      >
                        Kirim Nota PDF
                      </Button>
                      {order.payment_status !== 'lunas' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `crm-order-${order.id}-tagihan`}
                          icon={<Send size={12} />}
                          onClick={() => quickSendOrderFromCrm(order, 'tagihan', false)}
                        >
                          Tagihan
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/nota/${order.nota_token || ''}`)}>
                        Nota
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 2: DELIVERY HISTORY */}
      {mainTab === 'history' && (
        <section className="card">
          <div className="filter-bar">
            <Tabs
              tabs={[
                { key: 'all', label: 'Semua', count: historyStats.total },
                { key: 'dikirim', label: 'Terkirim', count: historyStats.sent },
                { key: 'pending', label: 'Pending', count: historyStats.pending },
                { key: 'gagal', label: 'Gagal', count: historyStats.failed },
              ]}
              active={historyTab}
              onChange={setHistoryTab}
            />
            <div className="filter-actions wa-history-filters">
              <SearchBox value={historySearch} onChange={setHistorySearch} placeholder="Cari nomor, pelanggan, nota..." />
              <select
                className="input select-sm"
                aria-label="Filter sumber pesan"
                value={historySource}
                onChange={(e) => setHistorySource(e.target.value)}
              >
                <option value="all">Semua sumber</option>
                <option value="nota">Halaman Nota</option>
                <option value="chat">Live Chat</option>
                <option value="auto_due">Jatuh Tempo Otomatis</option>
                <option value="billing">Tagihan</option>
                <option value="design">Desain</option>
                <option value="auto_order">Order Baru</option>
                <option value="manual">Manual</option>
              </select>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <Empty icon={<MessageCircle size={30} />} title="Belum ada riwayat pengiriman" message="Semua nota, notifikasi, pengingat jatuh tempo, dan chat keluar tercatat di sini." />
          ) : (
            <div className="wa-list">
              {filteredHistory.map((message) => (
                <article className={`wa-row ${message.status}`} key={message.id}>
                  <div className={`wa-icon tone-${message.status}`}><MessageCircle size={18} /></div>
                  <div className="wa-main" onClick={() => setViewMsg(message)}>
                    <div className="wa-title">
                      <strong>{message.customer_name || message.phone}</strong>
                      <Badge tone={message.status === 'dikirim' ? 'green' : message.status === 'gagal' ? 'red' : 'amber'}>
                        {message.status}
                      </Badge>
                      <span className="badge badge-gray">{TEMPLATE_LABEL[message.template] || message.template}</span>
                      {message.source && (
                        <span className="badge badge-indigo">{SOURCE_LABEL[message.source] || message.source}</span>
                      )}
                    </div>
                    <span className="wa-phone">
                      {message.phone}
                      {message.no_nota ? ` • ${message.no_nota}` : ''}
                    </span>
                    <p>{message.message.replace(/\n/g, ' ').slice(0, 170)}{message.message.length > 170 ? '…' : ''}</p>
                    {message.error_message && <span className="wa-error-note">{message.error_message}</span>}
                    <small>
                      {relativeTime(message.sent_at || message.created_at)} • {fmtDateTime(message.sent_at || message.created_at)}
                    </small>
                  </div>
                  <div className="wa-actions">
                    {message.order_id && (
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${message.order_id}`)}>Order</Button>
                    )}
                    <Button size="sm" variant="ghost" icon={<ExternalLink size={13} />} onClick={() => setViewMsg(message)}>Lihat</Button>
                    {message.status !== 'dikirim' && (
                      <Button size="sm" loading={busy === `send-${message.id}`} icon={<Send size={13} />} onClick={() => deliverHistoryMsg(message)}>
                        Kirim Ulang
                      </Button>
                    )}
                    {message.status === 'pending' && (
                      <Button size="sm" variant="secondary" onClick={() => markSent(message)}>Tandai</Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: AUTO DUE REMINDER */}
      {mainTab === 'automation' && (
        <div className="stack-lg">
          <section className="card">
            <div className="card-head">
              <div>
                <h3><BellRing size={17} /> Pengingat Jatuh Tempo Otomatis</h3>
                <p>Sistem mengecek tagihan yang mendekati atau melewati jatuh tempo setiap menit dan mengirim WhatsApp sesuai jadwal.</p>
              </div>
              <Badge tone={dueSettings.wa_auto_due_enabled === '1' ? 'green' : 'gray'} dot>
                {dueSettings.wa_auto_due_enabled === '1' ? 'Otomasi Aktif' : 'Nonaktif'}
              </Badge>
            </div>

            <div className="stack">
              <div className="form-grid g-2">
                <label className="wa-check-row">
                  <input
                    type="checkbox"
                    checked={dueSettings.wa_auto_due_enabled === '1'}
                    onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_enabled: e.target.checked ? '1' : '0' })}
                  />
                  <span>Aktifkan pengiriman pengingat jatuh tempo otomatis</span>
                </label>
                <label className="wa-check-row">
                  <input
                    type="checkbox"
                    checked={dueSettings.wa_auto_due_include_overdue === '1'}
                    onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_include_overdue: e.target.checked ? '1' : '0' })}
                  />
                  <span>Sertakan tagihan yang sudah lewat jatuh tempo (overdue)</span>
                </label>
              </div>

              <div className="form-grid g-3">
                <Field label="Kirim H-berapa hari sebelum jatuh tempo" hint="0 = hanya di hari H dan overdue">
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="30"
                    value={dueSettings.wa_auto_due_days_before}
                    onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_days_before: e.target.value })}
                  />
                </Field>
                <Field label="Jam pengiriman otomatis" hint="Format 24 jam (HH:MM)">
                  <input
                    className="input"
                    type="time"
                    value={dueSettings.wa_auto_due_hour}
                    onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_hour: e.target.value })}
                  />
                </Field>
                <Field label="Jeda minimal kirim ulang (hari)" hint="Agar pelanggan tidak dikirim berulang tiap jam">
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="30"
                    value={dueSettings.wa_auto_due_cooldown_days}
                    onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_cooldown_days: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Template pesan jatuh tempo">
                <textarea
                  className="input textarea"
                  rows={5}
                  value={dueSettings.wa_auto_due_template}
                  onChange={(e) => setDueSettings({ ...dueSettings, wa_auto_due_template: e.target.value })}
                />
              </Field>

              <div className="stack-tight">
                <span className="muted small">Klik variabel untuk menyisipkan ke template:</span>
                <div className="wa-template-vars">
                  {TEMPLATE_VARS.map((token) => (
                    <button key={token} type="button" className="wa-var-chip" onClick={() => insertDueVar(token)}>
                      {token}
                    </button>
                  ))}
                </div>
              </div>

              {!waActive && (
                <div className="alert alert-amber">
                  <AlertCircle size={18} />
                  <div>
                    <strong>WhatsApp belum terhubung</strong>
                    <p>Pengingat tetap dijadwalkan sebagai <b>pending</b>. Hubungkan QR WhatsApp agar pesan otomatis terkirim ke pelanggan.</p>
                  </div>
                </div>
              )}

              <div className="wa-auto-actions">
                <Button variant="secondary" loading={busy === 'save-due'} onClick={saveDueSettings}>
                  Simpan Pengaturan
                </Button>
                <Button loading={busy === 'run-due'} icon={<Send size={15} />} onClick={runDueNow}>
                  Kirim Pengingat Sekarang ({eligibleDueCount})
                </Button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>Pratinjau Tagihan Jatuh Tempo</h3>
                <p>Daftar order belum lunas yang memenuhi kriteria hari jatuh tempo saat ini.</p>
              </div>
              <span className="badge badge-teal">{dueCandidates.length} order terdeteksi</span>
            </div>

            {dueCandidates.length === 0 ? (
              <Empty icon={<CheckCircle2 size={28} />} title="Tidak ada tagihan jatuh tempo" message="Tidak ada tagihan belum lunas dalam rentang jatuh tempo yang diatur." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Nota</th>
                      <th>Pelanggan</th>
                      <th>Jatuh Tempo</th>
                      <th>Sisa Tagihan</th>
                      <th>Status Pengingat</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {dueCandidates.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <button className="link-strong" onClick={() => navigate(`/orders/${item.id}`)}>{item.no_nota}</button>
                        </td>
                        <td>
                          <strong>{item.customer_name}</strong>
                          <div className="cell-sub">{item.customer_phone}</div>
                        </td>
                        <td>
                          <span className={item.is_overdue ? 'text-danger' : ''}>{fmtDate(item.due_date)}</span>
                          <div className="cell-sub">{item.is_overdue ? 'Lewat jatuh tempo' : 'Mendekati jatuh tempo'}</div>
                        </td>
                        <td className="money text-danger">{rp(item.remaining)}</td>
                        <td>
                          {item.eligible ? (
                            <Badge tone="amber" dot>Siap dikirim</Badge>
                          ) : (
                            <Badge tone="green">Sudah diingatkan</Badge>
                          )}
                          {item.last_reminded_at && (
                            <div className="cell-sub">Terakhir {relativeTime(item.last_reminded_at)}</div>
                          )}
                        </td>
                        <td className="row-action">
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/orders/${item.id}`)}>Detail</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal: Detail Pesan Riwayat */}
      <Modal
        open={!!viewMsg}
        onClose={() => setViewMsg(null)}
        title="Detail Pesan WhatsApp"
        subtitle={viewMsg ? `${viewMsg.customer_name || 'Pelanggan'} • ${viewMsg.phone}` : ''}
        footer={viewMsg ? (
          <>
            <Button variant="secondary" onClick={() => setViewMsg(null)}>Tutup</Button>
            <a
              className="btn btn-secondary btn-md"
              href={viewMsg.wa_url}
              target="_blank"
              rel="noreferrer"
              onClick={() => markSent(viewMsg)}
            >
              <ExternalLink size={15} /><span>Buka wa.me</span>
            </a>
            {viewMsg.status !== 'dikirim' && (
              <Button loading={busy === `send-${viewMsg.id}`} icon={<Send size={15} />} onClick={() => deliverHistoryMsg(viewMsg)}>
                Kirim Otomatis
              </Button>
            )}
          </>
        ) : <Button variant="secondary" onClick={() => setViewMsg(null)}>Tutup</Button>}
      >
        {viewMsg && (
          <div className="stack">
            <div className="wa-meta">
              <span>Tipe <b>{TEMPLATE_LABEL[viewMsg.template] || viewMsg.template}</b></span>
              <span>Sumber <b>{SOURCE_LABEL[viewMsg.source || 'manual'] || viewMsg.source || 'Manual'}</b></span>
              <span>Nota <b>{viewMsg.no_nota || '—'}</b></span>
              <span>Status <b>{viewMsg.status}</b></span>
              <span>Waktu <b>{fmtDateTime(viewMsg.sent_at || viewMsg.created_at)}</b></span>
            </div>
            {viewMsg.error_message && (
              <div className="alert alert-red"><AlertCircle size={17} /><p>{viewMsg.error_message}</p></div>
            )}
            <div className="wa-bubble">
              <div className="wa-bubble-head"><MessageCircle size={15} /> Pesan ke {viewMsg.phone}</div>
              <pre>{viewMsg.message}</pre>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Mulai Chat Baru */}
      <Modal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        title="Mulai Percakapan WhatsApp"
        subtitle="Pilih pelanggan terdaftar atau masukkan nomor WhatsApp baru."
        size="sm"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setNewChatOpen(false)}>Batal</Button>
            <Button loading={busy === 'start-chat'} icon={<MessageSquarePlus size={15} />} onClick={startNewChat}>Buka Chat</Button>
          </>
        )}
      >
        <div className="stack">
          <div className="segmented">
            <button type="button" className={newChatMode === 'customer' ? 'active' : ''} onClick={() => setNewChatMode('customer')}>
              Pelanggan Terdaftar
            </button>
            <button type="button" className={newChatMode === 'manual' ? 'active' : ''} onClick={() => setNewChatMode('manual')}>
              Nomor Manual
            </button>
          </div>
          {newChatMode === 'customer' ? (
            <Field label="Pilih pelanggan" required>
              <select className="input" value={newChatCustomerId} onChange={(e) => setNewChatCustomerId(e.target.value)}>
                <option value="">— Pilih pelanggan —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.company ? ` (${c.company})` : ''} — {c.phone}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <>
              <Field label="Nomor WhatsApp" required>
                <input className="input" value={newChatPhone} onChange={(e) => setNewChatPhone(e.target.value)} placeholder="08xxxxxxxxxx atau 628xxxxxxxxxx" />
              </Field>
              <Field label="Nama kontak (opsional)">
                <input className="input" value={newChatName} onChange={(e) => setNewChatName(e.target.value)} placeholder="Nama pelanggan" />
              </Field>
            </>
          )}
        </div>
      </Modal>

      <Modal
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        title="Putuskan Sesi WhatsApp Web?"
        subtitle={session.phone ? `Nomor terhubung +${session.phone}` : 'Perangkat tertaut aktif'}
        size="sm"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setDisconnectOpen(false)}>Batal</Button>
            <Button variant="danger" loading={busy === 'logout'} icon={<LogOut size={15} />} onClick={confirmDisconnectWa}>
              Ya, Putuskan WA
            </Button>
          </>
        )}
      >
        <p className="muted">Pengiriman WhatsApp otomatis dan sinkronisasi chat langsung akan berhenti sampai Anda menautkan ulang QR Code.</p>
      </Modal>
    </div>
  );
}
