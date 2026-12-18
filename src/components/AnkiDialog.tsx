"use client";
import { cardName, takeBackWaiting, type AnkiRequest } from "@/lib/anki/view";
import { FLAGS, flagTitle } from "@/lib/anki/flags";
import type { AnkiCardView, Word } from "@/lib/types";
import { ankiStatus, APPLY_TIP } from "./anki-sentences";
import HelpTip from "./HelpTip";
import Modal from "./Modal";

function Switch({ label, checked, tip, onChange }: { label: string; checked: boolean; tip?: string; onChange: (checked: boolean) => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <label className="toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {tip && <HelpTip label={`About ${label}`}>{tip}</HelpTip>}
    </span>
  );
}

function AnkiCardBlock({ card, edit }: { card: AnkiCardView; edit: (requests: AnkiRequest[]) => void }) {
  const { ord, flag } = card;
  const name = cardName(ord);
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
      {(card.deck !== null || card.suspended) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {card.deck !== null && <span className="min-w-0 break-all text-xs text-quiet">{card.deck}</span>}
          {card.suspended && <span>Suspended</span>}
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
  const said = ankiStatus(anki, word.approved);
  const waiting = takeBackWaiting(anki);
  return (
    <Modal open={props.open} onClose={props.onClose} labelledBy="anki-title" className="max-h-[90vh] max-w-lg overflow-y-auto p-0">
      <div className="p-6 text-sm">
        <h2 id="anki-title" className="flex items-baseline gap-3 text-xl font-semibold tracking-title">
          <span className="ar text-ar-sm" lang="ar" dir="rtl">{word.headword}</span> in Anki
        </h2>
        {said && <p className="mt-3 text-quiet">{said}</p>}
        <ul className="mt-5 grid gap-4">
          {anki.cards.map((card) => <AnkiCardBlock key={card.ord} card={card} edit={edit} />)}
        </ul>
        <div role="group" aria-label="The word in Anki" className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Switch
            label="Suspended"
            checked={anki.suspended}
            tip="Skipped by Continue, the arrows and the export; the add-on suspends its Anki cards in Anki."
            onChange={(on) => edit([{ field: "suspended", value: on }])}
          />
          <Switch label="Leech in Anki" checked={anki.leech} onChange={(on) => edit([{ field: "leech", value: on }])} />
          {anki.marked && <span>Marked in Anki</span>}
        </div>
        {waiting.length > 0 && (
          <div role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-warn">
            <span>
              {waiting.length} {waiting.length === 1 ? "change is" : "changes are"} waiting for Anki. <HelpTip label="About waiting changes">{APPLY_TIP}</HelpTip>
            </span>
            <button type="button" className="action-quiet" onClick={() => edit(waiting)}>Discard</button>
          </div>
        )}
        {anki.edited && <p className="mt-4 text-warn">Edited in Mufradat since Anki last had it.</p>}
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
