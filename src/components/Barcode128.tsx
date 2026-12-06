import React, { useMemo } from 'react';
import { encodeCode128B } from '../lib/barcode';

interface Barcode128Props {
  value: string;
  height?: number;
  showText?: boolean;
  className?: string;
}

export default function Barcode128({
  value,
  height = 38,
  showText = true,
  className = '',
}: Barcode128Props) {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  if (!encoded) return null;

  return (
    <div className={`barcode128 ${className}`.trim()} aria-label={`Barcode ${encoded.value}`}>
      <svg
        viewBox={`0 0 ${encoded.totalModules} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={encoded.value}
      >
        <rect x={0} y={0} width={encoded.totalModules} height={height} fill="#ffffff" />
        {encoded.bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={0}
            width={bar.width}
            height={height}
            fill="#0f172a"
          />
        ))}
      </svg>
      {showText && <span className="barcode128-text">{encoded.value}</span>}
    </div>
  );
}
