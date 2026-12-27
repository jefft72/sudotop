import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { HistorySample } from "../types";
import { fmtClock, fmtPct, fmtRate } from "../lib/format";

export type SeriesKey =
  | "gpu"
  | "cpu"
  | "mem"
  | "disk_r"
  | "disk_w"
  | "net_in"
  | "net_out"
  | "battery";

export const SERIES: {
  key: SeriesKey;
  label: string;
  color: string;
  unit: string;
}[] = [
  { key: "cpu", label: "CPU", color: "#60D4FF", unit: "%" },
  { key: "gpu", label: "GPU", color: "#FFB866", unit: "%" },
  { key: "mem", label: "Memory", color: "#D6DBE5", unit: "%" },
  { key: "disk_r", label: "Disk read", color: "#7597BB", unit: "B/s" },
  { key: "disk_w", label: "Disk write", color: "#E08A4C", unit: "B/s" },
  { key: "net_in", label: "Net in", color: "#54D6A1", unit: "B/s" },
  { key: "net_out", label: "Net out", color: "#7FB7D9", unit: "B/s" },
  { key: "battery", label: "Battery", color: "#8A96A5", unit: "%" },
];

function valOf(s: HistorySample, k: SeriesKey): number | null {
  switch (k) {
    case "gpu":
      return s.gpu_pct;
    case "cpu":
      return s.cpu_pct;
    case "mem":
      return s.mem_pct;
    case "disk_r":
      return s.disk_read_bps;
    case "disk_w":
      return s.disk_write_bps;
    case "net_in":
      return s.net_in_bps;
    case "net_out":
      return s.net_out_bps;
    case "battery":
      return s.battery_pct;
  }
}
function fmtVal(k: SeriesKey, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "-";
  if (k === "gpu" || k === "cpu" || k === "mem" || k === "battery")
    return fmtPct(v, 1);
  return fmtRate(v);
}
const isPct = (k: SeriesKey) =>
  k === "gpu" || k === "cpu" || k === "mem" || k === "battery";

