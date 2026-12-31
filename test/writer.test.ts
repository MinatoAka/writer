import { describe, test } from "node:test"
import assert from "node:assert/strict"
import * as crypto from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { execFileSync } from "node:child_process"
import plugin, { detectWriterIntent, extractLatestUserText, resolveOptions } from "../src/index.ts"
import { analyzeCliches, analyzeConcrete, analyzeFacts, burrowsDistance, burrowsFeatures, compileClicheRules, splitSentences, textStats } from "../src/text.ts"

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "writer-test-"))
}

describe("integrasi context-text", () => {
  test("salinan context-text.ts identik dengan kanonis antar-plugin", () => {
    // Hash SHA-256 salinan kanonis di memory/reviewer/deployer/builder/writer.
    // Ubah file ini hanya lewat kelima repo sekaligus + perbarui hash di sini.
    const canonical = "7caa6d6b705b7b9541281f0e5465d6ac80c9c173d4096f0d3171957d97c62fbd"
    const src = fs.readFileSync(new URL("../src/context-text.ts", import.meta.url), "utf8")
    assert.equal(crypto.createHash("sha256").update(src).digest("hex"), canonical)
  })

  test("docs/tools.md tidak drift dari skema terdaftar (docs:check)", () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
    const script = path.join(repoRoot, "scripts/generate-docs.mjs")
    const out = execFileSync(process.execPath, [script, "--check"], { cwd: repoRoot, encoding: "utf8", timeout: 120000 })
    assert.match(out, /mutakhir/)
  })
})

async function loadPlugin(root: string, options: Record<string, unknown> = { enabled: true }) {
  const defs = new Map<string, any>()
  const hooks: Record<string, any> = {}
  const commands = new Map<string, any>()
  let namespace: any
  const ctx: any = {
    options,
    location: { directory: root, project: { canonical: root } },
    tool: {
      transform: async (cb: any) => {
        cb({
          namespace: (n: any) => {
            namespace = n
          },
          add: (tool: any) => {
            const effective = namespace ? `${namespace.name}_${tool.name}` : tool.name
            defs.set(effective, tool)
          },
        })
        return { dispose: async () => {} }
      },
      hook: async () => ({ dispose: async () => {} }),
    },
    session: {
      hook: async (name: string, cb: any) => {
        hooks[name] = cb
        return { dispose: async () => {} }
      },
      prompt: async () => ({ dispose: async () => {} }),
    },
    command: {
      transform: async (cb: any) => {
        cb({
          add: (cmd: any) => {
            commands.set(cmd.name, cmd)
          },
        })
        return { dispose: async () => {} }
      },
    },
  }
  await (plugin as any).setup(ctx)
  const call = async (name: string, input: any = {}) => {
    const def = defs.get(name)
    assert.ok(def, `tool ${name} terdaftar`)
    const res = await def.execute(input, { signal: undefined })
    return typeof res.content === "string" ? JSON.parse(res.content) : res.output
  }
  return { defs, call, hooks, commands }
}

describe("wiring", () => {
  test("default nonaktif: tanpa enabled:true tidak ada tool terdaftar", async () => {
    assert.equal(resolveOptions({}).enabled, false)
    assert.equal(resolveOptions(undefined).enabled, false)
    assert.equal(resolveOptions({ enabled: true }).enabled, true)
    const { defs } = await loadPlugin(tempRoot(), {})
    assert.equal(defs.size, 0)
  })

  test("tujuh tool terdaftar dengan nama writer_*", async () => {
    const { defs } = await loadPlugin(tempRoot())
    assert.deepEqual(
      [...defs.keys()].sort(),
      [
        "writer_brief",
        "writer_cliche_check",
        "writer_concrete_check",
        "writer_fact_check",
        "writer_outline",
        "writer_research",
        "writer_voice",
      ],
    )
  })
})

