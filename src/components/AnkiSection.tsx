"use client";
import type { Ref } from "react";
import { cardName, cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, LEECH_ORD, type AnkiEditRequest } from "@/lib/anki-state";
import { changedHere } from "@/lib/anki-time";
import { FLAGS, flagOf, flagTitle, type AnkiEdit, type Note } from "@/lib/types";
import { FlagGlyph } from "./AnkiMarks";
import { ankiStatus } from "./anki-sentences";

type OnEdit = (requests: AnkiEditRequest[]) => void;

type Editable = AnkiEdit & { field: "flag" | "leech" };

/** A flag or leech change not yet taken by Anki, with the way to take it back. A suspension is the word's and has Suspend word. */
function Waiting({ edits, name, onEdit }: { edits: AnkiEdit[]; name: string; onEdit: OnEdit }) {
  const waiting = edits.filter((e): e is Editable => e.field !== "suspended");
  if (waiting.length === 0) return null;
  const discard = waiting.map((e) => ({ field: e.field, ord: e.ord === LEECH_ORD ? undefined : e.ord, value: null }));
  return (
    <span className="flex items-center gap-1 text-warn">
      Waiting for Anki
      <button type="button" className="action-quiet" aria-label={`Discard the changes waiting for ${name}`} onClick={() => onEdit(discard)}>
        Discard
      </button>
    </span>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function CardBlock({ note, ord, onEdit }: { note: Note; ord: number; onEdit: OnEdit }) {
  const name = cardName(ord);
  const flag = effectiveFlag(note, ord);
  const seen = note.anki?.inDeck ? note.anki.cards.find((c) => c.ord === ord) : undefined;
  const suspended = effectiveSuspended(note, ord);
  const waiting = note.ankiEdits.filter((e) => e.ord === ord && e.waiting);
  const set = (value: number) => onEdit([{ field: "flag", ord, value }]);
  return (
    <li className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">{name}</span>
        {flag !== 0 && <button type="button" className="action-quiet" onClick={() => set(0)}>Clear flag</button>}
      </div>
      <div className="flex items-center gap-2">
        <span className="flex w-3 shrink-0 justify-center">{flagOf(flag) && <FlagGlyph flag={flagOf(flag)!} />}</span>
        <select aria-label={`${name} flag`} className="field min-w-0 flex-1" value={flag} onChange={(e) => set(Number(e.target.value))}>
          <option value={0}>No flag</option>
          {FLAGS.map((f) => <option key={f.number} value={f.number}>{flagTitle(f)}</option>)}
        </select>
      </div>
      {(seen || suspended || waiting.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-5">
          {seen && <span className="min-w-0 break-all text-xs text-quiet">{seen.deck}</span>}
          {suspended && <span>Suspended</span>}
          <Waiting edits={waiting} name={`the ${name} card`} onEdit={onEdit} />
        </div>
      )}
    </li>
  );
}

/** What the last sync saw of the word in Anki, and the flags and leech tag it should have there; its suspension is the Suspend word button's. */
export default function AnkiSection({ note, onEdit, ref }: { note: Note; onEdit: OnEdit; ref?: Ref<HTMLElement> }) {
  const anki = note.anki;
  const said = ankiStatus(anki, note.status === "approved", note.suspended);
  const waiting = note.ankiEdits.some((e) => e.waiting);
  return (
    <section ref={ref} aria-labelledby="anki-heading" className="mt-6">
      <h3 id="anki-heading" className="text-sm font-medium text-quiet">In Anki</h3>
      <div className="mt-3 grid gap-4 text-sm">
        {said && <p className="text-quiet">{said}</p>}
        <ul className="grid gap-4">
          {cardOrds(note).map((ord) => <CardBlock key={ord} note={note} ord={ord} onEdit={onEdit} />)}
        </ul>
        <div role="group" aria-label="The word in Anki" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Toggle label="Leech in Anki" checked={effectiveLeech(note)} onChange={(value) => onEdit([{ field: "leech", value }])} />
          {anki?.inDeck && anki.marked && <span>Marked in Anki</span>}
          {note.ankiEdits.some((e) => e.field === "suspended" && e.waiting) && <span className="text-warn">Suspension waiting for Anki</span>}
          <Waiting edits={note.ankiEdits.filter((e) => e.ord === LEECH_ORD && e.waiting)} name="the leech tag" onEdit={onEdit} />
        </div>
        {waiting && <p className="text-quiet">The Mufradat add-on in Anki applies waiting changes after an import, or from Tools, Apply Mufradat changes.</p>}
        {anki?.inDeck && changedHere(note) && <p className="text-warn">Changed in Mufradat since Anki last had it. Export again to update it.</p>}
      </div>
    </section>
  );
}
