import { useCallback, useEffect, useState } from 'react';
import { BarChart3, MessageCircle, Send, Settings2, Users } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import type { WaTemplate } from '../../lib/types';
import { fmtDateTime, todayISO } from '../../lib/format';
import { useRealtime } from '../../lib/realtime';
import { Badge, Button, Field } from '../../components/ui';
import { SOURCE_LABEL, TEMPLATE_LABEL } from './shared';

interface DeliveryReport {
  from: string; to: string;
  summary: { total: number; sent: number; pending: number; failed: number; scheduled: number; success_rate: number };
  by_template: Array<{ template: string; total: number; sent: number; pending: number; failed: number }>;
  by_source: Array<{ source: string; total: number; sent: number; pending: number; failed: number }>;
  failures: Array<{ id: number; phone: string; template: string; customer_name?: string; no_nota?: string; error_message?: string; created_at: string }>;
}

const STATUS_OPTIONS = [
  ['', 'Semua status'], ['baru', 'Baru'], ['desain', 'Desain'], ['menunggu_acc', 'Menunggu ACC'],
  ['siap_cetak', 'Siap cetak'], ['antrean_cetak', 'Antrean cetak'], ['proses_cetak', 'Proses cetak'],
  ['antrean_finishing', 'Antrean finishing'], ['proses_finishing', 'Proses finishing'],
  ['siap_diambil', 'Siap diambil'], ['selesai', 'Selesai'],
];

