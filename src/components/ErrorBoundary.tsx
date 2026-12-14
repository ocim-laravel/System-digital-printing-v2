import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  /** Tampilan ringkas (di dalam shell) atau penuh (seluruh aplikasi). */
  compact?: boolean;
}

interface State {
  error: Error | null;
}

const RELOAD_KEY = 'reffo_chunk_reload_at';

function isChunkError(error: unknown): boolean {
  const text = `${(error as Error)?.name || ''} ${(error as Error)?.message || ''}`;
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically imported module|Unexpected token '<'|ChunkLoadError|Loading chunk/i.test(text);
}

/**
 * Menangkap kegagalan memuat chunk (mis. setelah build baru) agar layar tidak blank.
 * Bila penyebabnya chunk basi, coba muat ulang sekali secara otomatis (dengan pengaman anti-loop).
 */
export default class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[UI] Gagal memuat halaman:', error, info?.componentStack);
    if (!isChunkError(error)) return;
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 20000) return; // sudah mencoba baru-baru ini → tampilkan kartu
      window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      // Muat ulang sekali agar browser mengambil index.html & peta chunk terbaru.
      window.location.reload();
    } catch { /* sessionStorage bisa diblokir */ }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunk = isChunkError(this.state.error);
    const detail = chunk
      ? 'Aplikasi baru saja diperbarui. Muat ulang halaman untuk melanjutkan.'
      : 'Terjadi kesalahan saat menampilkan halaman ini.';

    return (
      <div className={`error-boundary ${this.props.compact ? 'compact' : 'full'}`} role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-icon"><AlertTriangle size={26} /></div>
          <h2>{chunk ? 'Versi aplikasi berubah' : 'Halaman gagal dimuat'}</h2>
          <p>{detail}</p>
          <button
            type="button"
            className="btn btn-primary btn-md"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={15} /> Muat ulang
          </button>
        </div>
      </div>
    );
  }
}
