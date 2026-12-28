# Panduan Penggunaan Writer Tools

Dokumentasi lengkap plugin **writer** untuk OpenCode. Ringkasannya ada di
[README.md](../README.md).

## Konsep

AI slop bukan masalah kemampuan menulis AI — masalahnya bahan dan proses.
Tool-tool di plugin ini memaksa alur yang sehat itu:

1. **Kunci tesis dulu** (`writer_brief`) — satu klaim yang bisa diperdebatkan.
2. **Kumpulkan bahan nyata** (`writer_research`) — pengalaman, kutipan,
   angka; disimpan di disk proyek (`.writer/`), bukan dibuang ke konteks.
3. **Susun kerangka dari bahan** (`writer_outline`) — bukan template generik.
4. **Draft per bagian**, menaut sumber `[S#]` dari bank riset.
5. **Cek hasil draft secara deterministik** — klise (`writer_cliche_check`),
   kekonkretan (`writer_concrete_check`), dukungan fakta
   (`writer_fact_check`), dan ritme suara (`writer_voice`).
6. **Manusia menulis ulang pembuka & penutup** — dua zona yang paling
   terasa seperti AI.

Bahan mentah (pengalaman langsung, kegagalan, biaya, tanggal, nama)
adalah bagian yang tidak bisa digantikan tool mana pun. Tanpa itu,
cek-cek di langkah 5 akan berteriak dengan benar.

## Visibilitas tool (auto-hide per niat)

Plugin ini **default nonaktif**: tanpa `"enabled": true` di config,
tidak ada tool writer yang terdaftar sama sekali. Bila diaktifkan,
tool tetap disembunyikan dari request model (hook `context` mencabut
kunci `writer_*`) sampai salah satu pemicu berikut menyalakan sesi:

- niat menulis terdeteksi dari pesan user terakhir (`detectWriterIntent`:
  *tulis/menulis, artikel, naskah, prosa, esai, cerpen, blog, tulisan,
  draft/outline/brief artikel, anti AI-slop*; kata generik seperti
  "outline kode" tidak memicu),
- slash command **`/writer-on`** (pasangannya `/writer-off`),
- opsi config **`forceOn: true`** (selalu tampil).

Status aktif menempel per sesi (memori proses + storage plugin),
jadi sekali menyala sesi tetap menyala sampai `/writer-off`.
`enabled: false` tetap menjadi master switch total.

## Tool

### `writer_brief`

Input: `{thesis, title?, audience?, goal?, grounds?, warrant?, backing?, qualifier?, rebuttal?}` → `{ok, brief, warnings}`

`thesis` wajib dan minimal ~5 kata / 20 karakter — klaim yang bisa
disetujui/ditolak seseorang, bukan topik ("tentang AI" bukan tesis).
Tersimpan di `.writer/brief.json`. Field opsional mengikuti model
Toulmin: `grounds` (bukti), `warrant` (jembatan alasan), `backing`,
`qualifier`, `rebuttal` (bantahan terkuat). `grounds`/`warrant`/
`rebuttal` yang kosong dilaporkan sebagai warning `missing_*` di
balasan — dan diwariskan `writer_outline` sebagai bagian `(brief)`.

```json
{"ok":true,"brief":{"title":"","audience":"pemula trading otomatis","thesis":"Bot trading di Termux lebih berguna untuk belajar daripada VPS murah","goal":"pembaca berani mulai dari HP"}}
```

### `writer_research`

Input: `{sources: [{title?, url?, quote, note?}]}` (maks. 50) →
`{ok, total, sources: [{id, title, url}]}`

Setiap sumber mendapat id `S1`, `S2`, … Kutipan disimpan penuh di
`.writer/research.json`; yang dibalikkan ke model hanya id/judul/url —
hemat token dan kutipan tidak beredar di konteks. `quote` wajib ≥10
karakter. Ini juga pagar anti-halu: `writer_fact_check` hanya
mengakui sumber yang benar-benar masuk bank ini.

### `writer_outline`

Input: `{sections: [{heading, points?, sourceIds?}]}` →
`{ok, outline, warnings}`

Bagian tanpa poin konkret atau tanpa `sourceIds` dilaporkan sebagai
warning (`missing_points`/`missing_sources`), bukan diam-diam lolos.
Tersimpan di `.writer/outline.json`.

### `writer_cliche_check`

Input: `{text, baseline?}` → `{ok, score, issues:[{line, phrase, type}], baselineSuppressed?, baselineIssues?}`

Mendeteksi pola khas teks AI: "di era digital", "tidak hanya… juga",
"penting untuk dicatat", "mari kita bahas", "in today's digital age",
"delve into", transisi berlebih (furthermore/moreover/selanjutnya),
kepadatan em dash, dan pembuka kalimat yang diulang ≥3 kali — plus
pola struktural dari katalog WP:AISIGNS (atribusi kabur seperti
"para ahli mengatakan", klausa -ing penekanan makna, dan daftar
tiga unsur "a, b, dan c" yang berulang ≥3 kali dalam satu dokumen).
Aturanmu sendiri bisa ditambah tanpa mengubah kode lewat
`.writer/style.json` = `{"cliches":[{"label":"...","pattern":"<regex tanpa flag>"}]}`;
aturan yang rusak dilaporkan di `ruleErrors`, bukan menggagalkan cek.

Parameter `baseline` (teks asal revisi) membuat cek hanya melaporkan
sinyal **baru**: isu yang type+frasanya sudah ada di baseline
ditekan (count-aware, tidak peduli nomor baris berubah), sisanya
dilaporkan dan skor dihitung dari yang tersisa. Jumlah yang
ditekan tampil sebagai `baselineSuppressed` (dari total isu
baseline di `baselineIssues`).
Skor mulai 100, tiap isu -5. Ini heuristik daftar-tandai, bukan vonis
editor — frasa yang sama bisa sah di konteks tertentu.

