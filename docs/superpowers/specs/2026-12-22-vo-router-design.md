# Desain: VO Router (satu pintu untuk text-to-speech gratis)

Status: menunggu persetujuan. Tanggal: 2026-12-22.

## Tujuan

Membuat VO bahasa Indonesia dan Inggris tanpa membayar langganan, dengan memakai
kuota gratis beberapa platform. Sistem menghitung kebutuhan sebelum generate, dan
pindah platform secara otomatis kalau kuota tidak cukup. Dipakai pemilik dan orang lain.

## Sasaran

- Pengguna melihat jumlah karakter, platform yang akan dipakai, dan sisa kuota sebelum generate.
- Pergantian platform otomatis, tetapi hanya ke suara pasangan yang sudah dipilih pengguna.
- Satu VO selalu memakai satu platform dan satu suara.
- Pengguna tidak tertagih tanpa sadar.

## Bukan sasaran (versi pertama)

- Kloning suara, editor SSML, pembayaran atau penjualan paket.
- Suara yang identik antar platform (tidak bisa dicapai).
- Banyak akun per platform untuk melipatgandakan kuota gratis. Satu key per platform per pengguna.

## Dianggap gagal kalau

- Muncul tagihan karena sistem melewati kuota gratis.
- VO bertanda "komersial" dibuat dengan paket non-komersial.
- Suara berganti di tengah satu VO.

## Pendekatan yang dipertimbangkan

| Pendekatan | Untung | Rugi |
|---|---|---|
| A. Key pemilik dipakai bersama | Paling mudah bagi pengguna | Kuota cepat habis, risiko tagihan dan penyalahgunaan di pemilik, bisa melanggar syarat paket gratis |
| **B. Tiap pengguna memakai key sendiri** | Kapasitas bertambah seiring pengguna, biaya pemilik kecil | Pengguna harus mendaftar sendiri ke platform |
| C. Gabungan | Mudah dicoba | Paling banyak dibangun, risiko A tetap ada |

Dipakai: **B**. Ini usulan Claude dan belum dikonfirmasi pemilik.

## Cara pakai

1. Daftar dan login.
2. Halaman **Platform**: masukkan API key, lihat panduan singkat cara mendapatkannya,
   atur batas kuota, tanggal reset, dan jenis paket (gratis non-komersial atau boleh komersial).
3. Halaman **Profil suara**: beri nama (mis. "Narator Wanita"), pilih bahasa, lalu pilih
   satu suara per platform setelah mendengar contoh. Urutan baris adalah urutan prioritas.
4. Halaman **Generate**:

```
Profil: [Narator Wanita v]     [ ] Untuk komersial
Naskah: [..........................................]
2.350 karakter  →  akan pakai: Google (sisa 940.000)
[Generate]  →  putar / unduh MP3
```

5. Halaman **Riwayat**: hasil, platform yang dipakai, karakter terpakai, dan alasan
   kalau ada platform yang dilewati.

## Aturan routing

Untuk tiap platform di profil, sesuai urutan, lewati kalau:

- key belum diisi atau ditolak,
- "Untuk komersial" dicentang tetapi paketnya non-komersial,
- sisa kuota lebih kecil daripada kebutuhan seluruh naskah.

Platform pertama yang lolos dipakai, tanpa bertanya. Hasilnya menyebutkan platform
yang dipakai dan alasan pergantian. Kalau tidak ada yang cukup, tidak ada yang
digenerate, dan sistem menunjukkan kekurangannya per platform. Naskah tidak dibagi
ke beberapa platform.

Kalau platform gagal di tengah proses, seluruh VO diulang di platform berikutnya.
Karakter yang sudah terkirim tetap dicatat terpakai.

## Hitungan kuota

- Dicatat sendiri per pengguna, per platform, per periode.
- Kalau platform menyediakan data pemakaian, angka itu dipakai untuk menyamakan catatan.
- Batas aman bawaan 90% dari kuota yang diisi pengguna.
- Kuota dipesan sebelum generate, supaya dua permintaan bersamaan tidak memakai sisa yang sama.
- Tiap konektor menghitung sendiri cara platformnya menghitung karakter atau kredit.
- Kredit sekali pakai (Deepgram) tidak di-reset.

Catatan lokal tidak tahu pemakaian di luar sistem ini. Pengguna diberi tahu hal itu,
dan untuk platform yang bisa menagih (Google) dianjurkan memasang peringatan anggaran.

## Konektor dan tahapan

| Tahap | Platform | Bahasa |
|---|---|---|
| 1 | Google Cloud TTS, Cartesia, ElevenLabs | ID, EN |
| 2 | Azure (ID, EN), Deepgram (EN saja) | |
| 3 | Gemini, Fish Audio (dukungan Indonesia belum pasti) | |

Angka kuota bawaan harus dicek ulang di halaman resmi saat konektor dibuat. Sejauh ini
hanya harga Google yang sudah dicek di halaman resmi.

Setiap konektor punya kemampuan yang sama: daftar suara, hitung biaya, generate,
dan (kalau ada) baca pemakaian. Menambah platform berarti menambah satu konektor.

## Hal teknis

- Web dengan Next.js dan Postgres/Supabase (login, data, file). Pilihan hosting terbuka.
- API key pengguna disimpan terenkripsi, hanya dipakai di server, tidak pernah dikirim
  kembali ke browser, dan tidak masuk log.
- Naskah panjang dipotong sesuai batas per request platform (di platform yang sama),
  lalu digabung.
- Keluaran MP3 dengan volume yang diseragamkan.
- File hasil disimpan 7 hari.
- API bergaya OpenAI (`/v1/audio/speech`) dengan token per pengguna, memakai aturan routing yang sama.

## Cara memastikan berjalan

- Aturan routing dan hitungan kuota diuji otomatis dengan konektor tiruan, termasuk
  permintaan bersamaan dan kegagalan di tengah proses.
- Tiap konektor diuji sekali dengan key asli.

## Diserahkan ke pembuat

Struktur tabel, tampilan, cara enkripsi, dan pustaka audio.
