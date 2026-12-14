# Arsitektur Plugin Writer

## Peta modul

```
src/
  index.ts    Registrasi plugin V2, 7 tool writer_*, state root proyek
  text.ts     Analisis teks murni: kalimat, statistik ritme, klise,
              kekonkretan, dukungan fakta
  store.ts    Baca/tulis JSON bank bahan di .writer/ (atomik via rename)
test/
  writer.test.ts  Pure logic + wiring plugin (mock ctx) + bank bahan asli
```

Plugin memakai API server V2 dari `@opencode/plugin`
(`Plugin.define`, `ctx.tool.transform`, `ctx.location`). Root proyek
diambil dari `ctx.location.project.canonical`, fallback
`ctx.location.directory`, lalu `process.cwd()`.

### Penamaan tool

Tool didaftarkan dengan `editor.namespace({name: "writer", ...})` dan nama
pendek (`brief`, `research`, `outline`, `cliche_check`, …) dengan opsi
`{namespace: "writer", codemode: true}`. Nama efektifnya menjadi
`writer_brief`, `writer_research`, dst. untuk pemanggilan langsung model,
serta `tools.writer.*` di dalam Code Mode.

## Penyimpanan bahan (`.writer/`)

| File | Isi | Ditulis oleh |
|---|---|---|
| `brief.json` | `{title, audience, thesis, goal}` | `writer_brief` |
| `research.json` | daftar sumber `{id:S1…, title, url, quote, note}` | `writer_research` |
| `outline.json` | daftar bagian `{heading, points, sourceIds}` | `writer_outline` |
| `voice.json` | statistik profil suara (tanpa teks contoh) | `writer_voice` (mode samples) |

Penulisan atomik: file ditulis ke `<nama>.tmp-<pid>` lalu `rename`.
Folder `.writer/` dibuat saat penyimpanan pertama. Plugin tidak pernah
menghapus file-file ini kecuali ditimpa panggilan tool berikutnya.

## Heuristik tiap cek

Semua cek bersifat deterministik dan berbasis pola — murah, offline,
dan bisa dijelaskan alasannya per temuan. Tidak ada model/scoring ML.

- **Klise** (`analyzeCliches`): daftar pola frasa dua bahasa (ID/EN)
  per baris; kepadatan transisi terhadap panjang teks; kepadatan
  em dash per 1000 kata (hanya teks ≥100 kata); pembuka tiga kata
  pertama kalimat yang berulang ≥3 kali. Skor 100 − 5×isu (lantai 0),
  isu dibatasi 20.
- **Kekonkretan** (`analyzeConcrete`): kalimat ≥8 kata tanpa penanda
  (angka, nama diri selain kata pertama, sitasi `S#`/`[n]`, penanda
  contoh) ditandai. Superlatif tanpa angka/sitasi ditandai terpisah.
  Skor = % kalimat berpenanda. Pemecahan kalimat heuristik berdasarkan
  tanda akhir kalimat yang diikuti spasi/akhir — singkatan dan desimal
  bisa memengaruhi ketepatan hitung pada teks tertentu.
- **Fakta** (`analyzeFacts`): hanya kalimat berindikasi klaim
  (angka/persen/sebab-akibat/menurut/studi) yang dinilai. Didukung bila
  sitasi `[S#]`-nya ada di bank, atau semua angka kalimat muncul di
  kutipan sumber dan ≥2 kata konten (≥5 huruf, non-stopword) cocok.
  Ini pemeriksaan dukungan tekstual, bukan verifikasi kebenaran —
  sumbernya sendiri tetap tanggung jawab penulis.
- **Suara** (`textStats` + profil): rata-rata kata per kalimat/paragraf
  dan kata khas (frekuensi, stopword dibuang). Deviasi dibandingkan
  terhadap profil tersimpan dengan ambang 40%/60%.

## Keputusan desain

- **Bahan di disk, ringkasan di konteks.** Kutipan riset disimpan penuh
  di `.writer/research.json`, tetapi `writer_research` hanya membalikkan
  id/judul/url. Ini inti penghematan token plugin ini: konteks model
  tidak dibanjiri teks sumber mentah, tapi `writer_fact_check` tetap
  bisa mencocokkannya secara lokal.
- **Gagal-jujur.** Tidak ada sumber → `writer_fact_check` menolak
  (`ok:false`), bukan menilai semua klaim "aman". Tidak ada profil →
  `writer_voice` mode teks menolak. Tesis terlalu pendek ditolak
  dengan alasan, bukan dipaksa tersimpan.
- **Tanpa dependensi runtime** selain `@opencode/plugin` (disediakan
  runtime OpenCode). Tidak ada fetch jaringan, tidak ada NLP library —
  semua cek bisa jalan offline dan hasilnya bisa direproduksi dari
  teksnya saja.
- **Terpisah dari builder, dan default nonaktif.** Plugin ini sengaja
  repo sendiri: skema tool-nya hanya terbawa saat sesi menulis.
  `resolveOptions` hanya menganggap plugin aktif bila config menyatakan
  `enabled === true` secara eksplisit; tanpa itu setup langsung
  berhenti tanpa mendaftarkan tool. Yang dibagi dengan builder hanya
  filosofinya (tool deterministik kecil, `{ok, ...}`, hemat token).

## Batasan yang disadari

- Heuristik klise/kekonkretan bisa salah tanda pada teks yang sah
  (mis. frasa umum yang memang disengaja, atau prosa puitis tanpa angka).
  Perlakukan hasil sebagai daftar periksa editor, bukan vonis.
- `writer_fact_check` membuktikan *dukungan tekstual* terhadap bank
  sumber, bukan kebenaran faktual sumber itu sendiri.
- Profil suara hanya soal ritme panjang kalimat/paragraf dan kata
  khas — bukan peniruan gaya penuh, dan sampel yang terlalu pendek
  menghasilkan profil yang lemah.
