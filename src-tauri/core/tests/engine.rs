//! End-to-end tests against a tiny scripted HTTP server on localhost.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use karpa_core::{
    list_models, translate, CancellationToken, EngineConfig, Error, ErrorCode, Event, Provider,
    Request, Translation,
};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

type Handler = dyn Fn(usize, Value) -> Reply + Send + Sync;

enum Reply {
    Stream(Vec<String>),
    Json(u16, Value),
    /// Send one piece of text, then stay silent.
    Hang,
}

struct Server {
    url: String,
    requests: Arc<Mutex<Vec<Value>>>,
}

impl Server {
    async fn start(handler: impl Fn(usize, Value) -> Reply + Send + Sync + 'static) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let requests = Arc::new(Mutex::new(Vec::new()));
        let log = requests.clone();
        let handler: Arc<Handler> = Arc::new(handler);
        tokio::spawn(async move {
            loop {
                let (mut socket, _) = listener.accept().await.unwrap();
                let (log, handler) = (log.clone(), handler.clone());
                tokio::spawn(async move {
                    let mut data = Vec::new();
                    let body = loop {
                        let mut buffer = [0; 8192];
                        let n = socket.read(&mut buffer).await.unwrap_or(0);
                        if n == 0 {
                            return;
                        }
                        data.extend_from_slice(&buffer[..n]);
                        let Some(split) = data.windows(4).position(|w| w == b"\r\n\r\n") else {
                            continue;
                        };
                        let head = String::from_utf8_lossy(&data[..split]).to_lowercase();
                        let length = head
                            .lines()
                            .find_map(|l| l.strip_prefix("content-length: "))
                            .map_or(0, |v| v.trim().parse::<usize>().unwrap());
                        if data.len() >= split + 4 + length {
                            break data[split + 4..].to_vec();
                        }
                    };
                    let body: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                    let index = {
                        let mut log = log.lock().unwrap();
                        log.push(body.clone());
                        log.len() - 1
                    };
                    const SSE: &str = "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\nconnection: close\r\n\r\n";
                    match handler(index, body) {
                        Reply::Stream(parts) => {
                            socket.write_all(SSE.as_bytes()).await.unwrap();
                            for part in parts {
                                socket.write_all(sse(&part).as_bytes()).await.unwrap();
                                socket.flush().await.unwrap();
                                tokio::time::sleep(Duration::from_millis(2)).await;
                            }
                            socket.write_all(b"data: [DONE]\n\n").await.unwrap();
                        }
                        Reply::Json(status, value) => {
                            let body = value.to_string();
                            let head = format!(
                                "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                                body.len()
                            );
                            socket.write_all((head + &body).as_bytes()).await.unwrap();
                        }
                        Reply::Hang => {
                            socket
                                .write_all((SSE.to_owned() + &sse("Yarım")).as_bytes())
                                .await
                                .unwrap();
                            tokio::time::sleep(Duration::from_secs(60)).await;
                        }
                    }
                });
            }
        });
        Self { url, requests }
    }

    fn config(&self) -> EngineConfig {
        EngineConfig {
            provider: Provider::LmStudio,
            base_url: self.url.clone(),
            model: "test".into(),
            api_key: None,
            temperature: 0.2,
        }
    }

    fn count(&self) -> usize {
        self.requests.lock().unwrap().len()
    }
}

fn sse(text: &str) -> String {
    format!("data: {}\n\n", json!({ "choices": [{ "delta": { "content": text } }] }))
}

fn request(text: &str, file_name: Option<&str>) -> Request {
    serde_json::from_value(json!({
        "text": text, "targetLanguage": "Turkish", "fileName": file_name
    }))
    .unwrap()
}

