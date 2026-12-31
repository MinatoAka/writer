# Hasil Test & Verifikasi

Halaman ini mendokumentasikan bukti pengujian plugin writer. Semua angka
adalah keluaran perintah yang benar-benar dijalankan di mesin
pengembangan (Linux, Node 24), bukan perkiraan.

## Test otomatis

Perintah:

```bash
npm install
npm test          # node --test test/writer.test.ts
npm run typecheck # tsc --noEmit
```

Hasil:

```text
ℹ tests 24
ℹ suites 6
ℹ pass 24
ℹ fail 0
ℹ duration_ms 11902.596506
```

Catatan v0.1.1: plugin dibuat **nonaktif secara default** — test wiring
menegaskan `resolveOptions({})` dan setup tanpa opsi tidak
mendaftarkan tool apa pun; seluruh test lain mengaktifkan plugin
secara eksplisit (`enabled: true`) pada helpernya.

Typecheck (`tsc --noEmit`): bersih, tanpa error.

### Yang dicakup test (`test/writer.test.ts`)

| Suite | Isi |
|---|---|
| `wiring` | Tujuh tool terdaftar sebagai `writer_brief`, `writer_research`, `writer_outline`, `writer_cliche_check`, `writer_concrete_check`, `writer_fact_check`, `writer_voice` |
| `brief + research + outline` | Tesis pendek ditolak; brief/riset/outline tersimpan di `.writer/`; kutipan riset **tidak** ikut ke balasan tool; outline memberi warning `missing_points`/`missing_sources`; quote <10 karakter ditolak |
| `cek klise + kekonkretan` | Teks slop klasik (era digital, tidak hanya… juga, penting untuk dicatat, mari kita bahas, hal ini menunjukkan) tertangkap dengan skor turun; teks spesifik bersih skor 100; klaim abstrak + superlatif tanpa bukti tertandai per baris, kalimat berangka Indonesia tidak ikut tertandai |
| `fact_check + voice` | Sitasi `[S1]` dan angka/token yang cocok dengan kutipan → `supported`; klaim angka yatim → `unsupported` + isu; tanpa sumber → `ok:false` jujur; profil suara tersimpan dari contoh dan deviasi ritme draft panjang terdeteksi; statistik kalimat/paragraf dasar benar |

Semua test offline (directori temp, mock `ctx` plugin V2) — tanpa
jaringan, API key, atau model.

### Bug yang ketahuan saat pengembangan

Dua hal ketahuan test + typecheck dan diperbaiki sebelum commit pertama:

1. Pola "tidak hanya… juga" terlalu sempit (menuntut kata "tetapi"),
   sehingga varian umum "tidak hanya X, Y juga" lolos — pola diperlebar
   ke kehadiran kata "juga" sesudahnya dalam kalimat yang sama.
2. Inferensi tipe helper rata-rata profil suara menyisakan parameter
   `any` implisit — dianotasi eksplisit (`TextStats`), typecheck bersih.

### Pembaruan v0.3.0 (2026-12-23)

Adopsi dari riset referensi (Toulmin/Purdue OWL, katalog WP:AISIGNS,
Burrows' Delta/`stylo`, pola rule textlint/Vale) — semua tetap
deterministik dan offline:

- **Brief Toulmin**: field opsional `grounds`/`warrant`/`backing`/
  `qualifier`/`rebuttal`; yang inti hilang → `missing_*` di brief
  dan diwariskan outline sebagai bagian `(brief)`.
- **Klise AISIGNS**: pola struktural baru (atribusi kabur, klausa
  -ing, paralelisme negatif "bukan sekadar… melainkan") + agregat
  `rule_of_three`; aturan kustom user dari `.writer/style.json`
  (maks 100, rusak → `ruleErrors`).
- **Voice Delta-lite**: fitur kata-fungsi dibangun bila sampel
  ≥1.500 kata (`deltaReady`), jarak >2.0 → deviasi
  `voice_distance`; sampel pendek tetap profil ritme seperti lama.

Suite: tests 21, pass 21, fail 0 (duration_ms 4289.18979);
typecheck bersih.

Kalibrasi lanjutan ambang Delta (2026-12-25, tanpa perubahan kode):
profil dibangun dari separuh pertama `builder/docs/panduan-penggunaan.md`
(±6.053 kata), jarak diukur ke: separuh kedua dokumen yang sama
0.83, README Indonesia lain penulis sama 1.14, README Inggris 2.12.
Ambang `voice_distance` 2.0 di kode terkonfirmasi pas: teks penulis
yang sama jauh di bawahnya, beda bahasa persis melewatinya tipis.

Yang sengaja tidak diadopsi: LanguageTool tidak
mendukung Bahasa Indonesia, formula keterbacaan Indonesia belum
tervalidasi, dan pengayaan sumber via jaringan (Crossref/Zotero)
tetap di luar desain offline plugin ini.

### v0.3.1 — fleksibilitas intent dua bahasa (2026-12-25)

- `WRITER_INTENT` diperluas: kata kerja cek/periksa/perbaiki/
  revisi/edit/review (+ check/fix/inspect) diikuti
  tulisan/artikel/naskah/paragraf/bab/writing/paragraph/chapter;
  `draft ini/saya/this/my/it` (draft PR sengaja tidak terpicu);
  `write/draft/compose … article/essay/blog/post/story/…`;
  nomina `paragraf` dan `slop` mandiri. Negatif terunci:
  “edit file kode ini” dan “perbaiki bug di draft PR ini” bersih.
- Suite: tests 21, pass 21, fail 0 (duration_ms 8085.137341);
  typecheck bersih.

## v0.4.0 — baseline-aware cliche check (adopsi pola --baseline PolishUp)

- `writer_cliche_check` menerima `baseline` opsional (teks asal):
  isu yang type+frasanya sudah ada di baseline ditekan count-aware
  tanpa peduli nomor baris berubah; hanya sinyal baru dilaporkan
  dan skor dihitung dari yang tersisa. Jumlah penekanan dilaporkan
  sebagai `baselineSuppressed`/`baselineIssues`.
- Tanpa baseline perilaku dan bentuk hasil lama tidak berubah.
- Fitur PolishUp lain (placeholder-preservation untuk terjemahan,
  compare komponen before/after terukur) sengaja tidak diadopsi:
  yang pertama niche, yang kedua perlu resolusi locator aksesibel
  baru dan kurang ramah pengguna umum.

Suite: tests 23, suites 6, pass 23, fail 0 (duration_ms 685.83141
dari log CI run 52216376242); typecheck bersih (CI).

## v0.4.1 — generate docs/tools.md dari skema terdaftar

- `scripts/generate-docs.mjs` (pola builder/otf/deployer/reviewer/
  memory): memuat plugin dengan ctx mock harness test
  (`enabled: true`, karena writer default nonaktif), merender 7
  tool ke `docs/tools.md` (hasil generate dikomit).
- `npm run docs:gen` meregenerasi; `npm run docs:check` gagal bila
  drift. CI menjalankan `docs:check` sebelum suite, dan tes penjaga
  baru menjalankan mode `--check` yang sama di suite.
- Test baru (1): `docs/tools.md tidak drift dari skema terdaftar`.
- Suite: tests 24, suites 6, pass 24, fail 0 (duration_ms
11902.596506 lokal, log suite penuh); typecheck bersih.