describe("gating niat + perintah on/off", () => {
  test("detectWriterIntent mengenali niat menulis, menolak konteks coding", () => {
    assert.equal(detectWriterIntent("tolong tulis artikel soal bot trading"), true)
    assert.equal(detectWriterIntent("buatkan outline artikelnya dulu"), true)
    assert.equal(detectWriterIntent("tambahkan fitur login ke aplikasi"), false)
    assert.equal(detectWriterIntent("jelaskan outline kode ini"), false)
    assert.equal(detectWriterIntent("perbaiki draft ini"), true)
    assert.equal(detectWriterIntent("cek draft saya"), true)
    assert.equal(detectWriterIntent("revisi paragraf kedua"), true)
    assert.equal(detectWriterIntent("edit file kode ini"), false)
    assert.equal(detectWriterIntent("perbaiki bug di draft PR ini"), false)
    assert.equal(detectWriterIntent("fix this draft"), true)
    assert.equal(detectWriterIntent("write a blog post about terminals"), true)
    assert.equal(detectWriterIntent("check my paragraph"), true)
    assert.equal(
      extractLatestUserText([{ role: "user", content: [{ type: "text", text: "tulis artikel" }] }]),
      "tulis artikel",
    )
  })

  test("context hook menyembunyikan writer_* sampai niat terdeteksi, lalu menempel per sesi", async () => {
    const { hooks } = await loadPlugin(tempRoot())
    assert.equal(typeof hooks.context, "function")
    const mk = (sessionID: string, text: string) => ({
      sessionID,
      tools: { writer_brief: {}, bash: {} as Record<string, unknown> },
      messages: [{ role: "user", content: [{ type: "text", text }] }],
    })
    const coding = mk("s1", "tambahkan fitur login baru")
    await hooks.context(coding)
    assert.equal(coding.tools.writer_brief, undefined)
    assert.ok(coding.tools.bash)

    const writing = mk("s1", "tolong tulis artikel soal bot trading")
    await hooks.context(writing)
    assert.ok(writing.tools.writer_brief)

    const after = mk("s1", "tambahkan fitur login baru")
    await hooks.context(after)
    assert.ok(after.tools.writer_brief)
  })

  test("forceOn selalu menampilkan tool; perintah writer-on/off terdaftar", async () => {
    const forced = await loadPlugin(tempRoot(), { enabled: true, forceOn: true })
    const ev: any = {
      sessionID: "s2",
      tools: { writer_brief: {} },
      messages: [{ role: "user", content: "tambahkan fitur login" }],
    }
    await forced.hooks.context(ev)
    assert.ok(ev.tools.writer_brief)
    assert.ok(forced.commands.has("writer-on"))
    assert.ok(forced.commands.has("writer-off"))
  })
})

describe("brief + research + outline (bank bahan di .writer/)", () => {
  test("brief menolak tesis terlalu pendek, menyimpan yang baik", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    assert.equal((await call("writer_brief", { thesis: "AI itu cepat" })).ok, false)
    const good = await call("writer_brief", {
      thesis: "Bot trading di Termux lebih berguna untuk belajar daripada VPS murah",
      audience: "pemula trading otomatis",
      goal: "pembaca berani mulai dari HP",
    })
    assert.equal(good.ok, true)
    assert.equal(good.brief.audience, "pemula trading otomatis")
    const saved = JSON.parse(fs.readFileSync(path.join(root, ".writer/brief.json"), "utf8"))
    assert.equal(saved.thesis.startsWith("Bot trading"), true)
  })

  test("research menyimpan quote di disk tetapi tidak mengembalikannya ke model", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    const out = await call("writer_research", {
      sources: [
        { title: "Dokumentasi", url: "https://contoh.id/a", quote: "Kutipan rahasia yang sangat panjang untuk pengujian" },
        { quote: "Kutipan kedua yang juga cukup panjang isinya" },
      ],
    })
    assert.equal(out.ok, true)
    assert.equal(out.total, 2)
    assert.deepEqual(out.sources.map((s: any) => s.id), ["S1", "S2"])
    assert.ok(!JSON.stringify(out).includes("Kutipan rahasia"))
    const saved = JSON.parse(fs.readFileSync(path.join(root, ".writer/research.json"), "utf8"))
    assert.equal(saved.sources[0].quote.startsWith("Kutipan rahasia"), true)

    assert.equal((await call("writer_research", { sources: [{ quote: "pendek" }] })).ok, false)
    assert.equal((await call("writer_research", { sources: [] })).ok, false)
  })

  test("outline memperingatkan bagian tanpa poin/sumber", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    await call("writer_research", {
      sources: [{ quote: "Kutipan sumber yang panjangnya cukup untuk tersimpan" }],
    })
    const out = await call("writer_outline", {
      sections: [
        { heading: "Pembuka dari kejadian nyata", points: ["bot mati pukul 23.40"], sourceIds: ["S1"] },
        { heading: "Analisis" },
      ],
    })
    assert.equal(out.ok, true)
    assert.deepEqual(
      out.warnings.map((w: any) => `${w.section}:${w.type}`),
      ["Analisis:missing_points", "Analisis:missing_sources"],
    )
    assert.ok(fs.existsSync(path.join(root, ".writer/outline.json")))
  })

  test("brief Toulmin: elemen hilang diperingatkan, tersimpan, dan diwariskan outline", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    const thin = await call("writer_brief", {
      thesis: "Bot trading di Termux lebih berguna untuk belajar daripada VPS murah",
    })
    assert.equal(thin.ok, true)
    assert.deepEqual(
      thin.warnings.map((w: any) => w.type),
      ["missing_grounds", "missing_warrant", "missing_rebuttal"],
    )
    const outlined = await call("writer_outline", {
      sections: [{ heading: "Pembuka", points: ["kejadian nyata"], sourceIds: ["S1"] }],
    })
    assert.deepEqual(
      outlined.warnings.map((w: any) => `${w.section}:${w.type}`),
      ["(brief):missing_grounds", "(brief):missing_warrant", "(brief):missing_rebuttal"],
    )

    const full = await call("writer_brief", {
      thesis: "Bot trading di Termux lebih berguna untuk belajar daripada VPS murah",
      grounds: "Bot saya berhenti 14 kali seminggu di VPS karena biaya dan jaringan",
      warrant: "Belajar butuh iterasi murah dan cepat, bukan infrastruktur mahal",
      rebuttal: "VPS tetap perlu untuk live trading 24 jam penuh",
    })
    assert.equal(full.ok, true)
    assert.deepEqual(full.warnings, [])
    const saved = JSON.parse(fs.readFileSync(path.join(root, ".writer/brief.json"), "utf8"))
    assert.ok(saved.warrant.startsWith("Belajar butuh"))
    assert.ok(saved.rebuttal.startsWith("VPS tetap"))
  })
})

