import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarDays, Compass, Copy, FileUp, Info, Package, Paperclip, Plus, Ruler, Sparkles, Trash2,
  UserPlus, Users, X,
} from 'lucide-react';
import { useAdvertising } from '../context/AdvertisingContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import type { Customer, Finishing, Order, Product } from '../lib/types';
import { fmtDate, rp, todayISO } from '../lib/format';
import { Button, Field, Modal, PageHeader, PageLoader } from '../components/ui';
import ImportOrderModal from '../components/ImportOrderModal';

interface DraftItem {
  uid: number;
  product_id: number | '';
  name: string;
  finishing_id: number | '';
  width_m: number | '';
  height_m: number | '';
  qty: number;
  unit_price: number;
  notes: string;
}

interface Attachment {
  url: string;
  name: string;
  size?: number;
  mime?: string;
}

const emptyItem = (uid: number): DraftItem => ({
  uid, product_id: '', name: '', finishing_id: '', width_m: '', height_m: '', qty: 1, unit_price: 0, notes: '',
});

const sizeText = (value: number | string) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value || 0));

export default function CreateOrderPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromSurveyId = searchParams.get('from_survey') || '';
  const repeatOrderId = searchParams.get('repeat') || '';
  const { getTask, getOrder: getAdvOrder, updateTaskStatus } = useAdvertising();
  const [surveyBanner, setSurveyBanner] = useState<{ code: string; label: string; customerHint?: string } | null>(null);
  const [repeatBanner, setRepeatBanner] = useState<string | null>(null);
  const surveyAppliedRef = useRef(false);
  const repeatAppliedRef = useRef(false);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [finishings, setFinishings] = useState<Finishing[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [priority, setPriority] = useState<'normal' | 'express'>('normal');
  const [deadline, setDeadline] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [brief, setBrief] = useState('');
  const [discount, setDiscount] = useState(0);
  const [taxPercent, setTaxPercent] = useState(0);
  const [dpAmount, setDpAmount] = useState(0);
  const [dpMethod, setDpMethod] = useState('Transfer');
  const [items, setItems] = useState<DraftItem[]>([emptyItem(1)]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [fileNote, setFileNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadingSurveyFiles, setUploadingSurveyFiles] = useState(false);
  const [customerModal, setCustomerModal] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', company: '', category: 'umum', address: '' });
  const [savingCustomer, setSavingCustomer] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([
      api<{ customers: Customer[] }>('/api/customers'),
      api<{ products: Product[] }>('/api/products'),
      api<{ finishings: Finishing[] }>('/api/finishings'),
      api<{ settings: Record<string, string> }>('/api/settings'),
    ]).then(([c, p, f, s]) => {
      setCustomers(c.customers);
      setProducts(p.products.filter((prod) => prod.active));
      setFinishings(f.finishings.filter((fin) => fin.active));
      setTaxPercent(Number(s.settings.tax_percent || 0));
      if (c.customers[0]) {
        setCustomerId(c.customers[0].id);
        setCustomerQuery(`${c.customers[0].name}${c.customers[0].company ? ` • ${c.customers[0].company}` : ''} • ${c.customers[0].phone}`);
      }
      const today = new Date();
      today.setDate(today.getDate() + 5);
      setDueDate(today.toISOString().slice(0, 10));
    }).catch((error) => toast.error('Gagal memuat data', error.message)).finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    if (loading || !fromSurveyId || surveyAppliedRef.current) return;
    const task = getTask(fromSurveyId);
    const advOrder = task ? undefined : getAdvOrder(fromSurveyId);
    if (!task && !advOrder) return;

    surveyAppliedRef.current = true;
    const sourceCustomerName = task?.customer_name || advOrder?.customer_name || '';
    const sourceCompany = task?.customer_company || advOrder?.customer_company || '';
    const sourcePhone = task?.customer_phone || advOrder?.customer_phone || '';
    const sourceAddress = task?.location_address || advOrder?.location_address || '';
    const sourceNotes = task?.survey_notes || task?.notes || advOrder?.survey_notes || '';
    const sourceCode = task?.code || advOrder?.spk_number || fromSurveyId;
    const sourceItems = task?.measured_items || advOrder?.items || [];
    const sourcePhotos = task ? (task.photos || []) : (advOrder?.photos || []).filter((p) => p.kind !== 'sketch');
    const sourceSketches = task ? (task.sketches || []) : (advOrder?.photos || []).filter((p) => p.kind === 'sketch');

    const matchedCustomer = customers.find((c) => {
      const phoneClean = sourcePhone.replace(/\D/g, '');
      const custPhoneClean = (c.phone || '').replace(/\D/g, '');
      return (
        (phoneClean && custPhoneClean && phoneClean === custPhoneClean) ||
        c.name.toLowerCase() === sourceCustomerName.toLowerCase() ||
        (sourceCompany && c.company && c.company.toLowerCase() === sourceCompany.toLowerCase())
      );
    });

    if (matchedCustomer) {
      setCustomerId(matchedCustomer.id);
      setCustomerQuery(`${matchedCustomer.name}${matchedCustomer.company ? ` • ${matchedCustomer.company}` : ''} • ${matchedCustomer.phone}`);
    } else if (sourceCustomerName) {
      setCustomerId('');
      setCustomerQuery('');
      setNewCustomer({
        name: sourceCustomerName,
        phone: sourcePhone,
        company: sourceCompany,
        category: 'umum',
        address: sourceAddress,
      });
    }

    const defaultMeteran = products.find((p) => p.category === 'meteran') || products[0];
    if (sourceItems.length > 0 && defaultMeteran) {
      const mapped: DraftItem[] = sourceItems.map((it, idx) => {
        const matKey = `${it.name} ${it.material || ''}`.toLowerCase();
        const bestProduct =
          products.find((p) => {
            const pName = p.name.toLowerCase();
            if (matKey.includes('one way') && pName.includes('one way')) return true;
            if ((matKey.includes('sticker') || matKey.includes('stiker') || matKey.includes('vinyl')) && pName.includes('sticker')) return true;
            if (matKey.includes('albatros') && pName.includes('albatros')) return true;
            if (matKey.includes('flexi') && pName.includes('flexi')) return true;
            return false;
          }) || defaultMeteran;

        return {
          uid: Date.now() + idx,
          product_id: bestProduct.id,
          name: it.name,
          finishing_id: '',
          width_m: Number(it.width_m) || 1,
          height_m: Number(it.height_m) || 1,
          qty: Math.max(1, Number(it.qty) || 1),
          unit_price: Number(bestProduct.price),
          notes: [it.material ? `Bahan: ${it.material}` : '', it.notes || ''].filter(Boolean).join(' • '),
        };
      });
      setItems(mapped);
    }

    if (advOrder?.deadline) setDeadline(advOrder.deadline);
    else if (task?.scheduled_date) setDeadline(task.scheduled_date);

    setBrief(`Hasil survei ${sourceCode} (${sourceCompany || sourceCustomerName}) — Lokasi: ${sourceAddress}`);
    setNotes(sourceNotes ? `[Ref ${sourceCode}] ${sourceNotes}` : `[Ref ${sourceCode}] Data ukuran diambil dari survei Advertising.`);
    if (sourcePhotos.length > 0 || sourceSketches.length > 0 || sourceItems.some((it) => Boolean(it.photo_url))) {
      setFileNote(`Terdapat ${sourcePhotos.length} foto dokumentasi & ${sourceSketches.length} sketsa media survei pada ${sourceCode} (PIC: ${task?.pic_name || advOrder?.pic_name || '-'}).`);
    }
    setSurveyBanner({
      code: sourceCode,
      label: task ? `Hasil Survei ${task.code}` : `SPK Advertising ${advOrder?.spk_number}`,
      customerHint: !matchedCustomer ? `${sourceCustomerName}${sourceCompany ? ` (${sourceCompany})` : ''} belum ada di daftar pelanggan — klik "Pelanggan Baru" bila ingin mendaftarkan.` : undefined,
    });

    // Konversi otomatis foto & sketsa survei ke lampiran file order cetak
    const candidates: Array<{ url: string; label: string }> = [];
    const seenUrls = new Set<string>();
    const pushCandidate = (url: string | undefined, label: string) => {
      if (!url || seenUrls.has(url)) return;
      seenUrls.add(url);
      candidates.push({ url, label });
    };

    sourceItems.forEach((it, idx) => {
      pushCandidate(it.photo_url, `Item-${idx + 1}-${it.name || 'Survei'}`);
    });
    sourcePhotos.forEach((ph, idx) => {
      pushCandidate(ph.data_url, ph.caption || ph.pin_label || `Foto-Survei-${idx + 1}`);
    });
    sourceSketches.forEach((sk, idx) => {
      pushCandidate(sk.data_url, sk.item_label || sk.caption || `Sketsa-Survei-${idx + 1}`);
    });

    if (candidates.length > 0) {
      setUploadingSurveyFiles(true);
      void (async () => {
        const uploadedList: Attachment[] = [];
        const extMap: Record<string, string> = {
          'image/png': '.png',
          'image/webp': '.webp',
          'image/gif': '.gif',
          'image/svg+xml': '.svg',
          'image/jpeg': '.jpg',
          'image/jpg': '.jpg',
        };
        for (const item of candidates.slice(0, 12)) {
          try {
            if (item.url.startsWith('/uploads/')) {
              uploadedList.push({ url: item.url, name: item.label });
              continue;
            }
            const res = await fetch(item.url);
            const blob = await res.blob();
            const mime = blob.type || 'image/jpeg';
            const ext = extMap[mime.toLowerCase()] || '.jpg';
            const safeLabel = item.label.replace(/[^\w.-]+/g, '-').slice(0, 50) || 'survei';
            const fileName = safeLabel.toLowerCase().endsWith(ext) ? safeLabel : `${safeLabel}${ext}`;
            const file = new File([blob], fileName, { type: mime });
            const form = new FormData();
            form.append('file', file);
            form.append('customer_name', sourceCustomerName || 'Survei');
            const uploaded = await api<{ attachment: Attachment }>('/api/orders/upload-design', {
              method: 'POST',
              body: form,
            });
            if (uploaded?.attachment?.url) {
              uploadedList.push(uploaded.attachment);
            }
          } catch {
            // Lewati gambar yang gagal diproses tanpa memblokir pembuatan order
          }
        }
        if (uploadedList.length > 0) {
          setAttachments((prev) => {
            const existing = new Set(prev.map((a) => a.url));
            const merged = [...prev];
            for (const att of uploadedList) {
              if (!existing.has(att.url)) merged.push(att);
            }
            return merged.slice(0, 20);
          });
        }
        setUploadingSurveyFiles(false);
      })();
    }
  }, [loading, fromSurveyId, getTask, getAdvOrder, customers, products]);

  useEffect(() => {
    if (loading || !repeatOrderId || fromSurveyId || repeatAppliedRef.current) return;
    repeatAppliedRef.current = true;
    let cancelled = false;
    api<{ order: Order }>(`/api/orders/${repeatOrderId}`)
      .then((res) => {
        if (cancelled || !res.order) return;
        const src = res.order;
        const matchedCustomer = customers.find((c) => Number(c.id) === Number(src.customer_id));
        if (matchedCustomer) {
          setCustomerId(matchedCustomer.id);
          setCustomerQuery(`${matchedCustomer.name}${matchedCustomer.company ? ` • ${matchedCustomer.company}` : ''} • ${matchedCustomer.phone}`);
        } else if (src.customer_name) {
          setCustomerId(src.customer_id);
          setCustomerQuery(`${src.customer_name}${src.customer_company ? ` • ${src.customer_company}` : ''} • ${src.customer_phone || ''}`);
        }
        setPriority(src.priority === 'express' ? 'express' : 'normal');
        setDiscount(Number(src.discount || 0));
        setTaxPercent(Number(src.tax_percent || 0));
        setBrief(src.design_brief || '');
        setNotes(src.notes ? `[Repeat ${src.no_nota}] ${src.notes}` : `[Repeat dari ${src.no_nota}]`);
        setFileNote(src.customer_file_note || '');
        if (Array.isArray(src.items) && src.items.length > 0) {
          setItems(src.items.map((it, idx) => ({
            uid: Date.now() + idx,
            product_id: Number(it.product_id) || '',
            name: it.name,
            finishing_id: it.finishing_id ? Number(it.finishing_id) : '',
            width_m: Number(it.width_m) > 0 ? Number(it.width_m) : '',
            height_m: Number(it.height_m) > 0 ? Number(it.height_m) : '',
            qty: Math.max(1, Number(it.qty) || 1),
            unit_price: Number(it.unit_price || 0),
            notes: it.notes || '',
          })));
        }
        setRepeatBanner(src.no_nota);
        toast.info('Order diduplikasi', `Item dari ${src.no_nota} siap disesuaikan dan disimpan.`);
      })
      .catch((error) => {
        if (!cancelled) toast.error('Gagal menduplikasi order', (error as Error).message);
      });
    return () => { cancelled = true; };
  }, [loading, repeatOrderId, fromSurveyId, customers, toast]);

  const updateItem = (uid: number, patch: Partial<DraftItem>) => {
    setItems((prev) => prev.map((item) => item.uid === uid ? { ...item, ...patch } : item));
  };

  const pickProduct = (uid: number, productId: number) => {
    if (!productId) {
      updateItem(uid, { product_id: '', unit_price: 0 });
      return;
    }
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    updateItem(uid, {
      product_id: productId,
      unit_price: Number(product.price),
      ...(product.category === 'satuan' ? { width_m: '', height_m: '' } : {}),
    });
  };

  const lineTotal = (item: DraftItem) => {
    const product = products.find((p) => p.id === Number(item.product_id));
    if (!product) return 0;
    const base = product.category === 'meteran'
      ? Number(item.width_m) * Number(item.height_m) * Number(item.qty) * Number(item.unit_price)
      : Number(item.qty) * Number(item.unit_price);
    const finishing = finishings.find((f) => f.id === Number(item.finishing_id));
    const finishingCost = finishing
      ? finishing.price_unit === 'm2'
        ? Number(item.width_m) * Number(item.height_m) * Number(item.qty) * Number(finishing.price)
        : Number(item.qty) * Number(finishing.price)
      : 0;
    return base + finishingCost;
  };

  const validItems = items.filter((item) => item.product_id);
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + lineTotal(item), 0), [items, products, finishings]);
  const safeDiscount = Math.min(subtotal, Math.max(0, discount));
  const taxAmount = Math.round((subtotal - safeDiscount) * taxPercent) / 100;
  const total = Math.max(0, subtotal - safeDiscount + taxAmount);
  const safeDp = Math.min(total, Math.max(0, dpAmount));
  const remaining = Math.max(0, total - safeDp);

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploading(true);
    try {
      const uploaded: Attachment[] = [];
      for (const file of Array.from(files).slice(0, 10)) {
        const form = new FormData();
        form.append('file', file);
        const data = await api<{ url: string; name: string; size: number }>('/api/upload', { method: 'POST', body: form });
        uploaded.push({ url: data.url, name: data.name, size: data.size, mime: file.type });
      }
      setAttachments((prev) => [...prev, ...uploaded].slice(0, 20));
      toast.success('File terunggah', `${uploaded.length} file desain/draft pelanggan ditambahkan.`);
    } catch (error) {
      toast.error('Gagal mengunggah file', (error as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const addCustomer = async () => {
    if (!newCustomer.name || !newCustomer.phone) return toast.warning('Data belum lengkap', 'Nama dan nomor WhatsApp wajib diisi.');
    setSavingCustomer(true);
    try {
      const data = await api<{ customer: Customer }>('/api/customers', { method: 'POST', body: JSON.stringify(newCustomer) });
      setCustomers((prev) => [data.customer, ...prev]);
      setCustomerId(data.customer.id);
      setCustomerQuery(`${data.customer.name}${data.customer.company ? ` • ${data.customer.company}` : ''} • ${data.customer.phone}`);
      setCustomerModal(false);
      setNewCustomer({ name: '', phone: '', company: '', category: 'umum', address: '' });
      toast.success('Pelanggan ditambahkan', data.customer.name);
    } catch (error) {
      toast.error('Gagal menambah pelanggan', (error as Error).message);
    } finally { setSavingCustomer(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) return toast.warning('Pelanggan belum dipilih');
    if (!validItems.length) return toast.warning('Item belum diisi', 'Minimal satu produk harus dipilih.');
    for (const item of validItems) {
      const product = products.find((p) => p.id === Number(item.product_id));
      if (product?.category === 'meteran' && (!Number(item.width_m) || !Number(item.height_m))) {
        return toast.warning('Ukuran belum lengkap', `Isi panjang & lebar untuk ${product.name}.`);
      }
    }
    setSaving(true);
    try {
      const data = await api<{ order: { id: number; no_nota: string } }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId,
          priority,
          deadline: deadline || null,
          due_date: dueDate || null,
          notes,
          design_brief: brief,
          customer_file_note: fileNote,
          discount: safeDiscount,
          tax_percent: taxPercent,
          dp_amount: safeDp,
          dp_method: dpMethod,
          attachments,
          items: validItems.map((item) => {
            const product = products.find((p) => p.id === Number(item.product_id));
            return {
              product_id: item.product_id,
              name: item.name.trim() || product?.name || '',
              finishing_id: item.finishing_id || null,
              width_m: item.width_m || 0,
              height_m: item.height_m || 0,
              qty: item.qty,
              unit_price: item.unit_price,
              notes: item.notes,
            };
          }),
        }),
      });
      if (fromSurveyId && getTask(fromSurveyId)) {
        try {
          await updateTaskStatus(fromSurveyId, 'converted_to_order', data.order.id);
        } catch {
          // Abaikan error sinkron status tugas agar navigasi ke order tetap berjalan
        }
      }
      toast.success('Order berhasil dibuat', `Nota ${data.order.no_nota} dikirim ke antrean desain.`);
      navigate(`/orders/${data.order.id}`);
    } catch (error) {
      toast.error('Gagal membuat order', (error as Error).message);
    } finally { setSaving(false); }
  };

  if (loading) return <PageLoader label="Memuat data order..." />;
  const selectedCustomer = customers.find((c) => c.id === customerId);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Order Baru"
        title="Buat Order"
        subtitle="Isi detail pelanggan dan item. Setelah disimpan, order langsung masuk antrean desain."
        actions={(
          <>
            <Button variant="secondary" icon={<FileUp size={16} />} onClick={() => setImportOpen(true)}>Import Excel</Button>
            <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate('/orders')}>Kembali</Button>
          </>
        )}
      />

      {repeatBanner && (
        <div className="alert alert-teal">
          <Copy size={18} />
          <div style={{ flex: 1 }}>
            <strong>Repeat / Duplikat dari {repeatBanner}</strong> — Pelanggan, daftar item, ukuran, dan catatan sudah disalin otomatis. Sesuaikan deadline atau qty sebelum menyimpan.
          </div>
        </div>
      )}

      {surveyBanner && (
        <div className="alert alert-indigo">
          <Compass size={18} />
          <div style={{ flex: 1 }}>
            <strong>Data ditarik dari {surveyBanner.label}</strong> — Item ukuran dan catatan lapangan sudah terisi otomatis.
            {surveyBanner.customerHint && <p style={{ margin: '2px 0 0' }}>{surveyBanner.customerHint}</p>}
            {uploadingSurveyFiles && (
              <p className="small" style={{ margin: '4px 0 0', fontWeight: 600 }}>
                Sedang mengunggah foto & sketsa hasil survei ke lampiran file order…
              </p>
            )}
          </div>
          {surveyBanner.customerHint && !customerId && (
            <div className="alert-actions">
              <Button type="button" size="sm" icon={<UserPlus size={14} />} onClick={() => setCustomerModal(true)}>
                Daftarkan Pelanggan Ini
              </Button>
            </div>
          )}
        </div>
      )}

      <form className="order-builder" onSubmit={submit}>
        <div className="stack">
          <section className="card">
            <div className="card-head"><div><h3><Users size={17} /> Pelanggan</h3><p>Pilih pelanggan yang sudah terdaftar atau tambahkan baru.</p></div>
              <Button type="button" variant="soft" size="sm" icon={<UserPlus size={15} />} onClick={() => setCustomerModal(true)}>Pelanggan Baru</Button>
            </div>
            <div className="customer-picker">
              <input
                className="input"
                list="customer-options"
                placeholder="Ketik nama / perusahaan / nomor HP pelanggan..."
                value={customerQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerQuery(val);
                  const match = customers.find((c) => {
                    const label = `${c.name}${c.company ? ` • ${c.company}` : ''} • ${c.phone}`;
                    return label === val || c.name === val || c.phone === val;
                  });
                  setCustomerId(match ? match.id : '');
                }}
              />
              <datalist id="customer-options">
                {customers.map((customer) => (
                  <option key={customer.id} value={`${customer.name}${customer.company ? ` • ${customer.company}` : ''} • ${customer.phone}`} />
                ))}
              </datalist>
              {selectedCustomer && (
                <div className="customer-chip">
                  <div className="customer-avatar">{selectedCustomer.name.slice(0, 1)}</div>
                  <div>
                    <strong>{selectedCustomer.company || selectedCustomer.name}</strong>
                    <span>{selectedCustomer.name} • {selectedCustomer.phone}</span>
                    <span>{selectedCustomer.address || 'Alamat belum diisi'}</span>
                  </div>
                  <span className={`badge badge-${selectedCustomer.category === 'prioritas' ? 'amber' : selectedCustomer.category === 'reseller' ? 'indigo' : 'gray'}`}>{selectedCustomer.category}</span>
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><div><h3><Package size={17} /> Item Order</h3><p>Ukuran netto adalah ukuran jadi. Sistem otomatis menambahkan ekstra finishing.</p></div>
              <span className="badge badge-teal">{items.length} item</span>
            </div>
            <div className="item-builder">
              {items.map((item, index) => {
                const product = products.find((p) => p.id === Number(item.product_id));
                const finishing = finishings.find((f) => f.id === Number(item.finishing_id));
                const grossW = Number(item.width_m) + (Number(finishing?.extra_left_cm || 0) + Number(finishing?.extra_right_cm || 0)) / 100;
                const grossH = Number(item.height_m) + (Number(finishing?.extra_top_cm || 0) + Number(finishing?.extra_bottom_cm || 0)) / 100;
                return (
                  <div className="item-card" key={item.uid}>
                    <div className="item-card-head">
                      <span className="item-no">Item {index + 1}</span>
                      <div className="item-head-right">
                        <strong>{rp(lineTotal(item))}</strong>
                        {items.length > 1 && <button type="button" className="icon-btn danger" onClick={() => setItems((prev) => prev.filter((p) => p.uid !== item.uid))}><Trash2 size={15} /></button>}
                      </div>
                    </div>
                    <div className="form-grid g-3">
                      <Field label="Nama item" required className="span-2" hint="Nama ini tampil di nota & produksi.">
                        <input className="input" value={item.name} onChange={(e) => updateItem(item.uid, { name: e.target.value })} placeholder={product?.name || 'Contoh: Spanduk Gate Depan'} />
                      </Field>
                      <Field label="Produk" required>
                        <select className="input" value={item.product_id} onChange={(e) => pickProduct(item.uid, Number(e.target.value))} required>
                          <option value="">— Pilih —</option>
                          {products.map((prod) => <option key={prod.id} value={prod.id}>{prod.name} • {rp(prod.price)}/{prod.unit}</option>)}
                        </select>
                      </Field>
                    </div>
                    <div className="form-grid g-4 item-measure-row">
                      <Field label="Panjang (m)" hint="Netto">
                        <input className="input" type="number" step="0.01" min="0" value={item.width_m} onChange={(e) => updateItem(item.uid, { width_m: e.target.value === '' ? '' : Number(e.target.value) })} disabled={product?.category === 'satuan'} required={product?.category === 'meteran'} />
                      </Field>
                      <Field label="Lebar (m)" hint="Netto">
                        <input className="input" type="number" step="0.01" min="0" value={item.height_m} onChange={(e) => updateItem(item.uid, { height_m: e.target.value === '' ? '' : Number(e.target.value) })} disabled={product?.category === 'satuan'} required={product?.category === 'meteran'} />
                      </Field>
                      <Field label="Qty" required>
                        <input className="input" type="number" min="1" value={item.qty} onChange={(e) => updateItem(item.uid, { qty: Math.max(1, Number(e.target.value)) })} />
                      </Field>
                      <Field label="Finishing">
                        <select className="input" value={item.finishing_id} onChange={(e) => updateItem(item.uid, { finishing_id: e.target.value ? Number(e.target.value) : '' })}>
                          <option value="">Tanpa finishing</option>
                          {finishings.map((fin) => (
                            <option key={fin.id} value={fin.id}>{fin.name} • {rp(fin.price)}/{fin.price_unit}</option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <Field label="Catatan item" hint="Warna, bahan, posisi mata ayam, dll.">
                      <textarea className="input textarea" rows={2} value={item.notes} onChange={(e) => updateItem(item.uid, { notes: e.target.value })} placeholder="Contoh: mata ikan tiap 50 cm, selongsong atas-bawah." />
                    </Field>
                    {product?.category === 'meteran' && Number(item.width_m) > 0 && Number(item.height_m) > 0 && (
                      <div className="item-calc">
                        <span><Ruler size={14} /> Netto: {sizeText(item.width_m)} × {sizeText(item.height_m)} m</span>
                        <span>Kotor: {grossW.toFixed(2)} × {grossH.toFixed(2)} m</span>
                        <span>Luas: {(Number(item.width_m) * Number(item.height_m) * item.qty).toFixed(2)} m²</span>
                        {finishing && <span className="text-teal">Ekstra finishing aktif</span>}
                      </div>
                    )}
                    {product?.category === 'satuan' && (
                      <div className="item-calc"><span><Info size={14} /> Produk satuan — stok tersedia {product.stock} {product.unit}</span></div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="item-add-row">
              <Button type="button" variant="soft" icon={<Plus size={15} />} onClick={() => setItems((prev) => [...prev, emptyItem(Date.now())])}>Tambah Item</Button>
              <Button type="button" variant="ghost" icon={<Copy size={15} />} onClick={() => {
                const last = items[items.length - 1];
                setItems((prev) => [...prev, { ...last, uid: Date.now() }]);
              }}>Duplikat Item Terakhir</Button>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><div><h3><Paperclip size={17} /> File Desain / Draft Pelanggan</h3><p>Unggah file referensi atau desain jadi dari pelanggan (JPG, PNG, PDF, TIF, ZIP).</p></div>
              <span className="badge badge-gray">{attachments.length} file</span>
            </div>
            <div className="upload-zone">
              <input ref={fileInput} type="file" multiple hidden accept=".jpg,.jpeg,.png,.pdf,.tif,.tiff,.zip,.ai,.psd,.cdr" onChange={(e) => uploadFiles(e.target.files)} />
              <Button type="button" variant="soft" icon={<FileUp size={16} />} loading={uploading} onClick={() => fileInput.current?.click()}>Pilih File</Button>
              <p className="muted small">Maksimal 20 file. File ini tersimpan di order dan dapat diunduh desainer/admin.</p>
            </div>
            {attachments.length > 0 && (
              <div className="attachment-list">
                {attachments.map((file) => (
                  <div className="attachment-item" key={file.url}>
                    <Paperclip size={15} />
                    <a href={file.url} target="_blank" rel="noreferrer">{file.name}</a>
                    <span className="muted small">{file.size ? `${(file.size / 1024).toFixed(0)} KB` : ''}</span>
                    <button type="button" className="icon-btn danger" onClick={() => setAttachments((prev) => prev.filter((f) => f.url !== file.url))}><X size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <Field label="Catatan file pelanggan" hint="Misalnya: revisi logo ada di file v2.">
              <input className="input" value={fileNote} onChange={(e) => setFileNote(e.target.value)} placeholder="Keterangan singkat file yang diunggah..." />
            </Field>
          </section>

          <section className="card">
            <div className="card-head"><div><h3><CalendarDays size={17} /> Jadwal & Brief Desain</h3><p>Deadline produksi dan instruksi untuk desainer.</p></div></div>
            <div className="stack">
              <div className="form-grid g-3">
                <Field label="Deadline produksi"><input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
                <Field label="Jatuh tempo pembayaran"><input className="input" type="date" value={dueDate} min={todayISO()} onChange={(e) => setDueDate(e.target.value)} /></Field>
                <Field label="Prioritas"><select className="input" value={priority} onChange={(e) => setPriority(e.target.value as 'normal' | 'express')}><option value="normal">Normal</option><option value="express">Express</option></select></Field>
              </div>
              <Field label="Brief / instruksi desain" hint="Jelaskan konsep, warna, teks wajib, referensi.">
                <textarea className="input textarea" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Contoh: Banner event perusahaan, dominan biru navy + emas, logo di kiri atas..." />
              </Field>
              <Field label="Catatan internal / untuk produksi">
                <textarea className="input textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan tambahan..." />
              </Field>
            </div>
          </section>
        </div>

        <aside className="order-summary card">
          <div className="card-head"><div><h3><Sparkles size={17} /> Ringkasan</h3><p>Rincian per item dan total tagihan.</p></div></div>
          <div className="summary-items">
            {validItems.length === 0 && <p className="muted small">Belum ada item. Pilih produk untuk melihat rincian.</p>}
            {validItems.map((item, index) => {
              const product = products.find((p) => p.id === Number(item.product_id));
              return (
                <div className="summary-item" key={item.uid}>
                  <div className="summary-item-main">
                    <strong>{item.name || product?.name || `Item ${index + 1}`}</strong>
                    <span className="muted small">
                      {product?.category === 'meteran' && Number(item.width_m) > 0 && Number(item.height_m) > 0
                        ? `${sizeText(item.width_m)} × ${sizeText(item.height_m)} m`
                        : product?.unit || 'pcs'}
                    </span>
                  </div>
                  <div className="summary-item-calc">
                    <span className="muted small">{rp(item.unit_price)} × {item.qty}</span>
                    <b>{rp(lineTotal(item))}</b>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="summary-lines">
            <div><span>Subtotal</span><b>{rp(subtotal)}</b></div>
            <div>
              <span>Diskon</span>
              <input className="input input-inline" type="number" min="0" max={subtotal} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))} />
            </div>
            <div>
              <span>Pajak (%)</span>
              <input className="input input-inline" type="number" min="0" max="100" step="0.1" value={taxPercent} onChange={(e) => setTaxPercent(Number(e.target.value))} />
            </div>
            <div className="tax"><span>Nominal pajak</span><b>{rp(taxAmount)}</b></div>
            <div className="dp-line">
              <span>Uang DP</span>
              <div className="dp-inputs">
                <input className="input input-inline" type="number" min="0" max={total} value={dpAmount} onChange={(e) => setDpAmount(Math.max(0, Number(e.target.value)))} />
                <select className="input input-inline" value={dpMethod} onChange={(e) => setDpMethod(e.target.value)}>
                  <option>Transfer</option>
                  <option>Tunai</option>
                  <option>QRIS</option>
                </select>
              </div>
            </div>
            <div className="grand"><span>TOTAL</span><b>{rp(total)}</b></div>
            {safeDp > 0 && <div className="summary-remaining"><span>Sisa tagihan</span><b>{rp(remaining)}</b></div>}
          </div>
          <div className="summary-meta">
            <span>{validItems.length} item</span>
            <span>{selectedCustomer?.name || 'Pelanggan belum dipilih'}</span>
            {deadline && <span>Deadline {fmtDate(deadline)}</span>}
          </div>
          <div className="summary-note"><Info size={15} /><p>DP yang diisi langsung dicatat sebagai pembayaran dan mengurangi sisa tagihan. Order otomatis masuk antrean desainer.</p></div>
          <div className="stack-sm">
            <Button type="submit" size="lg" loading={saving} icon={<ArrowLeft size={16} style={{ transform: 'rotate(180deg)' }} />} className="full">Simpan & Kirim ke Desainer</Button>
            <Button type="button" variant="ghost" className="full" onClick={() => navigate('/orders')}>Batal</Button>
          </div>
        </aside>
      </form>

      <Modal
        open={customerModal}
        onClose={() => setCustomerModal(false)}
        title="Pelanggan Baru"
        subtitle="Data pelanggan untuk nota dan portal self-service."
        footer={<><Button variant="secondary" onClick={() => setCustomerModal(false)}>Batal</Button><Button loading={savingCustomer} onClick={addCustomer}>Simpan Pelanggan</Button></>}
      >
        <div className="stack">
          <div className="form-grid g-2">
            <Field label="Nama pelanggan" required><input className="input" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} /></Field>
            <Field label="No. WhatsApp" required><input className="input" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} placeholder="08xxxxxxxxxx" /></Field>
            <Field label="Perusahaan / instansi"><input className="input" value={newCustomer.company} onChange={(e) => setNewCustomer({ ...newCustomer, company: e.target.value })} /></Field>
            <Field label="Kategori"><select className="input" value={newCustomer.category} onChange={(e) => setNewCustomer({ ...newCustomer, category: e.target.value })}><option value="umum">Umum</option><option value="reseller">Reseller</option><option value="prioritas">Prioritas</option><option value="pegawai">Pegawai</option></select></Field>
          </div>
          <Field label="Alamat"><textarea className="input textarea" rows={2} value={newCustomer.address} onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })} /></Field>
        </div>
      </Modal>

      <ImportOrderModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSaved={(orderId) => navigate(`/orders/${orderId}`)}
      />
    </div>
  );
}
