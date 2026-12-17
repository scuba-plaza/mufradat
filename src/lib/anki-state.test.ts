import { describe, expect, it } from "vitest";
import { cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, halfSuspended, inAnki, parseAnkiEdit, suspensionOrds, wordSuspended } from "./anki-state";
import type { AnkiEdit, AnkiState } from "./types";

const inDeck = (over: Partial<Extract<AnkiState, { inDeck: true }>> = {}): AnkiState => ({
  inDeck: true, modified: 0, leech: false, marked: false,
  cards: [{ ord: 0, flag: 3, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }], ...over,
});
const edit = (field: AnkiEdit["field"], ord: number, value: number, waiting = true): AnkiEdit => ({ field, ord, value, waiting });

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
    const note = { anki: inDeck(), ankiEdits: [edit("flag", 1, 7), edit("suspended", 0, 0, false), edit("leech", -1, 1)] };
    expect([effectiveFlag(note, 0), effectiveFlag(note, 1)]).toEqual([3, 7]);
    expect([effectiveSuspended(note, 0), effectiveSuspended(note, 1)]).toEqual([false, false]);
    expect(effectiveLeech(note)).toBe(true);
  });

  it("is no flag, not suspended and no leech for a card Anki has not shown", () => {
    for (const anki of [null, { inDeck: false, elsewhere: [] } as AnkiState]) {
      const note = { anki, ankiEdits: [] };
      expect([effectiveFlag(note, 0), effectiveSuspended(note, 0), effectiveLeech(note)]).toEqual([0, false, false]);
    }
    expect(effectiveFlag({ anki: null, ankiEdits: [edit("flag", 0, 5)] }, 0)).toBe(5);
  });

  it("keeps the flag of one Anki card apart from its sibling's", () => {
    const note = { anki: inDeck({ leech: true }), ankiEdits: [edit("flag", 0, 0)] };
    expect([effectiveFlag(note, 0), effectiveFlag(note, 1), effectiveLeech(note)]).toEqual([0, 0, true]);
  });
});

describe("reading a request to change a card in Anki", () => {
  const card = { rank: 10 };
  const parse = (body: Record<string, unknown>, note = card) => parseAnkiEdit(note, body);

  it("takes a flag from 0 to 7 for one of the word's Anki cards, and true or false for the leech of the word", () => {
    expect(parse({ field: "flag", ord: 1, value: 7 })).toEqual({ field: "flag", ord: 1, value: 7 });
    expect(parse({ field: "flag", ord: 0, value: 0 })).toEqual({ field: "flag", ord: 0, value: 0 });
    expect(parse({ field: "leech", value: true })).toEqual({ field: "leech", ord: -1, value: 1 });
  });

  it("takes null as taking the edit back", () => {
    expect(parse({ field: "flag", ord: 0, value: null })).toEqual({ field: "flag", ord: 0, value: null });
    expect(parse({ field: "leech", value: null })).toEqual({ field: "leech", ord: -1, value: null });
  });

  it("refuses what Anki cannot be asked for, in words", () => {
    const error = (body: Record<string, unknown>, note = card) => (parse(body, note) as { error: string }).error;
    expect(error({ field: "colour", ord: 0, value: 1 })).toBe("field must be flag or leech.");
    expect(error({ field: "flag", ord: 0, value: 8 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: 2.5 })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: "3" })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "flag", ord: 0, value: true })).toBe("A flag is a whole number from 0 to 7.");
    expect(error({ field: "suspended", ord: 0, value: true })).toBe("field must be flag or leech.");
    expect(error({ field: "leech", value: "yes" })).toBe("leech must be true or false.");
    expect(error({ field: "flag", ord: 2, value: 1 })).toBe("This word has no such card in Anki.");
    expect(error({ field: "flag", ord: 1, value: 1 }, { rank: 5000 })).toBe("This word has no such card in Anki.");
    expect(error({ field: "flag", value: 1 })).toBe("This word has no such card in Anki.");
    expect(error({ field: "leech", ord: 0, value: true })).toBe("leech belongs to the word, not to one of its cards.");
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
  const word = (anki: AnkiState | null, ankiEdits: AnkiEdit[] = [], rank = 10) => ({ rank, anki, ankiEdits });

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