/// Run a translation and rebuild the on-screen text from events, like the UI.
async fn run(
    config: &EngineConfig,
    request: &Request,
) -> (Result<Translation, Error>, String, Vec<Event>) {
    let events = Mutex::new(Vec::new());
    let result = translate(config, request, &CancellationToken::new(), &|event| {
        events.lock().unwrap().push(event);
    })
    .await;
    let events = events.into_inner().unwrap();
    let mut screen = String::new();
    for event in &events {
        match event {
            Event::Delta { text } => screen.push_str(text),
            Event::Replace { text } => screen = text.clone(),
            _ => {}
        }
    }
    (result, screen, events)
}

fn user_text(body: &Value) -> String {
    let content = body["messages"][1]["content"].as_str().unwrap();
    let (task, text) = content.split_once("\n\n").unwrap();
    assert_eq!(task, "Translate this text into Turkish:");
    text.to_owned()
}

fn stream(text: &str) -> Reply {
    Reply::Stream(text.split_inclusive(' ').map(str::to_owned).collect())
}

#[tokio::test]
async fn streams_and_cleans_a_translation() {
    let server = Server::start(|_, _| stream("Here is the translation: Merhaba güzel dünya")).await;
    let (result, screen, events) = run(
        &server.config(),
        &request("  Hello, what a beautiful world we are living in today\n", None),
    )
    .await;
    let result = result.unwrap();
    assert_eq!(result.text, "  Merhaba güzel dünya\n");
    assert_eq!(screen, result.text);
    assert_eq!(result.detected_language, Some("English"));
    assert!(events.iter().filter(|e| matches!(e, Event::Delta { .. })).count() > 3);
}

#[tokio::test]
async fn long_text_keeps_its_layout() {
    let server = Server::start(|_, body| stream(&user_text(&body).to_uppercase())).await;
    let text = "one two three four.\n  indented line\n\n\n".repeat(200);
    let (result, screen, _) = run(&server.config(), &request(&text, None)).await;
    assert_eq!(result.unwrap().text, text.to_uppercase());
    assert_eq!(screen, text.to_uppercase());
    assert!(server.count() > 2);
}

#[tokio::test]
async fn retries_and_discards_the_failed_attempt() {
    let server = Server::start(|n, _| match n {
        0 => Reply::Json(503, json!({ "error": { "message": "loading" } })),
        1 => Reply::Stream(vec!["<think>only thoughts".into()]),
        _ => stream("Tamam şimdi"),
    })
    .await;
    let (result, screen, _) = run(&server.config(), &request("Okay now", None)).await;
    assert_eq!(result.unwrap().text, "Tamam şimdi");
    assert_eq!(screen, "Tamam şimdi");
}

#[tokio::test]
async fn does_not_retry_hopeless_errors() {
    for (status, code) in [
        (401, ErrorCode::Unauthorized),
        (404, ErrorCode::ModelNotFound),
        (400, ErrorCode::Rejected),
    ] {
        let server = Server::start(move |_, _| {
            Reply::Json(status, json!({ "error": { "message": "nope" } }))
        })
        .await;
        let (result, _, _) = run(&server.config(), &request("Hi there", None)).await;
        let error = result.unwrap_err();
        assert_eq!(error.code, code);
        assert!(error.detail.contains("nope"));
        assert_eq!(server.count(), 1);
    }
}

#[tokio::test]
async fn drops_temperature_when_the_model_refuses_it() {
    let server = Server::start(|_, body| {
        if body.get("temperature").is_some() {
            Reply::Json(400, json!({ "error": { "message": "Unsupported value: 'temperature'" } }))
        } else {
            stream("Selam")
        }
    })
    .await;
    let (result, _, _) = run(&server.config(), &request("Hi there", None)).await;
    assert_eq!(result.unwrap().text, "Selam");
    assert_eq!(server.count(), 2);
}

#[tokio::test]
async fn skips_reasoning_unless_the_server_refuses() {
    let server = Server::start(|_, body| match body.get("reasoning_effort") {
        Some(effort) => {
            assert_eq!(effort, "none");
            Reply::Json(400, json!({ "error": { "message": "Invalid reasoning_effort" } }))
        }
        None => stream("Selam"),
    })
    .await;
    let (result, _, _) = run(&server.config(), &request("Hi there", None)).await;
    assert_eq!(result.unwrap().text, "Selam");
    assert_eq!(server.count(), 2);
}

