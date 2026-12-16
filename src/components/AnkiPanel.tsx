"use client";
import { cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, LEECH_ORD, type AnkiEditRequest } from "@/lib/anki-state";
import { changedHere } from "@/lib/anki-time";
import { FLAGS, flagOf, flagTitle, type AnkiEdit, type Note } from "@/lib/types";
import { FlagGlyph } from "./AnkiMarks";

const CARD_NAMES = ["Recognition", "Production"];

type OnEdit = (requests: AnkiEditRequest[]) => void;

function Waiting({ edits, name, onEdit }: { edits: AnkiEdit[]; name: string; onEdit: OnEdit }) {
  if (edits.length === 0) return null;
  const discard = edits.map((e) => ({ field: e.field, ord: e.ord === LEECH_ORD ? undefined : e.ord, value: null }));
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

function CardLine({ note, ord, onEdit }: { note: Note; ord: number; onEdit: OnEdit }) {
  const name = CARD_NAMES[ord] ?? `Card ${ord + 1}`;
  const flag = effectiveFlag(note, ord);
  const seen = note.anki?.inDeck ? note.anki.cards.find((c) => c.ord === ord) : undefined;
  const set = (value: number) => onEdit([{ field: "flag", ord, value }]);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="w-24 text-quiet">{name}</span>
      <span className="flex items-center gap-1.5">
        {flagOf(flag) && <FlagGlyph flag={flagOf(flag)!} />}
        <select aria-label={`${name} flag`} className="field w-auto" style={{ minHeight: "var(--control-h-sm)" }} value={flag} onChange={(e) => set(Number(e.target.value))}>
          <option value={0}>No flag</option>
          {FLAGS.map((f) => <option key={f.number} value={f.number}>{flagTitle(f)}</option>)}
        </select>
        {flag !== 0 && <button type="button" className="action-quiet" onClick={() => set(0)}>Clear flag</button>}
      </span>
      <Toggle label="Suspended in Anki" checked={effectiveSuspended(note, ord)} onChange={(value) => onEdit([{ field: "suspended", ord, value }])} />
      <Waiting edits={note.ankiEdits.filter((e) => e.ord === ord && e.waiting)} name={`the ${name} card`} onEdit={onEdit} />
      {seen && <span className="ml-auto break-all text-quiet">{seen.deck}</span>}
    </li>
  );
}

function status(note: Note): string | null {
  const anki = note.anki;
  if (anki === null) return "Not synced yet. Choose Sync with Anki in the menu.";
  if (anki.inDeck) return null;
  if (anki.elsewhere.length > 0) return `In Anki, but outside the deck, in ${anki.elsewhere.join(", ")}.`;
  return note.status === "approved" ? "Not in Anki. Export it to add it." : "Not in Anki. It is exported once it is approved.";
}

/** What the last sync saw of this card in Anki, and the flag, suspension and leech tag it should have there. */
export default function AnkiPanel({ note, onEdit }: { note: Note; onEdit: OnEdit }) {
  const anki = note.anki;
  const said = status(note);
  return (
    <section aria-label="In Anki" className="panel mx-auto mt-3 max-w-2xl px-4 py-3 text-left text-sm min-[1024px]:mt-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-quiet">In Anki</h2>
        {said && <p className="text-quiet">{said}</p>}
        <div role="group" aria-label="The word in Anki" className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          {anki?.inDeck && anki.marked && <span>Marked in Anki</span>}
          <Toggle label="Leech in Anki" checked={effectiveLeech(note)} onChange={(value) => onEdit([{ field: "leech", value }])} />
          <Waiting edits={note.ankiEdits.filter((e) => e.ord === LEECH_ORD && e.waiting)} name="the leech tag" onEdit={onEdit} />
        </div>
      </div>
      <ul className="mt-2 space-y-1">
        {cardOrds(note).map((ord) => <CardLine key={ord} note={note} ord={ord} onEdit={onEdit} />)}
      </ul>
      {note.ankiEdits.some((e) => e.waiting) && (
        <p className="mt-2 text-quiet">The Mufradat add-on in Anki applies waiting changes after an import, or from Tools, Apply Mufradat changes.</p>
      )}
      {anki?.inDeck && changedHere(note) && <p className="mt-2 text-warn">Changed here since Anki last had it. Export again to update it.</p>}
    </section>
  );
}
