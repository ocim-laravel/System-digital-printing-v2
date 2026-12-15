// Engine rekomendasi penataan cetak (Paket W) — deterministik, tanpa dependensi.
export type PrintLayoutMode = 'padat' | 'urutan' | 'rotasi';

export const PRINT_LAYOUT_MODES: Array<{ key: PrintLayoutMode; label: string; hint: string }> = [
  { key: 'padat', label: 'Padat', hint: 'Urutkan item tinggi terbesar, baris diisi rapat' },
  { key: 'urutan', label: 'Urut order', hint: 'Ikuti urutan item / order masuk' },
  { key: 'rotasi', label: 'Rotasi', hint: 'Putar 90° bila membuat baris lebih efisien' },
];

export const LAYOUT_COLORS = [
  '#0ea5a4', '#6366f1', '#f59e0b', '#ec4899', '#22c55e', '#3b82f6', '#a855f7', '#ef4444',
  '#14b8a6', '#84cc16', '#f97316', '#06b6d4',
];

export interface PrintLayoutItemInput {
  id: number;
  name: string;
  gross_width_m: number;
  gross_height_m: number;
  netto_m2: number;
  qty: number;
  order_id?: number | null;
  no_nota?: string | null;
}

export interface PrintLayoutOptions {
  material_width_m: number;
  gap_m?: number;
  allow_rotate?: boolean;
  mode?: PrintLayoutMode;
}

export interface PrintLayoutPlacement {
  item_id: number;
  copy: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  name: string;
  color_index: number;
}

export interface PrintLayoutResult {
  version: 1;
  mode: PrintLayoutMode;
  material_width_m: number;
  gap_m: number;
  allow_rotate: boolean;
  placements: PrintLayoutPlacement[];
  used_length_m: number;
  used_width_m: number;
  gross_m2: number;
  netto_m2: number;
  waste_m2: number;
  efficiency: number;
  warnings: string[];
  items: Array<{ id: number; name: string; qty: number; color_index: number }>;
}

export const MAX_LAYOUT_COPIES = 200;
export const MAX_GAP_M = 0.1;

const r2 = (v: number) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const r3 = (v: number) => Math.round((Number(v) + Number.EPSILON) * 1000) / 1000;
const cm = (m: number) => Math.max(0, Math.round(Number(m || 0) * 100));

