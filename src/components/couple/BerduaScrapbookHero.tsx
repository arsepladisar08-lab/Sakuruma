import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MatIcon } from '../ui/StitchGraphics';
import { buildGoogleCalendarUrl } from '../../lib/calendarReminder';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

export interface LoveMilestone {
  id: string;
  title: string;
  dateLabel: string;
  photoDataUrl?: string | null;
}

export interface ScheduledDateNight {
  title: string;
  dateIso: string; // YYYY-MM-DD
  timeWib: string; // HH:MM
}

interface BerduaScrapbookState {
  coupleNames: string;
  polaroidCaption: string;
  polaroidPhoto: string | null;
  dateNight: ScheduledDateNight | null;
  milestones: LoveMilestone[];
}

const DEFAULT_MILESTONES: LoveMilestone[] = [
  { id: 'ms_1', title: 'Pertama Kali Bertemu', dateLabel: '14 Februari', photoDataUrl: null },
  { id: 'ms_2', title: 'Kencan Pertama', dateLabel: '2 Maret', photoDataUrl: null },
  { id: 'ms_3', title: 'Lamaran', dateLabel: '20 Juni', photoDataUrl: null },
  { id: 'ms_4', title: 'Hari Pernikahan', dateLabel: '12 Oktober', photoDataUrl: null },
];

