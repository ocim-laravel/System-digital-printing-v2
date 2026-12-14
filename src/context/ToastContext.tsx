import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

type Tone = 'success' | 'error' | 'warning' | 'info';
interface ToastItem { id: number; title: string; message?: string; tone: Tone }

interface ToastValue {
  push: (title: string, message?: string, tone?: Tone) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastValue | null>(null);

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((title: string, message?: string, tone: Tone = 'info') => {
    const id = ++seq.current;
    setItems((prev) => {
      // Gabungkan notifikasi identik yang datang beruntun agar tidak saling menimpa.
      const duplicate = prev.find((item) => item.title === title && item.message === message && item.tone === tone);
      if (duplicate) return prev;
      return [...prev.slice(-3), { id, title, message, tone }];
    });
    window.setTimeout(() => remove(id), 6000);
  }, [remove]);

  const value = useMemo<ToastValue>(() => ({
    push,
    success: (title, message) => push(title, message, 'success'),
    error: (title, message) => push(title, message, 'error'),
    warning: (title, message) => push(title, message, 'warning'),
    info: (title, message) => push(title, message, 'info'),
  }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {items.map((item) => {
          const Icon = ICONS[item.tone];
          return (
            <div key={item.id} className={`toast ${item.tone}`}>
              <div className="toast-icon"><Icon size={20} /></div>
              <div className="toast-body">
                <strong>{item.title}</strong>
                {item.message && <p>{item.message}</p>}
              </div>
              <button className="toast-close" onClick={() => remove(item.id)} aria-label="Tutup">
                <X size={15} />
              </button>
              <div className="toast-progress" style={{ animationDuration: '6000ms' }} />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus dipakai di dalam ToastProvider');
  return ctx;
}
