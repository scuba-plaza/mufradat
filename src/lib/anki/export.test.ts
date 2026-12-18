import Database from "better-sqlite3";
import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApkg, deckIdFor } from "./export";
import { audioKey, audioPath } from "../audio";
import { openStore, type Store } from "../store";
import { unzip } from "../testing/deck";
import type { Word } from "../types";

const FIELDS = [
  "Arabic", "English", "Hint", "HintArabic", "Forms", "Example", "ExampleEnglish", "WordAudio", "FormsAudio",
  "ExampleAudio", "Pos", "Details", "Production", "Check", "Rank", "NoteID",
];
const clip = (n: number) => Buffer.from([0xff, 0xfb, 0x90, 0x00, n, n, n, n]);

function collection(apkg: Buffer) {
  const files = unzip(apkg);
  const db = new Database(files.get("collection.anki2")!);
  const notes = db.prepare("SELECT * FROM notes ORDER BY id").all() as { flds: string; tags: string; guid: string; mod: number }[];
  const cards = db.prepare("SELECT c.ord, c.due, c.did, c.flags, c.queue, c.type, n.guid FROM cards c JOIN notes n ON n.id = c.nid ORDER BY n.guid, c.ord").all() as
    { ord: number; due: number; did: number; flags: number; queue: number; type: number; guid: string }[];
  const col = db.prepare("SELECT models, decks, crt FROM col").get() as { models: string; decks: string; crt: number };
  const model = Object.values(JSON.parse(col.models))[0] as { did: number; name: string; flds: { name: string }[]; tmpls: { name: string; qfmt: string; afmt: string }[]; css: string };
  const decks = Object.values(JSON.parse(col.decks)) as { name: string; id: number; desc: string }[];
  const media = JSON.parse(files.get("media")!.toString()) as Record<string, string>;
  return { files, notes, cards, model, decks, media, crt: col.crt, fieldsOf: (i: number) => Object.fromEntries(notes[i].flds.split("\x1f").map((v, j) => [FIELDS[j], v])) };
}

const ROOT = "Arabic MSA Core";
const DESCRIPTION = "Frequent words, fully vowelled.";
const options = { deckName: ROOT, deckDescription: DESCRIPTION, modelId: 1_700_000_000_456 };

