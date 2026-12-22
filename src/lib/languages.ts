export const AUTO = "Auto Detect"

/** Names are what prompts, saved history and language detection use. */
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "tr", name: "Turkish" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "ja", name: "Japanese" },
  { code: "zh", name: "Chinese" },
  { code: "ko", name: "Korean" },
  { code: "ar", name: "Arabic" },
  { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" },
  { code: "sv", name: "Swedish" },
  { code: "vi", name: "Vietnamese" },
  { code: "th", name: "Thai" },
  { code: "hi", name: "Hindi" },
  { code: "cs", name: "Czech" },
  { code: "ro", name: "Romanian" },
  { code: "uk", name: "Ukrainian" },
  { code: "el", name: "Greek" },
  { code: "hu", name: "Hungarian" },
  { code: "da", name: "Danish" },
  { code: "fi", name: "Finnish" },
  { code: "id", name: "Indonesian" },
  { code: "bn", name: "Bengali" },
] as const

export function languageCode(name: string): string | undefined {
  return LANGUAGES.find((language) => language.name === name)?.code
}

const displayNames = new Map<string, Intl.DisplayNames>()

/** The language's name in the interface language, e.g. "German" → "Almanca". */
export function languageLabel(name: string, locale: string): string {
  const code = languageCode(name)
  if (!code) return name
  let names = displayNames.get(locale)
  if (!names) {
    names = new Intl.DisplayNames([locale], { type: "language" })
    displayNames.set(locale, names)
  }
  const label = names.of(code) ?? name
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1)
}
