import { ExternalLink, Paperclip } from 'lucide-react';

interface ReceiptLinkButtonProps {
  receiptUrl: string | null | undefined;
  compact?: boolean;
}

/**
 * Gate U-10: Struk berklasifikasi CONFIDENTIAL (Drive private).
 * Dilarang merender thumbnail publik; hanya tombol "Buka struk".
 */
export function ReceiptLinkButton({ receiptUrl, compact = false }: ReceiptLinkButtonProps) {
  // Tolak skema berbahaya (javascript:, data:) bila data sheet pernah dimanipulasi
  const isSafeUrl = (() => {
    if (!receiptUrl) return false;
    try {
      const u = new URL(receiptUrl);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  })();

  if (!receiptUrl || !isSafeUrl) {
    return <span className="text-xs text-muted">—</span>;
  }

  return (
    <a
      href={receiptUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface font-semibold text-ink transition hover:bg-elevated ${
        compact ? 'px-2.5 py-1.5 text-xs min-h-[36px]' : 'px-3 py-2 text-xs min-h-[40px]'
      }`}
    >
      <Paperclip className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
      <span>Buka struk</span>
      <ExternalLink className="h-3 w-3 text-muted" aria-hidden="true" />
    </a>
  );
}
