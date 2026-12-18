import { describe, expect, it } from "vitest";
import { ankiView, badgesOf, badgeText, cardName, cardOrds, exportMod, parseAnkiRequest, takeBackWaiting, type AnkiInput } from "./view";
import type { AnkiCardView, AnkiChange, AnkiState, AnkiView } from "../types";

const EDITED = "2026-03-01T10:00:00.000Z";
const AT = exportMod({ editedAt: EDITED, tagsEditedAt: null });

const inDeck = (over: Partial<AnkiState> = {}): AnkiState => ({
  modified: AT, leech: false, marked: false,
  cards: [{ ord: 0, flag: 3, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }], ...over,
});
const notInAnki: AnkiState = { modified: 0, leech: false, marked: false, cards: [] };
const change = (field: AnkiChange["field"], ord: number, value: number, waiting = true): AnkiChange => ({ field, ord, value, waiting });
const word = (over: Partial<AnkiInput> = {}): AnkiInput => ({ rank: 10, editedAt: EDITED, tagsEditedAt: null, seen: inDeck(), changes: [], ...over });
const both = (a: boolean, b: boolean): AnkiState => inDeck({ cards: [{ ord: 0, flag: 0, suspended: a, deck: "D" }, { ord: 1, flag: 0, suspended: b, deck: "D" }] });

describe("which Anki cards a word has", () => {
  it("is the recognition card, and the production card too for the thousand commonest words", () => {
    expect(cardOrds({ rank: 1 })).toEqual([0, 1]);
    expect(cardOrds({ rank: 1000 })).toEqual([0, 1]);
    expect(cardOrds({ rank: 1001 })).toEqual([0]);
    expect(cardOrds({ rank: 0 })).toEqual([0]);
  });

  it("are named Recognition and Production, then a number for any other", () => {
    expect([cardName(0), cardName(1), cardName(2)]).toEqual(["Recognition", "Production", "Anki card 3"]);
  });
});

describe("what a word will have in Anki", () => {
  it("is what Anki showed, until a change says otherwise, whether or not the add-on has applied it", () => {
    const v = ankiView(word({ changes: [change("flag", 1, 7), change("suspended", 0, 0, false), change("leech", -1, 1)] }));
    expect(v.cards.map((c) => [c.ord, c.flag, c.suspended])).toEqual([[0, 3, false], [1, 7, false]]);
    expect(v.leech).toBe(true);
  });

  it("keeps the flag of one Anki card apart from its sibling's", () => {
    const v = ankiView(word({ seen: inDeck({ leech: true }), changes: [change("flag", 0, 0)] }));
    expect(v.cards.map((c) => c.flag)).toEqual([0, 0]);
    expect(v.leech).toBe(true);
  });

  it("is, for a word Anki has not shown, the Anki cards it will have, with no flag, no suspension and no leech but what the changes say", () => {
    for (const seen of [null, notInAnki]) {
      const v = ankiView(word({ seen }));
      expect(v.cards).toEqual([{ ord: 0, flag: 0, suspended: false, deck: null }, { ord: 1, flag: 0, suspended: false, deck: null }]);
      expect([v.present, v.suspended, v.leech, v.marked, v.edited]).toEqual([false, false, false, false, false]);
      expect(ankiView(word({ seen, rank: 2000 })).cards.map((c) => c.ord)).toEqual([0]);
      expect(ankiView(word({ seen, changes: [change("flag", 0, 5)] })).cards[0].flag).toBe(5);
    }
  });

  it("knows nothing of Anki before a sync, and that Anki lacks the word after one", () => {
    expect(ankiView(word({ seen: null })).synced).toBe(false);
    expect(ankiView(word({ seen: notInAnki }))).toMatchObject({ synced: true, present: false });
    expect(ankiView(word())).toMatchObject({ synced: true, present: true });
  });

  it("says where each Anki card is, and marked when Anki marked the word", () => {
    const v = ankiView(word({ seen: inDeck({ marked: true }) }));
    expect(v.cards.map((c) => c.deck)).toEqual(["D", "D"]);
    expect(v.marked).toBe(true);
  });

  it("lists the changes the add-on has not applied, and not those it has", () => {
    const v = ankiView(word({ changes: [change("flag", 0, 1), change("flag", 1, 2, false), change("leech", -1, 1)] }));
    expect(v.waiting.map((c) => [c.field, c.ord])).toEqual([["flag", 0], ["leech", -1]]);
  });

  it("is edited in Mufradat when an export would update the Anki note: its time is newer than the one Anki has", () => {
    expect(ankiView(word()).edited).toBe(false);
    expect(ankiView(word({ seen: inDeck({ modified: AT - 1 }) })).edited).toBe(true);
    expect(ankiView(word({ tagsEditedAt: "2026-03-02T10:00:00.000Z" })).edited).toBe(true);
    expect(ankiView(word({ seen: { ...notInAnki, modified: 0 } })).edited).toBe(false);
    expect(ankiView(word({ seen: null })).edited).toBe(false);
  });
});

