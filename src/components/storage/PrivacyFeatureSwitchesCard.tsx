import { useEffect, useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import {
  loadPrivacyFeatureToggles,
  savePrivacyFeatureToggles,
  subscribePrivacyFeatureToggles,
  type PrivacyFeatureToggles,
} from '../../lib/featureToggles';

interface PrivacyFeatureSwitchesCardProps {
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

/**
 * Saklar kendali fitur opsional AI & Gmail (TAHAP 12.2).
 * Mematikan keduanya tidak mengganggu fitur inti: catat manual, dompet, anggaran,
 * Uang Aman, target, dan sinkronisasi Google Drive tetap berjalan penuh.
 */
export function PrivacyFeatureSwitchesCard({ showToast }: PrivacyFeatureSwitchesCardProps) {
  const [toggles, setToggles] = useState<PrivacyFeatureToggles>(() => loadPrivacyFeatureToggles());

  useEffect(() => {
    return subscribePrivacyFeatureToggles(setToggles);
  }, []);

  const handleToggle = (key: keyof PrivacyFeatureToggles) => {
    const nextVal = !toggles[key];
    const updated = savePrivacyFeatureToggles({ [key]: nextVal });
    setToggles(updated);
    if (key === 'aiReceiptScanEnabled') {
      showToast(
        nextVal
          ? 'Scan Struk AI (Gemini) diaktifkan kembali.'
          : 'Scan Struk AI dimatikan — tidak ada foto struk yang dikirim ke layanan AI. Catat manual tetap berjalan normal.',
        'info'
      );
    } else {
      showToast(
        nextVal
          ? 'Menu Auto-Scan Gmail diaktifkan kembali.'
          : 'Auto-Scan Gmail dimatikan di aplikasi — fitur inti pencatatan & Drive tetap berjalan normal.',
        'info'
      );
    }
  };

  return (
    <section
      data-testid="privacy-feature-switches-card"
      className="card-surface flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xs"
    >
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-pastel-sage px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sage-ink">
          <MatIcon name="tune" size={14} />
          <span>Kendali Fitur Opsional</span>
        </span>
        <h2 className="mt-1.5 text-base font-bold text-ink">
          Saklar Privasi AI &amp; Gmail
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">
          Matikan fitur AI atau Gmail kapan saja jika ingin alur paling sederhana dan minim pemrosesan eksternal. Pencatatan manual, dompet, anggaran, dan Uang Aman tetap berjalan penuh.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Switch 1: Gemini AI Receipt Scan */}
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-canvas p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MatIcon name="auto_awesome" size={18} className="text-accent" />
              <h3 className="text-sm font-bold text-ink">Scan Struk AI (Google Gemini)</h3>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Saat mati, tombol Scan AI disembunyikan dan tidak ada gambar/teks yang dikirim ke layanan Gemini AI. Parser lokal &amp; catat manual tetap aktif.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={toggles.aiReceiptScanEnabled}
            data-testid="toggle-ai-feature-switch"
            onClick={() => handleToggle('aiReceiptScanEnabled')}
            className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              toggles.aiReceiptScanEnabled ? 'bg-accent' : 'bg-line'
            }`}
          >
            <span className="sr-only">Aktifkan atau matikan Scan Struk AI</span>
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                toggles.aiReceiptScanEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Switch 2: Gmail Auto-Scan */}
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-canvas p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MatIcon name="mail" size={18} className="text-accent" />
              <h3 className="text-sm font-bold text-ink">Auto-Scan Gmail (Zero-CASA)</h3>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Saat mati, tombol integrasi Gmail disembunyikan di Inbox Draft &amp; Pengaturan. Jika kamu pernah memasang trigger di Apps Script, hapus juga trigger-nya di Google Sheets.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={toggles.gmailAutoscanEnabled}
            data-testid="toggle-gmail-feature-switch"
            onClick={() => handleToggle('gmailAutoscanEnabled')}
            className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              toggles.gmailAutoscanEnabled ? 'bg-accent' : 'bg-line'
            }`}
          >
            <span className="sr-only">Aktifkan atau matikan Auto-Scan Gmail</span>
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                toggles.gmailAutoscanEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </section>
  );
}
