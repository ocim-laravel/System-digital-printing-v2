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
    if (event.targetUserId && Number(event.targetUserId) !== Number(user.id)) continue;
    try { res.write(payload); } catch { /* noop */ }
  }
}

export function clientCount() {
  return clients.size;
}
