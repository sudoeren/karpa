use whatlang::{Detector, Lang};

/// Languages Karpa offers, by the English name used in prompts and history.
const LANGUAGES: &[(Lang, &str)] = &[
    (Lang::Eng, "English"),
    (Lang::Tur, "Turkish"),
    (Lang::Spa, "Spanish"),
    (Lang::Fra, "French"),
    (Lang::Deu, "German"),
    (Lang::Ita, "Italian"),
    (Lang::Por, "Portuguese"),
    (Lang::Rus, "Russian"),
    (Lang::Jpn, "Japanese"),
    (Lang::Cmn, "Chinese"),
    (Lang::Kor, "Korean"),
    (Lang::Ara, "Arabic"),
    (Lang::Nld, "Dutch"),
    (Lang::Pol, "Polish"),
    (Lang::Swe, "Swedish"),
    (Lang::Vie, "Vietnamese"),
    (Lang::Tha, "Thai"),
    (Lang::Hin, "Hindi"),
    (Lang::Ces, "Czech"),
    (Lang::Ron, "Romanian"),
    (Lang::Ukr, "Ukrainian"),
    (Lang::Ell, "Greek"),
    (Lang::Hun, "Hungarian"),
    (Lang::Dan, "Danish"),
    (Lang::Fin, "Finnish"),
    (Lang::Ind, "Indonesian"),
    (Lang::Ben, "Bengali"),
];

/// Guess the language of `text` offline. Returns `None` rather than a wild
/// guess when the text is too short to tell.
pub fn detect(text: &str) -> Option<&'static str> {
    let sample: String = text.chars().take(2000).collect();
    let allowed = LANGUAGES.iter().map(|(lang, _)| *lang).collect();
    let info = Detector::with_allowlist(allowed).detect(&sample)?;
    if !info.is_reliable() && info.confidence() < 0.25 {
        return None;
    }
    LANGUAGES.iter().find(|(lang, _)| *lang == info.lang()).map(|(_, name)| *name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_common_languages() {
        for (text, expected) in [
            ("Bugün hava çok güzel, dışarı çıkıp biraz yürüyelim.", "Turkish"),
            ("The weather is lovely today, let us go for a walk.", "English"),
            ("Das Wetter ist heute schön, lass uns spazieren gehen.", "German"),
            ("今日はとても良い天気ですね。", "Japanese"),
            ("Сегодня прекрасная погода, пойдём гулять.", "Russian"),
        ] {
            assert_eq!(detect(text), Some(expected), "{text}");
        }
    }

    #[test]
    fn stays_silent_when_there_is_nothing_to_go_on() {
        assert_eq!(detect(""), None);
        assert_eq!(detect("12345 !!"), None);
    }
}
