use whatlang::{Detector, Lang, Script};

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

/// Everyday words of the languages written in Latin script. Letter statistics
/// alone mistake short English sentences for Dutch or Danish.
#[rustfmt::skip]
const COMMON_WORDS: &[(Lang, &str)] = &[
    (Lang::Eng, "the and is are was were you your i my we our it this that what how of to for with not have has do does can will be on at from please me they he she where when there would good thank thanks hello"),
    (Lang::Tur, "ve bir bu ne için çok ile de da mi mı mu mü değil var yok ben sen biz siz o nasıl nerede ama daha gibi kadar olarak lütfen iyi teşekkürler merhaba şey"),
    (Lang::Spa, "el la los las de que y en un una es por para con no se lo su mi tu muy está dónde cómo qué pero más hay gracias hola yo usted al del favor"),
    (Lang::Fra, "le la les de des et un une est je tu il elle nous vous que qui dans pour pas ne sur avec mon ma votre ce cette où très mais au du merci bonjour plus sont c'est à"),
    (Lang::Deu, "der die das und ist ich du er sie wir ihr nicht ein eine einen zu mit auf für von wie was wo den dem im sind haben kann bitte danke mein dein sehr aber es"),
    (Lang::Ita, "il lo la gli le di che e è un una in per con non sono mi ti si dove come cosa ma più molto del della al grazie ciao questo io ho hai"),
    (Lang::Por, "o a os as de que e é um uma em para com não se do da no na eu você meu minha muito mais mas onde como está obrigado olá por isso ele ela"),
    (Lang::Nld, "de het een en is ik je jij hij zij wij we van niet dat die op te met voor zijn er maar aan wat waar hoe kan mijn jouw naar goed heb hebben dank deze ook"),
    (Lang::Pol, "i w nie to jest na się z do że co jak o ale dla po czy ja ty my są był mam masz gdzie bardzo proszę dziękuję mój twój już tak za"),
    (Lang::Swe, "och att det är en ett jag du han hon vi ni inte som på av för med till den har kan var vad hur mycket men min din från tack hej så om"),
    (Lang::Vie, "và là của có không tôi bạn anh em cho này đó với được một các những người trong ở đi rất cảm ơn xin chào gì đâu nào sẽ đã"),
    (Lang::Ces, "a je se v na to že s z do já ty on my jsem jsi jsou není ale jak co kde pro si velmi prosím děkuji mám máš můj tvůj už by"),
    (Lang::Ron, "și este un o de la în cu nu pe că ce să eu tu mai pentru sunt am ai are unde cum foarte dar din mulțumesc bună meu mea vă te voi"),
    (Lang::Hun, "a az és hogy nem van egy ez is én te mi de meg csak vagyok vagy nagyon hol mit kérem köszönöm szia lesz volt ha már el"),
    (Lang::Dan, "og at det er en et jeg du han hun vi i ikke som på af for med til den har kan var hvad hvor hvordan meget men min din fra tak hej så om"),
    (Lang::Fin, "ja on ei se että hän minä sinä me te he mutta niin kuin mitä missä miten olen olet ovat oli hyvin paljon kiitos hei tämä minun sinun ole voi"),
    (Lang::Ind, "yang dan di ini itu dengan untuk tidak dari dalam akan pada saya kamu anda kami kita dia ada apa bagaimana mana sangat bisa ke sudah terima kasih selamat"),
];

/// The language whose everyday words clearly dominate. A word shared by several
/// languages counts for less, and a single word needs `guess` to agree.
fn by_common_words(text: &str, guess: Lang) -> Option<Lang> {
    let text = text.to_lowercase().replace('\u{307}', "");
    let words: Vec<&str> =
        text.split(|c: char| !c.is_alphabetic() && c != '\'').filter(|w| !w.is_empty()).collect();
    let mut scores = vec![0.0f32; COMMON_WORDS.len()];
    let mut counts = vec![0; COMMON_WORDS.len()];
    for word in words {
        let hits: Vec<usize> = (0..COMMON_WORDS.len())
            .filter(|&i| COMMON_WORDS[i].1.split(' ').any(|common| common == word))
            .collect();
        for &i in &hits {
            scores[i] += 1.0 / hits.len() as f32;
            counts[i] += 1;
        }
    }
    let best = (0..scores.len()).max_by(|&a, &b| scores[a].total_cmp(&scores[b]))?;
    let clear = scores.iter().enumerate().all(|(i, &s)| i == best || scores[best] >= 1.5 * s);
    let lang = COMMON_WORDS[best].0;
    let enough = scores[best] >= 1.0 && counts[best] >= 2 || scores[best] > 0.0 && lang == guess;
    (enough && clear).then_some(lang)
}

