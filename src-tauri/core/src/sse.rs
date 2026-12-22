/// Incremental parser for the `data:` lines of a server-sent event stream.
///
/// Works on bytes and only decodes whole lines, so multi-byte characters split
/// across network packets survive intact.
#[derive(Default)]
pub struct SseParser {
    buffer: Vec<u8>,
}

impl SseParser {
    pub fn push(&mut self, bytes: &[u8]) -> Vec<String> {
        self.buffer.extend_from_slice(bytes);
        let Some(end) = self.buffer.iter().rposition(|b| *b == b'\n') else {
            return Vec::new();
        };
        let complete: Vec<u8> = self.buffer.drain(..=end).collect();
        data_lines(&complete)
    }

    /// Flush a final line that was not newline-terminated.
    pub fn finish(&mut self) -> Vec<String> {
        data_lines(&std::mem::take(&mut self.buffer))
    }
}

fn data_lines(bytes: &[u8]) -> Vec<String> {
    String::from_utf8_lossy(bytes)
        .lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .map(|data| data.trim().to_owned())
        .filter(|data| !data.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn survives_splits_inside_a_character() {
        let stream = "event: x\ndata: çay\r\n\r\ndata: 日本\n".as_bytes();
        for split in 0..stream.len() {
            let mut parser = SseParser::default();
            let mut out = parser.push(&stream[..split]);
            out.extend(parser.push(&stream[split..]));
            assert_eq!(out, ["çay", "日本"], "split at {split}");
        }
    }

    #[test]
    fn flushes_an_unterminated_last_line() {
        let mut parser = SseParser::default();
        assert!(parser.push(b"data: [DONE]").is_empty());
        assert_eq!(parser.finish(), ["[DONE]"]);
    }
}
