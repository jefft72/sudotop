import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft } from "lucide-react";
import { searchCommands, type AppCommand } from "../lib/commands";

const RECENTS_KEY = "sudotop:recent-commands";

export function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveRecent(id: string) {
  try {
    const next = [id, ...loadRecents().filter((x) => x !== id)].slice(0, 5);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

export function CommandPalette({
  open,
  onClose,
  onRun,
}: {
  open: boolean;
  onClose: () => void;
  onRun: (cmd: AppCommand) => void;
}) {
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const [recents, setRecents] = useState<string[]>(loadRecents);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useMemo(
    () => searchCommands(query, recents),
    [query, recents],
  );

  useLayoutEffect(() => {
    if (!open) return;
    setQuery("");
    setSel(0);
    setRecents(loadRecents());
    const previous = document.activeElement;
    inputRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement)
        previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => setSel(0), [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${sel}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const run = (cmd: AppCommand | undefined) => {
    if (!cmd) return;
    saveRecent(cmd.id);
    onRun(cmd);
  };

  return (
    <div
      className="palette-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="palette rise">
        <input
          autoFocus
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a command - CPU, AI MODELS, REPOS, CONTAINERS..."
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "Tab" && results[sel]) {
              e.preventDefault();
              setQuery(results[sel].label);
            } else if (e.key === "ArrowDown" && results.length) {
              e.preventDefault();
              setSel((s) => Math.min(results.length - 1, s + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(0, s - 1));
            } else if (e.key === "Enter") run(results[sel]);
          }}
        />
        <div className="palette-list" ref={listRef}>
          {results.length === 0 && (
            <div className="empty">
              <b>No matching command</b>
              <p>Try CPU, MEMORY, AI, REPOS, CONTAINERS, EVENTS or SETTINGS.</p>
            </div>
          )}
          {results.map((c, i) => (
            <button
              key={c.id}
              data-idx={i}
              className={`p-item ${i === sel ? "sel" : ""}`}
              onMouseMove={() => setSel(i)}
              onClick={() => run(c)}
            >
              <span
                className="mono"
                style={{ fontSize: 12, letterSpacing: ".06em" }}
              >
                {c.label}
              </span>
              <span className="desc">{c.description}</span>
              {i === sel && <CornerDownLeft size={13} color="#8996A5" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
