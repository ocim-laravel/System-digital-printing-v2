import { describe, it, expect } from 'vitest';
import {
  inferMaterialType, sanitizeForRole, sanitizePublicOrder, normalizePhone, appUrl,
} from '../server/helpers.js';

const orderFixture = {
  id: 1,
  no_nota: 'INV-TEST-001',
  status: 'antrean_cetak',
  payment_status: 'dp',
  design_status: 'disetujui',
  subtotal: 100000,
  discount: 0,
  tax_percent: 0,
  tax_amount: 0,
  total: 100000,
  paid: 25000,
  remaining: 75000,
  customer_phone: '08123',
  customer_email: 'a@b.c',
  approval_token: 'acc-x',
  nota_token: 'nt-x',
  verify_token: 'ver-x',
  notes: 'catatan',
  design_brief: 'brief',
  revisions: [{ id: 1, note: 'revisi' }],
  attachments: [{ id: 1 }],
  payments: [{ id: 1, amount: 25000, status: 'aktif' }],
  qrcodes: { self: 'data:image/png;base64,x' },
  links: { self: 'http://x' },
  can_download_nota: false,
  items: [{ id: 1, name: 'Spanduk', qty: 1, unit_price: 100000, finishing_cost: 0, subtotal: 100000, status: 'antrean_cetak' }],
  timeline: [
    { id: 1, stage: 'order', title: 'Order dibuat' },
    { id: 2, stage: 'cetak', title: 'Diterima operator' },
    { id: 3, stage: 'finishing', title: 'Packing' },
  ],
};

describe('inferMaterialType', () => {
  it('mengenali One Way Vision', () => expect(inferMaterialType('One Way Vision 100gr')).toBe('One Way Vision'));
  it('mengenali Sticker', () => expect(inferMaterialType('Sticker Vinyl')).toBe('Sticker Vinyl'));
  it('mengenali Stiker (ejaan Indonesia)', () => expect(inferMaterialType('Stiker Chimera')).toBe('Sticker Vinyl'));
  it('mengenali Albatros', () => expect(inferMaterialType('Albatros 150')).toBe('Albatros'));
  it('mengenali Backdrop', () => expect(inferMaterialType('Backdrop Indoor')).toBe('Backdrop'));
  it('mengenali Flexi/Spanduk', () => expect(inferMaterialType('Flexi Banner 280gr')).toBe('Flexi Banner'));
  it('memberi fallback Lainnya', () => expect(inferMaterialType('Kartu Nama')).toBe('Lainnya'));
  it('aman untuk nilai kosong', () => expect(inferMaterialType()).toBe('Lainnya'));
});

describe('normalizePhone', () => {
  it('mengubah 08xx menjadi 62xx', () => expect(normalizePhone('0812-3456-7890')).toBe('6281234567890'));
  it('mempertahankan +62', () => expect(normalizePhone('+62 812 3456 7890')).toBe('6281234567890'));
  it('mengembalikan string kosong untuk input kosong', () => expect(normalizePhone('')).toBe(''));
});

describe('appUrl', () => {
  it('menghapus garis miring di akhir', () => expect(appUrl({ app_url: 'http://localhost:3000///' })).toBe('http://localhost:3000'));
  it('memakai default saat kosong', () => expect(appUrl({})).toContain('http://localhost:3000'));
});

describe('sanitizeForRole', () => {
  it('admin melihat data keuangan', () => {
    const clean = sanitizeForRole(orderFixture, 'admin');
    expect(clean.total).toBe(100000);
    expect(clean.items[0].unit_price).toBe(100000);
  });

  it('desainer tidak melihat data keuangan', () => {
    const clean = sanitizeForRole(orderFixture, 'desainer');
    expect(clean.total).toBeUndefined();
    expect(clean.paid).toBeUndefined();
    expect(clean.items[0].unit_price).toBeUndefined();
    expect(clean.payments).toBeUndefined();
  });

  it('menyembunyikan token & QR untuk selain admin/owner', () => {
    const clean = sanitizeForRole(orderFixture, 'desainer');
    expect(clean.nota_token).toBeUndefined();
    expect(clean.verify_token).toBeUndefined();
    expect(clean.qrcodes).toBeUndefined();
  });

  it('operator hanya melihat timeline cetak', () => {
    const clean = sanitizeForRole(orderFixture, 'operator_cetak');
    expect(clean.timeline).toHaveLength(1);
    expect(clean.timeline[0].stage).toBe('cetak');
    expect(clean.revisions).toBeUndefined();
  });

  it('finishing hanya melihat timeline finishing', () => {
    const clean = sanitizeForRole(orderFixture, 'finishing');
    expect(clean.timeline).toHaveLength(1);
    expect(clean.timeline[0].stage).toBe('finishing');
    expect(clean.attachments).toBeUndefined();
  });

  it('menghapus kontak pelanggan untuk divisi produksi', () => {
    const clean = sanitizeForRole(orderFixture, 'finishing');
    expect(clean.customer_phone).toBeUndefined();
    expect(clean.customer_email).toBeUndefined();
  });
});

describe('sanitizePublicOrder', () => {
  it('memuat data yang dibutuhkan portal pelanggan', () => {
    const clean = sanitizePublicOrder(orderFixture);
    expect(clean.no_nota).toBe('INV-TEST-001');
    expect(clean.items).toHaveLength(1);
    expect(clean.payments).toHaveLength(1);
  });

  it('tidak memuat data internal', () => {
    const clean = sanitizePublicOrder(orderFixture);
    expect(clean.design_brief).toBe('brief');
    expect(clean.attachments).toBeUndefined();
    expect(clean.print_groups).toBeUndefined();
  });
});
