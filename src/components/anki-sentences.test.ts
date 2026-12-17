import { describe, expect, it } from "vitest";
import type { SyncSummary } from "@/lib/anki/sync";
import { ankiStatus, exportSentences, subdeckHint, syncSentences } from "./anki-sentences";

const summary = (over: Partial<SyncSummary> = {}): SyncSummary => ({
  root: "Arabic", syncedAt: "2026-12-16T17:33:07.393Z", notes: 447, cards: 749, flags: [], suspended: 0, halfSuspended: 0, leeches: 0, marked: 0, waiting: 0,
  changed: 0, notInAnki: 0, outside: { cards: 0, decks: [] }, strangers: 0, ...over,
});
const PAIR = "each word has a Recognition card, and the commonest also a Production card.";

describe("what the sync dialog says", () => {
  it("counts words and Anki cards apart, and says why Anki has more cards than words", () => {
    expect(syncSentences(summary())).toEqual([`447 words are in Anki, as 749 Anki cards: ${PAIR}`]);
    expect(syncSentences(summary({ notes: 1, cards: 1 }))).toEqual([`1 word is in Anki, as 1 Anki card: ${PAIR}`]);
  });

  it("says what is counted: Anki cards for flags, words for suspension and for the leech and marked tags", () => {
    const flags = [{ number: 7, colour: "purple", label: "Hint missing", cards: 8 }, { number: 6, colour: "turquoise", label: "Turquoise", cards: 1 }];
    expect(syncSentences(summary({ flags, suspended: 2, leeches: 1, marked: 3 })).slice(1)).toEqual([
      "Flagged Anki cards: 8 Hint missing, 1 turquoise (free).",
      "2 words suspended, 1 word with the leech tag, 3 words with the marked tag.",
    ]);
    expect(syncSentences(summary({ suspended: 1, marked: 1 })).slice(1)).toEqual(["1 word suspended, 1 word with the marked tag."]);
    expect(syncSentences(summary({ halfSuspended: 2 })).slice(1)).toEqual(["2 words have only some of their Anki cards suspended."]);
    expect(syncSentences(summary({ halfSuspended: 1 })).slice(1)).toEqual(["1 word has only some of its Anki cards suspended."]);
    expect(syncSentences(summary({ waiting: 1 })).slice(1)).toEqual(["1 word has a change waiting for Anki, which the add-on applies."]);
    expect(syncSentences(summary({ waiting: 3 })).slice(1)).toEqual(["3 words have a change waiting for Anki, which the add-on applies."]);
  });

  it("never says here: a change is a change in Mufradat, and the deck is named with the word Anki deck", () => {
    expect(syncSentences(summary({ changed: 4, notInAnki: 139, outside: { cards: 2, decks: ["Default", "Spanish"] }, strangers: 2 })).slice(1)).toEqual([
      "4 words changed in Mufradat since Anki had them: export again to update.",
      "139 approved words are not in Anki yet.",
      "2 Anki cards of your words are outside the Anki deck “Arabic”, in Default, Spanish.",
      "2 Anki notes in the Anki deck “Arabic” are not words in Mufradat.",
    ]);
    expect(syncSentences(summary({ changed: 1, notInAnki: 1, outside: { cards: 1, decks: ["Default"] }, strangers: 1 })).slice(1)).toEqual([
      "1 word changed in Mufradat since Anki had it: export again to update.",
      "1 approved word is not in Anki yet.",
      "1 Anki card of your words is outside the Anki deck “Arabic”, in Default.",
      "1 Anki note in the Anki deck “Arabic” is not a word in Mufradat.",
    ]);
    for (const line of syncSentences(summary({ changed: 4, notInAnki: 1, outside: { cards: 1, decks: ["Default"] }, strangers: 1 }))) expect(line).not.toMatch(/\bhere\b/);
  });
});

describe("what the export dialog says", () => {
  const synced = { root: "Arabic", syncedAt: "2026-12-16T17:33:07.393Z", subdecks: [] };

  it("says where the new cards go, with the deck named as an Anki deck, and which cards stay", () => {
    const lines = exportSentences(synced, "Arabic::Lec 3", 12, 4);
    expect(lines.slice(0, 3)).toEqual([
      "8 words are new to Anki and go to the Anki deck “Arabic::Lec 3”.",
      "4 words are already in Anki and stay where they are.",
      "An import never moves an Anki card. To move Anki cards into a subdeck, select them in Anki's browser and use Change Deck.",
    ]);
    expect(lines[3]).toMatch(/^Last synced /);
    expect(exportSentences(synced, "arabic", 4, 4).join(" ")).not.toContain("Change Deck");
    expect(exportSentences(synced, "Arabic::Lec 3", 4, 0).join(" ")).not.toContain("Change Deck");
    expect(exportSentences(synced, "Arabic", 1, 0)[0]).toBe("1 word is new to Anki and goes to the Anki deck “Arabic”.");
    expect(exportSentences(synced, "Arabic", 1, 1)[0]).toBe("1 word is already in Anki and stays where it is.");
    expect(exportSentences(synced, "Arabic", 3, 3).slice(0, -1)).toEqual(["3 words are already in Anki and stay where they are."]);
  });

  it("says before the first sync that nothing is known of Anki", () => {
    expect(exportSentences({ ...synced, syncedAt: null }, "Arabic", 12, 0)).toEqual([
      "Mufradat has not synced with Anki yet, so every word goes to the Anki deck “Arabic”. Anki keeps an Anki card it already has where it is, and an empty deck may appear.",
    ]);
  });

  it("explains the subdeck field inside the deck, whether or not the deck is known yet", () => {
    expect(subdeckHint("Arabic")).toBe("Inside the Anki deck “Arabic”. Leave it blank to use that deck itself; write :: for a deeper level.");
    expect(subdeckHint(null)).toBe("Inside the Anki deck. Leave it blank to use that deck itself; write :: for a deeper level.");
  });
});

describe("what the card page says of a word's place in Anki", () => {
  const inDeck = { inDeck: true as const, modified: 0, leech: false, marked: false, cards: [] };

  it("says before a sync that nothing is known, and then where the word is when it is not in the synced deck", () => {
    expect(ankiStatus(null, true, false)).toBe("Not synced yet. Choose Sync with Anki in the menu.");
    expect(ankiStatus({ inDeck: false, elsewhere: ["Default", "Spanish"] }, true, false)).toBe("In Anki, but outside the Anki deck that Mufradat syncs, in Default, Spanish.");
    expect(ankiStatus({ inDeck: false, elsewhere: [] }, true, false)).toBe("Not in Anki. Export it to add it.");
    expect(ankiStatus({ inDeck: false, elsewhere: [] }, false, false)).toBe("Not in Anki. It is exported once it is approved.");
    expect(ankiStatus({ inDeck: false, elsewhere: [] }, true, true)).toBe("Not in Anki. It is exported once it is no longer suspended.");
    expect(ankiStatus({ inDeck: false, elsewhere: [] }, false, true)).toBe("Not in Anki. It is exported once it is approved and no longer suspended.");
    expect(ankiStatus(inDeck, true, false)).toBeNull();
  });
});
