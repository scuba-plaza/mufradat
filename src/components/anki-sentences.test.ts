import { describe, expect, it } from "vitest";
import type { SyncSummary } from "@/lib/anki/sync";
import { ankiStatus, APPLY_TIP, exportSentences, subdeckTip, syncSentences, type Line } from "./anki-sentences";

const summary = (over: Partial<SyncSummary> = {}): SyncSummary => ({
  root: "Arabic", syncedAt: "2026-12-16T17:33:07.393Z", words: 447, cards: 749, flags: [], suspended: 0, halfSuspended: 0, leeches: 0, marked: 0, waiting: 0,
  changed: 0, notInAnki: 0, outside: { cards: 0, decks: [] }, strangers: 0, ...over,
});
const PAIR = "Each word has a Recognition card, and the commonest also a Production card.";
const texts = (lines: Line[]) => lines.map((line) => line.text);

describe("what the sync dialog says", () => {
  it("counts words and Anki cards apart, and keeps why Anki has more Anki cards than words behind the sentence", () => {
    expect(syncSentences(summary())).toEqual([{ text: "447 words are in Anki, as 749 Anki cards.", tip: PAIR }]);
    expect(syncSentences(summary({ words: 1, cards: 1 }))).toEqual([{ text: "1 word is in Anki, as 1 Anki card.", tip: PAIR }]);
  });

  it("says what is counted: Anki cards for flags, words for suspension and for the leech and marked tags", () => {
    const flags = [{ number: 7, colour: "purple", label: "Hint missing", cards: 8 }, { number: 6, colour: "turquoise", label: "Turquoise", cards: 1 }];
    expect(texts(syncSentences(summary({ flags, suspended: 2, leeches: 1, marked: 3 })).slice(1))).toEqual([
      "Flagged Anki cards: 8 Hint missing, 1 turquoise (free).",
      "2 words suspended, 1 word with the leech tag, 3 words with the marked tag.",
    ]);
    expect(texts(syncSentences(summary({ suspended: 1, marked: 1 })).slice(1))).toEqual(["1 word suspended, 1 word with the marked tag."]);
    expect(texts(syncSentences(summary({ halfSuspended: 2 })).slice(1))).toEqual(["2 words have only some of their Anki cards suspended."]);
    expect(texts(syncSentences(summary({ halfSuspended: 1 })).slice(1))).toEqual(["1 word has only some of its Anki cards suspended."]);
  });

  it("says a word has a change waiting for Anki, and how the add-on applies it only behind the sentence", () => {
    expect(syncSentences(summary({ waiting: 1 })).slice(1)).toEqual([{ text: "1 word has a change waiting for Anki.", tip: APPLY_TIP }]);
    expect(syncSentences(summary({ waiting: 3 })).slice(1)).toEqual([{ text: "3 words have a change waiting for Anki.", tip: APPLY_TIP }]);
  });

  it("never says here: a change is a change in Mufradat, and the deck is named with the word Anki deck", () => {
    expect(texts(syncSentences(summary({ changed: 4, notInAnki: 139, outside: { cards: 2, decks: ["Default", "Spanish"] }, strangers: 2 })).slice(1))).toEqual([
      "4 words changed in Mufradat since Anki had them.",
      "139 approved words are not in Anki yet.",
      "2 Anki cards of your words are outside the Anki deck “Arabic”, in Default, Spanish.",
      "2 Anki notes in the Anki deck “Arabic” are not words in Mufradat.",
    ]);
    expect(texts(syncSentences(summary({ changed: 1, notInAnki: 1, outside: { cards: 1, decks: ["Default"] }, strangers: 1 })).slice(1))).toEqual([
      "1 word changed in Mufradat since Anki had it.",
      "1 approved word is not in Anki yet.",
      "1 Anki card of your words is outside the Anki deck “Arabic”, in Default.",
      "1 Anki note in the Anki deck “Arabic” is not a word in Mufradat.",
    ]);
    for (const line of syncSentences(summary({ changed: 4, notInAnki: 1, outside: { cards: 1, decks: ["Default"] }, strangers: 1 }))) expect(line.text).not.toMatch(/\bhere\b/);
  });

  it("keeps every sentence short: what is longer than a line is in a tip", () => {
    const all = summary({ flags: [{ number: 7, colour: "purple", label: "Hint missing", cards: 8 }], suspended: 2, leeches: 1, marked: 3, halfSuspended: 1, waiting: 2, changed: 2, notInAnki: 5, outside: { cards: 2, decks: ["Default"] }, strangers: 2 });
    for (const line of syncSentences(all)) expect(line.text.length, line.text).toBeLessThanOrEqual(90);
  });
});

