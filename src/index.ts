import { Plugin } from "@opencode/plugin"
import { extractLatestUserText } from "./context-text.ts"

export { extractLatestUserText }
import { loadJson, saveJson } from "./store.ts"
import {
  analyzeCliches,
  analyzeConcrete,
  analyzeFacts,
  burrowsDistance,
  burrowsFeatures,
  compileClicheRules,
  textStats,
  type DeltaFeature,
  type FactSource,
  type TextStats,
} from "./text.ts"

// Writer tools: perkakas prosa anti AI-slop. Semua tool mengembalikan
// { ok, ... } JSON kecil. Bahan tulisan disimpan di .writer/ dalam proyek.

export interface WriterOptions {
  enabled: boolean
  forceOn: boolean
}

export function resolveOptions(raw: Record<string, unknown> | undefined): WriterOptions {
  // Default NONAKTIF: writer hanya menyala bila config menyatakan
  // enabled:true secara eksplisit — sesi coding tidak dibebani skema-nya.
  const o = raw ?? {}
  return { enabled: o.enabled === true, forceOn: o.forceOn === true }
}

const WRITER_INTENT =
  /\b(tulis|menuliskan|menulis|artikel(?:nya)?|naskah(?:nya)?|prosa|esai|essay|cerpen|blog|paragraf|tulisan(?:nya)?|slop|anti[-\s]?ai[-\s]?slop|draft\s+(artikel(?:nya)?|tulisan(?:nya)?|naskah(?:nya)?|ini|saya|ku|mu|this|my|it)|draft\s+saya|outline\s+(artikel(?:nya)?|tulisan(?:nya)?|naskah(?:nya)?)|brief\s+(artikel(?:nya)?|tulisan(?:nya)?))\b|\b(cek|check|periksa|inspect|perbaiki|revisi|edit|review|fix)\b[^.?\n]{0,30}\b(tulisan|artikel|naskah|paragraf|bab|writing|paragraph|chapter)\b|\b(write|draft|compose)\b[^.?\n]{0,40}\b(article|essay|blog|post|story|paragraph|chapter|text)\b|\b(cek|check|periksa|fix|perbaiki|edit|review)\s+(this|my|the|ini|saya)\s+draft\b/i

export function detectWriterIntent(text: string): boolean {
  return WRITER_INTENT.test(text)
}

// collectText + extractLatestUserText ada di ./context-text.ts — salinan
// kanonis identik antar-plugin (memory/reviewer/deployer/builder/writer),
// di-hash oleh test agar tidak drift. Lihat docs/arsitektur.md.

interface State {
  root: string
  options: WriterOptions
  activeSessions: Map<string, boolean>
  storage?: {
    get?: (key: string) => Promise<unknown>
    set?: (key: string, value: unknown) => Promise<unknown>
  }
}

function jsonResult(output: Record<string, unknown>, metadata?: Record<string, unknown>) {
  return { output, content: JSON.stringify(output), metadata: metadata ? { writer: metadata } : undefined }
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : ""
}

interface ResearchSource extends FactSource {}

