use std::sync::OnceLock;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::document::Document;
use crate::error::{Error, ErrorCode, Result};
use crate::prompt::{self, Style, Term, Tone};
use crate::provider::{EngineConfig, Provider, StreamItem};
use crate::sse::SseParser;
use crate::{language, text};

const CHUNK_BYTES: usize = 2400;
const BATCH_SEGMENTS: usize = 20;
const BATCH_BYTES: usize = 1600;
const ATTEMPTS: u32 = 3;
/// Longest silence tolerated mid-request. Generous, because a local server may
/// first have to load the model from disk.
const IDLE_TIMEOUT: Duration = Duration::from_secs(180);
const PROBE_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub text: String,
    pub target_language: String,
    #[serde(default)]
    pub source_language: Option<String>,
    #[serde(default)]
    pub tone: Tone,
    #[serde(default)]
    pub glossary: Vec<Term>,
    #[serde(default)]
    pub file_name: Option<String>,
    #[serde(default)]
    pub avoid: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Event {
    /// The model is reasoning before it answers.
    Thinking,
    /// Append to the visible text.
    Delta {
        text: String,
    },
    /// Replace the visible text, after cleanup or a retry.
    Replace {
        text: String,
    },
    Progress {
        done: usize,
        total: usize,
    },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Translation {
    pub text: String,
    pub detected_language: Option<&'static str>,
    /// The model stopped early; the text is incomplete.
    pub truncated: bool,
    /// Items of a structured file that had to stay in the original language.
    pub untranslated: usize,
}

type Emit<'a> = &'a (dyn Fn(Event) + Send + Sync);

pub async fn translate(
    config: &EngineConfig,
    request: &Request,
    cancel: &CancellationToken,
    emit: Emit<'_>,
) -> Result<Translation> {
    config.validate()?;
    let run = async {
        let extension = request
            .file_name
            .as_deref()
            .and_then(|name| name.rsplit_once('.'))
            .map(|(_, ext)| ext.to_lowercase());
        let style = Style {
            source_language: request.source_language.as_deref(),
            target_language: &request.target_language,
            tone: request.tone,
            glossary: &request.glossary,
            extension: extension.as_deref(),
            avoid: request.avoid.as_deref(),
        };
        // Asking for a different wording at temperature 0 would return the same one.
        let temperature =
            if style.avoid.is_some() { config.temperature.max(0.7) } else { config.temperature };
        let session = Session { config, style, temperature, emit };

        let document = extension.as_deref().and_then(|ext| Document::parse(ext, &request.text));
        let mut translation = match document {
            Some(document) => session.document(&document).await?,
            None => session.running_text(&request.text).await?,
        };
        translation.detected_language = language::detect(&request.text);
        Ok(translation)
    };
    tokio::select! {
        biased;
        () = cancel.cancelled() => Err(Error::new(ErrorCode::Cancelled, "Cancelled")),
        result = run => result,
    }
}

struct Session<'a> {
    config: &'a EngineConfig,
    style: Style<'a>,
    temperature: f32,
    emit: Emit<'a>,
}

struct Answer {
    raw: String,
    truncated: bool,
}

