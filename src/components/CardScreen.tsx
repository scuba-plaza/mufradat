"use client";
import { useEffect, useRef, useState } from "react";
import { ankiGlance, type AnkiEditRequest } from "@/lib/anki-state";
import { listPath } from "@/lib/paging";
import type { Note } from "@/lib/types";
import { plainExample } from "@/lib/validate";
import ActionBar from "./ActionBar";
import { FlagGlyph } from "./AnkiMarks";
import { api, post, put, type Refusal } from "./api";
import Clip from "./Clip";
import ExampleText from "./ExampleText";
import FormsDialog from "./FormsDialog";
import InlineText from "./InlineText";
import { keyPressed } from "./keys";
import ResetDialog from "./ResetDialog";
import TagsAndDetailsDialog from "./TagsAndDetailsDialog";

const SAVE_TEXT = { idle: "", saving: "Saving…", saved: "Saved", failed: "Not saved" };

function formsAudio(note: Note): { tone: string; state: string } {
  const clips = note.forms.map((f) => note.audio[f.id]);
  if (clips.some((c) => c?.error)) return { tone: "border-danger", state: "a form has an audio error" };
  if (clips.some((c) => c?.outdated)) return { tone: "border-warn", state: "audio of a form is out of date" };
  if (note.forms.length === 0) return { tone: "border-dashed border-rule-strong", state: "" };
  if (clips.some((c) => !c?.key)) return { tone: "border-dashed border-rule-strong", state: "a form has no audio" };
  return { tone: "border-rule-strong", state: "" };
}

