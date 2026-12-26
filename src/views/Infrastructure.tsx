import { Cloud, Database, Github, Plug, Server, Workflow } from "lucide-react";
import type { Snapshot } from "../types";
import { Panel, NoBridge } from "../components/primitives";

interface Integration {
  name: string;
  desc: string;
  setup: string;
  icon: typeof Server;
  state: "available" | "offline" | "not-configured";
  note: string;
}

export default function Infrastructure({
  snapshot: s,
}: {
  snapshot: Snapshot;
}) {
  const items: Integration[] = [
    {
      name: "Docker",
      desc: "Local containers and images",
      setup: "Install Docker Desktop and start the daemon.",
      icon: Server,
      state: s.containers.docker_available ? "available" : "offline",
      note: s.containers.docker_reason ?? "Docker CLI detected.",
    },
    {
      name: "Apple Container",
      desc: "Native macOS containers",
      setup: "Install the container CLI and start its service.",
      icon: Server,
      state: s.containers.apple_available ? "available" : "offline",
      note: s.containers.apple_reason ?? "Apple container CLI detected.",
    },
    {
      name: "Ollama",
      desc: "Local AI inference",
      setup: "Start Ollama with ollama serve.",
      icon: Workflow,
      state: s.ollama.reachable ? "available" : "offline",
      note: s.ollama.reason ?? `Reachable at ${s.ollama.url}.`,
    },
    {
      name: "GitHub",
      desc: "Issues, pull requests and CI",
      setup: "Local history is available under Repositories.",
      icon: Github,
      state: "not-configured",
      note: "Local Git only in this release. No credentials are requested.",
    },
    {
      name: "Cloudflare",
      desc: "DNS, Workers and tunnels",
      setup: "Cloud integration is planned. No credentials required.",
      icon: Cloud,
      state: "not-configured",
      note: "Not connected. No fake service state is shown.",
    },
    {
      name: "Vercel",
      desc: "Deployments and projects",
      setup: "Deployment monitoring is planned.",
      icon: Cloud,
      state: "not-configured",
      note: "Not connected.",
    },
    {
      name: "PostgreSQL",
      desc: "Local and remote databases",
      setup: "Database monitoring is planned.",
      icon: Database,
      state: "not-configured",
      note: "Not connected. No credentials are stored.",
    },
    {
      name: "Redis",
      desc: "Cache and queue inspection",
      setup: "Queue monitoring is planned.",
      icon: Database,
      state: "not-configured",
      note: "Not connected.",
    },
    {
      name: "Virtual machines",
      desc: "Local VM inventory",
      setup: "VM discovery ships with the infrastructure integration.",
      icon: Server,
      state: "not-configured",
      note: "Not connected.",
    },
  ];
  return (
    <div className="rise">
      <div className="view-head">
        <h1>Infrastructure</h1>
        <p>Local services and optional integrations</p>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}
      <Panel title="Integrations" icon={Plug} pad={false}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            gap: 1,
            background: "var(--border-soft)",
          }}
        >
          {items.map((it) => {
            const Icon = it.icon;
            const chip =
              it.state === "available" ? (
                <span className="chip ok">AVAILABLE</span>
              ) : it.state === "offline" ? (
                <span className="chip warn">OFFLINE</span>
              ) : (
                <span className="chip">NOT CONFIGURED</span>
              );
            return (
              <div
                key={it.name}
                style={{ background: "var(--surface)", padding: "14px 16px" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Icon size={15} color="var(--text2)" />
                  <b style={{ fontSize: 13 }}>{it.name}</b>
                  <span style={{ marginLeft: "auto" }}>{chip}</span>
                </div>
                <p
                  style={{
                    color: "var(--text2)",
                    fontSize: 12,
                    margin: "8px 0 4px",
                  }}
                >
                  {it.desc}
                </p>
                <p
                  style={{
                    color: "var(--text3)",
                    fontSize: 12,
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  {it.state === "not-configured" ? it.setup : it.note}
                </p>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
