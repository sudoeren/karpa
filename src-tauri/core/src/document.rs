//! Structured files, taken apart so only human text reaches the model.
//!
//! A document is a list of pieces that concatenate back to the original file.
//! Timestamps, keys, commas and indentation are never sent, so they cannot be
//! damaged.

#[derive(Debug, Clone, Copy, PartialEq)]
enum Encoding {
    Plain,
    Json,
    Csv(char),
}

#[derive(Debug)]
enum Piece<'a> {
    Raw(&'a str),
    Segment { index: usize, encoding: Encoding },
}

#[derive(Debug)]
pub struct Document<'a> {
    pieces: Vec<Piece<'a>>,
    pub segments: Vec<String>,
}

impl<'a> Document<'a> {
    /// `None` for formats that are translated as running text.
    pub fn parse(extension: &str, text: &'a str) -> Option<Self> {
        let mut doc = Self { pieces: Vec::new(), segments: Vec::new() };
        match extension.trim_start_matches('.').to_lowercase().as_str() {
            "srt" | "vtt" => doc.read_subtitles(text),
            // Invalid JSON falls back to plain text instead of being mangled.
            "json" if serde_json::from_str::<serde_json::Value>(text).is_ok() => {
                doc.read_json(text)
            }
            "csv" | "tsv" => doc.read_csv(text),
            _ => return None,
        }
        (!doc.segments.is_empty()).then_some(doc)
    }

    /// Rebuild the file. Segments without a translation keep their original.
    pub fn render(&self, translations: &[Option<String>]) -> String {
        let mut out = String::new();
        for piece in &self.pieces {
            match piece {
                Piece::Raw(raw) => out.push_str(raw),
                Piece::Segment { index, encoding } => {
                    let text = translations
                        .get(*index)
                        .and_then(Option::as_ref)
                        .unwrap_or(&self.segments[*index]);
                    match encoding {
                        Encoding::Plain => out.push_str(text),
                        Encoding::Json => {
                            out.push_str(&serde_json::Value::from(text.as_str()).to_string())
                        }
                        Encoding::Csv(delimiter) => push_csv_cell(&mut out, text, *delimiter),
                    }
                }
            }
        }
        out
    }

    fn raw(&mut self, raw: &'a str) {
        if !raw.is_empty() {
            self.pieces.push(Piece::Raw(raw));
        }
    }

    fn segment(&mut self, text: String, encoding: Encoding) {
        self.pieces.push(Piece::Segment { index: self.segments.len(), encoding });
        self.segments.push(text);
    }

    fn read_subtitles(&mut self, text: &'a str) {
        let mut in_cue = false;
        let mut cue: Option<(usize, usize)> = None;
        let mut position = 0;
        for line in text.split_inclusive('\n') {
            let start = position;
            position += line.len();
            let content_end = start + line.trim_end_matches(['\n', '\r']).len();
            if in_cue && !line.trim().is_empty() {
                // Consecutive lines of one cue are one sentence for the model.
                cue = Some((cue.map_or(start, |(s, _)| s), content_end));
                continue;
            }
            if let Some((s, e)) = cue.take() {
                self.cue(&text[s..e]);
                self.raw(&text[e..start]);
            }
            in_cue = line.contains("-->");
            self.raw(line);
        }
        if let Some((s, e)) = cue {
            self.cue(&text[s..e]);
            self.raw(&text[e..]);
        }
    }

    fn cue(&mut self, text: &'a str) {
        if is_human_text(text) {
            self.segment(text.replace("\r\n", "\n"), Encoding::Plain);
        } else {
            self.raw(text);
        }
    }

    fn read_json(&mut self, text: &'a str) {
        let bytes = text.as_bytes();
        let (mut raw_from, mut i) = (0, 0);
        while i < bytes.len() {
            if bytes[i] != b'"' {
                i += 1;
                continue;
            }
            let start = i;
            i += 1;
            while i < bytes.len() && bytes[i] != b'"' {
                i += if bytes[i] == b'\\' { 2 } else { 1 };
            }
            i += 1;
            let is_key = text[i..].trim_start().starts_with(':');
            let value: String = serde_json::from_str(&text[start..i]).unwrap_or_default();
            if !is_key && is_human_text(&value) {
                self.raw(&text[raw_from..start]);
                self.segment(value, Encoding::Json);
                raw_from = i;
            }
        }
        self.raw(&text[raw_from..]);
    }

    fn read_csv(&mut self, text: &'a str) {
        let first_line = text.lines().next().unwrap_or_default();
        let delimiter = [',', ';', '\t']
            .into_iter()
            .max_by_key(|d| (first_line.matches(*d).count(), *d == ','))
            .unwrap_or(',');
        let mut rest = text;
        while !rest.is_empty() {
            let end = csv_cell_end(rest, delimiter);
            let cell = &rest[..end];
            let value = match cell.strip_prefix('"').and_then(|c| c.strip_suffix('"')) {
                Some(quoted) => quoted.replace("\"\"", "\""),
                None => cell.to_owned(),
            };
            if is_human_text(&value) {
                self.segment(value, Encoding::Csv(delimiter));
            } else {
                self.raw(cell);
            }
            rest = &rest[end..];
            let separator = match rest.chars().next() {
                Some('\r') if rest.starts_with("\r\n") => 2,
                Some(c) => c.len_utf8(),
                None => 0,
            };
            self.raw(&rest[..separator]);
            rest = &rest[separator..];
        }
    }
}

