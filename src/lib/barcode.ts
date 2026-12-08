// Pure TypeScript Code 128B encoder + POS scan parser + cashier audio beep

const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface Code128Bar {
  x: number;
  width: number;
}

export interface Code128Encoded {
  bars: Code128Bar[];
  totalModules: number;
  value: string;
}

export function encodeCode128B(rawValue: string): Code128Encoded | null {
  const value = String(rawValue || '').trim();
  if (!value) return null;

  const codes: number[] = [104]; // Start Code B
  let checksum = 104;
  let weight = 1;

  for (let i = 0; i < value.length; i += 1) {
    const ascii = value.charCodeAt(i);
    if (ascii < 32 || ascii > 126) continue;
    const sym = ascii - 32;
    codes.push(sym);
    checksum += sym * weight;
    weight += 1;
  }

  if (codes.length === 1) return null;
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const quiet = 10;
  const bars: Code128Bar[] = [];
  let cursor = quiet;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j += 1) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
  }

  return {
    bars,
    totalModules: cursor + quiet,
    value,
  };
}

export type ParsedScanKind =
  | 'nota'
  | 'acc_token'
  | 'customer_token'
  | 'order_id'
  | 'advertising_id'
  | 'advertising_spk'
  | 'text';

export interface ParsedScan {
  kind: ParsedScanKind;
  query: string;
  raw: string;
}

export function parseScanInput(rawInput: string): ParsedScan {
  const raw = String(rawInput || '').replace(/[\r\n\t\u0000-\u001f]+/g, '').trim();
  if (!raw) return { kind: 'text', query: '', raw: '' };

  const safeDecode = (s: string) => {
    try { return decodeURIComponent(s); } catch { return s; }
  };

  // Match Reffo URLs or relative paths
  const verifyMatch = raw.match(/\/verify\/([^/?#]+)/i);
  if (verifyMatch) {
    return { kind: 'nota', query: safeDecode(verifyMatch[1]).trim(), raw };
  }

  const accMatch = raw.match(/\/acc\/([^/?#]+)/i);
  if (accMatch) {
    return { kind: 'acc_token', query: safeDecode(accMatch[1]).trim(), raw };
  }

  const selfMatch = raw.match(/\/self\/c\/([^/?#]+)/i);
  if (selfMatch) {
    return { kind: 'customer_token', query: safeDecode(selfMatch[1]).trim(), raw };
  }

  const advMatch = raw.match(/\/advertising\/([^/?#]+)/i);
  if (advMatch) {
    const id = safeDecode(advMatch[1]).trim();
    if (!['create', 'tasks'].includes(id.toLowerCase())) {
      return { kind: 'advertising_id', query: id, raw };
    }
  }

  const notaTokenMatch = raw.match(/\/nota\/(nt-[^/?#]+)/i);
  if (notaTokenMatch) {
    return { kind: 'nota', query: safeDecode(notaTokenMatch[1]).trim(), raw };
  }

  const orderUrlMatch = raw.match(/\/(?:operator\/orders|orders|nota)\/(\d+)(?:[/?#]|$)/i);
  if (orderUrlMatch) {
    return { kind: 'order_id', query: orderUrlMatch[1], raw };
  }

  // Advertising Surat Jalan or SPK number (e.g. SJ-SPK-2026-001 or SPK-2026-001)
  const spkMatch = raw.match(/^(?:SJ-)?(SPK-[\w-]+)$/i);
  if (spkMatch) {
    return { kind: 'advertising_spk', query: spkMatch[1].toUpperCase(), raw };
  }

  return { kind: 'text', query: raw, raw };
}

let sharedAudioCtx: AudioContext | null = null;

export function playScanBeep(type: 'success' | 'error' = 'success') {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;

    if (type === 'success') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1920, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      [340, 240].forEach((freq, idx) => {
        const start = now + idx * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.095);
      });
    }
  } catch {
    // ignore audio failure
  }
}