describe("when a word is suspended", () => {
  it("is when every Anki card it has is suspended, in Anki or by a change not yet taken or just taken", () => {
    expect(ankiView(word({ seen: both(true, true) })).suspended).toBe(true);
    expect(ankiView(word({ seen: both(false, false) })).suspended).toBe(false);
    expect(ankiView(word({ seen: both(false, false), changes: [change("suspended", 0, 1), change("suspended", 1, 1, false)] })).suspended).toBe(true);
    expect(ankiView(word({ seen: both(true, true), changes: [change("suspended", 1, 0)] })).suspended).toBe(false);
  });

  it("is not when only some of its Anki cards are, which only Anki can do and the Anki section can name", () => {
    expect(ankiView(word({ seen: both(true, false) }))).toMatchObject({ suspended: false, partlySuspended: true });
    expect(ankiView(word({ seen: both(true, true) }))).toMatchObject({ suspended: true, partlySuspended: false });
    expect(ankiView(word({ seen: both(false, false) }))).toMatchObject({ suspended: false, partlySuspended: false });
  });

  it("counts the Anki cards Anki has, so a word whose production card Anki lacks is suspended with its recognition card", () => {
    const one = inDeck({ cards: [{ ord: 0, flag: 0, suspended: true, deck: "D" }] });
    expect(ankiView(word({ seen: one })).suspended).toBe(true);
  });

  it("counts the Anki cards the word will have while Anki does not have it yet, so only the changes for all of them make it suspended", () => {
    for (const seen of [null, notInAnki]) {
      expect(ankiView(word({ seen })).suspended).toBe(false);
      expect(ankiView(word({ seen, changes: [change("suspended", 0, 1)] })).suspended).toBe(false);
      expect(ankiView(word({ seen, changes: [change("suspended", 0, 1), change("suspended", 1, 1)] })).suspended).toBe(true);
      expect(ankiView(word({ seen, rank: 2000, changes: [change("suspended", 0, 1)] })).suspended).toBe(true);
    }
  });
});

describe("reading a request to change Anki", () => {
  const two = { anki: { cards: [{ ord: 0 }, { ord: 1 }] as AnkiCardView[] } };
  const one = { anki: { cards: [{ ord: 0 }] as AnkiCardView[] } };
  const parse = (body: Record<string, unknown>, target = two) => parseAnkiRequest(target, body);

  it("takes a flag from 0 to 7 for one of the word's Anki cards, and true or false for the leech and the suspension of the word", () => {
    expect(parse({ field: "flag", ord: 1, value: 7 })).toEqual({ field: "flag", ord: 1, value: 7 });
    expect(parse({ field: "flag", ord: 0, value: 0 })).toEqual({ field: "flag", ord: 0, value: 0 });
    expect(parse({ field: "leech", value: true })).toEqual({ field: "leech", ord: -1, value: 1 });
    expect(parse({ field: "suspended", value: true })).toEqual({ field: "suspended", ord: -1, value: 1 });
    expect(parse({ field: "suspended", value: false })).toEqual({ field: "suspended", ord: -1, value: 0 });
  });

  it("takes null as taking the change back", () => {
    expect(parse({ field: "flag", ord: 0, value: null })).toEqual({ field: "flag", ord: 0, value: null });
    expect(parse({ field: "leech", value: null })).toEqual({ field: "leech", ord: -1, value: null });
    expect(parse({ field: "suspended", value: null })).toEqual({ field: "suspended", ord: -1, value: null });
  });

  it("refuses what Anki cannot be asked for, in words", () => {
    const error = (body: Record<string, unknown>, target = two) => (parse(body, target) as { error: string }).error;
    expect(error({ field: "colour", ord: 0, value: 1 })).toBe("field must be flag, leech or suspended.");
    expect(error({ field: "flag", ord: 0, value: 8 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: 2.5 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: "3" })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: true })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "suspended", ord: 0, value: true })).toBe("suspended belongs to the word, not to one of its Anki cards.");
    expect(error({ field: "suspended", value: "yes" })).toBe("suspended must be true or false.");
    expect(error({ field: "leech", value: "yes" })).toBe("leech must be true or false.");
    expect(error({ field: "flag", ord: 2, value: 1 })).toBe("This word has no such Anki card.");
    expect(error({ field: "flag", ord: 1, value: 1 }, one)).toBe("This word has no such Anki card.");
    expect(error({ field: "flag", value: 1 })).toBe("This word has no such Anki card.");
    expect(error({ field: "leech", ord: 0, value: true })).toBe("leech belongs to the word, not to one of its Anki cards.");
  });
});

