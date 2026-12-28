// Analisis teks deterministik untuk writer tools: pemecahan kalimat,
// deteksi klise khas AI, kekonkretan klaim, dan dukungan fakta dari
// sumber yang tersimpan. Semua heuristik — bukan vonis editor, tapi
// daftar temuan awal yang murah token.

export interface Sentence {
  text: string
  line: number
}

export function splitSentences(text: string): Sentence[] {
  const sentences: Sentence[] = []
  let start = 0
  const push = (end: number) => {
    const raw = text.slice(start, end)
    const trimmed = raw.trim()
    if (!trimmed) return
    const leading = raw.length - raw.trimStart().length
    const line = text.slice(0, start + leading).split("\n").length
    sentences.push({ text: trimmed, line })
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c !== "." && c !== "!" && c !== "?") continue
    const next = text[i + 1]
    if (next !== undefined && !/\s/.test(next)) continue
    push(i + 1)
    start = i + 1
  }
  if (start < text.length) push(text.length)
  return sentences
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length
}

export interface TextStats {
  sentences: number
  words: number
  paragraphs: number
  avgSentenceWords: number
  avgParagraphWords: number
  topWords: string[]
}

const STOPWORDS = new Set([
  "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "adalah", "ini", "itu", "tidak", "pada", "juga", "akan", "sudah", "lebih", "hingga", "sangat",
  "the", "a", "an", "and", "or", "of", "to", "in", "is", "are", "was", "were", "be", "been", "it", "its", "this", "that", "with", "for", "on", "as", "at", "by",
])

export function textStats(text: string): TextStats {
  const sentences = splitSentences(text)
  const words = text.split(/\s+/).filter(Boolean)
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim())
  const freq = new Map<string, number>()
  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, "")
    if (clean.length < 4 || STOPWORDS.has(clean)) continue
    freq.set(clean, (freq.get(clean) ?? 0) + 1)
  }
  const topWords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w)
  return {
    sentences: sentences.length,
    words: words.length,
    paragraphs: paragraphs.length,
    avgSentenceWords: sentences.length ? Math.round((words.length / sentences.length) * 10) / 10 : 0,
    avgParagraphWords: paragraphs.length ? Math.round(words.length / paragraphs.length) : 0,
    topWords,
  }
}

// --- cek klise --------------------------------------------------------------

export interface ClicheIssue {
  line: number
  phrase: string
  type: string
}

