import { describe, it, expect } from 'vitest';
import { sanitizeForRole } from '../server/helpers.js';
import { stripFinance } from '../server/routes/orders/shared.js';
import { forbiddenFieldsForRole, isManagerRole, sanitizeOrderForRole, PUBLIC_TOKEN_FIELDS, FINANCE_FIELDS } from '../server/role-policy.js';

const baseOrder = () => ({
  id: 1, no_nota: 'INV-001', status: 'desain', design_status: 'proses', priority: 'normal',
  subtotal: 100000, discount: 5000, tax_percent: 0, tax_amount: 0, total: 95000, paid: 25000, remaining: 70000,
  payment_status: 'dp', customer_name: 'Budi', customer_company: 'PT Maju',
  customer_phone: '0812', customer_email: 'a@b.id', customer_address: 'Jl. Contoh', customer_category: 'prioritas',
  customer_token: 'cust-token', approval_token: 'acc-token', nota_token: 'nt-token', verify_token: 'ver-token',
  payments: [{ id: 1, amount: 25000 }], qrcodes: { self: 'x' }, links: { self: 'x', approval: 'y', pdf: 'z' },
  can_download_nota: true, design_brief: 'Brief', revisions: [{ id: 1 }], attachments: [{ id: 1 }],
  timeline: [{ stage: 'desain', title: 'a' }, { stage: 'cetak', title: 'b' }, { stage: 'finishing', title: 'c' }],
  items: [{ id: 1, name: 'Banner', qty: 1, unit_price: 100000, finishing_cost: 5000, subtotal: 100000 }],
});

const FORBIDDEN = [
  'subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status',
  'customer_token', 'approval_token', 'nota_token', 'verify_token', 'payments', 'qrcodes', 'links', 'can_download_nota',
  'customer_phone', 'customer_email', 'customer_address', 'customer_category',
];

describe('sanitizeForRole (Paket T)', () => {
  it('admin/owner/super_admin mendapat data lengkap', () => {
    for (const role of ['admin', 'owner', 'super_admin']) {
      const out = sanitizeForRole(baseOrder(), role);
      expect(out.approval_token).toBe('acc-token');
      expect(out.customer_token).toBe('cust-token');
      expect(out.total).toBe(95000);
      expect(out.items[0].unit_price).toBe(100000);
    }
  });

  it('desainer tidak menerima token publik, kontak, maupun data keuangan', () => {
    const out = sanitizeForRole(baseOrder(), 'desainer');
    for (const field of FORBIDDEN) expect(out[field]).toBeUndefined();
    expect(out.customer_name).toBe('Budi');
    expect(out.customer_company).toBe('PT Maju');
    expect(out.items[0].unit_price).toBeUndefined();
    expect(out.items[0].finishing_cost).toBeUndefined();
    expect(out.items[0].subtotal).toBeUndefined();
    expect(out.design_brief).toBe('Brief');
    expect(out.revisions).toHaveLength(1);
  });

  it('operator cetak tidak menerima revisions/design_brief dan hanya timeline cetak', () => {
    const out = sanitizeForRole(baseOrder(), 'operator_cetak');
    for (const field of FORBIDDEN) expect(out[field]).toBeUndefined();
    expect(out.revisions).toBeUndefined();
    expect(out.design_brief).toBeUndefined();
    expect(out.timeline.map((e) => e.stage)).toEqual(['cetak']);
  });

  it('finishing hanya timeline finishing & tanpa attachments', () => {
    const out = sanitizeForRole(baseOrder(), 'finishing');
    for (const field of FORBIDDEN) expect(out[field]).toBeUndefined();
    expect(out.timeline.map((e) => e.stage)).toEqual(['finishing']);
    expect(out.attachments).toBeUndefined();
  });
});

describe('stripFinance (daftar order non-finance)', () => {
  it('menghapus semua token publik & field keuangan', () => {
    const out = stripFinance(baseOrder());
    for (const field of FORBIDDEN) expect(out[field]).toBeUndefined();
    expect(out.no_nota).toBe('INV-001');
    expect(out.customer_name).toBe('Budi');
  });
});

describe('role-policy terpusat (Paket T3)', () => {
  it('manager roles dikenali & tidak punya field terlarang', () => {
    expect(isManagerRole('admin')).toBe(true);
    expect(isManagerRole('owner')).toBe(true);
    expect(isManagerRole('super_admin')).toBe(true);
    expect(isManagerRole('desainer')).toBe(false);
    expect(forbiddenFieldsForRole('admin')).toEqual([]);
  });

  it('daftar field terlarang mencakup token publik & finance', () => {
    const forbidden = forbiddenFieldsForRole('operator_cetak');
    for (const field of PUBLIC_TOKEN_FIELDS) expect(forbidden).toContain(field);
    for (const field of FINANCE_FIELDS) expect(forbidden).toContain(field);
  });

  it('sanitizeOrderForRole menghapus seluruh field terlarang untuk semua role non-manager', () => {
    for (const role of ['desainer', 'operator_cetak', 'finishing', 'advertising']) {
      const out = sanitizeOrderForRole(baseOrder(), role);
      for (const field of forbiddenFieldsForRole(role)) {
        expect(out[field], `${role}.${field}`).toBeUndefined();
      }
    }
  });
});