export function PerfChart({
  data,
  focusTs,
  power,
}: {
  power: boolean;
  data: HistorySample[];
  focusTs?: number | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [enabled, setEnabled] = useState<Record<SeriesKey, boolean>>({
    cpu: true,
    gpu: !power,
    mem: !power,
    disk_r: false,
    disk_w: false,
    net_in: false,
    net_out: false,
    battery: power,
  });
  const active = useMemo(() => SERIES.filter((s) => enabled[s.key]), [enabled]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padL = 44,
      padR = active.some((s) => !isPct(s.key)) ? 88 : 44,
      padT = 18,
      padB = 24;
    const pw = w - padL - padR,
      ph = h - padT - padB;
    ctx.font = "10px ui-monospace, SF Mono, Menlo, monospace";
    // grid: 4 horizontal
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ph * i) / 4;
      ctx.strokeStyle = i === 4 ? "#2b2c31" : "#1c1d21";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#8E929C";
      ctx.textAlign = "right";
      ctx.fillText(`${100 - i * 25}%`, padL - 7, y + 3);
    }
    if (data.length < 2) {
      ctx.fillStyle = "#8E929C";
      ctx.textAlign = "center";
      ctx.fillText("Waiting for live samples", padL + pw / 2, padT + ph / 2);
      return;
    }
    const t0 = data[0].ts,
      t1 = data[data.length - 1].ts;
    const span = Math.max(1, t1 - t0);
    const X = (ts: number) => padL + ((ts - t0) / span) * pw;
    // time ticks ~6
    ctx.fillStyle = "#8E929C";
    ctx.textAlign = "center";
    for (let i = 0; i <= 5; i++) {
      const ts = t0 + (span * i) / 5;
      const x = X(ts);
      ctx.strokeStyle = "#1d1e22";
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      ctx.setLineDash([]);
      const stamp = new Date(ts * 1000);
      ctx.fillText(
        span < 86400
          ? fmtClock(ts)
          : stamp.toLocaleDateString("en-GB", {
              month: "short",
              day: "numeric",
            }) +
              " " +
              fmtClock(ts).slice(0, 5),
        x,
        h - 6,
      );
    }
    // throughput auto max
    let tpMax = 1;
    for (const s of data)
      for (const ser of active)
        if (!isPct(ser.key)) {
          const v = valOf(s, ser.key);
          if (v && v > tpMax) tpMax = v;
        }
    tpMax = Math.pow(2, Math.ceil(Math.log2(tpMax)));
    if (active.some((ser) => !isPct(ser.key))) {
      ctx.textAlign = "left";
      for (let i = 0; i <= 4; i++)
        ctx.fillText(
          fmtRate(tpMax * (1 - i / 4)),
          w - padR + 9,
          padT + (ph * i) / 4 + 3,
        );
    }
    const Y = (k: SeriesKey, v: number) => {
      const norm = isPct(k) ? v / 100 : v / tpMax;
      return padT + ph * (1 - Math.min(1, norm));
    };
    // focus marker
    if (focusTs && focusTs >= t0 && focusTs <= t1) {
      const x = X(focusTs);
      ctx.strokeStyle = "#FFB866";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const ser of active) {
      ctx.strokeStyle = ser.color;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.lineWidth = isPct(ser.key) ? 1.65 : 1.25;
      ctx.beginPath();
      let started = false,
        lastTime = 0;
      for (const s of data) {
        const v = valOf(s, ser.key);
        if (v === null || !Number.isFinite(v)) {
          started = false;
          continue;
        }
        const x = X(s.ts),
          y = Y(ser.key, v);
        if (s.ts - lastTime > Math.max(25, span / 180, span > 3600 ? 120 : 0))
          started = false;
        lastTime = s.ts;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Separate the current sample from the small, hollow peak marker.
      const latest = valOf(data[data.length - 1], ser.key);
      if (latest !== null && Number.isFinite(latest)) {
        const x = X(t1),
          y = Y(ser.key, latest);
        ctx.fillStyle = ser.color + "24";
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ser.color;
        ctx.beginPath();
        ctx.arc(x, y, 2.75, 0, Math.PI * 2);
        ctx.fill();
      }
      // peak dot
      let peak: HistorySample | null = null,
        pv = -Infinity;
      for (const s of data) {
        const v = valOf(s, ser.key);
        if (v !== null && v > pv) {
          pv = v;
          peak = s;
        }
      }
      if (peak && peak.ts !== t1 && pv > 0) {
        ctx.fillStyle = "#000";
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.arc(X(peak.ts), Y(ser.key, pv), 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // crosshair
    if (hover !== null && hover >= 0 && hover < data.length) {
      const s = data[hover];
      const x = X(s.ts);
      ctx.strokeStyle = "#555861";
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      for (const ser of active) {
        const v = valOf(s, ser.key);
        if (v === null) continue;
        ctx.fillStyle = ser.color;
        ctx.beginPath();
        ctx.arc(x, Y(ser.key, v), 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#000000";
        ctx.beginPath();
        ctx.arc(x, Y(ser.key, v), 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [data, enabled, hover, focusTs, active]);

  useEffect(() => {
    draw();
  }, [draw]);
  useEffect(() => {
    const ro = new ResizeObserver(draw);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [draw]);

  const onMove = (e: React.MouseEvent) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r || data.length < 2) return;
    const padL = 44,
      padR = active.some((s) => !isPct(s.key)) ? 88 : 44,
      pw = r.width - padL - padR;
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left - padL) / pw));
    const target = data[0].ts + frac * (data[data.length - 1].ts - data[0].ts);
    setHover(
      data.reduce(
        (best, s, i) =>
          Math.abs(s.ts - target) < Math.abs(data[best].ts - target) ? i : best,
        0,
      ),
    );
  };
  const hoverSample = hover !== null ? data[hover] : null;

  return (
    <div className="chart" ref={wrapRef}>
      <div className="legend">
        {SERIES.map((s) => (
          <button
            key={s.key}
            className={enabled[s.key] ? "" : "off"}
            aria-pressed={enabled[s.key]}
            onClick={() => setEnabled((p) => ({ ...p, [s.key]: !p[s.key] }))}
          >
            <span className="sw" style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
      <canvas
        aria-label="Host performance history"
        ref={canvasRef}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      />
      {hoverSample && (
        <div
          className="chart-readout"
          style={hover! < data.length / 2 ? { right: 100 } : { left: 70 }}
        >
          <time>{new Date(hoverSample.ts * 1000).toLocaleString()}</time>
          {active.map((s) => (
            <div key={s.key}>
              <span style={{ color: s.color }}>{s.label}</span>
              {fmtVal(s.key, valOf(hoverSample, s.key))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
