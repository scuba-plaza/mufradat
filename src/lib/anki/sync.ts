import { readAnki, withCollection, type TreeCard } from "./collection";
import { isInside } from "./deck";
import { exportable } from "./export";
import { changedHere } from "./time";
import type { Config } from "../config";
import type { Store } from "../store";
import { FLAGS } from "./flags";

export interface SyncSummary {
  root: string;
  syncedAt: string;
  /** Words Anki has a card of, and how many Anki cards those words have, wherever the cards are. */
  words: number;
  cards: number;
  /** The flags in use, a kind of error each, in the order they are offered. */
  flags: { number: number; colour: string; label: string; cards: number }[];
  /** Words that Anki has suspended: every one of their Anki cards is. */
  suspended: number;
  /** Words with only some of their Anki cards suspended; they do not count as suspended. */
  halfSuspended: number;
  leeches: number;
  marked: number;
  /** Words an export would update in Anki. */
  changed: number;
  /** Words with a change made in Mufradat that Anki has not taken yet; the counts above are what Anki has. */
  waiting: number;
  /** Approved words that are nowhere in Anki and not suspended, so an export would add them. */
  notInAnki: number;
  /** Anki cards of our words found outside the Anki deck: how many, and where (three decks at most). */
  outside: { cards: number; decks: string[] };
  /** Notes in the Anki deck that are not words in Mufradat. */
  strangers: number;
}

const OUTSIDE_DECKS_SHOWN = 3;

/** Reads every Anki card of the words from Anki's collection, keeps what it saw with the words, and reports it. A failed read keeps the earlier sync. */
export function syncAnki(store: Store, cfg: Pick<Config, "ankiCollection" | "deckName">): SyncSummary {
  const words = store.allWords();
  const known = new Set(words.map((w) => w.id));
  const seen = withCollection(cfg.ankiCollection, (db) => readAnki(db, cfg.deckName, known));
  store.replaceAnkiSync(cfg.deckName, seen);

  // What Anki has, as the sync read it: the changes made in Mufradat that Anki has not taken are counted apart.
  const cardsOf = new Map<string, TreeCard[]>();
  for (const c of seen) if (known.has(c.guid)) cardsOf.set(c.guid, [...(cardsOf.get(c.guid) ?? []), c]);
  const held = [...cardsOf.values()];
  const cards = held.flat();
  const outside = cards.filter((c) => !isInside(c.deck, cfg.deckName));
  const synced = store.allWords();
  return {
    root: cfg.deckName,
    syncedAt: store.ankiSync()!.syncedAt,
    words: held.length,
    cards: cards.length,
    flags: FLAGS.map((f) => ({ number: f.number, colour: f.colour, label: f.label, cards: cards.filter((c) => c.flag === f.number).length })).filter((f) => f.cards > 0),
    suspended: held.filter((w) => w.every((c) => c.suspended)).length,
    halfSuspended: held.filter((w) => w.some((c) => c.suspended) && !w.every((c) => c.suspended)).length,
    leeches: held.filter((w) => w[0].leech).length,
    marked: held.filter((w) => w[0].marked).length,
    changed: synced.filter(changedHere).length,
    waiting: synced.filter((w) => w.ankiChanges.some((e) => e.waiting)).length,
    notInAnki: synced.filter((w) => exportable(w) && w.anki && w.anki.cards.length === 0).length,
    outside: { cards: outside.length, decks: [...new Set(outside.map((c) => c.deck))].sort().slice(0, OUTSIDE_DECKS_SHOWN) },
    strangers: new Set(seen.filter((c) => !known.has(c.guid)).map((c) => c.guid)).size,
  };
}