export function buildPrintLayout(items: PrintLayoutItemInput[], options: PrintLayoutOptions): PrintLayoutResult {
  const materialWidthM = Number(options.material_width_m) > 0 ? Number(options.material_width_m) : 1;
  const materialWidthCm = cm(materialWidthM);
  const gapM = Math.min(MAX_GAP_M, Math.max(0, Number(options.gap_m || 0)));
  const gapCm = cm(gapM);
  const allowRotateInput = options.allow_rotate !== false;
  const mode: PrintLayoutMode = ['padat', 'urutan', 'rotasi'].includes(String(options.mode))
    ? options.mode as PrintLayoutMode
    : 'padat';
  const allowRotate = mode === 'rotasi' ? true : allowRotateInput;
  const warnings: string[] = [];

  const meta = new Map<number, { color_index: number; name: string; netto_m2: number }>();
  const copies: Array<{
    item_id: number; copy: number; wCm: number; hCm: number; nameRef: string;
    orderKey: number; idKey: number; copyKey: number; color_index: number; netto_m2: number;
  }> = [];
  let colorIndex = 0;
  for (const item of items) {
    const qty = Math.max(0, Math.floor(Number(item.qty || 0)));
    if (!qty) continue;
    const color = colorIndex % LAYOUT_COLORS.length;
    colorIndex += 1;
    meta.set(Number(item.id), { color_index: color, name: item.name || `Item ${item.id}`, netto_m2: Number(item.netto_m2 || 0) });
    const wCm = cm(item.gross_width_m);
    const hCm = cm(item.gross_height_m);
    if (wCm <= 0 || hCm <= 0) {
      warnings.push(`Ukuran item "${item.name}" tidak valid dan dilewati.`);
      continue;
    }
    for (let c = 1; c <= qty; c += 1) {
      if (copies.length >= MAX_LAYOUT_COPIES) {
        warnings.push(`Jumlah salinan melebihi batas ${MAX_LAYOUT_COPIES}; sebagian tidak ditampilkan.`);
        break;
      }
      copies.push({
        item_id: Number(item.id), copy: c, wCm, hCm, nameRef: item.name,
        orderKey: Number(item.order_id || 0), idKey: Number(item.id), copyKey: c,
        color_index: color, netto_m2: Number(item.netto_m2 || 0),
      });
    }
  }
  const copyLimitHit = copies.length >= MAX_LAYOUT_COPIES && items.reduce((s, it) => s + Math.max(0, Math.floor(Number(it.qty || 0))), 0) > MAX_LAYOUT_COPIES;

  const sorted = [...copies];
  if (mode === 'urutan') {
    sorted.sort((a, b) => (a.orderKey - b.orderKey) || (a.idKey - b.idKey) || (a.copyKey - b.copyKey));
  } else {
    sorted.sort((a, b) => (b.hCm - a.hCm) || (b.wCm - a.wCm) || (a.idKey - b.idKey) || (a.copyKey - b.copyKey));
  }

  const placements: PrintLayoutPlacement[] = [];
  let shelfX = 0;
  let shelfY = 0;
  let shelfHeight = 0;
  const skipped = new Set<string>();

  for (const copy of sorted) {
    const orientations = [{ w: copy.wCm, h: copy.hCm, rotated: false }];
    if (allowRotate && copy.wCm !== copy.hCm) orientations.push({ w: copy.hCm, h: copy.wCm, rotated: true });
    const fitting = orientations.filter((o) => o.w <= materialWidthCm);
    if (!fitting.length) {
      const key = `${copy.nameRef}|${copy.hCm}`;
      if (!skipped.has(key)) {
        warnings.push(`Item "${copy.nameRef}" (${r2(copy.wCm / 100)} m) melebihi lebar roll (${r2(materialWidthCm / 100)} m) dan tidak dapat ditempatkan.`);
        skipped.add(key);
      }
      continue;
    }
    // Pilih orientasi: utamakan yang muat di baris aktif, lalu tinggi terkecil.
    let chosen = fitting[0];
    const fitsCurrent = shelfX === 0 ? fitting : fitting.filter((o) => shelfX + o.w <= materialWidthCm);
    const pool = fitsCurrent.length ? fitsCurrent : fitting;
    for (const cand of pool) {
      if (cand.h < chosen.h || (cand.h === chosen.h && !cand.rotated && chosen.rotated)) {
        // hanya ganti bila kandidat juga berasal dari pool yang sama
        if (pool.includes(cand)) chosen = cand;
      }
    }
    if (shelfX > 0 && shelfX + chosen.w > materialWidthCm) {
      shelfY += shelfHeight + gapCm;
      shelfX = 0;
      shelfHeight = 0;
    }
    const xCm = shelfX;
    const yCm = shelfY;
    placements.push({
      item_id: copy.item_id,
      copy: copy.copy,
      x: r3(xCm / 100),
      y: r3(yCm / 100),
      w: r3(chosen.w / 100),
      h: r3(chosen.h / 100),
      rotated: chosen.rotated,
      name: copy.nameRef,
      color_index: copy.color_index,
    });
    shelfX += chosen.w + gapCm;
    shelfHeight = Math.max(shelfHeight, chosen.h);
  }

  const usedLengthM = placements.length ? r3((shelfY + shelfHeight) / 100) : 0;
  const usedWidthM = r3(materialWidthCm / 100);
  const gross = r2(usedLengthM * usedWidthM);
  const netto = r2(items.reduce((sum, it) => {
    const qty = Math.max(0, Math.floor(Number(it.qty || 0)));
    return sum + Number(it.netto_m2 || 0) * qty;
  }, 0));
  const waste = Math.max(0, r2(gross - netto));
  const efficiency = gross > 0 ? Math.min(999, r2((netto / gross) * 100)) : 0;
  if (copyLimitHit) warnings.push(`Total salinan melebihi ${MAX_LAYOUT_COPIES}; sketsa hanya menampilkan ${MAX_LAYOUT_COPIES} salinan pertama.`);

  return {
    version: 1,
    mode,
    material_width_m: r3(materialWidthM),
    gap_m: r3(gapM),
    allow_rotate: allowRotate,
    placements,
    used_length_m: usedLengthM,
    used_width_m: usedWidthM,
    gross_m2: gross,
    netto_m2: netto,
    waste_m2: waste,
    efficiency,
    warnings,
    items: items
      .filter((it) => Math.max(0, Math.floor(Number(it.qty || 0))) > 0)
      .map((it) => {
        const m = meta.get(Number(it.id));
        return { id: Number(it.id), name: it.name || `Item ${it.id}`, qty: Math.max(0, Math.floor(Number(it.qty || 0))), color_index: m?.color_index ?? 0 };
      }),
  };
}

