use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use url::{Host, Url};

use crate::error::{provider_message, Error, ErrorCode, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    LmStudio,
    Ollama,
    OpenAi,
    Anthropic,
    Gemini,
    OpenRouter,
    Custom,
}

/// Where and how to reach a model.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineConfig {
    pub provider: Provider,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default = "default_temperature")]
    pub temperature: f32,
}

fn default_temperature() -> f32 {
    0.2
}

// Hand-written so an API key can never end up in a log line.
impl std::fmt::Debug for EngineConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("EngineConfig")
            .field("provider", &self.provider)
            .field("base_url", &self.base_url)
            .field("model", &self.model)
            .field("api_key", &self.api_key.as_ref().map(|_| "***"))
            .finish()
    }
}

/// One meaningful step of a streamed answer.
#[derive(Debug, PartialEq)]
pub enum StreamItem {
    Text(String),
    /// The model is reasoning; nothing to show yet.
    Thinking,
    /// The model hit its output limit, so the text is incomplete.
    Truncated,
}

impl Provider {
    pub fn default_url(self) -> &'static str {
        match self {
            Self::LmStudio => "http://localhost:1234",
            Self::Ollama => "http://localhost:11434",
            Self::OpenAi => "https://api.openai.com",
            Self::Anthropic => "https://api.anthropic.com",
            Self::Gemini => "https://generativelanguage.googleapis.com",
            Self::OpenRouter => "https://openrouter.ai/api",
            Self::Custom => "",
        }
    }

    pub fn is_cloud(self) -> bool {
        matches!(self, Self::OpenAi | Self::Anthropic | Self::Gemini | Self::OpenRouter)
    }
}

impl EngineConfig {
    fn key(&self) -> Option<&str> {
        self.api_key.as_deref().map(str::trim).filter(|key| !key.is_empty())
    }

    pub fn is_local(&self) -> bool {
        self.base().map(|url| is_local_host(&url)).unwrap_or(false)
    }

    /// Validated base URL without a trailing slash or `/v1`.
    ///
    /// Cloud providers are pinned to their official host so a key can never be
    /// sent elsewhere, and "local" providers must really be local.
    pub fn base(&self) -> Result<Url> {
        let invalid = |detail: &str| Error::new(ErrorCode::InvalidUrl, detail);
        let raw = match self.base_url.trim() {
            "" => self.provider.default_url(),
            url => url,
        };
        if raw.is_empty() {
            return Err(invalid("No address configured"));
        }
        let raw = if raw.contains("://") { raw.to_owned() } else { format!("http://{raw}") };
        let mut url = Url::parse(&raw).map_err(|e| invalid(&e.to_string()))?;
        if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
            return Err(invalid("Address must start with http:// or https://"));
        }

        if self.provider.is_cloud() {
            let official = Url::parse(self.provider.default_url()).expect("valid constant");
            if url.scheme() != "https" || url.host_str() != official.host_str() {
                return Err(invalid(&format!(
                    "Expected the official host {}",
                    official.host_str().unwrap_or_default()
                )));
            }
            url = official;
        } else if self.provider != Provider::Custom && !is_local_host(&url) {
            return Err(invalid("This provider must be on your own machine or network"));
        }

