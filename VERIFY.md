# VERIFY.md — Sakuruma v2.1.0 (Tahap 1: Fondasi Hybrid + Hardening)

## Ringkasan Arsitektur & Migrasi
- **Mode BYO_SHEETS (Database Utama):** Google Sheets + Google Drive via Google Apps Script Web App (`.../exec`), schema `2.0.0` (`migrateSchemaV2()` di `setup.gs`), komunikasi HTTP `POST` (`Content-Type: text/plain;charset=utf-8`) tanpa WebSocket.
- **Mode TRIAL (Uji Coba Publik Terbatas):** Tersambung langsung ke Supabase (`sakuruma_supabase_migration_v2_1_trial_hardening.sql`) melalui adapter `src/lib/trialAdapter.ts` dengan wire parity `GasResponseEnvelope` 1:1 untuk Dasbor, Transaksi, Dompet, Anggaran, dan Target. Kuota 100 transaksi dan saldo dompet ditegakkan secara atomik di server lewat RPC `trial_create_transaction` (`SELECT ... FOR UPDATE` pada `families`) dengan idempotensi `UNIQUE (family_id, idempotency_key)`.
- **Alur Migrasi TRIAL → BYO_SHEETS:** User mengunduh backup CSV transaksi uji coba dari tab **Penyimpanan & Keluarga**, mengimpornya ke Google Sheets pribadi via `template_importer.gs`, lalu menempelkan URL Web App `.../exec` di tab Penyimpanan agar seluruh rumah beralih ke Google Sheets tanpa kehilangan data.
- **Simulasi Lokal:** `IS_SIMULATION_MODE` hanya aktif pada build non-produksi (`!import.meta.env.PROD`) saat `VITE_GAS_API_URL` kosong. Pada build produksi tanpa URL GAS di mode `BYO_SHEETS`, aplikasi menampilkan error konfigurasi `ERR_CONFIG_MISSING` secara eksplisit (tidak pernah jatuh diam-diam ke data fiktif).

## Bukti Kepatuhan Inti

### 1. `NON_WEBSOCKET`
- Seluruh komunikasi ke Google Apps Script menggunakan HTTP `POST` ke satu endpoint `.../exec` (`src/lib/gasClient.ts`), tanpa WebSocket dan tanpa polling agresif.

### 2. `RECOVERY_U08` (Idempotensi)
- Mutasi kritis (`tx.create`, `tx.archive`, `checkin.create`, `roulette.spin`) mengirim `idempotencyKey` unik dari klien.
- Di mode `BYO_SHEETS`, GAS membalas `IDEMPOTENT_REPLAY` via `CacheService`/`AUDIT_LOG`. Di mode `TRIAL`, RPC `trial_create_transaction` memeriksa indeks unik `(family_id, idempotency_key)` dan mengembalikan `IDEMPOTENT_REPLAY` tanpa duplikasi saldo.

### 3. `DOGET_NO_AUTH` & Auth Hardening (`code.gs`)
- `doGet(e)` menolak permintaan berparameter `token`, `auth`, `pin`, atau `passphrase` dengan `FORBIDDEN`.
- `verifySupabaseJwtToken_` memeriksa `exp` JWT dan status `revoked_sb:` sebelum membaca cache, memverifikasi token ke `/auth/v1/user`, dan hanya mengizinkan email aktif di tab `USERS` atau `OWNER_EMAIL` dari `ScriptProperties` (menutup celah fallback publik).

### 4. Sistem Ikon (`MatIcon` Material Symbols + `lucide-react`)
- Revisi dari klaim `LUCIDE_ONLY` sebelumnya: antarmuka Sakuruma menggunakan **Material Symbols (`MatIcon` di `src/components/ui/StitchGraphics.tsx`)** untuk navigasi, kartu, dan kontrol utama, dipadukan dengan **`lucide-react`** pada komponen bantu (seperti overlay tur produk & ikon kecil tertentu). Tidak ada aset SVG eksternal rusak.

### 5. Keamanan PIN Cepat Lokal (PBKDF2-SHA256 — Opsi B)
- `src/lib/appPinLock.ts` memakai **PBKDF2-SHA256** (`100.000` iterasi, salt acak 16 byte, format `pbkdf2$100000$<saltB64>$<hashB64>`, perbandingan constant-time) yang disimpan **lokal-saja di perangkat** (tidak dikirim ke server `profiles.quick_pin_hash`).
- Hash SHA-256 v1 lama diterima sekali saat unlock berhasil lalu otomatis di-upgrade ke PBKDF2 lokal (dan hash lama di server dibersihkan). Fallback FNV non-kripto dihapus total; bila `crypto.subtle` tidak tersedia, PIN cepat dinonaktifkan dengan pesan jelas.
- Lockout persisten 5x salah / 15 menit disimpan di `localStorage`.

### 6. Nol `Math.random()` & Disclaimer Proyeksi
- Undian *Date-Night Budget Roulette* memakai UUID + SHA-256 deterministik (`code.gs`), dan field `target_date_hint` selalu disertai label **"estimasi indikatif"**.

## Perintah Validasi
```bash
npm install
npm run typecheck
npm test
npm run build
```
