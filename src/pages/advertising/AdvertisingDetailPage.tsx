import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarClock, Camera, CheckCircle2, Clock, Compass, ExternalLink,
  FileText, History, Lock, MapPin, MessageCircle, Navigation, Pencil, Plus, Ruler, ShoppingBag, Trash2, Upload, Users,
} from 'lucide-react';
import { useAdvertising } from '../../context/AdvertisingContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { compressImageToDataUrl } from '../../lib/imageCompressor';
import { fmtDate, fmtDateTime } from '../../lib/format';
import type { AdvertisingItem, AdvertisingStatus } from '../../lib/types';
import {
  Badge, Button, Empty, Field, Modal, PageHeader, Tabs,
} from '../../components/ui';
import {
  ADV_SERVICE_LABELS, ADV_STATUS_META, AdvSourceBadge, AdvStatusBadge, AdvTeam,
  buildOwnerWaUrl, captureGpsUrl, fmtDim,
} from './shared';

export default function AdvertisingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isOwner = ['super_admin', 'owner'].includes(user?.role || '');
  const canCreatePrintOrder = ['super_admin', 'owner', 'admin'].includes(user?.role || '');
  const {
    getOrder,
    staff,
    updateStatus,
    updateSchedule,
    updateSurvey,
    updateItemSize,
    addItem,
    removeItem,
    addPhoto,
    removePhoto,
    addPin,
    completeOrder,
  } = useAdvertising();

  const order = id ? getOrder(id) : undefined;
  const [tab, setTab] = useState('items');

  // Edit Survey / Lokasi PIC Modal
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [surveyForm, setSurveyForm] = useState({
    location_address: '',
    maps_url: '',
    pic_name: '',
    pic_phone: '',
    survey_notes: '',
  });

  // Revisi Ukuran Item Modal
  const [revTarget, setRevTarget] = useState<AdvertisingItem | null>(null);
  const [revWidth, setRevWidth] = useState<number>(0);
  const [revHeight, setRevHeight] = useState<number>(0);
  const [revReason, setRevReason] = useState('');

  // Tambah Item Modal
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItem, setNewItem] = useState({
    name: '',
    width_m: 2,
    height_m: 1,
    qty: 1,
    material: 'Flexi Korea 440gr',
    frame_production: false,
    notes: '',
  });

  // Jadwal & Tim state
  const [installDate, setInstallDate] = useState('');
  const [installTime, setInstallTime] = useState('');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [teamIds, setTeamIds] = useState<string[]>([]);

  // Dokumentasi state
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [pinLabel, setPinLabel] = useState('');
  const [pinAddress, setPinAddress] = useState('');
  const [pinMapsUrl, setPinMapsUrl] = useState('');
  const [pinNotes, setPinNotes] = useState('');
  const [selectedPinId, setSelectedPinId] = useState('');
  const [savingSurvey, setSavingSurvey] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [addingPin, setAddingPin] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [pinGpsLoading, setPinGpsLoading] = useState(false);

  useEffect(() => {
    if (!order) return;
    setInstallDate(order.schedule.install_date || '');
    setInstallTime(order.schedule.install_time || '');
    setScheduleNotes(order.schedule.notes || '');
    setTeamIds(order.schedule.team_ids || []);
    setNewItem((prev) => ({ ...prev, frame_production: order.frame_production }));
    if (order.pins.length && !selectedPinId) {
      setSelectedPinId(order.pins[0].id);
    }
  }, [order?.id, order?.updated_at]);

  if (!order) {
    return (
      <div className="stack-lg">
        <Empty
          icon={<Compass size={28} />}
          title="SPK Advertising tidak ditemukan"
          message="SPK yang Anda cari mungkin belum dibuat atau sudah direset."
          action={<Button icon={<ArrowLeft size={16} />} onClick={() => navigate('/advertising')}>Kembali ke Daftar SPK</Button>}
        />
      </div>
    );
  }

  const beforePhotos = order.photos.filter((p) => p.kind === 'before');
  const afterPhotos = order.photos.filter((p) => p.kind === 'after');
  const pinPhotos = order.photos.filter((p) => p.kind === 'pin');
  const sketchPhotos = order.photos.filter((p) => p.kind === 'sketch');
  const hasBeforePhoto = beforePhotos.length > 0;
  const hasValidCompletionDocs = () => {
    if (order.mode === 'multi_pin') return order.photos.length > 0;
    return beforePhotos.length > 0 && afterPhotos.length > 0;
  };
  const ownerWaUrl = isOwner
    ? buildOwnerWaUrl(
        order.customer_phone,
        `Halo ${order.customer_name}, kami dari Reffo mengenai pekerjaan ${order.spk_number} (${order.customer_company || order.location_address}). Status saat ini: ${ADV_STATUS_META[order.status]?.label || order.status}.`,
      )
    : null;

  const openSurveyEdit = () => {
    setSurveyForm({
      location_address: order.location_address,
      maps_url: order.maps_url || '',
      pic_name: order.pic_name,
      pic_phone: order.pic_phone,
      survey_notes: order.survey_notes || '',
    });
    setSurveyOpen(true);
  };

  const handleCaptureSurveyGps = async () => {
    setGpsLoading(true);
    try {
      const url = await captureGpsUrl();
      setSurveyForm((prev) => ({ ...prev, maps_url: url }));
      toast.success('Koordinat GPS diambil', 'Tautan Google Maps terisi otomatis.');
    } catch (error) {
      toast.warning('Gagal mengambil GPS', (error as Error).message);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleCapturePinGps = async () => {
    setPinGpsLoading(true);
    try {
      const url = await captureGpsUrl();
      setPinMapsUrl(url);
      toast.success('Koordinat GPS pin diambil');
    } catch (error) {
      toast.warning('Gagal mengambil GPS', (error as Error).message);
    } finally {
      setPinGpsLoading(false);
    }
  };

  const saveSurveyEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOwner && !surveyForm.location_address.trim()) {
      return toast.warning('Alamat lokasi wajib diisi');
    }
    setSavingSurvey(true);
    try {
      await updateSurvey(order.id, {
        ...(isOwner
          ? {
              location_address: surveyForm.location_address.trim(),
              pic_name: surveyForm.pic_name.trim(),
              pic_phone: surveyForm.pic_phone.trim(),
            }
          : {}),
        maps_url: surveyForm.maps_url.trim() || undefined,
        survey_notes: surveyForm.survey_notes.trim() || undefined,
      });
      toast.success(isOwner ? 'Info lokasi & survei diperbarui' : 'GPS & catatan lapangan diperbarui');
      setSurveyOpen(false);
    } catch (error) {
      toast.error('Gagal memperbarui data lokasi', (error as Error).message);
    } finally {
      setSavingSurvey(false);
    }
  };

  const openRevisionModal = (item: AdvertisingItem) => {
    setRevTarget(item);
    setRevWidth(item.width_m);
    setRevHeight(item.height_m);
    setRevReason('');
  };

  const submitSizeRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    if (Number(revWidth) <= 0 || Number(revHeight) <= 0) {
      return toast.warning('Ukuran harus lebih besar dari 0');
    }
    if (Number(revWidth) === Number(revTarget.width_m) && Number(revHeight) === Number(revTarget.height_m)) {
      return toast.warning('Ukuran belum berubah', 'Ubah panjang atau lebar agar tercatat di log revisi.');
    }
    setSavingRevision(true);
    try {
      await updateItemSize(
        order.id,
        revTarget.id,
        Number(revWidth),
        Number(revHeight),
        revReason,
        user?.name || 'Tim Lapangan',
      );
      toast.success('Ukuran diperbarui & dicatat', 'Tersimpan otomatis untuk repeat order.');
      setRevTarget(null);
    } catch (error) {
      toast.error('Gagal menyimpan revisi ukuran', (error as Error).message);
    } finally {
      setSavingRevision(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name.trim() || Number(newItem.width_m) <= 0 || Number(newItem.height_m) <= 0) {
      return toast.warning('Lengkapi nama item dan ukuran');
    }
    setSavingItem(true);
    try {
      await addItem(order.id, {
        name: newItem.name.trim(),
        width_m: Number(newItem.width_m),
        height_m: Number(newItem.height_m),
        qty: Math.max(1, Number(newItem.qty)),
        material: newItem.material.trim() || undefined,
        frame_production: newItem.frame_production,
        notes: newItem.notes.trim() || undefined,
      });
      toast.success('Item ditambahkan', newItem.name);
      setAddItemOpen(false);
      setNewItem({
        name: '',
        width_m: 2,
        height_m: 1,
        qty: 1,
        material: 'Flexi Korea 440gr',
        frame_production: order.frame_production,
        notes: '',
      });
    } catch (error) {
      toast.error('Gagal menambah item', (error as Error).message);
    } finally {
      setSavingItem(false);
    }
  };

  const saveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchedule(true);
    try {
      await updateSchedule(order.id, {
        install_date: installDate || undefined,
        install_time: installTime || undefined,
        notes: scheduleNotes.trim() || undefined,
        team_ids: teamIds,
      });
      toast.success('Jadwal & tim lapangan disimpan');
    } catch (error) {
      toast.error('Gagal menyimpan jadwal', (error as Error).message);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleUploadPhotos = async (
    files: FileList | null,
    kind: 'before' | 'after' | 'pin',
    pinId?: string,
  ) => {
    if (!files || !files.length) return;
    if (kind === 'after' && !hasBeforePhoto) {
      return toast.warning('Foto Before wajib diunggah dulu', 'Lengkapi dokumentasi Before sebelum mengunggah After.');
    }
    setUploadingKind(pinId ? `pin-${pinId}` : kind);
    try {
      const targetPin = pinId ? order.pins.find((p) => p.id === pinId) : undefined;
      const compressed = [];
      for (const file of Array.from(files).slice(0, 12)) {
        const dataUrl = await compressImageToDataUrl(file);
        compressed.push({
          kind,
          pin_id: targetPin?.id,
          pin_label: targetPin?.label,
          data_url: dataUrl,
          caption: photoCaption.trim() || file.name,
          uploaded_by: user?.name || 'Tim Lapangan',
        });
      }
      await addPhoto(order.id, compressed);
      setPhotoCaption('');
      toast.success('Dokumentasi terunggah', `${compressed.length} foto dikompresi & disimpan.`);
    } catch (error) {
      toast.error('Gagal mengunggah foto', (error as Error).message);
    } finally {
      setUploadingKind(null);
    }
  };

  const handleAddPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinLabel.trim()) return toast.warning('Nama pin titik lokasi wajib diisi');
    setAddingPin(true);
    try {
      const created = await addPin(order.id, {
        label: pinLabel.trim(),
        address: pinAddress.trim() || undefined,
        maps_url: pinMapsUrl.trim() || undefined,
        notes: pinNotes.trim() || undefined,
      });
      setSelectedPinId(created.id);
      setPinLabel('');
      setPinAddress('');
      setPinMapsUrl('');
      setPinNotes('');
      toast.success('Pin lokasi ditambahkan', created.label);
    } catch (error) {
      toast.error('Gagal menambah pin lokasi', (error as Error).message);
    } finally {
      setAddingPin(false);
    }
  };

  const handleCompleteOrder = async () => {
    if (!hasValidCompletionDocs()) {
      setTab('docs');
      return toast.warning(
        'Dokumentasi belum lengkap',
        order.mode === 'multi_pin'
          ? 'Unggah minimal 1 foto dokumentasi titik pasang terlebih dahulu.'
          : 'Unggah minimal 1 foto Before dan 1 foto After sebelum menyelesaikan SPK.',
      );
    }
    setCompleting(true);
    try {
      await completeOrder(order.id);
      toast.success('SPK ditandai selesai', 'Laporan selesai dikirim ke Owner untuk ditinjau.');
    } catch (error) {
      toast.error('Gagal menyelesaikan SPK', (error as Error).message);
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow={`SPK Advertising • ${ADV_SERVICE_LABELS[order.service_type]}`}
        title={order.spk_number}
        subtitle={`${order.customer_company || order.customer_name} • ${order.location_address}`}
        actions={(
          <>
            <Button variant="secondary" size="sm" icon={<ArrowLeft size={15} />} onClick={() => navigate('/advertising')}>
              Daftar SPK
            </Button>
            <Button variant="secondary" size="sm" icon={<Pencil size={15} />} onClick={openSurveyEdit}>
              {isOwner ? 'Edit Lokasi / Survei' : 'Update GPS / Catatan'}
            </Button>
            {canCreatePrintOrder && (
              <Button variant="soft" size="sm" icon={<ShoppingBag size={15} />} onClick={() => navigate(`/orders/new?from_survey=${order.id}`)}>
                Buat Order Cetak
              </Button>
            )}
            {ownerWaUrl && (
              <a className="btn btn-soft btn-sm" href={ownerWaUrl} target="_blank" rel="noreferrer">
                <MessageCircle size={15} /> Hubungi Pelanggan (Owner)
              </a>
            )}
            <Link className="btn btn-secondary btn-sm" to={`/advertising/${order.id}/surat-jalan`}>
              <FileText size={15} /> Surat Jalan
            </Link>
            {order.status !== 'selesai' && (
              <Button
                size="sm"
                loading={completing}
                icon={<CheckCircle2 size={15} />}
                onClick={handleCompleteOrder}
              >
                Selesaikan SPK
              </Button>
            )}
          </>
        )}
      />

      <section className="card">
        <div className="adv-detail-summary">
          <div className="stack-xs">
            <div className="row-gap">
              <AdvStatusBadge status={order.status} />
              <AdvSourceBadge source={order.source} />
              {order.is_revisual ? (
                <Badge tone="orange">REVISUAL</Badge>
              ) : (
                <Badge tone="indigo">{order.frame_production ? 'PRODUKSI RANGKA' : 'PASANG VISUAL'}</Badge>
              )}
              <Badge tone={order.mode === 'multi_pin' ? 'blue' : 'gray'}>
                {order.mode === 'multi_pin' ? 'Multi-Pin Area' : 'Single Outlet'}
              </Badge>
              {order.repeat_saved && <Badge tone="teal">Tersimpan untuk Repeat Order</Badge>}
            </div>
            <div className="adv-info-strip">
              <span><b>Pelanggan:</b> {order.customer_name} ({order.customer_phone})</span>
              <span><b>PIC Lokasi:</b> {order.pic_name} ({order.pic_phone})</span>
              {order.printing_no_nota && <span><b>Ref Nota Printing:</b> {order.printing_no_nota}</span>}
              {order.maps_url && (
                <a className="link-inline" href={order.maps_url} target="_blank" rel="noreferrer">
                  <MapPin size={13} /> Buka Peta Google Maps <ExternalLink size={12} />
                </a>
              )}
            </div>
            {order.survey_notes && (
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                <b>Catatan Survei / Teknis:</b> {order.survey_notes}
              </p>
            )}
          </div>

          <div className="adv-status-control">
            <label className="small muted" htmlFor="adv-status-select">Status Pekerjaan</label>
            <select
              id="adv-status-select"
              className="input select-sm"
              value={order.status}
              onChange={async (e) => {
                const next = e.target.value as AdvertisingStatus;
                if (next === 'selesai' && !hasValidCompletionDocs()) {
                  setTab('docs');
                  return toast.warning(
                    'Dokumentasi belum lengkap',
                    order.mode === 'multi_pin'
                      ? 'Unggah minimal 1 foto dokumentasi titik pasang sebelum menyelesaikan SPK.'
                      : 'Unggah minimal 1 foto Before dan 1 foto After sebelum menyelesaikan SPK.',
                  );
                }
                try {
                  await updateStatus(order.id, next);
                  toast.success(
                    'Status diperbarui',
                    next === 'selesai'
                      ? 'SPK selesai & laporan dikirim ke Owner.'
                      : ADV_STATUS_META[next].label,
                  );
                } catch (error) {
                  toast.error('Gagal memperbarui status', (error as Error).message);
                }
              }}
            >
              {Object.entries(ADV_STATUS_META).map(([value, meta]) => (
                <option key={value} value={value}>{meta.label}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'items', label: 'Item & Edit Ukuran', count: order.items.length },
          { key: 'schedule', label: 'Jadwal & Tim', count: order.schedule.team_ids.length },
          { key: 'docs', label: 'Dokumentasi & Peta', count: order.photos.length },
          { key: 'revisions', label: 'Log Revisi Ukuran', count: order.revision_logs.length },
        ]}
      />

      {tab === 'items' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><Ruler size={17} /> Item Pekerjaan & Koreksi Ukuran</h3>
              <p>Jika ukuran aktual lapangan berbeda, lakukan revisi agar otomatis tersimpan untuk repeat order berikutnya.</p>
            </div>
            {isOwner && (
              <Button size="sm" variant="soft" icon={<Plus size={15} />} onClick={() => setAddItemOpen(true)}>
                Tambah Item
              </Button>
            )}
          </div>

          <div className="stack-sm">
            {order.items.map((item, idx) => (
              <div className="adv-item-row" key={item.id}>
                {item.photo_url && (
                  <img
                    src={item.photo_url}
                    alt={item.name}
                    style={{ width: 54, height: 54, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border)', flexShrink: 0 }}
                  />
                )}
                <div className="stack-xs" style={{ flex: 1, minWidth: 0 }}>
                  <div className="row-gap">
                    <strong>{idx + 1}. {item.name}</strong>
                    <Badge tone={item.frame_production ? 'indigo' : 'orange'}>
                      {item.frame_production ? 'PRODUKSI RANGKA' : 'REVISUAL / VISUAL'}
                    </Badge>
                    {item.saved_for_repeat && (
                      <Badge tone="teal">Tersimpan untuk Repeat Order</Badge>
                    )}
                  </div>
                  <div className="row-gap small muted">
                    <span>Ukuran Aktif: <b style={{ color: 'var(--ink)' }}>{fmtDim(item.width_m, item.height_m)}</b></span>
                    <span>• Qty: <b>{item.qty}</b></span>
                    <span>• Luas Total: <b>{(item.width_m * item.height_m * item.qty).toFixed(2)} m²</b></span>
                    {item.material && <span>• Bahan: {item.material}</span>}
                  </div>
                  {item.original_width_m !== undefined && item.original_height_m !== undefined && (
                    <span className="small" style={{ color: 'var(--amber)' }}>
                      Ukuran awal sebelum revisi: {fmtDim(item.original_width_m, item.original_height_m)}
                    </span>
                  )}
                  {item.notes && <span className="small muted">Catatan: {item.notes}</span>}
                </div>

                <div className="row-gap">
                  <Button size="sm" variant="secondary" icon={<Ruler size={14} />} onClick={() => openRevisionModal(item)}>
                    Revisi Ukuran
                  </Button>
                  {isOwner && order.items.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Hapus item"
                      onClick={async () => {
                        try {
                          await removeItem(order.id, item.id);
                          toast.info('Item dihapus', item.name);
                        } catch (error) {
                          toast.error('Gagal menghapus item', (error as Error).message);
                        }
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'schedule' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><CalendarClock size={17} /> Jadwal Pemasangan & Penugasan Tim</h3>
              <p>
                {isOwner
                  ? 'Pilih tanggal pelaksanaan, tugaskan tim Advertising, lalu cetak Surat Jalan.'
                  : 'Jadwal pemasangan dan penugasan tim lapangan ditetapkan oleh Owner.'}
              </p>
            </div>
            <Link className="btn btn-soft btn-sm" to={`/advertising/${order.id}/surat-jalan`}>
              <FileText size={15} /> Buka Surat Jalan ({order.schedule.sj_number || 'SJ'})
            </Link>
          </div>

          {!isOwner ? (
            <div className="stack">
              <div className="alert alert-indigo">
                <Lock size={16} />
                <span>Jadwal pemasangan & penugasan tim hanya dapat diubah oleh Owner. Silakan hubungi Owner jika ada kendala jadwal di lapangan.</span>
              </div>
              <div className="form-grid g-3">
                <Field label="Tanggal Pasang">
                  <input className="input" value={order.schedule.install_date ? fmtDate(order.schedule.install_date) : 'Belum dijadwalkan'} readOnly />
                </Field>
                <Field label="Jam Pelaksanaan">
                  <input className="input" value={order.schedule.install_time || '-'} readOnly />
                </Field>
                <Field label="Nomor Surat Jalan">
                  <input className="input" value={order.schedule.sj_number || '-'} readOnly />
                </Field>
              </div>
              <Field label="Tim Lapangan Ditugaskan">
                <AdvTeam teamIds={order.schedule.team_ids} staff={staff} />
              </Field>
              {order.schedule.notes && (
                <Field label="Catatan Peralatan / Mobilisasi">
                  <textarea className="input textarea" rows={2} value={order.schedule.notes} readOnly />
                </Field>
              )}
            </div>
          ) : (
            <form className="stack" onSubmit={saveSchedule}>
              <div className="form-grid g-3">
                <Field label="Tanggal Pasang">
                  <input className="input" type="date" value={installDate} onChange={(e) => setInstallDate(e.target.value)} />
                </Field>
                <Field label="Jam Pelaksanaan">
                  <input className="input" type="time" value={installTime} onChange={(e) => setInstallTime(e.target.value)} />
                </Field>
                <Field label="Nomor Surat Jalan">
                  <input className="input" value={order.schedule.sj_number || 'Otomatis'} readOnly />
                </Field>
              </div>

              <Field label={`Assign Tim Lapangan (${teamIds.length} dari ${staff.length} pegawai)`}>
                <div className="adv-staff-grid">
                  {staff.map((member) => {
                    const active = teamIds.includes(member.id);
                    return (
                      <button
                        type="button"
                        key={member.id}
                        className={`adv-staff-card ${active ? 'selected' : ''}`}
                        onClick={() =>
                          setTeamIds((prev) => (prev.includes(member.id) ? prev.filter((x) => x !== member.id) : [...prev, member.id]))
                        }
                      >
                        <div className="row-between">
                          <strong>{member.name}</strong>
                          {active && <CheckCircle2 size={16} />}
                        </div>
                        <span>{member.role_title}</span>
                        <small className="muted">{member.specialty}</small>
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field label="Catatan Peralatan / Mobilisasi">
                <textarea
                  className="input textarea"
                  rows={2}
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  placeholder="Contoh: Bawa tangga 4m, mesin las portable, kabel rol..."
                />
              </Field>

              <div className="row-gap" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <AdvTeam teamIds={teamIds} staff={staff} />
                <Button type="submit" loading={savingSchedule}>Simpan Jadwal & Tim</Button>
              </div>
            </form>
          )}
        </section>
      )}

      {tab === 'docs' && (
        <div className="stack">
          {order.mode === 'single_outlet' ? (
            <section className="card">
              <div className="card-head">
                <div>
                  <h3><Camera size={17} /> Dokumentasi Single Outlet (Before → After)</h3>
                  <p>Foto kondisi awal (Before) wajib diunggah terlebih dahulu sebelum foto hasil akhir (After) dapat dibuka.</p>
                </div>
                <Badge tone={hasBeforePhoto ? 'teal' : 'amber'}>
                  {hasBeforePhoto ? 'Foto After Terbuka' : 'Foto After Terkunci'}
                </Badge>
              </div>

              <div style={{ marginBottom: 14 }}>
                <Field label="Keterangan foto (opsional)">
                  <input
                    className="input"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    placeholder="Contoh: Fasad tampak depan sebelum & sesudah pemasangan..."
                  />
                </Field>
              </div>

              <div className="adv-doc-columns">
                <div className="adv-doc-box">
                  <div className="row-between">
                    <strong>1. Foto Kondisi Before (Wajib)</strong>
                    <Badge tone={hasBeforePhoto ? 'green' : 'amber'}>{beforePhotos.length} foto</Badge>
                  </div>
                  <p className="muted small">Ambil atau unggah foto area sebelum pemasangan dimulai (kompresi otomatis).</p>
                  <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', width: 'fit-content' }}>
                    <Upload size={14} /> {uploadingKind === 'before' ? 'Mengompres…' : 'Unggah Foto Before'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => handleUploadPhotos(e.target.files, 'before')}
                    />
                  </label>
                  {beforePhotos.length > 0 && (
                    <div className="adv-photo-grid">
                      {beforePhotos.map((ph) => (
                        <div className="adv-photo-card" key={ph.id}>
                          <img src={ph.data_url} alt={ph.caption || 'Before'} />
                          <div className="adv-photo-meta">
                            <div>
                              <span className="small">{ph.caption || 'Before'}</span>
                              <small className="muted" style={{ display: 'block' }}>{ph.uploaded_by}</small>
                            </div>
                            {isOwner && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                title="Hapus foto"
                                onClick={async () => {
                                  try {
                                    await removePhoto(order.id, ph.id);
                                    toast.info('Foto dihapus');
                                  } catch (error) {
                                    toast.error('Gagal menghapus foto', (error as Error).message);
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className={`adv-doc-box ${!hasBeforePhoto ? 'locked' : ''}`}>
                  <div className="row-between">
                    <strong>2. Foto Hasil After</strong>
                    <Badge tone={afterPhotos.length > 0 ? 'green' : 'gray'}>{afterPhotos.length} foto</Badge>
                  </div>
                  {!hasBeforePhoto ? (
                    <div className="alert alert-amber">
                      <Lock size={16} />
                      <span>Upload foto <b>After</b> terkunci. Unggah minimal 1 foto <b>Before</b> terlebih dahulu.</span>
                    </div>
                  ) : (
                    <>
                      <p className="muted small">Dokumentasikan hasil akhir pemasangan yang rapi untuk laporan ke pelanggan.</p>
                      <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer', width: 'fit-content' }}>
                        <Upload size={14} /> {uploadingKind === 'after' ? 'Mengompres…' : 'Unggah Foto After'}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          hidden
                          onChange={(e) => handleUploadPhotos(e.target.files, 'after')}
                        />
                      </label>
                    </>
                  )}
                  {afterPhotos.length > 0 && (
                    <div className="adv-photo-grid">
                      {afterPhotos.map((ph) => (
                        <div className="adv-photo-card" key={ph.id}>
                          <img src={ph.data_url} alt={ph.caption || 'After'} />
                          <div className="adv-photo-meta">
                            <div>
                              <span className="small">{ph.caption || 'After'}</span>
                              <small className="muted" style={{ display: 'block' }}>{ph.uploaded_by}</small>
                            </div>
                            {isOwner && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                title="Hapus foto"
                                onClick={async () => {
                                  try {
                                    await removePhoto(order.id, ph.id);
                                    toast.info('Foto dihapus');
                                  } catch (error) {
                                    toast.error('Gagal menghapus foto', (error as Error).message);
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <div className="stack">
              <section className="card">
                <div className="card-head">
                  <div>
                    <h3><MapPin size={17} /> Peta & Tambah Pin Lokasi (Multi-Pin Area)</h3>
                    <p>Kelola banyak titik pemasangan dan unggah banyak foto sekaligus (batch upload) per titik.</p>
                  </div>
                  <Badge tone="blue">{order.pins.length} pin • {pinPhotos.length} foto</Badge>
                </div>

                <form className="form-grid g-4" onSubmit={handleAddPin}>
                  <Field label="Nama Pin / Titik" required>
                    <input className="input" value={pinLabel} onChange={(e) => setPinLabel(e.target.value)} placeholder="Contoh: Titik 3 — Cabang Sawojajar" />
                  </Field>
                  <Field label="Alamat Titik">
                    <input className="input" value={pinAddress} onChange={(e) => setPinAddress(e.target.value)} placeholder="Jl. Danau Toba..." />
                  </Field>
                  <Field label="Link Google Maps">
                    <div className="gps-input-row">
                      <input className="input" value={pinMapsUrl} onChange={(e) => setPinMapsUrl(e.target.value)} placeholder="https://maps.google.com/..." />
                      <Button type="button" size="sm" variant="soft" loading={pinGpsLoading} icon={<Navigation size={13} />} onClick={handleCapturePinGps}>
                        GPS
                      </Button>
                    </div>
                  </Field>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <Button type="submit" loading={addingPin} icon={<Plus size={15} />} className="full">Tambah Pin</Button>
                  </div>
                </form>
              </section>

              <section className="card">
                <div className="card-head">
                  <div>
                    <h3>Batch Upload Foto Per Pin</h3>
                    <p>Pilih beberapa foto sekaligus dari galeri/kamera untuk pin terpilih (dikompresi otomatis).</p>
                  </div>
                </div>
                <div className="form-grid g-3" style={{ marginBottom: 14 }}>
                  <Field label="Pilih Pin Lokasi">
                    <select className="input" value={selectedPinId} onChange={(e) => setSelectedPinId(e.target.value)}>
                      <option value="">Umum / Tanpa Pin Spesifik</option>
                      {order.pins.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Keterangan Batch (opsional)">
                    <input className="input" value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="Contoh: Progres pasang bracket & LED" />
                  </Field>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <label className="btn btn-primary btn-md full" style={{ cursor: 'pointer' }}>
                      <Upload size={15} /> {uploadingKind ? 'Mengompres Batch…' : 'Batch Upload Foto'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={(e) => handleUploadPhotos(e.target.files, 'pin', selectedPinId || undefined)}
                      />
                    </label>
                  </div>
                </div>

                {order.pins.length > 0 && (
                  <div className="adv-pin-list">
                    {order.pins.map((pin) => {
                      const photosForPin = pinPhotos.filter((ph) => ph.pin_id === pin.id);
                      return (
                        <div className="adv-pin-card" key={pin.id}>
                          <div className="row-between">
                            <div>
                              <strong><MapPin size={14} style={{ verticalAlign: 'middle' }} /> {pin.label}</strong>
                              {pin.address && <p className="muted small" style={{ margin: '2px 0 0' }}>{pin.address}</p>}
                              {pin.notes && <p className="small" style={{ margin: '2px 0 0', color: 'var(--teal-dark)' }}>Catatan: {pin.notes}</p>}
                            </div>
                            <div className="row-gap">
                              {pin.maps_url && (
                                <a className="btn btn-ghost btn-sm" href={pin.maps_url} target="_blank" rel="noreferrer">
                                  Maps <ExternalLink size={12} />
                                </a>
                              )}
                              <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                                <Upload size={13} /> Batch Pin
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  hidden
                                  onChange={(e) => handleUploadPhotos(e.target.files, 'pin', pin.id)}
                                />
                              </label>
                            </div>
                          </div>
                          {photosForPin.length > 0 ? (
                            <div className="adv-photo-grid" style={{ marginTop: 10 }}>
                              {photosForPin.map((ph) => (
                                <div className="adv-photo-card" key={ph.id}>
                                  <img src={ph.data_url} alt={ph.caption || pin.label} />
                                  <div className="adv-photo-meta">
                                    <div>
                                      <span className="small">{ph.caption || pin.label}</span>
                                      <small className="muted" style={{ display: 'block' }}>{ph.uploaded_by}</small>
                                    </div>
                                    {isOwner && (
                                      <button
                                        type="button"
                                        className="icon-btn danger"
                                        title="Hapus foto"
                                        onClick={async () => {
                                          try {
                                            await removePhoto(order.id, ph.id);
                                            toast.info('Foto dihapus');
                                          } catch (error) {
                                            toast.error('Gagal menghapus foto', (error as Error).message);
                                          }
                                        }}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="muted small" style={{ margin: '8px 0 0' }}>Belum ada foto dokumentasi pada pin ini.</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {pinPhotos.filter((ph) => !ph.pin_id).length > 0 && (
                  <div className="stack-sm" style={{ marginTop: 14 }}>
                    <strong>Foto Area Umum</strong>
                    <div className="adv-photo-grid">
                      {pinPhotos
                        .filter((ph) => !ph.pin_id)
                        .map((ph) => (
                          <div className="adv-photo-card" key={ph.id}>
                            <img src={ph.data_url} alt={ph.caption || 'Foto Area'} />
                            <div className="adv-photo-meta">
                              <div>
                                <span className="small">{ph.caption || 'Dokumentasi Area'}</span>
                                <small className="muted" style={{ display: 'block' }}>{ph.uploaded_by}</small>
                              </div>
                              {isOwner && (
                                <button
                                  type="button"
                                  className="icon-btn danger"
                                  title="Hapus foto"
                                  onClick={async () => {
                                    try {
                                      await removePhoto(order.id, ph.id);
                                      toast.info('Foto dihapus');
                                    } catch (error) {
                                      toast.error('Gagal menghapus foto', (error as Error).message);
                                    }
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {sketchPhotos.length > 0 && (
            <section className="card">
              <div className="card-head">
                <div>
                  <h3>Sketsa / Coretan Media Survei</h3>
                  <p>Sketsa ukuran dan coretan posisi pemasangan dari surveyor lapangan.</p>
                </div>
                <Badge tone="indigo">{sketchPhotos.length} sketsa</Badge>
              </div>
              <div className="adv-photo-grid">
                {sketchPhotos.map((sk) => (
                  <div className="adv-photo-card" key={sk.id}>
                    <img src={sk.data_url} alt={sk.caption || 'Sketsa'} />
                    <div className="adv-photo-meta">
                      <div style={{ minWidth: 0 }}>
                        <span className="small" style={{ display: 'block', fontWeight: 600 }}>{sk.item_label || 'Sketsa Lokasi'}</span>
                        <small className="muted" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sk.caption || sk.uploaded_by}
                        </small>
                      </div>
                      {isOwner && (
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Hapus sketsa"
                          onClick={async () => {
                            try {
                              await removePhoto(order.id, sk.id);
                              toast.info('Sketsa dihapus');
                            } catch (error) {
                              toast.error('Gagal menghapus sketsa', (error as Error).message);
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'revisions' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3><History size={17} /> Log Revisi Ukuran & Sinkronisasi Repeat Order</h3>
              <p>Riwayat perubahan ukuran di lapangan beserta sinkronisasi ke Order Printing bila perlu cetak ulang.</p>
            </div>
            {canCreatePrintOrder && (
              <Button size="sm" variant="soft" icon={<ShoppingBag size={14} />} onClick={() => navigate(`/orders/new?from_survey=${order.id}`)}>
                Kirim Ukuran Revisi ke Order Printing
              </Button>
            )}
          </div>

          {order.revision_logs.length === 0 ? (
            <Empty
              icon={<Clock size={24} />}
              title="Belum ada revisi ukuran"
              message="Jika ukuran pemasangan berubah di lapangan, gunakan tombol 'Revisi Ukuran' di tab Item & Edit Ukuran."
            />
          ) : (
            <div className="timeline">
              {order.revision_logs.map((rev) => (
                <div className="timeline-item" key={rev.id}>
                  <span className="timeline-dot stage-acc" />
                  <div className="timeline-content">
                    <div className="row-between">
                      <strong>{rev.item_name}</strong>
                      <span className="muted small">{fmtDateTime(rev.created_at)}</span>
                    </div>
                    <p style={{ margin: '4px 0' }}>
                      Perubahan ukuran: <b>{fmtDim(rev.old_width_m, rev.old_height_m)}</b> → <b style={{ color: 'var(--teal-dark)' }}>{fmtDim(rev.new_width_m, rev.new_height_m)}</b>
                    </p>
                    <p className="muted small" style={{ margin: 0 }}>
                      Alasan: {rev.reason} • Diubah oleh {rev.updated_by}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <Modal
        open={surveyOpen}
        onClose={() => setSurveyOpen(false)}
        title={isOwner ? 'Edit Info Lokasi, PIC & Hasil Survei' : 'Update GPS & Catatan Survei Lapangan'}
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setSurveyOpen(false)}>Batal</Button>
            <Button loading={savingSurvey} onClick={saveSurveyEdit}>Simpan Perubahan</Button>
          </>
        )}
      >
        <form className="stack" onSubmit={saveSurveyEdit}>
          {!isOwner && (
            <div className="alert alert-indigo">
              <Lock size={15} />
              <span>Alamat lokasi & data PIC dikelola Owner; tim lapangan dapat memperbarui link GPS dan catatan survei.</span>
            </div>
          )}
          <Field label="Alamat Lokasi Pemasangan" required={isOwner}>
            <textarea
              className="input textarea"
              rows={2}
              value={surveyForm.location_address}
              disabled={!isOwner}
              onChange={(e) => setSurveyForm({ ...surveyForm, location_address: e.target.value })}
            />
          </Field>
          <div className="form-grid g-2">
            <Field label="Nama PIC Lapangan">
              <input
                className="input"
                value={surveyForm.pic_name}
                disabled={!isOwner}
                onChange={(e) => setSurveyForm({ ...surveyForm, pic_name: e.target.value })}
              />
            </Field>
            <Field label="No. HP PIC">
              <input
                className="input"
                value={surveyForm.pic_phone}
                disabled={!isOwner}
                onChange={(e) => setSurveyForm({ ...surveyForm, pic_phone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Link Google Maps">
            <div className="gps-input-row">
              <input
                className="input"
                value={surveyForm.maps_url}
                onChange={(e) => setSurveyForm({ ...surveyForm, maps_url: e.target.value })}
                placeholder="https://maps.google.com/?q=..."
              />
              <Button
                type="button"
                variant="soft"
                size="sm"
                loading={gpsLoading}
                icon={<Navigation size={14} />}
                onClick={handleCaptureSurveyGps}
              >
                Ambil GPS
              </Button>
            </div>
          </Field>
          <Field label="Catatan Survei / Kondisi Lapangan">
            <textarea className="input textarea" rows={3} value={surveyForm.survey_notes} onChange={(e) => setSurveyForm({ ...surveyForm, survey_notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(revTarget)}
        onClose={() => setRevTarget(null)}
        title={`Revisi Ukuran Lapangan • ${revTarget?.name || ''}`}
        subtitle={revTarget ? `Ukuran saat ini: ${fmtDim(revTarget.width_m, revTarget.height_m)}` : ''}
        size="sm"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setRevTarget(null)}>Batal</Button>
            <Button loading={savingRevision} onClick={submitSizeRevision}>Simpan Revisi Ukuran</Button>
          </>
        )}
      >
        <form className="stack" onSubmit={submitSizeRevision}>
          <div className="form-grid g-2">
            <Field label="Panjang Baru (m)" required>
              <input className="input" type="number" step="0.01" min="0.1" value={revWidth} onChange={(e) => setRevWidth(Number(e.target.value))} />
            </Field>
            <Field label="Tinggi/Lebar Baru (m)" required>
              <input className="input" type="number" step="0.01" min="0.1" value={revHeight} onChange={(e) => setRevHeight(Number(e.target.value))} />
            </Field>
          </div>
          <Field label="Alasan Perubahan Ukuran" required>
            <textarea className="input textarea" rows={2} value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="Contoh: Lebar kanopi aktual setelah dicek 1.5m..." />
          </Field>
          <div className="alert alert-teal">
            <Users size={16} />
            <span>Ukuran baru otomatis dicatat di <b>Log Revisi</b> dan diberi badge <b>Tersimpan untuk Repeat Order</b>.</span>
          </div>
        </form>
      </Modal>

      <Modal
        open={addItemOpen}
        onClose={() => setAddItemOpen(false)}
        title="Tambah Item Pekerjaan Advertising"
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setAddItemOpen(false)}>Batal</Button>
            <Button loading={savingItem} onClick={handleAddItem}>Tambahkan Item</Button>
          </>
        )}
      >
        <form className="stack" onSubmit={handleAddItem}>
          <Field label="Nama Item" required>
            <input className="input" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} placeholder="Contoh: Stiker Kaca Samping" />
          </Field>
          <div className="form-grid g-3">
            <Field label="Panjang (m)" required>
              <input className="input" type="number" step="0.01" min="0.1" value={newItem.width_m} onChange={(e) => setNewItem({ ...newItem, width_m: Number(e.target.value) })} />
            </Field>
            <Field label="Lebar/Tinggi (m)" required>
              <input className="input" type="number" step="0.01" min="0.1" value={newItem.height_m} onChange={(e) => setNewItem({ ...newItem, height_m: Number(e.target.value) })} />
            </Field>
            <Field label="Qty" required>
              <input className="input" type="number" min="1" value={newItem.qty} onChange={(e) => setNewItem({ ...newItem, qty: Math.max(1, Number(e.target.value)) })} />
            </Field>
          </div>
          <Field label="Bahan / Spesifikasi">
            <input className="input" value={newItem.material} onChange={(e) => setNewItem({ ...newItem, material: e.target.value })} />
          </Field>
          <label className="wa-check-row">
            <input type="checkbox" checked={newItem.frame_production} onChange={(e) => setNewItem({ ...newItem, frame_production: e.target.checked })} />
            <span>Termasuk Produksi Rangka</span>
          </label>
          <Field label="Catatan">
            <input className="input" value={newItem.notes} onChange={(e) => setNewItem({ ...newItem, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
