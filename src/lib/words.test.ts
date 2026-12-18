import { afterEach, describe, expect, it, vi } from "vitest";
import { approvedIds, approvedInAnki, continueFrom, continueTarget, defaultOrder, wordPath, neighbour, nextWordPath, openWord, rowHref, view, wordRows } from "./words";
import { openStore, type Store } from "./store";
import type { WordRow } from "./types";

const mp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);

function finish(s: Store, id: string) {
  const { headword } = s.getWord(id)!;
  s.updateWord(id, { example: `هٰذَا [${headword}] جَيِّدٌ`, exampleEn: "This is good." });
  s.setAudio(id, "word", mp3);
  s.setAudio(id, "example", mp3);
}

const blank: WordRow = {
  id: null, rank: null, headword: "", english: "", pos: "noun", gender: "", root: "", verbForm: "", status: "not-started", edited: null, tags: [], anki: null,
};

const row = (rank: number | null, status: WordRow["status"], edited: string | null, headword = String(rank)): WordRow => ({
  ...blank, id: edited ? `card-${headword}` : null, rank, headword, status, edited,
});

afterEach(() => vi.useRealTimers());

describe("the list of words", () => {
  it("has all 5000 frequency words in rank order, each one still to do without a card", () => {
    const rows = wordRows(openStore(":memory:"));
    expect(rows).toHaveLength(5000);
    expect(rows[0]).toEqual({ ...blank, rank: 1, headword: "فِي", english: "in, within", pos: "prep" });
    expect(rows.map((w) => w.rank)).toEqual(rows.map((_, i) => i + 1));
  });

  it("shows what you wrote on a card instead of the Wiktionary text", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    s.updateWord(id, { english: "in (a place)" });
    expect(wordRows(s)[0]).toMatchObject({ id, english: "in (a place)" });
    expect(wordRows(s)[1].english).toBe("having partitive effect: of, some of, parts of, one of");
  });

  it("calls a card progress while it lacks something, ready once it lacks nothing, and approved once approved", () => {
    const s = openStore(":memory:");
    openWord(s, { rank: 1 });
    finish(s, openWord(s, { rank: 2 })!);
    const approved = openWord(s, { rank: 3 })!;
    finish(s, approved);
    expect(s.approve(approved).ok).toBe(true);
    expect(wordRows(s).slice(0, 4).map((w) => w.status)).toEqual(["in-progress", "ready", "approved", "not-started"]);
  });

  it("takes a card that lost its approval back to ready or progress", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    finish(s, id);
    s.approve(id);
    s.updateWord(id, { hintEn: "a hint" });
    expect(wordRows(s)[0].status).toBe("ready");
    s.updateWord(id, { example: "" });
    expect(wordRows(s)[0].status).toBe("in-progress");
  });

  it("lists the cards you made yourself after the frequency words, without a rank", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    const rows = wordRows(s);
    expect(rows).toHaveLength(5001);
    expect(rows[5000]).toMatchObject({ id, rank: null, headword: "عَلَى", status: "in-progress" });
  });
});

describe("a word whose card was deleted", () => {
  it("is not started again, as if its card had never been made", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    finish(s, id);
    expect(wordRows(s)[0].status).toBe("ready");
    s.deleteWord(id);
    expect(wordRows(s)[0]).toEqual({ ...blank, rank: 1, headword: "فِي", english: "in, within", pos: "prep" });
    expect(continueTarget(s)).toMatchObject({ id: null, rank: 1 });
  });

  it("leaves your list when it was added from outside the frequency list", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    expect(wordRows(s)).toHaveLength(5001);
    s.deleteWord(id);
    expect(wordRows(s)).toHaveLength(5000);
    expect(view(s, "على rank:none", new Date()).rows.some((r) => r.english === "to climb" && r.id === null)).toBe(true);
  });
});

