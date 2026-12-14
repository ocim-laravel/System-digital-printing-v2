import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WA_TEMPLATES, WA_TEMPLATE_TYPES, WA_TEMPLATE_STYLES, defaultTemplateFor,
} from '../server/wa-template-defaults.js';
import {
  normalizeStyle, appUrlOf, appUrlWarning, buildTemplateVars, renderTemplateBody,
} from '../server/wa-templates.js';

describe('template WhatsApp bawaan', () => {
  it('menyediakan 2 gaya untuk setiap tipe (9 tipe × 2 = 18)', () => {
    expect(WA_TEMPLATE_TYPES).toHaveLength(9);
    expect(WA_TEMPLATE_STYLES.map((s) => s.key)).toEqual(['formal', 'santai']);
    expect(DEFAULT_WA_TEMPLATES).toHaveLength(18);
    for (const type of WA_TEMPLATE_TYPES) {
      expect(DEFAULT_WA_TEMPLATES.some((t) => t.template_type === type.key && t.style === 'formal')).toBe(true);
      expect(DEFAULT_WA_TEMPLATES.some((t) => t.template_type === type.key && t.style === 'santai')).toBe(true);
    }
  });

  it('template formal memakai sapaan resmi, santai memakai sapaan akrab', () => {
    const formal = defaultTemplateFor('nota', 'formal');
    const santai = defaultTemplateFor('nota', 'santai');
    expect(formal.body).toContain('Yth. Bapak/Ibu {nama}');
    expect(santai.body).toContain('Halo Kak {nama}');
    expect(formal.body).not.toBe(santai.body);
  });

  it('template bawaan tidak memuat nama toko hardcode atau localhost', () => {
    for (const tpl of DEFAULT_WA_TEMPLATES) {
      expect(tpl.body).not.toMatch(/Reffo Digital Printing/);
      expect(tpl.body).not.toMatch(/localhost|127\.0\.0\.1/i);
      expect(tpl.body).toMatch(/\{(perusahaan|tanda_tangan)\}/);
    }
  });

  it('defaultTemplateFor fallback ke formal untuk gaya tak dikenal', () => {
    expect(defaultTemplateFor('nota', 'lainnya').style).toBe('formal');
    expect(defaultTemplateFor('tidak_ada', 'formal')).toBeNull();
  });
});

describe('normalizeStyle', () => {
  it('hanya formal / santai, default formal', () => {
    expect(normalizeStyle('santai')).toBe('santai');
    expect(normalizeStyle('SANTAI')).toBe('santai');
    expect(normalizeStyle('formal')).toBe('formal');
    expect(normalizeStyle('')).toBe('formal');
    expect(normalizeStyle(null)).toBe('formal');
  });
});

describe('appUrlOf & appUrlWarning', () => {
  it('mengambil URL dari settings lalu APP_URL, tanpa garis miring akhir', () => {
    expect(appUrlOf({ app_url: 'https://app.toko.id///' })).toBe('https://app.toko.id');
    expect(appUrlOf({})).toMatch(/^http/);
  });

  it('memberi peringatan untuk localhost/127.0.0.1', () => {
    expect(appUrlWarning({ app_url: 'http://localhost:3000' })).toMatch(/masih lokal/);
    expect(appUrlWarning({ app_url: 'http://127.0.0.1:3000' })).toMatch(/masih lokal/);
  });

  it('tidak memberi peringatan untuk alamat asli', () => {
    expect(appUrlWarning({ app_url: 'https://cetak.tokoanda.id' })).toBe('');
    expect(appUrlWarning({ app_url: 'http://192.168.1.20:3000' })).toBe('');
  });
});

describe('buildTemplateVars & renderTemplateBody', () => {
  const settings = {
    app_url: 'https://cetak.tokoanda.id',
    company_name: 'Toko Cetak Anda',
    company_address: 'Jl. Melati 1',
    company_phone: '08123',
    wa_signature: 'Salam hangat',
  };
  const order = {
    id: 9, no_nota: 'INV-001', total: 150000, paid: 50000, due_date: '2026-12-20',
    customer_token: 'tok-abc', approval_token: 'acc-xyz', customer_name: 'Budi',
  };

  it('menghasilkan link berdasarkan app_url settings (bukan localhost)', () => {
    const vars = buildTemplateVars({ order, customer: { name: 'Budi', access_token: 'tok-abc' }, settings });
    expect(vars['{link_nota}']).toBe('https://cetak.tokoanda.id/self/c/tok-abc');
    expect(vars['{link_acc}']).toBe('https://cetak.tokoanda.id/acc/acc-xyz');
    expect(vars['{link_pdf}']).toBe('https://cetak.tokoanda.id/api/public/orders/9/nota.pdf?token=tok-abc');
    expect(vars['{sisa}']).toContain('100.000');
    expect(vars['{perusahaan}']).toBe('Toko Cetak Anda');
  });

  it('mengganti semua variabel dan membersihkan placeholder tak dikenal', () => {
    const vars = buildTemplateVars({ order, customer: { name: 'Budi', access_token: 'tok-abc' }, settings });
    const out = renderTemplateBody(
      'Yth. {nama} dari {perusahaan}\nNota {no_nota}: {total}, sisa {sisa}\nLink: {link_nota}\n{ VariabelAneh }',
      vars,
    );
    expect(out).toContain('Yth. Budi dari Toko Cetak Anda');
    expect(out).toContain('INV-001');
    expect(out).toContain('https://cetak.tokoanda.id/self/c/tok-abc');
    expect(out).not.toMatch(/\{[^}]+\}/);
  });

  it('menambahkan tanda tangan otomatis bila template tidak memuat {tanda_tangan}', () => {
    const vars = buildTemplateVars({ order, customer: { name: 'Budi', access_token: 'tok-abc' }, settings });
    const out = renderTemplateBody('Halo {nama}', vars);
    expect(out).toBe('Halo Budi\n\nSalam hangat\nToko Cetak Anda');
  });

  it('tidak menggandakan tanda tangan bila {tanda_tangan} sudah ada', () => {
    const vars = buildTemplateVars({ order, customer: { name: 'Budi', access_token: 'tok-abc' }, settings });
    const out = renderTemplateBody('Halo {nama}\n\n{tanda_tangan}', vars);
    expect((out.match(/Salam hangat/g) || [])).toHaveLength(1);
  });
});
