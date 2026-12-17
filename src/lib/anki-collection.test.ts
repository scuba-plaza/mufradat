import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readTree, withCollection } from "./anki-collection";
import { ankiCollection, type FixtureNote } from "./testing/anki-collection";

let dir = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-anki-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const ROOT = "Arabic MSA Core";

/** Builds a collection, reads the tree of the root deck, and closes it. */
function read(decks: string[], notes: FixtureNote[], known: string[] = [], root = ROOT) {
  const file = path.join(dir, "collection.anki2");
  const db = ankiCollection(file, { decks, notes });
  try {
    return withCollection(file, (anki) => readTree(anki, root, new Set(known)));
  } finally {
    db.close();
  }
}

describe("reading the deck tree", () => {
  it("takes the root deck and every subdeck of it, and nothing of a deck with a similar name", () => {
    const tree = read(
      [ROOT, `${ROOT}::Lec 2`, `${ROOT}::Lec 2::Extra`, `${ROOT} 2`, "Other"],
      [
        { guid: "a", cards: [{ deck: ROOT }] },
        { guid: "b", cards: [{ deck: `${ROOT}::Lec 2` }] },
        { guid: "c", cards: [{ deck: `${ROOT}::Lec 2::Extra` }] },
        { guid: "d", cards: [{ deck: `${ROOT} 2` }] },
        { guid: "e", cards: [{ deck: "Other" }] },
      ],
    );
    expect(tree.cards.map((c) => [c.guid, c.deck])).toEqual([
      ["a", ROOT], ["b", `${ROOT}::Lec 2`], ["c", `${ROOT}::Lec 2::Extra`],
    ]);
  });

  it("finds a root that is itself a subdeck, with its subdecks, and not its siblings or its parent", () => {
    const root = "Languages::Arabic";
    const tree = read(
      ["Languages", root, `${root}::Lec 2`, "Languages::Arabic 2", "Languages::French"],
      [
        { guid: "a", cards: [{ deck: root }] },
        { guid: "b", cards: [{ deck: `${root}::Lec 2` }] },
        { guid: "c", cards: [{ deck: "Languages" }] },
        { guid: "d", cards: [{ deck: "Languages::Arabic 2" }] },
        { guid: "e", cards: [{ deck: "Languages::French" }] },
      ],
      ["c", "d", "e"],
      root,
    );
    expect(tree.cards.map((c) => [c.guid, c.deck])).toEqual([["a", root], ["b", `${root}::Lec 2`]]);
    expect(tree.outside.map((o) => [o.guid, o.deck])).toEqual([["c", "Languages"], ["d", "Languages::Arabic 2"], ["e", "Languages::French"]]);
  });

  it("finds the root whatever its case or Unicode form, as Anki does", () => {
    const tree = read(["Café"], [{ guid: "a", cards: [{ deck: "Café" }] }], [], "café".toUpperCase());
    expect(tree.cards.map((c) => c.guid)).toEqual(["a"]);
  });

  it("reads each card's flag colour, suspension and the note's time", () => {
    const tree = read(
      [ROOT],
      [{ guid: "a", mod: 1_700_000_123, cards: [
        { ord: 0, flags: 7 },
        { ord: 1, flags: 8 | 3, queue: -1 },
        { ord: 2, queue: -2 },
        { ord: 3, queue: -3 },
        { ord: 4, queue: 2 },
      ].map((c) => ({ ...c, deck: ROOT })) }],
    );
    expect(tree.cards.map((c) => [c.ord, c.flag, c.suspended])).toEqual([
      [0, 7, false], [1, 3, true], [2, 0, false], [3, 0, false], [4, 0, false],
    ]);
    expect(tree.cards.every((c) => c.modified === 1_700_000_123)).toBe(true);
  });

  it("reads leech and marked as whole tags, whatever their case", () => {
    const tree = read(
      [ROOT],
      [
        { guid: "a", tags: " lec_2 Leech pos::noun ", cards: [{ deck: ROOT }] },
        { guid: "b", tags: " marked ", cards: [{ deck: ROOT }] },
        { guid: "c", tags: " leeched not_marked ", cards: [{ deck: ROOT }] },
        { guid: "d", cards: [{ deck: ROOT }] },
      ],
    );
    expect(tree.cards.map((c) => [c.guid, c.leech, c.marked])).toEqual([
      ["a", true, false], ["b", false, true], ["c", false, false], ["d", false, false],
    ]);
  });

  it("counts a card that sits in a filtered deck for the deck it came from", () => {
    const tree = read(
      [ROOT, `${ROOT}::Lec 2`, "Filtered", `${ROOT}::Filtered`],
      [
        { guid: "in", cards: [{ deck: `${ROOT}::Lec 2`, filtered: "Filtered" }] },
        { guid: "inFilteredInside", cards: [{ deck: `${ROOT}::Lec 2`, filtered: `${ROOT}::Filtered` }] },
        { guid: "out", cards: [{ deck: "Other", filtered: `${ROOT}::Filtered` }] },
      ],
      ["in", "inFilteredInside", "out"],
    );
    expect(tree.cards.map((c) => [c.guid, c.deck])).toEqual([["in", `${ROOT}::Lec 2`], ["inFilteredInside", `${ROOT}::Lec 2`]]);
    expect(tree.outside).toEqual([{ guid: "out", deck: "Other" }]);
  });

  it("reports the cards of the known notes found in other decks, and ignores the rest of the collection", () => {
    const tree = read(
      [ROOT, "Other"],
      [
        { guid: "mine", cards: [{ ord: 0, deck: ROOT }, { ord: 1, deck: "Other" }] },
        { guid: "moved", cards: [{ deck: "Other" }] },
        { guid: "stranger", cards: [{ deck: "Other" }] },
      ],
      ["mine", "moved"],
    );
    expect(tree.cards.map((c) => [c.guid, c.ord])).toEqual([["mine", 0]]);
    expect(tree.outside).toEqual([{ guid: "mine", deck: "Other" }, { guid: "moved", deck: "Other" }]);
  });

  it("names the decks it found when there is no deck of the root's name", () => {
    expect(() => read(["Spanish"], [], [], ROOT)).toThrow(
      'The collection does not have the Anki deck “Arabic MSA Core”. The Anki decks in the collection are “Default” and “Spanish”. Set deck_name in config.toml to the Anki deck you want to sync.',
    );
  });
});

