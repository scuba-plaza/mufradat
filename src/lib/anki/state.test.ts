import { describe, expect, it } from "vitest";
import { badgesOf, badgeText, takeBackWaiting, cardName, cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, halfSuspended, inAnki, parseAnkiRequest, suspensionOrds, wordSuspended } from "./state";
import type { AnkiChange, AnkiRow, AnkiState } from "../types";

const inDeck = (over: Partial<Extract<AnkiState, { inDeck: true }>> = {}): AnkiState => ({
  inDeck: true, modified: 0, leech: false, marked: false,
  cards: [{ ord: 0, flag: 3, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }], ...over,
});
const edit = (field: AnkiChange["field"], ord: number, value: number, waiting = true): AnkiChange => ({ field, ord, value, waiting });

describe("which Anki cards a word has", () => {
  it("is the recognition card, and the production card too for the thousand commonest words", () => {
    expect(cardOrds({ rank: 1 })).toEqual([0, 1]);
    expect(cardOrds({ rank: 1000 })).toEqual([0, 1]);
    expect(cardOrds({ rank: 1001 })).toEqual([0]);
    expect(cardOrds({ rank: 0 })).toEqual([0]);
  });
});

describe("what a card has once its edits are counted", () => {
  it("is what Anki showed, until an edit says otherwise, whether or not Anki has acknowledged it", () => {
    const note = { anki: inDeck(), ankiChanges: [edit("flag", 1, 7), edit("suspended", 0, 0, false), edit("leech", -1, 1)] };
    expect([effectiveFlag(note, 0), effectiveFlag(note, 1)]).toEqual([3, 7]);
    expect([effectiveSuspended(note, 0), effectiveSuspended(note, 1)]).toEqual([false, false]);
    expect(effectiveLeech(note)).toBe(true);
  });

  it("is no flag, not suspended and no leech for a card Anki has not shown", () => {
    for (const anki of [null, { inDeck: false, elsewhere: [] } as AnkiState]) {
      const note = { anki, ankiChanges: [] };
      expect([effectiveFlag(note, 0), effectiveSuspended(note, 0), effectiveLeech(note)]).toEqual([0, false, false]);
    }
    expect(effectiveFlag({ anki: null, ankiChanges: [edit("flag", 0, 5)] }, 0)).toBe(5);
  });

  it("keeps the flag of one Anki card apart from its sibling's", () => {
    const note = { anki: inDeck({ leech: true }), ankiChanges: [edit("flag", 0, 0)] };
    expect([effectiveFlag(note, 0), effectiveFlag(note, 1), effectiveLeech(note)]).toEqual([0, 0, true]);
  });
});

describe("reading a request to change a card in Anki", () => {
  const card = { rank: 10 };
  const parse = (body: Record<string, unknown>, note = card) => parseAnkiRequest(note, body);

  it("takes a flag from 0 to 7 for one of the word's Anki cards, and true or false for the leech of the word", () => {
    expect(parse({ field: "flag", ord: 1, value: 7 })).toEqual({ field: "flag", ord: 1, value: 7 });
    expect(parse({ field: "flag", ord: 0, value: 0 })).toEqual({ field: "flag", ord: 0, value: 0 });
    expect(parse({ field: "leech", value: true })).toEqual({ field: "leech", ord: -1, value: 1 });
    expect(parse({ field: "suspended", value: true })).toEqual({ field: "suspended", ord: -1, value: 1 });
    expect(parse({ field: "suspended", value: false })).toEqual({ field: "suspended", ord: -1, value: 0 });
  });

  it("takes null as taking the edit back", () => {
    expect(parse({ field: "flag", ord: 0, value: null })).toEqual({ field: "flag", ord: 0, value: null });
    expect(parse({ field: "leech", value: null })).toEqual({ field: "leech", ord: -1, value: null });
    expect(parse({ field: "suspended", value: null })).toEqual({ field: "suspended", ord: -1, value: null });
  });

  it("refuses what Anki cannot be asked for, in words", () => {
    const error = (body: Record<string, unknown>, note = card) => (parse(body, note) as { error: string }).error;
    expect(error({ field: "colour", ord: 0, value: 1 })).toBe("field must be flag, leech or suspended.");
    expect(error({ field: "flag", ord: 0, value: 8 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: 2.5 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: "3" })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: true })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "suspended", ord: 0, value: true })).toBe("suspended belongs to the word, not to one of its Anki cards.");
    expect(error({ field: "suspended", value: "yes" })).toBe("suspended must be true or false.");
    expect(error({ field: "leech", value: "yes" })).toBe("leech must be true or false.");
    expect(error({ field: "flag", ord: 2, value: 1 })).toBe("This word has no such Anki card.");
    expect(error({ field: "flag", ord: 1, value: 1 }, { rank: 5000 })).toBe("This word has no such Anki card.");
    expect(error({ field: "flag", value: 1 })).toBe("This word has no such Anki card.");
    expect(error({ field: "leech", ord: 0, value: true })).toBe("leech belongs to the word, not to one of its Anki cards.");
  });
});

describe("whether Anki has a card", () => {
  it("is known only after a sync: in the deck or anywhere else in Anki is yes, absent is no, and never synced is no", () => {
    expect(inAnki(null)).toBe(false);
    expect(inAnki({ inDeck: false, elsewhere: [] })).toBe(false);
    expect(inAnki({ inDeck: false, elsewhere: ["Default"] })).toBe(true);
    expect(inAnki(inDeck())).toBe(true);
  });
});

