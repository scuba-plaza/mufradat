import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Refused } from "../errors";
import { ankiDeck, isInside } from "./deck";

/** One Anki card of the tree, joined with its Anki note. */
export interface TreeCard {
  guid: string;
  ord: number;
  /** 0 for none, else Anki's flag number. */
  flag: number;
  suspended: boolean;
  /** The home deck, `::` between a deck and its subdeck. */
  deck: string;
  /** The Anki note's modification time, in seconds. */
  modified: number;
  leech: boolean;
  marked: boolean;
}

const DECKS = "SELECT id, name FROM decks";
const CARDS = `SELECT n.guid AS guid, n.mod AS modified, n.tags AS tags, c.ord AS ord, c.queue AS queue,
  (c.flags & 7) AS flag, CASE WHEN c.odid != 0 THEN c.odid ELSE c.did END AS home
  FROM cards c JOIN notes n ON n.id = c.nid`;

const unreadable = (file: string) =>
  new Refused(`${file} is not an Anki collection Mufradat can read. Check anki_collection in config.toml.`);

/**
 * Opens a copy of the collection, read-only, and always removes the copy. Anki keeps recent changes in a journal beside
 * the file, so the journal is copied too; the original is never opened.
 */
export function withCollection<T>(file: string, read: (db: Database.Database) => T): T {
  if (!fs.existsSync(file)) throw new Refused(`There is no Anki collection at ${file}. Set anki_collection in config.toml.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-anki-"));
  let db: Database.Database | undefined;
  try {
    const copy = path.join(dir, "collection.anki2");
    fs.copyFileSync(file, copy);
    if (fs.existsSync(`${file}-wal`)) fs.copyFileSync(`${file}-wal`, `${copy}-wal`);
    try {
      db = new Database(copy, { readonly: true });
      db.prepare(DECKS);
      db.prepare(CARDS);
    } catch {
      throw unreadable(file);
    }
    return read(db);
  } finally {
    db?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const shown = (name: string) => name.replaceAll("\x1f", "::");

function sentence(names: string[]): string {
  const quoted = names.map((name) => `“${name}”`);
  if (quoted.length === 1) return `The only Anki deck in the collection is ${quoted[0]}.`;
  return `The Anki decks in the collection are ${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}.`;
}

/**
 * Reads every Anki card of the Anki notes in `known`, wherever it is, and the Anki cards inside the Anki deck of Anki notes that are not
 * known, which the sync counts as strangers. An Anki card counts for the deck it came from, not for a filtered deck holding it.
 */
export function readAnki(db: Database.Database, root: string, known: ReadonlySet<string>): TreeCard[] {
  const decks = new Map((db.prepare(DECKS).all() as { id: number; name: string }[]).map((d) => [d.id, shown(d.name)]));
  if (![...decks.values()].some((name) => isInside(name, root))) {
    const names = [...decks.values()].sort();
    throw new Refused(`The collection does not have ${ankiDeck(root)}. ${sentence(names)} Set deck_name in config.toml to the Anki deck you want to sync.`);
  }
  const rows = db.prepare(CARDS).all() as
    { guid: string; modified: number; tags: string; ord: number; queue: number; flag: number; home: number }[];
  rows.sort((a, b) => (a.guid < b.guid ? -1 : a.guid > b.guid ? 1 : a.ord - b.ord));
  const cards: TreeCard[] = [];
  for (const r of rows) {
    const deck = decks.get(r.home);
    if (deck === undefined || !(known.has(r.guid) || isInside(deck, root))) continue;
    const tags = new Set(r.tags.toLowerCase().split(/\s+/));
    cards.push({ guid: r.guid, ord: r.ord, flag: r.flag, suspended: r.queue === -1, deck, modified: r.modified, leech: tags.has("leech"), marked: tags.has("marked") });
  }
  return cards;
}
