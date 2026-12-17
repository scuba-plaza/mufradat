import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportMod } from "./time";
import { syncAnki } from "./sync";
import { openStore, type Store } from "../store";
import { ankiCollection, type FixtureNote } from "../testing/anki-collection";
import { mp3 } from "../testing/workspace";
import { openWord } from "../words";

const ROOT = "Arabic MSA Core";
let dir = "";
let file = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-sync-"));
  file = path.join(dir, "collection.anki2");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function card(s: Store, rank: number, approved: boolean): string {
  const id = openWord(s, { rank })!;
  if (approved) {
    s.setAudio(id, "word", mp3);
    expect(s.approve(id).ok).toBe(true);
  }
  return id;
}

function sync(s: Store, decks: string[], notes: FixtureNote[]) {
  const db = ankiCollection(file, { decks, notes });
  try {
    return syncAnki(s, { ankiCollection: file, deckName: ROOT });
  } finally {
    db.close();
  }
}

describe("syncing with Anki", () => {
  it("tells what Anki shows of the cards, which flags mean what, and what it could not place", () => {
    const s = openStore(":memory:");
    const [a, b, c, d, e, f] = [1, 2, 3, 4, 5, 6].map((rank) => card(s, rank, rank !== 2));
    s.suspend(f);
    const mod = (id: string) => exportMod(s.getWord(id)!);
    const summary = sync(s, [ROOT, `${ROOT}::Lec 2`, "Other", "Archive"], [
      { guid: a, mod: mod(a), cards: [{ ord: 0, flags: 7, deck: ROOT }, { ord: 1, deck: ROOT }] },
      { guid: b, mod: mod(b) - 60, tags: " leech marked ", cards: [{ ord: 0, flags: 1, queue: -1, deck: ROOT }, { ord: 1, flags: 5, deck: ROOT }] },
      { guid: d, mod: mod(d), cards: [{ ord: 0, deck: "Other" }, { ord: 1, deck: "Archive" }] },
      { guid: e, mod: mod(e), cards: [{ flags: 7, queue: -1, deck: `${ROOT}::Lec 2` }] },
      { guid: "not-a-mufradat-card", cards: [{ deck: ROOT }] },
    ]);
    expect(summary).toEqual({
      root: ROOT,
      syncedAt: s.ankiSync()!.syncedAt,
      notes: 3,
      cards: 5,
      flags: [
        { number: 7, colour: "purple", label: "Hint missing", cards: 2 },
        { number: 1, colour: "red", label: "Audio wrong", cards: 1 },
        { number: 5, colour: "pink", label: "Forms/details wrong", cards: 1 },
      ],
      suspended: 1,
      halfSuspended: 1,
      leeches: 1,
      marked: 1,
      changed: 1,
      waiting: 1,
      notInAnki: 1,
      outside: { cards: 2, decks: ["Archive", "Other"] },
      strangers: 1,
    });
    expect(s.getWord(a)!.anki).toMatchObject({ inDeck: true, cards: [{ flag: 7 }, { flag: 0 }] });
    expect(s.getWord(c)!.anki).toEqual({ inDeck: false, elsewhere: [] });
    expect(s.getWord(d)!.anki).toEqual({ inDeck: false, elsewhere: ["Archive", "Other"] });
  });

  it("tells what Anki has, and apart from that how many words have a change waiting for Anki", () => {
    const s = openStore(":memory:");
    const [a, b] = [1, 2].map((rank) => card(s, rank, true));
    s.requestAnkiChange(a, 0, "flag", 3);
    s.suspend(b);
    const summary = sync(s, [ROOT], [
      { guid: a, mod: exportMod(s.getWord(a)!), cards: [{ ord: 0, flags: 7, deck: ROOT }, { ord: 1, deck: ROOT }] },
      { guid: b, mod: exportMod(s.getWord(b)!), cards: [{ ord: 0, deck: ROOT }, { ord: 1, deck: ROOT }] },
    ]);
    expect(summary).toMatchObject({
      flags: [{ number: 7, colour: "purple", label: "Hint missing", cards: 1 }],
      suspended: 0,
      halfSuspended: 0,
      waiting: 2,
    });
  });

  it("names three of the decks that hold cards outside the root, however many there are", () => {
    const s = openStore(":memory:");
    const ids = [1, 2, 3, 4].map((rank) => card(s, rank, true));
    const decks = ["D", "C", "B", "A"];
    const summary = sync(s, [ROOT, ...decks], ids.map((guid, i) => ({ guid, cards: [{ deck: decks[i] }] })));
    expect(summary.outside).toEqual({ cards: 4, decks: ["A", "B", "C"] });
  });

  it("changes neither the cards nor their approval", () => {
    const s = openStore(":memory:");
    const a = card(s, 1, true);
    const before = { ...s.getWord(a)!, anki: null };
    sync(s, [ROOT], [{ guid: a, cards: [{ flags: 7, deck: ROOT }] }]);
    expect({ ...s.getWord(a)!, anki: null }).toEqual(before);
  });

  it("keeps the earlier sync when this one fails, and says why in words", () => {
    const s = openStore(":memory:");
    const a = card(s, 1, true);
    sync(s, [ROOT], [{ guid: a, cards: [{ flags: 7, deck: ROOT }] }]);
    const earlier = s.ankiSync();
    expect(() => syncAnki(s, { ankiCollection: path.join(dir, "gone.anki2"), deckName: ROOT })).toThrow(
      `There is no Anki collection at ${path.join(dir, "gone.anki2")}. Set anki_collection in config.toml.`,
    );
    expect(() => syncAnki(s, { ankiCollection: file, deckName: "Spanish" })).toThrow('The collection does not have the Anki deck “Spanish”.');
    expect(s.ankiSync()).toEqual(earlier);
    expect(s.getWord(a)!.anki).toMatchObject({ inDeck: true });
  });
});
