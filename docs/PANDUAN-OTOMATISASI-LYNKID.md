# Panduan Lengkap Otomatisasi Pembelian Lynk.id → Akses Berbayar Sakuruma (by Email)

Dengan integrasi Webhook **Lynk.id** + Supabase Edge Function `lynk-webhook`, pembeli yang menyelesaikan pembayaran Produk Digital **Sakuruma Serumah Lifetime** di Lynk.id akan **langsung mendapatkan akses berbayar secara otomatis berdasarkan email pembelian** — baik yang sudah memiliki akun maupun yang baru mendaftar setelah membeli.

## 1. Alur Kerja Otomatis (End-to-End)

1. Pembeli melakukan checkout produk Sakuruma di **Lynk.id** (langsung atau melalui tautan **Affiliate Lynk.id** milik pengguna lain) dan mengisi alamat email mereka.
2. Setelah pembayaran terkonfirmasi (`payment.received`), Lynk.id otomatis mengirim HTTP POST ke endpoint:
   `https://dvapvoyxlloxottpuyya.supabase.co/functions/v1/lynk-webhook`
3. `lynk-webhook` memverifikasi signature SHA-256 (`X-Lynk-Signature`) menggunakan secret `LYNK_WEBHOOK_SECRET`.
4. **Skenario A — Email sudah terdaftar & punya ruang keluarga di Sakuruma:**
   RPC `activate_lifetime_license_by_email` mencari `family_id` di tabel `public.profiles`, lalu langsung memperbarui `public.families` (`license_tier = 'LIFETIME_SERUMAH'`, `license_activated_at = now()`). Pembeli cukup refresh aplikasi untuk langsung membuka fitur berbayar (Google Drive Otomatis 1-Klik, Catat Suara Gemini AI, 30× Scan Struk AI/hari, dan Cetak Laporan A4).
5. **Skenario B — Pembeli belum mendaftar di Sakuruma:**
   Data pembelian disimpan aman di tabel `public.pending_email_licenses` (`status = 'PENDING'`). Begitu pembeli mendaftar dan membuat/bergabung ke ruang keluarga di `https://sakuruma.pages.dev` memakai email yang sama, trigger SQL `after_profile_claim_lynk_license` pada `public.profiles` langsung mengaktifkan akses berbayar secara otomatis tanpa perlu memasukkan kode lisensi manual.

## 2. Langkah 1 — Jalankan Migrasi SQL di Supabase

1. Buka **Supabase Dashboard** → pilih project `dvapvoyxlloxottpuyya` → masuk ke menu **SQL Editor**.
2. Salin seluruh isi file `supabase/migrations/20261227_lynk_auto_license.sql` (yang sudah memakai tabel kanonik `public.profiles` dan kolom `families.license_activated_at`), lalu klik **Run**.

```sql
-- Ringkasan verifikasi setelah Run:
-- 1. Tabel public.pending_email_licenses terbentuk + RLS aktif
-- 2. RPC public.activate_lifetime_license_by_email(...) terbentuk
-- 3. Trigger after_profile_claim_lynk_license pada public.profiles terbentuk
```

## 3. Langkah 2 — Ambil Merchant Key / Webhook Secret di Lynk.id

1. Masuk ke Dashboard **Lynk.id** → menu **Settings / Integrations → Webhook**.
2. Salin **Merchant Key / Secret Key** yang tersedia. Nilai ini akan dipasang sebagai `LYNK_WEBHOOK_SECRET` di Supabase.

## 4. Langkah 3 — Pasang Secret & Deploy Edge Function

Anda dapat memilih **Jalur A (Termux di Huawei MatePad — Direkomendasikan, Teruji di Supabase CLI v3.8.0)**, **Jalur B (Alternatif Kilat Termux tanpa Ubuntu / via `curl` & Dashboard)**, atau **Jalur C (Windows PowerShell)**.

### Jalur A: Lengkap via Termux di Huawei MatePad (`proot-distro` Ubuntu ARM64)

