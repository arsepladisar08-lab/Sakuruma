# VERIFY.md — Sakusama Frontend (`gasly-ui` · `cloudflare_prod`)

**Versi Kontrak:** `1.0.0` (Fase 1 MVP)  
**Target Deploy:** `cloudflare_prod` (Vite + React + TypeScript + Tailwind CSS, `React.lazy` + `Suspense`, `manualChunks`: `react-vendor`, `lucide-icons`)  
**Sumber Desain:** Arsip Google Stitch (`stitch_sakusama_household_finance_app.zip`, 14 layar Desktop & Mobile) + `DESIGN.md` + `UIUX_HANDOFF.md`

---

## 1. Block-by-Block Stitch Parity Table (Mode D)

| Layar / Blok Stitch HTML | Komponen React Target | Breakpoint Guard | Status |
| :--- | :--- | :--- | :--- |
| `sakusama_login_desktop` & `mobile` | `src/pages/LoginPage.tsx` | Responsif tunggal | Sinkron 1:1 (logo SVG inline, tema tunggal, P4) |
| `sakusama_dasbor_desktop` & `mobile` | `src/pages/DashboardPage.tsx` + `AppShell.tsx` | Sidebar `hidden md:flex`, Bottom Bar `md:hidden` | Sinkron 1:1 (Sisa Jatah, Scope, `Rp ••••••`, Goals tanpa proyeksi) |
| `sakusama_transaksi_catat_desktop` & `mobile` | `src/pages/TransactionsPage.tsx` + `TransactionDrawer.tsx` | Tabel `hidden md:block`, Kartu `md:hidden` | Sinkron 1:1 (`Buka struk` tanpa thumbnail, quick-amount chips) |
| `sakusama_dompet_desktop` & `mobile` | `src/pages/WalletsPage.tsx` | Grid 1/2/3 kolom | Sinkron 1:1 (`Dompet Bersama` & `Dompet Pribadi`, nol override saldo) |
| `sakusama_anggaran_desktop` & `mobile` | `src/pages/BudgetsPage.tsx` | Grid 1/2 kolom | Sinkron 1:1 (edit batas inline untuk Admin) |
| `sakusama_target_tabungan_desktop` & `mobile` | `src/pages/GoalsPage.tsx` | Grid 1/2 kolom | Sinkron 1:1 (nol proyeksi tanggal di MVP) |
| `sakusama_pengaturan_admin_desktop` & `mobile` | `src/pages/AdminSettingsPage.tsx` + `PinStepUpModal.tsx` | 3 tab responsif | Sinkron 1:1 (Kategori, Anggota, Tampilan & Privasi, Modal PIN 6 digit) |

---

## 2. Integration Manifest (25 Actions Wire Parity)

Seluruh permintaan dikirim melalui **1 transport tunggal** (`src/lib/gasClient.ts`) ke `VITE_GAS_API_URL` (`POST`, `Content-Type: text/plain;charset=utf-8`, `redirect: "follow"`, timeout 20 detik):
- **Auth (6):** `health.ping`, `auth.login_passphrase`, `auth.login_google`, `auth.me`, `auth.logout`, `auth.verify_pin`
- **Dashboard & Config (4):** `dashboard.summary`, `config.get`, `config.upsert_category`, `config.upsert_budget`
- **Wallets (4):** `wallet.list`, `wallet.create`, `wallet.update_meta`, `wallet.archive` *(ADMIN + PIN)*
- **Transactions & Receipts (4):** `tx.list`, `tx.create` *(`DELTA_LOCK_ONLY` + `idempotencyKey`)*, `tx.archive` *(ADMIN + PIN + `idempotencyKey`)*, `receipt.upload` *(Drive `private`)*
- **Goals (4):** `goal.list`, `goal.create`, `goal.update_meta`, `goal.archive` *(ADMIN + PIN)*
- **Users (3):** `user.list`, `user.create`, `user.disable` *(ADMIN + PIN)*

---

## 3. Empat Blok Bukti Wajib (`gasly-ui`)

### `NON_WEBSOCKET`
- Tidak ada `WebSocket`, `EventSource`, maupun polling agresif (`setInterval`) di seluruh direktori `src/`.
- Seluruh sinkronisasi dilakukan asinkron berbasis permintaan eksplisit (`dashboard.summary`, `tx.list`, `wallet.list`, `goal.list`) setelah aksi pengguna.

