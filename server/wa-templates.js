import { query, one } from './db.js';
import {
  DEFAULT_WA_TEMPLATES, WA_TEMPLATE_TYPES, WA_TEMPLATE_STYLES,
  defaultTemplateFor, STYLE_LABEL, TYPE_LABEL,
} from './wa-template-defaults.js';

export { WA_TEMPLATE_TYPES, WA_TEMPLATE_STYLES };
export { defaultTemplateFor };

export function normalizeStyle(value) {
  return String(value || '').toLowerCase() === 'santai' ? 'santai' : 'formal';
}

export function appUrlOf(settings = {}) {
  const raw = String(settings.app_url || process.env.APP_URL || 'http://localhost:3000').trim();
  return raw.replace(/\/+$/, '');
}

// Peringatan bila URL aplikasi masih lokal (link WA tidak bisa dibuka pelanggan).
export function appUrlWarning(settings = {}) {
  const url = appUrlOf(settings);
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
      return 'URL aplikasi di Pengaturan Super Admin masih lokal (' + url + '). Ubah ke alamat asli agar tautan WhatsApp dapat dibuka pelanggan.';
    }
  } catch {
    return 'URL aplikasi di Pengaturan Super Admin belum valid.';
  }
  return '';
}

export function buildTemplateVars({ order, customer, settings = {}, extra = {} }) {
  const base = appUrlOf(settings);
  const company = settings.company_name || 'Reffo Digital Printing';
  const nama = customer?.name || order?.customer_name || 'Pelanggan';
  const token = customer?.access_token || order?.customer_token || '';
  const links = {
    self: `${base}/self/c/${token}`,
    approval: `${base}/acc/${order?.approval_token || ''}`,
    pdf: `${base}/api/public/orders/${order?.id}/nota.pdf?token=${token}`,
  };
  const sisa = Math.max(0, Number(order?.total || 0) - Number(order?.paid || 0));
  const signature = settings.wa_signature
    ? `${settings.wa_signature}\n${company}`
    : company;
  const fmtMoney = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
  return {
    '{nama}': nama,
    '{no_nota}': order?.no_nota || '-',
    '{total}': fmtMoney(order?.total),
    '{dibayar}': fmtMoney(order?.paid),
    '{sisa}': fmtMoney(sisa),
    '{jatuh_tempo}': String(order?.due_date || '-').slice(0, 10),
    '{perusahaan}': company,
    '{alamat}': settings.company_address || '-',
    '{telepon}': settings.company_phone || '-',
    '{link}': links.self,
    '{link_nota}': links.self,
    '{link_acc}': links.approval,
    '{link_pdf}': links.pdf,
    '{tanda_tangan}': signature,
    ...extra,
  };
}

export function renderTemplateBody(body, vars) {
  let out = String(body || '');
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(key).join(String(value ?? ''));
  }
  // Variabel tak dikenal yang masih tersisa dibersihkan agar tidak tampil mentah.
  out = out.replace(/\{[^{}\n]{1,40}\}/g, '');
  // Rapikan baris kosong berlebih.
  out = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // Tanda tangan otomatis bila template tidak memuat placeholder {tanda_tangan}.
  if (!/tanda_tangan/.test(String(body || '')) && vars['{tanda_tangan}']) {
    out = `${out}\n\n${vars['{tanda_tangan}']}`;
  }
  return out;
}

export async function listTemplates({ type = null, includeInactive = false } = {}) {
  let rows = [];
  try {
    const params = [];
    const where = [];
    if (type) { where.push('template_type = ?'); params.push(type); }
    if (!includeInactive) where.push('is_active = 1');
    rows = await query(
      `SELECT id, template_type, style, name, body, is_active, is_system, created_by, updated_by, created_at, updated_at
       FROM wa_templates ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY template_type, style, is_system DESC, name`,
      params,
    );
  } catch {
    rows = [];
  }
  if (rows.length) return rows;
  // Fallback: template bawaan (mis. mode mock / tabel belum terisi).
  return DEFAULT_WA_TEMPLATES
    .filter((t) => !type || t.template_type === type)
    .map((t, index) => ({ id: -(index + 1), ...t, is_active: 1, created_by: null, updated_by: null, created_at: null, updated_at: null }));
}

export async function findTemplateFor({ templateType, style = 'formal', templateId = null } = {}) {
  if (templateId) {
    try {
      const row = await one('SELECT * FROM wa_templates WHERE id=? AND is_active=1', [Number(templateId)]);
      if (row) return row;
    } catch { /* lanjut ke pencarian gaya */ }
  }
  const wanted = normalizeStyle(style);
  try {
    const row = await one(
      'SELECT * FROM wa_templates WHERE template_type=? AND style=? AND is_active=1 ORDER BY is_system DESC, id ASC LIMIT 1',
      [templateType, wanted],
    );
    if (row) return row;
  } catch { /* fallback */ }
  return defaultTemplateFor(templateType, wanted);
}

export function describeType(key) {
  return TYPE_LABEL[key] || key;
}

export function describeStyle(key) {
  return STYLE_LABEL[key] || key;
}