describe("what a row says about a word", () => {
  it("tells a frequency word that has no card by the part of speech its card will have, root and verb form, and says it still lacks everything", () => {
    const rows = wordRows(openStore(":memory:"));
    expect(rows[5]).toEqual({ ...blank, rank: 6, headword: "كَانَ", english: "to be", pos: "verb", verbForm: "I" });
    expect(rows[67]).toMatchObject({ pos: "noun", gender: "m", root: "ء ح د" });
  });

  it("tells a card by what it has and what it lacks", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 6 })!;
    s.setAudio(id, "word", mp3);
    const card = { flag: 0, suspended: false, deck: null };
    expect(wordRows(s)[5]).toEqual({
      ...blank, id, rank: 6, headword: "كَانَ", english: "to be", pos: "verb", verbForm: "I", status: "in-progress", edited: s.getWord(id)!.editedAt,
      anki: {
        synced: false, present: false, cards: [{ ord: 0, ...card }, { ord: 1, ...card }], leech: false, marked: false,
        suspended: false, partlySuspended: false, edited: false, waiting: [],
      },
    });
  });
});

describe("the order of the list when nothing is asked for", () => {
  it("puts cards being worked on first, latest edit on top, then words not started by rank, then approved ones by rank", () => {
    const rows = [
      row(1, "approved", "2026-01-01T00:00:00Z"),
      row(2, "not-started", null),
      row(3, "in-progress", "2026-01-02T00:00:00Z"),
      row(4, "ready", "2026-01-03T00:00:00Z"),
      row(null, "approved", "2026-01-06T00:00:00Z", "added approved"),
      row(5, "not-started", null),
      row(6, "approved", "2026-01-05T00:00:00Z"),
      row(null, "in-progress", "2026-01-04T00:00:00Z", "added"),
    ];
    expect(defaultOrder(rows).map((r) => r.headword)).toEqual(["added", "4", "3", "2", "5", "1", "6", "added approved"]);
  });

  it("leaves the rows it was given as they were", () => {
    const rows = [row(2, "not-started", null), row(1, "in-progress", "2026-01-01T00:00:00Z")];
    defaultOrder(rows);
    expect(rows.map((r) => r.headword)).toEqual(["2", "1"]);
  });
});

describe("what Continue opens", () => {
  it("is the card being worked on that was edited last", () => {
    const rows = [row(1, "in-progress", "2026-01-01T00:00:00Z"), row(2, "ready", "2026-01-03T00:00:00Z"), row(3, "in-progress", "2026-01-02T00:00:00Z"), row(4, "not-started", null)];
    expect(continueFrom(rows)).toBe(rows[1]);
  });

  it("is the most frequent word not started when nothing is being worked on", () => {
    const rows = [row(1, "approved", "2026-01-09T00:00:00Z"), row(3, "not-started", null), row(2, "not-started", null)];
    expect(continueFrom(rows)).toBe(rows[2]);
  });

  it("is nothing when every word is approved", () => {
    expect(continueFrom([row(1, "approved", "2026-01-01T00:00:00Z")])).toBeNull();
  });

  it("starts with the first word in a fresh workspace", () => {
    expect(continueTarget(openStore(":memory:"))).toMatchObject({ id: null, rank: 1, headword: "فِي" });
  });

  it("follows the card you edited last, also one you made yourself", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = openStore(":memory:");
    vi.setSystemTime(new Date("2026-11-01T10:00:00Z"));
    const first = openWord(s, { rank: 1 })!;
    vi.setSystemTime(new Date("2026-11-01T10:01:00Z"));
    const added = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    expect(continueTarget(s)).toMatchObject({ id: added, rank: null });
    vi.setSystemTime(new Date("2026-11-01T10:02:00Z"));
    s.updateWord(first, { hintEn: "a hint" });
    expect(continueTarget(s)).toMatchObject({ id: first, rank: 1 });
  });

  it("moves on to the next word once the card is approved", () => {
    const s = openStore(":memory:");
    const first = openWord(s, { rank: 1 })!;
    finish(s, first);
    expect(s.approve(first).ok).toBe(true);
    expect(continueTarget(s)).toMatchObject({ id: null, rank: 2 });
  });

  it("leads to the card, creating the first word's card in a fresh workspace and finding it afterwards", () => {
    const s = openStore(":memory:");
    const path = nextWordPath(s);
    expect(path).toBe(`/words/${s.findWord("فِي", "prep")}`);
    expect(nextWordPath(s)).toBe(path);
  });
});

