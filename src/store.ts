import * as fs from "node:fs"
import * as path from "node:path"

// Penyimpanan bahan tulisan di folder proyek: .writer/brief.json,
// research.json, outline.json, voice.json. Folder ini milik user —
// bisa diedit manual, dan di-gitignore oleh writer (.writer/ di .gitignore
// repo writer sendiri tidak berlaku di proyek user; tambahkan di proyeknya).

const DIR = ".writer"

function dir(root: string): string {
  return path.join(path.resolve(root), DIR)
}

export function saveJson(root: string, name: string, data: unknown): void {
  fs.mkdirSync(dir(root), { recursive: true })
  const file = path.join(dir(root), name)
  const tmp = `${file}.tmp-${process.pid}`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8")
  fs.renameSync(tmp, file)
}

export function loadJson<T>(root: string, name: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir(root), name), "utf8")) as T
  } catch {
    return undefined
  }
}