### `RECOVERY_U08`
- `TransactionDrawer.tsx` membuat `attemptIdemKey = newIdempotencyKey()` (`crypto.randomUUID()`, nol `Math.random()`) sekali per upaya form.
- Bila terjadi `ERR_LOCK_TIMEOUT` atau putus jaringan, UI masuk state pemulihan (`recoveryError`) dengan tombol **"Coba Lagi (Aman tanpa duplikat)"** yang mengirim ulang `attemptIdemKey` identik.
- `ReceiptUploadField` di `TransactionDrawer.tsx` mendukung 5 state (`idle`, `compressing`, `uploading`, `error`, `done`) dengan kompresi `<canvas>` ke `<= 1 MB` dan tanpa atribut `capture`.

### `DOGET_NO_AUTH`
- Tidak ada pemanggilan `fetch(..., { method: 'GET' })` untuk endpoint bisnis atau ber-autentikasi.
- Seluruh 25 action menggunakan `POST` dengan `Content-Type: text/plain;charset=utf-8` dan token sesi di dalam body JSON (`sessionStorage` + memori JS, nol `localStorage` untuk token sesi).
- `clearSession()` hanya dipanggil saat `code === 'FORBIDDEN' && meta.sessionExpired === true`.

### `LUCIDE_ONLY`
- Seluruh ikon UI menggunakan `lucide-react` (0 emoji chrome, 0 ketergantungan font eksternal Material Symbols).
- Satu-satunya SVG inline adalah logo resmi Sakusama (`src/components/ui/SakusamaLogo.tsx`) hasil ekstraksi 1:1 dari arsip Stitch.

---

## 4. Verifikasi Kontras Manual ≥ 4,5:1 (WCAG AA — Mode Light & Dark)

Sistem tema menggunakan **SATU set variabel CSS semantik** pada `src/index.css` dengan toggle `data-theme="light" | "dark"` pada `<html>`. Rasio di bawah telah dihitung matematis dan **wajib dicek ulang secara manual** di peramban sebelum rilis produksi:

| Pasangan Elemen | Light (`data-theme="light"`) | Dark (`data-theme="dark"`) | Target WCAG AA | Cek Manual |
| :--- | :---: | :---: | :---: | :---: |
| Teks utama (`--text-primary`) di Canvas (`--bg-canvas`) | 15,30 : 1 | 15,66 : 1 | ≥ 4,5:1 | [ ] |
| Teks utama (`--text-primary`) di Kartu (`--bg-surface`) | 16,35 : 1 | 14,35 : 1 | ≥ 4,5:1 | [ ] |
| Teks sekunder (`--text-secondary`) di Kartu (`--bg-surface`) | 7,42 : 1 | 8,12 : 1 | ≥ 4,5:1 | [ ] |
| Teks tombol primer (`--accent-on`) di Aksen (`--accent-primary`) | 5,84 : 1 | 6,17 : 1 | ≥ 4,5:1 | [ ] |
| Teks aksen (`--accent-primary`) di Soft Pill (`--accent-soft`) | 5,00 : 1 | 4,90 : 1 | ≥ 4,5:1 | [ ] |
| Badge Pemasukan (`--status-income` di `--status-income-bg`) | 5,38 : 1 | 7,47 : 1 | ≥ 4,5:1 | [ ] |
| Badge Pengeluaran (`--status-expense` di `--status-expense-bg`) | 5,75 : 1 | 6,19 : 1 | ≥ 4,5:1 | [ ] |
| Badge Peringatan (`--status-warning` di `--status-warning-bg`) | 4,93 : 1 | 7,91 : 1 | ≥ 4,5:1 | [ ] |

### Checklist Pemeriksaan Tambahan Sebelum Deploy Cloudflare Pages
- [ ] `npm install && npm run build` lulus tanpa error TypeScript/Vite.
- [ ] Tidak ada `Math.random()` di seluruh `src/`.
- [ ] Tombol simulasi lokal otomatis tersembunyi saat `VITE_GAS_API_URL` diisi URL produksi `.../exec`.
- [ ] Struk hanya menampilkan tombol **"Buka struk"** (nol thumbnail publik).
- [ ] Seluruh angka nominal, KPI, dan tabel memakai `tabular-nums` dan mendukung toggle `Rp ••••••`.
- [ ] Kartu `GOALS` tidak menampilkan proyeksi tanggal di Fase 1 MVP.