describe("cek klise + kekonkretan", () => {
  const SLOP = [
    "Di era digital yang serba cepat, AI telah mengubah cara menulis secara drastis.",
    "Tidak hanya cepat, teknologi ini juga sangat penting untuk dicatat oleh semua penulis.",
    "Mari kita bahas lebih dalam. Selanjutnya, hal ini menunjukkan bahwa kualitas sangatlah penting.",
    "Pada akhirnya, kesimpulannya teknologi ini adalah yang terbaik.",
  ].join("\n")

  test("analyzeCliches menangkap pola slop dan skornya turun", () => {
    const r = analyzeCliches(SLOP)
    assert.ok(r.score < 100, JSON.stringify(r))
    const phrases = r.issues.map((i) => i.phrase)
    assert.ok(phrases.some((p) => p.includes("era digital")), JSON.stringify(phrases))
    assert.ok(phrases.some((p) => p.includes("tidak hanya")), JSON.stringify(phrases))
    assert.ok(phrases.some((p) => p.includes("penting untuk")), JSON.stringify(phrases))
  })

  test("analyzeCliches bersih untuk teks spesifik", () => {
    const r = analyzeCliches("Pukul 23.40 bot saya mati karena file .env hilang. Saya menulis ulang config-nya dari ingatan.")
    assert.deepEqual(r.issues, [])
    assert.equal(r.score, 100)
  })

  test("analyzeCliches: pola AISIGNS (klausa -ing, atribusi kabur, rule of three agregat)", () => {
    const text = [
      "Hasilnya cukup baik, reflecting betapa pentingnya perubahan kecil itu.",
      "Para ahli mengatakan bahwa teknologi ini akan mengubah segalanya.",
      "Ia membawa beras, gula, dan kopi ke pasar pagi ini.",
      "Di dapur ada pisau, talenan, dan wajan yang sudah bersih.",
      "Anak itu menyanyi, menari, dan tertawa bersama temannya.",
    ].join("\n")
    const r = analyzeCliches(text)
    assert.ok(r.issues.some((i) => i.type === "cliche" && i.phrase.includes("reflecting")), JSON.stringify(r.issues))
    assert.ok(r.issues.some((i) => i.phrase.includes("para ahli")), JSON.stringify(r.issues))
    assert.ok(r.issues.some((i) => i.type === "rule_of_three"), JSON.stringify(r.issues))
    // Satu enumerasi tiga unsur yang sah tidak dilaporkan.
    const single = analyzeCliches("Ia membawa beras, gula, dan kopi ke pasar pagi ini.")
    assert.ok(!single.issues.some((i) => i.type === "rule_of_three"), JSON.stringify(single.issues))
  })

  test("analyzeCliches baseline: sinyal lama ditekan (count-aware, abaikan baris), sinyal baru dilaporkan", () => {
    const baseline = "Di era digital yang serba cepat, semua berubah.\nParagraf kedua yang bersih tanpa pola apa pun."
    const revised = [
      "Pembuka baru yang bersih tanpa pola.",
      "Di era digital yang serba cepat, semua berubah.",
      "Di era digital yang serba cepat, muncul lagi frasa yang sama.",
    ].join("\n")
    const r = analyzeCliches(revised, [], baseline)
    // Baseline menekan 1 kemunculan "di era digital" meski beda nomor baris;
    // kemunculan kedua (baru) tetap dilaporkan dan skor hanya menghitung sisa.
    assert.equal(r.baselineIssues, 1, JSON.stringify(r))
    assert.equal(r.suppressed, 1, JSON.stringify(r))
    assert.equal(r.issues.filter((i) => i.phrase.includes("era digital")).length, 1, JSON.stringify(r.issues))
    assert.equal(r.score, 95)
    // Tanpa baseline bentuk lama tetap: suppressed tidak ada.
    const plain = analyzeCliches(revised)
    assert.equal(plain.suppressed, undefined)
    assert.equal(plain.issues.filter((i) => i.phrase.includes("era digital")).length, 2)
  })

  test("analyzeCliches baseline identik: semua ditekan, skor 100", () => {
    const r = analyzeCliches(SLOP, [], SLOP)
    assert.equal(r.issues.length, 0, JSON.stringify(r))
    assert.equal(r.score, 100)
    assert.equal(r.suppressed, r.baselineIssues)
    assert.ok((r.suppressed ?? 0) >= 1)
  })

  test("aturan kustom style.json: berlaku di cek klise, yang rusak dilaporkan", async () => {
    const compiled = compileClicheRules({
      cliches: [
        { label: "jebakan saya", pattern: "frasa\\s+telat" },
        { label: "rusak", pattern: "(" },
      ],
    })
    assert.equal(compiled.rules.length, 1)
    assert.equal(compiled.errors.length, 1)
    assert.match(compiled.errors[0], /rusak/)

    const root = tempRoot()
    fs.mkdirSync(path.join(root, ".writer"), { recursive: true })
    fs.writeFileSync(
      path.join(root, ".writer/style.json"),
      JSON.stringify({ cliches: [{ label: "jebakan saya", pattern: "frasa telat" }] }),
    )
    const { call } = await loadPlugin(root)
    const out = await call("writer_cliche_check", { text: "Ini frasa telat yang selalu muncul di tulisan saya." })
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.ok(out.issues.some((i: any) => i.type === "custom_cliche" && i.phrase === "jebakan saya"), JSON.stringify(out.issues))
  })

  test("analyzeConcrete menandai klaim abstrak dan superlatif tanpa bukti", () => {
    const text = [
      "Kualitas tulisan menentukan keberhasilan jangka panjang dalam segala hal.",
      "Di Termux, bot saya berhenti 14 kali dalam seminggu karena baterai.",
      "Ini adalah alat yang paling efektif dan terbaik untuk semua orang.",
    ].join("\n")
    const r = analyzeConcrete(text)
    assert.ok(r.issues.some((i) => i.type === "abstract_claim" && i.line === 1), JSON.stringify(r.issues))
    assert.ok(r.issues.some((i) => i.type === "unsupported_superlative"), JSON.stringify(r.issues))
    assert.ok(!r.issues.some((i) => i.line === 2))
    assert.ok(r.score >= 33 && r.score < 100)
  })

  test("writer_cliche_check + writer_concrete_check lewat tool", async () => {
    const { call } = await loadPlugin(tempRoot())
    assert.equal((await call("writer_cliche_check", { text: SLOP })).ok, true)
    assert.equal((await call("writer_cliche_check", { text: "  " })).ok, false)
    assert.equal((await call("writer_concrete_check", { text: "" })).ok, false)
  })
})