fn csv_cell_end(text: &str, delimiter: char) -> usize {
    let mut quoted = false;
    for (i, c) in text.char_indices() {
        match c {
            '"' if i == 0 || quoted => quoted = !quoted,
            // A doubled quote inside a quoted cell reopens it.
            '"' if text[..i].ends_with('"') && text.starts_with('"') => quoted = true,
            _ if quoted => {}
            '\n' | '\r' => return i,
            _ if c == delimiter => return i,
            _ => {}
        }
    }
    text.len()
}

fn push_csv_cell(out: &mut String, text: &str, delimiter: char) {
    if text.contains([delimiter, '"', '\n', '\r']) {
        out.push('"');
        out.push_str(&text.replace('"', "\"\""));
        out.push('"');
    } else {
        out.push_str(text);
    }
}

/// Skip numbers, URLs, e-mail addresses, paths, colors and identifiers.
fn is_human_text(text: &str) -> bool {
    let text = text.trim();
    if !text.chars().any(char::is_alphabetic) {
        return false;
    }
    if text.contains(char::is_whitespace) {
        return true;
    }
    let looks_technical = text.contains("://")
        || text.starts_with(['#', '/', '.', '@', '$'])
        || text.contains(['@', '_', '\\', '='])
        || (text.contains('/') && text.contains('.'))
        || (text.is_ascii() && text.chars().any(|c| c.is_ascii_digit()));
    !looks_technical
}

#[cfg(test)]
mod tests {
    use super::*;

    fn upper(doc: &Document) -> Vec<Option<String>> {
        doc.segments.iter().map(|s| Some(s.to_uppercase())).collect()
    }

    #[test]
    fn untranslated_documents_render_identically() {
        for (ext, text) in [
            ("srt", "1\r\n00:00:01,000 --> 00:00:02,000\r\nHello\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye"),
            ("vtt", "WEBVTT\n\nNOTE keep me\n\n00:01.000 --> 00:02.000 align:start\n- Hi\n- Hey\n\n"),
            ("json", "{\n\t\"a\": \"Hello there\",\n  \"b\": [1, \"x\", null, \"say \\\"hi\\\" now\"]\n}\n"),
            ("csv", "id,title\n1,Hello world\n2,\"Yes, \"\"we\"\" can\"\n3,\n"),
            ("tsv", "a b\tc d\n"),
        ] {
            let doc = Document::parse(ext, text).unwrap();
            assert_eq!(doc.render(&[]), text, "{ext}");
        }
    }

    #[test]
    fn subtitles_keep_numbers_and_timestamps() {
        let text = "1\n00:00:01,000 --> 00:00:02,500\nHello\nworld\n\n2\n00:00:03,000 --> 00:00:04,000\nBye\n";
        let doc = Document::parse("srt", text).unwrap();
        assert_eq!(doc.segments, ["Hello\nworld", "Bye"]);
        assert_eq!(
            doc.render(&upper(&doc)),
            "1\n00:00:01,000 --> 00:00:02,500\nHELLO\nWORLD\n\n2\n00:00:03,000 --> 00:00:04,000\nBYE\n"
        );
    }

    #[test]
    fn json_keys_and_technical_values_are_untouched() {
        let text = r##"{"title":"Save \"now\"","url":"https://x.y/a","color":"#ffaa00","id":"btn_1","n":3,"ok":true}"##;
        let doc = Document::parse("json", text).unwrap();
        assert_eq!(doc.segments, ["Save \"now\""]);
        let out = doc.render(&[Some("Kaydet \"şimdi\"\n".into())]);
        let value: serde_json::Value = serde_json::from_str(&out).unwrap();
        assert_eq!(value["title"], "Kaydet \"şimdi\"\n");
        assert_eq!(value["url"], "https://x.y/a");
    }

    #[test]
    fn csv_cells_are_requoted_when_needed() {
        let doc = Document::parse("csv", "name,note\nAda,Hello\n").unwrap();
        let mut t = vec![None; doc.segments.len()];
        t[3] = Some("Merhaba, \"dünya\"".into());
        assert_eq!(doc.render(&t), "name,note\nAda,\"Merhaba, \"\"dünya\"\"\"\n");
    }

    #[test]
    fn plain_and_broken_files_fall_back_to_text() {
        assert!(Document::parse("md", "# Hi").is_none());
        assert!(Document::parse("json", "{ nope").is_none());
        assert!(Document::parse("srt", "").is_none());
    }
}
