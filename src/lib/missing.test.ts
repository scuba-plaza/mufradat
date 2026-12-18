import { describe, expect, it } from "vitest";
import { missingParts, wordStatus } from "./missing";
import type { Clip, Word } from "./types";

const clip = (over: Partial<Clip> = {}): Clip => ({ key: "abc", text: "", error: null, outdated: false, ...over });

const bare: Word = {
  id: "1", headword: "كِتَاب", english: "book", pos: "noun", gender: "", root: "", verbForm: "", hintEn: "", hintAr: "",
  example: "", exampleEn: "", exampleError: null, rank: 120, status: "draft",
  createdAt: "", editedAt: "", tagsEditedAt: null, forms: [], audio: {}, tags: [],
  anki: { synced: true, present: true, cards: [], leech: false, marked: false, suspended: false, partlySuspended: false, edited: false, waiting: [] },
};
const suspended: Word = { ...bare, anki: { ...bare.anki, suspended: true } };

describe("what a card is", () => {
  it("calls a suspended card suspended, whatever it still lacks", () => {
    expect(wordStatus(suspended)).toBe("suspended");
    expect(wordStatus({ ...suspended, example: "\u0647\u0670\u0630\u064e\u0627 [\u0643\u0650\u062a\u064e\u0627\u0628\u064c]", exampleEn: "this is a book", audio: { word: clip() } })).toBe("suspended");
  });
});

describe("what a card still lacks", () => {
  it("names the example and the audio of the word on a bare card", () => {
    expect(missingParts(bare)).toEqual(["an example", "audio for the word"]);
  });

  it("asks for the translation once there is an example, and for the example's audio", () => {
    const n = { ...bare, example: "هٰذَا [كِتَابٌ]", audio: { word: clip() } };
    expect(missingParts(n)).toEqual(["a translation of the example", "audio for the example"]);
  });

  it("asks for the target word to be marked when the example has no marked word", () => {
    const n = { ...bare, example: "هٰذَا كِتَابٌ", exampleEn: "This is a book.", audio: { word: clip(), example: clip() } };
    expect(missingParts(n)).toEqual(["the target word marked in the example"]);
  });

  it("names each form that has no audio by its label", () => {
    const n = { ...bare, forms: [{ id: "f1", label: "pl.", arabic: "كُتُب" }], audio: { word: clip() } };
    expect(missingParts(n)).toEqual(["an example", "audio for pl."]);
  });

  it("asks again for a clip whose text changed since it was made", () => {
    const n = { ...bare, audio: { word: clip({ outdated: true }) } };
    expect(missingParts(n)).toEqual(["an example", "new audio for the word"]);
  });

  it("is empty for a card that has everything", () => {
    const n = {
      ...bare, example: "هٰذَا [كِتَابٌ]", exampleEn: "This is a book.",
      forms: [{ id: "f1", label: "pl.", arabic: "كُتُب" }],
      audio: { word: clip(), f1: clip(), example: clip() },
    };
    expect(missingParts(n)).toEqual([]);
  });
});
