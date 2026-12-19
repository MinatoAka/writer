import { describe, test } from "node:test"
import assert from "node:assert/strict"
import * as crypto from "node:crypto"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import plugin, { detectWriterIntent, extractLatestUserText, resolveOptions } from "../src/index.ts"
import { analyzeCliches, analyzeConcrete, analyzeFacts, splitSentences, textStats } from "../src/text.ts"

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
