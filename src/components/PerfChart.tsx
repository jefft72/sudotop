import React, { useCallback, useEffect, useRef, useState } from "react";
import type { HistorySample } from "../types";
import { fmtBytes, fmtClock, fmtPct, fmtRate } from "../lib/format";

export type SeriesKey = "cpu" | "mem" | "disk_r" | "disk_w" | "net_in" | "net_out" | "battery";

export const SERIES: { key: SeriesKey; label: string; color: string; unit: string }[] = [
  { key: "cpu", label: "CPU", color: "#56C7F5", unit: "%" },
  { key: "mem", label: "Memory", color: "#C9D3DE", unit: "%" },
  { key: "disk_r", label: "Disk read", color: "#FFB454", unit: "B/s" },
  { key: "disk_w", label: "Disk write", color: "#E08A4C", unit: "B/s" },
  { key: "net_in", label: "Net in", color: "#54D6A1", unit: "B/s" },
  { key: "net_out", label: "Net out", color: "#7FB7D9", unit: "B/s" },
  { key: "battery", label: "Battery", color: "#8A96A5", unit: "%" },
];

function valOf(s: HistorySample, k: SeriesKey): number | null {
  switch (k) {
    case "cpu": return s.cpu_pct; case "mem": return s.mem_pct;
    case "disk_r": return s.disk_read_bps; case "disk_w": return s.disk_write_bps;
    case "net_in": return s.net_in_bps; case "net_out": return s.net_out_bps;
    case "battery": return s.battery_pct;
  }
}
function fmtVal(k: SeriesKey, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "-";
  if (k === "cpu" || k === "mem" || k === "battery") return fmtPct(v, 1);
  return fmtRate(v);
}
const isPct = (k: SeriesKey) => k === "cpu" || k === "mem" || k === "battery";

export function PerfChart({ data, height = 280, focusTs }: { data: HistorySample[]; height?: number; focusTs?: number | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [enabled, setEnabled] = useState<Record<SeriesKey, boolean>>({
    cpu: true, mem: true, disk_r: true, disk_w: false, net_in: true, net_out: false, battery: false,
  });
  const active = SERIES.filter((s) => enabled[s.key]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padL = 44, padR = 12, padT = 12, padB = 24;
    const pw = w - padL - padR, ph = h - padT - padB;
    ctx.font = "10px ui-monospace, SF Mono, Menlo, monospace";
    // grid: 4 horizontal
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ph * i) / 4;
      ctx.strokeStyle = i === 0 ? "#29313A" : "#1A2129"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillStyle = "#5C6B7A"; ctx.textAlign = "right";
      ctx.fillText(`${100 - i * 25}%`, padL - 7, y + 3);
    }
    if (data.length < 2) {
      ctx.fillStyle = "#5C6B7A"; ctx.textAlign = "center";
      ctx.fillText("Collecting samples - launch the desktop app and wait for history", padL + pw / 2, padT + ph / 2);
      return;
    }
    const t0 = data[0].ts, t1 = data[data.length - 1].ts;
    const span = Math.max(1, t1 - t0);
    const X = (ts: number) => padL + ((ts - t0) / span) * pw;
    // time ticks ~6
    ctx.fillStyle = "#5C6B7A"; ctx.textAlign = "center";
    for (let i = 0; i <= 5; i++) {
      const ts = t0 + (span * i) / 5; const x = X(ts);
      ctx.strokeStyle = "#1A2129"; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ph); ctx.stroke();
      ctx.fillText(fmtClock(ts), x, h - 8);
    }
    // throughput auto max
    let tpMax = 1;
    for (const s of data) for (const ser of active) if (!isPct(ser.key)) { const v = valOf(s, ser.key); if (v && v > tpMax) tpMax = v; }
    tpMax *= 1.15;
    const Y = (k: SeriesKey, v: number) => {
      const norm = isPct(k) ? v / 100 : Math.log1p(v) / Math.log1p(tpMax);
      return padT + ph * (1 - Math.min(1, norm));
    };
    // focus marker
    if (focusTs && focusTs >= t0 && focusTs <= t1) {
      const x = X(focusTs);
      ctx.strokeStyle = "#FFB454"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ph); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const ser of active) {
      ctx.strokeStyle = ser.color; ctx.lineWidth = isPct(ser.key) ? 1.6 : 1.2;
      ctx.beginPath(); let started = false;
      for (const s of data) {
        const v = valOf(s, ser.key); if (v === null || !Number.isFinite(v)) { started = false; continue; }
        const x = X(s.ts), y = Y(ser.key, v);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // peak dot
      let peak: HistorySample | null = null, pv = -Infinity;
      for (const s of data) { const v = valOf(s, ser.key); if (v !== null && v > pv) { pv = v; peak = s; } }
      if (peak && pv > 0) {
        ctx.fillStyle = ser.color; ctx.beginPath(); ctx.arc(X(peak.ts), Y(ser.key, pv), 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    // crosshair
    if (hover !== null && hover >= 0 && hover < data.length) {
      const s = data[hover]; const x = X(s.ts);
      ctx.strokeStyle = "#3A4653"; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ph); ctx.stroke();
      for (const ser of active) { const v = valOf(s, ser.key); if (v === null) continue; ctx.fillStyle = ser.color; ctx.beginPath(); ctx.arc(x, Y(ser.key, v), 3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#090B0E"; ctx.beginPath(); ctx.arc(x, Y(ser.key, v), 1.2, 0, Math.PI * 2); ctx.fill(); }
    }
  }, [data, enabled, hover, focusTs, active]);

  useEffect(() => { draw(); }, [draw]);
  useEffect(() => { const ro = new ResizeObserver(draw); if (wrapRef.current) ro.observe(wrapRef.current); return () => ro.disconnect(); }, [draw]);

  const onMove = (e: React.MouseEvent) => {
    const r = canvasRef.current?.getBoundingClientRect(); if (!r || data.length < 2) return;
    const padL = 44, padR = 12, pw = r.width - padL - padR;
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left - padL) / pw));
    setHover(Math.round(frac * (data.length - 1)));
  };
  const hoverSample = hover !== null ? data[hover] : null;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <div className="legend">
          {SERIES.map((s) => (
            <button key={s.key} className={enabled[s.key] ? "" : "off"} onClick={() => setEnabled((p) => ({ ...p, [s.key]: !p[s.key] }))} title={s.key}>
              <span className="sw" style={{ background: s.color }} />{s.label}
              <span style={{ color: "#8996A5" }}>{hoverSample ? fmtVal(s.key, valOf(hoverSample, s.key)) : ""}</span>
            </button>
          ))}
        </div>
        {hoverSample && <span className="mono" style={{ marginLeft: "auto", fontSize: 11, color: "#8996A5" }}>{fmtClock(hoverSample.ts)} · CPU {fmtPct(hoverSample.cpu_pct, 1)} · MEM {fmtPct(hoverSample.mem_pct, 1)} · IN {fmtRate(hoverSample.net_in_bps)} · DISK R {fmtRate(hoverSample.disk_read_bps)}</span>}
      </div>
      <div ref={wrapRef} style={{ position: "relative" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height, display: "block", cursor: "crosshair" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </div>
      <p style={{ margin: "6px 0 0", fontSize: 11, color: "#5C6B7A" }}>Percent series on 0-100% scale. Throughput series on log scale against a shared auto-max. Dots mark peaks.</p>
    </div>
  );
}
export { fmtBytes };
