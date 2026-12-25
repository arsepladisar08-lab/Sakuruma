import { MatIcon } from '../ui/StitchGraphics';
import { buildGoogleSpreadsheetUrl } from '../../lib/kotakAmanah';

interface DataLocationDiagramCardProps {
  storageMode: string;
  spreadsheetId?: string | null;
  aiEnabled: boolean;
  gmailEnabled: boolean;
}

/**
 * Diagram transparan & jujur "Di Mana Data Keluargamu Disimpan?" (TAHAP 12.1)
 * lengkap dengan tombol langsung "Buka File di Google Drive" saat mode Sheets terhubung.
 */
export function DataLocationDiagramCard({
  storageMode,
  spreadsheetId,
  aiEnabled,
  gmailEnabled,
}: DataLocationDiagramCardProps) {
  const isDriveMode = storageMode === 'BYO_OAUTH_DRIVE' || storageMode === 'BYO_GAS';
  const spreadsheetUrl = buildGoogleSpreadsheetUrl(spreadsheetId);

  return (
    <section
      data-testid="data-location-diagram-card"
      className="card-surface flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pastel-sky px-2.5 py-0.5 text-[11px] font-semibold text-pastel-sky-ink">
            <MatIcon name="hub" size={14} />
            <span>Peta Transparansi Data</span>
          </span>
          <h2 className="mt-1.5 text-base font-bold text-ink">
            Di mana data keluargamu disimpan?
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Ringkasan jujur letak setiap data agar kamu tahu persis apa yang ada di Google Drive sendiri dan apa yang dikelola server Sakuruma.
          </p>
        </div>

        {spreadsheetUrl ? (
          <a
            href={spreadsheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-drive-sheet-btn"
            className="tactile inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-on shadow-xs hover:opacity-95"
          >
            <MatIcon name="open_in_new" size={16} />
            <span>Buka File di Google Drive</span>
          </a>
        ) : (
          <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-canvas px-3 text-[11px] font-semibold text-muted">
            <MatIcon name="science" size={14} />
            <span>Mode Uji Coba (Belum terhubung Drive)</span>
          </span>
        )}
      </div>

      {/* Visual 3-Node Flow Diagram */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {/* Node 1: Google Drive / Sheets */}
        <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-pastel-sage-line bg-pastel-sage/35 p-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-sage-ink shadow-xs">
                <MatIcon name="add_to_drive" size={20} />
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-pastel-sage-ink">
                {isDriveMode ? 'Aktif · Milikmu' : 'Saat Terhubung Drive'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-ink">Google Drive &amp; Sheets Sendiri</h3>
            <p className="text-xs leading-relaxed text-muted">
              Menyimpan transaksi, saldo dompet, anggaran, tagihan, target tabungan, lampiran struk, dan kenangan rumah tangga.
            </p>
          </div>
          <p className="rounded-xl bg-surface/80 px-2.5 py-1.5 text-[11px] text-muted">
            Catatan jujur: pemilik akun Google Drive tetap dapat membuka dan melihat isi file Spreadsheet secara langsung.
          </p>
        </div>

        {/* Node 2: Supabase Sakuruma */}
        <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-pastel-sky-line bg-pastel-sky/35 p-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-pastel-sky-ink shadow-xs">
                <MatIcon name="dns" size={20} />
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-pastel-sky-ink">
                Akun &amp; Akses
              </span>
            </div>
            <h3 className="text-sm font-bold text-ink">Server Sakuruma (Supabase)</h3>
            <p className="text-xs leading-relaxed text-muted">
              Menyimpan akun login, peran keluarga, lisensi Lifetime/Syiar, kuota harian scan, serta data sementara selama mode Uji Coba.
            </p>
          </div>
          <p className="rounded-xl bg-surface/80 px-2.5 py-1.5 text-[11px] text-muted">
            Dilindungi Row Level Security (RLS) per keluarga dan verifikasi peran di sisi server.
          </p>
        </div>

        {/* Node 3: Opsional AI & Gmail */}
        <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-pastel-peach-line bg-pastel-peach/35 p-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface text-accent shadow-xs">
                <MatIcon name="auto_awesome" size={20} />
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-accent">
                {aiEnabled ? 'AI Aktif' : 'AI Dimatikan'} · {gmailEnabled ? 'Gmail Aktif' : 'Gmail Mati'}
              </span>
            </div>
            <h3 className="text-sm font-bold text-ink">Pemrosesan Opsional (AI &amp; Gmail)</h3>
            <p className="text-xs leading-relaxed text-muted">
              Hanya dipakai saat kamu memilih Scan Struk AI (dikirim sementara ke Google Gemini API) atau memasang skrip Gmail pribadi.
            </p>
          </div>
          <p className="rounded-xl bg-surface/80 px-2.5 py-1.5 text-[11px] text-muted">
            Bisa dimatikan kapan saja lewat saklar di bawah — fitur inti pencatatan &amp; Uang Aman tetap berjalan normal.
          </p>
        </div>
      </div>
    </section>
  );
}
