import { describe, it, expect } from 'vitest';
import {
  normalizeFilter, orderFilterSql, paymentFilterSql, groupFilterSql, normalizeReportRange,
} from '../server/reports.js';

describe('normalizeFilter', () => {
  it('null bila tanpa filter', () => {
    expect(normalizeFilter({})).toEqual({ customerId: null, query: '' });
  });
  it('menerima customer_id valid', () => {
    expect(normalizeFilter({ customer_id: '5' }).customerId).toBe(5);
  });
  it('menolak id tidak valid', () => {
    expect(normalizeFilter({ customer_id: 'abc' }).customerId).toBeNull();
    expect(normalizeFilter({ customer_id: '-3' }).customerId).toBeNull();
    expect(normalizeFilter({ customer_id: '0' }).customerId).toBeNull();
  });
  it('memangkas q dan membatasi 80 karakter', () => {
    const filter = normalizeFilter({ q: `  ${'a'.repeat(120)}  ` });
    expect(filter.query).toHaveLength(80);
  });
});

describe('orderFilterSql', () => {
  it('kosong tanpa filter', () => {
    expect(orderFilterSql({})).toEqual({ sql: '', params: [] });
  });
  it('memakai customer_id', () => {
    const result = orderFilterSql({ customerId: 7 });
    expect(result.sql).toContain('customer_id = ?');
    expect(result.params).toEqual([7]);
  });
  it('memakai pencarian nama/perusahaan/telepon', () => {
    const result = orderFilterSql({ query: 'Kreatif' });
    expect(result.sql).toContain('customers WHERE');
    expect(result.params).toEqual(['%Kreatif%', '%Kreatif%', '%Kreatif%']);
  });
});

describe('paymentFilterSql', () => {
  it('filter lewat subquery orders (tidak menghilangkan pembayaran tanpa order saat tanpa filter)', () => {
    const result = paymentFilterSql({ customerId: 7 });
    expect(result.sql).toContain('order_id IN (SELECT id FROM orders');
    expect(result.params).toEqual([7]);
  });
  it('pencarian memakai join customers', () => {
    const result = paymentFilterSql({ query: 'Maju' });
    expect(result.sql).toContain('JOIN customers c');
    expect(result.params).toHaveLength(3);
  });
});

describe('groupFilterSql', () => {
  it('kosong tanpa filter', () => {
    expect(groupFilterSql({})).toEqual({ sql: '', params: [] });
  });
  it('memfilter grup lewat item → order', () => {
    const result = groupFilterSql({ customerId: 3 });
    expect(result.sql).toContain('print_group_items');
    expect(result.params).toEqual([3]);
  });
});

describe('normalizeReportRange', () => {
  it('menukar rentang terbalik', () => {
    const range = normalizeReportRange('2026-12-31', '2026-12-01');
    expect(range).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('mengabaikan format tidak valid', () => {
    const range = normalizeReportRange('abc', '2026-12-15');
    expect(range.to).toBe('2026-12-15');
    expect(range.from).toMatch(/^\d{4}-\d{2}-01$/);
  });
});
