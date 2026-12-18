"use client";
import { useEffect, useState } from "react";
import type { SettingGroup } from "@/lib/config";
import type { SettingView } from "@/lib/settings";
import type { Choice } from "@/lib/voices";
import { api, put } from "./api";
import HelpTip from "./HelpTip";
import Modal from "./Modal";
import Spinner from "./Spinner";

const GROUPS: { id: SettingGroup; title: string }[] = [
  { id: "anki", title: "Anki" },
  { id: "workspace", title: "Workspace" },
  { id: "audio", title: "Audio, from Google Cloud Text-to-Speech" },
  { id: "examples", title: "Example sentences, from Mistral" },
];

const inputMode = (kind: SettingView["kind"]) => (kind === "integer" ? "numeric" : kind === "number" ? "decimal" : undefined);

/** What a field starts with: the file's text, and for a choice what applies, since a choice always shows one. */
const shown = (s: SettingView) => (s.kind === "choice" ? s.value || s.fallback : s.value);

/** The choices of a setting by group, with the current value kept in the list when the file holds one that is not listed. */
function groups(s: SettingView): [string, Choice[]][] {
  const current = shown(s);
  const all = s.options.some((o) => o.value === current) ? s.options : [{ value: current, label: current, group: "Other" }, ...s.options];
  const by = new Map<string, Choice[]>();
  for (const o of all) by.set(o.group, [...(by.get(o.group) ?? []), o]);
  return [...by];
}

export default function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [settings, setSettings] = useState<SettingView[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProblem("");
    setRemoved(new Set());
    api<{ settings: SettingView[] }>("/api/settings").then(
      ({ settings: all }) => {
        setSettings(all);
        setDraft(Object.fromEntries(all.map((s) => [s.key, shown(s)])));
      },
      (e: Error) => setProblem(e.message),
    );
  }, [open]);

  const changes = (settings ?? []).filter((s) => !s.env && (s.kind === "secret" ? draft[s.key] !== "" || removed.has(s.key) : draft[s.key] !== shown(s)));

  async function save() {
    setBusy(true);
    setProblem("");
    try {
      const values = Object.fromEntries(changes.map((s) => [s.key, removed.has(s.key) ? null : draft[s.key]]));
      await put("/api/settings", { values });
      onClose();
      window.location.reload();
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="settings-title" className="max-h-[90vh] max-w-xl overflow-y-auto p-0 text-sm">
      <div className="p-6">
        <h2 id="settings-title" className="text-xl font-semibold tracking-title">Settings</h2>
        {GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className="mt-6">
            <h3 id={`settings-group-${group.id}`} className="text-sm font-medium text-quiet">{group.title}</h3>
            <div className="mt-3 grid gap-4">
              {(settings ?? []).filter((s) => s.group === group.id).map((s) => {
                const explanation = s.env ? `Set by ${s.env}, which wins over the file.` : s.help;
                const helpId = `settings-help-${s.key}`;
                return (
                  <div key={s.key} className="grid gap-1">
                    <div className="flex items-center gap-1">
                      <label htmlFor={`settings-${s.key}`} className="text-quiet">{s.label}</label>
                      {explanation && <HelpTip id={helpId} label={`About ${s.label}`}>{explanation}</HelpTip>}
                    </div>
                    {s.kind === "choice" ? (
                      <select
                        id={`settings-${s.key}`}
                        className="field"
                        disabled={s.env !== null}
                        value={draft[s.key] ?? ""}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      >
                        {groups(s).map(([group, choices]) => (
                          <optgroup key={group} label={group}>
                            {choices.map((o) => (
                              <option key={o.value} value={o.value}>{o.value === s.fallback ? `${o.label} (default)` : o.label}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    ) : s.key === "deck_description" ? (
                      <textarea
                        id={`settings-${s.key}`}
                        className="field py-2"
                        rows={3}
                        disabled={s.env !== null}
                        value={draft[s.key] ?? ""}
                        placeholder={s.fallback}
                        aria-describedby={explanation ? helpId : undefined}
                        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      />
                    ) : (
                      <input
                        id={`settings-${s.key}`}
                        className="field"
                        type={s.kind === "secret" ? "password" : "text"}
                        autoComplete="off"
                        spellCheck={false}
                        inputMode={inputMode(s.kind)}
                        disabled={s.env !== null || removed.has(s.key)}
                        value={draft[s.key] ?? ""}
                        placeholder={s.kind === "secret" ? (s.set ? "Set. Type to replace it." : "Not set") : s.fallback}
                        aria-describedby={explanation ? helpId : undefined}
                        onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })}
                      />
                    )}
                    {s.kind === "secret" && s.set && !s.env && (
                      <label className="toggle">
                        <input
                          type="checkbox"
                          checked={removed.has(s.key)}
                          onChange={(e) => setRemoved(new Set(e.target.checked ? [...removed, s.key] : [...removed].filter((k) => k !== s.key)))}
                        />
                        Remove the key
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {problem && <p role="alert" className="mt-4 break-words text-danger">{problem}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button className="action" onClick={onClose}>Cancel</button>
          <button className="action-main" disabled={busy || changes.length === 0} onClick={save}>
            {busy && <Spinner size={14} />}
            {busy ? "Saving" : "Save"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
