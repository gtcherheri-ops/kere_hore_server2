# Kere Hore App Store — Server Aktivasi & Repository APK

Paket backend Node.js + Express untuk menjalankan **Server Aktivasi**, **Generate Kode Lisensi**, **Upload file `.apk` asli**, dan **API Cek Update** otomatis untuk Kere Hore App Store.

## Cara Menjalankan (PC / VPS / Termux)

1. Pastikan Node.js (v18+) sudah terpasang.
2. Masuk ke folder ini lalu install dependensi:
   ```bash
   npm install
   ```
3. Jalankan server:
   ```bash
   ADMIN_TOKEN=ganti_password_rahasia_anda npm start
   ```
4. Buka di browser: `http://localhost:3000`

## Daftar Endpoint API

- `POST /api/activate` — Kirim `{ deviceId, label, licenseKey? }` untuk minta aktivasi atau redeem kode.
- `GET /api/devices/:id/status` — Cek status aktivasi perangkat.
- `GET /api/apks` — Ambil daftar APK & notifikasi terbaru.
- `POST /api/updates/check` — Kirim `{ installed: { "com.kerehore.app": 1 } }` untuk mendeteksi update APK.
- `GET /api/admin/devices` *(header `x-admin-token`)* — Lihat semua perangkat & kode lisensi.
- `POST /api/admin/devices/:id/toggle` *(header `x-admin-token`)* — Ubah status ke `active`, `pending`, atau `blocked`.
- `POST /api/admin/licenses` *(header `x-admin-token`)* — Generate kode lisensi baru.
- `POST /api/apks/upload` *(header `x-admin-token`, form-data field `apk`)* — Upload file `.apk` baru atau rilis pembaruan versi.

File `.apk` yang diunggah tersimpan otomatis di folder `uploads/` dan database tersimpan di `data/db.json`.
