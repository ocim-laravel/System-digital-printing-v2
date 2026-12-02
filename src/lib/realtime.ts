import { useEffect } from 'react';

export interface RealtimeEvent {
  type: string;
  orderId?: number;
  notification?: {
    title: string;
    message?: string;
    type?: string;
    link?: string;
  };
  targetRole?: string;
  targetUserId?: number;
  [key: string]: unknown;
}

export function useRealtime(handler: (event: RealtimeEvent) => void, deps: unknown[] = []) {
  useEffect(() => {
    const listener = (event: Event) => handler((event as CustomEvent<RealtimeEvent>).detail);
    window.addEventListener('reffo:realtime', listener);
    return () => window.removeEventListener('reffo:realtime', listener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function emitRealtime(event: RealtimeEvent) {
  window.dispatchEvent(new CustomEvent<RealtimeEvent>('reffo:realtime', { detail: event }));
}