describe("opening a word", () => {
  it("creates the card the first time and finds it afterwards", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 3 })!;
    expect(s.getWord(id)).toMatchObject({ headword: "عَلَى", pos: "prep", rank: 3 });
    expect(openWord(s, { rank: 3 })).toBe(id);
    expect(s.allWords()).toHaveLength(1);
  });

  it("opens a Wiktionary entry that is not in the list as an unranked card", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    expect(s.getWord(id)).toMatchObject({ pos: "verb", rank: 0 });
  });

  it("opens the entry that was chosen when other entries share its letters and part of speech", () => {
    const s = openStore(":memory:");
    const chosen = [
      { headword: "إِن", pos: "conj" },
      { headword: "أَنْ", pos: "conj" },
      { headword: "آنَ", pos: "verb" },
    ];
    const ids = chosen.map((target) => openWord(s, target)!);
    expect(ids.map((id) => s.getWord(id)!.headword)).toEqual(chosen.map((target) => target.headword));
    expect(new Set(ids).size).toBe(chosen.length);
  });

  it("says so when there is no such word", () => {
    const s = openStore(":memory:");
    expect(openWord(s, { rank: 5001 })).toBeNull();
    expect(openWord(s, { headword: "zzz", pos: "noun" })).toBeNull();
    expect(openWord(s, { headword: "على", pos: "nonsense" })).toBeNull();
    expect(s.allWords()).toHaveLength(0);
  });
});

describe("the words a query asks for", () => {
  const now = new Date("2026-11-06T12:00:00Z");
  const lemmas = (text: string, s: Store = openStore(":memory:")) => view(s, text, now).rows.map((r) => r.headword);

  it("is every word in the default order for an empty query, and has no error", () => {
    const s = openStore(":memory:");
    openWord(s, { rank: 3 });
    const { rows, error } = view(s, "", now);
    expect(error).toBeNull();
    expect(rows).toHaveLength(5000);
    expect(rows[0]).toMatchObject({ rank: 3, status: "in-progress" });
    expect(rows[1]).toMatchObject({ rank: 1, status: "not-started" });
  });

  it("filters the frequency words and the cards alike", () => {
    const s = openStore(":memory:");
    finish(s, openWord(s, { rank: 1 })!);
    openWord(s, { rank: 2 });
    expect(lemmas("status:ready", s)).toEqual(["فِي"]);
    expect(view(s, "status:in-progress", now).rows.map((r) => r.rank)).toEqual([2]);
    expect(view(s, "status:not-started rank:1-4", now).rows.map((r) => r.rank)).toEqual([3, 4]);
    expect(view(s, "pos:prep rank:1-9", now).rows.map((r) => r.rank)).toEqual([1, 2, 3, 9]);
  });

  it("lists the words of a query in the order of the frequency list, whatever you worked on last", () => {
    const s = openStore(":memory:");
    openWord(s, { rank: 9 });
    expect(view(s, "", now).rows[0]).toMatchObject({ rank: 9 });
    expect(view(s, "pos:prep rank:1-11", now).rows.map((r) => r.rank)).toEqual([1, 2, 3, 9]);
    expect(view(s, "status:in-progress", now).rows.map((r) => r.rank)).toEqual([9]);
  });

  it("reports the problem with the query and shows no rows", () => {
    expect(view(openStore(":memory:"), "pos:animal", now)).toEqual({
      rows: [],
      sort: null,
      error: 'pos: expects noun, verb, adj, adv, prep, conj, particle, pron, num, intj, phrase or det, not "animal".',
    });
  });

  it("hands on the sort it read from the query", () => {
    const s = openStore(":memory:");
    expect(view(s, "sort:-rank", now).sort).toEqual({ key: "rank", descending: true });
    expect(view(s, "pos:noun", now).sort).toBeNull();
    expect(view(s, "pos:animal", now).sort).toBeNull();
  });

  it.each(["على", "re:^على$"])("finds a word in Wiktionary that is not in the list for %s, once", (query) => {
    const found = view(openStore(":memory:"), query, now).rows.filter((r) => r.headword === "عَلَى");
    expect(found).toEqual([
      { ...blank, rank: 3, headword: "عَلَى", english: "on, over", pos: "prep" },
      { ...blank, headword: "عَلَى", english: "to climb", pos: "verb", verbForm: "I" },
    ]);
  });

  it.each(["status:not-started pos:verb", "root:re:.*", "tag:re:.*"])("does not look in Wiktionary for %s, which has no text", (query) => {
    expect(view(openStore(":memory:"), query, now).rows.every((r) => r.rank !== null)).toBe(true);
  });

  it("shows the card instead of the Wiktionary entry once it was opened", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    const found = view(s, "على", now).rows.filter((r) => r.headword === "عَلَى");
    expect(found).toHaveLength(2);
    expect(found.find((r) => r.rank === null)).toMatchObject({ id, pos: "verb", status: "in-progress" });
  });

  it("finds every entry whose letters match, each as its own row", () => {
    expect(lemmas("إِن")).toEqual(expect.arrayContaining(["إِن", "أَنَّ", "أَنْ", "إِنَّ", "آن"]));
  });

  it("evaluates the filters on Wiktionary entries as words not started", () => {
    const s = openStore(":memory:");
    expect(view(s, "على status:approved", now).rows).toEqual([]);
    const verbs = view(s, "على verbform:I rank:none", now).rows;
    expect(verbs.map((r) => r.english)).toContain("to climb");
    expect(verbs.every((r) => r.verbForm === "I" && r.rank === null && r.status === "not-started")).toBe(true);
  });
});

