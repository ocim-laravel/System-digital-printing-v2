import { describe, it, expect } from 'vitest';
import { generateReceiptPdfBuffer } from '../server/receipt.js';

const payment = {
  id: 91, order_id: 10, no_nota: 'INV-261215-001', customer_name: 'Budi Santoso', customer_company: 'PT Maju',
  customer_phone: '0812', customer_address: 'Jl. Contoh 1', amount: 150000, method: 'Transfer', date: '2026-12-15',
  note: 'Pelunasan', status: 'aktif', verified: 1, order_total: 300000, order_paid: 300000, cashier_name: 'Admin',
};
const settings = {
  company_name: 'Reffo Digital Printing', company_address: 'Jl. Digital 88', company_phone: '0812', company_email: 'a@b.id',
  company_bank: 'BCA 123', company_tagline: 'Cetak cepat',
};

describe('kwitansi pembayaran PDF (Paket Q)', () => {
  it('menghasilkan buffer PDF valid', async () => {
    const buf = await generateReceiptPdfBuffer(payment, settings);
    expect(buf.slice(0, 4).toString()).toBe('%PDF');
    expect(buf.length).toBeGreaterThan(1500);
  });
  it('tetap aman untuk data minimal / sebagian kosong', async () => {
    const buf = await generateReceiptPdfBuffer({ id: 1, amount: 0, date: '2026-12-15' }, {});
    expect(buf.slice(0, 4).toString()).toBe('%PDF');
  });
});
