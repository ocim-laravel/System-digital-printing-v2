import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Camera, CheckCircle2, ClipboardCheck, Compass, ExternalLink, Image as ImageIcon,
  LocateFixed, MapPin, MessageCircle, Pencil, PenTool, Plus, Ruler, Save, ShoppingBag, Trash2, Upload, UserCheck, Wrench,
} from 'lucide-react';
import { useAdvertising } from '../../context/AdvertisingContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { compressImageToDataUrl } from '../../lib/imageCompressor';
import { fmtDate, todayISO } from '../../lib/format';
import type {
  AdvertisingDocPhoto,
  AdvertisingItem,
  AdvertisingTask,
  AdvertisingTaskStatus,
  AdvertisingTaskType,
} from '../../lib/types';
import {
  Badge, Button, Empty, ErrorState, Field, Modal, PageHeader, SearchBox, Tabs,
  ConfirmDialog,
} from '../../components/ui';
import SketchPad from '../../components/SketchPad';
import {
  AdvTaskStatusBadge, AdvTaskTypeBadge, buildOwnerWaUrl, captureGpsUrl, fmtDim,
} from './shared';

interface TaskFormState {
  type: AdvertisingTaskType;
  title: string;
  customer_name: string;
  customer_company: string;
  customer_phone: string;
  location_address: string;
  maps_url: string;
  pic_name: string;
  pic_phone: string;
  assigned_staff_id: string;
  scheduled_date: string;
  notes: string;
}

const emptyTaskForm = (defaultStaffId: string): TaskFormState => ({
  type: 'survei',
  title: '',
  customer_name: '',
  customer_company: '',
  customer_phone: '',
  location_address: '',
  maps_url: '',
  pic_name: '',
  pic_phone: '',
  assigned_staff_id: defaultStaffId,
  scheduled_date: todayISO(),
  notes: '',
});