        let mut path = url.path().trim_end_matches('/');
        for suffix in ["/chat/completions", "/v1"] {
            path = path.strip_suffix(suffix).unwrap_or(path);
        }
        let path = path.to_owned();
        url.set_path(&path);
        url.set_query(None);
        url.set_fragment(None);
        Ok(url)
    }

    fn endpoint(&self, path: &str) -> Result<String> {
        Ok(format!("{}{path}", self.base()?.as_str().trim_end_matches('/')))
    }

    pub fn models_url(&self) -> Result<String> {
        self.endpoint(match self.provider {
            Provider::Ollama => "/api/tags",
            Provider::Gemini => "/v1beta/models?pageSize=200",
            Provider::Anthropic => "/v1/models?limit=100",
            _ => "/v1/models",
        })
    }

    pub(crate) fn lm_studio_models_url(&self) -> Result<String> {
        self.endpoint("/api/v0/models")
    }

    pub fn chat_url(&self) -> Result<String> {
        match self.provider {
            Provider::Anthropic => self.endpoint("/v1/messages"),
            Provider::Gemini => {
                let model = self.model.trim_start_matches("models/");
                self.endpoint(&format!("/v1beta/models/{model}:streamGenerateContent?alt=sse"))
            }
            _ => self.endpoint("/v1/chat/completions"),
        }
    }

    pub fn headers(&self) -> Vec<(&'static str, String)> {
        let mut headers = Vec::new();
        if self.provider == Provider::Anthropic {
            headers.push(("anthropic-version", "2023-06-01".to_owned()));
        }
        if self.provider == Provider::OpenRouter {
            headers.push(("HTTP-Referer", "https://karpa.erencakar.com".to_owned()));
            headers.push(("X-Title", "Karpa".to_owned()));
        }
        if let Some(key) = self.key() {
            headers.push(match self.provider {
                Provider::Anthropic => ("x-api-key", key.to_owned()),
                Provider::Gemini => ("x-goog-api-key", key.to_owned()),
                _ => ("Authorization", format!("Bearer {key}")),
            });
        }
        headers
    }

    /// Check everything that can be known to fail before going to the network.
    pub fn validate(&self) -> Result<()> {
        self.base()?;
        if self.provider.is_cloud() && self.key().is_none() {
            return Err(Error::new(ErrorCode::MissingKey, "An API key is required"));
        }
        if self.model.trim().is_empty() {
            return Err(Error::new(ErrorCode::MissingModel, "No model selected"));
        }
        Ok(())
    }

    /// Reasoning makes local models many times slower and no better at
    /// translating. LM Studio and Ollama let a request turn it off.
    pub(crate) fn can_skip_reasoning(&self) -> bool {
        matches!(self.provider, Provider::LmStudio | Provider::Ollama)
    }

    /// `temperature` is optional because some newer models refuse it.
    pub fn chat_body(&self, system: &str, user: &str, temperature: Option<f32>) -> Value {
        let mut body = match self.provider {
            Provider::Anthropic => json!({
                "model": self.model,
                "max_tokens": 8192,
                "stream": true,
                "system": system,
                "messages": [{ "role": "user", "content": user }],
            }),
            Provider::Gemini => json!({
                "systemInstruction": { "parts": [{ "text": system }] },
                "contents": [{ "role": "user", "parts": [{ "text": user }] }],
            }),
            _ => json!({
                "model": self.model,
                "stream": true,
                "messages": [
                    { "role": "system", "content": system },
                    { "role": "user", "content": user },
                ],
            }),
        };
        if let Some(temperature) = temperature {
            // Avoid sending 0.20000000298 for 0.2.
            let rounded = (f64::from(temperature) * 100.0).round() / 100.0;
            match self.provider {
                Provider::Gemini => body["generationConfig"] = json!({ "temperature": rounded }),
                _ => body["temperature"] = json!(rounded),
            }
        }
        body
    }

    /// Interpret one JSON payload. Handles streamed deltas and, for servers
    /// that ignore `stream: true`, whole responses.
    pub fn parse_payload(&self, payload: &Value) -> Result<Vec<StreamItem>> {
        if payload.get("error").is_some_and(|e| !e.is_null()) {
            return Err(Error::new(ErrorCode::ServerError, provider_message(&payload.to_string())));
        }
        let mut items = Vec::new();
        let mut text = |value: Option<&Value>| {
            if let Some(text) = value.and_then(Value::as_str).filter(|t| !t.is_empty()) {
                items.push(StreamItem::Text(text.to_owned()));
            }
        };
        match self.provider {
            Provider::Anthropic => {
                text(payload.pointer("/delta/text"));
                for block in array(payload.get("content")) {
                    text(block.get("text"));
                }
                if payload.pointer("/delta/thinking").is_some() {
                    items.push(StreamItem::Thinking);
                }
                let stop = payload.pointer("/delta/stop_reason").or(payload.get("stop_reason"));
                if stop.and_then(Value::as_str) == Some("max_tokens") {
                    items.push(StreamItem::Truncated);
                }
            }
            Provider::Gemini => {
                for part in array(payload.pointer("/candidates/0/content/parts")) {
                    if part.get("thought").and_then(Value::as_bool) == Some(true) {
                        items.push(StreamItem::Thinking);
                    } else if let Some(t) = part.get("text").and_then(Value::as_str) {
                        items.push(StreamItem::Text(t.to_owned()));
                    }
                }
                let reason = payload.pointer("/candidates/0/finishReason");
                if reason.and_then(Value::as_str) == Some("MAX_TOKENS") {
                    items.push(StreamItem::Truncated);
                }
            }
            _ => {
                text(payload.pointer("/choices/0/delta/content"));
                text(payload.pointer("/choices/0/message/content"));
                let thinking = ["reasoning_content", "reasoning"].iter().any(|key| {
                    payload
                        .pointer(&format!("/choices/0/delta/{key}"))
                        .and_then(Value::as_str)
                        .is_some_and(|t| !t.is_empty())
                });
                if thinking {
                    items.push(StreamItem::Thinking);
                }
                let reason = payload.pointer("/choices/0/finish_reason");
                if reason.and_then(Value::as_str) == Some("length") {
                    items.push(StreamItem::Truncated);
                }
            }
        }
        Ok(items)
    }

    /// Model ids that can plausibly translate. Models already in memory come
    /// first, otherwise the provider's order is kept.
    pub fn parse_models(&self, payload: &Value) -> Vec<String> {
        const NOT_CHAT: &[&str] = &[
            "embed",
            "whisper",
            "tts",
            "dall-e",
            "moderation",
            "transcribe",
            "image",
            "audio",
            "realtime",
            "sora",
            "rerank",
        ];
        let list = payload.get("data").or_else(|| payload.get("models"));
        let mut models: Vec<&Value> = array(list).iter().collect();
        models.sort_by_key(|model| model.get("state").is_none_or(|state| state != "loaded"));
        models
            .into_iter()
            .filter(|model| {
                // Gemini says what each model can do; trust it when present.
                let methods = array(model.get("supportedGenerationMethods"));
                methods.is_empty() || methods.iter().any(|m| m == "generateContent")
            })
            .filter_map(|model| {
                let id = model.get("id").or_else(|| model.get("name"))?.as_str()?;
                Some(id.trim_start_matches("models/").to_owned())
            })
            .filter(|id| {
                let id = id.to_lowercase();
                !NOT_CHAT.iter().any(|word| id.contains(word))
            })
            .collect()
    }
}