describe("the badges of a word", () => {
  const card = (ord: number, flag = 0, suspended = false): AnkiCardView => ({ ord, flag, suspended, deck: "D" });
  const view = (cards: AnkiCardView[], over: Partial<AnkiView> = {}): AnkiView => {
    const held = cards.filter((c) => c.suspended).length;
    return {
      synced: true, present: true, cards, leech: false, marked: false, edited: false, waiting: [],
      suspended: cards.length > 0 && held === cards.length, partlySuspended: held > 0 && held < cards.length, ...over,
    };
  };

  it("is nothing for a word with nothing to show, also before a sync or when Anki has no Anki card of it", () => {
    expect(badgesOf(null)).toEqual([]);
    expect(badgesOf(view([card(0), card(1)]))).toEqual([]);
    expect(badgesOf(view([card(0), card(1)], { edited: true }))).toEqual([]);
  });

  it("has each flag once, in the order the flags are offered, then suspension, the leech tag, marked, and a change that waits", () => {
    const all = view([card(0, 1, true), card(1, 7, true)], { leech: true, marked: true, waiting: [change("flag", 0, 1)] });
    expect(badgesOf(all, { status: true }).map((b) => (b.kind === "flag" ? b.flag.colour : b.kind))).toEqual(["purple", "red", "suspended", "leech", "marked", "waiting"]);
    expect(badgesOf(view([card(0, 7), card(1, 7)])).length).toBe(1);
  });

  it("says suspended when the word is suspended altogether, and partly suspended when only some of its Anki cards are, never both", () => {
    expect(badgesOf(view([card(0, 0, true), card(1)])).map((b) => b.kind)).toEqual(["partly-suspended"]);
    expect(badgesOf(view([card(0, 0, true), card(1)]), { status: true }).map((b) => b.kind)).toEqual(["partly-suspended"]);
    expect(badgesOf(view([card(0, 0, true), card(1, 0, true)])).map((b) => b.kind)).toEqual([]);
    expect(badgesOf(view([card(0, 0, true), card(1, 0, true)]), { status: true }).map((b) => b.kind)).toEqual(["suspended"]);
  });

  it("leaves the change that waits to the list's own mark unless asked", () => {
    const waiting = view([card(0)], { waiting: [change("flag", 0, 1)] });
    expect(badgesOf(waiting).map((b) => b.kind)).toEqual([]);
    expect(badgesOf(waiting, { status: true }).map((b) => b.kind)).toEqual(["waiting"]);
  });

  it("names each badge in words", () => {
    const all = view([card(0, 7, true)], { leech: true, marked: true, waiting: [change("flag", 0, 7)] });
    expect(badgesOf(all, { status: true }).map(badgeText)).toEqual([
      "Purple flag: Hint missing", "Suspended", "Leech in Anki", "Marked in Anki", "A change is waiting for Anki",
    ]);
    expect(badgesOf(view([card(0, 0, true), card(1)])).map(badgeText)).toEqual(["Only some Anki cards are suspended"]);
  });
});

describe("taking back what waits for Anki", () => {
  it("is one request per waiting flag, one for the leech tag and one for the suspension of the word, and none for what Anki has taken", () => {
    const waiting = [change("flag", 0, 3), change("suspended", 0, 1), change("suspended", 1, 1), change("leech", -1, 1)];
    expect(takeBackWaiting({ waiting })).toEqual([
      { field: "flag", ord: 0, value: null },
      { field: "leech", value: null },
      { field: "suspended", value: null },
    ]);
    expect(takeBackWaiting({ waiting: [] })).toEqual([]);
  });
});