/** One word as its card: the text is edited where it is shown, and the actions stay in the bar below. */
export default function CardScreen({ initial, total, q }: { initial: Note; total: number; q: string }) {
  const [note, setNote] = useState(initial);
  const [saved, setSaved] = useState<keyof typeof SAVE_TEXT>("idle");
  const [problems, setProblems] = useState<string[]>([]);
  const [exampleBusy, setExampleBusy] = useState(false);
  const [exampleProblem, setExampleProblem] = useState("");
  const [formsOpen, setFormsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [dialogFocus, setDialogFocus] = useState<"tags" | "anki">("tags");
  const [tagProblem, setTagProblem] = useState("");
  const [wordMessage, setWordMessage] = useState("");
  const [leaving, setLeaving] = useState(false);
  const tagsButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const tags = useRef(initial.tags);

  /** Changes happen one at a time, in the order they were made, so that approving never overtakes a save. */
  const later = (work: () => Promise<void>) => {
    queue.current = queue.current.then(work);
  };

  function save(patch: Record<string, unknown>) {
    setSaved("saving");
    later(async () => {
      try {
        setNote((await put<{ note: Note }>(`/api/notes/${note.id}`, patch)).note);
        setProblems([]);
        if ("example" in patch) setExampleProblem("");
        setSaved("saved");
      } catch (e) {
        setProblems([(e as Error).message]);
        setSaved("failed");
      }
    });
  }

  function saveTags(change: (tags: string[]) => string[]): Promise<boolean> {
    setSaved("saving");
    return new Promise((resolve) =>
      later(async () => {
        try {
          const next = (await put<{ note: Note }>(`/api/notes/${note.id}/tags`, { tags: change(tags.current) })).note;
          tags.current = next.tags;
          setNote(next);
          setTagProblem("");
          setSaved("saved");
          resolve(true);
        } catch (e) {
          setTagProblem((e as Error).message);
          setSaved("failed");
          setDialogFocus("tags");
          setTagsOpen(true);
          resolve(false);
        }
      }),
    );
  }

  function generateExample() {
    if (exampleBusy) return;
    setExampleBusy(true);
    setExampleProblem("");
    later(async () => {
      try {
        setNote((await post<{ note: Note }>("/api/mistral", { id: note.id })).note);
        setProblems([]);
      } catch (e) {
        setExampleProblem((e as Error).message);
      } finally {
        setExampleBusy(false);
      }
    });
  }

  function approve() {
    setLeaving(true);
    later(async () => {
      try {
        await post(`/api/notes/${note.id}/approve`, {});
        window.location.assign("/next");
      } catch (e) {
        setLeaving(false);
        setProblems((e as Refusal).errors ?? [(e as Error).message]);
      }
    });
  }

  function reset() {
    setLeaving(true);
    later(async () => {
      try {
        await api(`/api/notes/${note.id}`, { method: "DELETE" });
        window.location.assign(listPath(q));
      } catch (e) {
        setLeaving(false);
        setResetOpen(false);
        setProblems([(e as Error).message]);
      }
    });
  }

  function editAnki(requests: AnkiEditRequest[]) {
    later(async () => {
      try {
        for (const request of requests) setNote((await put<{ note: Note }>(`/api/notes/${note.id}/anki`, request)).note);
      } catch (e) {
        setProblems([(e as Error).message]);
      }
    });
  }

  function setSuspended(request: () => Promise<{ note: Note }>) {
    later(async () => {
      try {
        setNote((await request()).note);
      } catch (e) {
        setProblems([(e as Error).message]);
      }
    });
  }

  const suspend = () => setSuspended(() => post(`/api/notes/${note.id}/suspend`, {}));
  const unsuspend = () => setSuspended(() => api(`/api/notes/${note.id}/suspend`, { method: "DELETE" }));

  useEffect(() => {
    const play = (name: string) => document.querySelector<HTMLButtonElement>(`button[title="Play ${name}"], button[title="Playing ${name}"]`)?.click();
    const go = (direction: "previous" | "next") =>
      later(async () => {
        try {
          const { href } = await api<{ href: string | null }>(`/api/step?${new URLSearchParams({ id: note.id, dir: direction, q })}`);
          if (href) window.location.assign(href);
        } catch (e) {
          setProblems([(e as Error).message]);
        }
      });
    function onKey(e: KeyboardEvent) {
      const key = keyPressed(e);
      if (!key) return;
      e.preventDefault();
      if (e.repeat) return;
      if (key === "previous" || key === "next") go(key);
      else if (key === "playWord") play("the word");
      else if (key === "playExample") play("the example");
    }
    window.addEventListener("keydown", onKey);
    document.documentElement.dataset.keys = "on";
    return () => {
      window.removeEventListener("keydown", onKey);
      delete document.documentElement.dataset.keys;
    };
  }, [note.id, q]);

  const forms = formsAudio(note);
  const glance = ankiGlance(note);
  const openDialog = (focus: "tags" | "anki") => {
    opener.current = document.activeElement;
    setTagProblem("");
    setDialogFocus(focus);
    setTagsOpen(true);
  };
  /** A dialog gives the focus back to its opener, which is gone when it was the glance button and the last flag was cleared. */
  const closeDialog = () => {
    setTagsOpen(false);
    if (opener.current && !opener.current.isConnected) tagsButton.current?.focus();
  };

  return (
    <div className="pb-[var(--bar-h)]">
      <h1 className="sr-only">{note.lemma}</h1>
      <div className="flex items-center justify-between gap-4 px-1 py-1 text-sm text-quiet">
        <div className="flex shrink-0 items-center gap-1">
          <span>{note.rank > 0 ? `Word ${note.rank} of ${total}` : ""}</span>
          <button className="action-quiet min-w-control-sm px-2" title="Reset word" aria-haspopup="dialog" onClick={() => setResetOpen(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
            </svg>
          </button>
          <button
            className="action-quiet min-w-control-sm px-2"
            title={note.suspended ? "Unsuspend word" : "Suspend word"}
            onClick={note.suspended ? unsuspend : suspend}
          >
            {note.suspended ? (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="currentColor" stroke="none">
                <path d="M8 5l11 7-11 7z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M9 5v14M15 5v14" />
              </svg>
            )}
          </button>
          <button ref={tagsButton} className="action-quiet min-w-control-sm px-2" title="Tags and details" aria-haspopup="dialog" onClick={() => openDialog("tags")}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><path d="M7 7h.01" />
            </svg>
          </button>
          {glance && (
            <button className="action-quiet min-w-control-sm gap-1 px-2" title={`In Anki: ${glance.text}`} aria-haspopup="dialog" onClick={() => openDialog("anki")}>
              {glance.flags.map((f) => <FlagGlyph key={f.number} flag={f} />)}
              {glance.half && (
                <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
                  <path d="M4 2.5v7M8 2.5v7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-3">
          {wordMessage && <span role="alert" title={wordMessage} className="min-w-0 truncate text-right text-xs text-danger">{wordMessage}</span>}
          <span role="status" className="shrink-0">{SAVE_TEXT[saved]}</span>
        </div>
      </div>

      <div className="mt-4 text-center">
        <Clip note={note} slot="word" name="the word" text={note.lemma} onNote={setNote} onMessage={setWordMessage}>
          <InlineText label="Arabic headword" value={note.lemma} arabic className="text-center text-ar-xl" onSave={(lemma) => save({ lemma })} />
          <InlineText label="Hint Arabic" placeholder="Add a hint for the Arabic side" value={note.hintAr} className="mt-1.5 text-center text-[1rem] text-quiet min-[1024px]:mt-2" onSave={(hintAr) => save({ hintAr })} />
        </Clip>
        <section aria-label="Forms" className={`panel mx-auto mt-3 flex items-center border px-2 py-2 min-[1024px]:mt-4 ${forms.tone}`}>
          <div className="flex flex-1 flex-wrap items-center justify-center gap-x-6 gap-y-2 pl-[var(--control-h-sm)]">
            {note.forms.length === 0 && <span className="text-sm text-quiet">No forms</span>}
            {note.forms.map((f) => (
              <div key={f.id} className="flex items-center gap-2">
                <span className="text-xs text-quiet">{f.label}</span>
                <span className="ar text-ar-stacked" lang="ar" dir="rtl">{f.arabic}</span>
                <Clip readOnly note={note} slot={f.id} name={f.label} text={f.arabic} onNote={setNote} />
              </div>
            ))}
          </div>
          <button className="action-quiet min-w-control-sm px-2" title={note.forms.length ? "Edit forms" : "Add forms"} aria-haspopup="dialog" onClick={() => setFormsOpen(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {note.forms.length ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></> : <><path d="M12 5v14" /><path d="M5 12h14" /></>}
            </svg>
          </button>
          {forms.state && <span className="sr-only">{forms.state}</span>}
        </section>
        <InlineText label="English meaning" placeholder="Add the English meaning" value={note.english} className="mt-2 text-center text-2xl font-medium tracking-title min-[1024px]:mt-3" onSave={(english) => save({ english })} />
        <InlineText label="Hint English" placeholder="Add a hint for the English side" value={note.hint} className="mt-0.5 text-center text-[1rem] text-quiet min-[1024px]:mt-1" onSave={(hint) => save({ hint })} />
      </div>

      <div className="mt-3 text-center min-[1024px]:mt-5">
        <Clip
          note={note}
          slot="example"
          name="the example"
          text={plainExample(note.example)}
          onNote={setNote}
          extra={{ label: "New example", busy: exampleBusy, onSelect: generateExample }}
          problem={exampleProblem || note.exampleError || ""}
        >
          <ExampleText value={note.example} words={[note.lemma, ...note.forms.map((f) => f.arabic)]} onSave={(example) => save({ example })} />
          <InlineText label="Example in English" placeholder="Add the English translation" value={note.exampleEn} className="mt-2 text-center text-lg" onSave={(exampleEn) => save({ exampleEn })} />
        </Clip>
      </div>

      <TagsAndDetailsDialog note={note} open={tagsOpen} focus={dialogFocus} onClose={closeDialog} save={save} saveTags={saveTags} editAnki={editAnki} tagProblem={tagProblem} clearTagProblem={() => setTagProblem("")} problems={problems} />
      <FormsDialog note={note} open={formsOpen} onClose={() => setFormsOpen(false)} save={save} onNote={setNote} />
      <ResetDialog note={note} open={resetOpen} busy={leaving} onClose={() => setResetOpen(false)} onReset={reset} />
      <ActionBar note={note} problems={problems} leaving={leaving} onApprove={approve} onUnsuspend={unsuspend} />
    </div>
  );
}
