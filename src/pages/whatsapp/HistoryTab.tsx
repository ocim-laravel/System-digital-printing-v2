import { ExternalLink, MessageCircle, Send } from 'lucide-react';
import {
  Badge, Button, Empty, SearchBox, Tabs,
} from '../../components/ui';
import { fmtDateTime, relativeTime } from '../../lib/format';
import type { WaMessage } from '../../lib/types';
import { SOURCE_LABEL, TEMPLATE_LABEL } from './shared';

export interface HistoryTabProps {
  stats: { total: number; sent: number; pending: number; failed: number };
  tab: string;
  onTab: (value: string) => void;
  search: string;
  onSearch: (value: string) => void;
  source: string;
  onSource: (value: string) => void;
  messages: WaMessage[];
  busy: string;
  onView: (message: WaMessage) => void;
  onDeliver: (message: WaMessage) => void;
  onMarkSent: (message: WaMessage) => void;
  onOpenOrder: (orderId: number) => void;
}

export default function HistoryTab({
  stats, tab, onTab, search, onSearch, source, onSource, messages, busy, onView, onDeliver, onMarkSent, onOpenOrder,
}: HistoryTabProps) {
  return (
            <section className="card">
              <div className="filter-bar">
                <Tabs
                  tabs={[
                    { key: 'all', label: 'Semua', count: stats.total },
                    { key: 'dikirim', label: 'Terkirim', count: stats.sent },
                    { key: 'pending', label: 'Pending', count: stats.pending },
                    { key: 'gagal', label: 'Gagal', count: stats.failed },
                  ]}
                  active={tab}
                  onChange={onTab}
                />
                <div className="filter-actions wa-history-filters">
                  <SearchBox value={search} onChange={onSearch} placeholder="Cari nomor, pelanggan, nota..." />
                  <select
                    className="input select-sm"
                    aria-label="Filter sumber pesan"
                    value={source}
                    onChange={(e) => onSource(e.target.value)}
                  >
                    <option value="all">Semua sumber</option>
                    <option value="nota">Halaman Nota</option>
                    <option value="chat">Live Chat</option>
                    <option value="bulk">Kirim Massal</option>
                    <option value="auto_due">Jatuh Tempo Otomatis</option>
                    <option value="billing">Tagihan</option>
                    <option value="design">Desain</option>
                    <option value="auto_order">Order Baru</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>
              </div>
    
              {messages.length === 0 ? (
                <Empty icon={<MessageCircle size={30} />} title="Belum ada riwayat pengiriman" message="Semua nota, notifikasi, pengingat jatuh tempo, dan chat keluar tercatat di sini." />
              ) : (
                <div className="wa-list">
                  {messages.map((message) => (
                    <article className={`wa-row ${message.status}`} key={message.id}>
                      <div className={`wa-icon tone-${message.status}`}><MessageCircle size={18} /></div>
                      <div className="wa-main" onClick={() => onView(message)}>
                        <div className="wa-title">
                          <strong>{message.customer_name || message.phone}</strong>
                          <Badge tone={message.status === 'dikirim' ? 'green' : message.status === 'gagal' ? 'red' : 'amber'}>
                            {message.status}
                          </Badge>
                          <span className="badge badge-gray">{TEMPLATE_LABEL[message.template] || message.template}</span>
                          {message.source && (
                            <span className="badge badge-indigo">{SOURCE_LABEL[message.source] || message.source}</span>
                          )}
                          {message.status === 'pending' && message.scheduled_at && (
                            <Badge tone="amber">Dijadwalkan {String(message.scheduled_at).slice(0, 16)}</Badge>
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
                          <Button size="sm" variant="ghost" onClick={() => onOpenOrder(message.order_id as number)}>Order</Button>
                        )}
                        <Button size="sm" variant="ghost" icon={<ExternalLink size={13} />} onClick={() => onView(message)}>Lihat</Button>
                        {message.status !== 'dikirim' && (
                          <Button size="sm" loading={busy === `send-${message.id}`} icon={<Send size={13} />} onClick={() => onDeliver(message)}>
                            Kirim Ulang
                          </Button>
                        )}
                        {message.status === 'pending' && (
                          <Button size="sm" variant="secondary" onClick={() => onMarkSent(message)}>Tandai</Button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
  );
}