### `writer_concrete_check`

Input: `{text}` → `{ok, score, issues:[{line, type, text}]}`

Kalimat panjang (≥8 kata) tanpa penanda konkret — angka, nama diri di
tengah kalimat, tanggal, contoh eksplisit, atau sitasi `S#` — ditandai
`abstract_claim`. Superlatif ("paling efektif", "secara signifikan",
"terbaik") tanpa angka/sitasi ditandai `unsupported_superlative`.
Skor = persentase kalimat yang punya penanda konkret.

### `writer_fact_check`

Input: `{text, sources?}` → `{ok, claims:[{line,text,status}], issues}`

Sumber diambil dari parameter `sources` bila diberikan, selain itu
dari `.writer/research.json` (hasil `writer_research`). Kalimat
berklaim (mengandung angka/persentase/sebab-akibat) berstatus:

- `supported` — ada sitasi `[S#]` yang id-nya ada di bank, atau semua
  angka pada kalimat muncul di kutipan sumber dan ≥2 kata kontennya
  cocok dengan kutipan.
- `unsupported` — selain itu; masuk juga ke `issues` sebagai
  `unsupported_claim`.

Tanpa sumber sama sekali balasannya jujur: `ok:false` + penjelasan
memanggil `writer_research` dulu.

### `writer_voice`

Dua mode dalam satu input `{samples?, text?}`:

- **Simpan profil**: kirim `samples` (paragraf tulisan aslimu sendiri,
  1+). Plugin menghitung statistik ritme (rata-rata kata per kalimat
  dan per paragraf, kata-kata khas) dan menyimpannya ke
  `.writer/voice.json` — teks contohnya tidak disimpan.
- **Bandingkan**: kirim `text` (draft). Bila profil ada, plugin
  melaporkan deviasi ritme kalimat (>40%) dan paragraf (>60%) sebagai
  `deviations`. Bila total kata sampel ≥1.500, profil juga membawa
  fitur Burrows Delta-lite (mean/sd frekuensi kata fungsi per
  potongan 500 kata) dan draft yang jaraknya >2.0 dilaporkan sebagai
  deviasi `voice_distance`; di bawah 1.500 kata fitur delta tidak
  dibuat (`deltaReady:false`) — profil ritme tetap bekerja.
  Bila profil belum ada, balasannya `ok:false` + penjelasan, bukan tebakan.

## Workflow yang disarankan

1. Brain-dump bahan mentah 10 menit (voice note → transkrip, catatan
   berantakan, log kejadian) — ini yang memberi artikel sidik jari manusia.
2. `writer_brief` — kunci tesis + audiens + tujuan.
3. `writer_research` — masukkan bahan/count kutipan nyata ke bank.
4. `writer_outline` — kerangka dari bahan, bukan template; bereskan
   warning-nya (tiap bagian: poin konkret + sumber).
5. Draft per bagian dengan sitasi `[S#]`; sengaja tandai celah dengan
   `[PERLU DATA]` alih-alih mengarang.
6. `writer_cliche_check` + `writer_concrete_check` + `writer_fact_check`
   pada draft; perbaiki yang ditandai, terutama klaim tanpa bukti.
7. `writer_voice` (setelah profil tersimpan) — samakan ritme draft
   dengan tulisan aslimu.
8. Tulis ulang pembuka & penutup sendiri. Baca keras-keras: kalau
   bunyinya seperti siaran berita, belum selesai.

## Contoh prompt untuk AI

```text
Pakai writer_brief dulu dengan tesis: "Bot trading di Termux lebih berguna
untuk belajar daripada VPS murah". Lalu susun outline dari catatan saya
berikut, jangan mengarang sumber — yang belum ada tandai [PERLU DATA].
```

```text
Cek draft ini pakai writer_cliche_check, writer_concrete_check, dan
writer_fact_check. Perbaiki sendiri semua isu abstrak dengan bahan dari
.writer/research.json; jangan menambah angka atau kutipan baru.
```

## Konfigurasi

Plugin ini terpisah dari builder — daftarkan sendiri, aktifkan hanya
saat sesi menulis supaya skema tool-nya tidak membebani sesi coding.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    { "package": "/home/kamu/writer", "options": { "enabled": true } }
  ]
}
```

**Default plugin ini nonaktif.** Tanpa `"enabled": true` eksplisit,
setup berhenti lebih awal dan tidak ada tool `writer_*` yang
terdaftar — paketnya tetap terlihat di `opencode plugin list`, tapi
sesi tidak dibebani skema-nya. Nyalakan global lewat contoh di atas,
atau per proyek: taruh entri yang sama (dengan `enabled: true`) di
`opencode.json` folder artikelmu, sementara proyek coding dibiarkan
tanpa itu (atau tambahkan `"-writer"` untuk mematikan eksplisit).

Atau pakai installer (folder plugins global terdeteksi otomatis, tanpa
edit config):

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/writer/main/install.sh | sh
```

Folder `.writer/` berisi bank bahanmu — tambahkan `.writer/` ke
`.gitignore` proyek artikel bila tidak ingin ikut ter-commit.

## Prinsip anti-slop (ringkas)

- Mulai dari kejadian spesifik, bukan definisi latar.
- Satu artikel, satu tesis yang bisa diperdebatkan.
- 70% konkret (angka, nama, tanggal, kegagalan, biaya), 30% generik.
- Tulis gesekannya: yang gagal, trade-off, "di sini saya salah".
- Ritme tidak simetris; daftar hanya bila memang daftar.
- AI merapikan bahan manusia — bukan mengarang artikel dari nol.
