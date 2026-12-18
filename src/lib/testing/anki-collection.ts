import Database from "better-sqlite3";

export interface FixtureCard {
  ord?: number;
  /** The raw flags of an Anki card: the colour is the low three bits. */
  flags?: number;
  /** Anki's queue: -1 suspended, -2 and -3 buried. */
  queue?: number;
  /** The home deck, `::` between a deck and its subdeck. */
  deck: string;
  /** The filtered deck holding the Anki card at the moment, if any. */
  filtered?: string;
}

export interface FixtureNote {
  guid: string;
  mod?: number;
  tags?: string;
  cards: FixtureCard[];
}

/**
 * A minimal collection with Anki's table and column names for the tables the sync reads,
 * and Anki's `\x1f` between a deck and its subdeck. Returns the open handle: closing the last one removes the WAL.
 */
export function ankiCollection(file: string, spec: { decks: string[]; notes: FixtureNote[] }): Database.Database {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("wal_autocheckpoint = 0");
  db.exec(`
    CREATE TABLE decks (id integer primary key not null, name text not null, mtime_secs integer not null, usn integer not null, common blob not null, kind blob not null);
    CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
    CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
  `);
  const ids = new Map<string, number>();
  const deck = (name: string) => {
    if (!ids.has(name)) {
      ids.set(name, ids.size + 1);
      db.prepare("INSERT INTO decks VALUES (?, ?, 0, 0, x'', x'')").run(ids.get(name), name.replaceAll("::", "\x1f"));
    }
    return ids.get(name)!;
  };
  for (const name of ["Default", ...spec.decks]) deck(name);
  let card = 0;
  spec.notes.forEach((n, i) => {
    db.prepare("INSERT INTO notes VALUES (?, ?, 1, ?, 0, ?, '', 0, 0, 0, '')").run(i + 1, n.guid, n.mod ?? 0, n.tags ?? "");
    for (const c of n.cards) {
      const home = deck(c.deck);
      const [did, odid] = c.filtered ? [deck(c.filtered), home] : [home, 0];
      db.prepare("INSERT INTO cards VALUES (?, ?, ?, ?, 0, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, ?, ?, '')")
        .run(++card, i + 1, did, c.ord ?? 0, c.queue ?? 0, odid, c.flags ?? 0);
    }
  });
  return db;
}