describe("fact_check + voice", () => {
  test("fact_check: sitasi [S1] didukung, angka yatim tidak", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    await call("writer_research", {
      sources: [{ title: "Survei", quote: "Sebanyak 73 persen penulis memakai AI untuk draft awal menurut survei internal 2025" }],
    })
    const text = [
      "Menurut survei 2025, 73 persen penulis memakai AI untuk draft awal [S1].",
      "Sebanyak 91 persen penulis lain juga memakai AI setiap hari.",
      "Pukul 23.40 saya mematikan laptop dan pulang.",
    ].join("\n")
    const out = await call("writer_fact_check", { text })
    assert.equal(out.ok, true, JSON.stringify(out))
    const byLine = Object.fromEntries(out.claims.map((c: any) => [c.line, c.status]))
    assert.equal(byLine[1], "supported")
    assert.equal(byLine[2], "unsupported")
    assert.ok(out.issues.some((i: any) => i.line === 2 && i.type === "unsupported_claim"))
  })

  test("fact_check tanpa sumber: gagal jujur", async () => {
    const { call } = await loadPlugin(tempRoot())
    const out = await call("writer_fact_check", { text: "Sebanyak 42 persen hal terjadi karena sesuatu." })
    assert.equal(out.ok, false)
    assert.match(out.error, /belum ada sumber|writer_research/)
  })

  test("voice Burrows Delta-lite: gaya sama dekat, gaya lain jauh, sampel pendek tidak siap", async () => {
    const variantsA = [
      (i: number) => `Saya dan kawan saya yang lama tidak juga berhenti mencatat hal${i} di buku kecil saya setiap malam.`,
      (i: number) => `Kadang saya terbangun dan yang saya pikirkan hanya hal${i} yang belum selesai juga di kepala saya.`,
      (i: number) => `Saya tidak merasa lelah dan saya yang sudah mencatat hal${i} juga tidak ingin berhenti malam ini.`,
    ]
    const sampleA = Array.from({ length: 240 }, (_, i) => variantsA[i % 3](i)).join(" ")
    const draftA = Array.from({ length: 80 }, (_, i) => variantsA[(i + 1) % 3](1000 + i)).join(" ")
    const draftB = Array.from(
      { length: 120 },
      (_, i) => `Kami untuk kelompok kami oleh karena itu sebagai bagian dari rencana besar kami bersama mereka soal hal${i} ini.`,
    ).join(" ")

    const features = burrowsFeatures([sampleA])
    assert.ok(features && features.length > 0, "sampel >=1500 kata harus menghasilkan fitur delta")
    const same = burrowsDistance(features, draftA)
    const diff = burrowsDistance(features, draftB)
    assert.ok(same !== null && diff !== null)
    assert.ok(same < 2, `gaya sama harus dekat, dapat ${same}`)
    assert.ok(diff > 2, `gaya lain harus jauh melewati ambang tool 2.0, dapat ${diff}`)
    assert.ok(diff > same * 2, `jarak beda gaya (${diff}) harus jauh di atas jarak gaya sama (${same})`)
    // Sampel pendek: tidak ada fitur — jujur null, bukan angka karangan.
    assert.equal(burrowsFeatures(["kata pendek saja di sini."]), null)

    // Profil tool dari sampel pendek ditandai deltaReady:false (perilaku lama utuh).
    const { call } = await loadPlugin(tempRoot())
    const saved = await call("writer_voice", { samples: ["Saya menutup laptop pukul sebelas malam. Botnya jalan sendiri."] })
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.equal(saved.profile.deltaReady, false)
  })

  test("voice: simpan profil dari contoh, lalu deviasi ritme terdeteksi", async () => {
    const root = tempRoot()
    const { call } = await loadPlugin(root)
    const sample = "Saya menutup laptop pukul sebelas malam. Botnya jalan sendiri. Kadang saya terbangun dan mengeceknya dari ponsel, lalu tidur lagi dengan perasaan aneh bahwa mesin itu lebih rajin daripada saya."
    const saved = await call("writer_voice", { samples: [sample, sample] })
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.ok(saved.profile.avgSentenceWords < 20)

    const longWinded = Array.from({ length: 6 }, (_, i) =>
      `Pada kesempatan kali ini saya ingin menyampaikan bahwa proses yang kami lalui bersama selama beberapa minggu terakhir sesungguhnya merupakan rangkaian pengalaman yang sangat panjang dan juga melelahkan bagi seluruh tim yang terlibat di dalamnya nomor ${i}.`,
    ).join(" ")
    const compared = await call("writer_voice", { text: longWinded })
    assert.equal(compared.ok, true)
    assert.ok(compared.deviations.some((d: any) => d.type === "sentence_rhythm"), JSON.stringify(compared.deviations))
  })

  test("textStats + splitSentences dasar", () => {
    assert.equal(splitSentences("Satu. Dua!\nTiga? Empat").length, 4)
    const stats = textStats("Bot mati pukul 23.40.\n\nSaya menulis ulang config-nya.")
    assert.equal(stats.sentences, 2)
    assert.equal(stats.paragraphs, 2)
    assert.ok(stats.topWords.includes("config-nya") || stats.topWords.length > 0)
    void analyzeFacts
  })
})
