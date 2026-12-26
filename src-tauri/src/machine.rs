use crate::{models::*, process::run};
use serde::Deserialize;
use std::{
    ffi::{c_char, CStr},
    time::Instant,
};

unsafe extern "C" {
    fn sudotop_read() -> *mut c_char;
}

#[derive(Deserialize)]
struct Counters {
    gpu: Option<Gpu>,
    hardware: Hardware,
    memory: Option<MemoryInfo>,
    ticks: Vec<[u32; 4]>,
    net: Option<[u64; 2]>,
    disk: Option<[u64; 2]>,
}
fn read() -> Result<Counters, String> {
    // host.m allocates this NUL-terminated buffer with strndup. Deserialize
    // into owned Rust types before releasing it on both success and error.
    unsafe {
        let ptr = sudotop_read();
        if ptr.is_null() {
            return Err("macOS did not return host statistics".into());
        }
        let result = serde_json::from_slice(CStr::from_ptr(ptr).to_bytes());
        libc::free(ptr.cast());
        result.map_err(|e| e.to_string())
    }
}

#[derive(Default)]
pub struct Monitor {
    prev: Option<(Counters, Instant)>,
    power: Option<(Battery, Instant)>,
    health: Option<(String, Instant)>,
}

fn rates(now: Option<[u64; 2]>, prev: Option<[u64; 2]>, seconds: f64) -> [Option<f64>; 2] {
    std::array::from_fn(|i| {
        if !(0.1..=60.).contains(&seconds) {
            return None;
        }
        Some(now?[i].checked_sub(prev?[i])? as f64 / seconds)
    })
}

fn power(raw: &str, health: &str) -> Battery {
    let Some(pct) = raw
        .split_once('%')
        .and_then(|(left, _)| left.split_whitespace().next_back()?.parse().ok())
    else {
        return Battery::default();
    };
    let field = |name: &str| {
        health
            .lines()
            .find_map(|l| l.trim().strip_prefix(name))
            .map(str::trim)
    };
    let state = ["not charging", "discharging", "charging", "charged"]
        .into_iter()
        .find(|s| raw.contains(s))
        .unwrap_or("unknown");
    let remaining = raw.split_whitespace().find_map(|v| {
        let (h, m) = v.split_once(':')?;
        Some(h.parse::<i64>().ok()? * 60 + m.parse::<i64>().ok()?)
    });
    Battery {
        available: true,
        percent: Some(pct),
        state: state.into(),
        source: raw.split('\'').nth(1).unwrap_or("unknown").into(),
        remaining_minutes: remaining,
        cycle_count: field("Cycle Count:").and_then(|s| s.parse().ok()),
        condition: field("Condition:").map(str::to_string),
        health_percent: field("Maximum Capacity:")
            .and_then(|s| s.trim_end_matches('%').parse().ok()),
        reason: None,
    }
}

fn processes() -> Vec<ProcessInfo> {
    let raw = run(
        "/bin/ps",
        &["-Aww", "-o", "pid=,ppid=,%cpu=,rss=,etime=,state=,comm="],
    )
    .unwrap_or_default();
    let mut rows: Vec<_> = raw
        .lines()
        .filter_map(|l| {
            let mut f = l.split_whitespace();
            let pid = f.next()?.parse().ok()?;
            let ppid = f.next()?.parse().ok()?;
            let cpu_pct = f.next()?.parse().ok()?;
            let rss_bytes = f.next()?.parse::<u64>().ok()? * 1024;
            let elapsed = f.next()?.to_string();
            let state = f.next()?.to_string();
            let command = f.collect::<Vec<_>>().join(" ");
            let name = command.rsplit('/').next()?.to_string();
            Some(ProcessInfo {
                pid,
                ppid,
                cpu_pct,
                rss_bytes,
                elapsed,
                state,
                name,
            })
        })
        .collect();
    rows.sort_by(|a, b| b.cpu_pct.total_cmp(&a.cpu_pct));
    rows
}

