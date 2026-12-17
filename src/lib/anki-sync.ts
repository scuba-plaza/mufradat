import { halfSuspended } from "./anki-state";
import { changedHere } from "./anki-time";
import { readTree, withCollection } from "./anki-collection";
import type { Config } from "./config";
import type { Store } from "./store";
import { FLAGS } from "./types";

export interface SyncSummary {
  root: string;
  syncedAt: string;
  /** Words that have a note in the Anki deck, and how many Anki cards those notes have. */
  notes: number;
  cards: number;
  /** The flags in use, a kind of error each, in the order they are offered. */
  flags: { number: number; colour: string; label: string; cards: number }[];
  /** Words in the Anki deck that are suspended: every one of their Anki cards is. */
  suspended: number;
  /** Words in the Anki deck with only some of their Anki cards suspended; they do not count as suspended. */
  halfSuspended: number;
  leeches: number;
  marked: number;
  /** Notes an export would update. */
  changed: number;
  /** Approved words that are nowhere in Anki and not suspended, so an export would add them. */
  notInAnki: number;
  /** Anki cards of our words found outside the Anki deck: how many, and where (three decks at most). */
  outside: { cards: number; decks: string[] };
  /** Notes in the Anki deck that are not words in Mufradat. */
  strangers: number;
}

const OUTSIDE_DECKS_SHOWN = 3;

/** Reads the root deck from Anki's collection, keeps what it saw with the cards, and reports it. A failed read keeps the earlier sync. */
export function syncAnki(store: Store, cfg: Pick<Config, "ankiCollection" | "deckName">): SyncSummary {
  const known = new Set(store.allNotes().map((n) => n.id));
  const tree = withCollection(cfg.ankiCollection, (db) => readTree(db, cfg.deckName, known));
  store.replaceAnkiSync(cfg.deckName, tree);

  const notes = store.allNotes();
  const inDeck = notes.flatMap((n) => (n.anki?.inDeck ? [{ note: n, anki: n.anki }] : []));
  const cards = inDeck.flatMap((n) => n.anki.cards);
  return {
    root: cfg.deckName,
    syncedAt: store.ankiSync()!.syncedAt,
    notes: inDeck.length,
    cards: cards.length,
    flags: FLAGS.map((f) => ({ number: f.number, colour: f.colour, label: f.label, cards: cards.filter((c) => c.flag === f.number).length })).filter((f) => f.cards > 0),
    suspended: inDeck.filter((n) => n.note.suspended).length,
    halfSuspended: inDeck.filter((n) => halfSuspended(n.note)).length,
    leeches: inDeck.filter((n) => n.anki.leech).length,
    marked: inDeck.filter((n) => n.anki.marked).length,
    changed: inDeck.filter((n) => changedHere(n.note)).length,
    notInAnki: notes.filter((n) => n.status === "approved" && !n.suspended && n.anki && !n.anki.inDeck && n.anki.elsewhere.length === 0).length,
    outside: { cards: tree.outside.length, decks: [...new Set(tree.outside.map((o) => o.deck))].sort().slice(0, OUTSIDE_DECKS_SHOWN) },
    strangers: new Set(tree.cards.filter((c) => !known.has(c.guid)).map((c) => c.guid)).size,
  };
}
