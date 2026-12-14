const clients = new Map();
let seq = 0;

export function addClient(res, user) {
  const id = ++seq;
  clients.set(id, { res, user });
  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { /* noop */ }
  }, 25000);
  return () => {
    clearInterval(heartbeat);
    clients.delete(id);
  };
}

export function broadcast(event) {
  const payload = `event: message\ndata: ${JSON.stringify(event)}\n\n`;
  for (const { res, user } of clients.values()) {
    if (event.targetRole && event.targetRole !== user.role) continue;
    if (Array.isArray(event.targetRoles) && !event.targetRoles.includes(user.role)) continue;
    if (event.targetUserId && Number(event.targetUserId) !== Number(user.id)) continue;
    try { res.write(payload); } catch { /* noop */ }
  }
}

// Role yang berhak menerima event order/produksi (bukan advertising).
export const ORDER_ROLES = ['super_admin', 'owner', 'admin', 'desainer', 'operator_cetak', 'finishing'];

// Kirim event hanya ke role tertentu.
export function broadcastScoped(event, roles = ORDER_ROLES) {
  broadcast({ ...event, targetRoles: roles });
}

export function clientCount() {
  return clients.size;
}
