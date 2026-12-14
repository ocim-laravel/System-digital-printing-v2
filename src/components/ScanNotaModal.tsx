import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
type Html5QrcodeType = import('html5-qrcode').Html5Qrcode;
type Html5QrcodeModule = typeof import('html5-qrcode');
let qrcodePromise: Promise<Html5QrcodeModule> | null = null;
const loadQrCode = (): Promise<Html5QrcodeModule> => {
  if (!qrcodePromise) qrcodePromise = import('html5-qrcode');
  return qrcodePromise;
};
const SCAN_FORMATS = ['QR_CODE', 'CODE_128', 'CODE_39', 'CODE_93', 'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'ITF', 'CODABAR'] as const;
const scanFormats = (mod: Html5QrcodeModule) => SCAN_FORMATS.map((key) => mod.Html5QrcodeSupportedFormats[key]);
import {
  Camera, CameraOff, CheckCircle2, ExternalLink, Flashlight, History, ImagePlus,
  Keyboard, ReceiptText, RotateCcw, ScanBarcode, ScanLine, SwitchCamera, Volume2, VolumeX, Wrench, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAdvertising } from '../context/AdvertisingContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { parseScanInput, playScanBeep } from '../lib/barcode';
import type { AdvertisingOrder, Order } from '../lib/types';
import { rp } from '../lib/format';
import { Button, Modal, OrderStatusBadge, PaymentBadge } from './ui';
import { AdvStatusBadge } from '../pages/advertising/shared';

type ScanMode = 'scanner' | 'camera';

interface CameraOption {
  id: string;
  label: string;
}

interface RecentScan {
  id: string;
  kind: 'order' | 'advertising';
  code: string;
  title: string;
  subtitle: string;
  path: string;
}

interface ScanApiResponse {
  orders: Order[];
  exact: boolean;
  matched_by: string;
  normalized_query: string;
}

const RECENT_KEY = 'reffo_recent_scans_v1';
const AUTO_OPEN_KEY = 'reffo_scan_auto_open_v1';
const SOUND_KEY = 'reffo_scan_sound_v1';

function loadRecentScans(): RecentScan[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecentScan(entry: RecentScan) {
  try {
    const current = loadRecentScans().filter((item) => !(item.kind === entry.kind && item.id === entry.id));
    localStorage.setItem(RECENT_KEY, JSON.stringify([entry, ...current].slice(0, 5)));
  } catch {
    // ignore storage quota
  }
}

interface ScanNotaModalProps {
  open: boolean;
  onClose: () => void;
  initialQuery?: string;
  defaultMode?: ScanMode;
  pickupMode?: boolean;
  onPickOrder?: (order: Order) => void;
}

export default function ScanNotaModal({
  open,
  onClose,
  initialQuery = '',
  defaultMode = 'scanner',
  pickupMode = false,
  onPickOrder,
}: ScanNotaModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { orders: advOrders } = useAdvertising();
  const toast = useToast();

  const role = user?.role || 'admin';
  const isAdvOnly = role === 'advertising';
  const canFinance = ['super_admin', 'owner', 'admin'].includes(role);
  const canAdvertising = ['super_admin', 'owner', 'admin', 'advertising'].includes(role);

  const [mode, setMode] = useState<ScanMode>('scanner');
  const [code, setCode] = useState('');
  const [results, setResults] = useState<Order[]>([]);
  const [advResults, setAdvResults] = useState<AdvertisingOrder[]>([]);
  const [lastQuery, setLastQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [autoOpen, setAutoOpen] = useState<boolean>(() => localStorage.getItem(AUTO_OPEN_KEY) !== '0');
  const [soundOn, setSoundOn] = useState<boolean>(() => localStorage.getItem(SOUND_KEY) !== '0');
  const [recentScans, setRecentScans] = useState<RecentScan[]>(() => loadRecentScans());

  // Camera state
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [cameraId, setCameraId] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<Html5QrcodeType | null>(null);
  const readerIdRef = useRef(`reffo-scan-reader-${Math.random().toString(36).slice(2, 8)}`);
  const lastDecodedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const burstTimerRef = useRef<number | null>(null);
  const lastKeystrokeRef = useRef<{ at: number; fastCount: number }>({ at: 0, fastCount: 0 });
  const runLookupRef = useRef<(raw?: string, viaCamera?: boolean) => Promise<void>>(async () => {});

  const toggleAutoOpen = (next: boolean) => {
    setAutoOpen(next);
    try { localStorage.setItem(AUTO_OPEN_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try { localStorage.setItem(SOUND_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  };

  const orderTargetPath = useCallback(
    (order: Order) => (role === 'operator_cetak' ? `/operator/orders/${order.id}` : `/orders/${order.id}`),
    [role],
  );

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // ignore stop errors when stream already ended
    }
    try {
      instance.clear();
    } catch {
      // ignore clear errors
    }
  }, []);

  const jumpOrder = useCallback((order: Order, targetPath?: string) => {
    if (onPickOrder) {
      void stopCamera();
      onClose();
      onPickOrder(order);
      return;
    }
    const dest = targetPath || orderTargetPath(order);
    saveRecentScan({
      id: String(order.id),
      kind: 'order',
      code: order.no_nota,
      title: order.no_nota,
      subtitle: order.customer_name || 'Pelanggan',
      path: dest,
    });
    setRecentScans(loadRecentScans());
    void stopCamera();
    onClose();
    navigate(dest);
  }, [navigate, onClose, onPickOrder, orderTargetPath, stopCamera]);

  const jumpAdv = useCallback((spk: AdvertisingOrder) => {
    const dest = `/advertising/${spk.id}`;
    saveRecentScan({
      id: spk.id,
      kind: 'advertising',
      code: spk.spk_number,
      title: spk.spk_number,
      subtitle: spk.customer_company || spk.customer_name,
      path: dest,
    });
    setRecentScans(loadRecentScans());
    void stopCamera();
    onClose();
    navigate(dest);
  }, [navigate, onClose, stopCamera]);

  const runLookup = useCallback(async (rawInput?: string, viaCamera = false) => {
    const raw = (rawInput ?? code).trim();
    if (!raw) return;

    const parsed = parseScanInput(raw);
    const query = parsed.query || raw;
    setLastQuery(query);
    setCode(query);
    setLoading(true);

    try {
      // Check Advertising SPK/SJ matches locally when user has access
      let matchedAdv: AdvertisingOrder[] = [];
      if (canAdvertising && !pickupMode) {
        const lower = query.toLowerCase();
        if (parsed.kind === 'advertising_id') {
          matchedAdv = advOrders.filter((o) => o.id.toLowerCase() === lower);
        } else {
          matchedAdv = advOrders.filter((o) =>
            o.spk_number.toLowerCase().includes(lower)
            || (o.schedule.sj_number || '').toLowerCase().includes(lower)
            || o.customer_name.toLowerCase().includes(lower)
            || (o.customer_company || '').toLowerCase().includes(lower),
          );
        }
      }

      const exactAdv = matchedAdv.find((o) =>
        o.spk_number.toLowerCase() === query.toLowerCase()
        || (o.schedule.sj_number || '').toLowerCase() === query.toLowerCase()
        || (parsed.kind === 'advertising_id' && o.id.toLowerCase() === query.toLowerCase()),
      );

      if (exactAdv) {
        if (soundOn) playScanBeep('success');
        if (autoOpen) {
          toast.success('SPK ditemukan', `${exactAdv.spk_number} • ${exactAdv.customer_name}`);
          return jumpAdv(exactAdv);
        }
        setResults([]);
        setAdvResults([exactAdv]);
        return;
      }

      if (isAdvOnly && !pickupMode) {
        if (matchedAdv.length > 0) {
          if (soundOn) playScanBeep('success');
          if (matchedAdv.length === 1 && autoOpen) {
            toast.success('SPK ditemukan', `${matchedAdv[0].spk_number} • ${matchedAdv[0].customer_name}`);
            return jumpAdv(matchedAdv[0]);
          }
          setResults([]);
          setAdvResults(matchedAdv);
          if (viaCamera) {
            await stopCamera();
            setMode('scanner');
          }
        } else {
          if (soundOn) playScanBeep('error');
          setResults([]);
          setAdvResults([]);
          toast.warning('SPK tidak ditemukan', `Tidak ada SPK atau Surat Jalan dengan kode "${query}".`);
        }
        return;
      }

      const data = await api<ScanApiResponse>(`/api/orders/scan?code=${encodeURIComponent(raw)}`);
      let orders = data.orders || [];
      if (pickupMode && orders.length > 1) {
        const rank = (s: string) => (s === 'siap_diambil' ? 0 : s === 'selesai' ? 1 : 2);
        orders = [...orders].sort((a, b) => rank(a.status) - rank(b.status));
      }

      if (orders.length > 0 || matchedAdv.length > 0) {
        if (soundOn) playScanBeep('success');
        const readyList = pickupMode ? orders.filter((o) => o.status === 'siap_diambil') : [];
        const exactOrder = data.exact
          ? orders[0]
          : (pickupMode && readyList.length === 1 && matchedAdv.length === 0
            ? readyList[0]
            : (orders.length === 1 && matchedAdv.length === 0 ? orders[0] : null));
        if (exactOrder && autoOpen) {
          toast.success('Nota ditemukan', `${exactOrder.no_nota} • ${exactOrder.customer_name}`);
          return jumpOrder(exactOrder);
        }
        if (matchedAdv.length === 1 && orders.length === 0 && autoOpen) {
          toast.success('SPK ditemukan', `${matchedAdv[0].spk_number} • ${matchedAdv[0].customer_name}`);
          return jumpAdv(matchedAdv[0]);
        }
        setResults(orders);
        setAdvResults(matchedAdv);
        if (viaCamera) {
          await stopCamera();
          setMode('scanner');
        }
      } else {
        if (soundOn) playScanBeep('error');
        setResults([]);
        setAdvResults([]);
        toast.warning('Nota tidak ditemukan', `Tidak ada order dengan kode "${query}".`);
      }
    } catch (error) {
      if (soundOn) playScanBeep('error');
      toast.error('Gagal mencari nota', (error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [advOrders, autoOpen, canAdvertising, code, isAdvOnly, jumpAdv, jumpOrder, pickupMode, soundOn, stopCamera, toast]);

  useEffect(() => {
    runLookupRef.current = runLookup;
  }, [runLookup]);

  const startCamera = useCallback(async (preferredId?: string) => {
    await stopCamera();
    setCameraError('');
    setCameraBusy(true);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraBusy(false);
      setCameraError(
        window.isSecureContext === false
          ? 'Live kamera butuh HTTPS. Gunakan tombol "Ambil Foto / Pilih Gambar" di bawah untuk scan langsung lewat kamera HP.'
          : 'Browser tidak mendukung akses kamera langsung. Gunakan tombol "Ambil Foto / Pilih Gambar" di bawah.',
      );
      return;
    }

    try {
      const mod = await loadQrCode();
      const devices = await mod.Html5Qrcode.getCameras().catch(() => []);
      if (devices.length) {
        setCameras(devices.map((d, i) => ({ id: d.id, label: d.label || `Kamera ${i + 1}` })));
      }

      const rearCam = devices.find((d) => /back|rear|environment|belakang|wide/i.test(d.label));
      const targetCameraId = preferredId || cameraId || rearCam?.id || (devices.length === 1 ? devices[0].id : '');
      if (targetCameraId && targetCameraId !== cameraId) {
        setCameraId(targetCameraId);
      }

      const instance = new mod.Html5Qrcode(readerIdRef.current, {
        formatsToSupport: scanFormats(mod),
        verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      scannerRef.current = instance;

      const cameraConfig: string | MediaTrackConstraints = targetCameraId
        ? targetCameraId
        : { facingMode: { ideal: 'environment' } };

      await instance.start(
        cameraConfig,
        {
          fps: 12,
          aspectRatio: 1.333,
          qrbox: (viewW, viewH) => ({
            width: Math.max(180, Math.min(310, Math.round(viewW * 0.8))),
            height: Math.max(130, Math.min(220, Math.round(viewH * 0.68))),
          }),
        },
        (decodedText) => {
          const now = Date.now();
          if (decodedText === lastDecodedRef.current.text && now - lastDecodedRef.current.at < 2000) {
            return;
          }
          lastDecodedRef.current = { text: decodedText, at: now };
          void runLookupRef.current(decodedText, true);
        },
        () => {
          // ignore per-frame decode misses
        },
      );

      setCameraActive(true);
      try {
        const caps = instance.getRunningTrackCameraCapabilities();
        const torch = caps?.torchFeature?.();
        setTorchSupported(Boolean(torch?.isSupported?.()));
      } catch {
        setTorchSupported(false);
      }
    } catch (err) {
      await stopCamera();
      const message = err instanceof Error ? err.message : String(err);
      if (/NotAllowedError|Permission/i.test(message)) {
        setCameraError('Izin kamera ditolak browser. Izinkan akses kamera di pengaturan browser atau gunakan tombol "Ambil Foto / Pilih Gambar".');
      } else if (/NotFoundError|Requested device not found/i.test(message)) {
        setCameraError('Kamera tidak terdeteksi di perangkat ini. Anda tetap bisa scan lewat alat scanner kasir atau upload foto nota.');
      } else {
        setCameraError(`Kamera gagal dibuka (${message}). Gunakan tombol "Ambil Foto / Pilih Gambar" sebagai alternatif.`);
      }
    } finally {
      setCameraBusy(false);
    }
  }, [cameraId, stopCamera]);

  const toggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !cameraActive) return;
    try {
      const caps = instance.getRunningTrackCameraCapabilities();
      const torch = caps?.torchFeature?.();
      if (!torch?.isSupported?.()) return;
      const next = !torchOn;
      await torch.apply(next);
      setTorchOn(next);
    } catch {
      toast.warning('Lampu flash tidak dapat diaktifkan di perangkat ini');
    }
  };

  const switchCamera = async () => {
    if (cameras.length < 2) {
      await startCamera();
      return;
    }
    const idx = cameras.findIndex((c) => c.id === cameraId);
    const nextCam = cameras[(idx + 1) % cameras.length];
    setCameraId(nextCam.id);
    await startCamera(nextCam.id);
  };

  const handleImageFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setLoading(true);
    try {
      const tempId = `${readerIdRef.current}-file`;
      let host = document.getElementById(tempId);
      if (!host) {
        host = document.createElement('div');
        host.id = tempId;
        host.style.display = 'none';
        document.body.appendChild(host);
      }
      const mod = await loadQrCode();
      const fileScanner = new mod.Html5Qrcode(tempId, {
        formatsToSupport: scanFormats(mod),
        verbose: false,
      });
      const decoded = await fileScanner.scanFile(file, false);
      try { fileScanner.clear(); } catch { /* ignore */ }
      await runLookup(decoded, true);
    } catch {
      if (soundOn) playScanBeep('error');
      toast.warning('Barcode / QR tidak terbaca di gambar', 'Pastikan foto jelas, terang, dan kode QR/Barcode tidak terpotong.');
    } finally {
      setLoading(false);
    }
  };

  // Modal lifecycle
  useEffect(() => {
    if (!open) {
      if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
      void stopCamera();
      return;
    }

    setMode(defaultMode);
    setResults([]);
    setAdvResults([]);
    setLastQuery('');
    setCameraError('');
    setRecentScans(loadRecentScans());

    if (initialQuery) {
      setCode(initialQuery);
      void runLookupRef.current(initialQuery, false);
    } else {
      setCode('');
      if (defaultMode === 'scanner') {
        const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
        return () => window.clearTimeout(timer);
      }
    }
  }, [open, initialQuery, defaultMode, stopCamera]);

  // Start/stop camera when switching tabs
  useEffect(() => {
    if (!open) return;
    if (mode === 'camera') {
      const timer = window.setTimeout(() => { void startCamera(); }, 80);
      return () => {
        window.clearTimeout(timer);
        void stopCamera();
      };
    }
    void stopCamera();
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(focusTimer);
  }, [open, mode, startCamera, stopCamera]);

  const handleScannerInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    setCode(nextValue);

    const now = Date.now();
    const delta = now - lastKeystrokeRef.current.at;
    const isFast = delta > 0 && delta < 55;
    const fastCount = isFast ? lastKeystrokeRef.current.fastCount + 1 : 0;
    lastKeystrokeRef.current = { at: now, fastCount };

    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);

    // If a USB/Bluetooth barcode scanner blasts input without trailing Enter, auto-submit after 180ms idle
    if (fastCount >= 4 && nextValue.trim().length >= 5) {
      burstTimerRef.current = window.setTimeout(() => {
        void runLookupRef.current(nextValue, false);
      }, 180);
    }
  };

  const resetForNextScan = () => {
    setCode('');
    setResults([]);
    setAdvResults([]);
    setLastQuery('');
    if (mode === 'scanner') {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      void startCamera();
    }
  };

  const visibleRecentScans = pickupMode
    ? []
    : (isAdvOnly ? recentScans.filter((item) => item.kind === 'advertising') : recentScans);
  const totalMatches = results.length + advResults.length;

  return (
    <Modal
      open={open}
      onClose={() => { void stopCamera(); onClose(); }}
      title={pickupMode ? 'Scan QR Code & Barcode Serah Terima' : (isAdvOnly ? 'Scan SPK & Surat Jalan' : 'Scan Nota & Barcode')}
      subtitle={pickupMode
        ? 'Scan QR portal pelanggan atau barcode nomor nota untuk langsung membuka serah terima.'
        : (isAdvOnly
          ? 'Scan QR/Barcode Surat Jalan atau ketik nomor SPK Advertising.'
          : 'Bisa pakai kamera HP/webcam, alat barcode scanner kasir, atau ketik nomor nota.')}
      size="md"
      footer={(
        <>
          <Button variant="secondary" onClick={() => { void stopCamera(); onClose(); }}>Tutup</Button>
          {mode === 'scanner' && (
            <Button loading={loading} icon={<ScanLine size={15} />} onClick={() => runLookup()}>
              {isAdvOnly ? 'Cari SPK' : 'Cari Nota'}
            </Button>
          )}
        </>
      )}
    >
      <div className="stack">
        <div className="scan-mode-bar">
          <div className="scan-mode-tabs" role="tablist" aria-label="Metode scan nota">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'scanner'}
              className={`scan-tab ${mode === 'scanner' ? 'active' : ''}`}
              onClick={() => setMode('scanner')}
            >
              <ScanBarcode size={15} />
              <span>Scanner / No. Nota</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'camera'}
              className={`scan-tab ${mode === 'camera' ? 'active' : ''}`}
              onClick={() => setMode('camera')}
            >
              <Camera size={15} />
              <span>Kamera (QR & Barcode)</span>
            </button>
          </div>
          <button
            type="button"
            className={`icon-btn scan-sound-btn ${soundOn ? 'on' : ''}`}
            onClick={toggleSound}
            title={soundOn ? 'Suara beep aktif' : 'Suara beep nonaktif'}
            aria-label={soundOn ? 'Matikan suara scan' : 'Aktifkan suara scan'}
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>

        {mode === 'scanner' ? (
          <div className="stack-sm">
            <div className="scan-input-wrap">
              <ScanLine size={18} />
              <input
                ref={inputRef}
                className="input"
                value={code}
                onChange={handleScannerInputChange}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
                    void runLookup();
                  }
                }}
                placeholder={isAdvOnly
                  ? 'Scan QR Surat Jalan atau ketik misal SPK-ADV-001'
                  : 'Scan QR/Barcode nota atau ketik misal INV-260201-001'}
                autoComplete="off"
                autoCapitalize="characters"
              />
              {code && (
                <button
                  type="button"
                  className="scan-clear-btn"
                  onClick={resetForNextScan}
                  title="Hapus"
                  aria-label="Hapus input"
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="button"
                className="scan-inline-cam"
                onClick={() => setMode('camera')}
                title="Buka Kamera Scan"
                aria-label="Buka Kamera Scan"
              >
                <Camera size={16} />
              </button>
            </div>

            <div className="scan-kasir-status">
              <span className="scan-kasir-dot" />
              <span>
                <b>Alat Scan Kasir Siap</b> — Arahkan scanner USB/Bluetooth (1D/2D) ke barcode atau QR pada nota. Ketik manual nomor nota / nama pelanggan juga bisa.
              </span>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <div className="scan-camera-stage">
              <div id={readerIdRef.current} className="scan-camera-video" />
              {cameraActive && (
                <div className="scan-camera-overlay" aria-hidden="true">
                  <div className="scan-reticle">
                    <span className="scan-laser" />
                  </div>
                  <p>Arahkan kamera ke QR Code atau Barcode Nota</p>
                </div>
              )}
              {cameraBusy && (
                <div className="scan-camera-placeholder">
                  <Camera size={28} />
                  <strong>Membuka kamera…</strong>
                  <span>Mohon izinkan akses kamera pada perangkat Anda.</span>
                </div>
              )}
              {!cameraActive && !cameraBusy && cameraError && (
                <div className="scan-camera-placeholder is-error">
                  <CameraOff size={28} />
                  <strong>Kamera live tidak aktif</strong>
                  <span>{cameraError}</span>
                  <div className="scan-error-actions">
                    <Button size="sm" variant="secondary" icon={<RotateCcw size={14} />} onClick={() => startCamera()}>
                      Coba Lagi
                    </Button>
                    <Button size="sm" icon={<ImagePlus size={14} />} onClick={() => fileInputRef.current?.click()}>
                      Ambil Foto / Pilih Gambar
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="scan-camera-controls">
              {cameras.length > 1 && (
                <select
                  className="input scan-camera-select"
                  value={cameraId}
                  onChange={(e) => {
                    setCameraId(e.target.value);
                    void startCamera(e.target.value);
                  }}
                  aria-label="Pilih kamera"
                >
                  {cameras.map((cam) => (
                    <option key={cam.id} value={cam.id}>{cam.label}</option>
                  ))}
                </select>
              )}
              <Button size="sm" variant="secondary" icon={<SwitchCamera size={14} />} onClick={switchCamera}>
                Ganti Kamera
              </Button>
              {torchSupported && (
                <Button
                  size="sm"
                  variant={torchOn ? 'primary' : 'secondary'}
                  icon={<Flashlight size={14} />}
                  onClick={toggleTorch}
                >
                  {torchOn ? 'Flash Nyala' : 'Flash'}
                </Button>
              )}
              <Button
                size="sm"
                variant="soft"
                icon={<ImagePlus size={14} />}
                onClick={() => fileInputRef.current?.click()}
              >
                Foto / Galeri
              </Button>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleImageFile}
        />

        <div className="scan-prefs">
          <label className="scan-pref-check">
            <input
              type="checkbox"
              checked={autoOpen}
              onChange={(e) => toggleAutoOpen(e.target.checked)}
            />
            <span>Langsung buka order saat nomor nota cocok persis</span>
          </label>
          <span className="scan-shortcut-hint">
            <Keyboard size={12} /> Shortcut: <b>F2</b> / <b>Alt+S</b>
          </span>
        </div>

        {totalMatches > 0 && (
          <div className="scan-results">
            <div className="scan-results-head">
              <span>
                <CheckCircle2 size={14} /> {totalMatches} hasil ditemukan{lastQuery ? ` untuk "${lastQuery}"` : ''}
              </span>
              <button type="button" className="text-link" onClick={resetForNextScan}>
                Scan lagi
              </button>
            </div>

            {results.map((order) => (
              <div key={order.id} className="scan-result-card">
                <button
                  type="button"
                  className="scan-result-main"
                  onClick={() => jumpOrder(order)}
                >
                  <div>
                    <strong>{order.no_nota}</strong>
                    <span>{order.customer_name}{order.customer_company ? ` • ${order.customer_company}` : ''}</span>
                  </div>
                  <div className="scan-result-meta">
                    <OrderStatusBadge status={order.status} />
                    {canFinance && order.payment_status && <PaymentBadge status={order.payment_status} />}
                    {canFinance && typeof order.total === 'number' && <b>{rp(order.total)}</b>}
                  </div>
                </button>
                <div className="scan-result-actions">
                  {pickupMode ? (
                    <Button size="sm" variant="primary" onClick={() => jumpOrder(order)}>
                      Pilih Order
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" onClick={() => jumpOrder(order)}>
                        Detail Order
                      </Button>
                      {canFinance && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<ReceiptText size={13} />}
                          onClick={() => jumpOrder(order, `/nota/${order.nota_token || ''}`)}
                        >
                          Buka Nota
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {advResults.map((spk) => (
              <div key={spk.id} className="scan-result-card">
                <button
                  type="button"
                  className="scan-result-main"
                  onClick={() => jumpAdv(spk)}
                >
                  <div>
                    <strong><Wrench size={12} /> {spk.spk_number}</strong>
                    <span>{spk.customer_company || spk.customer_name} • {spk.location_address}</span>
                  </div>
                  <div className="scan-result-meta">
                    <AdvStatusBadge status={spk.status} />
                  </div>
                </button>
                <div className="scan-result-actions">
                  <Button size="sm" variant="primary" onClick={() => jumpAdv(spk)}>
                    Buka SPK
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<ExternalLink size={13} />}
                    onClick={() => { void stopCamera(); onClose(); navigate(`/advertising/${spk.id}/surat-jalan`); }}
                  >
                    Surat Jalan
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalMatches === 0 && visibleRecentScans.length > 0 && (
          <div className="scan-recent">
            <span className="scan-recent-title"><History size={13} /> Terakhir discan</span>
            <div className="scan-recent-list">
              {visibleRecentScans.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  className="scan-recent-chip"
                  onClick={() => {
                    void stopCamera();
                    onClose();
                    navigate(item.path);
                  }}
                >
                  <b>{item.title}</b>
                  <span>{item.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
