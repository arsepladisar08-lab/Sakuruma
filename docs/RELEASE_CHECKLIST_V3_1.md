# Checklist Rilis Produksi Sakuruma v3.1 (TAHAP 8B.2)

Dokumen ini merangkum langkah rilis aman ke produksi untuk seluruh pembaruan TAHAP 1.1 s.d. TAHAP 10.4 pada proyek Supabase `dvapvoyxlloxottpuyya`.

---

## 1. Backup Skema Produksi Sebelum Migrasi (WAJIB)

Jalankan perintah berikut dari komputer lokal / terminal yang sudah terhubung ke Supabase CLI:

```bash
npx supabase link --project-ref dvapvoyxlloxottpuyya
npx supabase db dump --linked -f schema.sql
```

Simpan `schema.sql` di tempat aman (di luar repo publik) sebagai titik pemulihan sebelum menjalankan migrasi baru.

---

## 2. Urutan Eksekusi Migrasi SQL Supabase (v3.1.x Saja — Idempoten)

> **PERINGATAN WAJIB (LARANGAN):** **JANGAN PERNAH menjalankan ulang file migrasi lama `v2.x` (`v2_3` s.d. `v2_9`) maupun `v3.0`** pada database produksi yang sudah berjalan! Menjalankan ulang skrip lama berisiko menimpa ulang aturan `REVOKE`/`GRANT` terbatas dan pengamanan RLS/trigger yang sudah diperketat pada seri `v3.1.x`.

Untuk produksi yang sudah berada di dasar `v3.0`, jalankan **HANYA** migrasi seri **`v3.1.x`** berikut secara berurutan di **Supabase SQL Editor** (semua file `v3.1.x` bersifat idempoten dan tidak menghapus data transaksi lama):

1. **`supabase/sakuruma_supabase_migration_v3_1_1_profiles_families_hardening.sql`** — *(TAHAP 1.1: REVOKE/GRANT terbatas `profiles`/`families` + perbaikan permanen trigger `protect_profile_sensitive_columns`)*
2. **`supabase/sakuruma_supabase_migration_v3_1_2_quotas_hardening.sql`** — *(TAHAP 1.2: kuota scan struk harian sisi server + penguncian kuota 100 transaksi trial sisi server)*
3. **`supabase/sakuruma_supabase_migration_v3_1_3_obligations_and_sinking_funds.sql`** — *(TAHAP 2.1–2.3: tabel `trial_obligations` beserta dukungan kolom sinking fund & RLS)*
4. **`supabase/sakuruma_supabase_migration_v3_1_4_wallet_visibility.sql`** — *(TAHAP 4.1: visibilitas dompet `SHARED | TRANSPARENT | PERSONAL` + RLS & RPC agregat aman)*
5. **`supabase/sakuruma_supabase_migration_v3_1_5_lifetime_syiar_and_drive_sync.sql`** — *(TAHAP 5.1–5.2 & 7.2: kuota scan Lifetime/Gratis, migrasi CHECK `reward_status` Syiar `PENDING -> REQUESTED -> PAID / REJECTED`, serta pelacakan migrasi Drive 2-langkah)*
6. **`supabase/sakuruma_supabase_migration_v3_1_6_audit_hardening.sql`** — *(Audit v3.1.6: cegah ubah `owner_user_id` & non-pemilik ubah `visibility` di `trial_wallets`, blokir peran `ANAK` ubah `trial_obligations`, selaraskan masa transisi dari tanggal terbaru antara `families.created_at` dan `lifetime_restriction_start_at`, serta pisahkan data rekening pencairan Syiar ke tabel `syiar_payout_accounts` yang hanya terbaca pemohon & Super Admin)*

---

## 3. Deploy Ulang Supabase Edge Functions

Setelah seluruh migrasi SQL `v3.1.1` s.d. `v3.1.6` selesai, deploy ulang Edge Functions berikut:

```bash
npx supabase functions deploy gemini-receipt-scan --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-proxy --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-connect --project-ref dvapvoyxlloxottpuyya
```

