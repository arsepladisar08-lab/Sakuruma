# VERIFY.md — Sakuruma v2.0.0 (Fase 1 + Fase 2 + Fase 3)

## Ringkasan Migrasi v1 → v2 (`gasly-migrate`)
- **Schema Version:** `2.0.0` (migrasi idempoten via `migrateSchemaV2()` di `setup.gs`, lengkap dengan backup tab `GOALS_bak_v1_<timestamp>` dan `LockService`).
- **Sheet Baru:** `CHECKINS` (Fase 2), `ROULETTE_ROUNDS` (Fase 3), `MILESTONES` (Fase 3).
- **Kolom Baru (Non-Breaking):** `GOALS.target_date_hint` (opsional, di-append di ujung kanan).
- **Wire Parity (`U-13` Zero Drift):** 32 action tersinkronisasi 1:1 antara `GASLY_CONTRACT.json`, `code.gs`, `src/types/contract.ts`, dan `src/lib/gasClient.ts`.

## 4 Blok Bukti Wajib

### 1. `NON_WEBSOCKET`
- Seluruh komunikasi frontend ↔ backend menggunakan HTTP `POST` (`Content-Type: text/plain;charset=utf-8`) ke satu URL Google Apps Script Web App (`.../exec`) melalui `src/lib/gasClient.ts`.
- Fitur kolaboratif Fase 2 (*Weekly Money Check-In Cards*) dan Fase 3 (*Date-Night Budget Roulette*) berjalan 100% asinkron berbasis penyimpanan Google Sheets tanpa WebSocket dan tanpa polling agresif.

### 2. `RECOVERY_U08`
- Seluruh mutasi kritikal (`tx.create`, `tx.archive`, `checkin.create`, `roulette.spin`) mengirimkan `idempotencyKey` unik dari klien (`newIdempotencyKey()`).
- Jika terjadi `ERR_LOCK_TIMEOUT` atau putus jaringan di tengah request, tombol ulang mengirim `idempotencyKey` yang sama sehingga `CacheService` / `AUDIT_LOG` mengembalikan `IDEMPOTENT_REPLAY` tanpa duplikasi baris maupun saldo ganda.

### 3. `DOGET_NO_AUTH`
- `doGet(e)` di `code.gs` secara eksplisit menolak permintaan yang membawa parameter `token`, `auth`, `pin`, atau `passphrase` dengan kode `FORBIDDEN`, dan hanya melayani health-check publik tanpa autentikasi.

### 4. `LUCIDE_ONLY`
- Seluruh ikon antarmuka (termasuk tab baru **Ruang Berdua**, kartu Check-In Mingguan, Date-Night Roulette, dan lencana **Savings Milestone Quest** di `GoalsPage.tsx`) menggunakan ikon `lucide-react` murni tanpa emoji UI atau aset SVG eksternal rusak.

## Bukti Kepatuhan Kontrak Fase 3
- **Nol `Math.random()`:** Undian *Date-Night Budget Roulette* (`handleRouletteSpin_` di `code.gs`) menggunakan `Utilities.getUuid()` + SHA-256 deterministik (`deterministicIndexFromUuid_`) dan disimpan ke sheet `ROULETTE_ROUNDS`.
- **Disclaimer Proyeksi Tanggal (`U-03` & `U-12`):** Field `target_date_hint` pada `GoalsPage.tsx` dan `milestone.list` selalu menampilkan label eksplisit **"estimasi indikatif"**.

## Perintah Validasi & Aturan Deployment Berkelanjutan
```bash
python3 tools/security_scan_utils.py && python3 tools/check_tsx_sanity.py && python3 tools/check_postcss_order.py && python3 tools/check_dead_assets.py
```
- **Apps Script Deploy:** Setelah menempelkan `setup.gs` dan `code.gs`, jalankan fungsi `migrateSchemaV2` sekali dari toolbar Apps Script, lalu pilih **Deploy > Manage deployments > Edit > New version > Deploy** agar URL `.../exec` tetap sama.
