import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Eye, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import type { WaTemplate, WaTemplateMeta } from '../../lib/types';
import { Badge, Button, Empty, Field, Modal, PageLoader } from '../../components/ui';
import { TEMPLATE_VARS } from './shared';

const STYLE_OPTIONS: Array<{ key: 'formal' | 'santai'; label: string; hint: string }> = [
  { key: 'formal', label: 'Formal', hint: 'Sapaan "Yth. Bapak/Ibu", bahasa resmi' },
  { key: 'santai', label: 'Santai', hint: 'Sapaan "Halo Kak", bahasa akrab' },
];

interface Draft {
  id: number | null;
  template_type: string;
  style: 'formal' | 'santai';
  name: string;
  body: string;
  is_active: number;
  is_system: number;
}

export default function TemplatesTab() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [meta, setMeta] = useState<WaTemplateMeta | null>(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [styleFilter, setStyleFilter] = useState<'all' | 'formal' | 'santai'>('all');
  const [busy, setBusy] = useState('');
  const [defaultStyle, setDefaultStyle] = useState<'formal' | 'santai'>('formal');

  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ templates: WaTemplate[] } & WaTemplateMeta>('/api/wa/templates?include_inactive=1');
      setTemplates(res.templates || []);
      setMeta({
        types: res.types || [],
        styles: res.styles || [],
        default_style: res.default_style,
        app_url: res.app_url,
        app_url_warning: res.app_url_warning,
        company_name: res.company_name,
        wa_signature: res.wa_signature,
      });
      setDefaultStyle(res.default_style === 'santai' ? 'santai' : 'formal');
    } catch (error) {
      toast.error('Gagal memuat template WhatsApp', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const typeLabel = useMemo(() => {
    const map: Record<string, string> = {};
    for (const type of meta?.types || []) map[type.key] = type.label;
    return map;
  }, [meta]);

  const filtered = useMemo(() => templates.filter((tpl) => (
    (typeFilter === 'all' || tpl.template_type === typeFilter)
    && (styleFilter === 'all' || tpl.style === styleFilter)
  )), [templates, typeFilter, styleFilter]);

  const saveDefaultStyle = async () => {
    setBusy('default');
    try {
      const res = await api<WaTemplateMeta>('/api/wa/template-settings', {
        method: 'PUT',
        body: JSON.stringify({ default_style: defaultStyle }),
      });
      setMeta((prev) => (prev ? { ...prev, ...res } : prev));
      toast.success('Gaya default template disimpan', `Gaya aktif: ${defaultStyle === 'santai' ? 'Santai' : 'Formal'}`);
    } catch (error) {
      toast.error('Gagal menyimpan gaya default', (error as Error).message);
    } finally { setBusy(''); }
  };

  const openCreate = () => {
    setPreview('');
    setDraft({
      id: null,
      template_type: meta?.types?.[0]?.key || 'nota',
      style: defaultStyle,
      name: '',
      body: 'Halo {nama},\n\n\n\n{tanda_tangan}',
      is_active: 1,
      is_system: 0,
    });
    setEditorOpen(true);
  };

  const openEdit = (tpl: WaTemplate) => {
    setPreview('');
    setDraft({
      id: tpl.id > 0 ? tpl.id : null,
      template_type: tpl.template_type,
      style: tpl.style === 'santai' ? 'santai' : 'formal',
      name: tpl.name,
      body: tpl.body,
      is_active: Number(tpl.is_active) ? 1 : 0,
      is_system: Number(tpl.is_system) ? 1 : 0,
    });
    setEditorOpen(true);
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.warning('Nama template wajib diisi');
    if (draft.body.trim().length < 10) return toast.warning('Isi template minimal 10 karakter');
    setBusy('save');
    try {
      if (draft.id) {
        await api(`/api/wa/templates/${draft.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            template_type: draft.template_type,
            style: draft.style,
            name: draft.name,
            body: draft.body,
            is_active: draft.is_active,
          }),
        });
        toast.success('Template diperbarui');
      } else {
        await api('/api/wa/templates', {
          method: 'POST',
          body: JSON.stringify({
            template_type: draft.template_type,
            style: draft.style,
            name: draft.name,
            body: draft.body,
          }),
        });
        toast.success('Template baru ditambahkan');
      }
      setEditorOpen(false);
      setDraft(null);
      await load();
    } catch (error) {
      toast.error('Gagal menyimpan template', (error as Error).message);
    } finally { setBusy(''); }
  };

  const removeTemplate = async (tpl: WaTemplate) => {
    if (!tpl.id || tpl.id < 0) return;
    if (!window.confirm(`Hapus template "${tpl.name}"?`)) return;
    setBusy(`del-${tpl.id}`);
    try {
      await api(`/api/wa/templates/${tpl.id}`, { method: 'DELETE' });
      toast.success('Template dihapus');
      await load();
    } catch (error) {
      toast.error('Gagal menghapus template', (error as Error).message);
    } finally { setBusy(''); }
  };

  const runPreview = async () => {
    if (!draft) return;
    if (!draft.body.trim()) return toast.warning('Isi template masih kosong');
    setBusy('preview');
    try {
      const res = await api<{ preview: string }>('/api/wa/templates/preview', {
        method: 'POST',
        body: JSON.stringify({ body: draft.body }),
      });
      setPreview(res.preview);
      setPreviewOpen(true);
    } catch (error) {
      toast.error('Gagal membuat pratinjau', (error as Error).message);
    } finally { setBusy(''); }
  };

  const appendVar = (token: string) => {
    if (!draft) return;
    setDraft({ ...draft, body: `${draft.body}${draft.body && !/\s$/.test(draft.body) ? '' : ''}${token}` });
  };

  if (loading) return <PageLoader />;

  return (
    <div className="stack-lg">
      {meta?.app_url_warning && (
        <div className="alert alert-amber">
          <AlertTriangle size={17} />
          <p>{meta.app_url_warning} URL saat ini: <b>{meta.app_url}</b></p>
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Gaya Bahasa Default</h3>
            <p>Admin dapat memilih gaya bahasa template yang dipakai saat mengirim WhatsApp. Gaya juga bisa diganti per pesan saat mengirim.</p>
          </div>
          <Badge tone={defaultStyle === 'formal' ? 'blue' : 'green'}>
            Aktif: {defaultStyle === 'formal' ? 'Formal' : 'Santai'}
          </Badge>
        </div>
        <div className="form-grid g-2">
          {STYLE_OPTIONS.map((option) => (
            <label key={option.key} className={`wa-check-row`} style={{ cursor: 'pointer' }}>
              <input
                type="radio"
                name="wa-default-style"
                checked={defaultStyle === option.key}
                onChange={() => setDefaultStyle(option.key)}
              />
              <span>
                <b>{option.label}</b>
                <span className="cell-sub" style={{ display: 'block' }}>{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="bulk-actions" style={{ marginTop: 12 }}>
          <Button icon={<Save size={15} />} loading={busy === 'default'} onClick={saveDefaultStyle}>Simpan Gaya Default</Button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Template Pesan WhatsApp</h3>
            <p>Kelola template per tipe pesan dan gaya bahasa. Tersedia 2 gaya bawaan (Formal &amp; Santai) serta template kustom.</p>
          </div>
          <Button icon={<Plus size={15} />} onClick={openCreate}>Template Baru</Button>
        </div>

        <div className="form-grid g-2" style={{ marginBottom: 12 }}>
          <Field label="Filter tipe pesan">
            <select className="input" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">Semua tipe</option>
              {(meta?.types || []).map((type) => (
                <option key={type.key} value={type.key}>{type.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Filter gaya">
            <select className="input" value={styleFilter} onChange={(e) => setStyleFilter(e.target.value as 'all' | 'formal' | 'santai')}>
              <option value="all">Semua gaya</option>
              <option value="formal">Formal</option>
              <option value="santai">Santai</option>
            </select>
          </Field>
        </div>

        {filtered.length === 0 ? (
          <Empty title="Belum ada template" message="Tambahkan template baru atau ubah filter." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tipe</th>
                  <th>Gaya</th>
                  <th>Nama Template</th>
                  <th>Status</th>
                  <th>Sumber</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((tpl) => (
                  <tr key={`${tpl.id}-${tpl.template_type}-${tpl.style}`}>
                    <td>{typeLabel[tpl.template_type] || tpl.template_type}</td>
                    <td><Badge tone={tpl.style === 'formal' ? 'blue' : 'green'}>{tpl.style === 'formal' ? 'Formal' : 'Santai'}</Badge></td>
                    <td>
                      <b>{tpl.name}</b>
                      <div className="cell-sub" style={{ maxWidth: 420, whiteSpace: 'pre-wrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {tpl.body.split('\n').slice(0, 2).join(' ').slice(0, 110)}…
                      </div>
                    </td>
                    <td><Badge tone={Number(tpl.is_active) ? 'green' : 'gray'} dot>{Number(tpl.is_active) ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td>{Number(tpl.is_system) ? 'Bawaan' : 'Kustom'}</td>
                    <td className="row-action">
                      <Button size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={() => openEdit(tpl)}>Ubah</Button>
                      {!Number(tpl.is_system) && tpl.id > 0 && (
                        <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} loading={busy === `del-${tpl.id}`} onClick={() => removeTemplate(tpl)}>Hapus</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={editorOpen}
        onClose={() => { setEditorOpen(false); setDraft(null); }}
        title={draft?.id ? 'Ubah Template WhatsApp' : 'Template WhatsApp Baru'}
        subtitle={draft?.id ? 'Perubahan berlaku untuk pengiriman berikutnya.' : 'Buat template kustom untuk tipe pesan tertentu.'}
        size="lg"
        footer={<>
          <Button variant="secondary" onClick={() => { setEditorOpen(false); setDraft(null); }}>Batal</Button>
          <Button variant="soft" icon={<Eye size={15} />} loading={busy === 'preview'} onClick={runPreview}>Pratinjau</Button>
          <Button icon={<Save size={15} />} loading={busy === 'save'} onClick={saveDraft}>Simpan Template</Button>
        </>}
      >
        {draft && (
          <div className="stack">
            <div className="form-grid g-2">
              <Field label="Tipe pesan" required>
                <select
                  className="input"
                  value={draft.template_type}
                  onChange={(e) => setDraft({ ...draft, template_type: e.target.value })}
                >
                  {(meta?.types || []).map((type) => (
                    <option key={type.key} value={type.key}>{type.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Gaya bahasa" required>
                <select
                  className="input"
                  value={draft.style}
                  onChange={(e) => setDraft({ ...draft, style: e.target.value as 'formal' | 'santai' })}
                >
                  <option value="formal">Formal</option>
                  <option value="santai">Santai</option>
                </select>
              </Field>
            </div>
            <Field label="Nama template" required hint="Contoh: Nota baru — Formal (versi toko)">
              <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nama template" />
            </Field>
            <Field label="Isi pesan" required hint="Gunakan variabel di bawah. Tanda tangan otomatis ditambahkan bila {tanda_tangan} tidak ditulis.">
              <textarea
                className="input textarea"
                rows={12}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </Field>
            <div className="wa-quick-replies">
              <span className="wa-quick-label">Sisipkan variabel:</span>
              {TEMPLATE_VARS.map((token) => (
                <button key={token} type="button" className="wa-quick-chip" onClick={() => appendVar(token)}>
                  {token}
                </button>
              ))}
            </div>
            {draft.id && (
              <label className="wa-check-row">
                <input
                  type="checkbox"
                  checked={Boolean(draft.is_active)}
                  onChange={(e) => setDraft({ ...draft, is_active: e.target.checked ? 1 : 0 })}
                />
                <span>Template aktif (dapat dipilih saat mengirim)</span>
              </label>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Pratinjau pesan"
        subtitle="Contoh data pelanggan dan URL aplikasi dari Pengaturan."
        size="md"
        footer={<Button onClick={() => setPreviewOpen(false)}>Tutup</Button>}
      >
        <pre className="wa-template-preview">{preview}</pre>
      </Modal>
    </div>
  );
}
