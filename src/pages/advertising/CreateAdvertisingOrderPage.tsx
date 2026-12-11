import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, Compass, FileText, Hammer, Navigation, Plus, RefreshCw, ShoppingBag, Trash2, Users,
} from 'lucide-react';
import { useAdvertising } from '../../context/AdvertisingContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import { todayISO } from '../../lib/format';
import type {
  AdvertisingItem,
  AdvertisingMode,
  AdvertisingPrintingOrder,
  AdvertisingServiceType,
  AdvertisingSource,
  AdvertisingStatus,
  Order,
} from '../../lib/types';
import { Badge, Button, Field, PageHeader } from '../../components/ui';
import { ADV_SERVICE_LABELS, captureGpsUrl, fmtDim } from './shared';

const makeDraftItem = (idx = 1): AdvertisingItem => ({
  id: `draft-${Date.now()}-${idx}`,
  name: '',
  width_m: 3,
  height_m: 1,
  qty: 1,
  frame_production: true,
  material: 'Flexi Korea 440gr',
  notes: '',
});

export default function CreateAdvertisingOrderPage() {
  const { printingOrders, tasks, staff, addOrder, getTask } = useAdvertising();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialSurveyParam = searchParams.get('from_survey') || '';
  const initialPrintingParam = searchParams.get('from_printing') || '';

  const [source, setSource] = useState<AdvertisingSource>(() => {
    if (initialSurveyParam) return 'survey';
    if (initialPrintingParam) return 'printing';
    return 'printing';
  });
  const [liveOrders, setLiveOrders] = useState<AdvertisingPrintingOrder[]>([]);
  const combinedPrintingOrders = useMemo(() => {
    const byNota = new Map<string, AdvertisingPrintingOrder>();
    for (const live of liveOrders) byNota.set(live.no_nota, live);
    for (const demo of printingOrders) {
      if (!byNota.has(demo.no_nota)) byNota.set(demo.no_nota, demo);
    }
    return Array.from(byNota.values());
  }, [liveOrders, printingOrders]);

  const [selectedPrintingId, setSelectedPrintingId] = useState<string>(initialPrintingParam || String(printingOrders[0]?.id || ''));
  const [selectedSurveyId, setSelectedSurveyId] = useState<string>(initialSurveyParam);

  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [picName, setPicName] = useState('');
  const [picPhone, setPicPhone] = useState('');

  const [serviceType, setServiceType] = useState<AdvertisingServiceType>('branding_outlet');
  const [mode, setMode] = useState<AdvertisingMode>('single_outlet');
  const [frameProduction, setFrameProduction] = useState<boolean>(false);
  const [deadline, setDeadline] = useState(todayISO());
  const [installDate, setInstallDate] = useState(todayISO());
  const [installTime, setInstallTime] = useState('09:30');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [surveyNotes, setSurveyNotes] = useState('');
  const [teamIds, setTeamIds] = useState<string[]>(['staff-1', 'staff-3']);
  const [items, setItems] = useState<AdvertisingItem[]>([makeDraftItem(1)]);
  const [submitting, setSubmitting] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const surveyTasks = useMemo(
    () => tasks.filter((t) => t.type === 'survei'),
    [tasks],
  );

  // Ambil daftar Order Printing live dari backend agar SPK bisa menarik order nyata maupun demo
  useEffect(() => {
    let cancelled = false;
    api<{ orders: Order[] }>('/api/orders?limit=25&status=active')
      .then((res) => {
        if (cancelled || !Array.isArray(res.orders)) return;
        const mapped: AdvertisingPrintingOrder[] = res.orders.map((o) => ({
          id: o.id,
          no_nota: o.no_nota,
          customer_name: o.customer_name,
          customer_company: o.customer_company || undefined,
          customer_phone: o.customer_phone || '-',
          location_address: o.customer_address || '',
          deadline: o.deadline ? String(o.deadline).slice(0, 10) : undefined,
          created_at: o.created_at || '',
          items: (o.items || []).map((it) => ({
            id: String(it.id),
            name: it.name,
            width_m: Number(it.width_m) || 1,
            height_m: Number(it.height_m) || 1,
            qty: Number(it.qty) || 1,
            material: it.finishing_name || undefined,
            notes: it.notes || undefined,
          })),
        }));
        setLiveOrders(mapped);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Logika otomatis REVISUAL sesuai spesifikasi:
  // isRevisual = source === 'printing' && !frameProduction
  const isRevisual = source === 'printing' && !frameProduction;

  useEffect(() => {
    if (source === 'printing' && !selectedPrintingId && combinedPrintingOrders.length > 0) {
      setSelectedPrintingId(String(combinedPrintingOrders[0].id));
    }
  }, [source, selectedPrintingId, combinedPrintingOrders]);

  // Terapkan penarikan data otomatis ketika source = 'printing'
  useEffect(() => {
    if (source !== 'printing') return;
    const po = combinedPrintingOrders.find((p) => String(p.id) === String(selectedPrintingId));
    if (!po) return;
    let cancelled = false;

    const applyOrder = (resolved: AdvertisingPrintingOrder) => {
      if (cancelled) return;
      setCustomerName(resolved.customer_name);
      setCustomerCompany(resolved.customer_company || '');
      setCustomerPhone(resolved.customer_phone);
      setLocationAddress(resolved.location_address || '');
      setPicName(resolved.customer_name);
      setPicPhone(resolved.customer_phone);
      if (resolved.deadline) setDeadline(resolved.deadline);
      setServiceType(frameProduction ? 'papan_nama' : 'revisual');
      if (resolved.items.length > 0) {
        setItems(
          resolved.items.map((it) => ({
            id: `it-${it.id}-${Date.now()}`,
            name: it.name,
            width_m: it.width_m,
            height_m: it.height_m,
            qty: it.qty,
            frame_production: frameProduction,
            material: it.material,
            notes: it.notes,
          })),
        );
      }
    };

    if (po.items.length === 0 && typeof po.id === 'number') {
      api<{ order: Order }>(`/api/orders/${po.id}`)
        .then((res) => {
          const detail = res.order;
          applyOrder({
            id: detail.id,
            no_nota: detail.no_nota,
            customer_name: detail.customer_name,
            customer_company: detail.customer_company || undefined,
            customer_phone: detail.customer_phone || '-',
            location_address: detail.customer_address || '',
            deadline: detail.deadline ? String(detail.deadline).slice(0, 10) : undefined,
            created_at: detail.created_at || '',
            items: (detail.items || []).map((it) => ({
              id: String(it.id),
              name: it.name,
              width_m: Number(it.width_m) || 1,
              height_m: Number(it.height_m) || 1,
              qty: Number(it.qty) || 1,
              material: it.finishing_name || undefined,
              notes: it.notes || undefined,
            })),
          });
        })
        .catch(() => applyOrder(po));
    } else {
      applyOrder(po);
    }

    return () => { cancelled = true; };
  }, [source, selectedPrintingId, combinedPrintingOrders]);

  // Terapkan penarikan data otomatis ketika source = 'survey'
  useEffect(() => {
    if (source !== 'survey') return;
    const task = selectedSurveyId ? getTask(selectedSurveyId) : surveyTasks.find((t) => t.status === 'submitted_to_owner') || surveyTasks[0];
    if (!task) return;
    if (!selectedSurveyId) setSelectedSurveyId(task.id);
    setCustomerName(task.customer_name);
    setCustomerCompany(task.customer_company || '');
    setCustomerPhone(task.customer_phone);
    setLocationAddress(task.location_address);
    setMapsUrl(task.maps_url || '');
    setPicName(task.pic_name);
    setPicPhone(task.pic_phone);
    setSurveyNotes(task.survey_notes || task.notes || '');
    setFrameProduction(true);
    setServiceType('branding_outlet');
    if (task.measured_items && task.measured_items.length > 0) {
      setItems(task.measured_items.map((it, idx) => ({ ...it, id: `srv-copy-${idx}-${Date.now()}` })));
    }
  }, [source, selectedSurveyId, surveyTasks, getTask]);

  const toggleStaff = (staffId: string) => {
    setTeamIds((prev) => (prev.includes(staffId) ? prev.filter((id) => id !== staffId) : [...prev, staffId]));
  };

  const handleSourceChange = (nextSource: AdvertisingSource) => {
    setSource(nextSource);
    if (nextSource === 'manual') {
      setFrameProduction(true);
      setServiceType('branding_outlet');
      setCustomerName('');
      setCustomerCompany('');
      setCustomerPhone('');
      setLocationAddress('');
      setMapsUrl('');
      setPicName('');
      setPicPhone('');
      setSurveyNotes('');
      setItems([makeDraftItem(1)]);
    } else if (nextSource === 'printing') {
      setFrameProduction(false);
    } else if (nextSource === 'survey') {
      setFrameProduction(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !locationAddress.trim()) {
      return toast.warning('Data belum lengkap', 'Nama pelanggan dan alamat pemasangan wajib diisi.');
    }
    const validItems = items.filter((it) => it.name.trim() && Number(it.width_m) > 0 && Number(it.height_m) > 0);
    if (!validItems.length) {
      return toast.warning('Item belum valid', 'Minimal satu item pekerjaan harus memiliki nama dan ukuran > 0.');
    }

    const po = source === 'printing' ? combinedPrintingOrders.find((p) => String(p.id) === String(selectedPrintingId)) : undefined;
    const surveyTask = source === 'survey' ? getTask(selectedSurveyId) : undefined;

    const initialStatus: AdvertisingStatus = isRevisual
      ? 'revisual_antrean'
      : frameProduction
        ? 'produksi_rangka'
        : installDate
          ? 'terjadwal'
          : 'siap_pasang';

    setSubmitting(true);
    try {
      const created = await addOrder({
        source,
        printing_order_id: po?.id,
        printing_no_nota: po?.no_nota,
        survey_task_id: surveyTask?.id,
        customer_name: customerName.trim(),
        customer_company: customerCompany.trim() || undefined,
        customer_phone: customerPhone.trim() || '-',
        location_address: locationAddress.trim(),
        maps_url: mapsUrl.trim() || undefined,
        pic_name: picName.trim() || customerName.trim(),
        pic_phone: picPhone.trim() || customerPhone.trim() || '-',
        service_type: isRevisual ? 'revisual' : serviceType,
        mode,
        status: initialStatus,
        frame_production: frameProduction,
        is_revisual: isRevisual,
        items: validItems.map((it) => ({ ...it, frame_production: frameProduction })),
        schedule: {
          install_date: installDate || undefined,
          install_time: installTime || undefined,
          team_ids: teamIds,
          notes: scheduleNotes.trim() || undefined,
        },
        survey_notes: surveyNotes.trim() || undefined,
        deadline: deadline || undefined,
        photos: [
          ...(surveyTask?.photos ? structuredClone(surveyTask.photos) : []),
          ...(surveyTask?.sketches ? structuredClone(surveyTask.sketches) : []),
        ],
      });

      toast.success('SPK Advertising berhasil dibuat', `${created.spk_number}${created.is_revisual ? ' (Mode REVISUAL)' : ''}`);
      navigate(`/advertising/${created.id}`);
    } catch (error) {
      toast.error('Gagal membuat SPK Advertising', (error as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Divisi Advertising"
        title="Buat SPK Advertising"
        subtitle="Tarik data dari Order Printing, Hasil Survei Outlet, atau buat SPK lapangan secara mandiri."
        actions={(
          <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate('/advertising')}>
            Kembali ke Daftar SPK
          </Button>
        )}
      />

      <form className="order-builder" onSubmit={handleSubmit}>
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <h3><FileText size={17} /> Sumber Data SPK</h3>
                <p>Pilih asal data pekerjaan untuk mengisi item dan lokasi secara otomatis.</p>
              </div>
            </div>

            <div className="adv-source-tabs">
              <button
                type="button"
                className={`adv-source-card ${source === 'printing' ? 'active' : ''}`}
                onClick={() => handleSourceChange('printing')}
              >
                <ShoppingBag size={18} />
                <div>
                  <strong>Tarik dari Order Printing</strong>
                  <span>Sinkronkan nota cetak & ukuran</span>
                </div>
              </button>
              <button
                type="button"
                className={`adv-source-card ${source === 'survey' ? 'active' : ''}`}
                onClick={() => handleSourceChange('survey')}
              >
                <Compass size={18} />
                <div>
                  <strong>Tarik dari Hasil Survei</strong>
                  <span>Data ukur surveyor lapangan</span>
                </div>
              </button>
              <button
                type="button"
                className={`adv-source-card ${source === 'manual' ? 'active' : ''}`}
                onClick={() => handleSourceChange('manual')}
              >
                <Hammer size={18} />
                <div>
                  <strong>Mandiri / Custom</strong>
                  <span>Rangka baru, neonbox, maintenance</span>
                </div>
              </button>
            </div>

            {source === 'printing' && (
              <div className="stack" style={{ marginTop: 14 }}>
                <Field label="Pilih Order Printing" required>
                  <select className="input" value={selectedPrintingId} onChange={(e) => setSelectedPrintingId(e.target.value)}>
                    {combinedPrintingOrders.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.no_nota} — {po.customer_company || po.customer_name}{po.items.length > 0 ? ` (${po.items.length} item)` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                <label className="wa-check-row">
                  <input
                    type="checkbox"
                    checked={frameProduction}
                    onChange={(e) => setFrameProduction(e.target.checked)}
                  />
                  <span>Memerlukan Produksi Rangka Baru (jika tidak dicentang, sistem menandai sebagai <b>REVISUAL</b>)</span>
                </label>
                {isRevisual && (
                  <div className="alert alert-amber">
                    <RefreshCw size={17} />
                    <div>
                      <strong>Auto-Deteksi REVISUAL Aktif:</strong> Karena bersumber dari Order Printing tanpa produksi rangka baru (<code>!frame_production</code>), SPK otomatis masuk ke <b>Antrean Revisual</b>.
                    </div>
                  </div>
                )}
              </div>
            )}

            {source === 'survey' && (
              <div className="stack" style={{ marginTop: 14 }}>
                <Field label="Pilih Hasil Survei" required>
                  <select className="input" value={selectedSurveyId} onChange={(e) => setSelectedSurveyId(e.target.value)}>
                    {surveyTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code} — {t.customer_company || t.customer_name} ({t.measured_items?.length || 0} item ukur)
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>Informasi Pelanggan & Lokasi Pemasangan</h3>
                <p>Pastikan alamat, titik Google Maps, dan PIC lokasi tercatat untuk Surat Jalan.</p>
              </div>
            </div>
            <div className="stack">
              <div className="form-grid g-3">
                <Field label="Nama Pelanggan" required>
                  <input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                </Field>
                <Field label="Perusahaan / Outlet">
                  <input className="input" value={customerCompany} onChange={(e) => setCustomerCompany(e.target.value)} />
                </Field>
                <Field label="No. HP Pelanggan">
                  <input className="input" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                </Field>
              </div>

              <Field label="Alamat Pemasangan" required>
                <textarea className="input textarea" rows={2} value={locationAddress} onChange={(e) => setLocationAddress(e.target.value)} />
              </Field>

              <div className="form-grid g-3">
                <Field label="PIC Lapangan">
                  <input className="input" value={picName} onChange={(e) => setPicName(e.target.value)} />
                </Field>
                <Field label="No. HP PIC">
                  <input className="input" value={picPhone} onChange={(e) => setPicPhone(e.target.value)} />
                </Field>
                <Field label="Link Google Maps">
                  <div className="gps-input-row">
                    <input className="input" value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} placeholder="https://maps.google.com/?q=..." />
                    <Button
                      type="button"
                      variant="soft"
                      size="sm"
                      loading={gpsLoading}
                      icon={<Navigation size={14} />}
                      onClick={async () => {
                        setGpsLoading(true);
                        try {
                          const url = await captureGpsUrl();
                          setMapsUrl(url);
                          toast.success('Koordinat GPS diambil');
                        } catch (error) {
                          toast.warning('Gagal mengambil GPS', (error as Error).message);
                        } finally {
                          setGpsLoading(false);
                        }
                      }}
                    >
                      GPS
                    </Button>
                  </div>
                </Field>
              </div>

              <div className="form-grid g-3">
                <Field label="Jenis Layanan">
                  <select className="input" value={isRevisual ? 'revisual' : serviceType} onChange={(e) => setServiceType(e.target.value as AdvertisingServiceType)} disabled={isRevisual}>
                    {Object.entries(ADV_SERVICE_LABELS).map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Mode Dokumentasi">
                  <select className="input" value={mode} onChange={(e) => setMode(e.target.value as AdvertisingMode)}>
                    <option value="single_outlet">Single Outlet (Wajib Before → After)</option>
                    <option value="multi_pin">Multi-Pin Area (Banyak Titik & Batch Foto)</option>
                  </select>
                </Field>
                <Field label="Produksi Rangka">
                  <select className="input" value={frameProduction ? 'ya' : 'tidak'} onChange={(e) => setFrameProduction(e.target.value === 'ya')}>
                    <option value="ya">Ya — Produksi Rangka</option>
                    <option value="tidak">Tidak — Pasang / Revisual</option>
                  </select>
                </Field>
              </div>

              <Field label="Catatan Teknis / Survei">
                <textarea className="input textarea" rows={2} value={surveyNotes} onChange={(e) => setSurveyNotes(e.target.value)} placeholder="Kebutuhan tangga, posisi tiang, sumber listrik..." />
              </Field>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>Daftar Item Pekerjaan</h3>
                <p>Ukuran dapat direvisi lagi di lapangan jika ada selisih konstruksi.</p>
              </div>
              <Button
                type="button"
                variant="soft"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => setItems((prev) => [...prev, makeDraftItem(prev.length + 1)])}
              >
                Tambah Item
              </Button>
            </div>
            <div className="stack-sm">
              {items.map((item, idx) => (
                <div className="item-card" key={item.id}>
                  <div className="item-card-head">
                    <span className="item-no">Item #{idx + 1} • {fmtDim(item.width_m, item.height_m)}</span>
                    {items.length > 1 && (
                      <button type="button" className="icon-btn danger" onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <div className="form-grid g-4">
                    <Field label="Nama Item" required className="span-2">
                      <input
                        className="input"
                        value={item.name}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x)))}
                        placeholder="Contoh: Papan Nama Rangka Hollow"
                      />
                    </Field>
                    <Field label="Panjang (m)" required>
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        min="0.1"
                        value={item.width_m}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, width_m: Number(e.target.value) } : x)))}
                      />
                    </Field>
                    <Field label="Tinggi/Lebar (m)" required>
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        min="0.1"
                        value={item.height_m}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, height_m: Number(e.target.value) } : x)))}
                      />
                    </Field>
                  </div>
                  <div className="form-grid g-3">
                    <Field label="Qty">
                      <input
                        className="input"
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))}
                      />
                    </Field>
                    <Field label="Bahan / Spesifikasi">
                      <input
                        className="input"
                        value={item.material || ''}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, material: e.target.value } : x)))}
                      />
                    </Field>
                    <Field label="Catatan Item">
                      <input
                        className="input"
                        value={item.notes || ''}
                        onChange={(e) => setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, notes: e.target.value } : x)))}
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="order-summary card">
          <div className="card-head">
            <div>
              <h3><Users size={17} /> Jadwal & Tim Lapangan</h3>
              <p>Atur jadwal pemasangan dan pilih tim dari 6 pegawai Advertising.</p>
            </div>
          </div>
          <div className="stack">
            <div className="form-grid g-2">
              <Field label="Tanggal Pasang">
                <input className="input" type="date" value={installDate} onChange={(e) => setInstallDate(e.target.value)} />
              </Field>
              <Field label="Jam">
                <input className="input" type="time" value={installTime} onChange={(e) => setInstallTime(e.target.value)} />
              </Field>
            </div>
            <Field label="Deadline Selesai">
              <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
            <Field label={`Pilih Tim Lapangan (${teamIds.length} dipilih)`}>
              <div className="adv-staff-picker">
                {staff.map((member) => {
                  const selected = teamIds.includes(member.id);
                  return (
                    <button
                      type="button"
                      key={member.id}
                      className={`adv-staff-option ${selected ? 'selected' : ''}`}
                      onClick={() => toggleStaff(member.id)}
                    >
                      <div>
                        <strong>{member.name}</strong>
                        <small>{member.role_title}</small>
                      </div>
                      {selected && <CheckCircle2 size={15} />}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="Catatan Mobilisasi">
              <textarea className="input textarea" rows={2} value={scheduleNotes} onChange={(e) => setScheduleNotes(e.target.value)} placeholder="Contoh: Bawa tangga 4m & bor beton." />
            </Field>

            <div className="summary-meta">
              <span>{items.length} item</span>
              <span>{mode === 'multi_pin' ? 'Multi-Pin Area' : 'Single Outlet'}</span>
              {isRevisual ? <Badge tone="orange">REVISUAL</Badge> : <Badge tone="indigo">{frameProduction ? 'PRODUKSI RANGKA' : 'PASANG'}</Badge>}
            </div>

            <div className="stack-sm">
              <Button type="submit" size="lg" loading={submitting} className="full">Simpan SPK Advertising</Button>
              <Button type="button" variant="ghost" className="full" onClick={() => navigate('/advertising')}>Batal</Button>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
