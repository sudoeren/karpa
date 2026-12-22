/** Split on paragraph, line, sentence or word boundaries without losing a character. */
export function splitText(text: string, max: number): string[] {
  const chunks: string[] = []
  let rest = text
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const cut =
      ["\n\n", "\n", ". ", "。", " "]
        .map((separator) => {
          const index = window.lastIndexOf(separator)
          return index < 0 ? 0 : index + separator.length
        })
        .find((index) => index > max / 3) ?? max
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest) chunks.push(rest)
  return chunks
}

/**
 * Remove wrapping that some models add. Each rule checks the source first, so
 * text that really contains a label, quotes or a code fence is left alone.
 */
export function cleanTranslation(output: string, source: string): string {
  let text = output.replace(/^\s*<think>[\s\S]*?(<\/think>|$)/, "").trim()
  const original = source.trim()
  if (!/^[^\n]{0,90}[:：]/.test(original)) {
    text = text.replace(
      /^(?:(?:sure|certainly|of course)[,!.]?\s*)?(?:here(?:'s| is)[^\n:]{0,40}translation[^\n:]{0,40}|\**(?:translation|çeviri|işte çeviri)\**)\s*:\**\s*/i,
      ""
    )
  }
  if (!original.startsWith("```")) {
    text = text.replace(/^```\w*\n([\s\S]*?)\n?```$/, "$1")
  }
  if (!/^["'“]/.test(original)) {
    text = text.replace(/^"([^"]+)"$/, "$1").replace(/^“([^“”]+)”$/, "$1")
  }
  return text.trim()
}
