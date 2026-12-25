import { useState } from 'react';
import { MatIcon } from '../ui/StitchGraphics';
import { PinStepUpModal } from '../security/PinStepUpModal';
import { callGas, isGasSuccess } from '../../lib/gasClient';
import { formatIdr } from '../../lib/format';
import { loadMaintenanceAssets, type MaintenanceAsset } from '../../lib/maintenanceStore';
import {
  HONEST_PIN_BOUNDARY_NOTE,
  hasQuickPin,
  registerQuickPin,
  verifyQuickPin,
} from '../../lib/appPinLock';
import {
  buildKotakAmanahCsv,
  buildKotakAmanahJson,
  buildKotakAmanahPdfHtml,
  loadLocalKotakAmanahExtra,
  saveLocalKotakAmanahExtra,
  type KotakAmanahBundle,
  type KotakAmanahDebtItem,
  type KotakAmanahEmergencyContact,
  type KotakAmanahExtraData,
} from '../../lib/kotakAmanah';
import type { ObligationRecord, WalletRecord } from '../../types/contract';

interface KotakAmanahCardProps {
  familyId?: string | null;
  familyName?: string | null;
  userKey: string;
  monthKey: string;
  showToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Kotak Amanah Keluarga (TAHAP 12.3):
 * Dilindungi PIN 6 digit di dalam aplikasi. Mengumpulkan rekening/dompet, aset,
 * tagihan rutin, utang-piutang, serta kontak darurat untuk diekspor ke CSV, JSON, atau PDF A4.
 */
export function KotakAmanahCard({
  familyId,
  familyName,
  userKey,
  monthKey,
  showToast,
}: KotakAmanahCardProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'UNLOCK' | 'SETUP_AND_UNLOCK' | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [obligations, setObligations] = useState<ObligationRecord[]>([]);
  const [assets, setAssets] = useState<MaintenanceAsset[]>([]);
  const [extra, setExtra] = useState<KotakAmanahExtraData>(() =>
    loadLocalKotakAmanahExtra(familyId)
  );

  // Form tambah utang/piutang
  const [debtDir, setDebtDir] = useState<'UTANG' | 'PIUTANG'>('UTANG');
  const [debtParty, setDebtParty] = useState('');
  const [debtAmount, setDebtAmount] = useState('');
  const [debtNote, setDebtNote] = useState('');

  // Form tambah kontak darurat
  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const loadSnapshotData = async () => {
    setLoadingData(true);
    try {
      const [wRes, oRes] = await Promise.all([
        callGas<{ wallets: WalletRecord[] }>('wallet.list'),
        callGas<{ obligations: ObligationRecord[] }>('obligation.list', {
          month_key: monthKey,
        }),
      ]);
      if (isGasSuccess(wRes) && wRes.data?.wallets) setWallets(wRes.data.wallets);
      if (isGasSuccess(oRes) && oRes.data?.obligations) setObligations(oRes.data.obligations);
      setAssets(loadMaintenanceAssets(familyId || undefined));
      setExtra(loadLocalKotakAmanahExtra(familyId));
    } finally {
      setLoadingData(false);
    }
  };

  const handleRequestOpen = () => {
    setPinError(null);
    if (unlocked) {
      setUnlocked(false);
      return;
    }
    if (!hasQuickPin(userKey)) {
      setPinModalMode('SETUP_AND_UNLOCK');
    } else {
      setPinModalMode('UNLOCK');
    }
  };

  const handleConfirmPin = async (pin: string) => {
    setPinBusy(true);
    setPinError(null);
    try {
      if (pinModalMode === 'SETUP_AND_UNLOCK') {
        await registerQuickPin(userKey, pin);
        setPinModalMode(null);
        setUnlocked(true);
        await loadSnapshotData();
        showToast('PIN 6 digit tersimpan & Kotak Amanah terbuka.', 'success');
        return;
      }
      const ok = await verifyQuickPin(userKey, pin);
      if (!ok) {
        setPinError('PIN belum sesuai. Periksa kembali 6 digit PIN Anda.');
        return;
      }
      setPinModalMode(null);
      setUnlocked(true);
      await loadSnapshotData();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Gagal memverifikasi PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const persistExtra = (next: KotakAmanahExtraData) => {
    const saved = saveLocalKotakAmanahExtra(familyId, {
      ...next,
      updatedAt: new Date().toISOString(),
    });
    setExtra(saved);
  };

  const handleAddDebt = () => {
    const party = debtParty.trim();
    const amt = Math.max(0, Math.round(Number(debtAmount.replace(/[^\d]/g, '')) || 0));
    if (!party || amt <= 0) {
      showToast('Isi nama pihak terkait dan nominal utang/piutang terlebih dahulu.', 'error');
      return;
    }
    const item: KotakAmanahDebtItem = {
      id: `debt-${Date.now()}`,
      direction: debtDir,
      counterparty: party,
      amount: amt,
      note: debtNote.trim() || undefined,
    };
    persistExtra({ ...extra, debts: [...extra.debts, item] });
    setDebtParty('');
    setDebtAmount('');
    setDebtNote('');
    showToast('Catatan utang-piutang ditambahkan ke Kotak Amanah.', 'success');
  };

  const handleAddContact = () => {
    const name = contactName.trim();
    const phone = contactPhone.trim();
    if (!name || !phone) {
      showToast('Isi nama dan nomor telepon kontak darurat.', 'error');
      return;
    }
    const item: KotakAmanahEmergencyContact = {
      id: `ec-${Date.now()}`,
      name,
      relation: contactRelation.trim() || 'Keluarga / Kerabat',
      phone,
    };
    persistExtra({ ...extra, emergencyContacts: [...extra.emergencyContacts, item] });
    setContactName('');
    setContactRelation('');
    setContactPhone('');
    showToast('Kontak darurat tersimpan di Kotak Amanah.', 'success');
  };

  const buildCurrentBundle = (): KotakAmanahBundle => ({
    familyName: familyName || 'Rumah Sakuruma',
    generatedAtIso: new Date().toISOString(),
    wallets,
    assets,
    obligations,
    debts: extra.debts,
    emergencyContacts: extra.emergencyContacts,
    familyMessage: extra.familyMessage,
  });

  const handleExportJson = () => {
    const json = buildKotakAmanahJson(buildCurrentBundle());
    triggerFileDownload(
      json,
      `sakuruma-kotak-amanah-${monthKey}.json`,
      'application/json;charset=utf-8'
    );
    showToast('Kotak Amanah diunduh dalam format JSON.', 'success');
  };

  const handleExportCsv = () => {
    const csv = buildKotakAmanahCsv(buildCurrentBundle());
    triggerFileDownload(
      csv,
      `sakuruma-kotak-amanah-${monthKey}.csv`,
      'text/csv;charset=utf-8'
    );
    showToast('Kotak Amanah diunduh dalam format CSV (siap dibuka di Excel/Sheets).', 'success');
  };

  const handleExportPdf = () => {
    if (typeof window === 'undefined') return;
    const html = buildKotakAmanahPdfHtml(buildCurrentBundle());
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (!win) {
      showToast('Izinkan pop-up browser untuk membuka dokumen cetak PDF Kotak Amanah.', 'info');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <section
      data-testid="kotak-amanah-card"
      className="card-surface flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pastel-lavender px-2.5 py-0.5 text-[11px] font-semibold text-pastel-lavender-ink">
            <MatIcon name="shield_lock" size={14} />
            <span>Kotak Amanah · Dilindungi PIN</span>
          </span>
          <h2 className="mt-1.5 text-base font-bold text-ink">
            Kotak Amanah Keluarga (Arsip Darurat)
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Ringkasan rekening, aset, tagihan rutin, utang-piutang, dan kontak darurat yang dapat diekspor ke CSV, JSON, atau PDF A4 untuk berjaga-jaga bersama keluarga inti.
          </p>
        </div>

        <button
          type="button"
          data-testid="kotak-amanah-unlock-btn"
          onClick={handleRequestOpen}
          className={`tactile inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-xs ${
            unlocked
              ? 'border border-line bg-canvas text-ink hover:bg-elevated'
              : 'bg-accent text-accent-on hover:opacity-95'
          }`}
        >
          <MatIcon name={unlocked ? 'lock' : 'lock_open'} size={16} />
          <span>{unlocked ? 'Kunci Kembali' : 'Buka Kotak Amanah (PIN)'}</span>
        </button>
      </div>

      {!unlocked ? (
        <div className="rounded-2xl border border-dashed border-line bg-canvas/70 px-4 py-3 text-xs text-muted">
          Terkunci oleh PIN 6 digit. Ketuk tombol <strong>Buka Kotak Amanah (PIN)</strong> untuk mengelola utang-piutang, kontak darurat, atau mengunduh salinan CSV/JSON/PDF.{' '}
          <span className="opacity-85">{HONEST_PIN_BOUNDARY_NOTE}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Ringkasan Otomatis dari Data Nyata */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="rounded-xl border border-line bg-canvas p-3">
              <div className="text-[11px] text-muted">Rekening / Dompet</div>
              <div className="mt-0.5 text-base font-bold text-ink tabular-nums">
                {loadingData ? '...' : wallets.length}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-3">
              <div className="text-[11px] text-muted">Aset Rumah</div>
              <div className="mt-0.5 text-base font-bold text-ink tabular-nums">
                {loadingData ? '...' : assets.length}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-3">
              <div className="text-[11px] text-muted">Tagihan Rutin</div>
              <div className="mt-0.5 text-base font-bold text-ink tabular-nums">
                {loadingData ? '...' : obligations.length}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-3">
              <div className="text-[11px] text-muted">Utang &amp; Piutang</div>
              <div className="mt-0.5 text-base font-bold text-ink tabular-nums">
                {extra.debts.length}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-canvas p-3">
              <div className="text-[11px] text-muted">Kontak Darurat</div>
              <div className="mt-0.5 text-base font-bold text-ink tabular-nums">
                {extra.emergencyContacts.length}
              </div>
            </div>
          </div>

          {/* 2 Kolom Editor: Utang-Piutang & Kontak Darurat */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Utang & Piutang */}
            <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-canvas p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Catatan Utang &amp; Piutang
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={debtDir}
                  onChange={(e) => setDebtDir(e.target.value as 'UTANG' | 'PIUTANG')}
                  aria-label="Jenis utang atau piutang"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
                >
                  <option value="UTANG">Utang</option>
                  <option value="PIUTANG">Piutang</option>
                </select>
                <input
                  type="text"
                  value={debtParty}
                  onChange={(e) => setDebtParty(e.target.value)}
                  placeholder="Nama pihak / bank"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  value={debtAmount}
                  onChange={(e) => setDebtAmount(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="Nominal (Rp)"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink tabular-nums"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={debtNote}
                  onChange={(e) => setDebtNote(e.target.value)}
                  placeholder="Catatan singkat / nomor kontrak (opsional)"
                  className="min-h-[38px] flex-1 rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleAddDebt}
                  className="tactile min-h-[38px] shrink-0 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
                >
                  Tambah
                </button>
              </div>
              {extra.debts.length > 0 && (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {extra.debts.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-ink">
                          [{d.direction}] {d.counterparty}
                        </span>
                        {d.note && <p className="truncate text-[11px] text-muted">{d.note}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-ink tabular-nums">{formatIdr(d.amount)}</span>
                        <button
                          type="button"
                          aria-label={`Hapus catatan ${d.counterparty}`}
                          onClick={() =>
                            persistExtra({
                              ...extra,
                              debts: extra.debts.filter((item) => item.id !== d.id),
                            })
                          }
                          className="text-muted hover:text-expense"
                        >
                          <MatIcon name="close" size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Kontak Darurat */}
            <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-canvas p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                Kontak Darurat Keluarga
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Nama kontak"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                />
                <input
                  type="text"
                  value={contactRelation}
                  onChange={(e) => setContactRelation(e.target.value)}
                  placeholder="Hubungan (mis. Kakak)"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink"
                />
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="No. HP / WA"
                  className="min-h-[38px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink tabular-nums"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAddContact}
                  className="tactile min-h-[38px] rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-on"
                >
                  Simpan Kontak Darurat
                </button>
              </div>
              {extra.emergencyContacts.length > 0 && (
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {extra.emergencyContacts.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-ink">{c.name}</span>{' '}
                        <span className="text-muted">({c.relation})</span>
                        <p className="text-[11px] text-muted tabular-nums">{c.phone}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus kontak ${c.name}`}
                        onClick={() =>
                          persistExtra({
                            ...extra,
                            emergencyContacts: extra.emergencyContacts.filter((item) => item.id !== c.id),
                          })
                        }
                        className="text-muted hover:text-expense"
                      >
                        <MatIcon name="close" size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Pesan Amanah */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="kotak-amanah-note" className="text-xs font-semibold text-ink">
              Pesan atau Lokasi Dokumen Penting (opsional)
            </label>
            <textarea
              id="kotak-amanah-note"
              rows={2}
              value={extra.familyMessage}
              onChange={(e) => persistExtra({ ...extra, familyMessage: e.target.value })}
              placeholder="Contoh: Polis asuransi & sertifikat disimpan di map biru lemari kamar utama..."
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          {/* Tombol Ekspor CSV / JSON / PDF */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <span className="text-[11px] text-muted">
              Ekspor dibuat langsung di perangkat ini — simpan hasil unduhan di tempat yang aman.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="kotak-export-csv"
                onClick={handleExportCsv}
                className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <MatIcon name="table_view" size={15} />
                <span>Unduh CSV</span>
              </button>
              <button
                type="button"
                data-testid="kotak-export-json"
                onClick={handleExportJson}
                className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-elevated"
              >
                <MatIcon name="data_object" size={15} />
                <span>Unduh JSON</span>
              </button>
              <button
                type="button"
                data-testid="kotak-export-pdf"
                onClick={handleExportPdf}
                className="tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs hover:opacity-95"
              >
                <MatIcon name="picture_as_pdf" size={15} />
                <span>Cetak / PDF A4</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PinStepUpModal
        open={pinModalMode !== null}
        title={
          pinModalMode === 'SETUP_AND_UNLOCK'
            ? 'Buat PIN 6 Digit untuk Kotak Amanah'
            : 'Buka Kotak Amanah Keluarga'
        }
        impactSummary={
          pinModalMode === 'SETUP_AND_UNLOCK'
            ? 'Buat PIN 6 digit untuk melindungi ringkasan rekening, aset, utang-piutang, dan kontak darurat di perangkat ini.'
            : 'Masukkan PIN 6 digit untuk membuka dan mengekspor isi Kotak Amanah.'
        }
        busy={pinBusy}
        errorMessage={pinError}
        onClose={() => {
          setPinModalMode(null);
          setPinError(null);
        }}
        onConfirm={handleConfirmPin}
      />
    </section>
  );
}
