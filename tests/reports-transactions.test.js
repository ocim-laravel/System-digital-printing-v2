import { describe, it, expect } from 'vitest';
import { groupTransactionsByCustomer } from '../server/reports.js';

const orders = [
  { id: 1, customer_id: 2, customer_name: 'Sinta', customer_company: 'CV Kreatif', no_nota: 'INV-002', tanggal: '2026-12-10', total: 500, paid: 200, remaining: 300, hpp: 200, gross_profit: 300 },
  { id: 2, customer_id: 1, customer_name: 'Budi', customer_company: 'PT Maju', no_nota: 'INV-001', tanggal: '2026-12-05', total: 1000, paid: 1000, remaining: 0, hpp: 400, gross_profit: 600 },
  { id: 3, customer_id: 1, customer_name: 'Budi', customer_company: 'PT Maju', no_nota: 'INV-003', tanggal: '2026-12-01', total: 250, paid: 0, remaining: 250, hpp: 100, gross_profit: 150 },
  { id: 4, customer_id: 2, customer_name: 'Sinta', customer_company: 'CV Kreatif', no_nota: 'INV-004', tanggal: '2026-12-12', total: 150, paid: 150, remaining: 0, hpp: 50, gross_profit: 100 },
];

const items = new Map([
  [2, [{ id: 20, name: 'Banner', width_m: 3, height_m: 1, qty: 1, subtotal: 1000, finishing_name: 'Mata Ikan' }]],
  [1, [
    { id: 11, name: 'Sticker', width_m: 0.5, height_m: 0.5, qty: 10, subtotal: 300 },
    { id: 10, name: 'Spanduk', width_m: 2, height_m: 1, qty: 1, subtotal: 200 },
  ]],
]);

describe('groupTransactionsByCustomer', () => {
  const result = groupTransactionsByCustomer(orders, items);

  it('mengelompokkan per pelanggan dan mengurutkan berdasarkan instansi', () => {
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0].company).toBe('CV Kreatif');
    expect(result.transactions[1].company).toBe('PT Maju');
  });

  it('mengurutkan order di dalam pelanggan berdasarkan tanggal', () => {
    const maju = result.transactions[1];
    expect(maju.orders.map((order) => order.no_nota)).toEqual(['INV-003', 'INV-001']);
  });

  it('mengurutkan item berdasarkan id', () => {
    const kreatif = result.transactions[0];
    const first = kreatif.orders.find((order) => order.no_nota === 'INV-002');
    expect(first.items.map((item) => item.id)).toEqual([10, 11]);
  });

  it('menghitung subtotal per pelanggan', () => {
    const maju = result.transactions[1].totals;
    expect(maju.orders).toBe(2);
    expect(maju.total).toBe(1250);
    expect(maju.paid).toBe(1000);
    expect(maju.remaining).toBe(250);
    expect(maju.hpp).toBe(500);
    expect(maju.gross_profit).toBe(750);
  });

  it('rekap berisi satu baris per pelanggan', () => {
    expect(result.rekap).toHaveLength(2);
    expect(result.rekap[0].label).toBe('CV Kreatif — Sinta');
  });

  it('total rekap sama dengan total order', () => {
    const totalOrder = orders.reduce((sum, order) => sum + order.total, 0);
    const totalRekap = result.rekap.reduce((sum, row) => sum + row.total, 0);
    expect(totalRekap).toBe(totalOrder);
  });

  it('aman untuk data kosong', () => {
    expect(groupTransactionsByCustomer([], new Map())).toEqual({ transactions: [], rekap: [] });
  });

  it('memakai kunci nama bila customer_id tidak ada', () => {
    const result2 = groupTransactionsByCustomer([
      { id: 9, customer_name: 'Tanpa ID', customer_company: '', no_nota: 'X', tanggal: '2026-12-01', total: 10 },
    ], new Map());
    expect(result2.transactions[0].label).toBe('Tanpa ID');
  });
});
