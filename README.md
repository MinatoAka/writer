# Writer — OpenCode Writer Tools

[![CI](https://github.com/MinatoAka/writer/actions/workflows/ci.yml/badge.svg)](https://github.com/MinatoAka/writer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/MinatoAka/writer)](LICENSE)
[![Version](https://img.shields.io/badge/dynamic/json?label=version&prefix=v&query=%24.version&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fwriter%2Fmain%2Fpackage.json)](package.json)
[![OpenCode Plugin](https://img.shields.io/badge/OpenCode-plugin%20server-blueviolet)](https://opencode.ai/docs/build/plugins)
[![Node.js](https://img.shields.io/badge/dynamic/json?label=node&color=brightgreen&query=%24.engines.node&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fwriter%2Fmain%2Fpackage.json)](package.json)
![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Termux-lightgrey)
[![Support via Saweria](https://img.shields.io/badge/Support-Saweria-orange)](https://saweria.co/AKaAturDompet)

> **English summary:** Writing tools for OpenCode articles: thesis brief,
> research bank (quotes stay on disk), outline builder, and deterministic
> checks for clichés, concreteness, fact support, and author voice rhythm.
> Disabled by default; when enabled, tools stay hidden until writing
> intent is detected. Full documentation below is in Bahasa Indonesia.

Plugin server OpenCode (V2) berisi tujuh tool untuk menulis artikel yang
tidak terdengar seperti AI slop: kunci tesis, bank riset, kerangka dari
bahan nyata, lalu cek klise, kekonkretan, fakta, dan ritme suara penulis.
Semua tool membalikkan JSON kecil `{ok, ...}` — bahan tulisan disimpan di
folder `.writer/` dalam proyekmu, bukan di konteks model.

Pasangannya untuk kode ada di plugin **builder**
(`github.com/MinatoAka/builder`) — plugin ini sengaja terpisah supaya
tool-nya tidak ikut terbawa token saat sesi coding.

Plugin ini **default nonaktif** (`enabled: false`) — sesi coding tidak
dibebani skema-nya sama sekali. Bila diaktifkan, ketujuh tool tetap
**disembunyikan dari request model** sampai niat menulis terdeteksi
dari pesanmu (*tulis artikel, outline artikel, draft, …*), kamu
memanggil **`/writer-on`**, atau `forceOn: true`; statusnya menempel
per sesi, dan **`/writer-off`** mematikannya lagi — pola yang sama
dengan reviewer/deployer.

## Fitur

| Tool | Fungsi singkat |
|---|---|
| `writer_brief` | Simpan tesis yang bisa diperdebatkan, audiens, dan tujuan artikel ke `.writer/brief.json`; field Toulmin opsional (`grounds`/`warrant`/`backing`/`qualifier`/`rebuttal`) — elemen inti yang hilang dilaporkan sebagai warning dan diwariskan ke `writer_outline`. |
| `writer_research` | Simpan sumber + kutipan ke `.writer/research.json`; yang kembali ke model hanya id/judul/url — kutipan tetap di disk. |
| `writer_outline` | Simpan kerangka; bagian tanpa poin konkret atau tautan sumber dilaporkan sebagai warning. |
| `writer_cliche_check` | Skor 0–100 + daftar klise khas AI ("di era digital", "tidak hanya… juga", transisi berlebih, em dash padat) termasuk pola struktural WP:AISIGNS (atribusi kabur, klausa -ing, rule of three berulang); aturan kustom user bisa ditambah lewat `.writer/style.json`. Dengan `baseline` (teks asal), hanya sinyal baru yang dilaporkan; sinyal yang sudah ada di baseline ditekan dan dihitung di `baselineSuppressed`. |
| `writer_concrete_check` | Menandai klaim abstrak tanpa angka/nama/tanggal/contoh/sitasi dan superlatif tanpa bukti. |
| `writer_fact_check` | Klaim pada draft dicocokkan ke bank riset: didukung sitasi `[S#]` atau angka/kata kunci yang muncul di kutipan sumber. |
| `writer_voice` | Simpan profil ritme dari contoh tulisan sendiri, lalu bandingkan draft terhadap profil itu — termasuk jarak Burrows Delta-lite (pola kata fungsi) bila total sampel ≥1.500 kata. |

## Struktur

```
writer/
├── .github/workflows/ci.yml   CI: test + typecheck
├── docs/                      Dokumentasi lengkap (lihat bawah)
├── src/
│   ├── index.ts               Registrasi plugin, 7 tool writer_*
│   ├── text.ts                Analisis teks: klise, kekonkretan, fakta, statistik ritme
│   ├── store.ts               Penyimpanan .writer/brief|research|outline|voice.json
│   └── context-text.ts        Helper teks pesan hook (salinan kanonis antar-plugin)
├── test/writer.test.ts        24 test (pure logic + wiring + bank bahan asli + gating context hook + context-text + docs drift guard)
├── docs/tools.md              Referensi tool terdaftar (generate dari skema; npm run docs:gen)
├── install.sh                 Installer curl | sh
├── package.json
└── README.md                  File ini
```

## Instalasi

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/writer/main/install.sh | sh
```

Installer men-clone ke `~/.config/opencode/plugins/writer` (otomatis
ditemukan OpenCode, tanpa `npm install`), lalu verifikasi dengan
`opencode plugin list` → harus ada baris `writer`.

**Default plugin ini nonaktif** — tool `writer_*` baru muncul bila kamu
menyalakannya secara eksplisit per config/proyek dengan
`"options": { "enabled": true }` (detail di
[docs/panduan-penggunaan.md](docs/panduan-penggunaan.md)). Sesi coding
dengan demikian tidak dibebani skema writer sama sekali.

## Dokumentasi

Detail lengkap ada di folder [`docs/`](docs/) — README ini sengaja hanya
ringkasan. Isinya:

- [Panduan Penggunaan](docs/panduan-penggunaan.md) — detail tiap tool, contoh input/output, workflow anti-slop, konfigurasi
- [Arsitektur](docs/arsitektur.md) — peta modul, heuristik tiap cek, batasan
- [Troubleshooting](docs/troubleshooting.md) — gejala umum dan perbaikan
- [Hasil Test & Verifikasi](docs/hasil-test.md) — bukti test dan smoke test

Lisensi: MIT ([LICENSE](LICENSE)); lisensi tambahan MITNC (MIT + No Claude) di [LICENSE-MITNC](LICENSE-MITNC).