describe("what the export dialog says", () => {
  const synced = { root: "Arabic", syncedAt: "2026-12-16T17:33:07.393Z", subdecks: [] };
  const MOVE = "An import never moves an Anki card. To move Anki cards into a subdeck, select them in Anki's browser and use Change Deck.";

  it("says where the new Anki cards go, with the deck named as an Anki deck, and which Anki cards stay", () => {
    const lines = exportSentences(synced, "Arabic::Lec 3", 12, 4);
    expect(lines.slice(0, 2)).toEqual([
      { text: "8 words are new to Anki and go to the Anki deck “Arabic::Lec 3”." },
      { text: "4 words are already in Anki and stay where they are.", tip: MOVE },
    ]);
    expect(lines[2].text).toMatch(/^Last synced /);
    expect(lines).toHaveLength(3);
    expect(exportSentences(synced, "arabic", 4, 4)[0].tip).toBeUndefined();
    expect(exportSentences(synced, "Arabic::Lec 3", 4, 0).some((line) => line.tip)).toBe(false);
    expect(exportSentences(synced, "Arabic", 1, 0)[0].text).toBe("1 word is new to Anki and goes to the Anki deck “Arabic”.");
    expect(exportSentences(synced, "Arabic", 1, 1)[0].text).toBe("1 word is already in Anki and stays where it is.");
    expect(texts(exportSentences(synced, "Arabic", 3, 3).slice(0, -1))).toEqual(["3 words are already in Anki and stay where they are."]);
  });

  it("says before the first sync that nothing is known of Anki, and keeps the consequences behind the sentence", () => {
    expect(exportSentences({ ...synced, syncedAt: null }, "Arabic", 12, 0)).toEqual([
      {
        text: "Not synced with Anki yet, so every word goes to the Anki deck “Arabic”.",
        tip: "Anki keeps an Anki card it already has where it is, and an empty deck may appear.",
      },
    ]);
  });

  it("explains the subdeck field inside the deck, whether or not the deck is known yet", () => {
    expect(subdeckTip("Arabic")).toBe("Inside the Anki deck “Arabic”. Leave it blank to use that deck itself; write :: for a deeper level.");
    expect(subdeckTip(null)).toBe("Inside the Anki deck. Leave it blank to use that deck itself; write :: for a deeper level.");
  });
});

describe("what the word screen says of a word's place in Anki", () => {
  const absent = { synced: true, present: false, suspended: false };
  const present = { ...absent, present: true };

  it("says before a sync that nothing is known, and after one that the word is not in Anki and what to do, and says nothing of a word Anki has", () => {
    expect(ankiStatus({ ...absent, synced: false }, true)).toBe("Not synced yet. Choose Sync with Anki in the menu.");
    expect(ankiStatus(absent, true)).toBe("Not in Anki. Export it to add it.");
    expect(ankiStatus(absent, false)).toBe("Not in Anki. Approve it to export it.");
    expect(ankiStatus({ ...absent, suspended: true }, true)).toBe("Not in Anki. Unsuspend it to export it.");
    expect(ankiStatus({ ...absent, suspended: true }, false)).toBe("Not in Anki. Approve and unsuspend it to export it.");
    expect(ankiStatus(present, true)).toBeNull();
  });
});
