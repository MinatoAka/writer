# Referensi tool terdaftar (generate)

> FILE INI DIGENERATE — jangan edit manual.
> Sumber kebenaran: registrasi tool di `src/index.ts` (`editor.add`).
> Regenerasi: `npm run docs:gen`. Pemeriksaan drift di CI: `npm run docs:check`.

Total tool terdaftar: 7.

## Daftar

| Tool | Deskripsi |
|---|---|
| `writer_brief` | Save the article brief: one debatable thesis (claim), audience, and goal — plus optional Toulmin elements (grounds, warrant, backing, qualif… |
| `writer_research` | Save research sources with quotes into the project bank (.writer/research.json) and return only ids/titles/urls — quotes stay out of context… |
| `writer_outline` | Save an article outline; sections without concrete points or source links are returned as warnings. |
| `writer_cliche_check` | Scan draft text for AI-slop cliches and tells (generic openers, hedging transitions, em-dash density, repeated openers, rule-of-three lists,… |
| `writer_concrete_check` | Flag abstract claims that carry no number, name, date, example, or citation, and superlatives without evidence. Returns a concreteness score… |
| `writer_fact_check` | Check claim-like sentences against the saved research bank (or sources given inline): supported only when cited [S#] exists or its numbers/t… |
| `writer_voice` | Save an author voice profile from sample paragraphs, or compare a draft against the saved profile: rhythm (sentence/paragraph length) plus, … |

## `writer_brief`

Save the article brief: one debatable thesis (claim), audience, and goal — plus optional Toulmin elements (grounds, warrant, backing, qualifier, rebuttal). Missing grounds/warrant/rebuttal come back as warnings.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `thesis` | string | ya | One claim someone could disagree with (Toulmin claim) |
| `title` | string |  |  |
| `audience` | string |  | Who this is for, concretely |
| `goal` | string |  | What the reader should think/do after reading |
| `grounds` | string |  | Evidence/data supporting the thesis |
| `warrant` | string |  | The reasoning that bridges grounds to the claim |
| `backing` | string |  | Support for the warrant (studies, principles, track record) |
| `qualifier` | string |  | Hedge/scope limits of the claim (when it holds) |
| `rebuttal` | string |  | Strongest likely counterargument and when it applies |

Output (properti teratas): `ok`, `brief`, `warnings`, `error`

## `writer_research`

Save research sources with quotes into the project bank (.writer/research.json) and return only ids/titles/urls — quotes stay out of context.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sources` | array<object> | ya |  |

Output (properti teratas): `ok`, `total`, `sources`, `error`

## `writer_outline`

Save an article outline; sections without concrete points or source links are returned as warnings.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sections` | array<object> | ya |  |

Output (properti teratas): `ok`, `outline`, `warnings`, `error`

## `writer_cliche_check`

Scan draft text for AI-slop cliches and tells (generic openers, hedging transitions, em-dash density, repeated openers, rule-of-three lists, vague attribution — patterns per Wikipedia WP:AISIGNS, plus any custom rules in .writer/style.json). Returns a 0-100 score plus issues. With baseline (the original text), only NEW issues vs baseline are reported and score reflects kept issues.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `text` | string | ya | Draft text to scan |
| `baseline` | string |  | Optional original text: identical signals (type+phrase, line-insensitive, count-aware) are suppressed and counted in baselineSuppressed |

Output (properti teratas): `ok`, `score`, `issues`, `baselineSuppressed`, `baselineIssues`, `ruleErrors`, `error`

## `writer_concrete_check`

Flag abstract claims that carry no number, name, date, example, or citation, and superlatives without evidence. Returns a concreteness score.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `text` | string | ya | Draft text to scan |

Output (properti teratas): `ok`, `score`, `issues`, `error`

## `writer_fact_check`

Check claim-like sentences against the saved research bank (or sources given inline): supported only when cited [S#] exists or its numbers/terms appear in a source quote.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `text` | string | ya | Draft text to check |
| `sources` | array<object> |  |  |

Output (properti teratas): `ok`, `claims`, `issues`, `error`

## `writer_voice`

Save an author voice profile from sample paragraphs, or compare a draft against the saved profile: rhythm (sentence/paragraph length) plus, when samples total 1500+ words, a Burrows Delta-lite function-word distance.

Input:

| Nama | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `samples` | array<string> |  | Your own paragraphs to learn the voice from |
| `text` | string |  | Draft text to compare against the saved profile |

Output (properti teratas): `ok`, `profile`, `current`, `deviations`, `error`