function approvedStore() {
  const s = openStore(":memory:");
  const n = s.createWord({
    headword: "كِتَاب", english: "book & more", pos: "noun", gender: "m", root: "ك ت ب", rank: 120,
    forms: [{ label: "pl.", arabic: "كُتُب" }, { label: "dual", arabic: "كِتَابَانِ" }],
  });
  s.updateWord(n.id, { hintEn: "not كتابة", hintAr: "ليس قِراءة", example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a <nice> book" });
  s.setAudio(n.id, "word", clip(1));
  s.setAudio(n.id, n.forms[0].id, clip(2));
  s.setAudio(n.id, n.forms[1].id, clip(3));
  s.setAudio(n.id, "example", clip(4));
  s.approve(n.id);
  return { s, id: n.id };
}
const read = (s: Store) => (key: string) => fs.readFileSync(audioPath(s.root, key));

describe("exporting approved Anki cards", () => {
  it("fills every field of the Arabic MSA Word Anki note type", () => {
    const { s, id } = approvedStore();
    const apkg = buildApkg([s.getWord(id)!], read(s), options);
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

  it("writes an Anki card's tags after its pos and rank tags, without repeating a tag the deck already has", () => {
    const { s, id } = approvedStore();
    s.setTags(id, ["lesson_1", "pos::noun", "grammar"]);
    expect(collection(buildApkg([s.getWord(id)!], read(s), options)).notes[0].tags).toBe(" pos::noun rank::0001-0500 grammar lesson_1 ");
  });

  describe("the modification time Anki compares on a re-import", () => {
    afterEach(() => vi.useRealTimers());

    it("is the later of the last edit of the Anki card and the last change of its tags", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const { s, id } = approvedStore();
      const modOf = () => collection(buildApkg([s.getWord(id)!], read(s), options)).notes[0].mod;
      expect(modOf()).toBe(Date.parse("2026-11-01T10:00:00.000Z") / 1000);
      vi.setSystemTime(new Date("2026-11-05T10:00:00.999Z"));
      s.setTags(id, ["lesson_1"]);
      expect(modOf()).toBe(Date.parse("2026-11-05T10:00:00.000Z") / 1000);
      vi.setSystemTime(new Date("2026-11-09T10:00:00.000Z"));
      s.updateWord(id, { english: "a book" });
      expect(modOf()).toBe(Date.parse("2026-11-09T10:00:00.000Z") / 1000);
    });

    it("moves only with the content, so exporting twice gives the same file", () => {
      const { s, id } = approvedStore();
      s.setTags(id, ["lesson_1"]);
      const once = buildApkg([s.getWord(id)!], read(s), options);
      expect(buildApkg([s.getWord(id)!], read(s), options).equals(once)).toBe(true);
      expect(buildApkg([s.getWord(id)!], read(s), options).equals(once)).toBe(true);
    });
  });

  it("shows the Arabic hint on the front of the recognition card and the English hint on the English sides", () => {
    const { s, id } = approvedStore();
    const apkg = buildApkg([s.getWord(id)!], read(s), options);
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

  it("keeps the Anki card templates and styling of the existing Anki note type", () => {
    const { s, id } = approvedStore();
    const c = collection(buildApkg([s.getWord(id)!], read(s), options));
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

  it("makes a production card only for ranks 1 to 1000 and orders the Anki cards by rank", () => {
    const s = openStore(":memory:");
    const make = (headword: string, rank: number) => {
      const n = s.createWord({ headword, english: "x", pos: "noun", rank });
      s.approve(n.id);
      return s.getWord(n.id)!;
    };
    const notes = [make("أَ", 1000), make("بَ", 1001), make("جَ", 0), make("دَ", 0)];
    const c = collection(buildApkg(notes, read(s), options));
    const due = (headword: string) => c.cards.filter((x) => x.guid === notes.find((n) => n.headword === headword)!.id).map((x) => [x.ord, x.due]);
    expect(due("أَ")).toEqual([[0, 1000], [1, 1020]]);
    expect(due("بَ")).toEqual([[0, 1001]]);
    for (const headword of ["جَ", "دَ"]) expect(due(headword)[0][1]).toBeLessThan(1_000_000);
  });

  describe("an Anki card without a rank", () => {
    afterEach(() => vi.useRealTimers());

    it("is due after the ranked words, in the order the Anki cards were made, whatever part of the deck is exported", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const s = openStore(":memory:");
      const make = (headword: string, at: string) => {
        vi.setSystemTime(new Date(at));
        const n = s.createWord({ headword, english: "x", pos: "noun", rank: 0 });
        s.approve(n.id);
        return s.getWord(n.id)!;
      };
      const deck = [make("جَ", "2026-11-07T12:00:00Z"), make("دَ", "2026-11-07T13:00:00Z"), make("هَ", "2026-11-08T09:00:00Z")];
      const dueOf = (c: ReturnType<typeof collection>, n: Word) => c.cards.filter((x) => x.guid === n.id).map((x) => x.due);
      const whole = collection(buildApkg(deck, read(s), options));
      const part = collection(buildApkg([deck[2]], read(s), options, deck));
      expect(deck.map((n) => dueOf(whole, n))).toEqual([[5001], [5002], [5003]]);
      expect(dueOf(part, deck[2])).toEqual([5003]);
    });
  });

  it("writes the review log in the table layout Anki reads, so that learning progress can be imported", () => {
    const { s, id } = approvedStore();
    const files = unzip(buildApkg([s.getWord(id)!], read(s), options));
    const db = new Database(files.get("collection.anki2")!);
    expect(db.prepare("SELECT id, cid, usn, ease, cast(ivl AS integer), cast(lastIvl AS integer), factor, time, type FROM revlog").all()).toEqual([]);
    expect(db.pragma("table_info(revlog)")).toMatchObject([
      { name: "id" }, { name: "cid" }, { name: "usn" }, { name: "ease" }, { name: "ivl" },
      { name: "lastIvl" }, { name: "factor" }, { name: "time" }, { name: "type" },
    ]);
  });

  it("packs the font and exactly the audio the Anki cards use", () => {
    const { s, id } = approvedStore();
    const c = collection(buildApkg([s.getWord(id)!], read(s), options));
    expect(Object.values(c.media).sort()).toEqual(
      [...[1, 2, 3, 4].map((n) => `${audioKey(clip(n))}.mp3`), "_ScheherazadeNew-Regular.ttf"].sort(),
    );
    const mp3 = Object.entries(c.media).find(([, name]) => name === `${audioKey(clip(1))}.mp3`)![0];
    expect(c.files.get(mp3)).toEqual(clip(1));
  });

  it("produces identical bytes for the same Anki cards in any order", () => {
    const { s, id } = approvedStore();
    const m = s.createWord({ headword: "قَلَم", english: "pen", pos: "noun", rank: 5 });
    s.approve(m.id);
    const a = s.getWord(id)!;
    const b = s.getWord(m.id)!;
    const one = buildApkg([a, b], read(s), options);
    expect(buildApkg([b, a], read(s), options).equals(one)).toBe(true);
    expect(buildApkg([a, b], read(s), options).equals(one)).toBe(true);
  });

  it("refuses to build an empty package", () => {
    expect(() => buildApkg([], () => Buffer.alloc(0), options)).toThrow(/no approved words/);
  });
});

describe("the decks of a package", () => {
  const seen = (guid: string, ord: number, deck: string, over: Partial<{ flag: number; suspended: boolean }> = {}) =>
    ({ guid, ord, flag: 0, suspended: false, deck, modified: 0, leech: false, marked: false, ...over });

  /** Four words: one Anki has in the root, one it has in a subdeck, one it has outside the root, and one it does not have. */
  function cards() {
    const s = openStore(":memory:");
    const make = (headword: string, rank: number) => s.createWord({ headword, english: headword, pos: "noun", rank });
    const [inRoot, inSub, elsewhere, fresh] = [make("جَ", 1), make("دَ", 2), make("هَ", 3), make("وَ", 1500)];
    const sync = () => s.replaceAnkiSync(ROOT, [
      seen(inRoot.id, 0, ROOT), seen(inRoot.id, 1, ROOT), seen(inSub.id, 0, `${ROOT}::Lec 1`), seen(inSub.id, 1, `${ROOT}::Lec 1`),
      seen(elsewhere.id, 0, "Other"), seen(elsewhere.id, 1, "Other"),
    ]);
    const get = (n: Word) => s.getWord(n.id)!;
    return { s, sync, inRoot, inSub, elsewhere, fresh, get };
  }
  const deckNames = (c: ReturnType<typeof collection>) => c.decks.map((d) => d.name).sort();
  const placed = (c: ReturnType<typeof collection>, n: Word) =>
    [...new Set(c.cards.filter((x) => x.guid === n.id).map((x) => c.decks.find((d) => d.id === x.did)!.name))];

  it("names every deck by an id made from its name alone: one per name, one Anki can use, and the one the package carries", () => {
    expect(deckIdFor(ROOT)).not.toBe(deckIdFor(`${ROOT}::Lec 1`));
    expect(Number.isSafeInteger(deckIdFor(ROOT))).toBe(true);
    expect(deckIdFor(ROOT)).toBeGreaterThan(1);
    const { s, inRoot, get } = cards();
    const c = collection(buildApkg([get(inRoot)], read(s), options));
    expect(c.decks.find((d) => d.name === ROOT)!.id).toBe(deckIdFor(ROOT));
    expect(c.model.did).toBe(deckIdFor(ROOT));
  });

  it("puts every Anki card in the root deck, and declares only it and the default deck, when no subdeck is named", () => {
    const { s, sync, inRoot, inSub, fresh, get } = cards();
    sync();
    const c = collection(buildApkg([get(inRoot), get(inSub), get(fresh)], read(s), options));
    expect(deckNames(c)).toEqual([ROOT, "Default"]);
    expect(c.cards.every((x) => x.did === deckIdFor(ROOT))).toBe(true);
    expect(c.decks.find((d) => d.name === ROOT)!.desc).toBe(DESCRIPTION);
    const other = collection(buildApkg([get(inRoot)], read(s), { ...options, deckDescription: "Another one" }));
    expect(other.decks.find((d) => d.name === ROOT)!.desc).toBe("Another one");
    const blank = collection(buildApkg([get(inRoot), get(inSub), get(fresh)], read(s), { ...options, subdeck: null }));
    expect(blank.files.get("collection.anki2")).toEqual(c.files.get("collection.anki2"));
  });

  it("puts an Anki card Anki has in the root and an Anki card new to Anki in the subdeck, whatever the sync found of the first", () => {
    const { s, sync, inRoot, inSub, elsewhere, fresh, get } = cards();
    sync();
    const c = collection(buildApkg([get(inRoot), get(inSub), get(elsewhere), get(fresh)], read(s), { ...options, subdeck: "Lec 3" }));
    expect([inRoot, inSub, elsewhere, fresh].map((n) => placed(c, n))).toEqual([[ROOT], [ROOT], [ROOT], [`${ROOT}::Lec 3`]]);
    expect(deckNames(c)).toEqual([ROOT, `${ROOT}::Lec 3`, "Default"]);
    expect(c.decks.find((d) => d.name === `${ROOT}::Lec 3`)!.id).toBe(deckIdFor(`${ROOT}::Lec 3`));
    expect(c.decks.find((d) => d.name === `${ROOT}::Lec 3`)!.desc).toBe("");
  });

  it("puts every Anki card in the subdeck before the first sync, since nothing is known of what Anki has", () => {
    const { s, inRoot, fresh, get } = cards();
    const c = collection(buildApkg([get(inRoot), get(fresh)], read(s), { ...options, subdeck: "Lec 3" }));
    expect([inRoot, fresh].map((n) => placed(c, n))).toEqual([[`${ROOT}::Lec 3`], [`${ROOT}::Lec 3`]]);
  });

  it("declares only the decks some Anki card is in, so no empty deck is made in Anki, and the same package whatever subdeck is named when it holds nothing new", () => {
    const { s, sync, inRoot, inSub, fresh, get } = cards();
    sync();
    const onlyNew = collection(buildApkg([get(fresh)], read(s), { ...options, subdeck: "Lec 3::Verbs" }));
    expect(deckNames(onlyNew)).toEqual([`${ROOT}::Lec 3::Verbs`, "Default"]);
    const known = (subdeck: string | null) => buildApkg([get(inRoot), get(inSub)], read(s), { ...options, subdeck });
    expect(deckNames(collection(known("Lec 3")))).toEqual([ROOT, "Default"]);
    expect(known("Lec 3").equals(known("Lec 4"))).toBe(true);
    expect(known("Lec 3").equals(known(null))).toBe(true);
  });

  it("never names a deck outside the root, whatever is exported and wherever", () => {
    const { s, sync, inRoot, inSub, elsewhere, fresh, get } = cards();
    const everything = [inRoot, inSub, elsewhere, fresh].map(get);
    for (const synced of [false, true]) {
      if (synced) sync();
      for (const subdeck of [null, "Lec 3", "Lec 3::Verbs", "درس"]) {
        const c = collection(buildApkg(everything.map((n) => get(n)), read(s), { ...options, subdeck }));
        for (const { name, id } of c.decks) {
          if (id === 1) continue;
          expect(name === ROOT || name.startsWith(`${ROOT}::`), `${name} (${synced}, ${subdeck})`).toBe(true);
        }
        expect(c.cards.every((x) => c.decks.some((d) => d.id === x.did && d.id !== 1))).toBe(true);
      }
    }
  });

  it("carries no flag, no suspension and no scheduling, whatever Anki showed or Mufradat has waiting for it, since the add-on is the one way those reach Anki", () => {
    const { s, inRoot, inSub, elsewhere, fresh, get } = cards();
    s.replaceAnkiSync(ROOT, [seen(inRoot.id, 0, ROOT, { flag: 7, suspended: true }), seen(inRoot.id, 1, ROOT, { flag: 1 })]);
    s.requestAnkiChange(inRoot.id, 0, "flag", 3);
    s.requestAnkiChange(inRoot.id, 1, "suspended", 1);
    s.requestAnkiChange(fresh.id, 0, "flag", 2);
    const c = collection(buildApkg([inRoot, inSub, elsewhere, fresh].map(get), read(s), { ...options, subdeck: "Lec 3" }));
    expect(c.cards.length).toBe(7);
    expect(c.cards.map((x) => [x.flags, x.queue, x.type])).toEqual(c.cards.map(() => [0, 0, 0]));
  });

  it("gives the same bytes for the same Anki cards and subdeck in any order, and other bytes for another subdeck", () => {
    const { s, sync, inRoot, fresh, get } = cards();
    sync();
    const build = (list: Word[], subdeck: string | null) => buildApkg(list, read(s), { ...options, subdeck });
    const once = build([get(inRoot), get(fresh)], "Lec 3");
    expect(build([get(fresh), get(inRoot)], "Lec 3").equals(once)).toBe(true);
    expect(build([get(inRoot), get(fresh)], "Lec 3").equals(once)).toBe(true);
    expect(build([get(inRoot), get(fresh)], "Lec 4").equals(once)).toBe(false);
  });

  it("dates the collection by a constant of its own, not by the name or the id of any deck", () => {
    const { s, inRoot, get } = cards();
    const crt = (deckName: string) => collection(buildApkg([get(inRoot)], read(s), { ...options, deckName })).crt;
    expect(crt(ROOT)).toBe(crt("Another root"));
    expect(crt(ROOT)).toBe(Date.UTC(2023, 10, 14, 4) / 1000);
  });
});
