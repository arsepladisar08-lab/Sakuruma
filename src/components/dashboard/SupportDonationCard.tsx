import { useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import { ModalPortal } from '../ui/ModalPortal';
import { useApp } from '../../context/AppContext';
import { MoneyText } from '../ui/MoneyText';

const SUPPORT_URL = 'https://lynk.id/levelupmedia';

const DONATION_TIERS = [
  {
    id: 'coffee',
    label: 'Traktir Kopi',
    amountValue: 15000,
    desc: 'Penyemangat jaga ritme update rutin',
    icon: 'local_cafe',
    tone: 'bg-pastel-butter/70 text-pastel-butter-ink border-pastel-butter-line',
  },
  {
    id: 'server',
    label: 'Dukung Server',
    amountValue: 35000,
    desc: 'Bantu biaya domain & infrastruktur',
    icon: 'dns',
    tone: 'bg-pastel-sky/70 text-pastel-sky-ink border-pastel-sky-line',
  },
  {
    id: 'patron',
    label: 'Sahabat Sakuruma',
    amountValue: 75000,
    desc: 'Apresiasi penuh untuk fitur keluarga baru',
    icon: 'volunteer_activism',
    tone: 'bg-pastel-sage/70 text-pastel-sage-ink border-pastel-sage-line',
  },
] as const;

interface SupportDonationCardProps {
  compact?: boolean;
}

/**
 * v3.1.13 — Kolom donasi sukarela kecil & elegan untuk siapa saja yang berkenan
 * mendukung pengembangan Sakuruma tanpa mengganggu fokus keuangan utama.
 */
export function SupportDonationCard({ compact = false }: SupportDonationCardProps) {
  const { showToast } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTier, setSelectedTier] = useState<string>('coffee');

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_URL);
      showToast('Tautan dukungan berhasil disalin.', 'success');
    } catch {
      showToast(`Buka tautan dukungan: ${SUPPORT_URL}`, 'info');
    }
  };

  return (
    <>
      <div
        data-testid="humble-support-donation-card"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/80 bg-canvas/75 ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pastel-peach text-pastel-peach-ink shadow-xs">
            <MatIcon name="volunteer_activism" size={17} filled />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-ink">
              Dukung Sakuruma <span className="font-semibold text-muted">(Sukarela)</span>
            </p>
            <p className="truncate text-[11px] text-muted">
              Merasa terbantu? Traktir kopi atau bantu pengembangan fitur baru seikhlasnya.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="tactile inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[11px] font-bold text-accent-on shadow-xs hover:opacity-95"
        >
          <MatIcon name="local_cafe" size={14} />
          <span>Donasi</span>
        </button>
      </div>

      {modalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Dukung Pengembangan Sakuruma"
            onClick={() => setModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#191715]/55 p-4 backdrop-blur-xs"
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-pastel-peach text-pastel-peach-ink">
                  <MatIcon name="volunteer_activism" size={22} filled />
                </span>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-accent">
                    Apresiasi Sukarela
                  </span>
                  <h3 className="text-base font-extrabold text-ink">Dukung Sakuruma</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup kolom donasi"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-muted hover:text-ink"
              >
                <MatIcon name="close" size={18} />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted">
              Sakuruma dirancang agar tetap ringan, tenang, dan menjaga privasi data di Google Drive
              milikmu sendiri. Dukungan sukarelamu sangat berarti untuk merawat server dan pembaruan
              fitur berikutnya.
            </p>

            <div className="mt-4 space-y-2">
              {DONATION_TIERS.map((tier) => {
                const active = selectedTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedTier(tier.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-all ${
                      active
                        ? 'border-accent bg-accent-soft/45 ring-2 ring-accent/20'
                        : 'border-line bg-canvas/65 hover:border-accent/40'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${tier.tone}`}
                      >
                        <MatIcon name={tier.icon} size={18} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-ink">{tier.label}</div>
                        <div className="truncate text-[11px] text-muted">{tier.desc}</div>
                      </div>
                    </div>
                    <MoneyText
                      amount={tier.amountValue}
                      className="shrink-0 text-xs font-extrabold text-accent"
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <a
                href={SUPPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="tactile inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-extrabold text-accent-on shadow-sm hover:opacity-95"
              >
                <span>Lanjut ke Halaman Dukungan</span>
                <MatIcon name="open_in_new" size={15} />
              </a>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-elevated px-3.5 text-xs font-bold text-ink hover:bg-canvas"
              >
                <MatIcon name="content_copy" size={15} />
                <span>Salin Link</span>
              </button>
            </div>

            <p className="mt-3 text-center text-[10px] text-muted">
              Terima kasih banyak sudah menemani perjalanan Sakuruma · sakuruma.pages.dev
            </p>
          </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