export default function BulkReportTab() {
  const toast = useToast();
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [form, setForm] = useState({
    template_type: 'ready', style: 'formal', template_id: '', scheduled_at: '', custom_message: '',
    status: '', payment_status: '', overdue: false, unpaid: false, ready_pickup: false, deliver: true,
  });
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ batch_id: string; total: number; scheduled_at?: string | null; skipped?: Array<{ id: number; reason: string }> } | null>(null);

  const [from, setFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 29);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(todayISO());
  const [report, setReport] = useState<DeliveryReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(true);

  const [auto, setAuto] = useState({ enabled: false, message: '', template_id: '', style: 'formal' });
  const [savingAuto, setSavingAuto] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await api<{ templates: WaTemplate[] }>('/api/wa/templates?include_inactive=1');
      setTemplates((res.templates || []).filter((t) => Number(t.is_active) && t.id > 0));
    } catch { /* abaikan */ }
  }, []);

  const loadReport = useCallback(async () => {
    try {
      const res = await api<DeliveryReport>(`/api/wa/delivery-report?from=${from}&to=${to}`);
      setReport(res);
    } catch (error) {
      toast.error('Gagal memuat laporan pengiriman', (error as Error).message);
    } finally { setLoadingReport(false); }
  }, [from, to, toast]);

  const loadAuto = useCallback(async () => {
    try {
      const res = await api<{ enabled: boolean; message: string; template_id: string; style: string }>('/api/wa/auto-reply');
      setAuto({ enabled: Boolean(res.enabled), message: res.message || '', template_id: res.template_id ? String(res.template_id) : '', style: res.style || 'formal' });
    } catch { /* abaikan */ }
  }, []);

  useEffect(() => { void loadTemplates(); void loadAuto(); }, [loadTemplates, loadAuto]);
  useEffect(() => { void loadReport(); }, [loadReport]);

  useRealtime((event) => {
    if (event.type === 'wa:changed') window.setTimeout(() => { void loadReport(); }, 400);
  }, [loadReport]);

  const sendBulk = async () => {
    if (form.template_type === 'manual' && !form.custom_message.trim()) {
      toast.warning('Pesan kustom wajib diisi');
      return;
    }
    if (!window.confirm('Kirim WhatsApp massal ke semua order yang cocok dengan filter? Maksimal 200 order.')) return;
    setSending(true);
    try {
      const res = await api<{ batch_id: string; total: number; scheduled_at?: string | null; skipped?: Array<{ id: number; reason: string }> }>('/api/wa/bulk', {
        method: 'POST',
        body: JSON.stringify({
          template: form.template_type,
          style: form.template_type === 'manual' ? undefined : form.style,
          template_id: form.template_type === 'manual' ? undefined : (form.template_id ? Number(form.template_id) : undefined),
          custom_message: form.template_type === 'manual' ? form.custom_message : undefined,
          scheduled_at: form.scheduled_at || undefined,
          deliver: form.deliver,
          filter: {
            status: form.status || undefined,
            payment_status: form.payment_status || undefined,
            overdue: form.overdue || undefined,
            unpaid: form.unpaid || undefined,
            ready_pickup: form.ready_pickup || undefined,
          },
        }),
      });
      setResult(res);
      toast.success(res.scheduled_at ? 'WA massal dijadwalkan' : 'WA massal diproses', `${res.total} pesan • ${res.batch_id}`);
      await loadReport();
    } catch (error) {
      toast.error('Gagal mengirim massal', (error as Error).message);
    } finally { setSending(false); }
  };

  const saveAuto = async () => {
    setSavingAuto(true);
    try {
      await api('/api/wa/auto-reply', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: auto.enabled,
          message: auto.message,
          template_id: auto.template_id ? Number(auto.template_id) : '',
          style: auto.style,
        }),
      });
      toast.success('Pengaturan balasan otomatis disimpan');
    } catch (error) {
      toast.error('Gagal menyimpan balasan otomatis', (error as Error).message);
    } finally { setSavingAuto(false); }
  };

  const matchingTemplates = templates.filter((t) => t.template_type === form.template_type && t.style === form.style);

  return (
    <div className="stack-lg">
      <section className="card stack">
        <div className="card-head">
          <div>
            <h3><Users size={17} /> Kirim WhatsApp Massal</h3>
            <p>Kirim pesan berdasarkan filter order/pelanggan memakai template 2 gaya atau pesan kustom. Maksimal 200 target per batch; bisa dijadwalkan.</p>
          </div>
        </div>
        <div className="form-grid g-3">
          <Field label="Tipe pesan">
            <select className="input" value={form.template_type} onChange={(e) => setForm({ ...form, template_type: e.target.value, template_id: '' })}>
              <option value="ready">Siap diambil</option>
              <option value="reminder">Pengingat tagihan</option>
              <option value="tagihan">Rincian tagihan</option>
              <option value="nota">Nota baru</option>
              <option value="completed">Pesanan selesai</option>
              <option value="manual">Pesan kustom</option>
            </select>
          </Field>
          <Field label="Gaya bahasa">
            <select className="input" value={form.style} disabled={form.template_type === 'manual'} onChange={(e) => setForm({ ...form, style: e.target.value, template_id: '' })}>
              <option value="formal">Formal</option>
              <option value="santai">Santai</option>
            </select>
          </Field>
          <Field label="Template khusus" hint="Opsional — pakai template kustom dari tab Template Pesan">
            <select className="input" value={form.template_id} disabled={form.template_type === 'manual'} onChange={(e) => setForm({ ...form, template_id: e.target.value })}>
              <option value="">Ikuti gaya default</option>
              {matchingTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          {form.template_type === 'manual' && (
            <Field label="Pesan kustom">
              <textarea className="input textarea" rows={3} value={form.custom_message} onChange={(e) => setForm({ ...form, custom_message: e.target.value })} placeholder="Tulis pesan..." />
            </Field>
          )}
        </div>

        <div className="form-grid g-3">
          <Field label="Filter status order">
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Filter pembayaran">
            <select className="input" value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value })}>
              <option value="">Semua</option>
              <option value="belum_lunas">Belum lunas</option>
              <option value="dp">DP</option>
              <option value="lunas">Lunas</option>
            </select>
          </Field>
          <Field label="Jadwal kirim (opsional)" hint="Kosongkan untuk kirim langsung">
            <input className="input" type="datetime-local" value={form.scheduled_at} onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} />
          </Field>
        </div>

        <div className="wa-bulk-targets">
          <label className="wa-check-row"><input type="checkbox" checked={form.overdue} onChange={(e) => setForm({ ...form, overdue: e.target.checked })} /><span>Hanya order lewat deadline</span></label>
          <label className="wa-check-row"><input type="checkbox" checked={form.unpaid} onChange={(e) => setForm({ ...form, unpaid: e.target.checked })} /><span>Hanya order belum lunas</span></label>
          <label className="wa-check-row"><input type="checkbox" checked={form.ready_pickup} onChange={(e) => setForm({ ...form, ready_pickup: e.target.checked })} /><span>Hanya order siap diambil</span></label>
        </div>

        <div className="row-gap">
          <Button icon={<Send size={15} />} loading={sending} onClick={sendBulk}>Kirim / Jadwalkan Massal</Button>
          <label className="wa-check-row"><input type="checkbox" checked={form.deliver} onChange={(e) => setForm({ ...form, deliver: e.target.checked })} /><span>Kirim otomatis bila sesi WA terhubung</span></label>
        </div>
        {result && (
          <div className="alert alert-teal">
            <MessageCircle size={17} />
            <span>
              Batch <b>{result.batch_id}</b>: {result.total} pesan {result.scheduled_at ? `dijadwalkan ${result.scheduled_at}` : 'dibuat'}.
              {result.skipped?.length ? ` ${result.skipped.length} dilewati (${result.skipped.map((s) => `${s.id}: ${s.reason}`).join(', ')}).` : ''}
            </span>
          </div>
        )}
      </section>

      <section className="card stack">
        <div className="card-head">
          <div>
            <h3><Settings2 size={17} /> Balasan Otomatis</h3>
            <p>Saat pelanggan mengirim pesan masuk, sistem membalas otomatis memakai pesan atau template ini (bila diaktifkan).</p>
          </div>
          <Badge tone={auto.enabled ? 'green' : 'gray'} dot>{auto.enabled ? 'Aktif' : 'Nonaktif'}</Badge>
        </div>
        <div className="form-grid g-3">
          <label className="wa-check-row"><input type="checkbox" checked={auto.enabled} onChange={(e) => setAuto({ ...auto, enabled: e.target.checked })} /><span>Aktifkan balasan otomatis</span></label>
          <Field label="Gaya template (bila memilih template)">
            <select className="input" value={auto.style} onChange={(e) => setAuto({ ...auto, style: e.target.value })}>
              <option value="formal">Formal</option>
              <option value="santai">Santai</option>
            </select>
          </Field>
          <Field label="Template pesan (opsional)">
            <select className="input" value={auto.template_id} onChange={(e) => setAuto({ ...auto, template_id: e.target.value })}>
              <option value="">Pakai pesan teks di bawah</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Pesan balasan otomatis" hint="Variabel: {nama}, {perusahaan}, {tanda_tangan}. Diabaikan bila template dipilih.">
          <textarea className="input textarea" rows={3} value={auto.message} onChange={(e) => setAuto({ ...auto, message: e.target.value })} />
        </Field>
        <div><Button icon={<Send size={14} />} loading={savingAuto} onClick={saveAuto}>Simpan Balasan Otomatis</Button></div>
      </section>

      <section className="card stack">
        <div className="card-head">
          <div>
            <h3><BarChart3 size={17} /> Laporan Pengiriman WhatsApp</h3>
            <p>Ringkasan status terkirim/pending/gagal berdasarkan template, sumber pesan, dan tanggal.</p>
          </div>
          <div className="row-gap">
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Dari tanggal" />
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Sampai tanggal" />
            <Button size="sm" variant="secondary" onClick={() => { setLoadingReport(true); void loadReport(); }}>Terapkan</Button>
          </div>
        </div>

        {loadingReport || !report ? <p className="muted small">Memuat laporan...</p> : (
          <>
            <div className="wa-delivery-grid">
              <div className="month-cell tone-indigo"><span>Total pesan</span><strong>{report.summary.total}</strong><small>periode terpilih</small></div>
              <div className="month-cell tone-green"><span>Terkirim</span><strong>{report.summary.sent}</strong><small>{report.summary.success_rate}% sukses</small></div>
              <div className="month-cell tone-amber"><span>Pending</span><strong>{report.summary.pending}</strong><small>{report.summary.scheduled} terjadwal</small></div>
              <div className="month-cell tone-red"><span>Gagal</span><strong>{report.summary.failed}</strong><small>perlu kirim ulang</small></div>
            </div>

            <div className="cc-grid">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Template</th><th>Total</th><th>Terkirim</th><th>Pending</th><th>Gagal</th></tr></thead>
                  <tbody>
                    {report.by_template.map((row) => (
                      <tr key={row.template}>
                        <td>{TEMPLATE_LABEL[row.template] || row.template}</td>
                        <td>{row.total}</td><td>{row.sent}</td><td>{row.pending}</td><td>{row.failed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Sumber</th><th>Total</th><th>Terkirim</th><th>Pending</th><th>Gagal</th></tr></thead>
                  <tbody>
                    {report.by_source.map((row) => (
                      <tr key={row.source}>
                        <td>{SOURCE_LABEL[row.source] || row.source}</td>
                        <td>{row.total}</td><td>{row.sent}</td><td>{row.pending}</td><td>{row.failed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {report.failures.length > 0 && (
              <div>
                <strong>Pesan gagal terbaru</strong>
                <div className="cc-list" style={{ marginTop: 6 }}>
                  {report.failures.map((f) => (
                    <div key={f.id} className="cc-item" style={{ cursor: 'default' }}>
                      <span><b>{f.customer_name || f.phone}</b> • {TEMPLATE_LABEL[f.template] || f.template}{f.no_nota ? ` • ${f.no_nota}` : ''} — {f.error_message || 'gagal'}</span>
                      <span className="muted small">{fmtDateTime(f.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
