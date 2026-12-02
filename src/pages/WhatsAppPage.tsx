import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Clock, ExternalLink, MessageCircle, RefreshCw, Send, Settings2, Smartphone,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { WaMessage } from '../lib/types';
import { fmtDateTime, relativeTime } from '../lib/format';
import { useRealtime } from '../lib/realtime';
import {
  Badge, Button, Empty, Modal, PageHeader, PageLoader, SearchBox, Tabs,
} from '../components/ui';

const TEMPLATE_LABEL: Record<string, string> = {
  nota: 'Nota baru', tagihan: 'Rincian tagihan', reminder: 'Pengingat tagihan',
  preview_acc: 'Preview desain', ready: 'Siap diambil', completed: 'Selesai',
  approved: 'Desain disetujui', revision: 'Revisi', manual: 'Manual',
};

export default function WhatsAppPage() {
  const toast = useToast();
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<WaMessage | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [wa, st] = await Promise.all([
        api<{ messages: WaMessage[] }>('/api/wa-messages?limit=150'),
        api<{ settings: Record<string, string> }>('/api/settings').catch(() => ({ settings: {} })),
      ]);
      setMessages(wa.messages);
      setSettings(st.settings || {});
    } catch (error) {
      toast.error('Gagal memuat pesan WhatsApp', (error as Error).message);
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useRealtime(() => load(), [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (tab !== 'all' && m.status !== tab) return false;
      if (!q) return true;
      return m.phone.includes(q) || (m.customer_name || '').toLowerCase().includes(q) || (m.no_nota || '').toLowerCase().includes(q);
    });
  }, [messages, tab, search]);

  const stats = useMemo(() => ({
    pending: messages.filter((m) => m.status === 'pending').length,
    sent: messages.filter((m) => m.status === 'dikirim').length,
    failed: messages.filter((m) => m.status === 'gagal').length,
    total: messages.length,
  }), [messages]);

  const gatewayConfigured = Boolean(settings.wa_gateway_url);

  const deliver = async (message: WaMessage) => {
    setBusy(`send-${message.id}`);
    try {
      const result = await api<{ sent: boolean; wa_url: string; status: string }>(`/api/wa-messages/${message.id}/send`, { method: 'POST' });
      if (result.sent) {
        toast.success('Pesan terkirim otomatis', message.phone);
        await load();
      } else {
        window.open(result.wa_url, '_blank');
        toast.info('Gateway belum aktif', 'Pesan dibuka di WhatsApp untuk dikirim manual.');
        await api(`/api/wa-messages/${message.id}/sent`, { method: 'POST' }).catch(() => {});
        await load();
      }
    } catch (error) {
      toast.error('Gagal mengirim pesan', (error as Error).message);
    } finally { setBusy(''); }
  };

  const markSent = async (message: WaMessage) => {
    try {
      await api(`/api/wa-messages/${message.id}/sent`, { method: 'POST' });
      setMessages((prev) => prev.map((m) => m.id === message.id ? { ...m, status: 'dikirim' } : m));
      toast.success('Ditandai terkirim');
    } catch (error) {
      toast.error('Gagal memperbarui status', (error as Error).message);
    }
  };

  if (loading) return <PageLoader label="Memuat WhatsApp Center..." />;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Komunikasi"
        title="WhatsApp Center"
        subtitle="Outbox pesan otomatis untuk pelanggan: ACC desain, tagihan, dan pesanan siap diambil."
        actions={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={load}>Muat ulang</Button>}
      />

      <div className="stat-grid">
        <div className="stat-card stat-amber"><div className="stat-icon"><Clock size={20} /></div><div className="stat-body"><span className="stat-label">Menunggu dikirim</span><strong className="stat-value">{stats.pending}</strong><span className="stat-sub">Perlu tindakan admin</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Terkirim</span><strong className="stat-value">{stats.sent}</strong><span className="stat-sub">Riwayat pesan</span></div></div>
        <div className="stat-card stat-red"><div className="stat-icon"><AlertCircle size={20} /></div><div className="stat-body"><span className="stat-label">Gagal</span><strong className="stat-value">{stats.failed}</strong><span className="stat-sub">Gateway / nomor bermasalah</span></div></div>
        <div className="stat-card stat-teal"><div className="stat-icon"><Smartphone size={20} /></div><div className="stat-body"><span className="stat-label">Gateway</span><strong className="stat-value">{gatewayConfigured ? 'Aktif' : 'Manual'}</strong><span className="stat-sub">{gatewayConfigured ? 'Pengiriman otomatis' : 'Buka wa.me'}</span></div></div>
      </div>

      <div className={`alert ${gatewayConfigured ? 'alert-teal' : 'alert-gray'}`}>
        {gatewayConfigured ? <CheckCircle2 size={18} /> : <Settings2 size={18} />}
        <div>
          <strong>{gatewayConfigured ? 'WhatsApp Gateway aktif' : 'Mode WhatsApp manual (tanpa gateway)'}</strong>
          <p>{gatewayConfigured
            ? 'Pesan dikirim otomatis oleh server melalui gateway yang dikonfigurasi.'
            : 'Pesan dibuat otomatis, lalu dibuka di WhatsApp (wa.me) untuk dikirim dari perangkat Anda. Atur WA_GATEWAY_URL di .env atau menu Pengaturan untuk pengiriman otomatis.'}</p>
        </div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <Tabs
            tabs={[
              { key: 'all', label: 'Semua', count: stats.total },
              { key: 'pending', label: 'Pending', count: stats.pending },
              { key: 'dikirim', label: 'Terkirim', count: stats.sent },
              { key: 'gagal', label: 'Gagal', count: stats.failed },
            ]}
            active={tab}
            onChange={setTab}
          />
          <SearchBox value={search} onChange={setSearch} placeholder="Cari nomor, pelanggan, nota..." />
        </div>

        {filtered.length === 0 ? (
          <Empty icon={<MessageCircle size={30} />} title="Belum ada pesan" message="Pesan otomatis muncul saat order dibuat, preview diunggah, atau pesanan selesai." />
        ) : (
          <div className="wa-list">
            {filtered.map((message) => (
              <article className={`wa-row ${message.status}`} key={message.id}>
                <div className={`wa-icon tone-${message.status}`}><MessageCircle size={18} /></div>
                <div className="wa-main" onClick={() => setView(message)}>
                  <div className="wa-title">
                    <strong>{message.customer_name || message.phone}</strong>
                    <Badge tone={message.status === 'dikirim' ? 'green' : message.status === 'gagal' ? 'red' : 'amber'}>{message.status}</Badge>
                    <span className="badge badge-gray">{TEMPLATE_LABEL[message.template] || message.template}</span>
                  </div>
                  <span className="wa-phone">{message.phone}{message.no_nota ? ` • ${message.no_nota}` : ''}</span>
                  <p>{message.message.replace(/\n/g, ' ').slice(0, 150)}{message.message.length > 150 ? '…' : ''}</p>
                  <small>{relativeTime(message.created_at)} • {fmtDateTime(message.created_at)}</small>
                </div>
                <div className="wa-actions">
                  <Button size="sm" variant="ghost" icon={<ExternalLink size={13} />} onClick={() => setView(message)}>Lihat</Button>
                  {message.status !== 'dikirim' && <Button size="sm" loading={busy === `send-${message.id}`} icon={<Send size={13} />} onClick={() => deliver(message)}>Kirim</Button>}
                  {message.status === 'pending' && <Button size="sm" variant="secondary" onClick={() => markSent(message)}>Tandai</Button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <Modal open={!!view} onClose={() => setView(null)} title="Detail Pesan WhatsApp"
        subtitle={view ? `${view.customer_name || 'Pelanggan'} • ${view.phone}` : ''}
        footer={view ? (
          <><Button variant="secondary" onClick={() => setView(null)}>Tutup</Button>
            {view.status !== 'dikirim' && (
              <>
                <a className="btn btn-secondary btn-md" href={view.wa_url} target="_blank" rel="noreferrer" onClick={() => markSent(view)}><ExternalLink size={15} /><span>Buka wa.me</span></a>
                <Button loading={busy === `send-${view.id}`} icon={<Send size={15} />} onClick={() => deliver(view)}>Kirim via Gateway</Button>
              </>
            )}
          </>
        ) : <Button variant="secondary" onClick={() => setView(null)}>Tutup</Button>}
      >
        {view && (
          <div className="stack">
            <div className="wa-meta">
              <span>Tipe <b>{TEMPLATE_LABEL[view.template] || view.template}</b></span>
              <span>Nota <b>{view.no_nota || '—'}</b></span>
              <span>Status <b>{view.status}</b></span>
              <span>Dibuat <b>{fmtDateTime(view.created_at)}</b></span>
            </div>
            <div className="wa-bubble">
              <div className="wa-bubble-head"><MessageCircle size={15} /> Pesan ke {view.phone}</div>
              <pre>{view.message}</pre>
            </div>
            <div className="alert alert-gray"><Smartphone size={17} /><p>Tombol <b>Buka wa.me</b> membuka WhatsApp dengan pesan siap kirim. Gunakan gateway untuk pengiriman tanpa interaksi manual.</p></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
