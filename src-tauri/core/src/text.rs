/// A piece of text to translate plus the exact whitespace around it, which is
/// put back untouched so layout never depends on the model.
#[derive(Debug, PartialEq)]
pub struct Chunk<'a> {
    pub lead: &'a str,
    pub body: &'a str,
    pub tail: &'a str,
}

impl<'a> Chunk<'a> {
    fn new(raw: &'a str) -> Self {
        let start = raw.len() - raw.trim_start().len();
        let end = raw.trim_end().len().max(start);
        Self { lead: &raw[..start], body: &raw[start..end], tail: &raw[end..] }
    }
}

/// Split into chunks of at most `max` bytes, preferring paragraph, then line,
/// then sentence, then word boundaries. Concatenating every
/// `lead + body + tail` gives back the input exactly.
pub fn split(text: &str, max: usize) -> Vec<Chunk<'_>> {
    let mut chunks = Vec::new();
    let mut rest = text;
    while rest.len() > max {
        let cut = cut_point(rest, max);
        let (head, tail) = rest.split_at(cut);
        chunks.push(Chunk::new(head));
        rest = tail;
    }
    if !rest.is_empty() {
        chunks.push(Chunk::new(rest));
    }
    chunks
}

fn cut_point(text: &str, max: usize) -> usize {
    let window = &text[..floor_char_boundary(text, max)];
    // A boundary in the first third would make needlessly tiny chunks.
    let min = window.len() / 3;
    let last = |needle: &str| window.rfind(needle).map(|i| i + needle.len()).filter(|i| *i > min);
    let sentence = || {
        [". ", "! ", "? ", "… ", "。", "！", "？", "؟ ", "। "]
            .iter()
            .filter_map(|end| last(end))
            .max()
    };
    last("\n\n")
        .or_else(|| last("\n"))
        .or_else(sentence)
        .or_else(|| last(" "))
        .unwrap_or(window.len())
        // Always make progress, even if one character is wider than `max`.
        .max(text.chars().next().map_or(1, char::len_utf8))
}

fn floor_char_boundary(text: &str, mut index: usize) -> usize {
    index = index.min(text.len());
    while !text.is_char_boundary(index) {
        index -= 1;
    }
    index
}

/// The part of a (possibly still streaming) answer that should be shown:
/// everything except `<think>` blocks some local models write inline.
pub fn visible(raw: &str) -> &str {
    const OPEN: &str = "<think>";
    const CLOSE: &str = "</think>";
    let trimmed = raw.trim_start();
    if trimmed.starts_with(OPEN) {
        return trimmed.find(CLOSE).map_or("", |i| trimmed[i + CLOSE.len()..].trim_start());
    }
    // Could still turn into an opening tag; wait for more.
    if OPEN.starts_with(trimmed) {
        return "";
    }
    trimmed
}

/// Remove the wrapping some models add around a translation.
///
/// Every rule compares against the source, so text that legitimately contains
/// quotes, code fences, "Note:" or "Translation:" is left alone.
pub fn clean(output: &str, source: &str) -> String {
    let source = source.trim();
    let mut text = visible(output).trim();
    text = strip_preamble(text, source);
    text = strip_fence(text, source);
    text = strip_trailing_note(text, source);
    text = strip_quotes(text, source);
    match_layout(text.trim(), source)
}

/// Small models tend to drop blank lines. When the lines still correspond one
/// to one, put the source's own line breaks and indentation back.
fn match_layout(text: &str, source: &str) -> String {
    let filled = |s: &str| s.lines().filter(|line| !line.trim().is_empty()).count();
    if filled(text) != filled(source) {
        return text.to_owned();
    }
    let mut translated = text.lines().filter(|line| !line.trim().is_empty());
    let mut out = String::with_capacity(text.len());
    for line in source.split_inclusive('\n') {
        let content = line.trim_end();
        if !content.is_empty() {
            let indent = &content[..content.len() - content.trim_start().len()];
            out.push_str(indent);
            out.push_str(translated.next().unwrap_or_default().trim());
        }
        out.push_str(&line[content.len()..]);
    }
    out
}

fn strip_preamble<'a>(text: &'a str, source: &str) -> &'a str {
    const LABELS: &[&str] = &[
        "translation",
        "translated text",
        "çeviri",
        "çevrilmiş metin",
        "traducción",
        "traduction",
        "übersetzung",
        "traduzione",
        "tradução",
        "перевод",
        "翻訳",
        "翻译",
        "翻譯",
        "번역",
        "الترجمة",
    ];
    // Only a short opening that ends in a colon can be a preamble.
    let Some((colon, width)) = text
        .char_indices()
        .take(90)
        .take_while(|(_, c)| *c != '\n')
        .find(|(_, c)| matches!(c, ':' | '：'))
        .map(|(i, c)| (i, c.len_utf8()))
    else {
        return text;
    };
    let opening = text[..colon]
        .trim_matches(|c: char| c == '*' || c.is_whitespace())
        .to_lowercase()
        // Lowercasing the Turkish "İ" leaves a combining dot behind.
        .replace('\u{307}', "");
    let mentions_label = LABELS.iter().any(|label| opening.contains(label));
    let is_label = LABELS.contains(&opening.as_str());
    let sounds_like_chat = [
        "here",
        "sure",
        "certainly",
        "of course",
        "işte",
        "aquí",
        "aqui",
        "voici",
        "hier ist",
        "ecco",
        "вот",
        "以下",
        "こちら",
        "다음",
    ]
    .iter()
    .any(|word| opening.starts_with(word));
    let source_has_label = source.chars().take(90).any(|c| matches!(c, ':' | '：'));
    let rest = text[colon + width..].trim_start_matches('*').trim_start();
    if !rest.is_empty() && !source_has_label && (is_label || (mentions_label && sounds_like_chat)) {
        rest
    } else {
        text
    }
}