describe("when a word is suspended", () => {
  const both = (a: boolean, b: boolean): AnkiState => inDeck({ cards: [{ ord: 0, flag: 0, suspended: a, deck: "D" }, { ord: 1, flag: 0, suspended: b, deck: "D" }] });
  const word = (anki: AnkiState | null, ankiChanges: AnkiChange[] = [], rank = 10) => ({ rank, anki, ankiChanges });

  it("is when every Anki card it has is suspended, in Anki or by an edit not yet taken or just taken", () => {
    expect(wordSuspended(word(both(true, true)))).toBe(true);
    expect(wordSuspended(word(both(false, false)))).toBe(false);
    expect(wordSuspended(word(both(false, false), [edit("suspended", 0, 1), edit("suspended", 1, 1, false)]))).toBe(true);
    expect(wordSuspended(word(both(true, true), [edit("suspended", 1, 0)]))).toBe(false);
  });

  it("is not when only some of its cards are suspended, which is a half the Anki section can name", () => {
    const half = word(both(true, false));
    expect([wordSuspended(half), halfSuspended(half)]).toEqual([false, true]);
    expect([halfSuspended(word(both(true, true))), halfSuspended(word(both(false, false)))]).toEqual([false, false]);
  });

  it("counts the cards Anki has, so a word whose production card Anki lacks is suspended with its recognition card", () => {
    const one = inDeck({ cards: [{ ord: 0, flag: 0, suspended: true, deck: "D" }] });
    expect(suspensionOrds(word(one))).toEqual([0]);
    expect(wordSuspended(word(one))).toBe(true);
  });

  it("counts the cards the word will have while Anki does not have it yet, and the edits alone make it suspended", () => {
    for (const anki of [null, { inDeck: false, elsewhere: [] } as AnkiState]) {
      expect(suspensionOrds(word(anki))).toEqual([0, 1]);
      expect(suspensionOrds(word(anki, [], 2000))).toEqual([0]);
      expect(wordSuspended(word(anki))).toBe(false);
      expect(wordSuspended(word(anki, [edit("suspended", 0, 1)]))).toBe(false);
      expect(wordSuspended(word(anki, [edit("suspended", 0, 1), edit("suspended", 1, 1)]))).toBe(true);
      expect(wordSuspended(word(anki, [edit("suspended", 0, 1)], 2000))).toBe(true);
    }
  });
});

describe("naming a card of the word", () => {
  it("is Recognition and Production, then a number for any other", () => {
    expect([cardName(0), cardName(1), cardName(2)]).toEqual(["Recognition", "Production", "Anki card 3"]);
  });
});

describe("the badges of a word", () => {
  const card = (ord: number, flag = 0, suspended = false) => ({ ord, flag, suspended, deck: "D" });
  const row = (cards: ReturnType<typeof card>[], over: Partial<Extract<AnkiRow, { inDeck: true }>> = {}): AnkiRow =>
    ({ inDeck: true, leech: false, marked: false, changed: false, cards, ...over });

  it("is nothing for a word with nothing to show, also before a sync or when Anki has no card of it", () => {
    expect(badgesOf(null)).toEqual([]);
    expect(badgesOf({ inDeck: false, elsewhere: [] })).toEqual([]);
    expect(badgesOf(row([card(0), card(1)], { changed: true }))).toEqual([]);
  });

  it("has each flag once, in the order the flags are offered, then suspension, the leech tag, marked, and a change that waits", () => {
    const badges = badgesOf(row([card(0, 1), card(1, 7)], { leech: true, marked: true }), { suspended: true, waiting: true });
    expect(badges.map((b) => (b.kind === "flag" ? b.flag.colour : b.kind))).toEqual(["purple", "red", "suspended", "leech", "marked", "waiting"]);
    expect(badgesOf(row([card(0, 7), card(1, 7)])).length).toBe(1);
  });

  it("says suspended when the word is suspended altogether, and partly suspended when only some of its Anki cards are, never both", () => {
    expect(badgesOf(row([card(0, 0, true), card(1)])).map((b) => b.kind)).toEqual(["partly-suspended"]);
    expect(badgesOf(row([card(0, 0, true), card(1, 0, true)])).map((b) => b.kind)).toEqual([]);
    expect(badgesOf(row([card(0, 0, true), card(1, 0, true)]), { suspended: true }).map((b) => b.kind)).toEqual(["suspended"]);
    expect(badgesOf(row([card(0, 0, true), card(1)]), { suspended: true }).map((b) => b.kind)).toEqual(["suspended"]);
  });

  it("names each badge in words", () => {
    expect(badgesOf(row([card(0, 7)], { leech: true, marked: true }), { suspended: true, waiting: true }).map(badgeText)).toEqual([
      "Purple flag: Hint missing", "Suspended", "Leech in Anki", "Marked in Anki", "A change is waiting for Anki",
    ]);
    expect(badgesOf(row([card(0, 0, true), card(1)])).map(badgeText)).toEqual(["Only some Anki cards are suspended"]);
  });
});

describe("taking back what waits for Anki", () => {
  it("is one request per waiting flag, one for the leech tag and one for the suspension of the word, and none for what Anki has taken", () => {
    const changes = [edit("flag", 0, 3), edit("flag", 1, 0, false), edit("suspended", 0, 1), edit("suspended", 1, 1), edit("leech", -1, 1)];
    expect(takeBackWaiting({ ankiChanges: changes })).toEqual([
      { field: "flag", ord: 0, value: null },
      { field: "leech", value: null },
      { field: "suspended", value: null },
    ]);
    expect(takeBackWaiting({ ankiChanges: [edit("flag", 0, 3, false)] })).toEqual([]);
  });
});
