"use client";
import { cardName, cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, takeBackWaiting, type AnkiRequest } from "@/lib/anki/state";
import { changedHere } from "@/lib/anki/time";
import { FLAGS, flagTitle } from "@/lib/anki/flags";
import type { Word } from "@/lib/types";
import { ankiStatus } from "./anki-sentences";
import Modal from "./Modal";

function Switch({ label, checked, title, onChange }: { label: string; checked: boolean; title?: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="toggle" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function AnkiCardBlock({ word, ord, edit }: { word: Word; ord: number; edit: (requests: AnkiRequest[]) => void }) {
  const name = cardName(ord);
  const flag = effectiveFlag(word, ord);
  const seen = word.anki?.inDeck ? word.anki.cards.find((c) => c.ord === ord) : undefined;
  const set = (value: number) => edit([{ field: "flag", ord, value }]);
  return (
    <li className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{name}</span>
        {flag !== 0 && <button type="button" className="action-quiet" onClick={() => set(0)}>Clear flag</button>}
      </div>
      <select aria-label={`${name} flag`} className="field" value={flag} onChange={(e) => set(Number(e.target.value))}>
        <option value={0}>No flag</option>
        {FLAGS.map((f) => <option key={f.number} value={f.number}>{flagTitle(f)}</option>)}
      </select>
      {(seen || effectiveSuspended(word, ord)) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {seen && <span className="min-w-0 break-all text-xs text-quiet">{seen.deck}</span>}
          {effectiveSuspended(word, ord) && <span>Suspended</span>}
        </div>
      )}
    </li>
  );
}

/** What Anki owns of a word, and the changes Mufradat can ask of it: a flag for each Anki card, and the suspension and the leech tag of the word. */
export default function AnkiDialog(props: {
  word: Word;
  open: boolean;
  onClose: () => void;
  edit: (requests: AnkiRequest[]) => void;
  problems: string[];
}) {
  const { word, edit } = props;
  const anki = word.anki;
  const said = ankiStatus(anki, word.status === "approved", word.suspended);
  const waiting = takeBackWaiting(word);
  return (
    <Modal open={props.open} onClose={props.onClose} labelledBy="anki-title" className="max-h-[90vh] max-w-lg overflow-y-auto p-0">
      <div className="p-6 text-sm">
        <h2 id="anki-title" className="flex items-baseline gap-3 text-xl font-semibold tracking-title">
          <span className="ar text-ar-sm" lang="ar" dir="rtl">{word.headword}</span> in Anki
        </h2>
        {said && <p className="mt-3 text-quiet">{said}</p>}
        <ul className="mt-5 grid gap-4">
          {cardOrds(word).map((ord) => <AnkiCardBlock key={ord} word={word} ord={ord} edit={edit} />)}
        </ul>
        <div role="group" aria-label="The word in Anki" className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Switch
            label="Suspended"
            checked={word.suspended}
            title="Skipped by Continue, the arrows and the export; the add-on in Anki suspends its Anki cards."
            onChange={(on) => edit([{ field: "suspended", value: on }])}
          />
          <Switch label="Leech in Anki" checked={effectiveLeech(word)} onChange={(on) => edit([{ field: "leech", value: on }])} />
          {anki?.inDeck && anki.marked && <span>Marked in Anki</span>}
        </div>
        {waiting.length > 0 && (
          <div role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-warn">
            <span>{waiting.length} {waiting.length === 1 ? "change is" : "changes are"} waiting for Anki.</span>
            <button type="button" className="action-quiet" onClick={() => edit(waiting)}>Discard</button>
          </div>
        )}
        {waiting.length > 0 && <p className="mt-2 text-quiet">The Mufradat add-on in Anki applies waiting changes after an import, or from Tools, Apply Mufradat changes.</p>}
        {anki?.inDeck && changedHere(word) && <p className="mt-4 text-warn">Edited in Mufradat since Anki last had it. Export again to update it.</p>}
        <div className="mt-6 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 break-words text-danger">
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
