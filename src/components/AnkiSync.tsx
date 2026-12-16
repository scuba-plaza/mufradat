"use client";
import { useEffect, useRef, useState } from "react";
import type { SyncSummary } from "@/lib/anki-sync";
import { flagOf } from "@/lib/types";
import { api } from "./api";
import { plural } from "./format";
import Modal from "./Modal";
import Spinner from "./Spinner";

interface Settings {
  root: string;
  syncedAt: string | null;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** One sentence per thing worth knowing; a count of nothing says nothing. */
export function sentences(s: SyncSummary): string[] {
  const found = [`${s.notes} ${plural(s.notes, "card")} here ${s.notes === 1 ? "is" : "are"} in Anki, ${s.cards} Anki ${plural(s.cards, "card")}.`];
  if (s.flags.length > 0) {
    const kinds = s.flags.map((f) => `${f.cards} ${flagOf(f.number)?.fix ? f.label : `${f.colour} (free)`}`);
    found.push(`Flagged: ${kinds.join(", ")}.`);
  }
  const counts = [
    s.suspended > 0 && `${s.suspended} suspended`,
    s.leeches > 0 && `${s.leeches} ${s.leeches === 1 ? "leech" : "leeches"}`,
    s.marked > 0 && `${s.marked} marked`,
  ].filter(Boolean);
  if (counts.length > 0) found.push(`${counts.join(", ")}.`);
  if (s.changed > 0) found.push(`${s.changed} changed here since Anki had ${s.changed === 1 ? "it" : "them"}: export again to update.`);
  if (s.notInAnki > 0) found.push(`${s.notInAnki} approved ${plural(s.notInAnki, "card")} not in Anki yet.`);
  if (s.outside.cards > 0) found.push(`${s.outside.cards} ${plural(s.outside.cards, "card")} of yours ${s.outside.cards === 1 ? "is" : "are"} in Anki outside ${s.root}: ${s.outside.decks.join(", ")}.`);
  if (s.strangers > 0) found.push(`${s.strangers} ${plural(s.strangers, "note")} in ${s.root} ${s.strangers === 1 ? "is" : "are"} not a card here.`);
  return found;
}

export default function AnkiSync({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const synced = useRef(false);

  useEffect(() => {
    if (!open) return;
    setSummary(null);
    setProblem("");
    api<Settings>("/api/anki").then(setSettings, (e: Error) => setProblem(e.message));
  }, [open]);

  async function sync() {
    setBusy(true);
    setProblem("");
    try {
      const result = await api<SyncSummary>("/api/anki/sync", { method: "POST" });
      synced.current = true;
      setSummary(result);
      setSettings({ root: result.root, syncedAt: result.syncedAt });
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    onClose();
    if (synced.current) window.location.reload();
  }

  return (
    <Modal open={open} onClose={close} labelledBy="anki-sync-title" className="text-sm max-w-lg p-0">
      <div className="p-6">
        <h2 id="anki-sync-title" className="text-xl font-semibold tracking-title">Sync with Anki</h2>
        {settings && (
          <p className="mt-2">
            Reads the deck <strong>{settings.root}</strong> and its subdecks from Anki&rsquo;s collection file, a copy of it, so Anki can stay open and nothing is written to it.
            {settings.syncedAt ? ` Last synced ${when(settings.syncedAt)}.` : " Not synced yet."}
          </p>
        )}
        {summary && (
          <div role="status" className="mt-3">
            <ul className="list-disc space-y-1 pl-5">
              {sentences(summary).map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        )}
        {problem && <p role="alert" className="mt-3 break-words text-danger">{problem}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button className="action" onClick={close}>Close</button>
          <button className="action-main" disabled={busy || !settings} onClick={sync}>
            {busy && <Spinner size={14} />}
            {busy ? "Syncing" : "Sync"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