function buildTools(state: State) {
  const { root } = state

  // Toulmin (claim sudah ada sebagai thesis; grounds/warrant/rebuttal
  // adalah tiga elemen yang paling sering hilang dari brief artikel).
  const toulminWarnings = (b: { grounds: string; warrant: string; rebuttal: string }) => [
    ...(b.grounds ? [] : [{ type: "missing_grounds", message: "brief belum punya grounds — bukti/data apa yang menopang tesis?" }]),
    ...(b.warrant ? [] : [{ type: "missing_warrant", message: "brief belum punya warrant — alasan yang menjembatani bukti ke klaim" }]),
    ...(b.rebuttal ? [] : [{ type: "missing_rebuttal", message: "brief belum memikirkan bantahan terkuat (rebuttal)" }]),
  ]

  const brief = async (input: any) => {
    const thesis = str(input?.thesis)
    if (!thesis || thesis.split(/\s+/).filter(Boolean).length < 5 || thesis.length < 20) {
      return jsonResult({
        ok: false,
        brief: null,
        error: "thesis terlalu pendek — tuliskan satu klaim yang bisa diperdebatkan (minimal ~5 kata, sebaiknya 20+ karakter)",
      })
    }
    const data = {
      title: str(input?.title),
      audience: str(input?.audience),
      thesis,
      goal: str(input?.goal),
      grounds: str(input?.grounds),
      warrant: str(input?.warrant),
      backing: str(input?.backing),
      qualifier: str(input?.qualifier),
      rebuttal: str(input?.rebuttal),
    }
    const warnings = toulminWarnings(data)
    try {
      saveJson(root, "brief.json", data)
    } catch (err) {
      return jsonResult({ ok: false, brief: data, warnings, error: `gagal menyimpan brief: ${(err as Error).message}` })
    }
    return jsonResult({ ok: true, brief: data, warnings })
  }

  const research = async (input: any) => {
    const raw = Array.isArray(input?.sources) ? input.sources : []
    if (!raw.length) return jsonResult({ ok: false, total: 0, sources: [], error: "sources kosong — sertakan minimal satu sumber dengan quote" })
    if (raw.length > 50) return jsonResult({ ok: false, total: 0, sources: [], error: "maksimal 50 sumber per panggilan" })
    const sources: ResearchSource[] = []
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i] ?? {}
      const quote = str(s.quote)
      if (!quote || quote.length < 10) {
        return jsonResult({
          ok: false,
          total: 0,
          sources: [],
          error: `sumber ke-${i + 1} tidak punya quote yang cukup (minimal 10 karakter)`,
        })
      }
      sources.push({ id: `S${i + 1}`, title: str(s.title), url: str(s.url), quote, note: str(s.note) })
    }
    try {
      saveJson(root, "research.json", { sources })
    } catch (err) {
      return jsonResult({ ok: false, total: sources.length, sources: [], error: `gagal menyimpan riset: ${(err as Error).message}` })
    }
    return jsonResult({
      ok: true,
      total: sources.length,
      sources: sources.map((s) => ({ id: s.id, title: s.title, url: s.url })),
    })
  }

  const outline = async (input: any) => {
    const raw = Array.isArray(input?.sections) ? input.sections : []
    if (!raw.length) return jsonResult({ ok: false, outline: [], warnings: [], error: "sections kosong" })
    if (raw.length > 30) return jsonResult({ ok: false, outline: [], warnings: [], error: "maksimal 30 bagian per outline" })
    const sections = raw.map((s: any) => ({
      heading: str(s?.heading),
      points: Array.isArray(s?.points) ? s.points.map((p: unknown) => str(p)).filter(Boolean) : [],
      sourceIds: Array.isArray(s?.sourceIds) ? s.sourceIds.map((p: unknown) => str(p)).filter(Boolean) : [],
    }))
    if (sections.some((s: { heading: string }) => !s.heading)) {
      return jsonResult({ ok: false, outline: sections, warnings: [], error: "ada bagian tanpa heading" })
    }
    const savedBrief = loadJson<{ thesis?: unknown; grounds?: unknown; warrant?: unknown; rebuttal?: unknown }>(root, "brief.json")
    const briefWarnings = savedBrief?.thesis
      ? toulminWarnings({ grounds: str(savedBrief.grounds), warrant: str(savedBrief.warrant), rebuttal: str(savedBrief.rebuttal) }).map((w) => ({
          section: "(brief)",
          ...w,
        }))
      : []
    const warnings = [
      ...briefWarnings,
      ...sections.flatMap((s: { heading: string; points: string[]; sourceIds: string[] }) => [
      ...(s.points.length === 0 ? [{ section: s.heading, type: "missing_points", message: "bagian ini belum punya poin konkret" }] : []),
      ...(s.sourceIds.length === 0 ? [{ section: s.heading, type: "missing_sources", message: "bagian ini belum menaut sumber [S#]" }] : []),
      ]),
    ]
    try {
      saveJson(root, "outline.json", { sections })
    } catch (err) {
      return jsonResult({ ok: false, outline: sections, warnings, error: `gagal menyimpan outline: ${(err as Error).message}` })
    }
    return jsonResult({ ok: true, outline: sections, warnings })
  }

  const clicheCheck = async (input: any) => {
    const text = str(input?.text)
    if (!text) return jsonResult({ ok: false, score: 0, issues: [], error: "text kosong" })
    const baseline = str(input?.baseline)
    if (baseline.length > 200000) {
      return jsonResult({ ok: false, score: 0, issues: [], error: "baseline terlalu panjang (maks 200000 char)" })
    }
    const compiled = compileClicheRules(loadJson<unknown>(root, "style.json"))
    const r = analyzeCliches(text, compiled.rules, baseline || undefined)
    return jsonResult({
      ok: true,
      score: r.score,
      issues: r.issues,
      ...(baseline ? { baselineSuppressed: r.suppressed ?? 0, baselineIssues: r.baselineIssues ?? 0 } : {}),
      ...(compiled.errors.length ? { ruleErrors: compiled.errors } : {}),
    })
  }

  const concreteCheck = async (input: any) => {
    const text = str(input?.text)
    if (!text) return jsonResult({ ok: false, score: 0, issues: [], error: "text kosong" })
    const r = analyzeConcrete(text)
    return jsonResult({ ok: true, score: r.score, issues: r.issues })
  }

  const factCheck = async (input: any) => {
    const text = str(input?.text)
    if (!text) return jsonResult({ ok: false, claims: [], issues: [], error: "text kosong" })
    let sources: FactSource[]
    if (Array.isArray(input?.sources) && input.sources.length) {
      sources = input.sources.map((s: any, i: number) => ({
        id: str(s?.id) || `S${i + 1}`,
        title: str(s?.title),
        url: str(s?.url),
        quote: str(s?.quote),
        note: str(s?.note),
      }))
    } else {
      const saved = loadJson<{ sources: FactSource[] }>(root, "research.json")
      sources = saved?.sources ?? []
    }
    if (!sources.length) {
      return jsonResult({
        ok: false,
        claims: [],
        issues: [],
        error: "belum ada sumber — panggil writer_research dulu atau sertakan sources pada panggilan ini",
      })
    }
    const r = analyzeFacts(text, sources)
    return jsonResult({ ok: true, claims: r.claims, issues: r.issues })
  }

  const voice = async (input: any) => {
    const samples = Array.isArray(input?.samples)
      ? input.samples.map((s: unknown) => str(s)).filter(Boolean)
      : []
    const text = str(input?.text)

    if (samples.length) {
      const statsList = samples.map((s: string) => textStats(s))
      const avg = (pick: (s: TextStats) => number) =>
        Math.round((statsList.reduce((a: number, s: TextStats) => a + pick(s), 0) / statsList.length) * 10) / 10
      const freq = new Map<string, number>()
      for (const s of statsList) for (const w of s.topWords) freq.set(w, (freq.get(w) ?? 0) + 1)
      const deltaFeatures = burrowsFeatures(samples)
      const profile = {
        samples: samples.length,
        avgSentenceWords: avg((s) => s.avgSentenceWords),
        avgParagraphWords: avg((s) => s.avgParagraphWords),
        topWords: [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w),
        deltaReady: deltaFeatures !== null,
        ...(deltaFeatures ? { deltaFeatures } : {}),
      }
      try {
        saveJson(root, "voice.json", profile)
      } catch (err) {
        return jsonResult({ ok: false, profile, deviations: [], error: `gagal menyimpan profil suara: ${(err as Error).message}` })
      }
      return jsonResult({ ok: true, profile, deviations: [] })
    }

    if (!text) return jsonResult({ ok: false, profile: null, deviations: [], error: "sertakan samples (untuk menyimpan profil) atau text (untuk dibandingkan)" })
    const profile = loadJson<{
      samples: number
      avgSentenceWords: number
      avgParagraphWords: number
      topWords: string[]
      deltaReady?: boolean
      deltaFeatures?: DeltaFeature[]
    }>(root, "voice.json")
    if (!profile) {
      return jsonResult({
        ok: false,
        profile: null,
        deviations: [],
        error: "belum ada profil suara — panggil writer_voice dengan samples tulisanmu dulu",
      })
    }
    const current = textStats(text)
    const deviations: { type: string; message: string }[] = []
    const pct = (cur: number, base: number) => (base > 0 ? (Math.abs(cur - base) / base) * 100 : 0)
    if (pct(current.avgSentenceWords, profile.avgSentenceWords) > 40) {
      deviations.push({
        type: "sentence_rhythm",
        message: `rata-rata kalimat ${current.avgSentenceWords} kata vs profil ${profile.avgSentenceWords} kata (deviasi >40%)`,
      })
    }
    if (pct(current.avgParagraphWords, profile.avgParagraphWords) > 60) {
      deviations.push({
        type: "paragraph_rhythm",
        message: `rata-rata paragraf ${current.avgParagraphWords} kata vs profil ${profile.avgParagraphWords} kata (deviasi >60%)`,
      })
    }
    if (profile.deltaReady && Array.isArray(profile.deltaFeatures) && profile.deltaFeatures.length) {
      const delta = burrowsDistance(profile.deltaFeatures, text)
      if (delta !== null && delta > 2) {
        deviations.push({
          type: "voice_distance",
          message: `jarak suara Burrows Delta-lite ${delta.toFixed(2)} terhadap profil (ambang 2.0) — pola kata fungsi draft jauh dari sampel`,
        })
      }
    }
    return jsonResult({ ok: true, profile, current, deviations })
  }

  return { brief, research, outline, clicheCheck, concreteCheck, factCheck, voice }
}

