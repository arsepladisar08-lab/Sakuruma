import { ModalPortal } from '../ui/ModalPortal';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MatIcon } from '../ui/StitchGraphics';
import { buildGoogleCalendarUrl } from '../../lib/calendarReminder';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';
import {
  backupBerduaPhotoToDrive,
  compressImageToDataUrl,
  DEFAULT_BERDUA_MILESTONES,
  fetchBerduaScrapbookFromCloud,
  saveBerduaScrapbookToCloud,
  type BerduaGalleryPhoto,
  type BerduaScrapbookState,
  type GratitudeNote,
  type LoveMilestone,
} from '../../lib/berduaScrapbookSync';

export type { LoveMilestone, ScheduledDateNight, GratitudeNote, BerduaGalleryPhoto } from '../../lib/berduaScrapbookSync';

const COUPLE_PROMPTS: Array<{ theme: string; question: string }> = [
  { theme: 'Keuangan Tenang', question: 'Pengeluaran kecil apa bulan ini yang ternyata paling bikin hati kita senang?' },
  { theme: 'Syukur & Apresiasi', question: 'Hal sederhana apa yang pasangan lakukan minggu ini dan ingin kamu ucapkan terima kasih?' },
  { theme: 'Impian Keluarga', question: 'Kalau ada rezeki tambahan 10 juta tahun ini, kamu ingin kita pakai atau tabung untuk apa?' },
  { theme: 'Keuangan Tenang', question: 'Pos anggaran mana yang terasa paling lega, dan mana yang perlu kita sesuaikan bareng?' },
  { theme: 'Syukur & Apresiasi', question: 'Momen paling hangat apa di rumah yang paling kamu syukuri akhir-akhir ini?' },
  { theme: 'Impian Keluarga', question: 'Kebiasaan baik apa yang ingin kita bangun bersama dalam 3 bulan ke depan?' },
  { theme: 'Keuangan Tenang', question: 'Bagaimana cara terbaik mengingatkan pasangan soal anggaran tanpa terasa menggurui?' },
  { theme: 'Syukur & Apresiasi', question: 'Doa apa yang paling sering kamu panjatkan untuk keluarga kecil kita?' },
];

