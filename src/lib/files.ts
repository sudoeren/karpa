import { languageCode } from "@/lib/languages"

const EXTENSIONS = ["txt", "md", "json", "csv", "tsv", "srt", "vtt", "html", "xml", "js", "ts", "py", "css"]
export const ACCEPT = EXTENSIONS.map((extension) => `.${extension}`).join(",")
const MAX_BYTES = 5 * 1024 * 1024

export const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "")

export function checkFile(file: { name: string; size: number; type: string }): "unsupportedFile" | "fileTooLarge" | null {
  if (!EXTENSIONS.includes(extensionOf(file.name)) && !file.type.startsWith("text/")) return "unsupportedFile"
  return file.size > MAX_BYTES ? "fileTooLarge" : null
}

/** "film.srt" → "film.tr.srt" */
export function translatedName(name: string, targetLang: string): string {
  const code = languageCode(targetLang) ?? "translated"
  const dot = name.lastIndexOf(".")
  return dot > 0 ? `${name.slice(0, dot)}.${code}${name.slice(dot)}` : `${name}.${code}`
}

export function formatSize(bytes: number, locale: string): string {
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, "kilobyte"] : [bytes / 1024 / 1024, "megabyte"]
  return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 1 }).format(value)
}
