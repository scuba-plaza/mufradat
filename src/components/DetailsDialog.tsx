"use client";
import { useRef } from "react";
import type { Word } from "@/lib/types";
import Details from "./Details";
import Modal from "./Modal";
import Tags from "./Tags";

/** What only Mufradat holds of a word, besides its text: its details and its tags. They reach Anki with an export. */
export default function DetailsDialog(props: {
  word: Word;
  open: boolean;
  onClose: () => void;
  save: (patch: Record<string, unknown>) => void;
  saveTags: (change: (tags: string[]) => string[]) => Promise<boolean>;
  tagProblem: string;
  clearTagProblem: () => void;
  problems: string[];
}) {
  const { word } = props;
  const input = useRef<HTMLInputElement>(null);

  /** The tag field takes the focus only where a keyboard is at hand, as it would raise one on a phone. */
  function focusTagInput() {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }

  return (
    <Modal open={props.open} onClose={props.onClose} onOpen={focusTagInput} labelledBy="details-title" className="max-h-[90vh] max-w-lg overflow-y-auto p-0">
      <div className="p-6">
        <h2 id="details-title" className="flex items-baseline gap-3 text-xl font-semibold tracking-title">
          Details of <span className="ar text-ar-sm" lang="ar" dir="rtl">{word.headword}</span>
        </h2>
        <section aria-labelledby="tags-heading" className="mt-6">
          <h3 id="tags-heading" className="text-sm font-medium text-quiet">Tags</h3>
          <div className="mt-3">
            <Tags key={String(props.open)} tags={word.tags} problem={props.tagProblem} inputRef={input} onChange={props.saveTags} onEdit={props.clearTagProblem} />
          </div>
        </section>
        <section aria-labelledby="details-heading" className="mt-6">
          <h3 id="details-heading" className="text-sm font-medium text-quiet">Details</h3>
          <div className="mt-3">
            <Details note={word} save={props.save} />
          </div>
        </section>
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