> **Catatan Teknis Penting (Android ARM64 / HarmonyOS):**
> Menjalankan biner `supabase` langsung di shell Termux bawaan akan gagal dengan galat `unexpected e_type: 2` karena kernel Android/HarmonyOS mewajibkan biner PIE (`ET_DYN`), sedangkan biner resmi Linux ARM64 Supabase CLI berformat `ET_EXEC`. Solusi paling stabil di Huawei MatePad adalah menjalankannya di dalam **Ubuntu ARM64 via `proot-distro`** di dalam Termux, lalu menambahkan flag **`--use-api`** saat deploy agar tidak membutuhkan Docker daemon.

#### A1. Instal Termux Versi Resmi (Bukan AppGallery / Play Store)
1. Unduh & instal **Termux** dari **F-Droid** atau **GitHub Releases (`termux/termux-app`)** (pilih APK `arm64-v8a` atau `universal`). Versi di toko aplikasi sudah tidak diperbarui dan akan gagal saat `pkg update`.
2. Buka Termux, lalu beri izin akses penyimpanan internal MatePad agar bisa membaca folder `Download`:
   ```bash
   termux-setup-storage
   ```
   *(Ketuk **Izinkan / Allow** saat muncul permintaan izin penyimpanan.)*

#### A2. Pasang `proot-distro` & Ubuntu ARM64
Jalankan perintah berikut di Termux:
```bash
pkg update && pkg upgrade -y
pkg install -y proot-distro git curl unzip
proot-distro install ubuntu
```
*(Tunggu unduhan rootfs Ubuntu ~50 MB hingga selesai.)*

#### A3. Masuk ke Ubuntu dengan Bind Storage MatePad
Agar folder `Download` Huawei MatePad bisa langsung diakses dari dalam Ubuntu, masuk dengan opsi `--bind /sdcard:/sdcard`:
```bash
proot-distro login ubuntu --shared-tmp --bind /sdcard:/sdcard
```
Prompt akan berubah menjadi `root@localhost:~#`.

#### A4. Instal Supabase CLI ARM64 di dalam Ubuntu
Di dalam Ubuntu (`root@localhost:~#`), jalankan:
```bash
apt update && apt install -y curl git unzip ca-certificates
```
Unduh & pasang paket `.deb` resmi **Supabase CLI ARM64** terbaru dari GitHub Releases:
```bash
SUPABASE_VER=$(curl -s https://api.github.com/repos/supabase/cli/releases/latest | grep -oP '"tag_name":\s*"v\K[^"]+')
curl -fsSL "https://github.com/supabase/cli/releases/download/v${SUPABASE_VER}/supabase_${SUPABASE_VER}_linux_arm64.deb" -o /tmp/supabase.deb
dpkg -i /tmp/supabase.deb
supabase --version
```
Jika muncul nomor versi (misalnya **`3.8.0`**), berarti instalasi Supabase CLI v3 di Huawei MatePad sudah **100% berhasil**.

#### A5. Login Supabase CLI v3.8.0 via Personal Access Token (Tanpa Browser Callback)
Di tablet Huawei, login berbasis Personal Access Token (`sbp_...`) jauh lebih cepat dan tidak pernah macet di callback browser:

