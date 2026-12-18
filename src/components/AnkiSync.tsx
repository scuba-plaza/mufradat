"use client";
import { useEffect, useRef, useState } from "react";
import type { SyncSummary } from "@/lib/anki/sync";
import { api } from "./api";
import { syncSentences } from "./anki-sentences";
import { when } from "./format";
import HelpTip from "./HelpTip";
import Modal from "./Modal";
import Spinner from "./Spinner";

interface Settings {
  root: string;
  syncedAt: string | null;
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
            Reads the Anki deck “<strong>{settings.root}</strong>” and its subdecks.
            {settings.syncedAt ? ` Last synced ${when(settings.syncedAt)}.` : " Not synced yet."}{" "}
            <HelpTip label="About reading Anki">It reads a copy of Anki&rsquo;s collection file, so Anki can stay open and nothing is written to it.</HelpTip>
          </p>
        )}
        {summary && (
          <div role="status" className="mt-3">
            <ul className="list-disc space-y-1 pl-5">
              {syncSentences(summary).map((line) => (
                <li key={line.text}>
                  {line.text}
                  {line.tip && <> <HelpTip label="More about this">{line.tip}</HelpTip></>}
                </li>
              ))}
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