export default function AdvertisingTasksPage() {
  const { tasks, staff, addTask, updateTask, updateTaskStatus, deleteTask, error } = useAdvertising();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isOwner = ['super_admin', 'owner'].includes(user?.role || '');
  const canCreatePrintOrder = ['super_admin', 'owner', 'admin'].includes(user?.role || '');

  const [tab, setTab] = useState(user?.role === 'advertising' ? 'saya' : 'semua');
  const [q, setQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmTask, setConfirmTask] = useState<{ id: string; code: string; title: string } | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [gettingGps, setGettingGps] = useState(false);
  const [form, setForm] = useState<TaskFormState>(() => emptyTaskForm(staff[0]?.id || 'staff-1'));

  const [surveyModalTask, setSurveyModalTask] = useState<AdvertisingTask | null>(null);
  const [surveyStep, setSurveyStep] = useState<'items' | 'sketch'>('items');
  const [surveyNotes, setSurveyNotes] = useState('');
  const [surveyMapsUrl, setSurveyMapsUrl] = useState('');
  const [measuredItems, setMeasuredItems] = useState<AdvertisingItem[]>([]);
  const [surveyPhotos, setSurveyPhotos] = useState<AdvertisingDocPhoto[]>([]);
  const [surveySketches, setSurveySketches] = useState<AdvertisingDocPhoto[]>([]);
  const [selectedSketchMediaId, setSelectedSketchMediaId] = useState<string>('general');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [uploadingSketch, setUploadingSketch] = useState(false);
  const [savingSurvey, setSavingSurvey] = useState(false);

  const isMyTask = (t: AdvertisingTask) => {
    if (!user) return false;
    if (t.assigned_staff_id === `user-${user.id}`) return true;
    const assigned = staff.find((s) => s.id === t.assigned_staff_id);
    return Boolean(assigned && assigned.name.toLowerCase() === user.name.toLowerCase());
  };

  const myTasksCount = useMemo(() => tasks.filter(isMyTask).length, [tasks, staff, user?.id, user?.name]);

  const filtered = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    return tasks.filter((t) => {
      if (tab === 'saya' && !isMyTask(t)) return false;
      if (tab === 'survei' && t.type !== 'survei') return false;
      if (tab === 'owner_review' && t.status !== 'submitted_to_owner') return false;
      if (tab === 'operasional' && t.type === 'survei') return false;
      if (tab === 'selesai' && !['completed', 'converted_to_order'].includes(t.status)) return false;
      if (!keyword) return true;
      return [t.code, t.title, t.customer_name, t.customer_company, t.location_address]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword));
    });
  }, [tasks, tab, q, staff, user?.id, user?.name]);

  const handleCaptureGpsForForm = async () => {
    setGettingGps(true);
    try {
      const url = await captureGpsUrl();
      setForm((prev) => ({ ...prev, maps_url: url }));
      toast.success('Titik GPS berhasil diambil');
    } catch (error) {
      toast.warning('GPS tidak tersedia', (error as Error).message);
    } finally {
      setGettingGps(false);
    }
  };

  const handleCaptureGpsForSurvey = async () => {
    setGettingGps(true);
    try {
      const url = await captureGpsUrl();
      setSurveyMapsUrl(url);
      toast.success('Titik GPS lokasi survei tersimpan');
    } catch (error) {
      toast.warning('GPS tidak tersedia', (error as Error).message);
    } finally {
      setGettingGps(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.customer_name.trim() || !form.location_address.trim()) {
      return toast.warning('Data belum lengkap', 'Judul tugas, nama pelanggan, dan alamat wajib diisi.');
    }
    setCreatingTask(true);
    try {
      const created = await addTask({
        type: form.type,
        status: form.type === 'survei' ? 'pending_survey' : 'in_progress',
        title: form.title.trim(),
        customer_name: form.customer_name.trim(),
        customer_company: form.customer_company.trim() || undefined,
        customer_phone: form.customer_phone.trim() || '-',
        location_address: form.location_address.trim(),
        maps_url: form.maps_url.trim() || undefined,
        pic_name: form.pic_name.trim() || form.customer_name.trim(),
        pic_phone: form.pic_phone.trim() || form.customer_phone.trim() || '-',
        assigned_staff_id: form.assigned_staff_id,
        scheduled_date: form.scheduled_date,
        notes: form.notes.trim() || undefined,
        created_by: user?.name || 'Owner',
      });
      toast.success('Tugas berhasil dibuat', `${created.code} ditugaskan ke tim lapangan.`);
      setCreateOpen(false);
      setForm(emptyTaskForm(staff[0]?.id || 'staff-1'));
    } catch (error) {
      toast.error('Gagal membuat tugas', (error as Error).message);
    } finally {
      setCreatingTask(false);
    }
  };

  const makeEmptySurveyItem = (seq = 1): AdvertisingItem => ({
    id: `srv-it-${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 5)}`,
    name: '',
    width_m: 2,
    height_m: 1,
    qty: 1,
    frame_production: true,
    material: 'Flexi Korea 440gr',
    notes: '',
    photo_url: '',
  });

  const openSurveyModal = (task: AdvertisingTask, startStep: 'items' | 'sketch' = 'items') => {
    const initialItems =
      task.measured_items && task.measured_items.length
        ? structuredClone(task.measured_items)
        : [makeEmptySurveyItem(1)];
    setSurveyModalTask(task);
    setSurveyStep(startStep);
    setSurveyNotes(task.survey_notes || '');
    setSurveyMapsUrl(task.maps_url || '');
    setMeasuredItems(initialItems);
    setSurveyPhotos(task.photos ? structuredClone(task.photos) : []);
    setSurveySketches(task.sketches ? structuredClone(task.sketches) : []);
    setSelectedSketchMediaId(initialItems[0]?.id || 'general');
  };

  const handleUploadItemPhoto = async (itemId: string, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingItemId(itemId);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setMeasuredItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, photo_url: dataUrl, photo_caption: file.name }
            : it,
        ),
      );
      toast.success('Foto item tersimpan', file.name);
    } catch (error) {
      toast.error('Gagal memproses foto item', (error as Error).message);
    } finally {
      setUploadingItemId(null);
    }
  };

  const handleUploadSurveyPhoto = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploadingPhoto(true);
    try {
      const added: AdvertisingDocPhoto[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const dataUrl = await compressImageToDataUrl(file);
        added.push({
          id: `srv-ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'before',
          data_url: dataUrl,
          caption: file.name,
          uploaded_by: user?.name || 'Surveyor',
          created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        });
      }
      setSurveyPhotos((prev) => [...prev, ...added]);
      toast.success('Foto lokasi ditambahkan', `${added.length} foto siap dilampirkan.`);
    } catch (error) {
      toast.error('Gagal memproses foto', (error as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const getMediaLabel = (mediaId: string) => {
    if (mediaId === 'general') return 'Tampak Depan / Keseluruhan Lokasi';
    const found = measuredItems.find((it) => it.id === mediaId);
    return found ? `${found.name} (${fmtDim(found.width_m, found.height_m)})` : 'Media Lokasi';
  };

  const handleUploadSketchFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploadingSketch(true);
    try {
      const targetLabel = getMediaLabel(selectedSketchMediaId);
      const added: AdvertisingDocPhoto[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const dataUrl = await compressImageToDataUrl(file);
        added.push({
          id: `srv-sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'sketch',
          item_id: selectedSketchMediaId,
          item_label: targetLabel,
          data_url: dataUrl,
          caption: file.name,
          uploaded_by: user?.name || 'Surveyor',
          created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        });
      }
      setSurveySketches((prev) => [...prev, ...added]);
      toast.success('Sketsa berhasil diunggah', `${added.length} sketsa untuk ${targetLabel}.`);
    } catch (error) {
      toast.error('Gagal mengunggah sketsa', (error as Error).message);
    } finally {
      setUploadingSketch(false);
    }
  };

  const handleSaveCanvasSketch = (dataUrl: string, caption: string) => {
    const targetLabel = getMediaLabel(selectedSketchMediaId);
    const entry: AdvertisingDocPhoto = {
      id: `srv-sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'sketch',
      item_id: selectedSketchMediaId,
      item_label: targetLabel,
      data_url: dataUrl,
      caption,
      uploaded_by: user?.name || 'Surveyor',
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    setSurveySketches((prev) => [...prev, entry]);
    toast.success('Coretan sketsa disimpan', targetLabel);
  };

  const validateAndSaveItemsStep = async (goToSketch: boolean) => {
    if (!surveyModalTask) return;
    if (measuredItems.length === 0) {
      return toast.warning('Belum ada item ukur', 'Tambahkan minimal 1 item hasil pengukuran.');
    }
    for (let i = 0; i < measuredItems.length; i += 1) {
      const it = measuredItems[i];
      if (!it.name.trim() || Number(it.width_m) <= 0 || Number(it.height_m) <= 0) {
        return toast.warning(`Item #${i + 1} belum lengkap`, 'Nama item, panjang, dan lebar wajib diisi (> 0).');
      }
      if (!it.photo_url) {
        return toast.warning(
          `Foto Item #${i + 1} wajib diunggah`,
          `Unggah foto media "${it.name}" dari kamera atau galeri terlebih dahulu.`,
        );
      }
    }

    const syncedPhotos: AdvertisingDocPhoto[] = [
      ...surveyPhotos.filter((p) => !p.item_id),
      ...measuredItems.map((it) => ({
        id: `item-ph-${it.id}`,
        kind: 'before' as const,
        item_id: it.id,
        item_label: it.name,
        data_url: it.photo_url || '',
        caption: `${it.name} (${fmtDim(it.width_m, it.height_m)})`,
        uploaded_by: user?.name || 'Surveyor',
        created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
      })),
    ];

    const nextStatus: AdvertisingTaskStatus =
      surveyModalTask.status === 'submitted_to_owner' ? 'submitted_to_owner' : 'in_progress';

    setSavingSurvey(true);
    try {
      await updateTask(surveyModalTask.id, {
        maps_url: surveyMapsUrl.trim() || undefined,
        survey_notes: surveyNotes.trim(),
        measured_items: measuredItems,
        photos: syncedPhotos,
        sketches: surveySketches,
        status: nextStatus,
      });
      setSurveyPhotos(syncedPhotos);
      setSurveyModalTask((prev) =>
        prev
          ? {
              ...prev,
              maps_url: surveyMapsUrl.trim() || undefined,
              survey_notes: surveyNotes.trim(),
              measured_items: measuredItems,
              photos: syncedPhotos,
              sketches: surveySketches,
              status: nextStatus,
            }
          : null,
      );

      if (goToSketch) {
        if (!selectedSketchMediaId || (selectedSketchMediaId !== 'general' && !measuredItems.some((m) => m.id === selectedSketchMediaId))) {
          setSelectedSketchMediaId(measuredItems[0]?.id || 'general');
        }
        setSurveyStep('sketch');
        toast.success(
          'Item survei berhasil disimpan!',
          'Silakan lanjut upload sketsa / buat coretan sesuai media di lokasi.',
        );
      } else {
        toast.success('Hasil item survei disimpan', surveyModalTask.code);
      }
    } catch (error) {
      toast.error('Gagal menyimpan survei', (error as Error).message);
    } finally {
      setSavingSurvey(false);
    }
  };

  const saveSurveyFinal = async (submitToOwner: boolean) => {
    if (!surveyModalTask) return;
    const validItems = measuredItems.filter((it) => it.name.trim() && Number(it.width_m) > 0 && Number(it.height_m) > 0);
    if (submitToOwner && validItems.length === 0) {
      return toast.warning('Isi minimal 1 item hasil ukur', 'Nama item, panjang, dan lebar harus lebih dari 0.');
    }
    if (submitToOwner && validItems.some((it) => !it.photo_url)) {
      setSurveyStep('items');
      return toast.warning('Foto setiap item wajib diunggah', 'Lengkapi foto item pada Langkah 1 terlebih dahulu.');
    }
    const nextStatus: AdvertisingTaskStatus = submitToOwner ? 'submitted_to_owner' : 'in_progress';
    setSavingSurvey(true);
    try {
      await updateTask(surveyModalTask.id, {
        maps_url: surveyMapsUrl.trim() || undefined,
        survey_notes: surveyNotes.trim(),
        measured_items: validItems,
        photos: surveyPhotos,
        sketches: surveySketches,
        status: nextStatus,
      });
      toast.success(
        submitToOwner ? 'Survei & sketsa dilaporkan ke Owner' : 'Draft survei & sketsa disimpan',
        submitToOwner
          ? `${surveyModalTask.code} dikirim ke Owner (${validItems.length} item, ${surveySketches.length} sketsa). Tidak mengirim pesan otomatis ke pelanggan.`
          : `${surveyModalTask.code} (${validItems.length} item, ${surveySketches.length} sketsa).`,
      );
      setSurveyModalTask(null);
    } catch (error) {
      toast.error('Gagal menyimpan survei', (error as Error).message);
    } finally {
      setSavingSurvey(false);
    }
  };

  return (
    <div className="stack-lg">
      {error && tasks.length === 0 && (
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      )}
      <PageHeader
        eyebrow="Divisi Advertising"
        title="Survei Outlet & Tugas Tim"
        subtitle="Tim Advertising berfokus pada survei ukuran, pengerjaan rangka & pemasangan lapangan. Pembuatan SPK dan notifikasi ke pelanggan ditangani oleh Owner."
        actions={(
          <>
            <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={() => navigate('/advertising')}>
              Daftar SPK
            </Button>
            {isOwner && (
              <Button icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
                Buat Tugas / Survei
              </Button>
            )}
          </>
        )}
      />

      <div className="alert alert-teal">
        <Compass size={18} />
        <div>
          <strong>Pembagian Tugas Advertising vs Owner:</strong> Owner membuat perintah survei/SPK dan menghubungi pelanggan langsung. Pegawai Advertising fokus menjalankan <b>survei ukuran &amp; foto</b>, <b>pengerjaan rangka</b>, serta <b>pemasangan</b> — hasil survei hanya dilaporkan internal ke Owner.
        </div>
      </div>

      <section className="card">
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <Tabs
            active={tab}
            onChange={setTab}
            tabs={[
              ...(myTasksCount > 0 || user?.role === 'advertising' ? [{ key: 'saya', label: 'Tugas Saya', count: myTasksCount }] : []),
              { key: 'semua', label: 'Semua Tugas', count: tasks.length },
              { key: 'survei', label: 'Survei Outlet', count: tasks.filter((t) => t.type === 'survei').length },
              { key: 'owner_review', label: 'Siap Dikonversi', count: tasks.filter((t) => t.status === 'submitted_to_owner').length },
              { key: 'operasional', label: 'Tugas Lapangan', count: tasks.filter((t) => t.type !== 'survei').length },
              { key: 'selesai', label: 'Selesai', count: tasks.filter((t) => ['completed', 'converted_to_order'].includes(t.status)).length },
            ]}
          />
          <SearchBox value={q} onChange={setQ} placeholder="Cari kode tugas, pelanggan, lokasi..." />
        </div>

        {filtered.length === 0 ? (
          <Empty
            icon={<ClipboardCheck size={26} />}
            title="Belum ada tugas tim"
            message={isOwner
              ? 'Buat perintah survei lokasi atau tugas pemasangan lapangan untuk tim Advertising.'
              : 'Belum ada tugas atau perintah survei yang ditugaskan kepada tim saat ini.'}
            action={isOwner ? <Button icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>Buat Tugas Baru</Button> : undefined}
          />
        ) : (
          <div className="adv-task-list">
            {filtered.map((task) => {
              const assignee = staff.find((s) => s.id === task.assigned_staff_id);
              const ownerWaLink = isOwner
                ? buildOwnerWaUrl(
                    task.customer_phone,
                    `Halo Bapak/Ibu ${task.customer_name}, tim survei Reffo telah menyelesaikan pengukuran lokasi ${task.customer_company || task.location_address} (${task.code}). Kami lanjutkan penawaran dan jadwal produksi ya.`,
                  )
                : null;
              return (
                <article className="adv-task-card" key={task.id}>
                  <div className="adv-task-head">
                    <div className="stack-xs">
                      <div className="row-gap">
                        <strong>{task.code}</strong>
                        <AdvTaskTypeBadge type={task.type} />
                        <AdvTaskStatusBadge status={task.status} />
                      </div>
                      <h3>{task.title}</h3>
                    </div>
                    {isOwner && (
                      <div className="row-gap">
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 size={14} />}
                          onClick={async () => {
                            try {
                              await deleteTask(task.id);
                              toast.info('Tugas dihapus', task.code);
                            } catch (error) {
                              toast.error('Gagal menghapus tugas', (error as Error).message);
                            }
                          }}
                          title="Hapus tugas"
                        />
                      </div>
                    )}
                  </div>

                  <div className="adv-task-meta">
                    <div>
                      <span className="muted small">Pelanggan / Outlet</span>
                      <strong>{task.customer_company || task.customer_name}</strong>
                      <small className="muted">{task.customer_name} • PIC: {task.pic_name} ({task.pic_phone})</small>
                    </div>
                    <div>
                      <span className="muted small">Lokasi</span>
                      <strong><MapPin size={13} style={{ verticalAlign: 'middle' }} /> {task.location_address}</strong>
                      {task.maps_url && (
                        <a className="link-inline small" href={task.maps_url} target="_blank" rel="noreferrer">
                          Buka Google Maps <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div>
                      <span className="muted small">Petugas & Jadwal</span>
                      <strong><UserCheck size={13} style={{ verticalAlign: 'middle' }} /> {assignee?.name || 'Belum ditugaskan'}</strong>
                      <small className="muted">Jadwal: {fmtDate(task.scheduled_date)}</small>
                    </div>
                  </div>

                  {task.notes && <p className="muted small" style={{ margin: 0 }}>Instruksi: {task.notes}</p>}

                  {(task.survey_notes || (task.measured_items && task.measured_items.length > 0) || (task.sketches && task.sketches.length > 0)) && (
                    <div className="adv-survey-box">
                      <div className="row-between">
                        <strong><Ruler size={14} /> Hasil Survei & Ukuran Lapangan</strong>
                        <div className="row-gap">
                          {task.photos && task.photos.length > 0 && <Badge tone="teal">{task.photos.length} foto</Badge>}
                          {task.sketches && task.sketches.length > 0 && <Badge tone="indigo">{task.sketches.length} sketsa media</Badge>}
                        </div>
                      </div>
                      {task.survey_notes && <p className="small" style={{ margin: '4px 0 8px' }}>{task.survey_notes}</p>}
                      {task.measured_items && task.measured_items.length > 0 && (
                        <div className="adv-mini-items">
                          {task.measured_items.map((it) => (
                            <div key={it.id} className="adv-mini-item">
                              <div className="row-gap">
                                {it.photo_url && (
                                  <img
                                    src={it.photo_url}
                                    alt={it.name}
                                    style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border)' }}
                                  />
                                )}
                                <span><b>{it.name}</b> • {fmtDim(it.width_m, it.height_m)} ({it.qty} pcs)</span>
                              </div>
                              <span className="muted small">{it.material || 'Standar'} {it.frame_production ? '• + Rangka' : ''}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {task.sketches && task.sketches.length > 0 && (
                        <div className="adv-sketch-strip">
                          {task.sketches.map((sk) => (
                            <div className="adv-sketch-mini" key={sk.id} title={sk.item_label || sk.caption}>
                              <img src={sk.data_url} alt={sk.caption || 'Sketsa'} />
                              <span>{sk.item_label || 'Sketsa Lokasi'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="adv-task-actions">
                    {task.type === 'survei' && (
                      <>
                        <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => openSurveyModal(task, 'items')}>
                          {task.measured_items?.length ? 'Edit Hasil Survei' : 'Input Hasil Survei'}
                        </Button>
                        {(task.measured_items?.length || 0) > 0 && (
                          <Button size="sm" variant="soft" icon={<PenTool size={14} />} onClick={() => openSurveyModal(task, 'sketch')}>
                            Upload Sketsa / Coretan
                          </Button>
                        )}
                      </>
                    )}

                    {task.type === 'survei' && (task.status === 'submitted_to_owner' || (task.measured_items?.length || 0) > 0) && (
                      <>
                        {canCreatePrintOrder ? (
                          <Button
                            size="sm"
                            icon={<ShoppingBag size={14} />}
                            onClick={() => navigate(`/orders/new?from_survey=${task.id}`)}
                          >
                            Konversi ke Order Printing
                          </Button>
                        ) : task.status === 'submitted_to_owner' ? (
                          <Badge tone="amber">Menunggu Owner buat Order / SPK</Badge>
                        ) : null}
                        {isOwner && (
                          <Button
                            size="sm"
                            variant="soft"
                            icon={<Wrench size={14} />}
                            onClick={() => navigate(`/advertising/create?from_survey=${task.id}`)}
                          >
                            Buat SPK Advertising
                          </Button>
                        )}
                        {isOwner && ownerWaLink && (
                          <a
                            className="btn btn-secondary btn-sm"
                            href={ownerWaLink}
                            target="_blank"
                            rel="noreferrer"
                            title="Notifikasi manual oleh Owner langsung ke pelanggan"
                          >
                            <MessageCircle size={14} /> Hubungi Pelanggan (Owner)
                          </a>
                        )}
                      </>
                    )}

                    {task.status === 'pending_survey' && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={async () => {
                          try {
                            await updateTaskStatus(task.id, 'in_progress');
                          } catch (error) {
                            toast.error('Gagal memperbarui status', (error as Error).message);
                          }
                        }}
                      >
                        Mulai Kerjakan
                      </Button>
                    )}
                    {task.status !== 'completed' && task.status !== 'converted_to_order' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<CheckCircle2 size={14} />}
                        onClick={async () => {
                          try {
                            await updateTaskStatus(task.id, 'completed');
                            toast.success('Tugas diselesaikan', task.code);
                          } catch (error) {
                            toast.error('Gagal menyelesaikan tugas', (error as Error).message);
                          }
                        }}
                      >
                        Tandai Selesai
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Tugas / Perintah Survei"
        subtitle="Tugaskan surveyor atau teknisi lapangan dari tim Advertising."
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button loading={creatingTask} onClick={handleCreateTask}>Simpan Tugas</Button>
          </>
        )}
      >
        <form className="stack" onSubmit={handleCreateTask}>
          <div className="form-grid g-2">
            <Field label="Jenis Tugas" required>
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AdvertisingTaskType })}>
                <option value="survei">Survei Outlet / Ukur Lokasi</option>
                <option value="pasang">Pemasangan Lapangan</option>
                <option value="revisual">Revisual / Ganti Visual</option>
                <option value="maintenance">Maintenance / Cek Listrik</option>
              </select>
            </Field>
            <Field label="Tanggal Jadwal" required>
              <input className="input" type="date" value={form.scheduled_date} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} />
            </Field>
          </div>

          <Field label="Judul Tugas / Perintah" required>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Survei Ukur Fasad Toko Roti Harum" />
          </Field>

          <div className="form-grid g-2">
            <Field label="Nama Pelanggan" required>
              <input className="input" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} />
            </Field>
            <Field label="Perusahaan / Nama Outlet">
              <input className="input" value={form.customer_company} onChange={(e) => setForm({ ...form, customer_company: e.target.value })} />
            </Field>
            <Field label="No. HP Pelanggan">
              <input className="input" value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} />
            </Field>
            <Field label="Petugas Advertising" required>
              <select className="input" value={form.assigned_staff_id} onChange={(e) => setForm({ ...form, assigned_staff_id: e.target.value })}>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.role_title})</option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Alamat Lokasi" required>
            <textarea className="input textarea" rows={2} value={form.location_address} onChange={(e) => setForm({ ...form, location_address: e.target.value })} />
          </Field>

          <div className="form-grid g-3">
            <Field label="Nama PIC Lokasi">
              <input className="input" value={form.pic_name} onChange={(e) => setForm({ ...form, pic_name: e.target.value })} />
            </Field>
            <Field label="No. HP PIC">
              <input className="input" value={form.pic_phone} onChange={(e) => setForm({ ...form, pic_phone: e.target.value })} />
            </Field>
            <Field label="Link Google Maps">
              <div className="gps-input-row">
                <input className="input" value={form.maps_url} onChange={(e) => setForm({ ...form, maps_url: e.target.value })} placeholder="https://maps.google.com/..." />
                <Button type="button" size="sm" variant="soft" icon={<LocateFixed size={14} />} loading={gettingGps} onClick={handleCaptureGpsForForm}>
                  GPS
                </Button>
              </div>
            </Field>
          </div>

          <Field label="Instruksi Tambahan">
            <textarea className="input textarea" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Detail area yang perlu diukur atau catatan khusus..." />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(surveyModalTask)}
        onClose={() => setSurveyModalTask(null)}
        title={`Input Hasil Survei • ${surveyModalTask?.code || ''}`}
        subtitle={surveyModalTask ? `${surveyModalTask.customer_company || surveyModalTask.customer_name} — ${surveyModalTask.location_address}` : ''}
        size="lg"
        footer={
          surveyStep === 'items' ? (
            <>
              <Button variant="secondary" onClick={() => setSurveyModalTask(null)}>Batal</Button>
              <Button variant="soft" icon={<Save size={14} />} loading={savingSurvey} onClick={() => validateAndSaveItemsStep(false)}>
                Simpan Draft Item
              </Button>
              <Button icon={<ArrowRight size={14} />} loading={savingSurvey} onClick={() => validateAndSaveItemsStep(true)}>
                Simpan & Lanjut Upload Sketsa
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" icon={<ArrowLeft size={14} />} onClick={() => setSurveyStep('items')}>
                Kembali ke Item
              </Button>
              <Button variant="soft" loading={savingSurvey} onClick={() => saveSurveyFinal(false)}>Simpan Draft</Button>
              <Button icon={<CheckCircle2 size={14} />} loading={savingSurvey} onClick={() => saveSurveyFinal(true)}>
                Selesai & Laporkan ke Owner
              </Button>
            </>
          )
        }
      >
        <div className="stack">
          <div className="adv-survey-stepper">
            <button
              type="button"
              className={`adv-step-pill ${surveyStep === 'items' ? 'active' : 'done'}`}
              onClick={() => setSurveyStep('items')}
            >
              <span>1</span>
              <div>
                <strong>Item Ukur & Foto Media</strong>
                <small>{measuredItems.length} item • wajib foto tiap item</small>
              </div>
            </button>
            <button
              type="button"
              className={`adv-step-pill ${surveyStep === 'sketch' ? 'active' : ''}`}
              onClick={() => validateAndSaveItemsStep(true)}
            >
              <span>2</span>
              <div>
                <strong>Sketsa / Coretan Lokasi</strong>
                <small>{surveySketches.length} sketsa media tersimpan</small>
              </div>
            </button>
          </div>

          {surveyStep === 'items' ? (
            <div className="stack">
              <Field label="Titik Koordinat Google Maps Lokasi">
                <div className="gps-input-row">
                  <input
                    className="input"
                    value={surveyMapsUrl}
                    onChange={(e) => setSurveyMapsUrl(e.target.value)}
                    placeholder="https://maps.google.com/?q=..."
                  />
                  <Button type="button" size="sm" variant="soft" icon={<LocateFixed size={14} />} loading={gettingGps} onClick={handleCaptureGpsForSurvey}>
                    Ambil Titik GPS
                  </Button>
                </div>
              </Field>
              <Field label="Catatan Hasil Survei Lapangan" hint="Kondisi dinding/kanopi, kebutuhan tangga, kelistrikan, dll.">
                <textarea className="input textarea" rows={2} value={surveyNotes} onChange={(e) => setSurveyNotes(e.target.value)} placeholder="Contoh: Ruko lebar 4.5m, permukaan bata ringan, perlu bracket tambahan..." />
              </Field>

              <div className="stack-sm">
                <div className="row-between">
                  <strong>Item Hasil Pengukuran ({measuredItems.length})</strong>
                  <Badge tone="amber">Wajib upload foto setiap item (Mobile)</Badge>
                </div>

                {measuredItems.map((it, idx) => (
                  <div className={`item-card ${!it.photo_url ? 'adv-item-need-photo' : ''}`} key={it.id}>
                    <div className="item-card-head">
                      <span className="item-no">Item Ukur #{idx + 1}</span>
                      <div className="row-gap">
                        {it.photo_url ? <Badge tone="green">Foto siap</Badge> : <Badge tone="amber">Belum ada foto</Badge>}
                        {measuredItems.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => setMeasuredItems((prev) => prev.filter((x) => x.id !== it.id))}
                            title="Hapus item"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="form-grid g-4">
                      <Field label="Nama Item" required className="span-2">
                        <input
                          className="input"
                          value={it.name}
                          onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, name: e.target.value } : x)))}
                          placeholder="Contoh: Papan Nama Utama"
                        />
                      </Field>
                      <Field label="Panjang (m)" required>
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min="0.1"
                          value={it.width_m}
                          onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, width_m: Number(e.target.value) } : x)))}
                        />
                      </Field>
                      <Field label="Lebar/Tinggi (m)" required>
                        <input
                          className="input"
                          type="number"
                          step="0.01"
                          min="0.1"
                          value={it.height_m}
                          onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, height_m: Number(e.target.value) } : x)))}
                        />
                      </Field>
                    </div>
                    <div className="form-grid g-3">
                      <Field label="Qty">
                        <input
                          className="input"
                          type="number"
                          min="1"
                          value={it.qty}
                          onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))}
                        />
                      </Field>
                      <Field label="Rekomendasi Bahan">
                        <input
                          className="input"
                          value={it.material || ''}
                          onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, material: e.target.value } : x)))}
                        />
                      </Field>
                      <Field label="Produksi Rangka">
                        <label className="wa-check-row" style={{ marginTop: 2 }}>
                          <input
                            type="checkbox"
                            checked={it.frame_production}
                            onChange={(e) => setMeasuredItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, frame_production: e.target.checked } : x)))}
                          />
                          <span>Perlu Rangka Baru</span>
                        </label>
                      </Field>
                    </div>

                    <div className="adv-item-photo-box">
                      <div className="row-between">
                        <span className="small">
                          <b>Foto Media / Lokasi Item *</b>{' '}
                          <span className="muted">(Wajib untuk pengguna mobile)</span>
                        </span>
                        <div className="row-gap">
                          <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                            <Camera size={14} /> {uploadingItemId === it.id ? 'Mengompres…' : 'Kamera HP'}
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              hidden
                              onChange={(e) => handleUploadItemPhoto(it.id, e.target.files)}
                            />
                          </label>
                          <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                            <ImageIcon size={14} /> Galeri
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(e) => handleUploadItemPhoto(it.id, e.target.files)}
                            />
                          </label>
                        </div>
                      </div>
                      {it.photo_url ? (
                        <div className="adv-item-photo-preview">
                          <img src={it.photo_url} alt={it.name || `Item #${idx + 1}`} />
                          <div className="stack-xs" style={{ flex: 1, minWidth: 0 }}>
                            <strong className="small">{it.photo_caption || 'Foto item survei'}</strong>
                            <span className="muted small">Foto siap dilampirkan dan dapat dicoret di langkah sketsa.</span>
                          </div>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Hapus foto item"
                            onClick={() =>
                              setMeasuredItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, photo_url: '', photo_caption: undefined } : x)),
                              )
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ) : (
                        <p className="small" style={{ margin: 0, color: 'var(--amber)' }}>
                          Belum ada foto. Ambil foto titik lokasi media ini agar ukuran akurat.
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="adv-add-item-continuous"
                  onClick={() => setMeasuredItems((prev) => [...prev, makeEmptySurveyItem(prev.length + 1)])}
                >
                  <Plus size={16} />
                  <span>Tambah Item Ukur Berikutnya (#{measuredItems.length + 1})</span>
                </button>
              </div>

              <div className="stack-sm">
                <div className="row-between">
                  <strong>Foto Lokasi Umum Tambahan (Opsional)</strong>
                  <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                    <Camera size={14} /> {uploadingPhoto ? 'Mengompres…' : 'Unggah Foto Tambahan'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => handleUploadSurveyPhoto(e.target.files)}
                    />
                  </label>
                </div>
                {surveyPhotos.filter((ph) => !ph.item_id).length > 0 && (
                  <div className="adv-photo-grid">
                    {surveyPhotos
                      .filter((ph) => !ph.item_id)
                      .map((ph) => (
                        <div className="adv-photo-card" key={ph.id}>
                          <img src={ph.data_url} alt={ph.caption || 'Foto survei'} />
                          <div className="adv-photo-meta">
                            <span className="small">{ph.caption || 'Foto survei'}</span>
                            <button
                              type="button"
                              className="icon-btn danger"
                              onClick={() => setSurveyPhotos((prev) => prev.filter((x) => x.id !== ph.id))}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="stack">
              <div className="alert alert-teal">
                <PenTool size={17} />
                <div>
                  <strong>Item Survei Tersimpan!</strong> Pilih media yang ada di lokasi lalu unggah foto kertas sketsa atau buat coretan langsung di layar HP/komputer.
                </div>
              </div>

              <div className="stack-xs">
                <span className="small"><b>1. Pilih Media Lokasi yang Disketsa</b></span>
                <div className="adv-sketch-media-tabs">
                  {measuredItems.map((it) => {
                    const count = surveySketches.filter((sk) => sk.item_id === it.id).length;
                    const active = selectedSketchMediaId === it.id;
                    return (
                      <button
                        type="button"
                        key={it.id}
                        className={`adv-sketch-media-chip ${active ? 'active' : ''}`}
                        onClick={() => setSelectedSketchMediaId(it.id)}
                      >
                        {it.photo_url && <img src={it.photo_url} alt={it.name} />}
                        <div>
                          <strong>{it.name}</strong>
                          <span>{fmtDim(it.width_m, it.height_m)} • {count} sketsa</span>
                        </div>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`adv-sketch-media-chip ${selectedSketchMediaId === 'general' ? 'active' : ''}`}
                    onClick={() => setSelectedSketchMediaId('general')}
                  >
                    <div>
                      <strong>Fasad / Keseluruhan Lokasi</strong>
                      <span>{surveySketches.filter((sk) => sk.item_id === 'general' || !sk.item_id).length} sketsa</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="adv-doc-box">
                <div className="row-between">
                  <div>
                    <strong>2. Upload Foto Sketsa / Coretan Kertas</strong>
                    <p className="muted small" style={{ margin: '2px 0 0' }}>
                      Untuk: <b>{getMediaLabel(selectedSketchMediaId)}</b>
                    </p>
                  </div>
                  <div className="row-gap">
                    <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                      <Camera size={14} /> {uploadingSketch ? 'Mengompres…' : 'Foto Sketsa (Kamera)'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        hidden
                        onChange={(e) => handleUploadSketchFiles(e.target.files)}
                      />
                    </label>
                    <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={14} /> Pilih Gambar
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={(e) => handleUploadSketchFiles(e.target.files)}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="stack-xs">
                <span className="small"><b>Atau 3. Buat Coretan Sketsa Langsung di Layar</b></span>
                <SketchPad
                  mediaLabel={getMediaLabel(selectedSketchMediaId)}
                  backgroundImageUrl={measuredItems.find((it) => it.id === selectedSketchMediaId)?.photo_url}
                  onSaveSketch={handleSaveCanvasSketch}
                />
              </div>

              {surveySketches.length > 0 && (
                <div className="stack-sm">
                  <strong>Daftar Sketsa / Coretan Tersimpan ({surveySketches.length})</strong>
                  <div className="adv-photo-grid">
                    {surveySketches.map((sk) => (
                      <div className="adv-photo-card" key={sk.id}>
                        <img src={sk.data_url} alt={sk.caption || 'Sketsa'} />
                        <div className="adv-photo-meta">
                          <div style={{ minWidth: 0 }}>
                            <span className="small" style={{ display: 'block', fontWeight: 600 }}>{sk.item_label || 'Sketsa Lokasi'}</span>
                            <small className="muted" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {sk.caption || 'Coretan survei'}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Hapus sketsa"
                            onClick={() => setSurveySketches((prev) => prev.filter((x) => x.id !== sk.id))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTask)}
        title="Hapus tugas ini?"
        message={confirmTask ? `${confirmTask.code} — ${confirmTask.title}. Tindakan ini tidak dapat dibatalkan.` : ''}
        confirmLabel="Hapus tugas"
        loading={deletingTask}
        onClose={() => { if (!deletingTask) setConfirmTask(null); }}
        onConfirm={async () => {
          if (!confirmTask) return;
          setDeletingTask(true);
          try {
            await deleteTask(confirmTask.id);
            toast.info('Tugas dihapus', confirmTask.code);
            setConfirmTask(null);
          } catch (error) {
            toast.error('Gagal menghapus tugas', (error as Error).message);
          } finally {
            setDeletingTask(false);
          }
        }}
      />
    </div>
  );
}
