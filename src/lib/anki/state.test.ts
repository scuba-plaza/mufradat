import { describe, expect, it } from "vitest";
import { ankiGlance, cardName, cardOrds, effectiveFlag, effectiveLeech, effectiveSuspended, halfSuspended, inAnki, parseAnkiRequest, suspensionOrds, wordSuspended } from "./state";
import type { AnkiChange, AnkiState } from "../types";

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

describe("what the card screen shows of Anki without opening anything", () => {
  const word = (anki: AnkiState | null, ankiChanges: AnkiChange[] = [], rank = 1) => ({ rank, anki, ankiChanges });

  it("is nothing for a word Anki shows no flag or half suspension of, also before a sync", () => {
    expect(ankiGlance(word(null))).toBeNull();
    expect(ankiGlance(word({ inDeck: false, elsewhere: [] }))).toBeNull();
    expect(ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: 0, suspended: false, deck: "D" }, { ord: 1, flag: 0, suspended: true, deck: "D" }], leech: true, marked: true }), [edit("suspended", 1, 0)]))).toBeNull();
  });

  it("is each flag the cards have once, in its colour, with the cards it is on named in words", () => {
    const flags = (cards: [number, number], edits: AnkiChange[] = []) =>
      ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: cards[0], suspended: false, deck: "D" }, { ord: 1, flag: cards[1], suspended: false, deck: "D" }] }), edits));
    expect(flags([7, 0])).toMatchObject({ half: false, text: "Purple flag: Hint missing on the Recognition card." });
    expect(flags([7, 7])?.flags.map((f) => f.colour)).toEqual(["purple"]);
    expect(flags([7, 7])?.text).toBe("Purple flag: Hint missing on the Recognition and Production cards.");
    expect(flags([1, 7])?.flags.map((f) => f.colour)).toEqual(["purple", "red"]);
    expect(flags([1, 7])?.text).toBe("Purple flag: Hint missing on the Production card. Red flag: Audio wrong on the Recognition card.");
  });

  it("goes by what the cards will have once the changes made in Mufradat have reached Anki", () => {
    const glance = ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: 7, suspended: false, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }] }), [edit("flag", 0, 0), edit("flag", 1, 2)]));
    expect(glance?.flags.map((f) => f.colour)).toEqual(["orange"]);
    expect(glance?.text).toBe("Orange flag: Arabic wrong on the Production card.");
    expect(ankiGlance(word(null, [edit("flag", 0, 5)]))?.flags.map((f) => f.colour)).toEqual(["pink"]);
  });

  it("says when only some of the word's Anki cards are suspended, and not when all of them are", () => {
    const some = ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: 0, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }] })));
    expect(some).toMatchObject({ flags: [], half: true, text: "Only the Recognition card is suspended." });
    const both = ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: 7, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: true, deck: "D" }] })));
    expect(both).toMatchObject({ half: false, text: "Purple flag: Hint missing on the Recognition card." });
    expect(ankiGlance(word(inDeck({ cards: [{ ord: 0, flag: 7, suspended: true, deck: "D" }, { ord: 1, flag: 0, suspended: false, deck: "D" }] })))?.text).toBe(
      "Purple flag: Hint missing on the Recognition card. Only the Recognition card is suspended.",
    );
  });
});
