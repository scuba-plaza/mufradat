"use client";
import { useEffect, useRef, useState } from "react";
import { type AnkiRequest } from "@/lib/anki/view";
import { listPath } from "@/lib/paging";
import type { Word } from "@/lib/types";
import { plainExample } from "@/lib/validate";
import ActionBar from "./ActionBar";
import AnkiDialog from "./AnkiDialog";
import { api, post, put, type Refusal } from "./api";
import Clip from "./Clip";
import ExampleText from "./ExampleText";
import FormsDialog from "./FormsDialog";
import InlineText from "./InlineText";
import { keyPressed } from "./keys";
import ResetDialog from "./ResetDialog";
import DetailsDialog from "./DetailsDialog";
import WordBadges from "./WordBadges";

const SAVE_TEXT = { idle: "", saving: "Saving…", saved: "Saved", failed: "Not saved" };

function formsAudio(word: Word): { tone: string; state: string } {
  const clips = word.forms.map((f) => word.audio[f.id]);
  if (clips.some((c) => c?.error)) return { tone: "border-danger", state: "a form has an audio error" };
  if (clips.some((c) => c?.outdated)) return { tone: "border-warn", state: "audio of a form is out of date" };
  if (word.forms.length === 0) return { tone: "border-dashed border-rule-strong", state: "" };
  if (clips.some((c) => !c?.key)) return { tone: "border-dashed border-rule-strong", state: "a form has no audio" };
  return { tone: "border-rule-strong", state: "" };
}