function compressImageToDataUrl(file: File, maxSize = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface BerduaScrapbookHeroProps {
  familyId?: string | null;
  defaultCoupleLabel: string;
  alignedWeeks: number;
  onJumpToCheckin: () => void;
  onJumpToRoulette: () => void;
  onOpenFamilyCards: () => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function BerduaScrapbookHero({
  familyId,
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
          dateNight: parsed.dateNight || null,
          milestones: Array.isArray(parsed.milestones) && parsed.milestones.length > 0
            ? parsed.milestones
            : DEFAULT_MILESTONES,
        };
      }
    } catch {
      // ignore
    }
    return {
      coupleNames: defaultCoupleLabel,
      polaroidCaption: 'Kita, hari ini',
      polaroidPhoto: null,
      dateNight: null,
      milestones: DEFAULT_MILESTONES,
    };
  });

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

  // Love Timeline add/view all
  const [showAllMilestones, setShowAllMilestones] = useState(false);
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState('');
  const [activeMsPhotoId, setActiveMsPhotoId] = useState<string | null>(null);

  const polaroidInputRef = useRef<HTMLInputElement | null>(null);
  const milestonePhotoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore storage full
    }
  }, [storageKey, state]);

  const handlePolaroidFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720);
      setState((prev) => ({ ...prev, polaroidPhoto: dataUrl }));
      showToast('Foto Polaroid "Kita, hari ini" diperbarui.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat foto.', 'error');
    } finally {
      if (polaroidInputRef.current) polaroidInputRef.current.value = '';
    }
  };

  const handleMilestoneFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeMsPhotoId) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 420);
      setState((prev) => ({
        ...prev,
        milestones: prev.milestones.map((m) =>
          m.id === activeMsPhotoId ? { ...m, photoDataUrl: dataUrl } : m
        ),
      }));
      showToast('Foto momen Love Timeline disimpan.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat foto momen.', 'error');
    } finally {
      setActiveMsPhotoId(null);
      if (milestonePhotoInputRef.current) milestonePhotoInputRef.current.value = '';
    }
  };

  const handleSaveHeader = (e: React.FormEvent) => {
    e.preventDefault();
    setState((prev) => ({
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
    setState((prev) => ({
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
    setState((prev) => ({ ...prev, milestones: [...prev.milestones, next] }));
    setMsTitle('');
    setMsDate('');
    setAddingMilestone(false);
    showToast('Momen baru ditambahkan ke Love Timeline.', 'success');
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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6">
      {/* 1. Centered Warm Editorial Header */}
      <div className="flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E7CFD3] bg-[#FBF0F2] px-3 py-1 text-[11px] font-semibold text-[#8E4F57] dark:border-[#5A3A40] dark:bg-[#332226] dark:text-[#E5A7B0]">
          <MatIcon name="favorite" size={13} />
          <span>{Math.max(1, alignedWeeks)} minggu selaras bersama</span>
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

      {/* 2. Tilted Washi-Taped Polaroid Photo Card ("Kita, hari ini") */}
      <div className="relative mt-1 flex flex-col items-center">
        {/* Translucent Washi Tape Top Center */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-3 left-1/2 z-20 h-7 w-24 -translate-x-1/2 -rotate-2 rounded-[2px] border border-[#D8C58E]/40 bg-[#E6D6A6]/75 shadow-xs backdrop-blur-[1px]"
        />

        <input
          ref={polaroidInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handlePolaroidFile}
          className="hidden"
        />

        <motion.button
          type="button"
          whileHover={{ rotate: 0, scale: 1.015 }}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.25, ease: EASE_PREMIUM }}
          onClick={() => polaroidInputRef.current?.click()}
          className="group relative z-10 w-[268px] -rotate-[1.8deg] rounded-2xl border border-line/80 bg-white p-3.5 pb-5 shadow-[0_14px_34px_rgba(35,31,28,0.10)] dark:border-[#3A342F] dark:bg-[#262220] sm:w-[292px]"
        >
          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#EFEBE3] dark:bg-[#312C29]">
            {state.polaroidPhoto ? (
              <>
                <img
                  src={state.polaroidPhoto}
                  alt={state.polaroidCaption}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <MatIcon name="photo_camera" size={12} />
                  Ganti foto
                </span>
              </>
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
      </div>

      {/* 3. Washi-Taped Blush Sticky Note ("Yuk lebih sering ngobrol berdua") */}
      <div className="relative w-full">
        {/* Rose Washi Tape Top-Right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 right-8 z-20 h-6 w-20 rotate-[4deg] rounded-[2px] bg-[#D9B6BE]/65 backdrop-blur-[1px]"
        />

        <div className="relative z-10 -rotate-[0.4deg] rounded-2xl border border-[#EED9DE] bg-[#FBF0F2] px-5 py-4 shadow-xs dark:border-[#4F363B] dark:bg-[#2E2124]">
          {!schedulingDate ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold text-[#7D4149] dark:text-[#F0B4BC]">
                  {state.dateNight ? `Date Night Terjadwal: ${state.dateNight.title}` : 'Yuk lebih sering ngobrol berdua'}
                </h2>
                <p className="text-xs leading-relaxed text-[#7D4149]/80 dark:text-[#D9B6BC]">
                  {state.dateNight
                    ? `Dijadwalkan pada ${state.dateNight.dateIso} pukul ${state.dateNight.timeWib} WIB. Siapkan obrolan hangat tanpa distraksi.`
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

      {/* 4. Love Timeline (Horizontal Mini-Polaroid Strip) */}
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

        <input
          ref={milestonePhotoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleMilestoneFile}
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
            <button
              key={ms.id}
              type="button"
              onClick={() => {
                setActiveMsPhotoId(ms.id);
                milestonePhotoInputRef.current?.click();
              }}
              className={`group flex shrink-0 flex-col rounded-xl border border-line/70 bg-white p-2 pb-3 text-center shadow-sm transition-transform hover:scale-[1.02] dark:border-[#3A342F] dark:bg-[#262220] ${
                showAllMilestones ? 'w-full' : 'w-[146px]'
              } ${idx % 2 === 0 ? '-rotate-[0.8deg]' : 'rotate-[0.8deg]'} hover:rotate-0`}
            >
              <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-[#FBEFF2] dark:bg-[#35262A]">
                {ms.photoDataUrl ? (
                  <img src={ms.photoDataUrl} alt={ms.title} className="h-full w-full object-cover" />
                ) : (
                  <MatIcon
                    name="favorite_border"
                    size={26}
                    className="text-[#A86B74] transition-transform group-hover:scale-110"
                  />
                )}
              </div>
              <span className="mt-2 line-clamp-2 text-xs font-bold leading-snug text-ink">
                {ms.title}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-muted">{ms.dateLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 5. Dusty-Rose Conversation & Check-In Banner Card */}
      <div className="w-full rounded-3xl bg-gradient-to-r from-[#8E4F57] to-[#A45542] p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs">
              <MatIcon name="forum" size={24} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                Conversation Cards &amp; Refleksi Berdua
              </h2>
              <p className="mt-0.5 text-xs text-white/85">
                Lanjutkan obrolan hangat lewat Check-In Mingguan, Date Roulette, atau Kartu Obrolan &amp; Ular Tangga Keluarga.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onJumpToCheckin}
              className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#8E4F57]"
            >
              <MatIcon name="sentiment_satisfied" size={16} />
              <span>Check-In</span>
            </button>
            <button
              type="button"
              onClick={onOpenFamilyCards}
              className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/18 px-3.5 text-xs font-semibold text-white hover:bg-white/25"
            >
              <MatIcon name="style" size={16} />
              <span>Kartu Obrolan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
