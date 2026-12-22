import { createStore, useStore } from "@/lib/store"
import type { Tone } from "@/lib/engine-types"
import { readJSON, writeJSON } from "@/lib/utils"

export interface HistoryItem {
  id: string
  sourceText: string
  translatedText: string
  sourceLang: string
  targetLang: string
  timestamp: number
  tone?: Tone
  mode?: "text" | "file"
  fileName?: string
}

interface Library {
  history: HistoryItem[]
  favorites: HistoryItem[]
}

const KEYS = { history: "translation-history", favorites: "translation-favorites" } as const
const LIMIT = 300

function isItem(value: unknown): value is HistoryItem {
  const item = value as HistoryItem | null
  return (
    typeof item?.sourceText === "string" &&
    typeof item.translatedText === "string" &&
    typeof item.targetLang === "string" &&
    typeof item.timestamp === "number"
  )
}

export function readItems(value: unknown): HistoryItem[] {
  return Array.isArray(value) ? value.filter(isItem).map((i) => ({ ...i, id: String(i.id) })) : []
}

export const library = createStore<Library>({
  history: readItems(readJSON(KEYS.history, [])),
  favorites: readItems(readJSON(KEYS.favorites, [])),
})

export const useLibrary = () => useStore(library)

function save(kind: keyof Library, items: HistoryItem[]) {
  let kept = items
  // Storage is limited; let go of the oldest history rather than lose the newest.
  while (!writeJSON(KEYS[kind], kept) && kind === "history" && kept.length > 1) {
    kept = kept.slice(0, Math.floor(kept.length / 2))
  }
  library.set({ [kind]: kept })
}

/** Live typing refines one entry instead of adding one per pause. */
export function isRefinement(previous: HistoryItem | undefined, next: HistoryItem): boolean {
  if (!previous || previous.mode !== next.mode || previous.targetLang !== next.targetLang) return false
  const [a, b] = [previous.sourceText.trim(), next.sourceText.trim()]
  return next.timestamp - previous.timestamp < 120_000 && (a.startsWith(b) || b.startsWith(a))
}

export function addToHistory(item: HistoryItem) {
  const { history } = library.get()
  const rest = isRefinement(history[0], item) ? history.slice(1) : history
  save("history", [item, ...rest].slice(0, LIMIT))
}

export const sameTranslation = (a: HistoryItem, b: HistoryItem) =>
  a.sourceText === b.sourceText && a.translatedText === b.translatedText

/** Returns whether the item is a favorite afterwards. */
export function toggleFavorite(item: HistoryItem): boolean {
  const { favorites } = library.get()
  const rest = favorites.filter((favorite) => !sameTranslation(favorite, item))
  const added = rest.length === favorites.length
  save("favorites", added ? [item, ...favorites] : rest)
  return added
}

export const removeItem = (kind: keyof Library, id: string) =>
  save(kind, library.get()[kind].filter((item) => item.id !== id))

export const replaceAll = (kind: keyof Library, items: HistoryItem[]) => save(kind, items)
