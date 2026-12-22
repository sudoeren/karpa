import { library, readItems, replaceAll } from "@/lib/history"
import { prefs, type Prefs, type Term } from "@/lib/prefs"

/** Preferences worth moving to another computer. The engine is set up per machine. */
type Portable = Pick<Prefs, "glossary" | "language" | "targetLang" | "live">

export function exportBackup(): string {
  const { history, favorites } = library.get()
  const { glossary, language, targetLang, live } = prefs.get()
  const settings: Portable = { glossary, language, targetLang, live }
  return JSON.stringify({ app: "karpa", version: 2, history, favorites, settings }, null, 2)
}

const isTerm = (term: Term | null) => typeof term?.from === "string" && typeof term.to === "string"

/** Accepts backups from Karpa 1.x and 2.x. Returns false for anything else. */
export function importBackup(json: string): boolean {
  let data: { history?: unknown; favorites?: unknown; settings?: { glossary?: unknown } }
  try {
    data = JSON.parse(json)
  } catch {
    return false
  }
  if (!Array.isArray(data?.history) && !Array.isArray(data?.favorites)) return false
  replaceAll("history", readItems(data.history))
  replaceAll("favorites", readItems(data.favorites))
  const glossary = data.settings?.glossary
  if (Array.isArray(glossary)) prefs.set({ glossary: glossary.filter(isTerm) })
  return true
}
