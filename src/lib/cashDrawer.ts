/**
 * Buka laci kasir (cash drawer) lewat printer thermal yang terhubung
 * menggunakan Web Serial API (Chrome / Edge desktop).
 *
 * Perangkat yang didukung: printer thermal ESC/POS dengan port serial/USB
 * yang mengekspos koneksi serial (mis. Epson TM-T82, Xprinter XP-58).
 */

type SerialPortLike = {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable?: {
    getWriter: () => {
      write: (data: Uint8Array) => Promise<void>;
      releaseLock?: () => void;
    };
  };
};

let cachedPort: SerialPortLike | null = null;

const DRAWER_KICK = new Uint8Array([
  0x1b, 0x40, // ESC @ — reset printer
  0x1b, 0x70, 0x00, 0x19, 0xfa, // ESC p 0 25 250 — pulse pin 0
]);

function serialApi(): { requestPort: () => Promise<SerialPortLike> } | null {
  const nav = navigator as unknown as { serial?: { requestPort: () => Promise<SerialPortLike> } };
  return nav.serial || null;
}

export function isCashDrawerSupported(): boolean {
  return Boolean(serialApi());
}

async function writePulse(port: SerialPortLike) {
  if (!port.writable) throw new Error('Printer tidak mendukung mode tulis serial.');
  const writer = port.writable.getWriter();
  try {
    await writer.write(DRAWER_KICK);
  } finally {
    writer.releaseLock?.();
  }
}

/**
 * Kirim perintah buka laci. Jika belum ada printer terpilih, browser akan
 * menampilkan dialog pemilihan port serial (butuh interaksi pengguna).
 */
export async function openCashDrawer(): Promise<{ ok: boolean; message: string }> {
  const serial = serialApi();
  if (!serial) {
    return {
      ok: false,
      message: 'Browser ini belum mendukung Web Serial. Gunakan Chrome/Edge desktop, atau tekan tombol buka laci manual di printer.',
    };
  }

  try {
    if (!cachedPort) {
      cachedPort = await serial.requestPort();
    }
    try {
      await cachedPort.open({ baudRate: 9600 });
    } catch (error) {
      // Port mungkin sudah terbuka dari sesi sebelumnya; lanjutkan menulis.
      const message = String((error as Error)?.message || error);
      if (!/already open|open/i.test(message)) throw error;
    }
    await writePulse(cachedPort);
    return { ok: true, message: 'Perintah buka laci terkirim ke printer.' };
  } catch (error) {
    cachedPort = null;
    return { ok: false, message: (error as Error)?.message || 'Gagal membuka laci kasir.' };
  }
}

/** Putuskan koneksi printer yang tersimpan (opsional saat logout). */
export async function releaseCashDrawer(): Promise<void> {
  if (!cachedPort) return;
  try { await cachedPort.close(); } catch { /* ignore */ }
  cachedPort = null;
}
