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

## 2. Urutan Eksekusi Migrasi SQL Supabase (Idempoten)

Semua file di folder `supabase/` bersifat **idempoten** (aman dijalankan ulang tanpa menghapus data lama). Jalankan secara berurutan dari atas ke bawah di **Supabase SQL Editor** (jika migrasi v2.3–v3.0 sudah pernah dijalankan di produksi, lanjutkan mulai dari **v3.1.1**):

1. `supabase/sakuruma_supabase_migration_v2_3_game_topics.sql` *(dasar lama)*
2. `supabase/sakuruma_supabase_migration_v2_4_push_subscriptions.sql` *(dasar lama)*
3. `supabase/sakuruma_supabase_migration_v2_7_fix_trial_rls.sql` *(dasar lama)*
4. `supabase/sakuruma_supabase_migration_v2_8_auth_invite_and_berdua.sql` *(dasar lama)*
5. `supabase/sakuruma_supabase_migration_v2_8_2_owasp_hardening.sql` *(dasar lama)*
6. `supabase/sakuruma_supabase_migration_v2_9_journey_and_lifetime.sql` *(dasar lama)*
7. `supabase/sakuruma_supabase_migration_v3_0_lifetime_referral_syiar.sql` *(dasar lama)*
8. **`supabase/sakuruma_supabase_migration_v3_1_1_profiles_families_hardening.sql`** — *(TAHAP 1.1: REVOKE/GRANT terbatas `profiles`/`families` + perbaikan permanen trigger `protect_profile_sensitive_columns`)*
9. **`supabase/sakuruma_supabase_migration_v3_1_2_quotas_hardening.sql`** — *(TAHAP 1.2: kuota scan struk harian sisi server + penguncian kuota 100 transaksi trial sisi server)*
10. **`supabase/sakuruma_supabase_migration_v3_1_3_obligations_and_sinking_funds.sql`** — *(TAHAP 2.1–2.3: tabel `trial_obligations` & `trial_sinking_funds` beserta RLS)*
11. **`supabase/sakuruma_supabase_migration_v3_1_4_wallet_visibility.sql`** — *(TAHAP 4.1: visibilitas dompet `SHARED | TRANSPARENT | PERSONAL` + RLS & RPC aman)*
12. **`supabase/sakuruma_supabase_migration_v3_1_5_lifetime_syiar_and_drive_sync.sql`** — *(TAHAP 5.1–5.2 & 7.x: kuota scan Lifetime/Gratis + masa transisi, migrasi CHECK `reward_status` Syiar `PENDING -> REQUESTED -> PAID / REJECTED`, serta RPC pengajuan & verifikasi Super Admin)*

---

## 3. Deploy Ulang Supabase Edge Functions

Setelah seluruh migrasi SQL selesai, deploy ulang Edge Functions berikut:

```bash
npx supabase functions deploy gemini-receipt-scan --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-proxy --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-connect --project-ref dvapvoyxlloxottpuyya
```

Pastikan secret environment (`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DRIVE_TOKEN_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) tetap terpasang di Dashboard Supabase -> Edge Functions -> Secrets.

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