#[tokio::test]
async fn accepts_servers_that_do_not_stream() {
    let server = Server::start(|_, _| {
        Reply::Json(200, json!({ "choices": [{ "message": { "content": "Selam" } }] }))
    })
    .await;
    let (result, screen, _) = run(&server.config(), &request("Hi there", None)).await;
    assert_eq!(result.unwrap().text, "Selam");
    assert_eq!(screen, "Selam");
}

#[tokio::test]
async fn cancelling_stops_immediately() {
    let server = Server::start(|_, _| Reply::Hang).await;
    let cancel = CancellationToken::new();
    let trigger = cancel.clone();
    let started = Instant::now();
    let result = translate(&server.config(), &request("Hi there", None), &cancel, &move |event| {
        if matches!(event, Event::Delta { .. }) {
            trigger.cancel();
        }
    })
    .await;
    assert_eq!(result.unwrap_err().code, ErrorCode::Cancelled);
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[tokio::test]
async fn subtitles_survive_a_model_that_loses_lines() {
    let server = Server::start(|_, body| {
        let text = user_text(&body);
        if text.contains("[[1]]") {
            // Drops item 2 and answers out of order.
            stream("[[3]] ÜÇ\n[[1]] BİR")
        } else {
            stream(&format!("tek:{text}"))
        }
    })
    .await;
    let cue = |n: usize, t: &str| format!("{n}\n00:00:0{n},000 --> 00:00:0{n},900\n{t}\n\n");
    let source = cue(1, "One") + &cue(2, "Two") + &cue(3, "Three");
    let (result, screen, _) = run(&server.config(), &request(&source, Some("film.SRT"))).await;
    let result = result.unwrap();
    assert_eq!(result.text, cue(1, "BİR") + &cue(2, "tek:Two") + &cue(3, "ÜÇ"));
    assert_eq!(screen, result.text);
    assert_eq!(result.untranslated, 0);
}

#[tokio::test]
async fn json_output_is_always_valid() {
    let server =
        Server::start(|_, body| stream(&user_text(&body).replace("Hello", "Mer\"haba"))).await;
    let source = "{\n  \"greeting\": \"Hello {name}\",\n  \"bye\": \"Hello again\",\n  \"n\": 1\n}";
    let (result, _, _) = run(&server.config(), &request(source, Some("en.json"))).await;
    let value: Value = serde_json::from_str(&result.unwrap().text).unwrap();
    assert_eq!(value["greeting"], "Mer\"haba {name}");
    assert_eq!(value["n"], 1);
}

#[tokio::test]
async fn missing_configuration_fails_before_the_network() {
    let server = Server::start(|_, _| stream("x")).await;
    let config = EngineConfig { model: String::new(), ..server.config() };
    assert_eq!(
        run(&config, &request("Hi", None)).await.0.unwrap_err().code,
        ErrorCode::MissingModel
    );
    let config =
        EngineConfig { provider: Provider::OpenAi, base_url: String::new(), ..server.config() };
    assert_eq!(run(&config, &request("Hi", None)).await.0.unwrap_err().code, ErrorCode::MissingKey);
    assert_eq!(list_models(&config).await.unwrap_err().code, ErrorCode::MissingKey);
    assert_eq!(server.count(), 0);
}

#[tokio::test]
async fn reports_an_engine_that_is_not_running() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);
    let server = Server::start(|_, _| stream("x")).await;
    let config = EngineConfig { base_url: url, ..server.config() };
    assert_eq!(list_models(&config).await.unwrap_err().code, ErrorCode::Unreachable);
}

#[tokio::test]
async fn lists_models() {
    let server = Server::start(|_, _| {
        Reply::Json(200, json!({ "data": [{ "id": "gemma" }, { "id": "text-embedding-nomic" }] }))
    })
    .await;
    assert_eq!(list_models(&server.config()).await.unwrap(), ["gemma"]);
}
