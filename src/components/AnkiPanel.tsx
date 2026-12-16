import { changedHere } from "@/lib/anki-time";
import { flagOf, flagTitle, type AnkiCard, type Note } from "@/lib/types";
import { FlagGlyph } from "./AnkiMarks";

const CARD_NAMES = ["Recognition", "Production"];

function CardLine({ card }: { card: AnkiCard }) {
  const flag = flagOf(card.flag);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
      <span className="w-24 text-quiet">{CARD_NAMES[card.ord] ?? `Card ${card.ord + 1}`}</span>
      <span className="flex items-center gap-1.5">
        {flag ? <><FlagGlyph flag={flag} />{flagTitle(flag)}</> : <span className="text-quiet">No flag</span>}
      </span>
      {card.suspended && <span>Suspended</span>}
      <span className="ml-auto break-all text-quiet">{card.deck}</span>
    </li>
  );
}

/** What the last sync saw of this card in Anki. */
export default function AnkiPanel({ note }: { note: Note }) {
  const anki = note.anki;
  return (
    <section aria-label="In Anki" className="panel mx-auto mt-3 max-w-lg px-4 py-3 text-left text-sm min-[1024px]:mt-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-quiet">In Anki</h2>
      {anki === null && <p className="mt-1 text-quiet">Not synced yet. Choose Sync with Anki in the menu.</p>}
      {anki && !anki.inDeck && anki.elsewhere.length === 0 && (
        <p className="mt-1">{note.status === "approved" ? "Not in Anki. Export it to add it." : "Not in Anki. It is exported once it is approved."}</p>
      )}
      {anki && !anki.inDeck && anki.elsewhere.length > 0 && (
        <p className="mt-1">In Anki, but outside the deck, in {anki.elsewhere.join(", ")}.</p>
      )}
      {anki?.inDeck && (
        <>
          <ul className="mt-1 space-y-1">{anki.cards.map((c) => <CardLine key={c.ord} card={c} />)}</ul>
          {(anki.leech || anki.marked) && <p className="mt-1">{[anki.leech && "Leech", anki.marked && "Marked"].filter(Boolean).join(" and ")}</p>}
          {changedHere(note) && <p className="mt-1 text-warn">Changed here since Anki last had it. Export again to update it.</p>}
        </>
      )}
    </section>
  );
}
