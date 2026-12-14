import { AlertCircle, BellRing, CalendarClock, CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react';
import { Badge, Button, Empty, Field } from '../../components/ui';
import type { DueReminderCandidate, DueReminderSettings, WaMessage } from '../../lib/types';
import { fmtDate, relativeTime, rp } from '../../lib/format';
import { TEMPLATE_VARS } from './shared';

export interface AutomationTabProps {
  settings: DueReminderSettings;
  onChange: (next: DueReminderSettings) => void;
  candidates: DueReminderCandidate[];
  busy: string;
  saving: boolean;
  running: boolean;
  preview?: WaMessage | null;
  onSave: () => void;
  onRun: () => void;
  onOpenOrder: (orderId: number) => void;
  onInsertVar: (token: string) => void;
  waActive: boolean;
  eligibleCount: number;
}

export default function AutomationTab({
  settings, onChange, candidates, busy, saving, running, preview, onSave, onRun, onOpenOrder, onInsertVar, waActive, eligibleCount,
}: AutomationTabProps) {
  const dueSettings = settings;
  const setDueSettings = onChange;
  const dueCandidates = candidates;
  const runDueNow = onRun;
  const saveDueSettings = onSave;
  const setViewMsg = (_message: WaMessage) => {};
  const navigate = (path: string) => {
    const match = /\/orders\/(\d+)/.exec(path);
    if (match) onOpenOrder(Number(match[1]));
  };
  return (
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
      
                    <Field label="Template pesan jatuh tempo" hint="Kosongkan untuk memakai template bawaan sesuai Gaya Default (Formal/Santai) di tab Template Pesan. Isi di sini untuk menimpa dengan teks kustom.">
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
                          <button key={token} type="button" className="wa-var-chip" onClick={() => onInsertVar(token)}>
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
                        Kirim Pengingat Sekarang ({eligibleCount})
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
  );
}
