# VO Router

Generate VO bahasa Indonesia/Inggris memakai API key Anda sendiri di Google Cloud TTS, Cartesia, dan ElevenLabs.
Kuota dihitung sebelum generate; bila kurang, pindah otomatis ke suara pasangan di platform berikutnya.

## Menjalankan

Butuh Node 22, Postgres (Supabase bisa), dan **ffmpeg** di server.

```bash
cp .env.example .env.local   # isi DATABASE_URL dan ENCRYPTION_KEY (openssl rand -base64 32)
npm install
npm run build
npm start
```

Tabel dibuat otomatis saat pertama dipakai.

- `ENCRYPTION_KEY` jangan diganti atau hilang: API key pengguna tidak bisa dibuka tanpanya.
- Di produksi cookie login hanya terkirim lewat HTTPS (atau `localhost`).
- Siapa pun yang bisa membuka alamatnya bisa mendaftar, kecuali `ALLOW_REGISTRATION=false`.

## Deploy online (Render + Neon)

1. Buat project di neon.com, salin connection string-nya (`...?sslmode=require`).
2. Buat kunci sekali dan simpan: `openssl rand -base64 32`.
3. Di Render: **New → Web Service**, pilih repo ini, Language **Docker**, paket Free.
4. Isi environment variable `DATABASE_URL` dan `ENCRYPTION_KEY`, lalu deploy.
5. Buka alamatnya, daftar akun Anda, lalu tambahkan `ALLOW_REGISTRATION=false` supaya pendaftaran tertutup.

Bisa juga dijalankan di VPS:

```bash
docker build -t vo-router .
docker run -p 3000:3000 --env-file .env.local vo-router
```

Login hanya jalan lewat HTTPS (atau `localhost`), jadi di VPS pasang reverse proxy dengan HTTPS.

## Mendapatkan API key

| Platform | Langkah | Komersial (paket gratis) |
|---|---|---|
| Google | Cloud Console: aktifkan billing dan Cloud Text-to-Speech API, buat API key terbatas, pasang budget alert | cek syarat Google |
| Cartesia | play.cartesia.ai, menu API Keys | tidak |
| ElevenLabs | elevenlabs.io, API key dengan izin Text to Speech, Voices, User (baca) | tidak |

## API

```bash
curl http://localhost:3000/v1/audio/speech \
  -H "Authorization: Bearer $VO_TOKEN" \
  -d '{"voice":"Narator","input":"Halo dunia"}' -o vo.mp3
```

Field opsional `commercial` harus boolean (`true`/`false`); bila tidak dikirim dianggap `false`.

## Catatan kuota

- Kuota dicatat per pengguna. Dua pengguna (atau dua akun) yang memakai project Google yang sama dihitung terpisah, sehingga gabungannya bisa melewati jatah gratis. Pakai satu key per project dan pasang budget alert.
- Kuota Google mengikuti bulan kalender waktu Pasifik.

## Tes

```bash
npm test                              # tanpa memanggil platform mana pun
npm run build && E2E=1 npx vitest run # termasuk tes browser
```

## Belum diuji dengan key asli

- Ketiga konektor hanya diuji dengan balasan tiruan.
- Angka kuota bawaan (Cartesia 20.000, ElevenLabs 10.000, Google per jenis suara) harus dicocokkan dengan halaman resmi.
- Asumsi 1 kredit Cartesia = 1 karakter.
- Paket gratis ElevenLabs mungkin menolak permintaan dari IP server atau suara library lewat API.