fn utilization(ticks: &[[u32; 4]], prev: &[[u32; 4]]) -> (Vec<f64>, [Option<f64>; 3]) {
    let mut sums = [0u64; 3];
    let mut cores = Vec::new();
    if ticks.len() != prev.len() {
        return (cores, [None; 3]);
    }
    for (a, b) in ticks.iter().zip(prev) {
        let delta = |i: usize| a[i].wrapping_sub(b[i]) as u64;
        let parts = [delta(0) + delta(3), delta(1), delta(2)];
        let total = parts.iter().sum::<u64>();
        cores.push(100. * (parts[0] + parts[1]) as f64 / total.max(1) as f64);
        for i in 0..3 {
            sums[i] += parts[i];
        }
    }
    let total = sums.iter().sum::<u64>();
    (
        cores,
        sums.map(|v| (total > 0).then(|| 100. * v as f64 / total as f64)),
    )
}

impl Monitor {
    pub fn sample(
        &mut self,
        settings: Settings,
        ollama: OllamaStatus,
        containers: ContainersStatus,
        repos: Vec<RepoSummary>,
    ) -> Result<Snapshot, String> {
        if self
            .health
            .as_ref()
            .is_none_or(|(_, t)| t.elapsed().as_secs() >= 600)
        {
            self.health = Some((
                run("/usr/sbin/system_profiler", &["SPPowerDataType"]).unwrap_or_default(),
                Instant::now(),
            ));
        }
        if self
            .power
            .as_ref()
            .is_none_or(|(_, t)| t.elapsed().as_secs() >= 5)
        {
            let raw = run("/usr/bin/pmset", &["-g", "batt"]).unwrap_or_default();
            self.power = Some((
                power(&raw, &self.health.as_ref().unwrap().0),
                Instant::now(),
            ));
        }
        let counters = read()?;
        let time = Instant::now();
        let (prev, seconds) = self.prev.as_ref().map_or((None, 0.), |(p, t)| {
            (Some(p), time.duration_since(*t).as_secs_f64())
        });
        let (cores, [cpu_user, cpu_sys, cpu_idle]) = utilization(
            &counters.ticks,
            prev.filter(|_| seconds <= 60.)
                .map_or(&[], |p| p.ticks.as_slice()),
        );
        let [disk_read_bps, disk_write_bps] =
            rates(counters.disk, prev.and_then(|p| p.disk), seconds);
        let [net_in_bps, net_out_bps] = rates(counters.net, prev.and_then(|p| p.net), seconds);
        let hardware = counters.hardware.clone();
        let gpu = counters.gpu.clone();
        let memory = counters.memory.clone().unwrap_or_default();
        self.prev = Some((counters, time));
        let processes = processes();
        Ok(Snapshot {
            gpu,
            ts: crate::now(),
            bridge: true,
            hardware,
            cpu_pct: cpu_idle.map(|i| 100. - i),
            cpu_user,
            cpu_sys,
            cpu_idle,
            cores,
            memory,
            disk_read_bps,
            disk_write_bps,
            net_in_bps,
            net_out_bps,
            battery: self.power.as_ref().unwrap().0.clone(),
            process_count: (!processes.is_empty()).then_some(processes.len() as i64),
            processes,
            ollama,
            containers,
            repos,
            settings,
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn real_host() {
        let c = read().unwrap();
        assert_eq!(c.ticks.len(), c.hardware.cpu_cores.unwrap() as usize);
        assert!(c.memory.unwrap().used_bytes > 0);
        assert!(c.disk.is_some());
        assert!(c.net.is_some());
    }
    #[test]
    fn cpu_and_io() {
        let (cores, totals) = utilization(&[[11, 2, 10, 1]], &[[1, 0, 0, 1]]);
        assert_eq!(cores[0], 1200. / 22.);
        assert_eq!(totals[0], Some(1000. / 22.));
        assert_eq!(rates(Some([8, 16]), Some([10, 4]), 2.), [None, Some(6.)]);
    }
    #[test]
    fn ac_cap() {
        let b = power(
            "Now drawing from 'AC Power'\nBattery 80%; AC attached; not charging",
            "Cycle Count: 3\nMaximum Capacity: 100%",
        );
        assert_eq!(b.state, "not charging");
        assert_eq!(b.health_percent, Some(100.));
    }
}