const clicheIssueSchema = {
  type: "object",
  properties: {
    line: { type: "number" },
    phrase: { type: "string" },
    type: { type: "string" },
  },
  required: ["line", "phrase", "type"],
  additionalProperties: false,
}

const concreteIssueSchema = {
  type: "object",
  properties: {
    line: { type: "number" },
    type: { type: "string" },
    text: { type: "string" },
  },
  required: ["line", "type", "text"],
  additionalProperties: false,
}

const sourceOutSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    url: { type: "string" },
  },
  required: ["id"],
  additionalProperties: true,
}

export default Plugin.define({
  id: "writer",
  async setup(ctx) {
    const options = resolveOptions(ctx.options as Record<string, unknown> | undefined)
    const loc = ctx.location as any
    const root: string = loc?.project?.canonical ?? loc?.directory ?? process.cwd()
    const state: State = {
      root: String(root),
      options,
      activeSessions: new Map(),
      storage: (ctx as any).storage,
    }

    if (!options.enabled) {
      console.log("[writer] nonaktif")
      return
    }
    console.log(
      `[writer] aktif (root=${state.root}, forceOn=${options.forceOn}, tools tersembunyi sampai niat menulis terdeteksi)`,
    )

    const tools = buildTools(state)

    const setActive = async (sessionID: string, value: boolean) => {
      state.activeSessions.set(sessionID, value)
      try {
        await state.storage?.set?.(`active:${sessionID}`, value)
      } catch {}
    }
    const isActive = async (sessionID: string): Promise<boolean> => {
      if (options.forceOn) return true
      const local = state.activeSessions.get(sessionID)
      if (local !== undefined) return local
      try {
        const stored = await state.storage?.get?.(`active:${sessionID}`)
        if (stored === true) {
          state.activeSessions.set(sessionID, true)
          return true
        }
      } catch {}
      return false
    }

    // Sembunyikan tool writer dari request model kecuali sesi ini sedang
    // dalam mode menulis (niat terdeteksi, /writer-on, atau forceOn).
    try {
      if (typeof ctx.session?.hook === "function") {
        await ctx.session.hook("context", async (event: any) => {
          const sessionID = String(event.sessionID ?? "")
          let active = await isActive(sessionID)
          if (!active) {
            const text = extractLatestUserText(event.messages)
            if (text && detectWriterIntent(text)) {
              active = true
              await setActive(sessionID, true)
            }
          }
          if (!active && event.tools && typeof event.tools === "object") {
            for (const key of Object.keys(event.tools)) {
              if (key.startsWith("writer_")) delete event.tools[key]
            }
          }
        })
      }
    } catch (err) {
      console.error("[writer] pendaftaran hook context dilewati:", err)
    }

    // Override manual di dalam sesi: /writer-on dan /writer-off.
    try {
      if (typeof ctx.command?.transform === "function") {
        await ctx.command.transform((editor: any) => {
          editor.add({
            name: "writer-on",
            description: "Aktifkan mode menulis untuk sesi ini (tool writer_* muncul pada request berikutnya)",
            execute: async ({ sessionID, prompt, delivery }: any) => {
              await setActive(String(sessionID), true)
              await ctx.session.prompt({
                ...prompt,
                sessionID,
                text: `Mode menulis aktif untuk sesi ini. Pakai tool writer_* (brief, research, outline, cek klise/kekonkretan/fakta, profil suara) untuk menulis tanpa AI slop.\n${prompt?.text ?? ""}`,
                delivery,
              })
            },
          })
          editor.add({
            name: "writer-off",
            description: "Nonaktifkan mode menulis untuk sesi ini (tool writer_* disembunyikan lagi)",
            execute: async ({ sessionID, prompt, delivery }: any) => {
              await setActive(String(sessionID), false)
              await ctx.session.prompt({
                ...prompt,
                sessionID,
                text: `Mode menulis nonaktif untuk sesi ini. Jangan pakai tool writer_*.\n${prompt?.text ?? ""}`,
                delivery,
              })
            },
          })
        })
      }
    } catch (err) {
      console.error("[writer] pendaftaran command dilewati:", err)
    }

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "writer",
        description:
          "Writer tools for articles: brief, research bank, outline, cliche/concrete/fact checks, and author voice profile — anti AI-slop, token-frugal",
      })
      editor.add({
        name: "brief",
        description:
          "Save the article brief: one debatable thesis (claim), audience, and goal — plus optional Toulmin elements (grounds, warrant, backing, qualifier, rebuttal). Missing grounds/warrant/rebuttal come back as warnings.",
        input: {
          type: "object",
          properties: {
            thesis: { type: "string", description: "One claim someone could disagree with (Toulmin claim)" },
            title: { type: "string" },
            audience: { type: "string", description: "Who this is for, concretely" },
            goal: { type: "string", description: "What the reader should think/do after reading" },
            grounds: { type: "string", description: "Evidence/data supporting the thesis" },
            warrant: { type: "string", description: "The reasoning that bridges grounds to the claim" },
            backing: { type: "string", description: "Support for the warrant (studies, principles, track record)" },
            qualifier: { type: "string", description: "Hedge/scope limits of the claim (when it holds)" },
            rebuttal: { type: "string", description: "Strongest likely counterargument and when it applies" },
          },
          required: ["thesis"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            brief: { type: "object", additionalProperties: true },
            warnings: { type: "array", items: { type: "object", additionalProperties: true } },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.brief,
      })
      editor.add({
        name: "research",
        description:
          "Save research sources with quotes into the project bank (.writer/research.json) and return only ids/titles/urls — quotes stay out of context.",
        input: {
          type: "object",
          properties: {
            sources: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  url: { type: "string" },
                  quote: { type: "string", description: "The exact supporting quote/passage (min 10 chars)" },
                  note: { type: "string" },
                },
                required: ["quote"],
                additionalProperties: false,
              },
            },
          },
          required: ["sources"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            total: { type: "number" },
            sources: { type: "array", items: sourceOutSchema },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.research,
      })
      editor.add({
        name: "outline",
        description:
          "Save an article outline; sections without concrete points or source links are returned as warnings.",
        input: {
          type: "object",
          properties: {
            sections: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  heading: { type: "string" },
                  points: { type: "array", items: { type: "string" } },
                  sourceIds: { type: "array", items: { type: "string" }, description: "Source ids like S1 from writer_research" },
                },
                required: ["heading"],
                additionalProperties: false,
              },
            },
          },
          required: ["sections"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            outline: { type: "array", items: { type: "object", additionalProperties: true } },
            warnings: { type: "array", items: { type: "object", additionalProperties: true } },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.outline,
      })
      editor.add({
        name: "cliche_check",
        description:
          "Scan draft text for AI-slop cliches and tells (generic openers, hedging transitions, em-dash density, repeated openers, rule-of-three lists, vague attribution — patterns per Wikipedia WP:AISIGNS, plus any custom rules in .writer/style.json). Returns a 0-100 score plus issues. With baseline (the original text), only NEW issues vs baseline are reported and score reflects kept issues.",
        input: {
          type: "object",
          properties: {
            text: { type: "string", description: "Draft text to scan" },
            baseline: { type: "string", description: "Optional original text: identical signals (type+phrase, line-insensitive, count-aware) are suppressed and counted in baselineSuppressed" },
          },
          required: ["text"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            score: { type: "number" },
            issues: { type: "array", items: clicheIssueSchema },
            baselineSuppressed: { type: "number" },
            baselineIssues: { type: "number" },
            ruleErrors: { type: "array", items: { type: "string" } },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.clicheCheck,
      })
      editor.add({
        name: "concrete_check",
        description:
          "Flag abstract claims that carry no number, name, date, example, or citation, and superlatives without evidence. Returns a concreteness score.",
        input: {
          type: "object",
          properties: { text: { type: "string", description: "Draft text to scan" } },
          required: ["text"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            score: { type: "number" },
            issues: { type: "array", items: concreteIssueSchema },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.concreteCheck,
      })
      editor.add({
        name: "fact_check",
        description:
          "Check claim-like sentences against the saved research bank (or sources given inline): supported only when cited [S#] exists or its numbers/terms appear in a source quote.",
        input: {
          type: "object",
          properties: {
            text: { type: "string", description: "Draft text to check" },
            sources: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  title: { type: "string" },
                  url: { type: "string" },
                  quote: { type: "string" },
                  note: { type: "string" },
                },
                additionalProperties: true,
              },
            },
          },
          required: ["text"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            claims: { type: "array", items: { type: "object", additionalProperties: true } },
            issues: { type: "array", items: concreteIssueSchema },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.factCheck,
      })
      editor.add({
        name: "voice",
        description:
          "Save an author voice profile from sample paragraphs, or compare a draft against the saved profile: rhythm (sentence/paragraph length) plus, when samples total 1500+ words, a Burrows Delta-lite function-word distance.",
        input: {
          type: "object",
          properties: {
            samples: { type: "array", items: { type: "string" }, description: "Your own paragraphs to learn the voice from" },
            text: { type: "string", description: "Draft text to compare against the saved profile" },
          },
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            profile: { type: "object", additionalProperties: true },
            current: { type: "object", additionalProperties: true },
            deviations: { type: "array", items: { type: "object", additionalProperties: true } },
            error: { type: "string" },
          },
          required: ["ok"],
          additionalProperties: true,
        },
        options: { namespace: "writer", codemode: true },
        execute: tools.voice,
      })
    })
  },
})