const CLICHES: { label: string; regex: RegExp }[] = [
  { label: "di era digital", regex: /di era digital/i },
  { label: "di era yang serba cepat", regex: /di era yang serba cepat/i },
  { label: "dalam dunia yang terus berkembang/berubah", regex: /dalam dunia yang (terus |semakin )?(berkembang|berubah)/i },
  { label: "tidak hanya… juga", regex: /tidak hanya\b[^.!?\n]*\bjuga\b/i },
  { label: "mari kita bahas/pelajari/selami", regex: /mari kita (bahas|pelajari|selami|kupass*)/i },
  { label: "penting untuk dicatat", regex: /penting untuk (dicatat|diingat|dipahami)/i },
  { label: "perlu diingat bahwa", regex: /perlu diingat bahwa/i },
  { label: "hal ini menunjukkan bahwa", regex: /hal ini menunjukkan bahwa/i },
  { label: "seiring dengan perkembangan/kemajuan", regex: /seiring dengan (perkembangan|kemajuan)/i },
  { label: "tanpa terkecuali", regex: /tanpa terkecuali/i },
  { label: "in today's digital age/world", regex: /\bin today'?s (digital )?(age|world)\b/i },
  { label: "it's important to note", regex: /\bit'?s important to note\b/i },
  { label: "it is worth noting", regex: /\bit is worth noting\b/i },
  { label: "in conclusion", regex: /\bin conclusion\b/i },
  { label: "when it comes to", regex: /\bwhen it comes to\b/i },
  { label: "delve into", regex: /\bdelve into\b/i },
  { label: "tapestry of", regex: /\btapestry of\b/i },
  { label: "ever-evolving", regex: /\bever-evolving\b/i },
  // Pola dari katalog komunitas Wikipedia "Signs of AI writing" (WP:AISIGNS):
  // penekanan kepentingan generik, atribusi kabur, paralelisme negatif,
  // dan klausa -ing yang meneguhkan makna di akhir kalimat.
  { label: "bukan sekadar… melainkan", regex: /\bbukan sekadar\b[^.!?\n]*\bmelainkan\b/i },
  { label: "lebih dari sekadar", regex: /\blebih dari sekadar\b/i },
  { label: "tidak dapat dipungkiri", regex: /\btidak (dapat|bisa) dipungkiri\b/i },
  { label: "atribusi kabur (para ahli mengatakan)", regex: /\bpara ahli (mengatakan|berpendapat|menyebutkan)\b/i },
  { label: "menunjukkan/membuktikan betapa", regex: /\b(menunjukkan|membuktikan) betapa\b/i },
  { label: "tonggak/momen penting", regex: /\b(tonggak|momen) penting\b/i },
  { label: "klausa -ing penekanan makna (reflecting…)", regex: /,\s*(reflecting|showcasing|highlighting|underscoring|emphasizing|symbolizing|demonstrating|signaling)\b/i },
  { label: "plays a pivotal/crucial role", regex: /\bplays? (a|an) (pivotal|crucial|vital|key) role\b/i },
  { label: "stands as a testament", regex: /\bstands? as a testament\b/i },
  { label: "in the realm of", regex: /\bin the realm of\b/i },
  { label: "navigate the landscape", regex: /\bnavigat\w+ the landscape\b/i },
]

// Aturan klise kustom dari .writer/style.json (pola gaya textlint/Vale:
// aturan adalah data, bukan kode). Format: { "cliches": [{ "label",
// "pattern" }] } — pattern adalah sumber regex (tanpa flag: selalu
// case-insensitive). Aturan tidak valid dilaporkan, tidak dilempar.
export interface ClicheRule {
  label: string
  regex: RegExp
}

export function compileClicheRules(raw: unknown): { rules: ClicheRule[]; errors: string[] } {
  const rules: ClicheRule[] = []
  const errors: string[] = []
  const list = (raw as { cliches?: unknown } | undefined)?.cliches
  if (list === undefined) return { rules, errors }
  if (!Array.isArray(list)) {
    errors.push("format style.json tidak dikenal — harapkan {\"cliches\":[{\"label\":...,\"pattern\":...}]}")
    return { rules, errors }
  }
  list.slice(0, 100).forEach((item: any, idx: number) => {
    const label = typeof item?.label === "string" && item.label.trim() ? item.label.trim().slice(0, 80) : `aturan ke-${idx + 1}`
    const pattern = typeof item?.pattern === "string" ? item.pattern : ""
    if (!pattern || pattern.length > 500) {
      errors.push(`aturan "${label}": pattern kosong atau >500 karakter`)
      return
    }
    try {
      rules.push({ label, regex: new RegExp(pattern, "i") })
    } catch (err) {
      errors.push(`aturan "${label}": regex tidak valid — ${(err as Error).message}`)
    }
  })
  if (list.length > 100) errors.push(`aturan ke-101+ diabaikan (maks 100 aturan kustom)`)
  return { rules, errors }
}

const TRANSITIONS = /\b(furthermore|moreover|additionally|selanjutnya|selain itu)\b/gi

function collectClicheIssues(text: string, extraRules: ClicheRule[] = []): ClicheIssue[] {
  const issues: ClicheIssue[] = []
  const lines = text.split("\n")
  lines.forEach((line, idx) => {
    for (const c of CLICHES) {
      if (c.regex.test(line)) issues.push({ line: idx + 1, phrase: c.label, type: "cliche" })
    }
    for (const c of extraRules) {
      if (c.regex.test(line)) issues.push({ line: idx + 1, phrase: c.label, type: "custom_cliche" })
    }
  })

  // Rule of three (WP:AISIGNS): satu enumerasi tiga unsur itu sah;
  // yang dicurigai adalah kebiasaannya — jadi hanya dilaporkan bila
  // pola "a, b, dan c" muncul berulang dalam satu dokumen.
  const triads = [...text.matchAll(/[\p{L}][\p{L}-]*,\s*[\p{L}][\p{L}-]*,\s*(dan|serta|and)\s+[\p{L}][\p{L}-]*/giu)]
  if (triads.length >= 3) {
    issues.push({
      line: text.slice(0, triads[0].index).split("\n").length,
      phrase: `daftar tiga unsur "a, b, dan c" ×${triads.length} (rule of three)`,
      type: "rule_of_three",
    })
  }

  const words = Math.max(1, text.split(/\s+/).filter(Boolean).length)
  const transitionHits = [...text.matchAll(TRANSITIONS)]
  const threshold = Math.max(3, Math.floor(words / 300))
  if (transitionHits.length > threshold) {
    for (const h of transitionHits.slice(threshold)) {
      issues.push({ line: text.slice(0, h.index).split("\n").length, phrase: h[0], type: "transition_overuse" })
    }
  }

  const emDashCount = (text.match(/—|--/g) ?? []).length
  if (words >= 100 && emDashCount / words > 0.008) {
    issues.push({ line: 1, phrase: `em dash ${emDashCount}× (${((emDashCount / words) * 1000).toFixed(1)}/1000 kata)`, type: "em_dash_density" })
  }

  const openers = new Map<string, { count: number; line: number }>()
  for (const s of splitSentences(text)) {
    const key = s.text.toLowerCase().replace(/[^\p{L}\s]/gu, "").split(/\s+/).slice(0, 3).join(" ")
    if (key.length < 8) continue
    const cur = openers.get(key) ?? { count: 0, line: s.line }
    cur.count++
    openers.set(key, cur)
  }
  for (const [key, v] of openers) {
    if (v.count >= 3) issues.push({ line: v.line, phrase: `"${key}…" ×${v.count}`, type: "repeated_opener" })
  }

  issues.sort((a, b) => a.line - b.line)
  return issues
}

/**
 * Analisis klise dengan baseline opsional (pola text check --baseline
 * PolishUp): bila baseline diberikan, isu yang sinyalnya (type+phrase,
 * tanpa nomor baris) sudah ada di baseline ditekan — hanya sinyal baru
 * terhadap teks asal yang dilaporkan, dan skor dihitung dari yang
 * tersisa. Pencocokan count-aware: baseline dengan satu kemunculan
 * menekan satu kemunculan di teks.
 */
export function analyzeCliches(
  text: string,
  extraRules: ClicheRule[] = [],
  baselineText?: string,
): { score: number; issues: ClicheIssue[]; suppressed?: number; baselineIssues?: number } {
  const all = collectClicheIssues(text, extraRules)
  let pool = all
  if (baselineText !== undefined) {
    const base = collectClicheIssues(baselineText, extraRules)
    const remaining = new Map<string, number>()
    for (const b of base) {
      const k = `${b.type}|${b.phrase}`
      remaining.set(k, (remaining.get(k) ?? 0) + 1)
    }
    pool = []
    for (const issue of all) {
      const k = `${issue.type}|${issue.phrase}`
      const left = remaining.get(k) ?? 0
      if (left > 0) remaining.set(k, left - 1)
      else pool.push(issue)
    }
    return {
      score: Math.max(0, 100 - pool.length * 5),
      issues: pool.slice(0, 20),
      suppressed: all.length - pool.length,
      baselineIssues: base.length,
    }
  }
  return { score: Math.max(0, 100 - pool.length * 5), issues: pool.slice(0, 20) }
}

// --- cek kekonkretan --------------------------------------------------------

export interface ConcreteIssue {
  line: number
  type: string
  text: string
}

const SUPERLATIVES =
  /(paling (baik|efektif|cepat|penting|populer)|terbaik|terpopuler|sangat (penting|efektif|berpengaruh|besar)|secara signifikan|significantly|game-changer|revolusioner)/i

function hasConcreteMarker(sentence: string): boolean {
  if (/\d/.test(sentence)) return true
  if (/\bS\d+\b|\[\d+\]/.test(sentence)) return true
  if (/\b(misalnya|contohnya|for example|e\.g\.)\b/i.test(sentence)) return true
  // nama diri di tengah kalimat: kata berkapital selain kata pertama
  const words = sentence.split(/\s+/)
  return words.slice(1).some((w) => /^\p{Lu}[\p{L}]+$/u.test(w.replace(/[^\p{L}]/gu, "")))
}

export function analyzeConcrete(text: string): { score: number; issues: ConcreteIssue[] } {
  const sentences = splitSentences(text)
  const issues: ConcreteIssue[] = []
  let concrete = 0
  for (const s of sentences) {
    const words = wordCount(s.text)
    const marked = hasConcreteMarker(s.text)
    if (marked) concrete++
    else if (words >= 8) {
      issues.push({ line: s.line, type: "abstract_claim", text: s.text.slice(0, 120) })
    }
    if (SUPERLATIVES.test(s.text) && !/\d/.test(s.text) && !/\bS\d+\b/.test(s.text)) {
      issues.push({ line: s.line, type: "unsupported_superlative", text: s.text.slice(0, 120) })
    }
  }
  const score = sentences.length ? Math.round((concrete / sentences.length) * 100) : 100
  return { score, issues: issues.slice(0, 20) }
}

// --- cek fakta ---------------------------------------------------------------

export interface FactSource {
  id: string
  title?: string
  url?: string
  quote: string
  note?: string
}

export interface FactClaim {
  line: number
  text: string
  status: "supported" | "unsupported"
}

const CLAIM_HINT =
  /(\d|%|rp\b|usd\b|meningkat|menurun|menyebabkan|karena|terbukti|membuktikan|mengakibatkan|menurut|menurut data|studi|penelitian)/i

const CLAIM_STOPWORDS = new Set([...STOPWORDS, "menurut", "data", "studi", "penelitian", "karena", "menyebabkan"])

function contentTokens(s: string): Set<string> {
  const toks = new Set<string>()
  for (const w of s.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) ?? []) {
    if (!CLAIM_STOPWORDS.has(w)) toks.add(w)
  }
  return toks
}

export function analyzeFacts(
  text: string,
  sources: FactSource[],
): { claims: FactClaim[]; issues: ConcreteIssue[] } {
  const byId = new Map(sources.map((s) => [s.id, s]))
  const corpus = sources.map((s) => `${s.title ?? ""} ${s.quote} ${s.note ?? ""}`).join("\n").toLowerCase()
  const claims: FactClaim[] = []
  const issues: ConcreteIssue[] = []

  for (const s of splitSentences(text)) {
    if (!CLAIM_HINT.test(s.text)) continue
    if (claims.length >= 20) break
    const cited = [...s.text.matchAll(/\[?(S\d+)\]?/g)].map((m) => m[1])
    let status: FactClaim["status"] = "unsupported"
    if (cited.length > 0) {
      status = cited.every((id) => byId.has(id)) ? "supported" : "unsupported"
    } else {
      const numbers = s.text.match(/\d+(?:[.,]\d+)?/g) ?? []
      const numbersOk = numbers.every((n) => corpus.includes(n))
      const toks = contentTokens(s.text)
      let overlap = 0
      for (const t of toks) if (corpus.includes(t)) overlap++
      if (numbersOk && overlap >= 2) status = "supported"
    }
    claims.push({ line: s.line, text: s.text.slice(0, 160), status })
    if (status === "unsupported") {
      issues.push({ line: s.line, type: "unsupported_claim", text: s.text.slice(0, 160) })
    }
  }
  return { claims, issues }
}

// --- jarak suara Burrows' Delta (lite) --------------------------------------
// Metode klasik stilometri (Burrows 2002; paket `stylo`): profil penulis
// adalah frekuensi relatif kata fungsi terbanyak; jarak teks baru adalah
// rata-rata |z-score| per kata fungsi terhadap mean/sd profil. Lite di
// sini: fitur dibatasi daftar kata fungsi tetap (ID+EN), profil dibangun
// dari potongan 500 kata, dan hanya "siap" bila sampel total ≥1.500 kata
// (ambang reliabilitas kasar Burrows) — di bawah itu kembalikan null
// secara jujur daripada jarak yang tidak bermakna.

export const FUNCTION_WORDS = [
  "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "adalah", "ini", "itu", "tidak", "pada", "juga", "akan", "sudah", "lebih", "bukan", "karena", "oleh", "sebagai", "dalam", "saya", "kita", "kami", "mereka", "dia", "anda",
  "the", "of", "and", "to", "a", "in", "is", "was", "were", "for", "on", "with", "as", "by", "that", "this", "it", "are",
]

export interface DeltaFeature {
  word: string
  mean: number
  sd: number
}

const FUNCTION_WORD_SET = new Set(FUNCTION_WORDS)
const DELTA_MIN_WORDS = 1500
const DELTA_CHUNK_WORDS = 500

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}]+/gu) ?? []
}

