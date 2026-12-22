import { copyText, translate as runEngine } from "@/lib/engine"
import { EngineError, type EngineEvent, type Tone } from "@/lib/engine-types"
import { addToHistory, type HistoryItem } from "@/lib/history"
import { AUTO } from "@/lib/languages"
import { prefs } from "@/lib/prefs"
import { createStore, useStore } from "@/lib/store"

export interface SourceFile {
  name: string
  size: number
}

interface TranslatorState {
  source: string
  output: string
  mode: "text" | "file"
  /** The chosen file in file mode, where `source` holds the file's contents. */
  file: SourceFile | null
  sourceLang: string
  targetLang: string
  detected: string | null
  tone: Tone
  busy: boolean
  thinking: boolean
  progress: { done: number; total: number } | null
  error: EngineError | null
  notice: "truncated" | "untranslated" | null
  /** The finished translation, ready to be starred. */
  finished: HistoryItem | null
}

const { sourceLang, targetLang } = prefs.get()

/** Outside React so a translation keeps running while you look at other pages. */
export const translator = createStore<TranslatorState>({
  source: "",
  output: "",
  mode: "text",
  file: null,
  sourceLang,
  targetLang,
  detected: null,
  tone: "standard",
  busy: false,
  thinking: false,
  progress: null,
  error: null,
  notice: null,
  finished: null,
})

export const useTranslator = () => useStore(translator)

let running: AbortController | null = null

export function applyEvent(state: { output: string }, event: EngineEvent): Partial<TranslatorState> {
  switch (event.type) {
    case "thinking":
      return { thinking: true }
    case "delta":
      return { output: state.output + event.text, thinking: false }
    case "replace":
      return { output: event.text, thinking: false }
    case "progress":
      return { progress: { done: event.done, total: event.total } }
  }
}

export async function startTranslation(options: { reword?: boolean } = {}): Promise<boolean> {
  const { mode, source, file, sourceLang, targetLang, tone, output } = translator.get()
  if (!source.trim() || (mode === "file" && !file)) return false
  running?.abort()
  const controller = new AbortController()
  running = controller
  translator.set({
    busy: true,
    thinking: false,
    output: "",
    progress: null,
    error: null,
    notice: null,
    finished: null,
  })

  const { provider, baseUrl, model, temperature, glossary } = prefs.get()
  // A newer run may have taken over the screen while this one winds down.
  const current = () => running === controller
  try {
    const result = await runEngine(
      { provider, baseUrl, model, temperature },
      {
        text: source,
        targetLanguage: targetLang,
        sourceLanguage: sourceLang === AUTO ? undefined : sourceLang,
        tone,
        glossary,
        fileName: file?.name,
        avoid: options.reword && !file ? output : undefined,
      },
      (event) => current() && translator.set(applyEvent(translator.get(), event)),
      controller.signal
    )
    if (!current()) return false
    const detected = result.detectedLanguage ?? translator.get().detected
    const item: HistoryItem = {
      id: crypto.randomUUID(),
      sourceText: source,
      translatedText: result.text,
      sourceLang: sourceLang === AUTO ? (detected ?? AUTO) : sourceLang,
      targetLang,
      timestamp: Date.now(),
      tone,
      mode,
      fileName: file?.name,
    }
    addToHistory(item)
    translator.set({
      output: result.text,
      detected,
      finished: item,
      notice: result.truncated ? "truncated" : result.untranslated > 0 ? "untranslated" : null,
    })
    return true
  } catch (error) {
    const engineError = EngineError.from(error)
    if (current() && engineError.code !== "cancelled") translator.set({ error: engineError })
    return false
  } finally {
    if (current()) {
      running = null
      translator.set({ busy: false, thinking: false })
    }
  }
}

export const cancelTranslation = () => running?.abort()

export function setSource(source: string) {
  translator.set({ source, error: null, ...(source ? {} : { output: "", detected: null, finished: null, notice: null }) })
}

export function clearAll() {
  cancelTranslation()
  translator.set({ file: null })
  setSource("")
}

/** Text waits while you look for a file; a chosen file is dropped on the way back. */
export function setMode(mode: "text" | "file") {
  if (mode === "text" && translator.get().file) clearAll()
  translator.set({ mode })
}

/** Change language or tone, and bring a finished translation up to date. */
export function changeTarget(patch: Partial<Pick<TranslatorState, "targetLang" | "tone">>) {
  const { finished, busy } = translator.get()
  translator.set(patch)
  // Files can take minutes, so those wait for the button.
  if (finished && !busy && !translator.get().file) void startTranslation()
}

export function openFile(file: SourceFile, contents: string) {
  clearAll()
  // A byte order mark would otherwise be sent to the model.
  translator.set({ mode: "file", file, source: contents.replace(/^\uFEFF/, "") })
}

export function openItem(item: HistoryItem) {
  cancelTranslation()
  translator.set({
    source: item.sourceText,
    output: item.translatedText,
    sourceLang: item.sourceLang,
    targetLang: item.targetLang,
    tone: item.tone ?? "standard",
    mode: item.fileName ? "file" : "text",
    file: item.fileName ? { name: item.fileName, size: new Blob([item.sourceText]).size } : null,
    detected: null,
    error: null,
    notice: null,
    progress: null,
    finished: item,
  })
}

/** Swap directions. With auto-detect, what was detected becomes the target. */
export function swapped(state: Pick<TranslatorState, "source" | "output" | "sourceLang" | "targetLang" | "detected" | "file">) {
  const from = state.sourceLang === AUTO ? state.detected : state.sourceLang
  if (!from || from === state.targetLang) return null
  const languages = { sourceLang: state.targetLang, targetLang: from, detected: null }
  if (state.file || !state.output) return languages
  return { ...languages, source: state.output, output: state.source }
}

export function swapLanguages() {
  const { busy } = translator.get()
  const next = swapped(translator.get())
  if (!busy && next) translator.set({ ...next, finished: null, notice: null, error: null })
}

export const copyOutput = () => copyText(translator.get().output)