describe("a suspended word", () => {
  const now = new Date("2026-11-06T12:00:00Z");

  it("stays in the list and in every search, marked suspended and last in the default list, and status:suspended finds it", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    s.suspend(id);
    expect(wordRows(s).find((r) => r.rank === 1)).toMatchObject({ id, status: "suspended" });
    const listed = view(s, "", now).rows;
    expect(listed.at(-1)).toMatchObject({ id, status: "suspended" });
    expect(listed.filter((r) => r.status === "suspended").length).toBe(1);
    expect(view(s, "\u0641\u0650\u064a", now).rows[0]).toMatchObject({ id, status: "suspended" });
    expect(view(s, "status:in-progress,ready,approved", now).rows).toEqual([]);
    expect(view(s, "status:suspended", now).rows.map((r) => r.id)).toEqual([id]);
    expect(view(s, "-status:suspended rank:1", now).rows).toEqual([]);
  });

  it("is found as suspended, and status:suspended combines with other terms", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    s.suspend(id);
    const found = view(s, "status:suspended", now).rows;
    expect(found[0]).toMatchObject({ id, status: "suspended" });
    expect(view(s, "status:suspended pos:verb", now).rows).toEqual([]);
    expect(view(s, "status:suspended pos:prep", now).rows.map((r) => r.id)).toEqual([id]);
  });

  it("is one row for a card you added yourself, and its Wiktionary entry does not return beside it", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "\u0639\u064e\u0644\u064e\u0649", pos: "verb" })!;
    s.suspend(id);
    const rows = view(s, "\u0639\u0644\u0649", now).rows.filter((r) => r.pos === "verb" && r.headword === "\u0639\u064e\u0644\u064e\u0649");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, status: "suspended" });
  });

  it("is not what Continue opens", () => {
    const s = openStore(":memory:");
    s.suspend(openWord(s, { rank: 1 })!);
    const next = openWord(s, { rank: 2 })!;
    expect(continueTarget(s)).toMatchObject({ id: next });
  });

  it("is found by what Anki shows of it, since a leech is suspended by definition", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    s.replaceAnkiSync("Arabic MSA Core", [0, 1].map((ord) => ({ guid: id, ord, flag: 7, suspended: true, deck: "Arabic MSA Core", modified: 0, leech: true, marked: false })));
    expect(view(s, "anki:leech flag:purple", now).rows.map((r) => [r.id, r.status])).toEqual([[id, "suspended"]]);
  });

  it("is back to the status it had once it is unsuspended", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 1 })!;
    s.suspend(id);
    s.unsuspend(id);
    expect(view(s, "", now).rows[0]).toMatchObject({ id, status: "in-progress" });
    expect(view(s, "status:suspended", now).rows).toEqual([]);
  });
});

