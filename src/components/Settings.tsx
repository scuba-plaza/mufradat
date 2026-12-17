"use client";
import { useEffect, useState } from "react";
import type { SettingGroup, SettingView } from "@/lib/settings";
import { api, put } from "./api";
import Modal from "./Modal";
import Spinner from "./Spinner";

const GROUPS: { id: SettingGroup; title: string }[] = [
  { id: "anki", title: "Anki" },
  { id: "workspace", title: "Workspace" },
  { id: "audio", title: "Audio, from Google Cloud Text-to-Speech" },
  { id: "examples", title: "Example sentences, from Mistral" },
];

const HELP: Record<string, string> = {
  deck_name: "The one Anki deck: an export puts cards in it or in a subdeck of it, and Sync with Anki reads it and its subdecks.",
  deck_description: "What Anki shows for the deck. An export writes it into the package, and importing the package sets it on the deck, replacing the one there.",
  anki_collection: "Anki's collection file. Sync with Anki reads a copy of it and never writes to it.",
  model_id: "Anki's id for the note type. A note Anki already has keeps the note type it was exported with: use the id it was first exported with.",
  workspace: "The folder with the cards, the audio and the backups. Mufradat opens the folder you name, with the cards that are in it, or none.",
  google_credentials_file: "A service account file, or application default credentials.",
  audio_rate: "From 0.25 to 4.",
  mistral_agent_id: "The Mistral agent that writes the examples.",
  mistral_agent_version: "The version of that agent.",
};

const inputMode = (kind: SettingView["kind"]) => (kind === "integer" ? "numeric" : kind === "number" ? "decimal" : undefined);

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
        setDraft(Object.fromEntries(all.map((s) => [s.key, s.value])));
      },
      (e: Error) => setProblem(e.message),
    );
  }, [open]);

  const changes = (settings ?? []).filter((s) => !s.env && (s.kind === "secret" ? draft[s.key] !== "" || removed.has(s.key) : draft[s.key] !== s.value));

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
        <p className="mt-1 text-quiet">
          What <code>config.toml</code> holds. A field left empty uses its default, shown in grey, and Save changes the file.
        </p>
        {GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className="mt-6">
            <h3 id={`settings-group-${group.id}`} className="text-sm font-medium text-quiet">{group.title}</h3>
            <div className="mt-3 grid gap-4">
              {(settings ?? []).filter((s) => s.group === group.id).map((s) => {
                const note = s.env ? `Set by the environment variable ${s.env}, which wins over the file.` : HELP[s.key];
                const helpId = `settings-help-${s.key}`;
                return (
                  <div key={s.key} className="grid gap-1">
                    <label htmlFor={`settings-${s.key}`} className="text-quiet">{s.label}</label>
                    {s.key === "deck_description" ? (
                      <textarea
                        id={`settings-${s.key}`}
                        className="field py-2"
                        rows={3}
                        disabled={s.env !== null}
                        value={draft[s.key] ?? ""}
                        placeholder={s.fallback}
                        aria-describedby={note ? helpId : undefined}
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
                        aria-describedby={note ? helpId : undefined}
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
                    {note && <p id={helpId} className="text-quiet">{note}</p>}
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
