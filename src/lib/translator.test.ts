import { describe, expect, it } from "vitest"
import { isRefinement, readItems, type HistoryItem } from "./history"
import { AUTO } from "./languages"
import { readLegacy } from "./prefs"
import { staysLocal } from "./providers"
import { applyEvent, swapped } from "./translator"
import { translations } from "./translations"

const item = (patch: Partial<HistoryItem>): HistoryItem => ({
  id: "1",
  sourceText: "Hello",
  translatedText: "Merhaba",
  sourceLang: "English",
  targetLang: "Turkish",
  timestamp: 1000,
  mode: "text",
  ...patch,
})

describe("streaming", () => {
  it("builds the output from events", () => {
    let output = ""
    for (const event of [
      { type: "delta", text: "Mer" },
      { type: "delta", text: "haba" },
      { type: "replace", text: "Merhaba." },
    ] as const) {
      output = applyEvent({ output }, event).output ?? output
    }
    expect(output).toBe("Merhaba.")
  })
})

describe("swapping languages", () => {
  const state = { source: "Hello", output: "Merhaba", sourceLang: AUTO, targetLang: "Turkish", detected: "English", file: null }

  it("uses the detected language", () => {
    expect(swapped(state)).toMatchObject({ source: "Merhaba", output: "Hello", sourceLang: "Turkish", targetLang: "English" })
  })

  it("does nothing when the source language is unknown", () => {
    expect(swapped({ ...state, detected: null })).toBeNull()
  })

  it("keeps the text when there is no translation yet", () => {
    expect(swapped({ ...state, output: "" })).not.toHaveProperty("source")
  })
})

describe("history", () => {
  it("merges live typing into one entry", () => {
    expect(isRefinement(item({}), item({ sourceText: "Hello wor", timestamp: 2000 }))).toBe(true)
    expect(isRefinement(item({}), item({ sourceText: "Bye", timestamp: 2000 }))).toBe(false)
    expect(isRefinement(item({}), item({ sourceText: "Hello!", timestamp: 999_999 }))).toBe(false)
    expect(isRefinement(undefined, item({}))).toBe(false)
  })

  it("ignores damaged entries in imported data", () => {
    expect(readItems([item({}), null, 3, { sourceText: "x" }])).toHaveLength(1)
    expect(readItems("nope")).toEqual([])
  })
})

describe("settings from Karpa 1.x", () => {
  it("are carried over", () => {
    const old: Record<string, string> = {
      "karpa-language": "tr",
      "karpa-onboarding-completed": "true",
      "llm-provider": "ollama",
      "llm-api-url": "http://localhost:11434",
      "llm-temperature": "0",
      "lm-studio-model": "gemma",
    }
    expect(readLegacy((key) => old[key] ?? null)).toEqual({
      language: "tr",
      onboarded: true,
      provider: "ollama",
      baseUrl: "http://localhost:11434",
      temperature: 0,
      model: "gemma",
    })
  })
})

describe("the privacy badge", () => {
  it("only claims local when it is", () => {
    expect(staysLocal("lmstudio", "http://localhost:1234")).toBe(true)
    expect(staysLocal("custom", "http://192.168.1.4:8080")).toBe(true)
    expect(staysLocal("custom", "https://api.example.com")).toBe(false)
    expect(staysLocal("custom", "http://10.evil.com")).toBe(false)
    expect(staysLocal("openai", "http://localhost")).toBe(false)
  })
})

describe("translations", () => {
  it("fill every string in every language", () => {
    const keys = Object.keys(translations.en).sort()
    for (const strings of Object.values(translations)) {
      expect(Object.keys(strings).sort()).toEqual(keys)
      expect(Object.values(strings).every((value) => value.trim())).toBe(true)
    }
  })
})
