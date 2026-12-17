"use client";
import type { Ref } from "react";
import { cardName, cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, LEECH_ORD, type AnkiRequest } from "@/lib/anki/state";
import { changedHere } from "@/lib/anki/time";
import { type AnkiChange, type Word } from "@/lib/types";
import { FLAGS, flagTitle } from "@/lib/anki/flags";
import { ankiStatus } from "./anki-sentences";

type OnEdit = (requests: AnkiRequest[]) => void;

type Editable = AnkiChange & { field: "flag" | "leech" };

/** A flag or leech change not yet taken by Anki, with the way to take it back. A suspension is the word's and has the Suspended switch in its details. */
function Waiting({ edits, name, onEdit }: { edits: AnkiChange[]; name: string; onEdit: OnEdit }) {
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

function AnkiCardBlock({ note, ord, onEdit }: { note: Word; ord: number; onEdit: OnEdit }) {
  const name = cardName(ord);
  const flag = effectiveFlag(note, ord);
  const seen = note.anki?.inDeck ? note.anki.cards.find((c) => c.ord === ord) : undefined;
  const suspended = effectiveSuspended(note, ord);
  const waiting = note.ankiChanges.filter((e) => e.ord === ord && e.waiting);
  const set = (value: number) => onEdit([{ field: "flag", ord, value }]);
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
      {(seen || suspended || waiting.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {seen && <span className="min-w-0 break-all text-xs text-quiet">{seen.deck}</span>}
          {suspended && <span>Suspended</span>}
          <Waiting edits={waiting} name={`the ${name} Anki card`} onEdit={onEdit} />
        </div>
      )}
    </li>
  );
}

/** What the last sync saw of the word in Anki, and the flags and leech tag it should have there; its suspension is changed by the Suspended switch in the details. */
export default function AnkiSection({ note, onEdit, ref }: { note: Word; onEdit: OnEdit; ref?: Ref<HTMLElement> }) {
  const anki = note.anki;
  const said = ankiStatus(anki, note.status === "approved", note.suspended);
  const waiting = note.ankiChanges.some((e) => e.waiting);
  return (
    <section ref={ref} aria-labelledby="anki-heading" className="mt-6">
      <h3 id="anki-heading" className="text-sm font-medium text-quiet">In Anki</h3>
      <div className="mt-3 grid gap-4 text-sm">
        {said && <p className="text-quiet">{said}</p>}
        <ul className="grid gap-4">
          {cardOrds(note).map((ord) => <AnkiCardBlock key={ord} note={note} ord={ord} onEdit={onEdit} />)}
        </ul>
        <div role="group" aria-label="The word in Anki" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Toggle label="Leech in Anki" checked={effectiveLeech(note)} onChange={(value) => onEdit([{ field: "leech", value }])} />
          {anki?.inDeck && anki.marked && <span>Marked in Anki</span>}
          {note.ankiChanges.some((e) => e.field === "suspended" && e.waiting) && <span className="text-warn">Suspension waiting for Anki</span>}
          <Waiting edits={note.ankiChanges.filter((e) => e.ord === LEECH_ORD && e.waiting)} name="the leech tag" onEdit={onEdit} />
        </div>
        {waiting && <p className="text-quiet">The Mufradat add-on in Anki applies waiting changes after an import, or from Tools, Apply Mufradat changes.</p>}
        {anki?.inDeck && changedHere(note) && <p className="text-warn">Changed in Mufradat since Anki last had it. Export again to update it.</p>}
      </div>
    </section>
  );
}