describe("finding words by tag", () => {
  const tagged = () => {
    const s = openStore(":memory:");
    const tag = (rank: number, tags: string[]) => s.setTags(openWord(s, { rank })!, tags);
    tag(1, ["lesson_1"]);
    tag(2, ["grammar", "lesson_2"]);
    tag(3, ["lesson_10"]);
    tag(4, []);
    return s;
  };
  const ranks = (s: Store, text: string) => view(s, text).rows.map((r) => r.rank);

  it("finds cards by tag, a whole tag at a time", () => {
    expect(ranks(tagged(), "tag:lesson_1")).toEqual([1]);
  });

  it("ignores case and takes a comma as or", () => {
    expect(ranks(tagged(), "tag:LESSON_1,grammar")).toEqual([1, 2]);
  });

  it("finds the cards without a tag with -tag:", () => {
    const s = tagged();
    expect(ranks(s, "-tag:lesson_1,lesson_2,lesson_10,grammar status:in-progress")).toEqual([4]);
  });

  it("takes every character as typed, * and . included", () => {
    const s = openStore(":memory:");
    s.setTags(openWord(s, { rank: 1 })!, ["abc", "a*c"]);
    expect(ranks(s, "tag:a.c")).toEqual([]);
    expect(ranks(s, "tag:a*c")).toEqual([1]);
  });
});

describe("where a row leads", () => {
  it("opens the card of a word that has one", () => {
    expect(rowHref({ ...blank, id: "abc", rank: 7 })).toBe("/words/abc");
  });

  it("opens a frequency word by its rank, creating the card", () => {
    expect(rowHref({ ...blank, rank: 7 })).toBe("/open?rank=7");
  });

  it("opens a Wiktionary entry by its headword and part of speech, written so that they read back unchanged", () => {
    const href = rowHref({ ...blank, headword: "عَلَى", pos: "verb" });
    const url = new URL(href, "http://localhost");
    expect(url.pathname).toBe("/open");
    expect(url.searchParams.get("headword")).toBe("عَلَى");
    expect(url.searchParams.get("pos")).toBe("verb");
  });
});

describe("where a row leads when the list came from a query", () => {
  it("puts the query on the address of a card, so that the card knows the list it was opened from", () => {
    expect(wordPath("abc")).toBe("/words/abc");
    expect(wordPath("abc", "")).toBe("/words/abc");
    expect(wordPath("abc", "pos:noun")).toBe("/words/abc?q=pos%3Anoun");
    expect(rowHref({ ...blank, id: "abc" }, "pos:noun")).toBe("/words/abc?q=pos%3Anoun");
  });

  it("hands the query on through the page that creates the card", () => {
    const query = '"to write" sort:-rank';
    const byRank = new URL(rowHref({ ...blank, rank: 7 }, query), "http://localhost");
    expect([byRank.pathname, byRank.searchParams.get("rank"), byRank.searchParams.get("q")]).toEqual(["/open", "7", query]);
    const byLemma = new URL(rowHref({ ...blank, headword: "عَلَى", pos: "verb" }, query), "http://localhost");
    expect([byLemma.searchParams.get("headword"), byLemma.searchParams.get("pos"), byLemma.searchParams.get("q")]).toEqual(["عَلَى", "verb", query]);
  });
});

