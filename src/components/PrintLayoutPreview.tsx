import React from 'react';
import { AlertTriangle, Layers } from 'lucide-react';
import { LAYOUT_COLORS, type PrintLayoutResult } from '../lib/printLayout';

const fmtM = (value: number) => `${Number(value || 0).toFixed(2).replace(/\.?0+$/, '') || '0'} m`;

export default function PrintLayoutPreview({ layout, compact = false }: { layout?: PrintLayoutResult | null; compact?: boolean }) {
  if (!layout) return null;
  const materialW = Math.max(0.01, Number(layout.material_width_m || 1));
  const usedLength = Math.max(0, Number(layout.used_length_m || 0));
  const viewH = Math.max(usedLength, 0.3);
  const fontSize = Math.max(materialW / 42, viewH / 90);
  return (
    <div className={`print-layout ${compact ? 'compact' : ''}`}>
      <div className="print-layout-head">
        <strong><Layers size={15} /> Rekomendasi Penataan</strong>
        <div className="row-gap">
          <span className="badge badge-indigo">Mode {layout.mode === 'padat' ? 'Padat' : layout.mode === 'urutan' ? 'Urut Order' : 'Rotasi'}</span>
          <span className="badge badge-gray">Gap {Math.round(Number(layout.gap_m || 0) * 100)} cm</span>
          <span className="badge badge-blue">Lebar roll {fmtM(materialW)}</span>
        </div>
      </div>
      <div className="print-layout-canvas">
        <svg
          className="print-layout-svg"
          viewBox={`0 0 ${materialW} ${viewH}`}
          role="img"
          aria-label="Sketsa rekomendasi penataan cetak"
          preserveAspectRatio="xMidYMin meet"
        >
          <rect x={0} y={0} width={materialW} height={viewH} fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth={Math.max(materialW / 300, 0.004)} />
          {usedLength > 0 && (
            <line x1={0} x2={materialW} y1={usedLength} y2={usedLength} stroke="var(--teal)" strokeWidth={Math.max(materialW / 220, 0.006)} strokeDasharray={`${materialW / 40} ${materialW / 60}`} />
          )}
          {layout.placements.map((p, index) => {
            const color = LAYOUT_COLORS[p.color_index % LAYOUT_COLORS.length];
            const label = `${p.name}${p.copy > 1 ? ` #${p.copy}` : ''}`;
            return (
              <g key={`${p.item_id}-${p.copy}-${index}`}>
                <rect x={p.x} y={p.y} width={p.w} height={p.h} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={Math.max(materialW / 500, 0.003)} rx={Math.max(materialW / 300, 0.004)} />
                {p.w > materialW / 18 && p.h > viewH / 60 && (
                  <text x={p.x + p.w / 2} y={p.y + p.h / 2} textAnchor="middle" dominantBaseline="middle" fill="var(--ink)" fontSize={fontSize} fontWeight={600} pointerEvents="none">
                    {label.length > 28 ? `${label.slice(0, 26)}…` : label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="print-layout-stats">
        <span>Panjang terpakai <b>{Number(usedLength).toFixed(2)} m</b></span>
        <span>Kotor <b>{Number(layout.gross_m2 || 0).toFixed(2)} m²</b></span>
        <span>Netto <b>{Number(layout.netto_m2 || 0).toFixed(2)} m²</b></span>
        <span>Waste <b>{Number(layout.waste_m2 || 0).toFixed(2)} m²</b></span>
        <span>Efisiensi <b>{Number(layout.efficiency || 0).toFixed(1)}%</b></span>
      </div>
      {!compact && layout.items?.length > 0 && (
        <div className="print-layout-legend">
          {layout.items.map((item) => (
            <span key={item.id} className="print-layout-legend-item">
              <i style={{ background: LAYOUT_COLORS[item.color_index % LAYOUT_COLORS.length] }} />
              {item.name} × {item.qty}
            </span>
          ))}
        </div>
      )}
      {layout.warnings?.length > 0 && (
        <div className="alert alert-amber" style={{ marginTop: 8 }}>
          <AlertTriangle size={15} />
          <span>{layout.warnings.join(' ')}</span>
        </div>
      )}
    </div>
  );
}