// Validasi struktural layout dari klien (dipakai server & parser aman frontend).
export function validatePrintLayoutShape(raw: unknown): { layout: PrintLayoutResult } | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'Layout penataan tidak valid.' };
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.placements)) return { error: 'Layout penataan tidak memiliki daftar penempatan.' };
  const width = Number(obj.material_width_m);
  if (!Number.isFinite(width) || width <= 0) return { error: 'Lebar bahan layout tidak valid.' };
  const gap = Number(obj.gap_m ?? 0);
  if (!Number.isFinite(gap) || gap < 0 || gap > MAX_GAP_M + 0.0001) return { error: 'Gap potong harus antara 0 dan 10 cm.' };
  const mode = ['padat', 'urutan', 'rotasi'].includes(String(obj.mode)) ? obj.mode as PrintLayoutMode : 'padat';
  const placements: PrintLayoutPlacement[] = [];
  let usedLength = 0;
  for (const p of obj.placements as Array<Record<string, unknown>>) {
    const itemId = Number(p?.item_id);
    const copy = Number(p?.copy || 1);
    const x = Number(p?.x); const y = Number(p?.y); const w = Number(p?.w); const h = Number(p?.h);
    if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || x < 0 || y < 0) {
      return { error: 'Ada penempatan item dengan koordinat/ukuran tidak valid.' };
    }
    if (x + w > width + 0.011) return { error: `Penempatan melebihi lebar bahan (${r2(x + w)} > ${r2(width)} m).` };
    placements.push({
      item_id: itemId, copy, x: r3(x), y: r3(y), w: r3(w), h: r3(h), rotated: Boolean(p?.rotated),
      name: String(p?.name || ''), color_index: Number(p?.color_index || 0),
    });
    usedLength = Math.max(usedLength, y + h);
  }
  // Tidak boleh tumpang tindih (abaikan sentuhan tepi).
  for (let i = 0; i < placements.length; i += 1) {
    for (let j = i + 1; j < placements.length; j += 1) {
      const a = placements[i]; const b = placements[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 0.002 && overlapY > 0.002) {
        return { error: `Penempatan item tumpang tindih (item #${a.item_id} & #${b.item_id}).` };
      }
    }
  }
  const usedWidth = width;
  const gross = r2(usedLength * usedWidth);
  const now = new Date().toISOString();
  return {
    layout: {
      version: 1,
      mode,
      material_width_m: r3(width),
      gap_m: r3(gap),
      allow_rotate: obj.allow_rotate !== false,
      placements,
      used_length_m: r3(usedLength),
      used_width_m: r3(usedWidth),
      gross_m2: gross,
      netto_m2: r2(Number(obj.netto_m2 || 0)),
      waste_m2: r2(Math.max(0, gross - Number(obj.netto_m2 || 0))),
      efficiency: gross > 0 ? Math.min(999, r2((Number(obj.netto_m2 || 0) / gross) * 100)) : 0,
      warnings: Array.isArray(obj.warnings) ? obj.warnings.map(String).slice(0, 20) : [],
      items: Array.isArray(obj.items)
        ? (obj.items as Array<Record<string, unknown>>).map((it) => ({
          id: Number(it.id), name: String(it.name || ''), qty: Math.max(0, Math.floor(Number(it.qty || 0))), color_index: Number(it.color_index || 0),
        }))
        : [],
    },
  };
}