function functionWordFreqs(words: string[]): Map<string, number> {
  const freq = new Map<string, number>()
  if (!words.length) return freq
  for (const w of words) {
    if (FUNCTION_WORD_SET.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1)
  }
  for (const [w, c] of freq) freq.set(w, c / words.length)
  return freq
}

export function burrowsFeatures(samples: string[]): DeltaFeature[] | null {
  const tokens = samples.flatMap(tokenizeWords)
  if (tokens.length < DELTA_MIN_WORDS) return null
  const vectors: Array<Map<string, number>> = []
  for (let i = 0; i + DELTA_CHUNK_WORDS <= tokens.length; i += DELTA_CHUNK_WORDS) {
    vectors.push(functionWordFreqs(tokens.slice(i, i + DELTA_CHUNK_WORDS)))
  }
  if (vectors.length < 3) return null
  const features: DeltaFeature[] = []
  for (const w of FUNCTION_WORD_SET) {
    const values = vectors.map((v) => v.get(w) ?? 0)
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
    if (sd > 0) features.push({ word: w, mean, sd })
  }
  return features.length ? features : null
}

export function burrowsDistance(features: DeltaFeature[], text: string): number | null {
  if (!features.length) return null
  const words = tokenizeWords(text)
  if (!words.length) return null
  const freq = functionWordFreqs(words)
  let sum = 0
  let counted = 0
  for (const f of features) {
    sum += Math.abs((freq.get(f.word) ?? 0) - f.mean) / f.sd
    counted++
  }
  return counted ? sum / counted : null
}
