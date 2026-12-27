use crate::{models::*, now};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Serialize};

pub type Result<T> = std::result::Result<T, String>;
pub struct Store {
    db: Connection,
    previous: Option<Snapshot>,
    pruned: i64,
}
const WEEK: i64 = 604800;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

impl Store {
    pub fn open(db: Connection) -> Result<Self> {
        db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
        CREATE TABLE IF NOT EXISTS prefs(id INTEGER PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS samples(ts INTEGER PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,ts INTEGER,kind TEXT,title TEXT,detail TEXT,severity TEXT);
        CREATE INDEX IF NOT EXISTS event_times ON events(ts);
        CREATE TABLE IF NOT EXISTS coding_runs(id INTEGER PRIMARY KEY,ts INTEGER,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS benchmarks(id INTEGER PRIMARY KEY,ts INTEGER,value TEXT);").map_err(err)?;
        Ok(Self {
            db,
            previous: None,
            pruned: 0,
        })
    }
    pub fn settings(&self) -> Result<Settings> {
        let raw: Option<String> = self
            .db
            .query_row("SELECT value FROM prefs WHERE id=1", [], |r| r.get(0))
            .optional()
            .map_err(err)?;
        Ok(raw
            .map(|s| serde_json::from_str(&s))
            .transpose()
            .map_err(err)?
            .unwrap_or_default())
    }
    pub fn save(&self, s: &Settings) -> Result<()> {
        self.db
            .execute(
                "INSERT OR REPLACE INTO prefs VALUES(1,?)",
                [serde_json::to_string(s).map_err(err)?],
            )
            .map_err(err)?;
        Ok(())
    }
    pub fn record(&mut self, s: &Snapshot) -> Result<()> {
        let ts = s.ts;
        let m = &s.memory;
        let sample = HistorySample {
            ts,
            cpu_pct: s.cpu_pct,
            gpu_pct: s.gpu.as_ref().map(|v| v.utilization),
            mem_pct: (m.total_bytes > 0).then(|| 100. * m.used_bytes as f64 / m.total_bytes as f64),
            mem_used_bytes: m.available.then_some(m.used_bytes),
            disk_read_bps: s.disk_read_bps,
            disk_write_bps: s.disk_write_bps,
            net_in_bps: s.net_in_bps,
            net_out_bps: s.net_out_bps,
            battery_pct: s.battery.percent,
            cores: s.cores.clone(),
            model_bytes: if s.ollama.reachable {
                s.ollama.loaded.iter().map(|m| m.size_vram_bytes).sum()
            } else {
                None
            },
        };
        let tx = self.db.transaction().map_err(err)?;
        tx.execute(
            "INSERT OR REPLACE INTO samples VALUES(?,?)",
            params![ts, serde_json::to_string(&sample).map_err(err)?],
        )
        .map_err(err)?;
        for (kind, title, detail, severity) in changes(self.previous.as_ref(), s) {
            tx.execute(
                "INSERT INTO events(ts,kind,title,detail,severity) VALUES(?,?,?,?,?)",
                params![ts, kind, title, detail, severity],
            )
            .map_err(err)?;
        }
        let prune = ts - self.pruned >= 300;
        if prune {
            // Retain full fidelity for an hour, then one observation per minute.
            tx.execute(
                "DELETE FROM samples WHERE ts<?1 OR (ts<?2 AND ts NOT IN
                (SELECT MAX(ts) FROM samples WHERE ts<?2 GROUP BY ts/60))",
                [ts - WEEK, ts - 3600],
            )
            .map_err(err)?;
            tx.execute(
                "DELETE FROM events WHERE ts<? OR id <= (SELECT max(id)-10000 FROM events)",
                [ts - WEEK],
            )
            .map_err(err)?;
            tx.execute(
                "DELETE FROM benchmarks WHERE ts<? OR id <= (SELECT max(id)-500 FROM benchmarks)",
                [ts - 30 * 86400],
            )
            .map_err(err)?;
        }
        tx.commit().map_err(err)?;
        if prune {
            self.pruned = ts
        }
        let mut prev = s.clone();
        prev.processes.clear();
        self.previous = Some(prev);
        Ok(())
    }
    fn values<T: DeserializeOwned>(
        &self,
        sql: &str,
        args: impl rusqlite::Params,
    ) -> Result<Vec<T>> {
        let mut stmt = self.db.prepare_cached(sql).map_err(err)?;
        let rows = stmt
            .query_map(args, |r| r.get::<_, String>(0))
            .map_err(err)?;
        rows.map(|value| serde_json::from_str(&value.map_err(err)?).map_err(err))
            .collect()
    }
    pub fn history(&self, secs: i64) -> Result<Vec<HistorySample>> {
        let secs = secs.clamp(1, WEEK);
        self.values("SELECT value FROM samples WHERE ts IN (SELECT MAX(ts) FROM samples WHERE ts>=?1 GROUP BY ts/?2) ORDER BY ts",
            [now()-secs,(secs+899)/900])
    }
    pub fn events(&self, secs: i64) -> Result<Vec<ActivityEvent>> {
        let mut stmt=self.db.prepare_cached("SELECT id,ts,kind,title,detail,severity FROM events WHERE ts>=? ORDER BY ts DESC,id DESC LIMIT 1000").map_err(err)?;
        let rows = stmt
            .query_map([now() - secs.clamp(1, WEEK)], |r| {
                Ok(ActivityEvent {
                    id: r.get(0)?,
                    ts: r.get(1)?,
                    kind: r.get(2)?,
                    title: r.get(3)?,
                    detail: r.get(4)?,
                    severity: r.get(5)?,
                })
            })
            .map_err(err)?;
        rows.collect::<rusqlite::Result<_>>().map_err(err)
    }
    pub fn coding_runs(&self) -> Result<Vec<CodingRun>> {
        self.values(
            "SELECT value FROM coding_runs ORDER BY id DESC LIMIT 50",
            [],
        )
    }
    pub fn save_coding_run(&mut self, run: CodingRun) -> Result<()> {
        let model = &run.tasks[0].metrics.model;
        if run.version != 1
            || ![1024, 2048].contains(&run.token_limit)
            || model.is_empty()
            || model.len() > 256
            || run.tasks.iter().any(|task| task.metrics.model != *model)
        {
            return Err("Expected one model and one suite version per run".into());
        }
        let tx = self.db.transaction().map_err(err)?;
        tx.execute(
            "INSERT INTO coding_runs(ts,value) VALUES(?,?)",
            params![now(), encoded(&run)?],
        )
        .map_err(err)?;
        tx.execute(
            "DELETE FROM coding_runs WHERE id <= (SELECT max(id)-50 FROM coding_runs)",
            [],
        )
        .map_err(err)?;
        tx.commit().map_err(err)
    }
    pub fn benchmarks(&self) -> Result<Vec<BenchmarkResult>> {
        self.values(
            "SELECT value FROM benchmarks ORDER BY id DESC LIMIT 100",
            [],
        )
    }
    pub fn bench(&mut self, mut b: BenchmarkResult) -> Result<BenchmarkResult> {
        let tx = self.db.transaction().map_err(err)?;
        tx.execute("INSERT INTO benchmarks(ts) VALUES(?)", [b.ts])
            .map_err(err)?;
        b.id = tx.last_insert_rowid();
        tx.execute(
            "UPDATE benchmarks SET value=? WHERE id=?",
            params![encoded(&b)?, b.id],
        )
        .map_err(err)?;
        tx.commit().map_err(err)?;
        Ok(b)
    }
}
fn encoded<T: Serialize>(value: &T) -> Result<String> {
    serde_json::to_string(value).map_err(err)
}

type Event = (&'static str, String, String, &'static str);
fn changes(old: Option<&Snapshot>, s: &Snapshot) -> Vec<Event> {
    let Some(p) = old else {
        return vec![(
            "system",
            "Monitoring started".into(),
            s.hardware.cpu_brand.clone().unwrap_or_default(),
            "info",
        )];
    };
    let mut out = Vec::new();
    if s.ts - p.ts > 60 {
        out.push((
            "system",
            "Monitoring resumed".into(),
            format!("{} min between samples", (s.ts - p.ts) / 60),
            "info",
        ));
    }
    if p.hardware.thermal != s.hardware.thermal {
        if let Some(state) = &s.hardware.thermal {
            out.push((
                "thermal",
                format!("Thermal state · {state}"),
                "macOS thermal pressure".into(),
                match state.as_str() {
                    "Serious" => "warn",
                    "Critical" => "critical",
                    _ => "info",
                },
            ));
        }
    }
    if p.memory.pressure != s.memory.pressure {
        out.push((
            "memory",
            format!("Memory pressure · {}", s.memory.pressure),
            format!("Previously {}", p.memory.pressure),
            match s.memory.pressure.as_str() {
                "warning" => "warn",
                "critical" => "critical",
                _ => "ok",
            },
        ));
    }
    if p.battery.source != s.battery.source && p.battery.available && s.battery.available {
        out.push((
            "power",
            "Power source changed".into(),
            s.battery.source.clone(),
            "info",
        ))
    }
    if let (Some(a), Some(b)) = (p.cpu_pct, s.cpu_pct) {
        if a < 85. && b >= 85. {
            out.push((
                "cpu",
                "CPU above 85%".into(),
                format!("{b:.1}% across all cores"),
                "warn",
            ))
        }
    }
    if s.ollama.reachable && p.ollama.reachable {
        for (a, b, title) in [(p, s, "Model unloaded"), (s, p, "Model loaded")] {
            for m in &a.ollama.loaded {
                if !b.ollama.loaded.iter().any(|n| m.name == n.name) {
                    out.push(("model", title.into(), m.name.clone(), "info"))
                }
            }
        }
    }
    for (a, b, title) in [(p, s, "Container stopped"), (s, p, "Container started")] {
        for c in &a.containers.containers {
            let online = if c.source == "docker" {
                b.containers.docker_available
            } else {
                b.containers.apple_available
            };
            if online
                && c.state == "running"
                && !b
                    .containers
                    .containers
                    .iter()
                    .any(|n| c.source == n.source && c.id == n.id && n.state == "running")
            {
                out.push(("container", title.into(), c.name.clone(), "info"))
            }
        }
    }
    for r in &s.repos {
        if let Some(prev) = p
            .repos
            .iter()
            .find(|v| v.path == r.path && v.error.is_none() && r.error.is_none())
        {
            if prev.branch != r.branch {
                out.push((
                    "git",
                    format!("{} switched branch", r.name),
                    r.branch.clone().unwrap_or("Detached HEAD".into()),
                    "info",
                ))
            } else if let Some(last) = &r.last_commit {
                if prev
                    .last_commit
                    .as_ref()
                    .is_none_or(|v| v.hash != last.hash)
                {
                    out.push((
                        "git",
                        format!("{} HEAD changed", r.name),
                        last.subject.clone(),
                        "ok",
                    ))
                }
            }
        }
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn records_real_samples_and_changes() {
        let mut db = Store::open(Connection::open_in_memory().unwrap()).unwrap();
        let mut monitor = crate::machine::Monitor::default();
        let mut s = monitor
            .sample(
                Settings::default(),
                OllamaStatus::unavailable("", ""),
                ContainersStatus::default(),
                vec![],
            )
            .unwrap();
        db.save(&s.settings).unwrap();
        assert_eq!(db.settings().unwrap().poll_secs, 2);
        s.ts -= WEEK + 20;
        db.record(&s).unwrap();
        s.ts = now();
        s.memory.pressure = "test level".into();
        db.record(&s).unwrap();
        assert_eq!(db.history(WEEK).unwrap().len(), 1);
        assert_eq!(db.events(WEEK).unwrap()[0].kind, "memory");
    }
}
