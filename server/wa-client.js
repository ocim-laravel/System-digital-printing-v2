import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} from '@whiskeysockets/baileys';
import { broadcast } from './realtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSION_DIR = path.resolve(__dirname, '..', 'wa-session');

const silentLogger = {
  level: 'silent',
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
  child() { return silentLogger; },
};

let sock = null;
let connecting = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let incomingHandler = null;

const sessionState = {
  status: 'disconnected', // disconnected | connecting | qr | connected
  qr: null,
  phone: null,
  name: null,
  lastError: null,
  updatedAt: new Date().toISOString(),
};

function emitSession() {
  sessionState.updatedAt = new Date().toISOString();
  broadcast({ type: 'wa:session', targetRole: 'admin', session: getWaSession() });
  broadcast({ type: 'wa:session', targetRole: 'owner', session: getWaSession() });
  broadcast({ type: 'wa:session', targetRole: 'super_admin', session: getWaSession() });
}

export function getWaSession() {
  return { ...sessionState };
}

export function isWaConnected() {
  return sessionState.status === 'connected' && Boolean(sock);
}

export function onWaIncomingMessage(handler) {
  incomingHandler = handler;
}

export function normalizeWaPhone(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

function toJid(phone) {
  const clean = normalizeWaPhone(phone);
  return clean ? `${clean}@s.whatsapp.net` : '';
}

function extractPhoneFromJid(jid = '', altJid = '') {
  const candidate = String(altJid || '').endsWith('@s.whatsapp.net') ? altJid : jid;
  if (!candidate || candidate.endsWith('@g.us') || candidate === 'status@broadcast' || candidate.endsWith('@newsletter')) {
    return '';
  }
  const raw = String(candidate).split('@')[0].split(':')[0];
  return normalizeWaPhone(raw);
}

function extractTextFromMessage(msg) {
  const m = msg?.message;
  if (!m) return '';
  if (m.ephemeralMessage?.message) return extractTextFromMessage({ message: m.ephemeralMessage.message });
  if (m.viewOnceMessage?.message) return extractTextFromMessage({ message: m.viewOnceMessage.message });
  if (m.viewOnceMessageV2?.message) return extractTextFromMessage({ message: m.viewOnceMessageV2.message });
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage) return m.imageMessage.caption ? `[Gambar] ${m.imageMessage.caption}` : '[Gambar]';
  if (m.videoMessage) return m.videoMessage.caption ? `[Video] ${m.videoMessage.caption}` : '[Video]';
  if (m.documentMessage) return m.documentMessage.caption ? `[Dokumen: ${m.documentMessage.fileName || 'file'}] ${m.documentMessage.caption}` : `[Dokumen: ${m.documentMessage.fileName || 'file'}]`;
  if (m.audioMessage) return '[Pesan Suara]';
  if (m.stickerMessage) return '[Stiker]';
  if (m.locationMessage) return '[Lokasi]';
  if (m.contactMessage) return `[Kontak: ${m.contactMessage.displayName || 'Kontak'}]`;
  if (m.buttonsResponseMessage?.selectedDisplayText) return m.buttonsResponseMessage.selectedDisplayText;
  if (m.listResponseMessage?.title) return m.listResponseMessage.title;
  return '';
}

function clearSessionDir() {
  try {
    fs.rmSync(SESSION_DIR, { recursive: true, force: true });
  } catch { /* ignore */ }
}

function cleanupSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (sock) {
    try {
      sock.ev.removeAllListeners('connection.update');
      sock.ev.removeAllListeners('creds.update');
      sock.ev.removeAllListeners('messages.upsert');
      sock.end(undefined);
    } catch { /* ignore */ }
    sock = null;
  }
}

