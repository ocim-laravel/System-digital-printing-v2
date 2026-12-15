import { describe, it, expect } from 'vitest';
import { buildPrintLayout, validatePrintLayoutShape, MAX_GAP_M } from '../src/lib/printLayout';

const item = (over = {}) => ({
  id: 1, name: 'Banner', gross_width_m: 0.6, gross_height_m: 0.4, netto_m2: 0.5, qty: 1, order_id: 1, ...over,
});

describe('buildPrintLayout (Paket W)', () => {
  it('kosong menghasilkan layout kosong tanpa error', () => {
    const layout = buildPrintLayout([], { material_width_m: 1 });
    expect(layout.placements).toEqual([]);
    expect(layout.used_length_m).toBe(0);
    expect(layout.efficiency).toBe(0);
  });

  it('deterministik & jumlah salinan sesuai qty', () => {
    const items = [item({ id: 1, qty: 2 }), item({ id: 2, name: 'Stiker', gross_width_m: 0.3, gross_height_m: 0.3, qty: 3 })];
    const a = buildPrintLayout(items, { material_width_m: 1, gap_m: 0.01, mode: 'padat' });
    const b = buildPrintLayout(items, { material_width_m: 1, gap_m: 0.01, mode: 'padat' });
    expect(a).toEqual(b);
    expect(a.placements).toHaveLength(5);
    expect(a.items.reduce((s, it) => s + it.qty, 0)).toBe(5);
  });

  it('semua penempatan berada di dalam lebar roll dan tidak overlap', () => {
    const items = [item({ id: 1, qty: 3 }), item({ id: 2, gross_width_m: 0.35, gross_height_m: 0.7, qty: 2 })];
    const layout = buildPrintLayout(items, { material_width_m: 0.8, gap_m: 0.02, mode: 'padat' });
    expect(layout.placements.length).toBe(5);
    for (const p of layout.placements) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(0.8 + 0.011);
      expect(p.w).toBeGreaterThan(0);
      expect(p.h).toBeGreaterThan(0);
    }
    for (let i = 0; i < layout.placements.length; i += 1) {
      for (let j = i + 1; j < layout.placements.length; j += 1) {
        const a = layout.placements[i]; const b = layout.placements[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(ox > 0.002 && oy > 0.002).toBe(false);
      }
    }
  });

  it('gap potong lebih besar menambah panjang terpakai', () => {
    const items = [item({ id: 1, gross_width_m: 0.3, gross_height_m: 0.4, qty: 3 })];
    const noGap = buildPrintLayout(items, { material_width_m: 1, gap_m: 0, allow_rotate: false, mode: 'urutan' });
    const bigGap = buildPrintLayout(items, { material_width_m: 1, gap_m: 0.1, allow_rotate: false, mode: 'urutan' });
    expect(noGap.used_length_m).toBe(0.4);
    expect(bigGap.used_length_m).toBe(0.9);
    expect(bigGap.gap_m).toBe(0.1);
  });

  it('rotasi 90° memungkinkan item yang terlalu lebar tetap masuk', () => {
    const items = [item({ id: 1, gross_width_m: 0.9, gross_height_m: 0.4, qty: 1 })];
    const noRotate = buildPrintLayout(items, { material_width_m: 0.5, allow_rotate: false, mode: 'padat' });
    expect(noRotate.placements).toHaveLength(0);
    expect(noRotate.warnings.length).toBeGreaterThan(0);
    const rotated = buildPrintLayout(items, { material_width_m: 0.5, allow_rotate: true, mode: 'padat' });
    expect(rotated.placements).toHaveLength(1);
    expect(rotated.placements[0].rotated).toBe(true);
    expect(rotated.placements[0].w).toBeCloseTo(0.4, 2);
    expect(rotated.placements[0].h).toBeCloseTo(0.9, 2);
  });

  it('item lebih lebar dari roll diberi peringatan dan tidak ditempatkan', () => {
    const items = [item({ id: 1, gross_width_m: 2, gross_height_m: 1.5, qty: 1 })];
    const layout = buildPrintLayout(items, { material_width_m: 1, allow_rotate: true });
    expect(layout.placements).toHaveLength(0);
    expect(layout.warnings.join(' ')).toMatch(/melebihi lebar roll/i);
  });

  it('efisiensi & waste konsisten dengan netto/gross', () => {
    const items = [item({ id: 1, gross_width_m: 0.5, gross_height_m: 0.5, netto_m2: 0.2, qty: 2 })];
    const layout = buildPrintLayout(items, { material_width_m: 1, gap_m: 0, allow_rotate: false, mode: 'urutan' });
    expect(layout.netto_m2).toBe(0.4);
    expect(layout.gross_m2).toBe(Number((layout.used_length_m * layout.used_width_m).toFixed(2)));
    expect(layout.waste_m2).toBe(Number((layout.gross_m2 - layout.netto_m2).toFixed(2)));
    expect(layout.efficiency).toBe(Number(((layout.netto_m2 / layout.gross_m2) * 100).toFixed(2)));
  });

  it('mode urutan mempertahankan urutan order/item', () => {
    const items = [
      item({ id: 5, order_id: 20, gross_width_m: 0.2, gross_height_m: 0.2, qty: 1 }),
      item({ id: 3, order_id: 10, gross_width_m: 0.5, gross_height_m: 0.5, qty: 1 }),
    ];
    const layout = buildPrintLayout(items, { material_width_m: 1, gap_m: 0, mode: 'urutan', allow_rotate: false });
    expect(layout.placements[0].item_id).toBe(3);
    expect(layout.placements[1].item_id).toBe(5);
  });
});

describe('validatePrintLayoutShape', () => {
  const valid = () => buildPrintLayout([item({ id: 1, qty: 2 })], { material_width_m: 1, gap_m: 0.01, mode: 'padat' });

  it('layout hasil engine valid', () => {
    const result = validatePrintLayoutShape(valid());
    expect(result.error).toBeUndefined();
    expect(result.layout.placements).toHaveLength(2);
  });

  it('menolak gap di luar batas', () => {
    const layout = valid();
    layout.gap_m = MAX_GAP_M + 0.05;
    expect(validatePrintLayoutShape(layout).error).toMatch(/Gap potong/i);
  });

  it('menolak penempatan melebihi lebar bahan', () => {
    const layout = valid();
    layout.placements[0].x = 0.9;
    layout.placements[0].w = 0.5;
    expect(validatePrintLayoutShape(layout).error).toMatch(/melebihi lebar/i);
  });

  it('menolak penempatan tumpang tindih', () => {
    const layout = valid();
    layout.placements[1].x = layout.placements[0].x;
    layout.placements[1].y = layout.placements[0].y;
    expect(validatePrintLayoutShape(layout).error).toMatch(/tumpang tindih/i);
  });

  it('menolak bentuk mentah tidak valid', () => {
    expect(validatePrintLayoutShape(null).error).toMatch(/tidak valid/i);
    expect(validatePrintLayoutShape({}).error).toMatch(/daftar penempatan/i);
  });
});
