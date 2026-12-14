import { describe, it, expect, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { auth, allow, allowExact, JWT_SECRET, COOKIE_NAME, createLimiter } from '../server/core.js';

function fakeReq(overrides = {}) {
  return { headers: {}, query: {}, ...overrides };
}
function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; return this; },
  };
  return res;
}
const tokenFor = (role = 'admin', id = 3) => jwt.sign({ id, name: 'Uji', email: 'uji@x.id', role }, JWT_SECRET, { expiresIn: '1h' });

describe('middleware auth', () => {
  it('menolak tanpa kredensial (401)', () => {
    const res = fakeRes();
    const next = vi.fn();
    auth(fakeReq(), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('menerima Bearer token', () => {
    const res = fakeRes();
    const next = vi.fn();
    const req = fakeReq({ headers: { authorization: `Bearer ${tokenFor()}` } });
    auth(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.user.role).toBe('admin');
  });

  it('menerima cookie sesi', () => {
    const res = fakeRes();
    const next = vi.fn();
    const req = fakeReq({ headers: { cookie: `lain=1; ${COOKIE_NAME}=${tokenFor('owner', 2)}` } });
    auth(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.user.role).toBe('owner');
  });

  it('mengabaikan token dari query string', () => {
    const res = fakeRes();
    const next = vi.fn();
    auth(fakeReq({ query: { token: tokenFor() } }), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('menolak token tidak valid', () => {
    const res = fakeRes();
    const next = vi.fn();
    auth(fakeReq({ headers: { authorization: 'Bearer rusak' } }), res, next);
    expect(res.statusCode).toBe(401);
  });
});

describe('middleware allow', () => {
  const run = (roles, user) => {
    const res = fakeRes();
    const next = vi.fn();
    allow(...roles)({ user }, res, next);
    return { res, next };
  };

  it('super_admin selalu diizinkan', () => {
    const { next } = run(['admin'], { role: 'super_admin' });
    expect(next).toHaveBeenCalled();
  });

  it('role yang tidak berwenang ditolak 403', () => {
    const { res, next } = run(['admin'], { role: 'desainer' });
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('role berwenang diizinkan', () => {
    const { next } = run(['admin', 'owner'], { role: 'owner' });
    expect(next).toHaveBeenCalled();
  });
});

describe('middleware allowExact', () => {
  it('super_admin tidak otomatis diizinkan', () => {
    const res = fakeRes();
    const next = vi.fn();
    allowExact('admin', 'operator_cetak')({ user: { role: 'super_admin' } }, res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('createLimiter', () => {
  const build = () => createLimiter({ windowMs: 5000, max: 2, message: 'batas' });

  it('mengizinkan sampai batas', () => {
    const limiter = build();
    const req = { ip: '10.0.0.1', socket: {} };
    const next = vi.fn();
    limiter(req, fakeRes(), next);
    limiter(req, fakeRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('menolak 429 setelah batas + Retry-After', () => {
    const limiter = build();
    const req = { ip: '10.0.0.2', socket: {} };
    limiter(req, fakeRes(), vi.fn());
    limiter(req, fakeRes(), vi.fn());
    const res = fakeRes();
    const next = vi.fn();
    limiter(req, res, next);
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
    expect(next).not.toHaveBeenCalled();
  });

  it('menghitung per IP', () => {
    const limiter = build();
    const next = vi.fn();
    limiter({ ip: '10.0.0.3', socket: {} }, fakeRes(), next);
    limiter({ ip: '10.0.0.3', socket: {} }, fakeRes(), next);
    limiter({ ip: '10.0.0.4', socket: {} }, fakeRes(), next);
    expect(next).toHaveBeenCalledTimes(3);
  });
});
