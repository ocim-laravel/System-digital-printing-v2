import React, { useEffect, useMemo, useRef, useState } from 'react';
type XlsxModule = typeof import('xlsx-js-style');
import {
  AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Download, FileSpreadsheet,
  FileText, FileUp, Paperclip, Trash2, UploadCloud, UserRound, X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Customer, Finishing, Product } from '../lib/types';
import { rp, todayISO } from '../lib/format';
import { Badge, Button, Field, Modal } from './ui';

let xlsxPromise: Promise<XlsxModule> | null = null;
const loadXlsx = (): Promise<XlsxModule> => {
  if (!xlsxPromise) xlsxPromise = import('xlsx-js-style');
  return xlsxPromise;
};

const TEMPLATE_HEADERS = ['Nama_Item', 'Produk_Bahan', 'Panjang_cm', 'Lebar_cm', 'Qty', 'Finishing', 'Catatan_Item'];
const ALLOWED_IMPORT = /\.(xlsx|xls|csv)$/i;
const ALLOWED_DESIGN = /\.(png|jpe?g|webp|gif|tif|tiff|pdf|psd|ai|cdr|zip|rar|svg)$/i;

interface Attachment {
  url: string;
  name: string;
  stored_name?: string;
  size?: number;
  mime?: string;
}

interface ImportRow {
  key: string;
  nama_item: string;
  product_id: number | null;
  product_raw: string;
  panjang_cm: number;
  lebar_cm: number;
  qty: number;
  finishing_id: number | null;
  finishing_raw: string;
  notes: string;
}

interface References {
  products: Product[];
  finishings: Finishing[];
  max_import_file_mb: number;
  max_design_file_mb: number;
}

const normalizeName = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

const sanitizeFilePart = (value: unknown, fallback = 'Pelanggan') => {
  const cleaned = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
};

const toNumber = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? '').replace(/[^0-9,.-]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
};

const cellText = (value: unknown) => String(value ?? '').trim();

const buildTemplate = (XLSX: XlsxModule, products: Product[], finishings: Finishing[]) => {
  const wb = XLSX.utils.book_new();

  const headerStyle = {
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
    fill: { patternType: 'solid', fgColor: { rgb: '0D9488' } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: {
      top: { style: 'thin', color: { rgb: '0F766E' } },
      bottom: { style: 'thin', color: { rgb: '0F766E' } },
      left: { style: 'thin', color: { rgb: '0F766E' } },
      right: { style: 'thin', color: { rgb: '0F766E' } },
    },
  };
  const exampleStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: 'FEF3C7' } },
    font: { italic: true, color: { rgb: '92400E' }, sz: 10.5 },
    alignment: { vertical: 'center', wrapText: true },
    border: {
      top: { style: 'thin', color: { rgb: 'F59E0B' } },
      bottom: { style: 'thin', color: { rgb: 'F59E0B' } },
      left: { style: 'thin', color: { rgb: 'F59E0B' } },
      right: { style: 'thin', color: { rgb: 'F59E0B' } },
    },
  };
  const exampleLabelStyle = {
    ...exampleStyle,
    font: { bold: true, italic: true, color: { rgb: 'B45309' }, sz: 10.5 },
  };

  const exampleRow = [
    'CONTOH: Spanduk Promo (hapus baris ini)',
    'Spanduk Flexi China',
    300,
    100,
    2,
    'Mata Ayam',
    'Warna dominan merah',
  ];
  const templateSheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, exampleRow]);
  TEMPLATE_HEADERS.forEach((_header, index) => {
    const address = XLSX.utils.encode_cell({ r: 0, c: index });
    if (templateSheet[address]) templateSheet[address].s = headerStyle;
  });
  exampleRow.forEach((_value, index) => {
    const address = XLSX.utils.encode_cell({ r: 1, c: index });
    if (templateSheet[address]) templateSheet[address].s = index === 0 ? exampleLabelStyle : exampleStyle;
  });
  templateSheet['!rows'] = [{ hpt: 30 }, { hpt: 24 }];
  templateSheet['!cols'] = [
    { wch: 38 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 24 }, { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, templateSheet, 'Template_Order');

  const refRows: Array<Array<string | number>> = [
    ['PRODUK / BAHAN', 'KATEGORI', 'SATUAN', 'HARGA SATUAN'],
    ...products.map((product) => [product.name, product.category, product.unit, Number(product.price)]),
    [],
    ['FINISHING', 'SATUAN HARGA', 'HARGA', ''],
    ...finishings.map((finishing) => [finishing.name, finishing.price_unit, Number(finishing.price), '']),
  ];
  const refSheet = XLSX.utils.aoa_to_sheet(refRows);
  for (const rowIndex of [0, refRows.findIndex((row) => row[0] === 'FINISHING')]) {
    if (rowIndex < 0) continue;
    for (let column = 0; column < 4; column += 1) {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: column });
      if (refSheet[address]) refSheet[address].s = headerStyle;
    }
  }
  refSheet['!cols'] = [{ wch: 34 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, refSheet, 'Referensi_Database');

  const guide = XLSX.utils.aoa_to_sheet([
    ['PETUNJUK PENGISIAN TEMPLAT IMPORT'],
    ['1. Jangan mengubah nama header kolom pada baris pertama.'],
    ['2. Baris berwarna kuning adalah contoh. Hapus atau timpa baris tersebut sebelum file diunggah.'],
    ['3. Format ukuran memakai angka dalam satuan sentimeter (cm), misal 100 x 200 untuk produk meteran. Isi 0 jika produk satuan (pcs).'],
    ['4. Nama/Kode Bahan dan Finishing harus sesuai dengan sheet "Referensi_Database" (huruf besar/kecil bebas).'],
    ['5. Harga satuan dan subtotal TIDAK diisi manual — sistem menghitung otomatis dari master database.'],
  ]);
  guide['!cols'] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(wb, guide, 'Petunjuk');

  return wb;
};

