import { ModalPortal } from '../ui/ModalPortal';
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, Lock, ReceiptText, X, ZoomIn } from 'lucide-react';
import { EASE_PREMIUM, SPRING_SNAPPY } from '../ui/MotionPrimitives';

interface ReceiptLinkButtonProps {
  receiptUrl: string | null | undefined;
  compact?: boolean;
  /** Konteks opsional untuk ditampilkan di kartu struk saat modal dibuka. */
  title?: string;
  subtitle?: string;
}

const DIRECT_IMAGE_EXT = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;

/**
 * Gate U-10: Struk berklasifikasi CONFIDENTIAL (Drive private).
 * Dilarang merender thumbnail publik secara otomatis di daftar transaksi;
 * tampilkan tombol bergaya sobekan struk (Receipt Stub) yang membuka modal aman
 * dengan tombol buka langsung ke Google Drive (atau pratinjau eksplisit untuk URL gambar langsung).
 */
export function ReceiptLinkButton({
  receiptUrl,
  compact = false,
  title,
  subtitle,
}: ReceiptLinkButtonProps) {
  const [open, setOpen] = useState(false);
  const [showInlineImage, setShowInlineImage] = useState(false);

  // Tolak skema berbahaya (javascript:, data:) bila data sheet pernah dimanipulasi
  const safeParsedUrl = (() => {
    if (!receiptUrl) return null;
    try {
      const u = new URL(receiptUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u;
      return null;
    } catch {
      return null;
    }
  })();

  if (!receiptUrl || !safeParsedUrl) {
    return <span className="text-xs text-muted">—</span>;
  }

  const isDirectImage = DIRECT_IMAGE_EXT.test(safeParsedUrl.pathname);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setShowInlineImage(false);
          setOpen(true);
        }}
        className={`tactile inline-flex items-center gap-1.5 rounded-xl border border-dashed border-accent/45 bg-accent-soft/55 font-semibold text-accent transition hover:border-accent hover:bg-accent-soft ${
          compact ? 'min-h-[34px] px-2.5 py-1 text-[11px]' : 'min-h-[40px] px-3 py-2 text-xs'
        }`}
      >
        <ReceiptText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Struk</span>
      </button>

      <AnimatePresence>
        {open && (
          <ModalPortal>
          <motion.div
            key="receipt-stub-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_PREMIUM }}
            role="dialog"
            aria-modal="true"
            aria-label="Lampiran struk transaksi"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[75] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/60 p-4 backdrop-blur-[2px] sm:p-6"
          >
            <motion.div
              key="receipt-stub-card"
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm overflow-hidden rounded-[22px] border border-line bg-surface shadow-2xl"
            >
              {/* Receipt Header */}
              <div className="flex items-center justify-between border-b border-dashed border-line bg-elevated/60 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <ReceiptText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-ink">Lampiran Struk Digital</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted">
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Tersimpan Privat di Drive</span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup jendela struk"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Receipt Body */}
              <div className="flex flex-col gap-4 p-5">
                {(title || subtitle) && (
                  <div className="rounded-xl border border-dashed border-line bg-canvas/85 px-3.5 py-2.5">
                    {title && <p className="text-sm font-bold text-ink">{title}</p>}
                    {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
                  </div>
                )}

                {isDirectImage && showInlineImage ? (
                  <div className="overflow-hidden rounded-xl border border-line bg-canvas p-2">
                    <img
                      src={receiptUrl}
                      alt={title ? `Struk ${title}` : 'Pratinjau struk transaksi'}
                      className="max-h-[320px] w-full rounded-lg object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-canvas/60 px-4 py-6 text-center">
                    <ReceiptText className="h-8 w-8 text-accent/80" aria-hidden="true" />
                    <p className="text-xs font-semibold text-ink">
                      Struk dilindungi akses privat Google Drive
                    </p>
                    <p className="text-[11px] leading-relaxed text-muted">
                      Buka langsung di tab baru dengan akun Google keluargamu untuk melihat gambar resolusi penuh.
                    </p>
                    {isDirectImage && (
                      <button
                        type="button"
                        onClick={() => setShowInlineImage(true)}
                        className="mt-1 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
                      >
                        <ZoomIn className="h-3.5 w-3.5 text-accent" />
                        <span>Muat Pratinjau Gambar</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="min-h-[44px] flex-1 rounded-xl border border-line bg-canvas px-4 text-xs font-semibold text-ink hover:bg-elevated"
                  >
                    Tutup
                  </button>
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-on shadow-sm hover:opacity-95"
                  >
                    <span>Buka Struk</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </motion.div>
          </motion.div>
          </ModalPortal>
        )}
      </AnimatePresence>
    </>
  );
}
