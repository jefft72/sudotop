use crate::{history::Result, models::*, now};
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
use ureq::Agent;

pub fn local_url(raw: &str) -> Result<String> {
    let invalid = "Use http://127.0.0.1:11434 or another local port";
    let url = raw.trim().trim_end_matches('/');
    let port = url
        .strip_prefix("http://127.0.0.1:")
        .or_else(|| url.strip_prefix("http://localhost:"))
        .and_then(|p| p.parse::<u16>().ok())
        .filter(|n| *n > 0)
        .ok_or(invalid)?;
    Ok(format!("http://127.0.0.1:{port}"))
}
fn agent(secs: u64) -> Agent {
    Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .timeout_global(Some(Duration::from_secs(secs)))
        .build()
        .into()
}
fn request(a: &Agent, url: &str, payload: Option<Value>) -> Result<Value> {
    let mut response = match payload {
        Some(v) => a.post(url).send_json(v),
        None => a.get(url).call(),
    }
    .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err("Unexpected response from local Ollama".into());
    }
    response
        .body_mut()
        .with_config()
        .limit(8_000_000)
        .read_json()
        .map_err(|e| e.to_string())
}
fn field(v: &Value, k: &str) -> Option<String> {
    v[k].as_str().filter(|x| !x.is_empty()).map(str::to_string)
}
fn model(v: &Value) -> OllamaModel {
    let det = &v["details"];
    OllamaModel {
        name: field(v, "name")
            .or_else(|| field(v, "model"))
            .unwrap_or_default(),
        size_bytes: v["size"].as_u64().unwrap_or_default(),
        digest: field(v, "digest").unwrap_or_default(),
        modified_at: field(v, "modified_at").unwrap_or_default(),
        details: Some(ModelDetails {
            family: field(det, "family"),
            format: field(det, "format"),
            parameter_size: field(det, "parameter_size"),
            quantization: field(det, "quantization_level"),
        }),
        context_length: v["context_length"].as_u64(),
        max_context: None,
        capabilities: None,
        loaded: false,
        size_vram_bytes: v["size_vram"].as_u64(),
        expires_at: field(v, "expires_at"),
    }
}
fn inventory(url: &str, old: &OllamaStatus) -> Result<OllamaStatus> {
    let start = Instant::now();
    let a = agent(2);
    let tags = request(&a, &format!("{url}/api/tags"), None)?;
    let ps = request(&a, &format!("{url}/api/ps"), None)?;
    let version = request(&a, &format!("{url}/api/version"), None)
        .ok()
        .and_then(|v| field(&v, "version"));
    let latency_ms = Some(start.elapsed().as_millis() as f64);
    let loaded: Vec<_> = ps["models"]
        .as_array()
        .ok_or("Missing loaded models")?
        .iter()
        .map(|v| OllamaModel {
            loaded: true,
            ..model(v)
        })
        .collect();
    let mut models = Vec::new();
    let mut remaining = 4;
    for tag in tags["models"]
        .as_array()
        .ok_or("Missing installed models")?
    {
        let mut m = model(tag);
        if let Some(cached) = old
            .models
            .iter()
            .find(|p| p.digest == m.digest && p.name == m.name && p.capabilities.is_some())
        {
            m.details = cached.details.clone();
            m.max_context = cached.max_context;
            m.capabilities = cached.capabilities.clone();
        } else if remaining > 0 {
            remaining -= 1;
            if let Ok(show) = request(
                &a,
                &format!("{url}/api/show"),
                Some(json!({"model":m.name})),
            ) {
                if show["details"].is_object() {
                    m.details = model(&show).details;
                }
                m.max_context = show["model_info"]
                    .as_object()
                    .and_then(|o| o.iter().find(|(k, _)| k.ends_with(".context_length")))
                    .and_then(|(_, v)| v.as_u64());
                m.capabilities = serde_json::from_value(show["capabilities"].clone()).ok();
            }
        }
        if let Some(resident) = loaded.iter().find(|l| l.name == m.name) {
            m.loaded = true;
            m.context_length = resident.context_length;
            m.expires_at = resident.expires_at.clone();
            m.size_vram_bytes = resident.size_vram_bytes;
        }
        models.push(m);
    }
    Ok(OllamaStatus {
        url: url.into(),
        reachable: true,
        models,
        loaded,
        version,
        latency_ms,
        reason: None,
    })
}
pub fn poll(url: &str, old: &OllamaStatus) -> OllamaStatus {
    local_url(url)
        .and_then(|url| inventory(&url, old))
        .unwrap_or_else(|e| OllamaStatus::unavailable(url, e))
}