function formatIndonesianDatePretty(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${days[d.getDay()]}, ${parts[2]} ${months[parts[1] - 1]} ${parts[0]}`;
}

function getDateCountdownLabel(iso: string): string | null {
  if (!iso || iso.length < 10) return null;
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((target - today) / 86400000);
  if (diff === 0) return 'Hari ini!';
  if (diff === 1) return 'Besok!';
  if (diff > 1) return `${diff} hari lagi`;
  return null;
}

interface BerduaScrapbookHeroProps {
  familyId?: string | null;
  userId?: string | null;
  defaultCoupleLabel: string;
  alignedWeeks: number;
  onJumpToCheckin: () => void;
  onJumpToRoulette: () => void;
  onOpenFamilyCards: () => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function BerduaScrapbookHero({
  familyId,
  userId,
  defaultCoupleLabel,
  alignedWeeks,
  onJumpToCheckin,
  onJumpToRoulette,
  onOpenFamilyCards,
  showToast,
}: BerduaScrapbookHeroProps) {
  const storageKey = `sakuruma_berdua_scrapbook_${familyId || 'default'}`;

  const [state, setState] = useState<BerduaScrapbookState>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BerduaScrapbookState>;
        return {
          coupleNames: parsed.coupleNames || defaultCoupleLabel,
          polaroidCaption: parsed.polaroidCaption || 'Kita, hari ini',
          polaroidPhoto: parsed.polaroidPhoto || null,
          polaroidDriveUrl: parsed.polaroidDriveUrl || null,
          dateNight: parsed.dateNight || null,
          milestones:
            Array.isArray(parsed.milestones) && parsed.milestones.length > 0
              ? parsed.milestones
              : DEFAULT_BERDUA_MILESTONES,
          gratitudeNotes: Array.isArray(parsed.gratitudeNotes) ? parsed.gratitudeNotes : [],
          gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
          updatedAt: parsed.updatedAt,
        };
      }
    } catch {
      // ignore
    }
    return {
      coupleNames: defaultCoupleLabel,
      polaroidCaption: 'Kita, hari ini',
      polaroidPhoto: null,
      polaroidDriveUrl: null,
      dateNight: null,
      milestones: DEFAULT_BERDUA_MILESTONES,
      gratitudeNotes: [],
      gallery: [],
    };
  });

  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'local'>('idle');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [editingHeader, setEditingHeader] = useState(false);
  const [nameDraft, setNameDraft] = useState(state.coupleNames);
  const [captionDraft, setCaptionDraft] = useState(state.polaroidCaption);

  // Date night inline scheduler
  const [schedulingDate, setSchedulingDate] = useState(false);
  const [dateTitle, setDateTitle] = useState(state.dateNight?.title || 'Date Night & Ngobrol Berdua');
  const [dateIso, setDateIso] = useState(
    state.dateNight?.dateIso || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [timeWib, setTimeWib] = useState(state.dateNight?.timeWib || '19:30');

  // Love Timeline add / edit / photo replace
  const [showAllMilestones, setShowAllMilestones] = useState(false);
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState('');
  const [activeMsPhotoId, setActiveMsPhotoId] = useState<string | null>(null);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [editMsTitle, setEditMsTitle] = useState('');
  const [editMsDate, setEditMsDate] = useState('');

  // Galeri Kenangan Berdua (Lightbox + Edit Caption + Replace Photo + Delete)
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [editingGalleryId, setEditingGalleryId] = useState<string | null>(null);
  const [editGalleryCaption, setEditGalleryCaption] = useState('');
  const [editGalleryDate, setEditGalleryDate] = useState('');
  const [replaceGalleryPhotoId, setReplaceGalleryPhotoId] = useState<string | null>(null);

  const [gratitudeDraft, setGratitudeDraft] = useState('');
  const [promptIdx, setPromptIdx] = useState(0);

  const polaroidInputRef = useRef<HTMLInputElement | null>(null);
  const milestonePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const galleryAddInputRef = useRef<HTMLInputElement | null>(null);
  const galleryReplaceInputRef = useRef<HTMLInputElement | null>(null);
  const cloudLoadedRef = useRef(false);

  // 1. Ambil state scrapbook terbaru dari Cloud Supabase saat mount agar Suami & Istri selalu melihat foto yang sama
  useEffect(() => {
    if (!familyId || familyId.startsWith('fam_harmoni')) {
      setSyncStatus('local');
      return;
    }
    let active = true;
    void fetchBerduaScrapbookFromCloud(familyId).then((cloud) => {
      if (!active) return;
      cloudLoadedRef.current = true;
      if (cloud && Object.keys(cloud).length > 0) {
        setState((prev) => {
          const prevTs = prev.updatedAt ? Date.parse(prev.updatedAt) : 0;
          const cloudTs = cloud.updatedAt ? Date.parse(cloud.updatedAt) : 0;
          if (cloudTs >= prevTs || !prev.polaroidPhoto) {
            return {
              coupleNames: cloud.coupleNames || prev.coupleNames || defaultCoupleLabel,
              polaroidCaption: cloud.polaroidCaption || prev.polaroidCaption || 'Kita, hari ini',
              polaroidPhoto: cloud.polaroidPhoto !== undefined ? cloud.polaroidPhoto : prev.polaroidPhoto,
              polaroidDriveUrl: cloud.polaroidDriveUrl ?? prev.polaroidDriveUrl ?? null,
              dateNight: cloud.dateNight !== undefined ? cloud.dateNight : prev.dateNight,
              milestones:
                Array.isArray(cloud.milestones) && cloud.milestones.length > 0
                  ? cloud.milestones
                  : prev.milestones,
              gratitudeNotes: Array.isArray(cloud.gratitudeNotes) ? cloud.gratitudeNotes : prev.gratitudeNotes,
              gallery: Array.isArray(cloud.gallery) ? cloud.gallery : prev.gallery,
              updatedAt: cloud.updatedAt || prev.updatedAt,
            };
          }
          return prev;
        });
        setSyncStatus('synced');
      } else {
        setSyncStatus('synced');
      }
    });
    return () => {
      active = false;
    };
  }, [familyId, defaultCoupleLabel]);

  // 2. Helper commit state: simpan lokal + otomatis sync ke Cloud Supabase
  const commitState = useCallback(
    (updater: (prev: BerduaScrapbookState) => BerduaScrapbookState) => {
      setState((prev) => {
        const next: BerduaScrapbookState = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Abaikan jika kuota localStorage penuh (cloud tetap menyimpan)
        }
        if (familyId && !familyId.startsWith('fam_harmoni')) {
          setSyncStatus('syncing');
          void saveBerduaScrapbookToCloud(familyId, userId || undefined, next).then((res) => {
            setSyncStatus(res.ok ? 'synced' : 'local');
          });
        } else {
          setSyncStatus('local');
        }
        return next;
      });
    },
    [familyId, userId, storageKey]
  );

  // --- Polaroid Photo Upload & Edit ---
  const handlePolaroidFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.76);
      commitState((prev) => ({ ...prev, polaroidPhoto: dataUrl }));
      const backup = await backupBerduaPhotoToDrive(`berdua-polaroid-${Date.now()}.jpg`, dataUrl);
      if (backup.uploaded && backup.driveUrl) {
        commitState((prev) => ({ ...prev, polaroidDriveUrl: backup.driveUrl }));
        showToast('Foto Polaroid terupload ke Cloud & Google Drive!', 'success');
      } else {
        showToast('Foto Polaroid tersimpan & tersinkron untuk berdua.', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (polaroidInputRef.current) polaroidInputRef.current.value = '';
    }
  };

  const handleRemovePolaroidPhoto = () => {
    commitState((prev) => ({ ...prev, polaroidPhoto: null, polaroidDriveUrl: null }));
    showToast('Foto Polaroid dihapus.', 'info');
  };

  // --- Love Timeline Photo Upload, Edit & Delete ---
  const handleMilestoneFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeMsPhotoId) return;
    const targetId = activeMsPhotoId;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 480, 0.76);
      commitState((prev) => ({
        ...prev,
        milestones: prev.milestones.map((m) =>
          m.id === targetId ? { ...m, photoDataUrl: dataUrl } : m
        ),
      }));
      const backup = await backupBerduaPhotoToDrive(`berdua-momen-${targetId}-${Date.now()}.jpg`, dataUrl);
      if (backup.uploaded && backup.driveUrl) {
        commitState((prev) => ({
          ...prev,
          milestones: prev.milestones.map((m) =>
            m.id === targetId ? { ...m, driveUrl: backup.driveUrl } : m
          ),
        }));
      }
      showToast('Foto momen Love Timeline terupload & tersinkron!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat foto momen.', 'error');
    } finally {
      setUploadingPhoto(false);
      setActiveMsPhotoId(null);
      if (milestonePhotoInputRef.current) milestonePhotoInputRef.current.value = '';
    }
  };

  const handleRemoveMilestonePhoto = (id: string) => {
    commitState((prev) => ({
      ...prev,
      milestones: prev.milestones.map((m) =>
        m.id === id ? { ...m, photoDataUrl: null, driveUrl: null } : m
      ),
    }));
    showToast('Foto momen dihapus (judul & tanggal tetap tersimpan).', 'info');
  };

  const openEditMilestone = (ms: LoveMilestone) => {
    setEditingMilestoneId(ms.id);
    setEditMsTitle(ms.title);
    setEditMsDate(ms.dateLabel);
  };

  const handleSaveEditMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMilestoneId) return;
    const t = editMsTitle.trim();
    const d = editMsDate.trim();
    if (!t || !d) {
      showToast('Judul dan tanggal momen wajib diisi.', 'error');
      return;
    }
    commitState((prev) => ({
      ...prev,
      milestones: prev.milestones.map((m) =>
        m.id === editingMilestoneId ? { ...m, title: t.slice(0, 48), dateLabel: d.slice(0, 28) } : m
      ),
    }));
    setEditingMilestoneId(null);
    showToast('Momen Love Timeline diperbarui.', 'success');
  };

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim() || !msDate.trim()) {
      showToast('Isi judul momen dan tanggalnya dulu ya.', 'error');
      return;
    }
    const next: LoveMilestone = {
      id: `ms_${Date.now().toString(36)}`,
      title: msTitle.trim().slice(0, 48),
      dateLabel: msDate.trim().slice(0, 28),
      photoDataUrl: null,
    };
    commitState((prev) => ({ ...prev, milestones: [...prev.milestones, next] }));
    setMsTitle('');
    setMsDate('');
    setAddingMilestone(false);
    showToast('Momen baru ditambahkan ke Love Timeline.', 'success');
  };

  const handleDeleteMilestone = (id: string) => {
    commitState((prev) => ({ ...prev, milestones: prev.milestones.filter((m) => m.id !== id) }));
    if (editingMilestoneId === id) setEditingMilestoneId(null);
    showToast('Momen dihapus dari Love Timeline.', 'info');
  };

  // --- Galeri Kenangan Berdua (Multi-upload, Replace, Edit Caption, Delete) ---
  const handleGalleryAddFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const remainingSlots = Math.max(0, 16 - (state.gallery?.length || 0));
    if (remainingSlots === 0) {
      showToast('Galeri sudah mencapai batas 16 foto. Hapus foto lama untuk menambah baru.', 'info');
      if (galleryAddInputRef.current) galleryAddInputRef.current.value = '';
      return;
    }
    const picked = files.slice(0, remainingSlots);
    setUploadingPhoto(true);
    try {
      const created: BerduaGalleryPhoto[] = [];
      const todayLabel = formatIndonesianDatePretty(new Date().toISOString().slice(0, 10));
      for (const file of picked) {
        const dataUrl = await compressImageToDataUrl(file, 640, 0.72);
        const photoId = `gal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const backup = await backupBerduaPhotoToDrive(`berdua-galeri-${photoId}.jpg`, dataUrl);
        created.push({
          id: photoId,
          caption: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 48) || 'Kenangan Berdua',
          dateLabel: todayLabel,
          photoDataUrl: dataUrl,
          driveUrl: backup.driveUrl,
          createdAt: new Date().toISOString(),
        });
      }
      commitState((prev) => ({
        ...prev,
        gallery: [...created, ...(prev.gallery || [])].slice(0, 16),
      }));
      showToast(`${created.length} foto berhasil diupload ke Galeri Berdua!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto galeri.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (galleryAddInputRef.current) galleryAddInputRef.current.value = '';
    }
  };

  const handleGalleryReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replaceGalleryPhotoId) return;
    const targetId = replaceGalleryPhotoId;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 640, 0.72);
      const backup = await backupBerduaPhotoToDrive(`berdua-galeri-${targetId}-${Date.now()}.jpg`, dataUrl);
      commitState((prev) => ({
        ...prev,
        gallery: (prev.gallery || []).map((g) =>
          g.id === targetId
            ? { ...g, photoDataUrl: dataUrl, driveUrl: backup.driveUrl ?? g.driveUrl ?? null }
            : g
        ),
      }));
      showToast('Foto galeri berhasil diganti & tersinkron!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengganti foto.', 'error');
    } finally {
      setUploadingPhoto(false);
      setReplaceGalleryPhotoId(null);
      if (galleryReplaceInputRef.current) galleryReplaceInputRef.current.value = '';
    }
  };

  const openEditGalleryItem = (item: BerduaGalleryPhoto) => {
    setEditingGalleryId(item.id);
    setEditGalleryCaption(item.caption);
    setEditGalleryDate(item.dateLabel);
  };

  const handleSaveGalleryEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGalleryId) return;
    commitState((prev) => ({
      ...prev,
      gallery: (prev.gallery || []).map((g) =>
        g.id === editingGalleryId
          ? {
              ...g,
              caption: editGalleryCaption.trim().slice(0, 80) || 'Kenangan Berdua',
              dateLabel: editGalleryDate.trim().slice(0, 32) || g.dateLabel,
            }
          : g
      ),
    }));
    setEditingGalleryId(null);
    showToast('Keterangan foto galeri diperbarui.', 'success');
  };

  const handleDeleteGalleryPhoto = (id: string) => {
    commitState((prev) => ({
      ...prev,
      gallery: (prev.gallery || []).filter((g) => g.id !== id),
    }));
    if (lightboxPhotoId === id) setLightboxPhotoId(null);
    if (editingGalleryId === id) setEditingGalleryId(null);
    showToast('Foto dihapus dari Galeri Berdua.', 'info');
  };

  // --- Header, Date Night, Gratitude ---
  const handleSaveHeader = (e: React.FormEvent) => {
    e.preventDefault();
    commitState((prev) => ({
      ...prev,
      coupleNames: nameDraft.trim() || defaultCoupleLabel,
      polaroidCaption: captionDraft.trim() || 'Kita, hari ini',
    }));
    setEditingHeader(false);
    showToast('Profil scrapbook Berdua diperbarui.', 'success');
  };

  const handleSaveDateNight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateIso) return;
    commitState((prev) => ({
      ...prev,
      dateNight: {
        title: dateTitle.trim() || 'Date Night Berdua',
        dateIso,
        timeWib: timeWib || '19:30',
      },
    }));
    setSchedulingDate(false);
    showToast('Jadwal Date Night tersimpan! Jangan lupa pasang pengingat kalender.', 'success');
  };

  const handleAddGratitude = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = gratitudeDraft.trim();
    if (!clean) return;
    const entry: GratitudeNote = {
      id: `gr_${Date.now().toString(36)}`,
      text: clean.slice(0, 140),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    commitState((prev) => ({
      ...prev,
      gratitudeNotes: [entry, ...(prev.gratitudeNotes || [])].slice(0, 12),
    }));
    setGratitudeDraft('');
    showToast('Catatan apresiasi untuk pasangan tersimpan.', 'success');
  };

  const handleDeleteGratitude = (id: string) => {
    commitState((prev) => ({
      ...prev,
      gratitudeNotes: (prev.gratitudeNotes || []).filter((g) => g.id !== id),
    }));
  };

  const handleCopyPromptToWa = () => {
    const activePrompt = COUPLE_PROMPTS[promptIdx % COUPLE_PROMPTS.length];
    const msg = `Obrolan Berdua (${activePrompt.theme}) — Sakuruma:\n"${activePrompt.question}"`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(msg);
      showToast('Pertanyaan obrolan disalin, siap kirim ke WhatsApp pasangan!', 'success');
    }
  };

  const openDateInGoogleCal = () => {
    if (!state.dateNight) return;
    const dayNum = Number(state.dateNight.dateIso.slice(8, 10)) || 28;
    const hourNum = Number(state.dateNight.timeWib.slice(0, 2)) || 19;
    const minNum = Number(state.dateNight.timeWib.slice(3, 5)) || 30;
    const url = buildGoogleCalendarUrl({
      title: `Sakuruma Berdua — ${state.dateNight.title}`,
      description: `Waktu berkualitas berdua (${state.coupleNames}). Cek juga Kartu Obrolan & Check-In Mingguan di Sakuruma.`,
      dayOfMonth: Math.min(28, Math.max(1, dayNum)),
      hourWib: hourNum,
      minuteWib: minNum,
      durationMinutes: 90,
      repeatMonthly: false,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const activeLightboxPhoto = (state.gallery || []).find((g) => g.id === lightboxPhotoId) || null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6">
      {/* 1. Centered Warm Editorial Header */}
      <div className="flex flex-col items-center text-center">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E7CFD3] bg-[#FBF0F2] px-3 py-1 text-[11px] font-semibold text-[#8E4F57] dark:border-[#5A3A40] dark:bg-[#332226] dark:text-[#E5A7B0]">
            <MatIcon name="favorite" size={13} />
            <span>{Math.max(1, alignedWeeks)} minggu selaras bersama</span>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[10px] font-semibold text-muted">
            <MatIcon
              name={uploadingPhoto || syncStatus === 'syncing' ? 'cloud_upload' : syncStatus === 'synced' ? 'cloud_done' : 'smartphone'}
              size={13}
              className={syncStatus === 'synced' ? 'text-income' : 'text-accent'}
            />
            <span>
              {uploadingPhoto
                ? 'Mengunggah foto...'
                : syncStatus === 'syncing'
                ? 'Menyinkronkan...'
                : syncStatus === 'synced'
                ? 'Sinkron Cloud Berdua'
                : 'Tersimpan Lokal'}
            </span>
          </div>
        </div>

        <h1 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#8E4F57] dark:text-[#E59AA4] sm:text-4xl">
          Berdua
        </h1>
        <p className="mt-1 text-sm font-medium text-[#8E4F57]/80 dark:text-[#D9B6BC]">
          Hubungan yang baik dibangun dari hal-hal kecil.
        </p>

        {!editingHeader ? (
          <div className="mt-1.5 flex items-center gap-1.5">
            <p className="text-sm font-bold text-ink">
              Selamat merayakan cinta, {state.coupleNames}
            </p>
            <button
              type="button"
              onClick={() => {
                setNameDraft(state.coupleNames);
                setCaptionDraft(state.polaroidCaption);
                setEditingHeader(true);
              }}
              aria-label="Ubah nama panggilan pasangan"
              className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-elevated hover:text-ink"
            >
              <MatIcon name="edit" size={14} />
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSaveHeader}
            className="mt-2 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-surface p-2.5 shadow-sm"
          >
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Nama pasangan (mis. Andri & Rina)"
              className="min-h-[36px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
            />
            <input
              type="text"
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              placeholder="Caption Polaroid"
              className="min-h-[36px] rounded-xl border border-line bg-canvas px-3 text-xs text-ink"
            />
            <button
              type="submit"
              className="min-h-[36px] rounded-xl bg-[#8E4F57] px-3 text-xs font-semibold text-white"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => setEditingHeader(false)}
              className="min-h-[36px] rounded-xl bg-elevated px-2.5 text-xs font-medium text-muted"
            >
              Batal
            </button>
          </form>
        )}
      </div>

      {/* 2. Tilted Washi-Taped Polaroid Photo Card ("Kita, hari ini") + Toolbar Edit/Ganti/Hapus */}
      <div className="relative mt-1 flex flex-col items-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-3 left-1/2 z-20 h-7 w-24 -translate-x-1/2 -rotate-2 rounded-[2px] border border-[#D8C58E]/40 bg-[#E6D6A6]/75 shadow-xs backdrop-blur-[1px]"
        />

        <input
          ref={polaroidInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handlePolaroidFile(e)}
          className="hidden"
        />

        <motion.button
          type="button"
          whileHover={{ rotate: 0, scale: 1.015 }}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.25, ease: EASE_PREMIUM }}
          onClick={() => polaroidInputRef.current?.click()}
          disabled={uploadingPhoto}
          className="group relative z-10 w-[268px] -rotate-[1.8deg] rounded-2xl border border-line/80 bg-white p-3.5 pb-5 shadow-[0_14px_34px_rgba(35,31,28,0.10)] dark:border-[#3A342F] dark:bg-[#262220] sm:w-[292px]"
        >
          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#EFEBE3] dark:bg-[#312C29]">
            {state.polaroidPhoto ? (
              <img
                src={state.polaroidPhoto}
                alt={state.polaroidCaption}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#8C8377] dark:text-[#BFB5AA]">
                <MatIcon name="photo_camera" size={28} />
                <span className="text-xs font-medium">Ketuk buat tambah foto</span>
              </div>
            )}
          </div>
          <p className="mt-3.5 text-center text-sm font-bold tracking-tight text-[#231F1C] dark:text-[#F5EFE8]">
            {state.polaroidCaption}
          </p>
        </motion.button>

        {/* Always-visible mobile-friendly toolbar for Polaroid */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => polaroidInputRef.current?.click()}
            className="tactile inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
          >
            <MatIcon name="photo_camera" size={14} />
            <span>{state.polaroidPhoto ? 'Ganti Foto' : 'Tambah Foto'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNameDraft(state.coupleNames);
              setCaptionDraft(state.polaroidCaption);
              setEditingHeader(true);
            }}
            className="tactile inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-muted hover:text-ink"
          >
            <MatIcon name="edit" size={14} />
            <span>Ubah Caption</span>
          </button>
          {state.polaroidPhoto && (
            <button
              type="button"
              onClick={handleRemovePolaroidPhoto}
              className="tactile inline-flex min-h-[34px] items-center gap-1 rounded-full border border-expense/25 bg-expense-soft/60 px-3 text-[11px] font-semibold text-expense hover:bg-expense-soft"
            >
              <MatIcon name="delete_outline" size={14} />
              <span>Hapus Foto</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Washi-Taped Blush Sticky Note ("Yuk lebih sering ngobrol berdua") */}
      <div className="relative w-full">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 right-8 z-20 h-6 w-20 rotate-[4deg] rounded-[2px] bg-[#D9B6BE]/65 backdrop-blur-[1px]"
        />

        <div className="relative z-10 -rotate-[0.4deg] rounded-2xl border border-[#EED9DE] bg-[#FBF0F2] px-5 py-4 shadow-xs dark:border-[#4F363B] dark:bg-[#2E2124]">
          {!schedulingDate ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-[#7D4149] dark:text-[#F0B4BC]">
                    {state.dateNight ? `Date Night: ${state.dateNight.title}` : 'Yuk lebih sering ngobrol berdua'}
                  </h2>
                  {state.dateNight && getDateCountdownLabel(state.dateNight.dateIso) && (
                    <span className="rounded-full bg-[#8E4F57] px-2 py-0.5 text-[10px] font-bold text-white">
                      {getDateCountdownLabel(state.dateNight.dateIso)}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-[#7D4149]/80 dark:text-[#D9B6BC]">
                  {state.dateNight
                    ? `${formatIndonesianDatePretty(state.dateNight.dateIso)} · pukul ${state.dateNight.timeWib} WIB. Siapkan obrolan hangat tanpa distraksi.`
                    : 'Belum ada date night dijadwalkan. Yuk jadwalkan akhir pekan ini.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {state.dateNight && (
                  <button
                    type="button"
                    onClick={openDateInGoogleCal}
                    className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#DFBFC6] bg-white px-3 text-[11px] font-semibold text-[#7D4149] dark:bg-[#3A292D] dark:text-[#F5EFE8]"
                  >
                    <MatIcon name="event_available" size={14} />
                    <span>Google Cal</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSchedulingDate(true)}
                  className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#8E4F57] px-3.5 text-[11px] font-semibold text-white"
                >
                  <MatIcon name="calendar_add_on" size={14} />
                  <span>{state.dateNight ? 'Ubah Jadwal' : 'Jadwalkan Date Night'}</span>
                </button>
                <button
                  type="button"
                  onClick={onJumpToRoulette}
                  className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white/85 px-3 text-[11px] font-semibold text-[#7D4149] dark:bg-[#3A292D] dark:text-[#F5EFE8]"
                >
                  <MatIcon name="casino" size={14} />
                  <span>Roulette</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveDateNight} className="space-y-3">
              <div className="text-xs font-bold text-[#7D4149] dark:text-[#F0B4BC]">
                Jadwalkan Date Night / Family Money Date
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={dateTitle}
                  onChange={(e) => setDateTitle(e.target.value)}
                  placeholder="Rencana kencan..."
                  className="min-h-[38px] rounded-xl border border-[#E4CBD1] bg-white px-3 text-xs text-ink dark:bg-[#221C1D]"
                />
                <input
                  type="date"
                  value={dateIso}
                  onChange={(e) => setDateIso(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-[#E4CBD1] bg-white px-3 text-xs text-ink dark:bg-[#221C1D]"
                />
                <input
                  type="time"
                  value={timeWib}
                  onChange={(e) => setTimeWib(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-[#E4CBD1] bg-white px-3 text-xs text-ink dark:bg-[#221C1D]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSchedulingDate(false)}
                  className="min-h-[36px] rounded-full bg-white/80 px-3.5 text-xs font-semibold text-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[36px] rounded-full bg-[#8E4F57] px-4 text-xs font-semibold text-white"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* 4. Love Timeline (Horizontal Mini-Polaroid Strip + Edit Judul/Tanggal/Foto + Hapus) */}
      <div className="w-full rounded-3xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-ink">Love Timeline</h2>
            <span className="rounded-full bg-elevated px-2 py-0.5 text-[10px] font-semibold text-muted">
              {state.milestones.length} momen
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAddingMilestone((v) => !v)}
              className="text-xs font-semibold text-[#8E4F57] hover:underline dark:text-[#E59AA4]"
            >
              {addingMilestone ? 'Tutup' : '+ Tambah'}
            </button>
            <button
              type="button"
              onClick={() => setShowAllMilestones((v) => !v)}
              className="text-xs font-semibold text-muted hover:text-ink"
            >
              {showAllMilestones ? 'Ringkas' : 'Lihat semua'}
            </button>
          </div>
        </div>

        {addingMilestone && (
          <form
            onSubmit={handleAddMilestone}
            className="mb-3.5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-canvas p-3"
          >
            <input
              type="text"
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              placeholder="Judul momen (mis. Beli Rumah Pertama)"
              className="min-h-[36px] flex-1 rounded-xl border border-line bg-surface px-3 text-xs text-ink"
            />
            <input
              type="text"
              value={msDate}
              onChange={(e) => setMsDate(e.target.value)}
              placeholder="Tanggal (mis. 17 Agustus)"
              className="min-h-[36px] w-40 rounded-xl border border-line bg-surface px-3 text-xs text-ink"
            />
            <button
              type="submit"
              className="min-h-[36px] rounded-xl bg-[#8E4F57] px-3.5 text-xs font-semibold text-white"
            >
              Tambah
            </button>
          </form>
        )}

        {editingMilestoneId && (
          <form
            onSubmit={handleSaveEditMilestone}
            className="mb-3.5 space-y-2.5 rounded-2xl border border-[#E7CFD3] bg-[#FBF0F2]/70 p-3 dark:border-[#5A3A40] dark:bg-[#332226]/70"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#8E4F57] dark:text-[#E59AA4]">Edit Momen Love Timeline</span>
              <button
                type="button"
                onClick={() => setEditingMilestoneId(null)}
                className="text-xs text-muted hover:text-ink"
              >
                Tutup
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={editMsTitle}
                onChange={(e) => setEditMsTitle(e.target.value)}
                placeholder="Judul momen"
                className="min-h-[36px] flex-1 rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
              <input
                type="text"
                value={editMsDate}
                onChange={(e) => setEditMsDate(e.target.value)}
                placeholder="Tanggal"
                className="min-h-[36px] w-40 rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveMsPhotoId(editingMilestoneId);
                    milestonePhotoInputRef.current?.click();
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-accent-soft"
                >
                  <MatIcon name="photo_camera" size={13} />
                  <span>Ganti Foto</span>
                </button>
                {state.milestones.find((m) => m.id === editingMilestoneId)?.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMilestonePhoto(editingMilestoneId)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-expense-soft px-2.5 text-[11px] font-semibold text-expense"
                  >
                    <MatIcon name="hide_image" size={13} />
                    <span>Hapus Foto Saja</span>
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="min-h-[32px] rounded-lg bg-[#8E4F57] px-3.5 text-[11px] font-semibold text-white"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}

        <input
          ref={milestonePhotoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleMilestoneFile(e)}
          className="hidden"
        />

        <div
          className={
            showAllMilestones
              ? 'grid grid-cols-2 gap-3 sm:grid-cols-4'
              : 'flex gap-3 overflow-x-auto pb-2'
          }
        >
          {state.milestones.map((ms, idx) => (
            <div
              key={ms.id}
              className={`group flex shrink-0 flex-col rounded-xl border border-line/70 bg-white p-2 pb-2.5 text-center shadow-sm transition-transform dark:border-[#3A342F] dark:bg-[#262220] ${
                showAllMilestones ? 'w-full' : 'w-[154px]'
              } ${idx % 2 === 0 ? '-rotate-[0.6deg]' : 'rotate-[0.6deg]'} hover:rotate-0`}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveMsPhotoId(ms.id);
                  milestonePhotoInputRef.current?.click();
                }}
                aria-label={`Unggah atau ganti foto momen ${ms.title}`}
                className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-[#FBEFF2] dark:bg-[#35262A]"
              >
                {ms.photoDataUrl ? (
                  <img src={ms.photoDataUrl} alt={ms.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-[#A86B74]">
                    <MatIcon name="add_a_photo" size={22} />
                    <span className="text-[10px] font-medium">Tambah foto</span>
                  </div>
                )}
              </button>
              <span className="mt-2 line-clamp-2 text-xs font-bold leading-snug text-ink">
                {ms.title}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-muted">{ms.dateLabel}</span>
              {/* Mobile-friendly action bar */}
              <div className="mt-2 flex items-center justify-center gap-1 border-t border-line/50 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveMsPhotoId(ms.id);
                    milestonePhotoInputRef.current?.click();
                  }}
                  title="Ganti foto"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-ink"
                >
                  <MatIcon name="photo_camera" size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => openEditMilestone(ms)}
                  title="Edit momen & foto"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-ink"
                >
                  <MatIcon name="edit" size={13} />
                </button>
                {state.milestones.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteMilestone(ms.id)}
                    title="Hapus momen"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted hover:bg-expense-soft hover:text-expense"
                  >
                    <MatIcon name="delete_outline" size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4A. Galeri Kenangan Berdua (Multi-upload, Lightbox, Edit Caption, Ganti Foto, Hapus) */}
      <div className="w-full rounded-3xl border border-line bg-surface p-4 shadow-xs sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pastel-peach text-accent">
              <MatIcon name="photo_library" size={17} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-ink">Galeri Kenangan Berdua</h2>
              <p className="text-[11px] text-muted">
                Otomatis tersinkron ke perangkat pasangan ({(state.gallery || []).length}/16 foto)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => galleryAddInputRef.current?.click()}
            className="tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#8E4F57] px-3.5 text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-50"
          >
            <MatIcon name="add_photo_alternate" size={15} />
            <span>{uploadingPhoto ? 'Mengunggah...' : '+ Tambah Foto'}</span>
          </button>
        </div>

        <input
          ref={galleryAddInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => void handleGalleryAddFiles(e)}
          className="hidden"
        />
        <input
          ref={galleryReplaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleGalleryReplaceFile(e)}
          className="hidden"
        />

        {editingGalleryId && (
          <form
            onSubmit={handleSaveGalleryEdit}
            className="mb-3.5 space-y-2 rounded-2xl border border-line bg-canvas p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">Edit Keterangan Foto</span>
              <button
                type="button"
                onClick={() => setEditingGalleryId(null)}
                className="text-xs text-muted hover:text-ink"
              >
                Batal
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={editGalleryCaption}
                onChange={(e) => setEditGalleryCaption(e.target.value)}
                placeholder="Keterangan foto..."
                className="min-h-[36px] rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
              <input
                type="text"
                value={editGalleryDate}
                onChange={(e) => setEditGalleryDate(e.target.value)}
                placeholder="Tanggal kenangan..."
                className="min-h-[36px] rounded-xl border border-line bg-surface px-3 text-xs text-ink"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[34px] rounded-xl bg-[#8E4F57] px-3.5 text-xs font-semibold text-white"
              >
                Simpan Keterangan
              </button>
            </div>
          </form>
        )}

        {(state.gallery || []).length === 0 ? (
          <button
            type="button"
            onClick={() => galleryAddInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-canvas/70 px-4 py-7 text-center transition-colors hover:border-[#8E4F57]/50 hover:bg-canvas"
          >
            <MatIcon name="add_photo_alternate" size={28} className="text-[#8E4F57]/75" />
            <span className="text-xs font-semibold text-ink">
              Belum ada foto di Galeri Kenangan Berdua
            </span>
            <span className="text-[11px] text-muted">
              Ketuk untuk unggah 1 atau beberapa foto sekaligus — otomatis tampil di HP pasangan.
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(state.gallery || []).map((photo) => (
              <div
                key={photo.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-line/80 bg-canvas shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setLightboxPhotoId(photo.id)}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-elevated"
                >
                  <img
                    src={photo.photoDataUrl}
                    alt={photo.caption}
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                  />
                </button>
                <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                  <div>
                    <p className="line-clamp-1 text-xs font-bold text-ink">{photo.caption}</p>
                    <p className="text-[10px] text-muted">{photo.dateLabel}</p>
                  </div>
                  <div className="flex items-center justify-between gap-1 border-t border-line/60 pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceGalleryPhotoId(photo.id);
                        galleryReplaceInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:bg-elevated hover:text-ink"
                    >
                      <MatIcon name="photo_camera" size={12} />
                      <span>Ganti</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditGalleryItem(photo)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:bg-elevated hover:text-ink"
                    >
                      <MatIcon name="edit" size={12} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGalleryPhoto(photo.id)}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:bg-expense-soft hover:text-expense"
                    >
                      <MatIcon name="delete_outline" size={12} />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox Modal Preview untuk Galeri Kenangan */}
      {activeLightboxPhoto && (
        <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto kenangan"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/75 p-4 backdrop-blur-xs sm:p-6"
          onClick={() => setLightboxPhotoId(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-black">
              <img
                src={activeLightboxPhoto.photoDataUrl}
                alt={activeLightboxPhoto.caption}
                className="max-h-[60vh] w-full object-contain"
              />
              <button
                type="button"
                onClick={() => setLightboxPhotoId(null)}
                aria-label="Tutup pratinjau"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <MatIcon name="close" size={18} />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div>
                <h3 className="text-sm font-bold text-ink">{activeLightboxPhoto.caption}</h3>
                <p className="text-xs text-muted">{activeLightboxPhoto.dateLabel}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplaceGalleryPhotoId(activeLightboxPhoto.id);
                    galleryReplaceInputRef.current?.click();
                  }}
                  className="tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-elevated px-3.5 text-xs font-semibold text-ink"
                >
                  <MatIcon name="photo_camera" size={14} />
                  <span>Ganti Foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    openEditGalleryItem(activeLightboxPhoto);
                    setLightboxPhotoId(null);
                  }}
                  className="tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-elevated px-3.5 text-xs font-semibold text-ink"
                >
                  <MatIcon name="edit" size={14} />
                  <span>Edit Keterangan</span>
                </button>
                {activeLightboxPhoto.driveUrl && (
                  <a
                    href={activeLightboxPhoto.driveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-pastel-sage-line bg-pastel-sage px-3.5 text-xs font-semibold text-pastel-sage-ink"
                  >
                    <MatIcon name="add_to_drive" size={14} />
                    <span>Buka di Drive</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteGalleryPhoto(activeLightboxPhoto.id)}
                  className="tactile ml-auto inline-flex min-h-[36px] items-center gap-1 rounded-full bg-expense-soft px-3.5 text-xs font-semibold text-expense"
                >
                  <MatIcon name="delete_outline" size={14} />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 4B. Catatan Apresiasi & Kartu Obrolan Instan */}
      <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between gap-3 rounded-3xl border border-line bg-surface p-4 shadow-xs sm:p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pastel-butter text-pastel-butter-ink">
                <MatIcon name="volunteer_activism" size={17} />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-ink">Apresiasi &amp; Syukur</h2>
                <p className="text-[11px] text-muted">Titip terima kasih kecil untuk pasangan</p>
              </div>
            </div>

            <form onSubmit={handleAddGratitude} className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={gratitudeDraft}
                onChange={(e) => setGratitudeDraft(e.target.value)}
                placeholder="Mis. Terima kasih sudah masak hari ini..."
                className="min-h-[38px] flex-1 rounded-xl border border-line bg-canvas px-3 text-xs text-ink placeholder:text-muted/70"
              />
              <button
                type="submit"
                className="tactile inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-[#8E4F57] px-3.5 text-xs font-semibold text-white"
              >
                Titip
              </button>
            </form>

            <div className="mt-3 flex flex-col gap-2">
              {(state.gratitudeNotes || []).length === 0 ? (
                <p className="rounded-xl bg-canvas/70 px-3 py-3 text-center text-[11px] text-muted">
                  Belum ada catatan apresiasi. Mulai dengan satu ucapan terima kasih hari ini.
                </p>
              ) : (
                (state.gratitudeNotes || []).slice(0, 3).map((gn) => (
                  <div
                    key={gn.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-pastel-butter-line/70 bg-pastel-butter/40 px-3 py-2 text-xs text-ink"
                  >
                    <p className="leading-snug">{gn.text}</p>
                    <button
                      type="button"
                      onClick={() => handleDeleteGratitude(gn.id)}
                      aria-label="Hapus catatan apresiasi"
                      className="shrink-0 text-muted hover:text-expense"
                    >
                      <MatIcon name="close" size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-3xl border border-[#E7CFD3] bg-gradient-to-br from-[#FBF0F2] via-surface to-pastel-lavender/35 p-4 shadow-xs dark:border-[#4F363B] dark:from-[#2E2124] dark:via-surface dark:to-[#282433] sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] font-bold text-[#8E4F57] dark:bg-[#3A292D] dark:text-[#F0B4BC]">
                <MatIcon name="forum" size={12} />
                {COUPLE_PROMPTS[promptIdx % COUPLE_PROMPTS.length].theme}
              </span>
              <span className="text-[10px] font-semibold text-muted">
                #{(promptIdx % COUPLE_PROMPTS.length) + 1}/{COUPLE_PROMPTS.length}
              </span>
            </div>
            <p className="mt-3 text-sm font-bold leading-relaxed text-ink">
              &ldquo;{COUPLE_PROMPTS[promptIdx % COUPLE_PROMPTS.length].question}&rdquo;
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPromptIdx((i) => (i + 1) % COUPLE_PROMPTS.length)}
              className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#8E4F57] px-3.5 text-[11px] font-semibold text-white"
            >
              <MatIcon name="shuffle" size={14} />
              <span>Acak Pertanyaan</span>
            </button>
            <button
              type="button"
              onClick={handleCopyPromptToWa}
              className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-ink hover:bg-elevated"
            >
              <MatIcon name="content_copy" size={13} />
              <span>Salin ke WA</span>
            </button>
            <button
              type="button"
              onClick={onOpenFamilyCards}
              className="tactile inline-flex min-h-[36px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-[11px] font-semibold text-muted hover:text-ink"
            >
              <MatIcon name="style" size={13} />
              <span>Kartu Lengkap</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5. Quick Navigation Pills to Check-in & Roulette */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onJumpToCheckin}
          className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
        >
          <MatIcon name="sentiment_satisfied" size={16} />
          <span>Check-In Mingguan</span>
        </button>
        <button
          type="button"
          onClick={onJumpToRoulette}
          className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-ink shadow-xs hover:bg-accent-soft hover:text-accent"
        >
          <MatIcon name="casino" size={16} />
          <span>Date-Night Roulette</span>
        </button>
      </div>
    </div>
  );
}