describe("the word an arrow leads to", () => {
  const now = new Date("2026-11-06T12:00:00Z");

  it("is the next or the previous word of the frequency list when the card came from no query", () => {
    const s = openStore(":memory:");
    const [a, b, c] = [3, 4, 5].map((rank) => openWord(s, { rank })!);
    expect(neighbour(s, b, "", "next", now)).toMatchObject({ id: c, rank: 5 });
    expect(neighbour(s, b, "", "previous", now)).toMatchObject({ id: a, rank: 3 });
  });

  it("is a word without a card when its neighbour has none", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 10 })!;
    expect(neighbour(s, id, "", "next", now)).toMatchObject({ id: null, rank: 11 });
    expect(neighbour(s, id, "", "previous", now)).toMatchObject({ id: null, rank: 9 });
  });

  it("is nothing past the ends of the list", () => {
    const s = openStore(":memory:");
    const [first, last] = [1, 5000].map((rank) => openWord(s, { rank })!);
    expect(neighbour(s, first, "", "previous", now)).toBeNull();
    expect(neighbour(s, last, "", "next", now)).toBeNull();
  });

  it("is nothing for a card made outside the list when there is no query", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { headword: "عَلَى", pos: "verb" })!;
    expect(neighbour(s, id, "", "next", now)).toBeNull();
    expect(neighbour(s, id, "", "previous", now)).toBeNull();
  });

  it("follows the list of the query the card was opened from", () => {
    const s = openStore(":memory:");
    const [a, b, c] = [1, 2, 3].map((rank) => openWord(s, { rank })!);
    expect(neighbour(s, b, "pos:prep rank:1-11", "next", now)).toMatchObject({ id: c, rank: 3 });
    expect(neighbour(s, b, "pos:prep rank:1-11", "previous", now)).toMatchObject({ id: a, rank: 1 });
  });

  it("keeps moving forward through a list when every step creates a card", () => {
    const s = openStore(":memory:");
    const query = "pos:noun rank:1-59";
    let at = openWord(s, { rank: 36 })!;
    const seen = [36];
    for (let step = 0; step < 5; step++) {
      const next = neighbour(s, at, query, "next", now)!;
      seen.push(next.rank!);
      at = next.id ?? openWord(s, { rank: next.rank! })!;
    }
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("goes to the top of the list when the card no longer belongs to it, and has nothing before it", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = openStore(":memory:");
    vi.setSystemTime(new Date("2026-11-01T10:00:00Z"));
    openWord(s, { rank: 1 });
    vi.setSystemTime(new Date("2026-11-01T10:01:00Z"));
    const second = openWord(s, { rank: 2 })!;
    vi.setSystemTime(new Date("2026-11-01T10:02:00Z"));
    const done = openWord(s, { rank: 3 })!;
    finish(s, done);
    const query = "status:in-progress sort:-edited";
    expect(neighbour(s, done, query, "next", now)).toMatchObject({ id: second });
    expect(neighbour(s, done, query, "previous", now)).toBeNull();
  });

  it("is nothing for a query it cannot read", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 3 })!;
    expect(neighbour(s, id, "pos:animal", "next", now)).toBeNull();
  });

  it("resumes at the place of a word that has just been opened from a list of the words not started", () => {
    const s = openStore(":memory:");
    const id = openWord(s, { rank: 5 })!;
    expect(neighbour(s, id, "status:not-started", "next", now)).toMatchObject({ rank: 6 });
    expect(neighbour(s, id, "status:not-started", "previous", now)).toMatchObject({ rank: 4 });
  });

  it("keeps a Wiktionary entry in its place in the list once it was opened, so that its neighbours stay its neighbours", () => {
    const s = openStore(":memory:");
    const query = "على rank:none";
    const lemmas = () => view(s, query, now).rows.map((r) => r.headword);
    const before = lemmas();
    expect(before.length).toBeGreaterThan(3);
    const third = view(s, query, now).rows[2];
    const id = openWord(s, { headword: third.headword, pos: third.pos })!;
    expect(lemmas()).toEqual(before);
    expect(neighbour(s, id, query, "previous", now)).toMatchObject({ headword: before[1] });
    expect(neighbour(s, id, query, "next", now)).toMatchObject({ headword: before[3] });
  });
});

describe("the list after a sync with Anki", () => {
  const seen = (guid: string, over: Partial<{ flag: number; modified: number; leech: boolean }> = {}) =>
    ({ guid, ord: 0, flag: 0, suspended: false, deck: "Arabic MSA Core", modified: 0, leech: false, marked: false, ...over });
  const found = (s: Store, text: string) => view(s, text).rows.map((r) => r.id);

  it("finds cards by what Anki shows, and calls a card changed when its export is newer than Anki's note", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T10:00:00Z"));
    const s = openStore(":memory:");
    const [flagged, older, absent] = [1, 2, 3].map((rank) => s.createWord({ headword: String(rank), english: "x", pos: "noun", rank }).id);
    const same = Date.parse("2026-11-10T10:00:00Z") / 1000;
    s.replaceAnkiSync("Arabic MSA Core", [seen(flagged, { flag: 7, modified: same }), seen(older, { modified: same - 60, leech: true })]);
    expect(found(s, "flag:purple")).toEqual([flagged]);
    expect(found(s, "anki:leech")).toEqual([older]);
    expect(found(s, "anki:edited")).toEqual([older]);
    expect(found(s, "anki:missing")).toEqual([absent]);
    vi.setSystemTime(new Date("2026-11-11T10:00:00Z"));
    s.setTags(flagged, ["lesson_1"]);
    expect(found(s, "anki:edited")).toEqual([flagged, older]);
  });

  it("shows nothing of Anki before a sync, on a card or on a word without one", () => {
    const s = openStore(":memory:");
    s.createWord({ headword: "1", english: "x", pos: "noun", rank: 1 });
    expect(wordRows(s).filter((r) => r.anki !== null).every((r) => !r.anki!.synced)).toBe(true);
    expect(wordRows(s).filter((r) => r.anki === null).length).toBeGreaterThan(0);
    expect(found(s, "anki:missing")).toEqual([]);
  });
});

