import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Image as ImageIcon, PenTool, RotateCcw, Save } from 'lucide-react';
import { Button } from './ui';

interface SketchPadProps {
  mediaLabel: string;
  backgroundImageUrl?: string;
  onSaveSketch: (dataUrl: string, caption: string) => void;
}

const COLORS = [
  { label: 'Hitam', hex: '#0f172a' },
  { label: 'Merah', hex: '#dc2626' },
  { label: 'Biru', hex: '#2563eb' },
  { label: 'Hijau', hex: '#0f766e' },
];

export default function SketchPad({ mediaLabel, backgroundImageUrl, onSaveSketch }: SketchPadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const [color, setColor] = useState('#dc2626');
  const [lineWidth, setLineWidth] = useState(4);
  const [usePhotoBg, setUsePhotoBg] = useState(Boolean(backgroundImageUrl));
  const [hasStrokes, setHasStrokes] = useState(false);
  const [caption, setCaption] = useState('');

  useEffect(() => {
    setUsePhotoBg(Boolean(backgroundImageUrl));
  }, [backgroundImageUrl]);

  const drawBaseCanvas = useCallback((withPhoto: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paintGrid = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      const step = 30;
      for (let x = step; x < canvas.width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = step; y < canvas.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      historyRef.current = [];
      setHasStrokes(false);
    };

    if (withPhoto && backgroundImageUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        const x = (canvas.width - w) / 2;
        const y = (canvas.height - h) / 2;
        ctx.drawImage(img, x, y, w, h);
        historyRef.current = [];
        setHasStrokes(false);
      };
      img.onerror = paintGrid;
      img.src = backgroundImageUrl;
    } else {
      paintGrid();
    }
  }, [backgroundImageUrl]);

  useEffect(() => {
    drawBaseCanvas(usePhotoBg);
  }, [usePhotoBg, drawBaseCanvas]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 25) historyRef.current.shift();

    const pt = getCoords(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.preventDefault();
    const pt = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const endStroke = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const prev = historyRef.current.pop();
    if (prev) ctx.putImageData(prev, 0, 0);
    if (historyRef.current.length === 0) setHasStrokes(false);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    onSaveSketch(dataUrl, caption.trim() || `Sketsa ${mediaLabel}`);
    setCaption('');
    drawBaseCanvas(usePhotoBg);
  };

  return (
    <div className="adv-sketchpad">
      <div className="adv-sketch-toolbar">
        <div className="row-gap">
          <span className="small muted"><PenTool size={13} /> Warna:</span>
          {COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              className={`adv-color-dot ${color === c.hex ? 'active' : ''}`}
              style={{ backgroundColor: c.hex }}
              title={c.label}
              onClick={() => setColor(c.hex)}
            />
          ))}
          <select
            className="input select-xs"
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            aria-label="Ketebalan garis"
          >
            <option value={2}>Tipis</option>
            <option value={4}>Sedang</option>
            <option value={8}>Tebal</option>
          </select>
        </div>
        <div className="row-gap">
          {backgroundImageUrl && (
            <button
              type="button"
              className={`pill ${usePhotoBg ? 'active' : ''}`}
              onClick={() => setUsePhotoBg((v) => !v)}
            >
              <ImageIcon size={12} /> {usePhotoBg ? 'Foto Media' : 'Kanvas Grid'}
            </button>
          )}
          <Button type="button" size="sm" variant="ghost" icon={<RotateCcw size={13} />} onClick={handleUndo} disabled={!hasStrokes}>
            Undo
          </Button>
          <Button type="button" size="sm" variant="ghost" icon={<Eraser size={13} />} onClick={() => drawBaseCanvas(usePhotoBg)}>
            Bersihkan
          </Button>
        </div>
      </div>

      <div className="adv-sketch-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={900}
          height={520}
          className="adv-sketch-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />
      </div>

      <div className="adv-sketch-save-row">
        <input
          className="input"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={`Catatan sketsa ${mediaLabel} (misal: posisi bracket, ukuran jarak tiang)...`}
        />
        <Button type="button" size="sm" icon={<Save size={14} />} onClick={handleSave} disabled={!hasStrokes}>
          Simpan Coretan
        </Button>
      </div>
    </div>
  );
}