export async function connectWa({ forceNew = false } = {}) {
  if (connecting) return getWaSession();
  if (isWaConnected() && !forceNew) return getWaSession();

  if (forceNew) {
    cleanupSocket();
    clearSessionDir();
    reconnectAttempts = 0;
  }

  connecting = true;
  sessionState.status = 'connecting';
  sessionState.qr = null;
  sessionState.lastError = null;
  emitSession();

  try {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    let version = [2, 3000, 1025190524];
    try {
      const latest = await fetchLatestBaileysVersion();
      if (latest?.version) version = latest.version;
    } catch { /* fallback to default version */ }

    cleanupSocket();

    const socket = makeWASocket({
      version,
      auth: state,
      logger: silentLogger,
      printQRInTerminal: false,
      browser: Browsers.macOS('Reffo CRM'),
      syncFullHistory: false,
      markOnlineOnConnect: true,
      connectTimeoutMs: 30000,
    });
    sock = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', async (update) => {
      if (sock !== socket) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          sessionState.qr = await QRCode.toDataURL(qr, { width: 280, margin: 2, color: { dark: '#0f172a', light: '#ffffff' } });
          sessionState.status = 'qr';
          sessionState.lastError = null;
          emitSession();
        } catch (err) {
          sessionState.lastError = err?.message || 'Gagal membuat QR code';
          emitSession();
        }
      }

      if (connection === 'open') {
        reconnectAttempts = 0;
        const me = socket.user;
        sessionState.status = 'connected';
        sessionState.qr = null;
        sessionState.phone = extractPhoneFromJid(me?.id || '');
        sessionState.name = me?.name || 'WhatsApp Terhubung';
        sessionState.lastError = null;
        emitSession();
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const errMsg = lastDisconnect?.error?.message || 'Koneksi terputus';
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

        if (loggedOut) {
          cleanupSocket();
          clearSessionDir();
          reconnectAttempts = 0;
          sessionState.status = 'disconnected';
          sessionState.qr = null;
          sessionState.phone = null;
          sessionState.name = null;
          sessionState.lastError = 'Sesi keluar dari perangkat. Silakan scan QR ulang.';
          emitSession();
          return;
        }

        const shouldReconnect = statusCode === DisconnectReason.restartRequired || reconnectAttempts < 4;
        if (shouldReconnect) {
          reconnectAttempts += 1;
          sessionState.status = 'connecting';
          sessionState.qr = null;
          sessionState.lastError = null;
          emitSession();
          reconnectTimer = setTimeout(() => {
            connectWa().catch(() => {});
          }, statusCode === DisconnectReason.restartRequired ? 500 : 2500);
        } else {
          cleanupSocket();
          sessionState.status = 'disconnected';
          sessionState.qr = null;
          sessionState.lastError = errMsg;
          emitSession();
        }
      }
    });

    socket.ev.on('messages.upsert', async ({ messages, type }) => {
      if (!incomingHandler || !Array.isArray(messages)) return;
      if (type !== 'notify' && type !== 'append') return;
      for (const msg of messages) {
        try {
          if (!msg?.message) continue;
          const jid = msg.key?.remoteJid || '';
          const altJid = msg.key?.remoteJidAlt || '';
          if (!jid || jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@newsletter')) continue;
          const phone = extractPhoneFromJid(jid, altJid);
          if (!phone) continue;
          const body = extractTextFromMessage(msg);
          if (!body) continue;
          await incomingHandler({
            jid: String(altJid).endsWith('@s.whatsapp.net') ? altJid : jid,
            phone,
            pushName: msg.pushName || null,
            body,
            fromMe: Boolean(msg.key?.fromMe),
            waMessageId: msg.key?.id || null,
          });
        } catch { /* ignore individual malformed message */ }
      }
    });

    return getWaSession();
  } catch (err) {
    sessionState.status = 'disconnected';
    sessionState.qr = null;
    sessionState.lastError = err?.message || 'Gagal memulai koneksi WhatsApp';
    emitSession();
    return getWaSession();
  } finally {
    connecting = false;
  }
}

export async function logoutWa() {
  try {
    if (sock) {
      await sock.logout().catch(() => {});
    }
  } finally {
    cleanupSocket();
    clearSessionDir();
    reconnectAttempts = 0;
    sessionState.status = 'disconnected';
    sessionState.qr = null;
    sessionState.phone = null;
    sessionState.name = null;
    sessionState.lastError = null;
    emitSession();
  }
  return getWaSession();
}

export async function sendWaText(phone, text) {
  if (!isWaConnected()) {
    throw new Error('WhatsApp belum terhubung. Scan QR code di WhatsApp Center terlebih dahulu.');
  }
  const jid = toJid(phone);
  if (!jid) throw new Error('Nomor WhatsApp tidak valid.');
  const sent = await sock.sendMessage(jid, { text: String(text || '') });
  return { jid, waMessageId: sent?.key?.id || null };
}

export async function sendWaDocument(phone, buffer, fileName, mimetype = 'application/pdf', caption = '') {
  if (!isWaConnected()) {
    throw new Error('WhatsApp belum terhubung. Scan QR code di WhatsApp Center terlebih dahulu.');
  }
  const jid = toJid(phone);
  if (!jid) throw new Error('Nomor WhatsApp tidak valid.');
  const sent = await sock.sendMessage(jid, {
    document: buffer,
    fileName: fileName || 'Nota.pdf',
    mimetype,
    caption: caption ? String(caption) : undefined,
  });
  return { jid, waMessageId: sent?.key?.id || null };
}

export function restoreWaSessionIfExists() {
  const credsPath = path.join(SESSION_DIR, 'creds.json');
  if (fs.existsSync(credsPath)) {
    connectWa().catch(() => {});
  }
}