const downloadBlob = (content: BlobPart, filename: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function ImportOrderModal({
  open, onClose, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (orderId: number) => void;
}) {
  const toast = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [refs, setRefs] = useState<References | null>(null);
  const [loading, setLoading] = useState(false);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerOpen, setCustomerOpen] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importFileSize, setImportFileSize] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [designNote, setDesignNote] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const designInput = useRef<HTMLInputElement>(null);
  const customerBoxRef = useRef<HTMLDivElement>(null);

  const maxImportMb = refs?.max_import_file_mb || 5;
  const maxDesignMb = refs?.max_design_file_mb || 50;
  const customer = customers.find((item) => item.id === customerId);
  const customerName = customer?.company || customer?.name || '';

  const customerLabel = (item: Customer) => `${item.name}${item.company ? ` • ${item.company}` : ''} • ${item.phone}`;

  const filteredCustomers = useMemo(() => {
    const needle = normalizeName(customerId ? '' : customerQuery);
    if (!needle) return customers.slice(0, 12);
    return customers.filter((item) => {
      const haystack = normalizeName(`${item.name} ${item.company || ''} ${item.phone} ${item.code || ''}`);
      return haystack.includes(needle);
    }).slice(0, 12);
  }, [customers, customerId, customerQuery]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setCustomerId('');
    setCustomerQuery('');
    setCustomerOpen(false);
    setDeadline('');
    setRows([]);
    setImportFileName('');
    setImportFileSize(0);
    setDesignNote('');
    setAttachments([]);
    setDragging(false);
    setLoading(true);
    Promise.all([
      api<{ customers: Customer[] }>('/api/customers'),
      api<References>('/api/orders/import-references'),
    ]).then(([customerData, referenceData]) => {
      setCustomers(customerData.customers || []);
      setRefs({
        products: referenceData.products || [],
        finishings: referenceData.finishings || [],
        max_import_file_mb: Number(referenceData.max_import_file_mb) || 5,
        max_design_file_mb: Number(referenceData.max_design_file_mb) || 50,
      });
      const next = new Date();
      next.setDate(next.getDate() + 5);
      setDeadline(next.toISOString().slice(0, 10));
    }).catch((error) => {
      toast.error('Gagal memuat referensi import', (error as Error).message);
    }).finally(() => setLoading(false));
  }, [open, toast]);

  useEffect(() => {
    if (!customerOpen) return;
    const handler = (event: MouseEvent) => {
      if (customerBoxRef.current && !customerBoxRef.current.contains(event.target as Node)) {
        setCustomerOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [customerOpen]);

  const matchProduct = (text: string) => {
    const needle = normalizeName(text);
    if (!needle || !refs) return null;
    return refs.products.find((product) => normalizeName(product.name) === needle)
      || refs.products.find((product) => {
        const name = normalizeName(product.name);
        return name.includes(needle) || needle.includes(name);
      })
      || null;
  };

  const matchFinishing = (text: string) => {
    const needle = normalizeName(text);
    if (!needle || !refs) return null;
    return refs.finishings.find((finishing) => normalizeName(finishing.name) === needle)
      || refs.finishings.find((finishing) => {
        const name = normalizeName(finishing.name);
        return name.includes(needle) || needle.includes(name);
      })
      || null;
  };

  const templateFileBase = () => `Template_Order_${sanitizeFilePart(customerName)}_${todayISO()}`;

  const downloadTemplate = async (kind: 'xlsx' | 'csv') => {
    if (!customer) return toast.warning('Pilih pelanggan dulu', 'Nama file templat mengikuti pelanggan yang dipilih.');
    if (!refs) return toast.warning('Referensi belum siap', 'Tunggu data master selesai dimuat.');
    try {
      const XLSX = await loadXlsx();
      const wb = buildTemplate(XLSX, refs.products, refs.finishings);
      const filename = `${templateFileBase()}.${kind}`;
      if (kind === 'xlsx') {
        const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        downloadBlob(data, filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } else {
        const csv = `\uFEFF${XLSX.utils.sheet_to_csv(wb.Sheets['Template_Order'])}`;
        downloadBlob(csv, filename, 'text/csv;charset=utf-8;');
      }
      toast.success('Templat diunduh', filename);
    } catch (error) {
      toast.error('Gagal mengunduh templat', (error as Error).message);
    }
  };

  const parseFile = async (file: File) => {
    if (!ALLOWED_IMPORT.test(file.name)) {
      return toast.error('Format file tidak didukung', 'Gunakan file .xlsx, .xls, atau .csv.');
    }
    if (file.size > maxImportMb * 1024 * 1024) {
      return toast.error('Ukuran file terlalu besar', `Ukuran file melebihi batas maksimal (${maxImportMb} MB) yang diatur Super Admin.`);
    }
    try {
      const buffer = await file.arrayBuffer();
      const XLSX = await loadXlsx();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) throw new Error('File tidak memiliki sheet data.');
      const sheet = workbook.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const parsed: ImportRow[] = rawRows.map((row, index) => {
        const entries = Object.entries(row).map(([key, value]) => [normalizeName(key), value] as const);
        const pick = (...keys: string[]) => {
          const found = entries.find(([key]) => keys.includes(key));
          return found ? found[1] : '';
        };
        const productRaw = cellText(pick('produkbahan', 'produk', 'bahan'));
        const finishingRaw = cellText(pick('finishing'));
        const product = matchProduct(productRaw);
        const finishing = matchFinishing(finishingRaw);
        const productName = cellText(pick('namaitem', 'nama', 'item')) || product?.name || productRaw;
        return {
          key: `row-${index}-${Date.now()}`,
          nama_item: productName,
          product_id: product?.id ?? null,
          product_raw: productRaw,
          panjang_cm: toNumber(pick('panjangcm', 'panjang')),
          lebar_cm: toNumber(pick('lebarcm', 'lebar')),
          qty: Math.max(1, Math.floor(toNumber(pick('qty', 'jumlah')) || 1)),
          finishing_id: finishing?.id ?? null,
          finishing_raw: finishingRaw,
          notes: cellText(pick('catatanitem', 'catatan')),
        };
      }).filter((row) => (
        !row.nama_item.trim().toUpperCase().startsWith('CONTOH')
        && (row.nama_item || row.product_raw || row.panjang_cm || row.lebar_cm || row.qty > 1 || row.finishing_raw || row.notes)
      ));

      if (!parsed.length) throw new Error('File tidak memiliki baris item. Isi minimal satu baris pada templat.');
      setRows(parsed);
      setImportFileName(file.name);
      setImportFileSize(file.size);
      setStep(2);
      toast.success('File terbaca', `${parsed.length} baris item siap dipreview.`);
    } catch (error) {
      toast.error('Gagal membaca file', (error as Error).message);
    }
  };

  const handleImportInput = (files: FileList | null) => {
    const file = files?.[0];
    if (file) parseFile(file);
  };

  const lineInfo = (row: ImportRow) => {
    const product = refs?.products.find((item) => item.id === Number(row.product_id)) || null;
    const finishing = refs?.finishings.find((item) => item.id === Number(row.finishing_id)) || null;
    const isMeter = product?.category === 'meteran';
    const widthM = row.panjang_cm / 100;
    const heightM = row.lebar_cm / 100;
    const qty = Math.max(1, Math.floor(row.qty || 1));
    const unitPrice = product ? Number(product.price) : 0;
    const base = product
      ? isMeter ? widthM * heightM * qty * unitPrice : qty * unitPrice
      : 0;
    const finishingCost = finishing
      ? finishing.price_unit === 'm2' ? widthM * heightM * qty * Number(finishing.price) : qty * Number(finishing.price)
      : 0;
    const finishingInvalid = Boolean(row.finishing_raw) && !finishing;
    const sizeInvalid = Boolean(product) && isMeter && (row.panjang_cm <= 0 || row.lebar_cm <= 0);
    return {
      product,
      finishing,
      unitPrice,
      subtotal: Math.round((base + finishingCost) * 100) / 100,
      invalid: !product || finishingInvalid || sizeInvalid,
      finishingInvalid,
      sizeInvalid,
    };
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let invalid = 0;
    for (const row of rows) {
      const info = lineInfo(row);
      if (info.invalid) invalid += 1;
      subtotal += info.subtotal;
    }
    return { subtotal: Math.round(subtotal * 100) / 100, invalid };
  }, [rows, refs]);

  const updateRow = (key: string, patch: Partial<ImportRow>) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const chooseProduct = (row: ImportRow, value: string) => {
    const product = refs?.products.find((item) => item.id === Number(value)) || null;
    updateRow(row.key, {
      product_id: product?.id ?? null,
      product_raw: product?.name || '',
      nama_item: row.nama_item.trim() ? row.nama_item : (product?.name || ''),
    });
  };

  const chooseFinishing = (row: ImportRow, value: string) => {
    const finishing = refs?.finishings.find((item) => item.id === Number(value)) || null;
    updateRow(row.key, {
      finishing_id: finishing?.id ?? null,
      finishing_raw: finishing?.name || '',
    });
  };

  const uploadDesigns = async (files: FileList | null) => {
    if (!files || !files.length) return;
    if (!customer) return toast.warning('Pilih pelanggan dulu');
    setUploading(true);
    const uploaded: Attachment[] = [];
    for (const file of Array.from(files)) {
      if (!ALLOWED_DESIGN.test(file.name)) {
        toast.error('Format materi tidak didukung', `${file.name} dilewati.`);
        continue;
      }
      if (file.size > maxDesignMb * 1024 * 1024) {
        toast.error('File materi terlalu besar', `${file.name} melebihi ${maxDesignMb} MB.`);
        continue;
      }
      try {
        const form = new FormData();
        form.append('file', file);
        form.append('customer_name', customerName || 'Pelanggan');
        const data = await api<{ attachment: Attachment }>('/api/orders/upload-design', { method: 'POST', body: form });
        uploaded.push(data.attachment);
      } catch (error) {
        toast.error('Gagal mengunggah materi', (error as Error).message);
      }
    }
    if (uploaded.length) {
      setAttachments((prev) => [...prev, ...uploaded].slice(0, 20));
      toast.success('Materi terunggah', `${uploaded.length} file disimpan dengan prefiks nama pelanggan.`);
    }
    setUploading(false);
    if (designInput.current) designInput.current.value = '';
  };

  const save = async () => {
    if (!customerId) return toast.warning('Pelanggan belum dipilih');
    if (!rows.length) return toast.warning('Belum ada item untuk disimpan');
    if (totals.invalid > 0) return toast.warning('Masih ada baris bermasalah', 'Perbaiki baris merah pada tabel preview.');
    setSaving(true);
    try {
      const data = await api<{ order: { id: number; no_nota: string } }>('/api/orders/bulk-import', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId,
          deadline: deadline || null,
          design_notes: designNote,
          import_file_size: importFileSize,
          attachments: attachments.map((file) => ({
            url: file.url, name: file.name, size: file.size, mime: file.mime,
          })),
          items: rows.map((row) => ({
            product_id: row.product_id,
            product_name: row.product_raw,
            name: row.nama_item,
            finishing_id: row.finishing_id,
            finishing_name: row.finishing_raw,
            width_cm: row.panjang_cm,
            height_cm: row.lebar_cm,
            qty: row.qty,
            notes: row.notes,
          })),
        }),
      });
      toast.success('Import berhasil', `Nota ${data.order.no_nota} dibuat dan masuk antrean desain.`);
      onSaved(data.order.id);
      onClose();
    } catch (error) {
      toast.error('Gagal menyimpan import', (error as Error).message);
    } finally { setSaving(false); }
  };

  const footer = (
    <>
      {step === 1 && (
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button icon={<FileUp size={16} />} onClick={() => importInput.current?.click()}>Pilih File Import</Button>
        </>
      )}
      {step === 2 && (
        <>
          <Button variant="secondary" icon={<ChevronLeft size={16} />} onClick={() => setStep(1)}>Kembali</Button>
          <Button icon={<ChevronRight size={16} />} disabled={totals.invalid > 0} onClick={() => setStep(3)}>Lanjut Materi Desain</Button>
        </>
      )}
      {step === 3 && (
        <>
          <Button variant="secondary" icon={<ChevronLeft size={16} />} onClick={() => setStep(2)}>Kembali</Button>
          <Button icon={<Check size={16} />} loading={saving} onClick={save}>Simpan & Buat Order</Button>
        </>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Import Order dari Excel / CSV"
      subtitle="Buat banyak item sekaligus. Harga dihitung otomatis dari master database."
      footer={footer}
    >
      <div className="stack">
        <div className="import-steps">
          <div className={`import-step ${step === 1 ? 'active' : step > 1 ? 'done' : ''}`}>
            <span>1</span><div><strong>Setup & Templat</strong><small>Pelanggan, deadline, file</small></div>
          </div>
          <div className={`import-step ${step === 2 ? 'active' : step > 2 ? 'done' : ''}`}>
            <span>2</span><div><strong>Preview & Harga</strong><small>Cek item dan subtotal</small></div>
          </div>
          <div className={`import-step ${step === 3 ? 'active' : ''}`}>
            <span>3</span><div><strong>Materi & Simpan</strong><small>Lampiran desain</small></div>
          </div>
        </div>

        {loading && <div className="import-loading">Memuat pelanggan & referensi database...</div>}

        {!loading && step === 1 && (
          <>
            <div className="form-grid g-2">
              <Field label="Pelanggan" required hint="Klik kolom untuk melihat daftar, atau ketik nama / perusahaan / nomor HP.">
                <div className="customer-combobox" ref={customerBoxRef}>
                  <div className={`customer-combobox-input ${customerOpen ? 'open' : ''}`}>
                    <input
                      className="input"
                      placeholder="Cari nama / perusahaan / nomor HP..."
                      value={customerQuery}
                      onFocus={() => setCustomerOpen(true)}
                      onClick={() => setCustomerOpen(true)}
                      onChange={(event) => {
                        const value = event.target.value;
                        setCustomerQuery(value);
                        const match = customers.find((item) => (
                          customerLabel(item) === value || item.name === value || item.phone === value || item.code === value
                        ));
                        setCustomerId(match ? match.id : '');
                        setCustomerOpen(true);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          setCustomerOpen(false);
                          return;
                        }
                        if (event.key === 'Enter' && customerOpen && filteredCustomers.length) {
                          event.preventDefault();
                          const picked = filteredCustomers[0];
                          setCustomerId(picked.id);
                          setCustomerQuery(customerLabel(picked));
                          setCustomerOpen(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="customer-combobox-toggle"
                      aria-label="Buka daftar pelanggan"
                      onClick={() => setCustomerOpen((value) => !value)}
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                  {customerOpen && (
                    <div className="customer-dropdown" role="listbox">
                      {filteredCustomers.length === 0 ? (
                        <div className="customer-dropdown-empty">Pelanggan tidak ditemukan. Coba kata kunci lain.</div>
                      ) : filteredCustomers.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={customerId === item.id}
                          className={`customer-option ${customerId === item.id ? 'selected' : ''}`}
                          onClick={() => {
                            setCustomerId(item.id);
                            setCustomerQuery(customerLabel(item));
                            setCustomerOpen(false);
                          }}
                        >
                          <span className="customer-option-avatar">{item.name.slice(0, 1)}</span>
                          <span className="customer-option-text">
                            <strong>{item.company || item.name}</strong>
                            <small>{item.name} • {item.phone}</small>
                          </span>
                          <Badge tone={item.category === 'prioritas' ? 'amber' : item.category === 'reseller' ? 'indigo' : 'gray'}>{item.category}</Badge>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </Field>
              <Field label="Deadline produksi" hint="Tanggal order harus selesai.">
                <input className="input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
              </Field>
            </div>

            {customer && (
              <div className="import-customer">
                <div className="import-customer-avatar">{customer.name.slice(0, 1)}</div>
                <div>
                  <strong>{customer.company || customer.name}</strong>
                  <span>{customer.name} • {customer.phone}</span>
                </div>
                <Badge tone={customer.category === 'prioritas' ? 'amber' : customer.category === 'reseller' ? 'indigo' : 'gray'}>{customer.category}</Badge>
              </div>
            )}

            <section className="import-panel">
              <div className="import-panel-head">
                <div>
                  <h4><FileSpreadsheet size={17} /> Templat Import</h4>
                  <p>Unduh templat, isi item, lalu unggah kembali. Nama file mengikuti pelanggan.</p>
                </div>
                <Badge tone={customer ? 'green' : 'gray'}>{customer ? 'Siap diunduh' : 'Pilih pelanggan'}</Badge>
              </div>
              <div className="import-template-actions">
                <Button variant="secondary" size="sm" icon={<Download size={15} />} disabled={!customer || !refs} onClick={() => downloadTemplate('xlsx')}>
                  Templat .xlsx
                </Button>
                <Button variant="secondary" size="sm" icon={<Download size={15} />} disabled={!customer || !refs} onClick={() => downloadTemplate('csv')}>
                  Templat .csv
                </Button>
                {customer && <span className="import-filename">{templateFileBase()}.xlsx</span>}
              </div>
              <p className="muted small">Kolom: {TEMPLATE_HEADERS.join(' • ')}. Sheet “Referensi_Database” berisi daftar produk, bahan, dan finishing yang valid.</p>
              <ul className="import-template-notes">
                <li>Jangan mengubah nama header kolom pada baris pertama.</li>
                <li>Format ukuran menggunakan angka dalam satuan sentimeter (cm), misal <b>100 x 200</b> (untuk produk meteran) atau <b>0</b> jika produk satuan (pcs).</li>
                <li>Nama/Kode Bahan dan Finishing harus sesuai dengan master data di sistem (disediakan sheet ke-2 pada file .xlsx sebagai daftar referensi Bahan &amp; Finishing yang valid).</li>
              </ul>
            </section>

            <section
              className={`dropzone ${dragging ? 'dragging' : ''}`}
              onClick={() => importInput.current?.click()}
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                handleImportInput(event.dataTransfer.files);
              }}
            >
              <UploadCloud size={32} />
              <strong>Taruh file Excel / CSV di sini</strong>
              <span>atau klik untuk memilih file</span>
              <small>Format .xlsx, .xls, .csv • maksimal {maxImportMb} MB (diatur Super Admin)</small>
              <input
                ref={importInput}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={(event) => { handleImportInput(event.target.files); event.target.value = ''; }}
              />
            </section>
          </>
        )}

        {!loading && step === 2 && (
          <>
            <div className="import-summary">
              <div><span>File</span><strong>{importFileName || '—'}</strong></div>
              <div><span>Baris</span><strong>{rows.length}</strong></div>
              <div><span>Bermasalah</span><strong className={totals.invalid ? 'text-danger' : 'text-green'}>{totals.invalid}</strong></div>
              <div><span>Subtotal</span><strong>{rp(totals.subtotal)}</strong></div>
            </div>

            {totals.invalid > 0 && (
              <div className="import-warning">
                <AlertTriangle size={17} />
                <span>{totals.invalid} baris belum cocok dengan master database. Pilih produk/finishing pada baris merah sebelum melanjutkan.</span>
              </div>
            )}

            <div className="table-wrap">
              <table className="table import-table">
                <thead>
                  <tr>
                    <th>Nama Item</th>
                    <th>Produk / Bahan</th>
                    <th>P × L (cm)</th>
                    <th>Qty</th>
                    <th>Finishing</th>
                    <th>Harga Satuan</th>
                    <th>Subtotal</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const info = lineInfo(row);
                    return (
                      <tr key={row.key} className={info.invalid ? 'import-row-invalid' : ''}>
                        <td>
                          <input className="input input-xs" value={row.nama_item} onChange={(event) => updateRow(row.key, { nama_item: event.target.value })} />
                          {row.notes && <div className="cell-sub">{row.notes}</div>}
                        </td>
                        <td>
                          <select className={`input select-xs ${!info.product ? 'input-invalid' : ''}`} value={row.product_id ?? ''} onChange={(event) => chooseProduct(row, event.target.value)}>
                            <option value="">{row.product_raw ? `Tidak cocok: ${row.product_raw}` : 'Pilih produk...'}</option>
                            {(refs?.products || []).map((product) => (
                              <option key={product.id} value={product.id}>{product.name}</option>
                            ))}
                          </select>
                          {!info.product && <div className="cell-sub text-danger">Produk belum cocok</div>}
                        </td>
                        <td>
                          <div className="import-size">
                            <input className={`input input-xs ${info.sizeInvalid ? 'input-invalid' : ''}`} type="number" min="0" step="0.1" value={row.panjang_cm} onChange={(event) => updateRow(row.key, { panjang_cm: toNumber(event.target.value) })} />
                            <span>×</span>
                            <input className={`input input-xs ${info.sizeInvalid ? 'input-invalid' : ''}`} type="number" min="0" step="0.1" value={row.lebar_cm} onChange={(event) => updateRow(row.key, { lebar_cm: toNumber(event.target.value) })} />
                          </div>
                          {info.sizeInvalid && <div className="cell-sub text-danger">Ukuran wajib diisi</div>}
                        </td>
                        <td><input className="input input-xs" type="number" min="1" step="1" value={row.qty} onChange={(event) => updateRow(row.key, { qty: Math.max(1, Math.floor(toNumber(event.target.value) || 1)) })} /></td>
                        <td>
                          <select className={`input select-xs ${info.finishingInvalid ? 'input-invalid' : ''}`} value={row.finishing_id ?? ''} onChange={(event) => chooseFinishing(row, event.target.value)}>
                            <option value="">{row.finishing_raw ? `Tidak cocok: ${row.finishing_raw}` : 'Tanpa finishing'}</option>
                            {(refs?.finishings || []).map((finishing) => (
                              <option key={finishing.id} value={finishing.id}>{finishing.name}</option>
                            ))}
                          </select>
                          {info.finishingInvalid && <div className="cell-sub text-danger">Finishing belum cocok</div>}
                        </td>
                        <td className="money">{info.product ? rp(info.unitPrice) : '—'}</td>
                        <td className="money"><strong>{info.product ? rp(info.subtotal) : '—'}</strong></td>
                        <td className="row-action">
                          <button className="icon-btn" title="Hapus baris" onClick={() => setRows((prev) => prev.filter((item) => item.key !== row.key))}><Trash2 size={15} /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted small">Harga satuan diambil dari master produk. Subtotal item meteran = P × L × Qty × harga; item satuan = Qty × harga. Backend akan menghitung ulang saat disimpan.</p>
          </>
        )}

        {!loading && step === 3 && (
          <>
            <div className="import-summary">
              <div><span>Pelanggan</span><strong>{customerName || '—'}</strong></div>
              <div><span>Item</span><strong>{rows.length}</strong></div>
              <div><span>Deadline</span><strong>{deadline || '—'}</strong></div>
              <div><span>Subtotal</span><strong>{rp(totals.subtotal)}</strong></div>
            </div>

            <Field label="Catatan materi desain" hint="Contoh: file logo sudah dikirim, warna dominan merah, minta preview sebelum cetak.">
              <textarea className="input textarea" rows={3} value={designNote} onChange={(event) => setDesignNote(event.target.value)} placeholder="Instruksi desain untuk tim desainer..." />
            </Field>

            <section className="import-panel">
              <div className="import-panel-head">
                <div>
                  <h4><Paperclip size={17} /> Lampiran Materi Desain</h4>
                  <p>File otomatis disimpan dengan nama: [timestamp]-[nama pelanggan]-[nama file].</p>
                </div>
                <Button variant="secondary" size="sm" icon={<FileUp size={15} />} loading={uploading} onClick={() => designInput.current?.click()}>
                  Tambah File
                </Button>
                <input
                  ref={designInput}
                  type="file"
                  multiple
                  hidden
                  accept=".png,.jpg,.jpeg,.webp,.gif,.tif,.tiff,.pdf,.psd,.ai,.cdr,.zip,.rar,.svg"
                  onChange={(event) => { uploadDesigns(event.target.files); }}
                />
              </div>
              <p className="muted small">Maksimal {maxDesignMb} MB per file (diatur Super Admin). Format: gambar, PDF, TIF, PSD, AI, CDR, ZIP.</p>
              {attachments.length === 0 ? (
                <div className="import-empty"><FileText size={20} /><span>Belum ada materi desain. Anda tetap bisa menyimpan order tanpa lampiran.</span></div>
              ) : (
                <div className="import-files">
                  {attachments.map((file) => (
                    <div key={file.url} className="import-file">
                      <FileText size={16} />
                      <div>
                        <strong>{file.name}</strong>
                        <small>{file.stored_name || file.url.split('/').pop()} • {file.size ? `${Math.ceil(file.size / 1024)} KB` : '—'}</small>
                      </div>
                      <button className="icon-btn" title="Hapus lampiran" onClick={() => setAttachments((prev) => prev.filter((item) => item.url !== file.url))}><X size={15} /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="import-ready">
              <UserRound size={18} />
              <div>
                <strong>Order siap dibuat</strong>
                <span>{rows.length} item untuk {customerName}. Total dihitung ulang di server sebelum disimpan.</span>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
