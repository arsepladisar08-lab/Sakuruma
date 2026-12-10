# CHANGES — perbaikan bug (review 10 Des 2026)

| # | File | Bug | Perbaikan |
|---|------|-----|-----------|
| 1 | TransactionDrawer.tsx, format.ts | Tanggal transaksi pakai UTC (`toISOString`) → pukul 00:00–07:00 WIB tercatat kemarin / bulan salah di tanggal 1 | `getTodayDateKey()` (tanggal lokal) |
| 2 | TransactionDrawer.tsx | Kunci idempotensi dipakai ulang walau nominal/dompet diubah setelah gagal → server membalas `IDEMPOTENT_REPLAY` data lama, UI bilang "berhasil" | Kunci baru bila isi payload berubah; sama persis = retry aman |
| 3 | AppContext.tsx | PIN lokal tidak ditegakkan jika hash gagal tersimpan ke Supabase | Cek PIN lokal OR remote |
| 4 | AppContext.tsx | `SIGNED_IN` yang terpancar ulang saat tab aktif otomatis membuka kunci PIN | Hanya login nyata/OAuth callback yang membuka kunci |
| 5 | AppContext.tsx | Layar "Memuat sesi…" menggantung bila Supabase/jaringan error | try/catch + `authLoading=false` |
| 6 | AppContext.tsx | `logout` pakai `Promise.all` → gagal jaringan = user tak bisa keluar | `Promise.allSettled` |
| 7 | AppContext.tsx | Cache keuangan & token tidak dibersihkan saat `SIGNED_OUT` (bocor antar-akun di HP bersama); fetch profil ganda (INITIAL_SESSION) | `clearSession()` + abaikan INITIAL_SESSION + `setTimeout` anti-deadlock |
| 8 | appPinLock.ts, PinLockScreen.tsx | Batas 5 percobaan PIN hanya state React → reset dengan reload (brute-force 1 juta kombinasi) | Penghitung & lockout 15 menit di localStorage |
| 9 | PinLockScreen.tsx | Efek samping (`setTimeout` submit) di dalam updater `setDigits` → terpanggil 2x di StrictMode | Dipindah ke `useEffect` |
| 10 | FamilyHubPage.tsx | `todayKey` beku saat mount → lewat tengah malam jawaban/streak masuk tanggal kemarin | State + cek tiap menit/visibilitychange |
| 11 | FamilyHubPage.tsx | Favorit optimistik tanpa rollback | Rollback + toast |
| 12 | gasClient.ts | `promise.finally()` tanpa penangan → unhandled rejection | `promise.then(cleanup, cleanup)` |
| 13 | ReceiptLinkButton.tsx | `receipt_url` dari sheet dirender apa adanya | Hanya http/https |
| 14 | chartData.test.ts, stitchHelpers.ts | 2 suite test gagal (impor tanpa `.ts`) | Diperbaiki; `npm test` ditambahkan (25 test lulus) |
| 15 | public/assets/aistudio | ±1,5 MB mockup HTML ikut ter-deploy publik dengan cache immutable | Dipindah ke `design-reference/` |

Tidak bisa diverifikasi (tidak ada di zip): `code.gs`, `setup.gs`, `GASLY_CONTRACT.json`, `tools/*.py`, SQL/RLS Supabase.

---

## Tahap 1: Fondasi & Security Hardening (10 Des 2026)

### Ringkasan Perubahan
- **Backend `code.gs` (P0):** Menutup celah `verifySupabaseJwtToken_` yang sebelumnya meloloskan semua user Supabase saat `users.length > 0`; kini hanya mengizinkan email aktif di tab `USERS` atau `OWNER_EMAIL` (`ScriptProperties`), memeriksa `exp` JWT sebelum membaca cache `sb_user:`, dan mencabut cache `sb_user:` saat `auth.logout`.
- **SQL Migrasi Baru (`sakuruma_supabase_migration_v2_1_trial_hardening.sql`):** Mengunci kolom `profiles.role` dan `families.trial_tx_limit` dari `UPDATE` langsung PostgREST, menambah guard pada `create_family_household` & `join_family_by_code`, menambah tabel `trial_wallets`, `trial_categories`, `trial_budgets`, `trial_goals`, memperluas `trial_transactions` dengan `idempotency_key`, serta menambahkan RPC atomik `trial_ensure_defaults`, `trial_get_quota`, `trial_create_transaction` (`FOR UPDATE`), dan `trial_archive_transaction`.
- **Mode TRIAL Penuh (`src/lib/trialAdapter.ts`, `src/lib/gasClient.ts`, `src/components/layout/AppShell.tsx`):** Seluruh tab Dasbor, Transaksi, Dompet, Anggaran, dan Target di mode TRIAL membaca/menulis data riil Supabase (nol data fiktif "Keluarga Harmoni"), dengan banner kuota riil `Uji Coba: sisa X/100 transaksi`. Simulasi lokal hanya aktif di build non-produksi saat `VITE_GAS_API_URL` kosong.
- **PIN Cepat PBKDF2-SHA256 (`src/lib/appPinLock.ts`, `PinLockScreen.tsx`, `appPinLock.test.ts`):** Upgrade ke PBKDF2-SHA256 (100.000 iterasi, salt acak 16 byte, constant-time compare, migrasi otomatis 1x dari hash SHA-256 v1 lama), menghapus fallback FNV non-kripto, dan menerapkan penyimpanan lokal-saja.
- **Hapus Hardcode Admin & `mapSupabaseProfile()` (`src/lib/profileMapper.ts`, `AppContext.tsx`, `LoginPage.tsx`, `StorageAndAccessPage.tsx`):** Menghapus seluruh string `'arsepladisar08@gmail.com'` dari frontend dan menyatukan pemetaan profil + penetapan mode penyimpanan/URL GAS.

### Keputusan Arsitektur
1. **Hash PIN Lokal-Saja (Opsi B):** Hash PBKDF2-SHA256 PIN 6 digit tidak dikirim ke kolom `profiles.quick_pin_hash` di server untuk mencegah risiko brute-force offline atas ruang kunci `10^6` jika dump database bocor. PIN berfungsi sebagai kunci kenyamanan per perangkat, sementara Supabase Auth tetap menjadi autentikasi utama lintas perangkat.
2. **Adapter TRIAL di Lapisan `gasClient`:** Seluruh penyesuaian Supabase TRIAL dibungkus di `src/lib/trialAdapter.ts` dengan kontrak `GasResponseEnvelope` 1:1 agar halaman UI tidak dipenuhi percabangan `if (mode === 'TRIAL')`.
3. **Kuota & Saldo Atomik di Server:** Perhitungan kuota 100 transaksi dan pembaruan saldo dompet/target pada mode TRIAL dieksekusi di dalam RPC `SECURITY DEFINER` dengan `FOR UPDATE` pada baris `families` agar bebas race condition dan akurat untuk peran `ANAK`.
