import { describe, it, expect } from 'vitest';
import { addClient, broadcast, clientCount } from '../server/realtime.js';

function fakeRes() {
  const chunks = [];
  return {
    chunks,
    write(chunk) { chunks.push(String(chunk)); return true; },
  };
}

describe('realtime broadcast', () => {
  it('mengirim event ke klien yang terdaftar', () => {
    const res = fakeRes();
    const remove = addClient(res, { id: 1, role: 'admin' });
    broadcast({ type: 'order:changed', orderId: 7 });
    expect(res.chunks.some((c) => c.includes('event: ready'))).toBe(true);
    expect(res.chunks.some((c) => c.includes('order:changed'))).toBe(true);
    remove();
  });

  it('menghormati targetRole', () => {
    const adminRes = fakeRes();
    const finishingRes = fakeRes();
    const offAdmin = addClient(adminRes, { id: 2, role: 'admin' });
    const offFinishing = addClient(finishingRes, { id: 6, role: 'finishing' });
    broadcast({ type: 'pickup:ready', targetRole: 'finishing' });
    expect(adminRes.chunks.some((c) => c.includes('pickup:ready'))).toBe(false);
    expect(finishingRes.chunks.some((c) => c.includes('pickup:ready'))).toBe(true);
    offAdmin();
    offFinishing();
  });

  it('menghormati targetUserId', () => {
    const a = fakeRes();
    const b = fakeRes();
    const offA = addClient(a, { id: 10, role: 'desainer' });
    const offB = addClient(b, { id: 11, role: 'desainer' });
    broadcast({ type: 'revision', targetUserId: 10 });
    expect(a.chunks.some((c) => c.includes('revision'))).toBe(true);
    expect(b.chunks.some((c) => c.includes('revision'))).toBe(false);
    offA();
    offB();
  });

  it('mengurangi jumlah klien setelah dilepas', () => {
    const before = clientCount();
    const remove = addClient(fakeRes(), { id: 99, role: 'owner' });
    expect(clientCount()).toBe(before + 1);
    remove();
    expect(clientCount()).toBe(before);
  });
});