/** One word on its screen: the text is edited where it is shown, and the actions stay in the bar below. */
export default function WordScreen({ initial, total, q }: { initial: Word; total: number; q: string }) {
  const [word, setWord] = useState(initial);
  const [saved, setSaved] = useState<keyof typeof SAVE_TEXT>("idle");
  const [problems, setProblems] = useState<string[]>([]);
  const [exampleBusy, setExampleBusy] = useState(false);
  const [exampleProblem, setExampleProblem] = useState("");
  const [formsOpen, setFormsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [ankiOpen, setAnkiOpen] = useState(false);
  const [tagProblem, setTagProblem] = useState("");
  const [wordMessage, setWordMessage] = useState("");
  const [leaving, setLeaving] = useState(false);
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
        setWord((await put<{ word: Word }>(`/api/words/${word.id}`, patch)).word);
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
          const next = (await put<{ word: Word }>(`/api/words/${word.id}`, { tags: change(tags.current) })).word;
          tags.current = next.tags;
          setWord(next);
          setTagProblem("");
          setSaved("saved");
          resolve(true);
        } catch (e) {
          setTagProblem((e as Error).message);
          setSaved("failed");
          setDetailsOpen(true);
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
        setWord((await post<{ word: Word }>("/api/mistral", { id: word.id })).word);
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
        await post(`/api/words/${word.id}/approve`, {});
        window.location.assign("/next");
      } catch (e) {
        setLeaving(false);
        setProblems((e as Refusal).problems ?? [(e as Error).message]);
      }
    });
  }

  function reset() {
    setLeaving(true);
    later(async () => {
      try {
        await api(`/api/words/${word.id}`, { method: "DELETE" });
        window.location.assign(listPath(q));
      } catch (e) {
        setLeaving(false);
        setResetOpen(false);
        setProblems([(e as Error).message]);
      }
    });
  }

  function editAnki(requests: AnkiRequest[]) {
    later(async () => {
      try {
        for (const request of requests) setWord((await put<{ word: Word }>(`/api/words/${word.id}/anki`, request)).word);
      } catch (e) {
        setProblems([(e as Error).message]);
      }
    });
  }

  useEffect(() => {
    const play = (name: string) => document.querySelector<HTMLButtonElement>(`button[title="Play ${name}"], button[title="Playing ${name}"]`)?.click();
    const go = (direction: "previous" | "next") =>
      later(async () => {
        try {
          const { href } = await api<{ href: string | null }>(`/api/step?${new URLSearchParams({ id: word.id, dir: direction, q })}`);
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
  }, [word.id, q]);

  const forms = formsAudio(word);
  return (
    <div className="pb-[var(--bar-h)]">
      <h1 className="sr-only">{word.headword}</h1>
      <div className="flex items-center justify-between gap-4 px-1 py-1 text-sm text-quiet">
        <div className="flex shrink-0 items-center gap-1">
          <span>{word.rank > 0 ? `Word ${word.rank} of ${total}` : ""}</span>
          <button className="action-quiet min-w-control-sm px-2" title="Reset word" aria-haspopup="dialog" onClick={() => setResetOpen(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
            </svg>
          </button>
          <button className="action-quiet min-w-control-sm px-2" title="Details" aria-haspopup="dialog" onClick={() => { setTagProblem(""); setDetailsOpen(true); }}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><path d="M7 7h.01" />
            </svg>
          </button>
          <button className="action-quiet min-w-control-sm gap-1.5 px-2" title="In Anki" aria-haspopup="dialog" onClick={() => setAnkiOpen(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="6" width="14" height="14" rx="2" /><path d="M7 6V4a1 1 0 0 1 1-1h11a2 2 0 0 1 2 2v11a1 1 0 0 1-1 1h-3" />
            </svg>
            <span className="sr-only">In Anki</span>
            <WordBadges anki={word.anki} status />
          </button>
        </div>
        <div className="flex min-w-0 items-center gap-3">
          {wordMessage && <span role="alert" title={wordMessage} className="min-w-0 truncate text-right text-xs text-danger">{wordMessage}</span>}
          <span role="status" className="shrink-0">{SAVE_TEXT[saved]}</span>
        </div>
      </div>

      <div className="mt-4 text-center">
        <Clip word={word} slot="word" name="the word" text={word.headword} onWord={setWord} onMessage={setWordMessage}>
          <InlineText label="Arabic headword" value={word.headword} arabic className="text-center text-ar-xl" onSave={(headword) => save({ headword })} />
          <InlineText label="Hint Arabic" placeholder="Add a hint for the Arabic side" value={word.hintAr} className="mt-1.5 text-center text-[1rem] text-quiet min-[1024px]:mt-2" onSave={(hintAr) => save({ hintAr })} />
        </Clip>
        <section aria-label="Forms" className={`panel mx-auto mt-3 flex items-center border px-2 py-2 min-[1024px]:mt-4 ${forms.tone}`}>
          <div className="flex flex-1 flex-wrap items-center justify-center gap-x-6 gap-y-2 pl-[var(--control-h-sm)]">
            {word.forms.length === 0 && <span className="text-sm text-quiet">No forms</span>}
            {word.forms.map((f) => (
              <div key={f.id} className="flex items-center gap-2">
                <span className="text-xs text-quiet">{f.label}</span>
                <span className="ar text-ar-stacked" lang="ar" dir="rtl">{f.arabic}</span>
                <Clip readOnly word={word} slot={f.id} name={f.label} text={f.arabic} onWord={setWord} />
              </div>
            ))}
          </div>
          <button className="action-quiet min-w-control-sm px-2" title={word.forms.length ? "Edit forms" : "Add forms"} aria-haspopup="dialog" onClick={() => setFormsOpen(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {word.forms.length ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></> : <><path d="M12 5v14" /><path d="M5 12h14" /></>}
            </svg>
          </button>
          {forms.state && <span className="sr-only">{forms.state}</span>}
        </section>
        <InlineText label="English meaning" placeholder="Add the English meaning" value={word.english} className="mt-2 text-center text-2xl font-medium tracking-title min-[1024px]:mt-3" onSave={(english) => save({ english })} />
        <InlineText label="Hint English" placeholder="Add a hint for the English side" value={word.hintEn} className="mt-0.5 text-center text-[1rem] text-quiet min-[1024px]:mt-1" onSave={(hintEn) => save({ hintEn })} />
      </div>

      <div className="mt-3 text-center min-[1024px]:mt-5">
        <Clip
          word={word}
          slot="example"
          name="the example"
          text={plainExample(word.example)}
          onWord={setWord}
          extra={{ label: "New example", busy: exampleBusy, onSelect: generateExample }}
          problem={exampleProblem || word.exampleError || ""}
        >
          <ExampleText value={word.example} words={[word.headword, ...word.forms.map((f) => f.arabic)]} onSave={(example) => save({ example })} />
          <InlineText label="Example in English" placeholder="Add the English translation" value={word.exampleEn} className="mt-2 text-center text-lg" onSave={(exampleEn) => save({ exampleEn })} />
        </Clip>
      </div>

      <DetailsDialog word={word} open={detailsOpen} onClose={() => setDetailsOpen(false)} save={save} saveTags={saveTags} tagProblem={tagProblem} clearTagProblem={() => setTagProblem("")} problems={problems} />
      <AnkiDialog word={word} open={ankiOpen} onClose={() => setAnkiOpen(false)} edit={editAnki} problems={problems} />
      <FormsDialog word={word} open={formsOpen} onClose={() => setFormsOpen(false)} save={save} onWord={setWord} />
      <ResetDialog word={word} open={resetOpen} busy={leaving} onClose={() => setResetOpen(false)} onReset={reset} />
      <ActionBar word={word} problems={problems} leaving={leaving} onApprove={approve} />
    </div>
  );
}
