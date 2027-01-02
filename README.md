# JB & Reseller Pro PWA — Full 75 Fitur

Paket full-stack siap upload ke **GitHub -> Vercel -> Supabase**.

## Struktur File
- `api/index.js` — Serverless API Vercel (Produk, JB Kalkulator, Create Payment Midtrans/Gateway, Webhook SHA-512, Track Order)
- `public/index.html` — UI PWA lengkap (Katalog, JB Kalkulator, Keranjang & Checkout Gateway, Lacak Order, Panel Reseller, 75 Fitur)
- `public/styles.css` — Tema Dark Glassmorphism + efek neon glow (mudah disesuaikan lewat `--primary` dan `--primary-2` di `:root`)
- `public/app.js` — Logika interaktif penuh + integrasi API & fallback localStorage
- `public/manifest.json` & `public/sw.js` — Konfigurasi PWA & offline cache
- `supabase_update.sql` — Skrip migrasi database Supabase
- `vercel.json`, `package.json`, `.env.example`

## Cara Deploy (Singkat)
1. Ekstrak ZIP ini, lalu upload semua isi foldernya ke repository **GitHub** Anda.
2. Buka **Supabase -> SQL Editor**, paste isi `supabase_update.sql`, lalu klik **Run**.
3. Buka **Vercel -> Project Settings -> Environment Variables**, isi sesuai `.env.example`:
   - `SUPABASE_URL`
   - `SUPABASE_KEY`
   - `PAYMENT_GATEWAY` (`midtrans`)
   - `PAYMENT_SERVER_KEY`
   - `PAYMENT_IS_PRODUCTION` (`false` untuk sandbox, `true` untuk live)
4. Deploy/Redeploy di Vercel. Selesai!
