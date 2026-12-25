import { useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import {
  STARTER_KITS,
  buildStarterKitShareText,
  buildStarterKitWhatsAppUrl,
  type StarterKitId,
} from '../../lib/starterKits';

interface StarterKitShareCardProps {
  inviteUrl: string;
  senderName?: string | null;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

/**
 * Kartu Starter Kit Tanpa Nominal + Link Undangan (TAHAP 13.1):
 * Pasutri Baru, Dana Pendidikan, dan Single — aman dibagikan tanpa angka Rupiah.
 */
export function StarterKitShareCard({
  inviteUrl,
  senderName,
  showToast,
}: StarterKitShareCardProps) {
  const [selectedId, setSelectedId] = useState<StarterKitId>('pasutri_baru');
  const [copiedId, setCopiedId] = useState<StarterKitId | null>(null);

  const selectedKit = STARTER_KITS.find((k) => k.id === selectedId) || STARTER_KITS[0];

  const handleCopyKit = async () => {
    const shareText = buildStarterKitShareText(selectedKit, inviteUrl, senderName);
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(selectedKit.id);
      showToast(`${selectedKit.title} + tautan undangan berhasil disalin (tanpa nominal).`, 'success');
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      showToast('Gagal menyalin teks. Gunakan tombol Bagikan via WA.', 'info');
    }
  };

  return (
    <div
      data-testid="starter-kit-share-card"
      className="mt-5 flex flex-col gap-3.5 rounded-2xl border border-line bg-canvas/80 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-pastel-peach px-2.5 py-0.5 text-[10px] font-bold text-accent">
            <MatIcon name="card_giftcard" size={13} />
            <span>Starter Kit Tanpa Nominal</span>
          </span>
          <h3 className="mt-1 text-sm font-bold text-ink">
            Bagikan Kerangka Rapi + Link Undangan
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Pilih paket kerangka pos &amp; kebiasaan (100% bebas angka Rupiah) untuk dibagikan kepada sahabat atau keluarga baru.
          </p>
        </div>
      </div>

      {/* 3 Pilihan Starter Kit */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {STARTER_KITS.map((kit) => {
          const active = kit.id === selectedKit.id;
          return (
            <button
              key={kit.id}
              type="button"
              aria-pressed={active}
              data-testid={`starter-kit-tab-${kit.id}`}
              onClick={() => setSelectedId(kit.id)}
              className={`tactile flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-accent bg-surface shadow-xs'
                  : 'border-line bg-surface/60 hover:bg-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <MatIcon
                  name={kit.icon}
                  size={18}
                  className={active ? 'text-accent' : 'text-muted'}
                />
                <span className="rounded-full bg-elevated px-2 py-0.5 text-[10px] font-semibold text-muted">
                  {kit.badge}
                </span>
              </div>
              <span className="text-xs font-bold text-ink">{kit.title}</span>
              <span className="text-[11px] leading-snug text-muted">{kit.subtitle}</span>
            </button>
          );
        })}
      </div>

      {/* Pratinjau Isi Starter Kit (Zero Nominal) */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-3.5 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Struktur Pos &amp; Dompet
          </p>
          <ul className="mt-1.5 space-y-1 text-xs text-ink">
            {selectedKit.recommendedCategories.map((cat) => (
              <li key={cat} className="flex items-start gap-1.5">
                <MatIcon name="check_circle" size={14} className="mt-0.5 shrink-0 text-income" />
                <span>{cat}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Ritme Kebiasaan
          </p>
          <ul className="mt-1.5 space-y-1 text-xs text-ink">
            {selectedKit.habitsChecklist.map((habit) => (
              <li key={habit} className="flex items-start gap-1.5">
                <MatIcon name="auto_awesome" size={14} className="mt-0.5 shrink-0 text-accent" />
                <span>{habit}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Aksi Salin & Bagikan WA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted">
          Tautan undanganmu ikut disematkan otomatis tanpa menampilkan saldo apa pun.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="starter-kit-copy-btn"
            onClick={() => void handleCopyKit()}
            className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
          >
            <MatIcon name={copiedId === selectedKit.id ? 'check' : 'content_copy'} size={15} />
            <span>{copiedId === selectedKit.id ? 'Tersalin!' : 'Salin Kit + Link'}</span>
          </button>
          <a
            href={buildStarterKitWhatsAppUrl(selectedKit, inviteUrl, senderName)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="starter-kit-wa-btn"
            className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-income px-4 text-xs font-semibold text-white hover:opacity-95"
          >
            <MatIcon name="share" size={15} />
            <span>Bagikan via WA</span>
          </a>
        </div>
      </div>
    </div>
  );
}
