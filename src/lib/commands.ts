import type { ViewId } from "../types";

export interface AppCommand {
  id: string;
  label: string;
  keywords: string;
  description: string;
  view: ViewId;
  focus?: string;
}

export const COMMANDS: AppCommand[] = [
  {
    id: "overview",
    label: "OVERVIEW",
    keywords: "home dashboard system",
    description: "Open the system overview",
    view: "overview",
  },
  {
    id: "cpu",
    label: "CPU",
    keywords: "processor cores performance",
    description: "Machine - CPU utilization",
    view: "machine",
    focus: "cpu",
  },
  {
    id: "memory",
    label: "MEMORY",
    keywords: "ram unified swap pressure",
    description: "Machine - unified memory",
    view: "machine",
    focus: "memory",
  },
  {
    id: "gpu",
    label: "GPU",
    keywords: "graphics accelerator",
    description: "Machine - GPU device and renderer usage",
    view: "machine",
    focus: "gpu",
  },
  {
    id: "battery",
    label: "BATTERY",
    keywords: "charge health cycles power",
    description: "Machine - battery and power",
    view: "machine",
    focus: "battery",
  },
  {
    id: "power-history",
    label: "POWER HISTORY",
    keywords: "history chart battery drain",
    description: "Inspect battery history",
    view: "overview",
    focus: "power",
  },
  {
    id: "ai",
    label: "AI",
    keywords: "ollama intelligence models inference",
    description: "Open Intelligence",
    view: "intelligence",
  },
  {
    id: "ai-models",
    label: "AI MODELS",
    keywords: "ollama installed loaded tags",
    description: "Intelligence - installed models",
    view: "intelligence",
  },
  {
    id: "ai-benchmark",
    label: "AI BENCHMARK",
    keywords:
      "coding benchmark tests compare ollama javascript correctness glimmer inkling",
    description: "Run local coding challenges and compare results",
    view: "intelligence",
    focus: "benchmark",
  },
  {
    id: "ai-compare",
    label: "AI COMPARE",
    keywords: "compare inkling glimmer speed",
    description: "Intelligence - model comparison",
    view: "intelligence",
    focus: "compare",
  },
  {
    id: "repos",
    label: "REPOS",
    keywords: "git repositories code",
    description: "Open Repositories",
    view: "repositories",
  },
  {
    id: "git-status",
    label: "GIT STATUS",
    keywords: "git status dirty branch commits",
    description: "Repositories - working tree status",
    view: "repositories",
  },
  {
    id: "containers",
    label: "CONTAINERS",
    keywords: "docker apple container images",
    description: "Open Containers",
    view: "containers",
  },
  {
    id: "processes",
    label: "PROCESSES",
    keywords: "ps tasks top cpu memory",
    description: "Open Processes",
    view: "processes",
  },
  {
    id: "network",
    label: "NETWORK",
    keywords: "throughput interfaces bandwidth",
    description: "Machine - network throughput",
    view: "machine",
    focus: "network",
  },
  {
    id: "events",
    label: "EVENTS",
    keywords: "activity history timeline log",
    description: "Open Activity",
    view: "activity",
  },
  {
    id: "infra",
    label: "INFRASTRUCTURE",
    keywords: "cloudflare vercel github postgres redis services",
    description: "Open Infrastructure",
    view: "infrastructure",
  },
  {
    id: "settings",
    label: "SETTINGS",
    keywords: "preferences poll workspace ollama",
    description: "Open Settings",
    view: "settings",
  },
];

export function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().replace(/\s+/g, "");
  const t = target.toLowerCase().replace(/\s+/g, "");
  if (!q) return 0;
  if (t.includes(q)) return 1000 - t.indexOf(q);
  let qi = 0,
    score = 0;
  for (const ch of t) {
    if (qi < q.length && ch === q[qi]) {
      score += 8;
      qi++;
    }
  }
  return qi === q.length ? score : -1;
}

export function searchCommands(
  query: string,
  recents: string[] = [],
): AppCommand[] {
  const q = query.trim();
  if (!q) {
    const recent = recents
      .map((id) => COMMANDS.find((c) => c.id === id))
      .filter((c): c is AppCommand => Boolean(c));
    const rest = COMMANDS.filter((c) => !recent.includes(c));
    return [...recent, ...rest];
  }
  return COMMANDS.map((c) => ({
    c,
    s: Math.max(
      fuzzyScore(q, c.label) * 1.05,
      fuzzyScore(q, c.keywords),
      fuzzyScore(q, c.description),
    ),
  }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
}