fn strip_fence<'a>(text: &'a str, source: &str) -> &'a str {
    if source.starts_with("```") || !text.starts_with("```") {
        return text;
    }
    let Some((_, inner)) = text.split_once('\n') else { return text };
    inner.trim_end().strip_suffix("```").map_or(text, str::trim_end)
}

fn strip_trailing_note<'a>(text: &'a str, source: &str) -> &'a str {
    const OPENINGS: &[&str] = &[
        "note:",
        "(note",
        "please note",
        "let me know",
        "i've translated",
        "not:",
        "(not:",
        "nota:",
        "hinweis:",
        "remarque",
    ];
    let paragraphs = |s: &str| s.split("\n\n").filter(|p| !p.trim().is_empty()).count();
    let Some((body, last)) = text.rsplit_once("\n\n") else { return text };
    let last = last.trim_start_matches(['*', '_', ' ']).to_lowercase();
    if paragraphs(text) > paragraphs(source) && OPENINGS.iter().any(|o| last.starts_with(o)) {
        body
    } else {
        text
    }
}

fn strip_quotes<'a>(text: &'a str, source: &str) -> &'a str {
    const PAIRS: &[(char, char)] =
        &[('"', '"'), ('\'', '\''), ('“', '”'), ('«', '»'), ('「', '」')];
    if PAIRS.iter().any(|(open, _)| source.starts_with(*open)) {
        return text;
    }
    for (open, close) in PAIRS {
        if let Some(inner) = text.strip_prefix(*open).and_then(|t| t.strip_suffix(*close)) {
            if !inner.is_empty() && !inner.contains([*open, *close]) {
                return inner;
            }
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rejoin(chunks: &[Chunk]) -> String {
        chunks.iter().map(|c| format!("{}{}{}", c.lead, c.body, c.tail)).collect()
    }

    #[test]
    fn splitting_never_loses_or_moves_a_character() {
        let samples = [
            "Bir. İki! Üç?\n\nDört beş altı yedi sekiz.\n  - girintili\n\n\nSon".repeat(5),
            "日本語のテキスト。とても長い文章です。".repeat(20),
            "x".repeat(500),
            "🙂".repeat(100),
            "\n\n  \n".to_owned(),
            String::new(),
        ];
        for text in &samples {
            for max in [1, 7, 40, 200, 10_000] {
                let chunks = split(text, max);
                assert_eq!(&rejoin(&chunks), text, "max {max}");
                assert!(chunks.iter().all(|c| c.body.len() <= max.max(4)));
            }
        }
    }

    #[test]
    fn prefers_paragraph_boundaries() {
        let text = format!("{}\n\n{}", "a ".repeat(20).trim(), "b ".repeat(20).trim());
        let chunks = split(&text, 60);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].tail, "\n\n");
        assert!(chunks[1].body.starts_with('b'));
    }

    #[test]
    fn hides_inline_reasoning_while_streaming() {
        assert_eq!(visible("<thi"), "");
        assert_eq!(visible("<think>hmm"), "");
        assert_eq!(visible("<think>hmm</think>\n\nMerhaba"), "Merhaba");
        assert_eq!(visible("<b>kalın</b>"), "<b>kalın</b>");
    }

    #[test]
    fn restores_blank_lines_and_indentation() {
        assert_eq!(clean("Bir\nİki\nÜç", "One\n\n  Two\nThree"), "Bir\n\n  İki\nÜç");
        // Different line counts: trust the model.
        assert_eq!(clean("Bir\nİki", "One. Two"), "Bir\nİki");
    }

    #[test]
    fn removes_chatter() {
        let src = "Hello world";
        for output in [
            "Here is the translation: Merhaba dünya",
            "Sure! Here's the Turkish translation:\n\nMerhaba dünya",
            "**Translation:** Merhaba dünya",
            "İşte çeviri: Merhaba dünya",
            "```\nMerhaba dünya\n```",
            "\"Merhaba dünya\"",
            "Merhaba dünya\n\nNote: I kept it informal.",
            "<think>easy</think>Merhaba dünya",
        ] {
            assert_eq!(clean(output, src), "Merhaba dünya", "{output}");
        }
    }

    #[test]
    fn keeps_real_content_that_looks_like_chatter() {
        for (output, source) in [
            ("In Paris, we ate well.", "Paris'te iyi yedik."),
            ("Certainly he knew.", "Elbette biliyordu."),
            ("Translation: a history", "Çeviri: bir tarih"),
            ("Here is the plan: run.", "İşte plan: koş."),
            ("Metin\n\nNote: önemli", "Text\n\nNote: important"),
            ("```\nkod\n```", "```\ncode\n```"),
            ("\"Merhaba\" dedi, \"gel\"", "He said hello, come"),
            ("\"Merhaba\"", "\"Hello\""),
        ] {
            assert_eq!(clean(output, source), output);
        }
    }
}
