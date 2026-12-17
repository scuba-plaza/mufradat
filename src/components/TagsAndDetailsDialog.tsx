"use client";
import { useRef } from "react";
import type { AnkiEditRequest } from "@/lib/anki-state";
import type { Word } from "@/lib/types";
import AnkiSection from "./AnkiSection";
import Details from "./Details";
import Modal from "./Modal";
import Tags from "./Tags";

export default function TagsAndDetailsDialog(props: {
  note: Word;
  open: boolean;
  /** What to bring to hand when it opens: the tag field, the In Anki section, or the Suspended switch. */
  focus: "tags" | "anki" | "suspension";
  onClose: () => void;
  save: (patch: Record<string, unknown>) => void;
  saveTags: (change: (tags: string[]) => string[]) => Promise<boolean>;
  editAnki: (requests: AnkiEditRequest[]) => void;
  setSuspended: (suspended: boolean) => void;
  tagProblem: string;
  clearTagProblem: () => void;
  problems: string[];
}) {
  const { note } = props;
  const input = useRef<HTMLInputElement>(null);
  const anki = useRef<HTMLElement>(null);
  const suspension = useRef<HTMLInputElement>(null);

  /**
   * The tag field takes the focus only where a keyboard is at hand, as it would raise one on a phone; a select raises none.
   * The In Anki section is brought to the top only where it sits below the tags, not beside them (the 1024px of the classes below).
   */
  function bringToHand() {
    if (props.focus === "anki") {
      if (!window.matchMedia("(min-width: 1024px)").matches) anki.current?.scrollIntoView({ block: "start" });
      anki.current?.querySelector("select")?.focus({ preventScroll: true });
    } else if (props.focus === "suspension") {
      suspension.current?.scrollIntoView({ block: "center" });
      suspension.current?.focus({ preventScroll: true });
    } else if (window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus();
    }
  }

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      onOpen={bringToHand}
      labelledBy="tags-and-details-title"
      className="max-h-[90vh] max-w-lg overflow-y-auto p-0 min-[1024px]:max-w-3xl"
    >
      <div className="p-6">
        <h2 id="tags-and-details-title" className="flex items-baseline gap-3 text-xl font-semibold tracking-title">
          Tags and details of <span className="ar text-ar-sm" lang="ar" dir="rtl">{note.headword}</span>
        </h2>
        <div className="min-[1024px]:grid min-[1024px]:grid-cols-2 min-[1024px]:gap-x-10">
          <div>
            <section aria-labelledby="tags-heading" className="mt-6">
              <h3 id="tags-heading" className="text-sm font-medium text-quiet">Tags</h3>
              <div className="mt-3">
                <Tags key={String(props.open)} tags={note.tags} problem={props.tagProblem} inputRef={input} onChange={props.saveTags} onEdit={props.clearTagProblem} />
              </div>
            </section>
            <section aria-labelledby="details-heading" className="mt-6">
              <div className="flex items-center justify-between gap-3">
                <h3 id="details-heading" className="text-sm font-medium text-quiet">Details</h3>
                <label className="toggle text-sm" title="Skipped by Continue, the arrows and the export; the add-on in Anki suspends its Anki cards.">
                  <input ref={suspension} type="checkbox" checked={note.suspended} onChange={(e) => props.setSuspended(e.target.checked)} />
                  Suspended
                </label>
              </div>
              <div className="mt-3">
                <Details note={note} save={props.save} />
              </div>
            </section>
          </div>
          <AnkiSection ref={anki} note={note} onEdit={props.editAnki} />
        </div>
        <div className="mt-6 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 break-words text-sm text-danger">
            {props.tagProblem && <p role="alert">{props.tagProblem}</p>}
            {props.problems.length > 0 && (
              <ul role="alert">
                {props.problems.map((p) => <li key={p}>{p}</li>)}
              </ul>
            )}
          </div>
          <button className="action-main" onClick={props.onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
