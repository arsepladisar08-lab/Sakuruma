# Panduan Lengkap Otomatisasi Pembelian Lynk.id -> Akses Berbayar Sakuruma (by Email)

Dengan integrasi Webhook Lynk.id + Supabase Edge Function `lynk-webhook`, pembeli yang membayar Produk Digital **Sakuruma Serumah Lifetime** di Lynk.id akan **langsung mendapatkan akses berbayar secara otomatis berdasarkan email pembelian**—baik yang sudah punya akun maupun yang baru mendaftar setelah membeli.

## Alur Kerja Otomatis (End-to-End)

1. Pembeli melakukan checkout produk Sakuruma di **Lynk.id** (atau lewat link **Lynk.id Affiliate** dari user lain) dan mengisi email mereka.
2. Begitu pembayaran terkonfirmasi (`payment.received`), Lynk.id otomatis mengirim HTTP POST ke Supabase Edge Function `https://dvapvoyxlloxottpuyya.supabase.co/functions/v1/lynk-webhook`.
3. `lynk-webhook` memverifikasi signature SHA-256 (`X-Lynk-Signature`) memakai `LYNK_WEBHOOK_SECRET`.
4. **Skenario A (Email sudah terdaftar di Sakuruma):** RPC `activate_lifetime_license_by_email` langsung mengubah `families.license_tier = 'LIFETIME_SERUMAH'`. Pembeli cukup refresh aplikasi dan seluruh fitur berbayar (Google Drive Otomatis 1-Klik, Catat Suara AI Gemini, 30× Scan Struk AI/hari, Cetak A4) langsung terbuka.
5. **Skenario B (Pembeli belum mendaftar di Sakuruma):** Data tersimpan di tabel `pending_email_licenses` dengan status `PENDING`. Begitu pembeli mendaftar/masuk di `https://sakuruma.pages.dev` menggunakan email yang sama, trigger SQL `after_family_member_claim_lynk_license` otomatis mengaktifkan akses berbayar tanpa perlu memasukkan kode lisensi manual.

## Langkah Setup (5 Menit via Windows PowerShell & Dashboard)

### Langkah 1: Jalankan Migrasi SQL di Supabase
1. Buka **Supabase Dashboard** -> pilih project `dvapvoyxlloxottpuyya` -> masuk menu **SQL Editor**.
2. Salin seluruh isi file `supabase/migrations/20261227_lynk_auto_license.sql` lalu klik **Run**.

### Langkah 2: Ambil Merchant Key / Webhook Secret di Lynk.id
1. Masuk ke Dashboard **Lynk.id** -> menu **Settings / Integrations -> Webhook**.
2. Salin **Merchant Key / Secret Key** yang tersedia di halaman tersebut.

### Langkah 3: Pasang Secret & Deploy Edge Function via PowerShell
Jalankan perintah berikut di folder root proyek Sakuruma:

```powershell
npx supabase secrets set LYNK_WEBHOOK_SECRET="TEMPEL_MERCHANT_KEY_LYNKID_DI_SINI" --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy lynk-webhook --no-verify-jwt --project-ref dvapvoyxlloxottpuyya
```

### Langkah 4: Daftarkan Endpoint Webhook di Lynk.id
1. Kembali ke **Lynk.id -> Webhook Settings**.
2. Masukkan Webhook URL:
   `https://dvapvoyxlloxottpuyya.supabase.co/functions/v1/lynk-webhook`
3. Centang event **`payment.received`** lalu simpan dan klik **Send Test Webhook**.

### Langkah 5: Aktifkan Program Affiliate pada Produk Sakuruma di Lynk.id
1. Buka menu **My Lynk -> Edit Produk Sakuruma Lifetime**.
2. Aktifkan toggle **Affiliate Program**, atur persentase komisi (misal `20%`–`30%`), lalu simpan.
3. Pada deskripsi pasca-pembelian (*Thank You Note / Digital Delivery*) di Lynk.id, tulis pesan singkat:
   > *"Terima kasih! Akses Sakuruma Berbayar otomatis aktif untuk email pembelian Anda. Login atau daftar di https://sakuruma.pages.dev menggunakan email yang sama."*
