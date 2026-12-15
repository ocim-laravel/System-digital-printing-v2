import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck, Banknote, CalendarDays, CheckCircle2, Plus, Wallet, XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Payroll, Role, User } from '../lib/types';
import { fmtDateTime, monthLabel, rp, thisMonth } from '../lib/format';
import {
  Avatar, Badge, Button, Empty, Field, Modal, PageHeader, ErrorState, PageLoader,
} from '../components/ui';

interface PayrollData {
  payrolls: Payroll[];
  summary: Array<{ status: string; total: number; nominal: number }>;
}

interface PayrollPreview {
  pay_mode: 'sessions' | 'overtime';
  total_sessions: number;
  total_minutes: number;
  total_hours: number;
  normal_hours: number;
  overtime_minutes: number;
  overtime_hours: number;
  meal_count: number;
  work_amount: number | null;
  overtime_amount: number | null;
  meal_amount: number | null;
  suggested_allowance: number | null;
  missing_settings: string[];
}

const SETTING_LABEL: Record<string, string> = {
  hourly_rate: 'Nominal per jam',
  overtime_rate: 'Nominal lembur per jam',
  meal_allowance: 'Nominal uang makan',
};
const fmtDuration = (minutes: number) => {
  const total = Math.max(0, Math.round(Number(minutes || 0)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}j ${m}m`;
};

const STATUS_META: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'gray' },
  diajukan: { label: 'Menunggu ACC', tone: 'amber' },
  disetujui: { label: 'Disetujui', tone: 'blue' },
  dibayar: { label: 'Dibayar', tone: 'green' },
  ditolak: { label: 'Ditolak', tone: 'red' },
};

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin', owner: 'Owner', admin: 'Admin', desainer: 'Desainer',
  operator_cetak: 'Operator Cetak', finishing: 'Finishing',
};

export default function PayrollPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [period, setPeriod] = useState(thisMonth());
  const [data, setData] = useState<PayrollData>({ payrolls: [], summary: [] });
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ user_id: '', period: thisMonth(), base_salary: '', allowance: '', deduction: '', note: '', submit: true });
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<PayrollPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadPreview = async () => {
    if (!form.user_id) return toast.warning('Karyawan wajib dipilih');
    setPreviewLoading(true);
    try {
      const result = await api<PayrollPreview>(`/api/attendance/payroll-preview?period=${form.period}&user_id=${form.user_id}`);
      setPreview(result);
    } catch (error) {
      toast.error('Gagal menghitung dari absensi', (error as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [payrolls, staff] = await Promise.all([
        api<PayrollData>(`/api/payrolls?period=${period}`),
        api<{ users: User[] }>('/api/users'),
      ]);
      setData(payrolls);
      setUsers(staff.users.filter((u) => u.active && u.role !== 'owner' && u.role !== 'super_admin'));
    } catch (error) {
      setLoadError((error as Error).message);
      toast.error('Gagal memuat payroll', (error as Error).message);
    } finally { setLoading(false); }
  }, [period, toast]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const find = (status: string) => data.summary.find((row) => row.status === status);
    return {
      total: data.payrolls.reduce((sum, p) => sum + Number(p.total), 0),
      paid: Number(find('dibayar')?.nominal || 0),
      pending: Number(find('diajukan')?.nominal || 0),
      approved: Number(find('disetujui')?.nominal || 0),
    };
  }, [data]);

  const openCreate = () => {
    const first = users[0];
    setPreview(null);
    setForm({
      user_id: String(first?.id || ''), period: thisMonth(),
      base_salary: String(first?.base_salary || ''), allowance: '', deduction: '', note: '', submit: true,
    });
    setModal(true);
  };

  const pickUser = (id: string) => {
    const staff = users.find((u) => u.id === Number(id));
    setPreview(null);
    setForm((prev) => ({ ...prev, user_id: id, base_salary: String(staff?.base_salary || '') }));
  };

  const save = async () => {
    if (!form.user_id) return toast.warning('Karyawan wajib dipilih');
    setSaving(true);
    try {
      await api('/api/payrolls', {
        method: 'POST',
        body: JSON.stringify({
          user_id: Number(form.user_id), period: form.period, base_salary: Number(form.base_salary || 0),
          allowance: Number(form.allowance || 0), deduction: Number(form.deduction || 0), note: form.note, submit: form.submit,
        }),
      });
      toast.success(form.submit ? 'Payroll diajukan' : 'Payroll disimpan', 'Data payroll diperbarui.');
      setModal(false);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan payroll', (error as Error).message);
    } finally { setSaving(false); }
  };

  const approve = async (payroll: Payroll, approveValue: boolean) => {
    setBusy(`approve-${payroll.id}`);
    try {
      await api(`/api/payrolls/${payroll.id}/approve`, { method: 'POST', body: JSON.stringify({ approve: approveValue }) });
      toast.success(approveValue ? 'Payroll disetujui' : 'Payroll ditolak', payroll.user_name);
      await load();
    } catch (error) {
      toast.error('Gagal memproses payroll', (error as Error).message);
    } finally { setBusy(''); }
  };

  const pay = async (payroll: Payroll) => {
    setBusy(`pay-${payroll.id}`);
    try {
      await api(`/api/payrolls/${payroll.id}/pay`, { method: 'POST' });
      toast.success('Payroll dibayar', `${payroll.user_name} • ${rp(payroll.total)}`);
      await load();
    } catch (error) {
      toast.error('Gagal membayar payroll', (error as Error).message);
    } finally { setBusy(''); }
  };

  if (loading) return <PageLoader label="Memuat payroll..." />;
  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoading(true); void load(); }} />;

  const isOwner = user?.role === 'owner';
  const isAdmin = ['admin', 'super_admin'].includes(user?.role || '');

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Penggajian"
        title="Payroll Karyawan"
        subtitle="Buat gaji bulanan, ajukan ke owner, lalu catat pembayaran."
        actions={isAdmin ? <Button icon={<Plus size={16} />} onClick={openCreate}>Buat Payroll</Button> : undefined}
      />

      <div className="stat-grid">
        <div className="stat-card stat-teal"><div className="stat-icon"><Wallet size={20} /></div><div className="stat-body"><span className="stat-label">Total periode</span><strong className="stat-value">{rp(stats.total)}</strong><span className="stat-sub">{monthLabel(period)}</span></div></div>
        <div className="stat-card stat-green"><div className="stat-icon"><CheckCircle2 size={20} /></div><div className="stat-body"><span className="stat-label">Sudah dibayar</span><strong className="stat-value">{rp(stats.paid)}</strong><span className="stat-sub">Periode ini</span></div></div>
        <div className="stat-card stat-amber"><div className="stat-icon"><BadgeCheck size={20} /></div><div className="stat-body"><span className="stat-label">Menunggu ACC</span><strong className="stat-value">{rp(stats.pending)}</strong><span className="stat-sub">Diajukan admin</span></div></div>
        <div className="stat-card stat-blue"><div className="stat-icon"><Banknote size={20} /></div><div className="stat-body"><span className="stat-label">Siap dibayar</span><strong className="stat-value">{rp(stats.approved)}</strong><span className="stat-sub">Disetujui owner</span></div></div>
      </div>

      <section className="card">
        <div className="filter-bar">
          <label className="date-field"><CalendarDays size={16} /><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></label>
          <span className="muted">{data.payrolls.length} data payroll</span>
        </div>

        {data.payrolls.length === 0 ? (
          <Empty icon={<Wallet size={30} />} title="Belum ada payroll" message={`Belum ada data gaji untuk ${monthLabel(period)}.`}
            action={isAdmin ? <Button icon={<Plus size={15} />} onClick={openCreate}>Buat Payroll</Button> : undefined} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Karyawan</th><th>Periode</th><th>Gaji pokok</th><th>Tunjangan</th><th>Potongan</th><th>Total</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.payrolls.map((payroll) => {
                  const meta = STATUS_META[payroll.status] || { label: payroll.status, tone: 'gray' };
                  return (
                    <tr key={payroll.id}>
                      <td>
                        <div className="customer-row">
                          <Avatar name={payroll.user_name} size={34} />
                          <div><strong>{payroll.user_name}</strong><span>{ROLE_LABEL[payroll.role || ''] || payroll.role}</span></div>
                        </div>
                      </td>
                      <td>{monthLabel(payroll.period)}</td>
                      <td className="money">{rp(payroll.base_salary)}</td>
                      <td className="money text-green">{rp(payroll.allowance)}</td>
                      <td className="money text-danger">{rp(payroll.deduction)}</td>
                      <td className="money"><strong>{rp(payroll.total)}</strong></td>
                      <td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {payroll.approved_at && <div className="cell-sub">{fmtDateTime(payroll.approved_at)}</div>}
                      </td>
                      <td className="row-action">
                        {isOwner && payroll.status === 'diajukan' && (
                          <>
                            <Button size="sm" variant="soft" loading={busy === `approve-${payroll.id}`} onClick={() => approve(payroll, true)}>Setujui</Button>
                            <button className="icon-btn danger" title="Tolak" onClick={() => approve(payroll, false)}><XCircle size={16} /></button>
                          </>
                        )}
                        {isAdmin && ['disetujui', 'diajukan'].includes(payroll.status) && (
                          <Button size="sm" icon={<Banknote size={14} />} loading={busy === `pay-${payroll.id}`} onClick={() => pay(payroll)}>Bayar</Button>
                        )}
                        {payroll.status === 'dibayar' && <span className="badge badge-green">Selesai</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Buat Payroll"
        subtitle="Gaji pokok otomatis terisi dari data karyawan."
        footer={<><Button variant="secondary" onClick={() => setModal(false)}>Batal</Button><Button loading={saving} onClick={save}>{form.submit ? 'Simpan & Ajukan' : 'Simpan Draft'}</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Karyawan" required>
              <select className="input" value={form.user_id} onChange={(e) => pickUser(e.target.value)}>
                <option value="">— Pilih karyawan —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} • {ROLE_LABEL[u.role] || u.role}</option>)}
              </select>
            </Field>
            <Field label="Periode" required><input className="input" type="month" value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} /></Field>
            <Field label="Gaji pokok"><input className="input" type="number" min="0" value={form.base_salary} onChange={(e) => setForm({ ...form, base_salary: e.target.value })} /></Field>
            <Field label="Tunjangan"><input className="input" type="number" min="0" value={form.allowance} onChange={(e) => setForm({ ...form, allowance: e.target.value, })} /></Field>
            <Field label="Potongan"><input className="input" type="number" min="0" value={form.deduction} onChange={(e) => setForm({ ...form, deduction: e.target.value })} /></Field>
            <Field label="Total"><div className="readonly-total">{rp(Number(form.base_salary || 0) + Number(form.allowance || 0) - Number(form.deduction || 0))}</div></Field>
          </div>
          <div className="row-gap">
            <Button type="button" variant="soft" size="sm" loading={previewLoading} onClick={loadPreview}>Hitung dari Absensi</Button>
            <span className="muted small">Menghitung sesi kerja periode terpilih sesuai pengaturan owner/super admin.</span>
          </div>
          {preview && (
            <div className="alert alert-indigo">
              <Wallet size={17} />
              <div className="stack-tight" style={{ flex: 1 }}>
                <strong>
                  Pratinjau absensi ({preview.pay_mode === 'overtime' ? 'mode lembur' : 'mode jumlah sesi'}):
                  {' '}{preview.total_sessions} sesi • {fmtDuration(preview.total_minutes)} • {preview.meal_count} uang makan
                </strong>
                <span className="small">
                  Lembur {fmtDuration(preview.overtime_minutes)} ({preview.overtime_hours} jam) • Jam normal {preview.normal_hours} jam
                  {preview.overtime_amount !== null ? ` • Nilai lembur ${rp(preview.overtime_amount)}` : ''}
                  {preview.work_amount !== null ? ` • Nilai jam kerja ${rp(preview.work_amount)}` : ''}
                  {preview.meal_amount !== null ? ` • Nilai uang makan ${rp(preview.meal_amount)}` : ''}
                </span>
                {preview.suggested_allowance !== null ? (
                  <div className="row-gap">
                    <span>Saran tunjangan: <b>{rp(preview.suggested_allowance)}</b></span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setForm((prev) => ({ ...prev, allowance: String(preview.suggested_allowance ?? 0) }))}
                    >
                      Pakai Saran
                    </Button>
                  </div>
                ) : (
                  <span className="small">
                    Nominal belum diatur di Pengaturan Absensi &amp; Payroll{preview.missing_settings.length ? ` (${preview.missing_settings.map((k) => SETTING_LABEL[k] || k).join(', ')})` : ''}.
                  </span>
                )}
                {preview.missing_settings.length > 0 && preview.suggested_allowance !== null && (
                  <span className="small">
                    Belum diatur: {preview.missing_settings.map((k) => SETTING_LABEL[k] || k).join(', ')}.
                  </span>
                )}
              </div>
            </div>
          )}
          <Field label="Catatan"><textarea className="input textarea" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Bonus, potongan absensi, dll." /></Field>
          <label className="checkbox-row"><input type="checkbox" checked={form.submit} onChange={(e) => setForm({ ...form, submit: e.target.checked })} /><span>Langsung ajukan ke owner untuk persetujuan</span></label>
        </div>
      </Modal>
    </div>
  );
}