Pastikan secret environment berikut terpasang dengan nama yang tepat di **Dashboard Supabase -> Edge Functions -> Secrets**:
- `GEMINI_API_KEY`
- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- `GOOGLE_TOKEN_ENCRYPTION_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- *(Opsional untuk menyelaraskan tanggal mulai pembatasan masa transisi)* `LIFETIME_RESTRICTION_START_AT` (format ISO-8601, samakan dengan nilai `lifetime_restriction_start_at` di `app_runtime_settings` & `VITE_LIFETIME_RESTRICTION_START_AT`)

---

## 4. Perubahan `code.gs` (Google Apps Script)

- **Catatan jujur:** File `code.gs` berada di luar repositori ini. Tidak ada perubahan otomatis yang ditulis ke file eksternal.
- Bagi pengguna mode **Google Drive 1-Klik (`BYO_OAUTH_DRIVE`)**, seluruh aksi baru (`obligation.*`, `sinking.*`, `wallet.visibility`, `couple.memory_read`, `couple.memory_write`) sudah dijalankan langsung oleh Edge Function **`google-drive-proxy`**.
- Jika ada pengguna lama yang masih memakai mode manual **BYO Google Apps Script (`code.gs`)**, minta kami meninjau salinan `code.gs` Anda sebelum menambahkan handler paritas `obligation.*` / `sinking.*` / `couple.memory_*`.

---

## 5. Skenario Uji Manual End-to-End Sebelum Promosi Publik

1. **Keamanan Profil & Kuota (TAHAP 1.1–1.2 & 5.1):**
   - Uji coba ubah `display_name` di pengaturan berhasil, tetapi percobaan mengubah `platform_role` atau `family_role` langsung lewat REST API ditolak.
   - Uji scan struk melebihi batas harian akun Gratis (5/hari di luar masa transisi) ditolak oleh Edge Function `gemini-receipt-scan` dengan pesan ramah.
2. **Angka Jujur & Uang Aman (TAHAP 2.1–2.4 & 6.2):**
   - Tambahkan 1 Tagihan belum lunas di Anggaran -> cek **Uang Aman Hari Ini** di Dasbor langsung berkurang sebesar tagihan tersebut.
   - Catat 1 Pemasukan -> pastikan lembar lembut **Sisihkan Berkah** (zakat/sedekah/bakti orang tua) muncul opsional dengan acuan nisab yang jelas.
3. **Alur Mobile 360px & Antrean Offline (TAHAP 3.1–3.4 & 8A.2):**
   - Buka di ponsel / DevTools lebar `360px`: cek tidak ada scroll horizontal, bottom nav terbaca rapi, sheet "Lainnya" bisa di-scroll penuh, dan mode gelap & terang sama-sama nyaman dibaca.
   - Matikan internet (mode Offline), catat transaksi lewat Numpad / kalkulator inline (`18500+12000`), nyalakan internet kembali -> cek antrean otomatis terkirim tanpa duplikat (`idempotencyKey`).
   - Ketuk saldo utama -> seluruh nominal langsung tersamarkan (`Rp ••••••`).
4. **Privasi Dompet & Mode Anak (TAHAP 4.1–4.3):**
   - Buat 1 dompet `PERSONAL` (Suami) dan login akun Istri -> pastikan transaksi/draf dompet `PERSONAL` tidak terbaca Istri (hanya total alokasi bila relevan).
   - Aktifkan Kunci PIN dan pastikan catatan batas jujur (kunci dalam aplikasi / pemilik Drive tetap bisa buka Sheet) tampil jelas.
5. **Fase Single -> Menikah, Money Date & Alokasi Gaji (TAHAP 10.1–10.4):**
   - Pilih fase **Individu / Mandiri**: pastikan menu `Berdua` & `Keluarga` terlipat di sidebar & menu `Lainnya`, serta 4 misi Mandiri tampil di Dasbor.
   - Ubah fase dari `SINGLE` ke `NEWLYWED`: pastikan dialog transisi muncul dan menandai dompet lama tetap `PERSONAL` tanpa menghapus riwayat lama.
   - Jalankan **Money Date (4 Langkah)** sampai unggah 1 foto dan cek tersimpan rapi di Galeri Berdua (serta Drive bila mode Sheets aktif).
   - Buka **Alokasi Gaji (1 Layar)**, atur 5 pos, tekan **Terapkan ke Bulan Ini** -> cek 3 pos kewajiban langsung masuk daftar Kewajiban & memengaruhi Uang Aman.
6. **Aksesibilitas & Ketenangan Visual (TAHAP 9.1–9.3):**
   - Cek nominal memakai `tabular-nums` dengan `"Rp"` lebih redup, peringatan ketat bernuansa amber/terakota dengan bahasa lembut, dan aktifkan `prefers-reduced-motion: reduce` -> pastikan confetti tidak muncul.
