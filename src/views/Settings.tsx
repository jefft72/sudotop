import { useEffect, useState } from "react";
import { Settings as SettingsIcon } from "lucide-react";
import type { Settings as SettingsT, Snapshot } from "../types";
import { Panel, NoBridge } from "../components/primitives";
import { api } from "../lib/api";

export default function Settings({
  snapshot: s,
  onSaved,
}: {
  snapshot: Snapshot;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<SettingsT>(s.settings);
  const [rootsText, setRootsText] = useState(s.settings.repo_roots.join("\n"));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!s.bridge) return;
    setDraft(s.settings);
    setRootsText(s.settings.repo_roots.join("\n"));
  }, [
    s.bridge,
    s.settings.workspace_name,
    s.settings.poll_secs,
    s.settings.ollama_url,
    s.settings.reduce_motion,
    JSON.stringify(s.settings.repo_roots),
  ]);
  async function save() {
    setSaving(true);
    setSaved(false);
    const next: SettingsT = {
      ...draft,
      repo_roots: rootsText
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
    };
    const ok = await api.setSettings(next);
    setSaving(false);
    setError(
      ok
        ? ""
        : "Check the local Ollama URL (localhost only), workspace name and repository paths.",
    );
    if (ok) {
      setSaved(true);
      onSaved();
    }
  }

  return (
    <div className="rise" style={{ maxWidth: 680 }}>
      <div className="view-head">
        <h1>Settings</h1>
        <p>Stored locally in the sudotop SQLite database</p>
      </div>
      {!s.bridge && (
        <div style={{ marginBottom: 12 }}>
          <NoBridge />
        </div>
      )}
      <Panel title="Preferences" icon={SettingsIcon}>
        <div className="field">
          <label>Workspace name</label>
          <input
            className="input"
            maxLength={48}
            value={draft.workspace_name}
            onChange={(e) =>
              setDraft({ ...draft, workspace_name: e.target.value })
            }
          />
        </div>
        <div className="field">
          <label>Sampling interval</label>
          <select
            className="select"
            value={draft.poll_secs}
            onChange={(e) =>
              setDraft({ ...draft, poll_secs: Number(e.target.value) })
            }
          >
            <option value={1}>1 second</option>
            <option value={2}>2 seconds</option>
            <option value={5}>5 seconds</option>
          </select>
          <p style={{ color: "var(--text2)", fontSize: 12, margin: "4px 0 0" }}>
            Slower sampling reduces battery and CPU cost. Hidden windows sample
            every 10 seconds.
          </p>
        </div>
        <div className="field">
          <label>Ollama URL (localhost only)</label>
          <input
            className="input"
            value={draft.ollama_url}
            onChange={(e) => setDraft({ ...draft, ollama_url: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Repository roots (one path per line)</label>
          <textarea
            className="input"
            rows={4}
            value={rootsText}
            onChange={(e) => setRootsText(e.target.value)}
            placeholder={"/Users/you/Projects"}
            style={{ fontFamily: "var(--mono)", resize: "vertical" }}
          />
          <p style={{ color: "var(--text2)", fontSize: 12, margin: "4px 0 0" }}>
            Choose repositories or their parent folders. Only direct children
            are scanned, up to 64 repositories.
          </p>
        </div>
        <label
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            fontSize: 12.5,
            marginBottom: 16,
          }}
        >
          <input
            type="checkbox"
            checked={draft.reduce_motion}
            onChange={(e) =>
              setDraft({ ...draft, reduce_motion: e.target.checked })
            }
          />
          Reduce motion
        </label>
        <button
          className="btn primary"
          onClick={() => void save()}
          disabled={!s.bridge || saving}
        >
          {saving ? "Saving" : "Save settings"}
        </button>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        {saved && (
          <span className="chip ok" style={{ marginLeft: 10 }}>
            SAVED
          </span>
        )}
      </Panel>
    </div>
  );
}