describe("opening a collection", () => {
  it("reads a copy, leaving the original file as it was and no copy behind", () => {
    const file = path.join(dir, "collection.anki2");
    const db = ankiCollection(file, { decks: [ROOT], notes: [{ guid: "a", cards: [{ deck: ROOT }] }] });
    db.close();
    const before = [fs.readFileSync(file), fs.statSync(file).mtimeMs] as const;
    let copy = "";
    withCollection(file, (anki) => { copy = anki.name; return readTree(anki, ROOT, new Set()); });
    expect(copy).not.toBe(file);
    expect(fs.existsSync(path.dirname(copy))).toBe(false);
    expect([fs.readFileSync(file), fs.statSync(file).mtimeMs]).toEqual(before);
    expect(fs.readdirSync(dir)).toEqual(["collection.anki2"]);
  });

  it("sees what Anki has written to its journal and not yet to the file", () => {
    const file = path.join(dir, "collection.anki2");
    const db = ankiCollection(file, { decks: [ROOT], notes: [{ guid: "a", cards: [{ deck: ROOT }] }] });
    db.prepare("INSERT INTO notes VALUES (99, 'late', 1, 0, 0, '', '', 0, 0, 0, '')").run();
    db.prepare("INSERT INTO cards VALUES (99, 99, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '')").run();
    expect(fs.existsSync(`${file}-wal`)).toBe(true);
    expect(withCollection(file, (anki) => readTree(anki, ROOT, new Set()).cards.map((c) => c.guid))).toEqual(["a", "late"]);
    db.close();
  });

  it("names the setting when there is no file, or it is not an Anki collection", () => {
    const missing = path.join(dir, "none.anki2");
    expect(() => withCollection(missing, () => 0)).toThrow(`There is no Anki collection at ${missing}. Set anki_collection in config.toml.`);
    const text = path.join(dir, "text.anki2");
    fs.writeFileSync(text, "not a database");
    expect(() => withCollection(text, () => 0)).toThrow(`${text} is not an Anki collection Mufradat can read. Check anki_collection in config.toml.`);
    const other = path.join(dir, "other.anki2");
    new Database(other).exec("CREATE TABLE unrelated (x)");
    expect(() => withCollection(other, () => 0)).toThrow(`${other} is not an Anki collection Mufradat can read. Check anki_collection in config.toml.`);
  });
});
