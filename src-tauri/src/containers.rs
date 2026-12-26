use crate::{
    history::Result,
    models::*,
    now,
    process::{output, run},
};
use serde_json::Value;
use std::{path::PathBuf, process::Command};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

fn docker() -> Result<Command> {
    let mut cmd = Command::new("docker");
    let mut sockets = vec![PathBuf::from("/var/run/docker.sock")];
    if let Some(home) = std::env::var_os("HOME") {
        sockets.push(PathBuf::from(home).join(".docker/run/docker.sock"))
    }
    let socket = sockets
        .into_iter()
        .find(|p| p.exists())
        .ok_or("No local Docker socket. Open Docker Desktop to connect.")?;
    cmd.env_remove("DOCKER_CONTEXT")
        .env_remove("DOCKER_TLS_VERIFY")
        .arg("--host")
        .arg(format!("unix://{}", socket.display()));
    Ok(cmd)
}
fn rows(text: &str) -> Result<Vec<Value>> {
    if text.trim_start().starts_with('[') {
        return serde_json::from_str(text).map_err(|e| e.to_string());
    }
    text.lines()
        .filter(|l| !l.trim().is_empty())
        .map(|s| serde_json::from_str(s).map_err(|e| e.to_string()))
        .collect()
}
fn value(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_owned()
}
fn bytes(text: &str) -> Option<u64> {
    let raw = text.split('/').next()?.trim();
    let i = raw.find(|c: char| c.is_alphabetic()).unwrap_or(raw.len());
    let num = raw[..i].trim().parse::<f64>().ok()?;
    let mult = match raw[i..].to_lowercase().as_str() {
        "kib" => 1024.,
        "mib" => 1048576.,
        "gib" => 1073741824.,
        "kb" => 1e3,
        "mb" => 1e6,
        "gb" => 1e9,
        "tb" => 1e12,
        "b" | "" => 1.,
        _ => return None,
    };
    Some((num * mult) as u64)
}
fn uptime(v: &Value) -> Option<i64> {
    let ts = OffsetDateTime::parse(v.as_str()?, &Rfc3339)
        .ok()?
        .unix_timestamp();
    (ts > 0 && ts <= now()).then(|| now() - ts)
}
fn valid_id(id: &str) -> bool {
    !id.starts_with('-')
        && !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
}
fn docker_rows(args: &[&str]) -> Result<Vec<Value>> {
    rows(&output(docker()?.args(args), false, 4, 2_000_000)?)
}
fn docker_inventory(out: &mut ContainersStatus) -> Result<()> {
    let list = docker_rows(&["ps", "-a", "--format", "json"])?;
    let stats = if list.iter().any(|v| v["State"] == "running") {
        docker_rows(&["stats", "--no-stream", "--format", "json"]).unwrap_or_default()
    } else {
        vec![]
    };
    let ids: Vec<_> = list
        .iter()
        .filter_map(|r| r["ID"].as_str().filter(|id| valid_id(id)))
        .take(64)
        .collect();
    let mut args = vec![
        "inspect",
        "--type",
        "container",
        "--format",
        r#"{"id":"{{.Id}}","start":"{{.State.StartedAt}}","memory":{{.HostConfig.Memory}},"cpu":{{.HostConfig.NanoCpus}}}"#,
    ];
    args.extend(&ids);
    let limits = if ids.is_empty() {
        vec![]
    } else {
        docker_rows(&args).unwrap_or_default()
    };
    for v in list {
        let id = value(&v, "ID");
        if !valid_id(&id) {
            continue;
        }
        let state = value(&v, "State");
        let usage = stats.iter().find(|d| d["ID"] == id).unwrap_or(&Value::Null);
        let config = limits
            .iter()
            .find(|l| value(l, "id").starts_with(&id))
            .unwrap_or(&Value::Null);
        out.containers.push(ContainerInfo {
            uptime_secs: if state == "running" {
                uptime(&config["start"])
            } else {
                None
            },
            name: value(&v, "Names"),
            image: value(&v, "Image"),
            status: value(&v, "Status"),
            state,
            id,
            ports: value(&v, "Ports")
                .split(", ")
                .filter(|s| !s.is_empty())
                .map(String::from)
                .collect(),
            cpu_pct: value(usage, "CPUPerc").trim_end_matches('%').parse().ok(),
            memory_bytes: bytes(&value(usage, "MemUsage")),
            memory_limit: config["memory"].as_u64().filter(|n| *n > 0),
            cpu_limit: config["cpu"].as_f64().filter(|n| *n > 0.).map(|v| v / 1e9),
            source: "docker".into(),
        });
    }
    for v in docker_rows(&["image", "ls", "--format", "json"]).unwrap_or_default() {
        out.images.push(ContainerImage {
            source: "docker".into(),
            name: format!("{}:{}", value(&v, "Repository"), value(&v, "Tag")),
            size_bytes: bytes(&value(&v, "Size")),
        });
    }
    Ok(())
}
fn apple_row(v: &Value, stats: &[Value]) -> Option<ContainerInfo> {
    let cfg = &v["configuration"];
    let id = cfg["id"].as_str().or_else(|| v["id"].as_str())?.to_string();
    if !valid_id(&id) {
        return None;
    }
    let usage = stats
        .iter()
        .find(|s| s["id"] == id || s["name"] == id)
        .unwrap_or(&Value::Null);
    let state = value(v, "status").to_lowercase();
    let ports = cfg["publishedPorts"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| {
            Some(format!(
                "{}:{} → {}/{}",
                value(p, "hostAddress"),
                p["hostPort"].as_u64()?,
                p["containerPort"].as_u64()?,
                value(p, "proto")
            ))
        })
        .collect();
    Some(ContainerInfo {
        id: id.clone(),
        name: id,
        image: value(&cfg["image"], "reference"),
        status: state.clone(),
        uptime_secs: if state == "running" {
            uptime(&v["startedDate"]).or_else(|| uptime(&v["startedAt"]))
        } else {
            None
        },
        cpu_pct: usage["cpuPercent"].as_f64(),
        memory_bytes: usage["memoryUsageBytes"]
            .as_u64()
            .or_else(|| usage["memoryUsage"].as_u64()),
        memory_limit: cfg["resources"]["memoryInBytes"].as_u64(),
        cpu_limit: cfg["resources"]["cpus"].as_f64(),
        state,
        ports,
        source: "apple".into(),
    })
}
fn apple_inventory(out: &mut ContainersStatus) -> Result<()> {
    let list = rows(&run("container", &["list", "--all", "--format", "json"])?)?;
    let stats = if list.iter().any(|v| v["status"] == "running") {
        run("container", &["stats", "--no-stream", "--format", "json"])
            .and_then(|s| rows(&s))
            .unwrap_or_default()
    } else {
        vec![]
    };
    out.containers
        .extend(list.iter().filter_map(|v| apple_row(v, &stats)));
    for v in run("container", &["image", "list", "--format", "json"])
        .and_then(|s| rows(&s))
        .unwrap_or_default()
    {
        if let Some(name) = v["reference"].as_str().or_else(|| v["name"].as_str()) {
            out.images.push(ContainerImage {
                source: "apple".into(),
                name: name.into(),
                size_bytes: v["size"].as_u64(),
            });
        }
    }
    Ok(())
}
pub fn inventory() -> ContainersStatus {
    let mut out = ContainersStatus::default();
    let docker = docker_inventory(&mut out);
    out.docker_available = docker.is_ok();
    out.docker_reason = docker.err();
    let apple = apple_inventory(&mut out);
    out.apple_available = apple.is_ok();
    out.apple_reason = apple.err().map(|e| {
        if e.contains("interrupted") || e.contains("XPC") {
            "Apple Container is installed. Its system service is stopped.".into()
        } else {
            e
        }
    });
    out
}
pub fn logs(source: &str, id: &str, known: &ContainersStatus) -> Result<String> {
    if !valid_id(id)
        || !known
            .containers
            .iter()
            .any(|c| c.id == id && c.source == source)
    {
        return Err("Select a known container".into());
    }
    match source {
        "docker" => output(
            docker()?.args(["logs", "--tail", "120", id]),
            true,
            4,
            500_000,
        ),
        "apple" => run("container", &["logs", "-n", "120", id]),
        _ => Err("Unknown runtime".into()),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_inventory_logs() {
        assert!(!valid_id("--help"));
        assert!(logs("docker", "abc", &ContainersStatus::default()).is_err());
    }
    #[test]
    fn parse_stats() {
        assert_eq!(bytes("2.5MiB / 1GiB"), Some(2621440));
        assert_eq!(bytes("3GB"), Some(3000000000));
        assert!(bytes("n/a").is_none());
    }
    #[test]
    fn apple_ports() {
        let v = serde_json::json!({"configuration":{"id":"web","image":{"reference":"local"},"publishedPorts":[{"hostAddress":"127.0.0.1","hostPort":8080,"containerPort":80,"proto":"tcp"}]},"status":"running"});
        let c = apple_row(&v, &[]).unwrap();
        assert_eq!(c.ports, ["127.0.0.1:8080 → 80/tcp"]);
        assert_eq!(c.cpu_pct, None);
    }
}