impl Session<'_> {
    async fn running_text(&self, source: &str) -> Result<Translation> {
        let chunks = text::split(source, CHUNK_BYTES);
        let mut output = String::new();
        let mut previous: Option<String> = None;
        let mut truncated = false;
        for (i, chunk) in chunks.iter().enumerate() {
            output.push_str(chunk.lead);
            if chunk.body.chars().any(char::is_alphabetic) {
                let system = prompt::system(&self.style, chunk.body, previous.as_deref());
                let answer = self.ask(&system, chunk.body, Some(&output)).await?;
                let cleaned = text::clean(&answer.raw, chunk.body);
                truncated |= answer.truncated;
                previous = Some(last_chars(&cleaned, 300));
                output.push_str(&cleaned);
            } else {
                output.push_str(chunk.body);
            }
            output.push_str(chunk.tail);
            (self.emit)(Event::Replace { text: output.clone() });
            (self.emit)(Event::Progress { done: i + 1, total: chunks.len() });
        }
        Ok(Translation { text: output, detected_language: None, truncated, untranslated: 0 })
    }

    async fn document(&self, document: &Document<'_>) -> Result<Translation> {
        let segments = &document.segments;
        let mut translated: Vec<Option<String>> = vec![None; segments.len()];
        let mut truncated = false;
        let mut start = 0;
        while start < segments.len() {
            let end = batch_end(segments, start);
            let batch = start..end;
            if batch.len() > 1 {
                let numbered = batch.clone().map(|i| (i - start + 1, segments[i].as_str()));
                let user = prompt::join_segments(numbered);
                let system = prompt::system(&self.style, &user, None) + prompt::SEGMENT_RULE;
                let answer = self.ask(&system, &user, None).await?;
                for (number, body) in prompt::split_segments(text::visible(&answer.raw)) {
                    let slot =
                        number.checked_sub(1).map(|n| n + start).filter(|i| batch.contains(i));
                    if let (Some(i), false) = (slot, body.is_empty()) {
                        translated[i] = Some(body.to_owned());
                    }
                }
            }
            // Whatever a batch missed is translated on its own.
            for i in batch.filter(|i| translated[*i].is_none()).collect::<Vec<_>>() {
                let system = prompt::system(&self.style, &segments[i], None);
                match self.ask(&system, &segments[i], None).await {
                    Ok(answer) => {
                        truncated |= answer.truncated;
                        translated[i] = Some(text::clean(&answer.raw, &segments[i]));
                    }
                    // One stubborn line should not throw away a whole file.
                    Err(error) if error.code == ErrorCode::EmptyResponse => {}
                    Err(error) => return Err(error),
                }
            }
            start = end;
            (self.emit)(Event::Replace { text: document.render(&translated) });
            (self.emit)(Event::Progress { done: end, total: segments.len() });
        }
        Ok(Translation {
            text: document.render(&translated),
            detected_language: None,
            truncated,
            untranslated: translated.iter().filter(|t| t.is_none()).count(),
        })
    }

    /// One request with retries. `live` is the text already on screen; when
    /// given, the answer is streamed after it.
    async fn ask(&self, system: &str, user: &str, live: Option<&str>) -> Result<Answer> {
        let mut attempt = 1;
        loop {
            match self.ask_once(system, user, live).await {
                Err(error) if error.is_transient() && attempt < ATTEMPTS => {
                    tokio::time::sleep(Duration::from_millis(600 * u64::from(attempt))).await;
                    attempt += 1;
                    if let Some(live) = live {
                        (self.emit)(Event::Replace { text: live.to_owned() });
                    }
                }
                result => return result,
            }
        }
    }

    async fn ask_once(&self, system: &str, user: &str, live: Option<&str>) -> Result<Answer> {
        let response = self.send(system, user).await?;
        let is_stream = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.contains("event-stream"));

        let mut answer = Answer { raw: String::new(), truncated: false };
        let mut shown = 0;
        let mut thinking = false;
        let mut accept = |payload: &str| -> Result<()> {
            // `[DONE]` and keep-alives are not JSON.
            let Ok(json) = serde_json::from_str::<Value>(payload) else { return Ok(()) };
            for item in self.config.parse_payload(&json)? {
                match item {
                    StreamItem::Text(text) => answer.raw.push_str(&text),
                    StreamItem::Truncated => answer.truncated = true,
                    StreamItem::Thinking if !thinking => {
                        thinking = true;
                        (self.emit)(Event::Thinking);
                    }
                    StreamItem::Thinking => {}
                }
            }
            let visible = text::visible(&answer.raw);
            if live.is_some() && visible.len() > shown {
                (self.emit)(Event::Delta { text: visible[shown..].to_owned() });
                shown = visible.len();
            }
            Ok(())
        };

        if is_stream {
            let mut parser = SseParser::default();
            let mut stream = response.bytes_stream();
            while let Some(bytes) = stream.next().await {
                for payload in parser.push(&bytes?) {
                    accept(&payload)?;
                }
            }
            for payload in parser.finish() {
                accept(&payload)?;
            }
        } else {
            accept(&response.text().await?)?;
        }

        if text::visible(&answer.raw).trim().is_empty() {
            return Err(Error::new(ErrorCode::EmptyResponse, "The model returned no text"));
        }
        Ok(answer)
    }

    async fn send(&self, system: &str, user: &str) -> Result<Response> {
        let mut temperature = Some(self.temperature);
        let mut skip_reasoning = self.config.can_skip_reasoning();
        let user = prompt::user(self.style.target_language, user);
        loop {
            let mut body = self.config.chat_body(system, &user, temperature);
            if skip_reasoning {
                body["reasoning_effort"] = "none".into();
            }
            let request = client(self.config).post(self.config.chat_url()?).json(&body);
            match check(with_headers(request, self.config).send().await?).await {
                // Some newer models only accept their default temperature.
                Err(error)
                    if temperature.is_some()
                        && error.code == ErrorCode::Rejected
                        && error.detail.to_lowercase().contains("temperature") =>
                {
                    temperature = None;
                }
                Err(error)
                    if skip_reasoning
                        && error.code == ErrorCode::Rejected
                        && error.detail.to_lowercase().contains("reasoning") =>
                {
                    skip_reasoning = false;
                }
                result => return result,
            }
        }
    }
}