1. Buka browser di MatePad → masuk ke **[https://supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)**.
2. Klik **Generate new token**, beri nama `Termux-MatePad`, lalu salin token yang diawali `sbp_...`.
3. Kembali ke Termux (di dalam Ubuntu `root@localhost:~#`), jalankan perintah berikut (ganti `sbp_...` dengan token asli Anda):
   ```bash
   export SUPABASE_ACCESS_TOKEN="sbp_TEMPEL_TOKEN_ANDA_DI_SINI"
   ```
4. **(Opsional tapi disarankan)** Simpan token agar otomatis aktif setiap kali Anda masuk ke Ubuntu Termux di kemudian hari:
   ```bash
   echo 'export SUPABASE_ACCESS_TOKEN="sbp_TEMPEL_TOKEN_ANDA_DI_SINI"' >> ~/.bashrc
   ```
   *(Atau jalankan `supabase login --token "$SUPABASE_ACCESS_TOKEN"` jika ingin menyimpannya di kredensial CLI.)*
5. **Verifikasi login berhasil sebelum lanjut ke A6:**
   ```bash
   supabase projects list
   ```
   Pastikan project Sakuruma (`dvapvoyxlloxottpuyya`) muncul di daftar. Jika muncul, Anda resmi terhubung ke akun Supabase!

#### A6. Siapkan & Masuk ke Folder Proyek Sakuruma
Pilih salah satu cara di bawah sesuai lokasi kode Sakuruma Anda:

- **Cara 1 — Ekstrak ZIP langsung ke home Ubuntu (Paling Stabil & Cepat, bebas kendala izin `/sdcard`):**
  ```bash
  ls -la /sdcard/Download | grep -i sakuruma
  mkdir -p ~/sakuruma
  unzip -o /sdcard/Download/Sakuruma-SOWAN-v3.1.14-complete.zip -d ~/sakuruma
  cd ~/sakuruma/Sakuruma-SOWAN
  ls supabase/functions
  ```
- **Cara 2 — Jika sudah diekstrak manual di folder `Download`:**
  ```bash
  cd /sdcard/Download/Sakuruma-SOWAN
  ls supabase/functions
  ```
- **Cara 3 — Jika repo Anda sudah ada di GitHub:**
  ```bash
  git clone https://github.com/USERNAME_ANDA/NAMA_REPO_SAKURUMA.git ~/sakuruma
  cd ~/sakuruma
  ls supabase/functions
  ```

Pastikan perintah `ls supabase/functions` menampilkan keempat folder berikut:
`gemini-receipt-scan`, `google-drive-connect`, `google-drive-proxy`, dan `lynk-webhook`.

#### A7. Pasang Secret & Deploy Semua Edge Function (Wajib `--use-api` untuk Termux / CLI v3.8.0)
Karena Termux tidak menjalankan Docker daemon, **selalu sertakan flag `--use-api`** agar bundling & deploy dilakukan langsung melalui API cloud Supabase:

```bash
# 1. Pasang Merchant Key Lynk.id sebagai secret LYNK_WEBHOOK_SECRET
supabase secrets set LYNK_WEBHOOK_SECRET="TEMPEL_MERCHANT_KEY_LYNKID_DI_SINI" --project-ref dvapvoyxlloxottpuyya

# 2. Verifikasi daftar secret (hanya menampilkan nama & digest, bukan isi mentah)
supabase secrets list --project-ref dvapvoyxlloxottpuyya

# 3. Deploy Edge Function lynk-webhook + fungsi lain dengan CORS AI Studio terbaru (tanpa Docker)
supabase functions deploy lynk-webhook --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
supabase functions deploy google-drive-proxy --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
supabase functions deploy google-drive-connect --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
supabase functions deploy gemini-receipt-scan --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
```

Jika muncul pesan `Deployed Functions on project dvapvoyxlloxottpuyya: ...`, seluruh Edge Function Anda sudah live di server produksi Supabase!

> **Tips Hemat Waktu Berikutnya:**
> Setiap kali nanti ingin deploy ulang dari Huawei MatePad, Anda tidak perlu mengulang instalasi. Cukup buka Termux → ketik `proot-distro login ubuntu --shared-tmp --bind /sdcard:/sdcard` → `cd ~/sakuruma/Sakuruma-SOWAN` → langsung jalankan `supabase functions deploy ... --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya`.

### Jalur B: Alternatif Kilat di Termux (Tanpa `proot-distro`, via `curl` Management API)

Jika Anda hanya ingin memasang secret atau mematikan *Verify JWT* secara cepat langsung dari Termux bawaan tanpa masuk ke Ubuntu:

```bash
export SUPABASE_ACCESS_TOKEN="sbp_TEMPEL_TOKEN_ANDA_DI_SINI"

# 1. Pasang LYNK_WEBHOOK_SECRET via Supabase Management API
curl -s -X POST "https://api.supabase.com/v1/projects/dvapvoyxlloxottpuyya/secrets" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '[{"name":"LYNK_WEBHOOK_SECRET","value":"TEMPEL_MERCHANT_KEY_LYNKID_DI_SINI"}]'

# 2. Pastikan verify_jwt = false untuk lynk-webhook (wajib agar Lynk.id tidak ditolak 401)
curl -s -X PATCH "https://api.supabase.com/v1/projects/dvapvoyxlloxottpuyya/functions/lynk-webhook" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"verify_jwt": false}'
```
Untuk menyalin kode Edge Function tanpa CLI, buka **Supabase Dashboard → Edge Functions → Create / Edit Function** di browser MatePad, tempel isi `supabase/functions/lynk-webhook/index.ts`, lalu klik **Deploy** dan matikan toggle **Verify JWT** di tab **Settings** function tersebut.

### Jalur C: Windows PowerShell / Laptop

Jika sewaktu-waktu mengerjakan dari laptop Windows di folder root proyek Sakuruma:
```powershell
npx supabase secrets set LYNK_WEBHOOK_SECRET="TEMPEL_MERCHANT_KEY_LYNKID_DI_SINI" --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy lynk-webhook --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-proxy --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy google-drive-connect --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
npx supabase functions deploy gemini-receipt-scan --no-verify-jwt --use-api --project-ref dvapvoyxlloxottpuyya
```

## 5. Langkah 4 — Daftarkan Endpoint Webhook di Lynk.id

1. Kembali ke **Lynk.id Dashboard → Integrations / Webhook Settings**.
2. Masukkan Webhook URL:
   `https://dvapvoyxlloxottpuyya.supabase.co/functions/v1/lynk-webhook`
3. Centang event **`payment.received`** lalu simpan.
4. Klik **Send Test Webhook** dan cek log di **Supabase Dashboard → Edge Functions → `lynk-webhook` → Logs** untuk memastikan status respons `200 OK`.

## 6. Langkah 5 — Aktifkan Program Affiliate Lynk.id

1. Buka menu **My Lynk → Edit Produk Sakuruma Lifetime**.
2. Aktifkan toggle **Affiliate Program**, atur persentase komisi (misalnya `20%`–`30%`), lalu simpan.
3. Pada pesan pasca-pembelian (*Thank You Note / Digital Delivery*) di Lynk.id, cantumkan instruksi singkat:
   > *"Terima kasih! Akses Sakuruma Berbayar otomatis aktif untuk email pembelian Anda. Silakan masuk atau daftar di https://sakuruma.pages.dev menggunakan email yang sama."*

## 7. Troubleshooting Cepat

- **Error Docker / `An error occurred in Effect.tryPromise` saat `functions deploy` di Termux:** Pastikan flag **`--use-api`** selalu ditambahkan pada perintah `supabase functions deploy`.
- **Error `401 Unauthorized` saat Test Webhook dari Lynk.id:** Pastikan fungsi `lynk-webhook` di-deploy dengan `--no-verify-jwt` (atau matikan toggle **Verify JWT** di Dashboard Supabase), karena Lynk.id mengirim `X-Lynk-Signature`, bukan Bearer JWT Supabase.
- **Error `Invalid signature` (`401`):** Periksa kembali nilai `LYNK_WEBHOOK_SECRET` — pastikan sama persis dengan **Merchant Key** di Dashboard Lynk.id tanpa spasi di awal/akhir.
- **Pembeli sudah bayar tapi status masih Gratis:** Cek tabel `public.pending_email_licenses` di Supabase Table Editor. Jika `status = 'PENDING'`, artinya pembeli menggunakan email berbeda saat mendaftar di Sakuruma atau belum membuat ruang keluarga (`profiles.family_id` masih kosong). Anda bisa mengaktifkannya manual kapan saja lewat SQL Editor:
  ```sql
  SELECT public.activate_lifetime_license_by_email('email-akun-sakuruma@contoh.com', 'LIFETIME_SERUMAH', null);
  ```