fn array(value: Option<&Value>) -> &[Value] {
    value.and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default()
}

/// Loopback, private-network and mDNS hosts, plus bare machine names.
fn is_local_host(url: &Url) -> bool {
    match url.host() {
        Some(Host::Ipv4(ip)) => is_local_ip(IpAddr::V4(ip)),
        Some(Host::Ipv6(ip)) => is_local_ip(IpAddr::V6(ip)),
        Some(Host::Domain(name)) => {
            let name = name.trim_end_matches('.').to_lowercase();
            !name.contains('.')
                || name.ends_with(".local")
                || name.ends_with(".localhost")
                || name == "host.docker.internal"
        }
        None => false,
    }
}

fn is_local_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, ..] = ip.octets();
            ip.is_loopback()
                || ip.is_private()
                || ip.is_link_local()
                || ip == Ipv4Addr::UNSPECIFIED
                // 100.64.0.0/10: carrier-grade NAT, used by Tailscale.
                || (a == 100 && (64..128).contains(&b))
        }
        IpAddr::V6(ip) => {
            let first = ip.segments()[0];
            ip == Ipv6Addr::LOCALHOST
                || (first & 0xfe00) == 0xfc00
                || (first & 0xffc0) == 0xfe80
                || ip.to_ipv4_mapped().is_some_and(|v4| is_local_ip(IpAddr::V4(v4)))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(provider: Provider, url: &str) -> EngineConfig {
        EngineConfig {
            provider,
            base_url: url.into(),
            model: "m".into(),
            api_key: Some("secret".into()),
            temperature: 0.2,
        }
    }

    #[test]
    fn normalizes_the_addresses_people_actually_paste() {
        for url in [
            "localhost:1234",
            "http://localhost:1234/",
            "http://localhost:1234/v1",
            "http://localhost:1234/v1/",
            "http://localhost:1234/v1/chat/completions",
        ] {
            assert_eq!(
                config(Provider::LmStudio, url).chat_url().unwrap(),
                "http://localhost:1234/v1/chat/completions",
                "{url}"
            );
        }
        assert_eq!(
            config(Provider::Custom, "https://example.com/proxy/v1").models_url().unwrap(),
            "https://example.com/proxy/v1/models"
        );
    }

    #[test]
    fn local_providers_must_be_local() {
        for ok in [
            "http://127.0.0.1:1",
            "http://192.168.1.5",
            "http://[::1]:1",
            "http://nas.local",
            "http://mybox:1",
            "http://100.101.1.1",
        ] {
            assert!(config(Provider::Ollama, ok).base().is_ok(), "{ok}");
        }
        for bad in [
            "http://example.com",
            "http://8.8.8.8",
            "http://localhost.evil.com",
            "http://127.0.0.1@evil.com",
            "file:///etc/passwd",
            "http://172.32.0.1",
        ] {
            assert!(config(Provider::Ollama, bad).base().is_err(), "{bad}");
        }
    }

    #[test]
    fn cloud_keys_only_go_to_the_official_host() {
        assert!(config(Provider::OpenAi, "https://evil.example").base().is_err());
        assert!(config(Provider::OpenAi, "http://api.openai.com").base().is_err());
        assert!(config(Provider::OpenAi, "").base().is_ok());
        assert!(!config(Provider::OpenAi, "").is_local());
        // Any OpenAI-compatible endpoint is allowed for custom, but not "local".
        let custom = config(Provider::Custom, "https://api.example.com");
        assert!(custom.base().is_ok() && !custom.is_local());
    }

    #[test]
    fn debug_output_hides_the_key() {
        assert!(!format!("{:?}", config(Provider::OpenAi, "")).contains("secret"));
    }

    #[test]
    fn reads_each_streaming_dialect() {
        let text = |s: &str| StreamItem::Text(s.into());
        let openai = config(Provider::LmStudio, "");
        assert_eq!(
            openai.parse_payload(&json!({"choices":[{"delta":{"content":"a"}}]})).unwrap(),
            [text("a")]
        );
        assert_eq!(
            openai
                .parse_payload(
                    &json!({"choices":[{"message":{"content":"b"},"finish_reason":"length"}]})
                )
                .unwrap(),
            [text("b"), StreamItem::Truncated]
        );
        assert_eq!(
            openai
                .parse_payload(&json!({"choices":[{"delta":{"reasoning_content":"hm"}}]}))
                .unwrap(),
            [StreamItem::Thinking]
        );
        assert!(openai.parse_payload(&json!({"error":{"message":"boom"}})).is_err());

        let anthropic = config(Provider::Anthropic, "");
        assert_eq!(
            anthropic
                .parse_payload(
                    &json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"c"}})
                )
                .unwrap(),
            [text("c")]
        );
        assert_eq!(anthropic.parse_payload(&json!({"type":"ping"})).unwrap(), []);

        let gemini = config(Provider::Gemini, "");
        assert_eq!(
            gemini.parse_payload(&json!({"candidates":[{"content":{"parts":[{"text":"x","thought":true},{"text":"d"}]}}]})).unwrap(),
            [StreamItem::Thinking, text("d")]
        );
    }

    #[test]
    fn lists_only_chat_models() {
        let openai = config(Provider::OpenAi, "");
        let models = openai.parse_models(
            &json!({"data":[{"id":"gpt-x"},{"id":"text-embedding-3"},{"id":"whisper-1"}]}),
        );
        assert_eq!(models, ["gpt-x"]);
        let ollama = config(Provider::Ollama, "");
        assert_eq!(ollama.parse_models(&json!({"models":[{"name":"gemma:2b"}]})), ["gemma:2b"]);
        let lmstudio = config(Provider::LmStudio, "");
        let models = lmstudio.parse_models(&json!({"data":[
            {"id":"big","state":"not-loaded"},{"id":"small","state":"loaded"}]}));
        assert_eq!(models, ["small", "big"]);
        let gemini = config(Provider::Gemini, "");
        assert_eq!(
            gemini.parse_models(&json!({"models":[
            {"name":"models/gemini-x","supportedGenerationMethods":["generateContent"]},
            {"name":"models/aqa","supportedGenerationMethods":["generateAnswer"]}]})),
            ["gemini-x"]
        );
    }
}