describe("the list once the words have been changed in Mufradat for Anki", () => {
  const seen = (guid: string, ord: number, over: Partial<{ flag: number; suspended: boolean; leech: boolean }> = {}) =>
    ({ guid, ord, flag: 0, suspended: false, deck: "Arabic MSA Core", modified: 0, leech: false, marked: false, ...over });
  const found = (s: Store, text: string) => view(s, text).rows.map((r) => r.id);

  it("finds a card by what it will have in Anki, not by what Anki showed, and says what is still waiting", () => {
    const s = openStore(":memory:");
    const [a, b, c] = [1, 2, 3].map((rank) => s.createWord({ headword: String(rank), english: "x", pos: "noun", rank }).id);
    s.replaceAnkiSync("Arabic MSA Core", [seen(a, 0, { flag: 7 }), seen(a, 1), seen(b, 0, { suspended: true }), seen(b, 1, { suspended: true }), seen(c, 0, { leech: true }), seen(c, 1, { leech: true })]);
    expect([found(s, "flag:purple"), found(s, "status:suspended"), found(s, "anki:leech"), found(s, "anki:waiting")]).toEqual([[a], [b], [c], []]);
    s.requestAnkiChange(a, 0, "flag", 2);
    s.requestAnkiChange(a, 1, "flag", 1);
    s.requestAnkiChange(b, 0, "suspended", 0);
    s.requestAnkiChange(c, -1, "leech", 0);
    expect(found(s, "flag:purple")).toEqual([]);
    expect(found(s, "flag:arabic")).toEqual([a]);
    expect(found(s, "flag:audio")).toEqual([a]);
    expect(found(s, "status:suspended")).toEqual([]);
    expect(found(s, "anki:leech")).toEqual([]);
    expect(found(s, "anki:waiting")).toEqual([a, b, c]);
    s.markAnkiApplied(s.pendingAnkiChanges().map((p) => p.id));
    expect(found(s, "anki:waiting")).toEqual([]);
    expect(found(s, "flag:arabic")).toEqual([a]);
    expect(found(s, "anki:leech")).toEqual([]);
  });

  it("finds a card that has an edit but is not in Anki yet only as pending", () => {
    const s = openStore(":memory:");
    const a = s.createWord({ headword: "1", english: "x", pos: "noun", rank: 1 }).id;
    s.requestAnkiChange(a, 0, "flag", 7);
    expect([found(s, "anki:waiting"), found(s, "flag:purple"), found(s, "anki:missing")]).toEqual([[a], [], []]);
    s.replaceAnkiSync("Arabic MSA Core", []);
    expect([found(s, "anki:waiting"), found(s, "flag:purple"), found(s, "anki:missing")]).toEqual([[a], [], [a]]);
  });
});

describe("the approved cards Anki already has", () => {
  const seen = (guid: string) => ({ guid, ord: 0, flag: 0, suspended: false, deck: "Arabic MSA Core", modified: 0, leech: false, marked: false });

  it("are counted from the last sync, among the approved cards of a search, and are none before the first sync", () => {
    const s = openStore(":memory:");
    const approve = (rank: number) => {
      const id = s.createWord({ headword: ["", "جَ", "دَ", "هَ"][rank], english: "x", pos: "noun", rank }).id;
      finish(s, id);
      expect(s.approve(id).ok).toBe(true);
      return id;
    };
    const [inDeck, elsewhere, absent] = [approve(1), approve(2), approve(3)];
    const draft = s.createWord({ headword: "وَ", english: "x", pos: "noun", rank: 4 }).id;
    const counted = () => {
      const { rows } = view(s, "");
      return [approvedIds(rows).length, approvedInAnki(rows)];
    };
    expect(counted()).toEqual([3, 0]);
    s.replaceAnkiSync("Arabic MSA Core", [seen(inDeck), { ...seen(elsewhere), deck: "Other" }, seen(draft)]);
    expect(counted()).toEqual([3, 2]);
    expect(absent).toBeTruthy();
    const { rows } = view(s, "rank:3");
    expect([approvedIds(rows).length, approvedInAnki(rows)]).toEqual([1, 0]);
  });
});
