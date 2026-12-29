# Pantok 3.0

Upgrade dari salinan lokal `pantok-build`. Folder asli dan ZIP lama tidak diubah.

## Jalankan

Node.js 22.12+ dan npm diperlukan. Di Termux, ekstrak proyek ke home (`~/pantok`), bukan menjalankan dependensi langsung dari penyimpanan bersama Android.

```sh
cd ~/pantok
npm ci
npm run build
PORT=3210 npm start
```

Buka http://127.0.0.1:3210. Build web dan server juga disertakan dalam ZIP; `npm ci` tetap diperlukan sebelum menjalankan server di instalasi baru.

Untuk mematikan pekerjaan pengumpulan berkala:

```sh
PANTOK_BACKGROUND=0 PORT=3210 npm start
```

Ini mematikan scheduler dan pemanasan saat startup, bukan semua permintaan konten eksternal yang dipicu pengguna. Preview yang disiapkan menggunakan pengaturan ini.

## Perubahan

- Navigasi desktop dengan sidebar, konteks feed, serta navigasi bawah untuk mobile.
- Desain graphite dan rose dengan ukuran teks, jarak, fokus keyboard, target sentuh, dan layout responsif baru.
- Discover dengan kartu berjudul, fallback gambar, riwayat pencarian, pembatalan request lama, dan retry.
- Koleksi: video tersimpan/disukai, riwayat tontonan lokal, pencarian, pengurutan, hapus simpan, dan ekspor JSON. Ekspor bukan format impor; fitur impor belum tersedia.
- Metadata video tersimpan dipertahankan di sesi server. Gagal menyimpan tidak lagi ditampilkan sebagai sukses. Like dan riwayat tontonan disimpan di browser.
- Arsip: pembatalan filter lama, deduplikasi, pagination yang baru maju setelah berhasil, dan tombol muat tambahan.
- Drama: hasil pencarian pertama tetap tampil, respons lama dibatalkan, serta error/retry yang terlihat.
- Dialog: fokus keyboard, Escape, dan pengembalian fokus. Player feed memiliki kontrol putar/jeda dan seek keyboard; media dijeda saat aplikasi tersembunyi atau dialog terbuka.
- Animasi masuk, interaksi tombol, sheet, serta preferensi mengurangi animasi.
- API: timeout, pembaruan token sesi terkoordinasi, parsing cookie aman, validasi data simpan, dan penulisan sesi atomik dengan pelaporan kegagalan.
- CSP aktif, CORS berdasarkan daftar origin, trust proxy opt-in, dan JSON untuk API yang tidak ditemukan.
- Build portabel tanpa binary esbuild di path pribadi, CSS/JS berversi, dan service worker untuk cache shell. API, token, dan media tidak dicache oleh service worker. Offline tetap memerlukan koneksi untuk memuat data sesi/API.
- Pembaruan axios, node-cron, esbuild dan lockfile npm.

## Konfigurasi

`.env` opsional dibaca oleh `npm start` dan `npm run dev`.

| Variabel | Default / fungsi |
|---|---|
| `PORT` | `3000` |
| `PANTOK_BACKGROUND` | `0` untuk menonaktifkan scheduler/pemanasan saat startup |
| `PANTOK_DATA_DIR` | `./data`; lokasi cache dan sesi |
| `PANTOK_ORIGINS` | Daftar origin CORS dipisahkan koma; kosong tidak membuka CORS lintas origin |
| `PANTOK_TRUST_PROXY` | `0`; isi jumlah hop hanya untuk proxy yang dikendalikan |
| `PANTOK_FEED_SOURCE` | `auto`, `embed`, atau `scraper` |
| `NODE_ENV` | `production` menambahkan Secure pada cookie; gunakan HTTPS untuk akses nonlokal |

Secret dan admin key dibuat otomatis saat server pertama dijalankan. Jangan membagikan `data/.secret`, `data/.admin`, `.env`, atau sesi pengguna.

## Pemeriksaan

```sh
npm run typecheck
npm test
npm run build
PANTOK_CDP_URL=http://127.0.0.1:9334 node tests/browser.cjs
```

Pengujian browser memerlukan Chromium yang berjalan dengan CDP dan server pada port 3210, menggunakan fixture metadata tanpa mengambil media eksternal. Pengujian backend memeriksa sesi, simpan/hapus metadata, reset riwayat, validasi input, penulisan gagal, CSP, dan respons API.

## Batas verifikasi

Ketersediaan konten, streaming, komentar, dan pengunduh dari layanan eksternal tidak dijamin dan belum diverifikasi ujung-ke-ujung. Tidak ada klaim hasil pengukuran Core Web Vitals atau kepatuhan WCAG menyeluruh. Audit npm masih melaporkan advisory pada dependensi parser HTML transitif milik Cheerio; lihat `artifacts/dependency-audit.json`. Tidak dilakukan downgrade/override mayor parser secara paksa karena berisiko merusak scraper.