pub fn benchmark(url: &str, name: String, prompt: String, tokens: i64) -> Result<BenchmarkResult> {
    if ![16, 32, 64, 128].contains(&tokens) {
        return Err("Choose a token preset and a prompt up to 2048 bytes".into());
    }
    generate(url, name, prompt, tokens, None).map(|g| g.metrics)
}

pub fn coding_task(
    url: &str,
    name: String,
    prompt: String,
    token_limit: u16,
    stop: &AtomicBool,
) -> Result<Generation> {
    if ![1024, 2048].contains(&token_limit) {
        return Err("Choose a coding token preset".into());
    }
    generate(url, name, prompt, token_limit.into(), Some(stop))
}

fn check_stop(stop: Option<&AtomicBool>) -> Result<()> {
    if stop.is_some_and(|s| s.load(Ordering::Relaxed)) {
        return Err("Coding run stopped".into());
    }
    Ok(())
}

fn generate(
    url: &str,
    name: String,
    prompt: String,
    tokens: i64,
    stop: Option<&AtomicBool>,
) -> Result<Generation> {
    if prompt.trim().is_empty() || prompt.len() > 2048 {
        return Err("Enter a prompt up to 2048 bytes".into());
    }
    let url = local_url(url)?;
    let tags = request(&agent(3), &format!("{url}/api/tags"), None)?;
    if !tags["models"].as_array().is_some_and(|list| {
        list.iter().any(|m| {
            m["name"] == name
                && m["size"].as_u64().unwrap_or(0) > 0
                && m["remote_host"].is_null()
                && !name.ends_with(":cloud")
        })
    }) {
        return Err("Select an installed local model".into());
    }
    let coding = stop.is_some();
    let guard = agent(3);
    let wait = Instant::now();
    loop {
        check_stop(stop)?;
        let ps = request(&guard, &format!("{url}/api/ps"), None)?;
        let loaded = ps["models"]
            .as_array()
            .ok_or("Cannot verify loaded models")?;
        if loaded.is_empty() {
            break;
        }
        // A previous task may still be unloading. Never evict someone else's model.
        if !coding || wait.elapsed() >= Duration::from_secs(6) {
            return Err("Wait for resident models to unload before benchmarking".into());
        }
        std::thread::sleep(Duration::from_millis(350));
    }
    let (response, resources) = crate::resources::measure(|| {
        check_stop(stop)?;
        let start = Instant::now();
        let ctx = if coding { 4096 } else { 2048 };
        let response = agent(90)
            .post(format!("{url}/api/generate"))
            .send_json(json!({
                "model":name,"prompt":prompt,"stream":true,"keep_alive":0,
                "options":{"num_predict":tokens,"num_ctx":ctx,"temperature":0}
            }))
            .map_err(|e| e.to_string())?;
        parse_stream(response.into_body().into_reader(), start, name, stop)
    });
    let mut generated = response?;
    generated.metrics.resources = resources;
    Ok(generated)
}
fn parse_stream(
    reader: impl Read,
    start: Instant,
    name: String,
    stop: Option<&AtomicBool>,
) -> Result<Generation> {
    let mut first = None;
    let mut answer = String::new();
    for line in BufReader::new(reader.take(2_000_000)).lines() {
        check_stop(stop)?;
        let v: Value =
            serde_json::from_str(&line.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        if let Some(e) = field(&v, "error") {
            return Err(e);
        }
        if first.is_none() && (field(&v, "response").is_some() || field(&v, "thinking").is_some()) {
            first = Some(start.elapsed().as_secs_f64() * 1000.)
        }
        if stop.is_some() {
            if let Some(text) = field(&v, "response") {
                if answer.len() + text.len() > 32768 {
                    return Err("Coding answer too long".into());
                }
                answer.push_str(&text);
            }
        }
        if v["done"] != true {
            continue;
        }
        let metric = |key: &str| {
            v[key]
                .as_i64()
                .filter(|i| *i > 0)
                .ok_or_else(|| format!("Ollama did not report {key}"))
        };
        let prompt_tokens = metric("prompt_eval_count")?;
        let eval_count = metric("eval_count")?;
        let eval_ns = metric("eval_duration")?;
        let prompt_eval_ns = metric("prompt_eval_duration")?;
        return Ok(Generation {
            answer,
            truncated: v["done_reason"] == "length",
            metrics: BenchmarkResult {
                id: 0,
                ts: now(),
                model: name,
                prompt_tokens,
                eval_count,
                eval_ns,
                prompt_eval_ns,
                total_duration_ns: metric("total_duration")?,
                tokens_per_sec: eval_count as f64 * 1e9 / eval_ns as f64,
                prompt_tokens_per_sec: prompt_tokens as f64 * 1e9 / prompt_eval_ns as f64,
                time_to_first_token_ms: first,
                resources: Resources::default(),
            },
        });
    }
    Err("No completion metrics received".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn endpoints_are_local() {
        assert_eq!(
            local_url("http://localhost:11434/").unwrap(),
            "http://127.0.0.1:11434"
        );
        for url in [
            "http://other:80",
            "http://localhost:11434@remote",
            "http://localhost:80/path",
            "https://127.0.0.1:99",
        ] {
            assert!(local_url(url).is_err())
        }
    }
    #[test]
    fn refuses_unbounded_requests() {
        assert!(benchmark("", "m".into(), "x".into(), 9999).is_err());
        assert_eq!(
            coding_task("", "m".into(), "x".into(), 9999, &AtomicBool::new(false))
                .err()
                .unwrap(),
            "Choose a coding token preset"
        );
    }
    #[test]
    fn streamed_timings() {
        let response=br#"{"thinking":"sample"}
{"done":true,"prompt_eval_count":8,"eval_count":5,"prompt_eval_duration":200000000,"eval_duration":500000000,"total_duration":900000000}
"#;
        let b = parse_stream(response.as_slice(), Instant::now(), "test".into(), None)
            .unwrap()
            .metrics;
        assert_eq!(b.tokens_per_sec, 10.0);
        assert_eq!(b.prompt_tokens_per_sec, 40.0);
        assert!(b.time_to_first_token_ms.is_some());
        assert!(parse_stream(
            br#"{"done":true}"#.as_slice(),
            Instant::now(),
            "test".into(),
            None
        )
        .is_err());
    }
    #[test]
    fn grades_only_output_and_discards_code_before_storage() {
        let stream = br#"{"thinking":"private"}
{"response":"function solve"}
{"response":"() {}","done_reason":"length","done":true,"prompt_eval_count":8,"eval_count":5,"prompt_eval_duration":2,"eval_duration":3,"total_duration":5}
"#;
        let stop = AtomicBool::new(false);
        let attempt = || {
            parse_stream(
                stream.as_slice(),
                Instant::now(),
                "local".into(),
                Some(&stop),
            )
        };
        let result = attempt().unwrap();
        assert_eq!(result.answer, "function solve() {}");
        assert!(result.truncated);
        let task = || GradedTask {
            metrics: result.metrics.clone(),
            truncated: true,
            tests: [Verdict::Wrong; 5],
        };
        let mut store =
            crate::history::Store::open(rusqlite::Connection::open_in_memory().unwrap()).unwrap();
        let run = || CodingRun {
            token_limit: 1024,
            version: 1,
            tasks: std::array::from_fn(|_| task()),
        };
        let mut legacy = serde_json::to_value(run()).unwrap();
        legacy.as_object_mut().unwrap().remove("token_limit");
        let restored: CodingRun = serde_json::from_value(legacy).unwrap();
        assert_eq!(restored.token_limit, 1024);
        let mut invalid = run();
        invalid.token_limit = 128;
        assert!(store.save_coding_run(invalid).is_err());
        let mut bad = run();
        bad.tasks[1].metrics.model = "other".into();
        assert!(store.save_coding_run(bad).is_err());
        for _ in 0..51 {
            store.save_coding_run(run()).unwrap();
        }
        let history = store.coding_runs().unwrap();
        assert_eq!(history.len(), 50);
        let saved = serde_json::to_string(&history).unwrap();
        assert!(!saved.contains("private") && !saved.contains("function solve"));
        stop.store(true, Ordering::Relaxed);
        assert!(attempt().err().unwrap().contains("stopped"));
    }

    #[test]
    fn metadata() {
        let m = model(
            &json!({"name":"example","details":{"quantization_level":"q4"},"context_length":8192}),
        );
        assert_eq!(m.context_length, Some(8192));
        assert_eq!(m.details.unwrap().quantization.as_deref(), Some("q4"));
    }
}
