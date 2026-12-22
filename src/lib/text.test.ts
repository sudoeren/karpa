import { describe, expect, it } from "vitest"
import { cleanTranslation, splitText } from "./text"

describe("cleanTranslation", () => {
  it("removes chatter around the translation", () => {
    for (const output of [
      "Here is the translation: Merhaba dünya",
      "Sure! Here's the Turkish translation:\n\nMerhaba dünya",
      "**Translation:** Merhaba dünya",
      "```\nMerhaba dünya\n```",
      '"Merhaba dünya"',
      "<think>easy</think>\nMerhaba dünya",
    ]) {
      expect(cleanTranslation(output, "Hello world")).toBe("Merhaba dünya")
    }
  })

  it("keeps real content that looks like chatter", () => {
    for (const [output, source] of [
      ["In Paris, we ate well.", "Paris'te iyi yedik."],
      ["Certainly he knew.", "Elbette biliyordu."],
      ["Translation: a history", "Çeviri: bir tarih"],
      ["```\nkod\n```", "```\ncode\n```"],
      ['"Merhaba"', '"Hello"'],
    ]) {
      expect(cleanTranslation(output, source)).toBe(output)
    }
  })
})

describe("splitText", () => {
  it("never loses a character", () => {
    const text = "Bir. İki! Üç?\n\nDört beş altı yedi.\n  - girinti\n\n\n".repeat(20)
    for (const max of [10, 50, 300, 100_000]) {
      const chunks = splitText(text, max)
      expect(chunks.join("")).toBe(text)
      expect(chunks.every((chunk) => chunk.length <= max)).toBe(true)
    }
  })
})
