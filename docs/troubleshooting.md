# Troubleshooting Writer

## Plugin terdaftar tapi tool writer_* tidak muncul

Itu perilaku default sejak v0.1.1: plugin **nonaktif secara default**
dan hanya mendaftarkan tool bila config-nya menyatakan
`"options": { "enabled": true }` — di config global atau di
`opencode.json` proyek artikelmu. Paketnya tetap muncul di
`opencode plugin list`, hanya tool-nya yang tidak terdaftar. Setelah
menambah/mengubah opsi itu, lakukan `/reload` atau buka sesi baru.

## Plugin tidak muncul

**Gejala:** `opencode plugin list` tidak menampilkan `writer`, atau tool
`writer_*` tidak ada di sesi.

1. Path di config salah (harus absolut, JSON tidak mengenal `~`), atau
   folder clone tidak berisi `package.json` + `src/index.ts`.
2. Plugin baru dimuat setelah `/reload` atau sesi baru.
3. Folder yang sama terdaftar dua kali (config + direktori plugins).
4. Cek log: `~/.local/share/opencode/log/opencode.log`, cari
   `loading plugin` dan nama `writer` di sekitar waktu error.

## writer_fact_check: "belum ada sumber"

Bank riset kosong: belum pernah memanggil `writer_research` pada proyek
ini, atau file `.writer/research.json`-nya dibaca dari root proyek yang
berbeda. Panggil `writer_research` dulu, atau sertakan `sources`
langsung pada panggilan `writer_fact_check`.

## writer_brief menolak tesis

Tesis minimal ~5 kata / 20 karakter, dan sebaiknya berupa klaim.
"Topik: AI" atau "Cerita tentang bot" akan ditolak — ubah menjadi
pernyataan yang bisa diperdebatkan, mis. "Bot di Termux lebih berguna
untuk belajar daripada VPS murah karena latensi debug-nya nol".

## Skor klise/kekonkretan terasa tidak adil

Keduanya heuristik pola, bukan editor manusia:

- Frasa klise bisa sah di konteks tertentu (pengulangan judul,
  istilah teknis). Nilai dari `phrase`-nya per baris, bukan skornya.
- Kalimat abstrak yang memang jembatan argumen bisa tertandai
  `abstract_claim` — beri penanda konkret (angka/nama/sitasi) atau
  pendekkan kalimatnya di bawah 8 kata.
- Pemecahan kalimat salah baca pada singkatan/desimal yang tidak
  biasa; bila skor terasa aneh, periksa jumlah kalimatnya lewat
  `writer_voice` mode teks (statistiknya ditampilkan).

## writer_voice: profil tidak pernah cocok

- Umumnya draft memang ritmenya beda — itu gunanya deviasi.
- Sampel yang terlalu pendek (1 paragraf) menghasilkan profil lemah;
  pakai 2–3 contoh dengan panjang wajar.
- Mode teks tanpa `samples` membaca profil dari `.writer/voice.json`
  proyek yang sama; ganti profil dengan memanggil mode `samples` lagi.

## File .writer/ ikut ter-commit / ingin dibagikan

Folder `.writer/` adalah bank kerja proyekmu (termasuk kutipan riset).
Tambahkan `.writer/` ke `.gitignore` proyek artikel bila hanya bahan
kerja; commit folder itu secara sadar bila bank risetnya memang mau
dibagikan sebagai lampiran arsip artikel.

## Terpisah dari builder: tool writer tidak muncul di sesi coding

Itu perilaku yang dimaksud: daftarkan/muat plugin `writer` hanya pada
config atau proyek menulis. Di sesi coding cukup plugin `builder`
(lihat repo `MinatoAka/builder`) — dipertukarkan lewat config global,
config proyek, atau entri `"-writer"`/`"-builder"` untuk mematikan
salah satunya di satu proyek saja.