/// Guess the language of `text` offline. Returns `None` rather than a wild
/// guess when the text is too short to tell.
pub fn detect(text: &str) -> Option<&'static str> {
    let sample: String = text.chars().take(2000).collect();
    let allowed = LANGUAGES.iter().map(|(lang, _)| *lang).collect();
    let info = Detector::with_allowlist(allowed).detect(&sample)?;
    let lang = if info.script() == Script::Latin {
        by_common_words(&sample, info.lang())
            .or_else(|| info.is_reliable().then_some(info.lang()))?
    } else if info.is_reliable() || info.confidence() >= 0.25 {
        info.lang()
    } else {
        return None;
    };
    LANGUAGES.iter().find(|(known, _)| *known == lang).map(|(_, name)| *name)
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
    fn short_sentences_are_right_or_silent() {
        let samples = [
            (
                "English",
                [
                    "Good evening, how was your day at work?",
                    "Where is the station?",
                    "I will call you tomorrow.",
                ],
            ),
            (
                "Turkish",
                ["İyi akşamlar, işte günün nasıldı?", "İstasyon nerede?", "Seni yarın arayacağım."],
            ),
            (
                "Spanish",
                [
                    "Buenas noches, ¿cómo fue tu día en el trabajo?",
                    "¿Dónde está la estación?",
                    "Te llamaré mañana.",
                ],
            ),
            (
                "French",
                [
                    "Bonsoir, comment s'est passée votre journée ?",
                    "Où est la gare ?",
                    "Je vous appellerai demain.",
                ],
            ),
            (
                "German",
                [
                    "Guten Abend, wie war dein Tag bei der Arbeit?",
                    "Wo ist der Bahnhof?",
                    "Ich rufe dich morgen an.",
                ],
            ),
            (
                "Italian",
                [
                    "Buonasera, come è andata la giornata al lavoro?",
                    "Dove si trova la stazione?",
                    "Ti chiamo domani.",
                ],
            ),
            (
                "Portuguese",
                [
                    "Boa noite, como foi o seu dia no trabalho?",
                    "Onde fica a estação?",
                    "Eu ligo para você amanhã.",
                ],
            ),
            (
                "Dutch",
                [
                    "Goedenavond, hoe was je dag op het werk?",
                    "Waar is het station?",
                    "Ik bel je morgen.",
                ],
            ),
            (
                "Polish",
                [
                    "Dobry wieczór, jak minął dzień w pracy?",
                    "Gdzie jest dworzec?",
                    "Zadzwonię do ciebie jutro.",
                ],
            ),
            (
                "Swedish",
                [
                    "God kväll, hur var din dag på jobbet?",
                    "Var är stationen?",
                    "Jag ringer dig i morgon.",
                ],
            ),
            (
                "Vietnamese",
                [
                    "Chào buổi tối, ngày làm việc của bạn thế nào?",
                    "Nhà ga ở đâu?",
                    "Tôi sẽ gọi cho bạn ngày mai.",
                ],
            ),
            (
                "Czech",
                ["Dobrý večer, jak bylo dnes v práci?", "Kde je nádraží?", "Zavolám ti zítra."],
            ),
            (
                "Romanian",
                [
                    "Bună seara, cum a fost ziua ta la muncă?",
                    "Unde este gara?",
                    "Te voi suna mâine.",
                ],
            ),
            (
                "Hungarian",
                [
                    "Jó estét, milyen volt a napod a munkában?",
                    "Hol van az állomás?",
                    "Holnap felhívlak.",
                ],
            ),
            (
                "Danish",
                [
                    "God aften, hvordan var din dag på arbejdet?",
                    "Hvor er stationen?",
                    "Jeg ringer til dig i morgen.",
                ],
            ),
            (
                "Finnish",
                [
                    "Hyvää iltaa, miten työpäiväsi meni?",
                    "Missä on asema?",
                    "Soitan sinulle huomenna.",
                ],
            ),
            (
                "Indonesian",
                [
                    "Selamat malam, bagaimana harimu di kantor?",
                    "Di mana stasiunnya?",
                    "Saya akan menelepon kamu besok.",
                ],
            ),
        ];
        let (mut right, mut wrong) = (0, Vec::new());
        for (expected, texts) in samples {
            for text in texts {
                match detect(text) {
                    Some(found) if found == expected => right += 1,
                    Some(found) => wrong.push(format!("{text} -> {found}")),
                    None => {}
                }
            }
        }
        assert!(wrong.is_empty(), "{right} right, wrong: {wrong:#?}");
        assert!(right >= 45, "only {right} of 51 recognized");
    }

    #[test]
    fn stays_silent_when_there_is_nothing_to_go_on() {
        assert_eq!(detect(""), None);
        assert_eq!(detect("12345 !!"), None);
    }
}
