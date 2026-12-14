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
]

const TRANSITIONS = /\b(furthermore|moreover|additionally|selanjutnya|selain itu)\b/gi

export function analyzeCliches(text: string): { score: number; issues: ClicheIssue[] } {
  const issues: ClicheIssue[] = []
  const lines = text.split("\n")
  lines.forEach((line, idx) => {
    for (const c of CLICHES) {
      if (c.regex.test(line)) issues.push({ line: idx + 1, phrase: c.label, type: "cliche" })
    }
  })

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
  return { score: Math.max(0, 100 - issues.length * 5), issues: issues.slice(0, 20) }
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
