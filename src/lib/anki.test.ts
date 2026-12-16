import Database from "better-sqlite3";
import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApkg } from "./anki";
import { audioKey, audioPath } from "./audio";
import { openStore, type Store } from "./store";
import { unzip } from "./testing/deck";
import type { Note } from "./types";

const FIELDS = [
  "Arabic", "English", "Hint", "HintArabic", "Forms", "Example", "ExampleEnglish", "WordAudio", "FormsAudio",
  "ExampleAudio", "Pos", "Details", "Production", "Check", "Rank", "NoteID",
];
const clip = (n: number) => Buffer.from([0xff, 0xfb, 0x90, 0x00, n, n, n, n]);

function collection(apkg: Buffer) {
  const files = unzip(apkg);
  const db = new Database(files.get("collection.anki2")!);
  const notes = db.prepare("SELECT * FROM notes ORDER BY id").all() as { flds: string; tags: string; guid: string; mod: number }[];
  const cards = db.prepare("SELECT c.ord, c.due, n.guid FROM cards c JOIN notes n ON n.id = c.nid ORDER BY n.guid, c.ord").all() as
    { ord: number; due: number; guid: string }[];
  const col = db.prepare("SELECT models, decks FROM col").get() as { models: string; decks: string };
  const model = Object.values(JSON.parse(col.models))[0] as { name: string; flds: { name: string }[]; tmpls: { name: string; qfmt: string; afmt: string }[]; css: string };
  const decks = Object.values(JSON.parse(col.decks)) as { name: string; id: number }[];
  const media = JSON.parse(files.get("media")!.toString()) as Record<string, string>;
  return { files, notes, cards, model, decks, media, fieldsOf: (i: number) => Object.fromEntries(notes[i].flds.split("\x1f").map((v, j) => [FIELDS[j], v])) };
}

const options = { deckName: "Arabic MSA Core", deckId: 1_700_000_000_123, modelId: 1_700_000_000_456 };

