"use client";
import { useEffect, useId, useRef, useState } from "react";
import { parseSubdeck } from "@/lib/subdeck";
import { api, refusal } from "./api";
import { plural, when } from "./format";
import Modal from "./Modal";
import Spinner from "./Spinner";

interface Settings {
  root: string;
  syncedAt: string | null;
  subdecks: string[];
}

const LAST_SUBDECK = "mufradat.subdeck";

/** What the export will do with each card, from what the last sync found of Anki. */
function sentences(settings: Settings, target: string, count: number, known: number): string[] {
  if (settings.syncedAt === null) {
    return [`Anki has not been synced, so every card goes to ${target}. Anki keeps a card it already has where it is, and an empty deck may appear.`];
  }
  const fresh = count - known;
  const lines: string[] = [];
  if (fresh > 0) lines.push(`${fresh} ${plural(fresh, "card")} ${fresh === 1 ? "is" : "are"} new to Anki and ${fresh === 1 ? "goes" : "go"} to ${target}.`);
  if (known > 0) lines.push(`${known} ${plural(known, "card")} ${known === 1 ? "is" : "are"} already in Anki and ${known === 1 ? "stays where it is" : "stay where they are"}.`);
  lines.push(`Last synced ${when(settings.syncedAt)}.`);
  return lines;
}

export default function ExportButton({ q, count, known }: { q: string; count: number; known: number }) {
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [sub, setSub] = useState("");
  const [last, setLast] = useState("");
  const [preparing, setPreparing] = useState(false);
  const building = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const id = useId();
  const anchor = `--${id.replace(/[^a-z0-9]/gi, "")}`;

  useEffect(() => {
    const el = notice.current;
    if (!el) return;
    if (message && !el.matches(":popover-open")) el.showPopover();
    if (!message && el.matches(":popover-open")) el.hidePopover();
  }, [message]);

  function openDialog() {
    setSub("");
    setLast(localStorage.getItem(LAST_SUBDECK) ?? "");
    setSettings(null);
    api<Settings>("/api/anki").then(setSettings, () => undefined);
    setOpen(true);
  }

  const parsed = parseSubdeck(sub, settings?.root ?? "");
  const target = settings && "sub" in parsed ? (parsed.sub ? `${settings.root}::${parsed.sub}` : settings.root) : null;
  const offered = [...new Set([last, ...(settings?.subdecks ?? [])].filter((name) => name !== ""))];

  async function exportDeck() {
    if (building.current || "error" in parsed) return;
    building.current = true;
    setPreparing(true);
    setMessage("");
    try {
      const params = new URLSearchParams();
      if (q.trim() !== "") params.set("q", q);
      if (parsed.sub) params.set("sub", parsed.sub);
      const res = await fetch(params.size > 0 ? `/api/export?${params}` : "/api/export");
      if (!res.ok) throw await refusal(res);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "arabic-deck.apkg";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      if (parsed.sub) localStorage.setItem(LAST_SUBDECK, parsed.sub);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      building.current = false;
      setPreparing(false);
      setOpen(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="action min-h-control min-w-control px-0"
        title={`Export ${count} approved ${plural(count, "card")}`}
        disabled={count === 0}
        style={{ anchorName: anchor }}
        onClick={openDialog}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" />
        </svg>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy={`${id}-title`} className="text-sm max-w-lg p-0">
        <form
          className="p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void exportDeck();
          }}
        >
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-title">Export approved cards</h2>
          {settings && target !== null && (
            <div className="mt-2 space-y-1">
              {sentences(settings, target, count, known).map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
          <label className="mt-4 block font-medium">
            Subdeck, optional
            <input
              className="field mt-1 font-normal"
              list={`${id}-subdecks`}
              value={sub}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={"error" in parsed || undefined}
              aria-describedby={`${id}-hint`}
              onChange={(e) => setSub(e.target.value)}
            />
          </label>
          <datalist id={`${id}-subdecks`}>
            {offered.map((name) => <option key={name} value={name} />)}
          </datalist>
          {"error" in parsed ? (
            <p id={`${id}-hint`} role="alert" className="mt-1 break-words text-danger">{parsed.error}</p>
          ) : (
            <p id={`${id}-hint`} className="mt-1 text-quiet">
              Inside {settings?.root ?? "the deck"}. Leave it blank to use the deck itself; write :: for a deeper level.
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" className="action" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="action-main" disabled={"error" in parsed || preparing} aria-busy={preparing || undefined}>
              {preparing && <Spinner size={14} />}
              {preparing ? "Exporting" : `Export ${count} ${plural(count, "card")}`}
            </button>
          </div>
        </form>
      </Modal>
      <div
        ref={notice}
        popover="auto"
        role="alert"
        className="options options-end max-w-[min(28rem,calc(100vw-2.5rem))] break-words px-3 py-2 text-sm text-danger"
        style={{ positionAnchor: anchor }}
        onToggle={(e) => e.newState === "closed" && setMessage("")}
      >
        {message}
      </div>
      <p role="status" className="sr-only">{preparing ? "Preparing the deck…" : ""}</p>
    </>
  );
}