/// Ask the server which models it offers. Doubles as the connection test.
pub async fn list_models(config: &EngineConfig) -> Result<Vec<String>> {
    if config.provider.is_cloud() && config.headers().iter().all(|(name, _)| !is_key_header(name)) {
        return Err(Error::new(ErrorCode::MissingKey, "An API key is required"));
    }
    // LM Studio's own API also tells which model is already in memory.
    if config.provider == Provider::LmStudio {
        if let Ok(payload) = get_json(config, config.lm_studio_models_url()?).await {
            let models = config.parse_models(&payload);
            if !models.is_empty() {
                return Ok(models);
            }
        }
    }
    Ok(config.parse_models(&get_json(config, config.models_url()?).await?))
}

async fn get_json(config: &EngineConfig, url: String) -> Result<Value> {
    let request = client(config).get(url).timeout(PROBE_TIMEOUT);
    let response = check(with_headers(request, config).send().await?).await?;
    Ok(response.json().await?)
}

fn is_key_header(name: &str) -> bool {
    matches!(name, "Authorization" | "x-api-key" | "x-goog-api-key")
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredEngine {
    pub provider: Provider,
    pub base_url: String,
    pub models: Vec<String>,
}

/// Look for translation engines already running on this machine.
pub async fn discover() -> Vec<DiscoveredEngine> {
    let candidates = [
        (Provider::LmStudio, "http://localhost:1234"),
        (Provider::Ollama, "http://localhost:11434"),
        // Jan and llama.cpp's own server, at their default ports.
        (Provider::Custom, "http://localhost:1337"),
        (Provider::Custom, "http://localhost:8080"),
    ];
    let probes = candidates.map(|(provider, base_url)| async move {
        let config = EngineConfig {
            provider,
            base_url: base_url.to_owned(),
            model: String::new(),
            api_key: None,
            temperature: 0.0,
        };
        let models = tokio::time::timeout(Duration::from_secs(2), list_models(&config)).await;
        let models = models.ok()?.ok()?;
        // An unrelated web server may answer on 8080; it will not list models.
        (!models.is_empty() || provider != Provider::Custom).then(|| DiscoveredEngine {
            provider,
            base_url: base_url.to_owned(),
            models,
        })
    });
    futures_util::future::join_all(probes).await.into_iter().flatten().collect()
}

fn client(config: &EngineConfig) -> &'static Client {
    static DIRECT: OnceLock<Client> = OnceLock::new();
    static SYSTEM: OnceLock<Client> = OnceLock::new();
    let base = || {
        Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(IDLE_TIMEOUT)
            // A redirect could carry the text or key to another host.
            .redirect(reqwest::redirect::Policy::none())
    };
    if config.is_local() {
        // Local traffic must not detour through a configured system proxy.
        DIRECT.get_or_init(|| base().no_proxy().build().expect("TLS backend available"))
    } else {
        SYSTEM.get_or_init(|| base().build().expect("TLS backend available"))
    }
}

fn with_headers(
    mut request: reqwest::RequestBuilder,
    config: &EngineConfig,
) -> reqwest::RequestBuilder {
    for (name, value) in config.headers() {
        request = request.header(name, value);
    }
    request
}

async fn check(response: Response) -> Result<Response> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let body = response.text().await.unwrap_or_default();
    Err(Error::from_status(status.as_u16(), &body))
}

fn batch_end(segments: &[String], start: usize) -> usize {
    let mut bytes = 0;
    let fits = segments[start..]
        .iter()
        .take(BATCH_SEGMENTS)
        .take_while(|segment| {
            bytes += segment.len();
            bytes <= BATCH_BYTES
        })
        .count();
    start + fits.max(1)
}

fn last_chars(text: &str, count: usize) -> String {
    let skip = text.chars().count().saturating_sub(count);
    text.chars().skip(skip).collect()
}