function approvedStore() {
  const s = openStore(":memory:");
  const n = s.createNote({
    lemma: "كِتَاب", english: "book & more", pos: "noun", gender: "m", root: "ك ت ب", rank: 120,
    forms: [{ label: "pl.", arabic: "كُتُب" }, { label: "dual", arabic: "كِتَابَانِ" }],
  });
  s.updateNote(n.id, { hint: "not كتابة", hintAr: "ليس قِراءة", example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a <nice> book" });
  s.setAudio(n.id, "word", clip(1), "tts");
  s.setAudio(n.id, n.forms[0].id, clip(2), "tts");
  s.setAudio(n.id, n.forms[1].id, clip(3), "user");
  s.setAudio(n.id, "example", clip(4), "tts");
  s.approve(n.id);
  return { s, id: n.id };
}
const read = (s: Store) => (key: string) => fs.readFileSync(audioPath(s.root, key));

describe("exporting approved cards", () => {
  it("fills every field of the Arabic MSA Word note type", () => {
    const { s, id } = approvedStore();
    const apkg = buildApkg([s.getNote(id)!], read(s), options);
    const c = collection(apkg);
    expect(c.model.name).toBe("Arabic MSA Word");
    expect(c.model.flds.map((f) => f.name)).toEqual(FIELDS);
    const f = c.fieldsOf(0);
    const k = (n: number) => audioKey(clip(n));
    expect(f).toEqual({
      Arabic: "كِتَاب",
      English: "book &amp; more",
      Hint: 'not <span class="ar" lang="ar" dir="rtl">كتابة</span>',
      HintArabic: '<span class="ar" lang="ar" dir="rtl">ليس قِراءة</span>',
      Forms:
        '<span class="form"><span class="lbl">pl.</span><span class="ar" lang="ar" dir="rtl">كُتُب</span></span> ' +
        '<span class="form"><span class="lbl">dual</span><span class="ar" lang="ar" dir="rtl">كِتَابَانِ</span></span>',
      Example: "هٰذَا <b>كِتَابٌ</b> جَمِيلٌ",
      ExampleEnglish: "this is a &lt;nice&gt; book",
      WordAudio: `[sound:${k(1)}.mp3]`,
      FormsAudio: `[sound:${k(2)}.mp3][sound:${k(3)}.mp3]`,
      ExampleAudio: `[sound:${k(4)}.mp3]`,
      Pos: "noun",
      Details: 'masc. · root <span class="ar" lang="ar" dir="rtl">ك ت ب</span>',
      Production: "y",
      Check: "",
      Rank: "120",
      NoteID: id,
    });
  });

  it("writes a card's tags after its pos and rank tags, without repeating a tag the deck already has", () => {
    const { s, id } = approvedStore();
    s.setTags(id, ["lesson_1", "pos::noun", "grammar"]);
    expect(collection(buildApkg([s.getNote(id)!], read(s), options)).notes[0].tags).toBe(" pos::noun rank::0001-0500 grammar lesson_1 ");
  });

  describe("the modification time Anki compares on a re-import", () => {
    afterEach(() => vi.useRealTimers());

    it("is the later of the last edit of the card and the last change of its tags", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const { s, id } = approvedStore();
      const modOf = () => collection(buildApkg([s.getNote(id)!], read(s), options)).notes[0].mod;
      expect(modOf()).toBe(Date.parse("2026-11-01T10:00:00.000Z") / 1000);
      vi.setSystemTime(new Date("2026-11-05T10:00:00.999Z"));
      s.setTags(id, ["lesson_1"]);
      expect(modOf()).toBe(Date.parse("2026-11-05T10:00:00.000Z") / 1000);
      vi.setSystemTime(new Date("2026-11-09T10:00:00.000Z"));
      s.updateNote(id, { english: "a book" });
      expect(modOf()).toBe(Date.parse("2026-11-09T10:00:00.000Z") / 1000);
    });

    it("moves only with the content, so exporting twice gives the same file", () => {
      const { s, id } = approvedStore();
      s.setTags(id, ["lesson_1"]);
      const once = buildApkg([s.getNote(id)!], read(s), options);
      expect(buildApkg([s.getNote(id)!], read(s), options).equals(once)).toBe(true);
      expect(buildApkg([s.getNote(id)!], read(s), options).equals(once)).toBe(true);
    });
  });

  it("shows the Arabic hint on the front of the recognition card and the English hint on the English sides", () => {
    const { s, id } = approvedStore();
    const apkg = buildApkg([s.getNote(id)!], read(s), options);
    const c = collection(apkg);
    const byName = Object.fromEntries(c.model.tmpls.map((t) => [t.name, t]));
    expect(byName.Recognition.qfmt).toContain('{{#HintArabic}}<div class="hint">{{HintArabic}}</div>{{/HintArabic}}');
    expect(byName.Recognition.afmt).not.toContain('HintArabic');
    expect(byName.Production.qfmt).not.toContain('HintArabic');
    expect(byName.Production.afmt).not.toContain('HintArabic');
    expect(byName.Recognition.qfmt).not.toContain('{{Hint}}');
    expect(byName.Recognition.afmt).toContain('{{#Hint}}<div class="hint">{{Hint}}</div>{{/Hint}}');
    expect(byName.Production.qfmt).toContain('{{#Hint}}<div class="hint">{{Hint}}</div>{{/Hint}}');
  });

  it("keeps the card templates and styling of the existing note type", () => {
    const { s, id } = approvedStore();
    const c = collection(buildApkg([s.getNote(id)!], read(s), options));
    const dir = "data/template/";
    const file = (n: string) => fs.readFileSync(dir + n, "utf8");
    expect(c.model.tmpls.map((t) => t.name)).toEqual(["Recognition", "Production"]);
    expect(c.model.tmpls[0].qfmt).toBe(file("recognition_front.html"));
    expect(c.model.tmpls[0].afmt).toBe(file("recognition_back.html") + file("panels.html"));
    expect(c.model.tmpls[1].qfmt).toBe(file("production_front.html"));
    expect(c.model.tmpls[1].afmt).toBe(file("production_back.html") + file("panels.html"));
    expect(c.model.css).toBe(file("card.css"));
    expect(c.model.css).toContain('font-family: "Scheherazade New"');
  });

  it("makes a production card only for ranks 1 to 1000 and orders the cards by rank", () => {
    const s = openStore(":memory:");
    const make = (lemma: string, rank: number) => {
      const n = s.createNote({ lemma, english: "x", pos: "noun", rank });
      s.approve(n.id);
      return s.getNote(n.id)!;
    };
    const notes = [make("أَ", 1000), make("بَ", 1001), make("جَ", 0), make("دَ", 0)];
    const c = collection(buildApkg(notes, read(s), options));
    const due = (lemma: string) => c.cards.filter((x) => x.guid === notes.find((n) => n.lemma === lemma)!.id).map((x) => [x.ord, x.due]);
    expect(due("أَ")).toEqual([[0, 1000], [1, 1020]]);
    expect(due("بَ")).toEqual([[0, 1001]]);
    for (const lemma of ["جَ", "دَ"]) expect(due(lemma)[0][1]).toBeLessThan(1_000_000);
  });

  describe("a card without a rank", () => {
    afterEach(() => vi.useRealTimers());

    it("is due after the ranked words, in the order the cards were made, whatever part of the deck is exported", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const s = openStore(":memory:");
      const make = (lemma: string, at: string) => {
        vi.setSystemTime(new Date(at));
        const n = s.createNote({ lemma, english: "x", pos: "noun", rank: 0 });
        s.approve(n.id);
        return s.getNote(n.id)!;
      };
      const deck = [make("جَ", "2026-11-07T12:00:00Z"), make("دَ", "2026-11-07T13:00:00Z"), make("هَ", "2026-11-08T09:00:00Z")];
      const dueOf = (c: ReturnType<typeof collection>, n: Note) => c.cards.filter((x) => x.guid === n.id).map((x) => x.due);
      const whole = collection(buildApkg(deck, read(s), options));
      const part = collection(buildApkg([deck[2]], read(s), options, deck));
      expect(deck.map((n) => dueOf(whole, n))).toEqual([[5001], [5002], [5003]]);
      expect(dueOf(part, deck[2])).toEqual([5003]);
    });
  });

  it("writes the review log in the table layout Anki reads, so that learning progress can be imported", () => {
    const { s, id } = approvedStore();
    const files = unzip(buildApkg([s.getNote(id)!], read(s), options));
    const db = new Database(files.get("collection.anki2")!);
    expect(db.prepare("SELECT id, cid, usn, ease, cast(ivl AS integer), cast(lastIvl AS integer), factor, time, type FROM revlog").all()).toEqual([]);
    expect(db.pragma("table_info(revlog)")).toMatchObject([
      { name: "id" }, { name: "cid" }, { name: "usn" }, { name: "ease" }, { name: "ivl" },
      { name: "lastIvl" }, { name: "factor" }, { name: "time" }, { name: "type" },
    ]);
  });

  it("packs the font and exactly the audio the cards use", () => {
    const { s, id } = approvedStore();
    const c = collection(buildApkg([s.getNote(id)!], read(s), options));
    expect(Object.values(c.media).sort()).toEqual(
      [...[1, 2, 3, 4].map((n) => `${audioKey(clip(n))}.mp3`), "_ScheherazadeNew-Regular.ttf"].sort(),
    );
    const mp3 = Object.entries(c.media).find(([, name]) => name === `${audioKey(clip(1))}.mp3`)![0];
    expect(c.files.get(mp3)).toEqual(clip(1));
  });

  it("produces identical bytes for the same cards in any order", () => {
    const { s, id } = approvedStore();
    const m = s.createNote({ lemma: "قَلَم", english: "pen", pos: "noun", rank: 5 });
    s.approve(m.id);
    const a = s.getNote(id)!;
    const b = s.getNote(m.id)!;
    const one = buildApkg([a, b], read(s), options);
    expect(buildApkg([b, a], read(s), options).equals(one)).toBe(true);
    expect(buildApkg([a, b], read(s), options).equals(one)).toBe(true);
  });

  it("refuses to build an empty package", () => {
    expect(() => buildApkg([], () => Buffer.alloc(0), options)).toThrow(/no approved cards/);
  });
});
