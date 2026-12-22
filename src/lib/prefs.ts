import { PROVIDERS, type ProviderType } from "@/lib/providers"
import { createStore, useStore } from "@/lib/store"
import { translations, type Language } from "@/lib/translations"
import { readJSON, writeJSON } from "@/lib/utils"

export interface Term {
  from: string
  to: string
}

export interface Prefs {
  language: Language
  onboarded: boolean
  provider: ProviderType
  baseUrl: string
  model: string
  temperature: number
  /** The pair to start with. */
  sourceLang: string
  targetLang: string
  recentLangs: string[]
  glossary: Term[]
  /** Translate while typing. */
  live: boolean
  notify: boolean
  sound: boolean
  shortcut: boolean
}

export const SHORTCUT = "CommandOrControl+Alt+K"
const KEY = "karpa-prefs"

function systemLanguage(): Language {
  const code = typeof navigator === "undefined" ? "en" : navigator.language.slice(0, 2)
  return code in translations ? (code as Language) : "en"
}

function defaults(): Prefs {
  const language = systemLanguage()
  return {
    language,
    onboarded: false,
    provider: "lmstudio",
    baseUrl: PROVIDERS.lmstudio.defaultUrl,
    model: "",
    temperature: 0.2,
    sourceLang: "Auto Detect",
    targetLang: language === "en" ? "Spanish" : "English",
    recentLangs: [],
    glossary: [],
    live: false,
    notify: false,
    sound: false,
    shortcut: false,
  }
}

/** Settings written by Karpa 1.x, one localStorage key each. */
export function readLegacy(get: (key: string) => string | null): Partial<Prefs> {
  const legacy: Partial<Prefs> = {}
  const language = get("karpa-language")
  if (language && language in translations) legacy.language = language as Language
  if (get("karpa-onboarding-completed") === "true") legacy.onboarded = true
  const provider = get("llm-provider")
  if (provider && provider in PROVIDERS) legacy.provider = provider as ProviderType
  const url = get("llm-api-url") ?? get("lm-studio-url")
  if (url) legacy.baseUrl = url
  const model = get("llm-model") ?? get("lm-studio-model")
  if (model) legacy.model = model
  const temperature = parseFloat(get("llm-temperature") ?? get("lm-studio-temperature") ?? "")
  if (Number.isFinite(temperature)) legacy.temperature = temperature
  const target = get("karpa-target-language")
  if (target) legacy.targetLang = target
  if (get("karpa-notifications") === "true") {
    legacy.notify = true
    legacy.sound = get("karpa-notification-sound") !== "false"
  }
  return legacy
}

function load(): Prefs {
  if (typeof window === "undefined") return defaults()
  const saved = readJSON<Partial<Prefs> | null>(KEY, null)
  return { ...defaults(), ...(saved ?? readLegacy((key) => localStorage.getItem(key))) }
}

export const prefs = createStore<Prefs>(load(), (state) => writeJSON(KEY, state))

export const usePrefs = () => useStore(prefs)

export function useLanguage() {
  const { language } = usePrefs()
  return { language, t: translations[language] }
}

/** Remember the last few languages, most recent first. */
export function rememberLanguage(name: string) {
  const { recentLangs } = prefs.get()
  prefs.set({ recentLangs: [name, ...recentLangs.filter((l) => l !== name)].slice(0, 4) })
}
