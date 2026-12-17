import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { audioKey, audioPath } from "./audio";
import { missingParts } from "./missing";
import { openStore, SCHEMA_VERSION, type Store } from "./store";
import type { TreeCard } from "./anki/collection";

const mp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);
const kitab = {
  headword: "كِتَاب", english: "book", pos: "noun" as const, gender: "m", rank: 120,
  forms: [{ label: "pl.", arabic: "كُتُب" }],
};

const withExample = (s: Store) => {
  const n = s.createWord(kitab);
  return s.updateWord(n.id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
};

function inTempDir(run: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-store-"));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("creating a bare card", () => {
  it("stores the Wiktionary data as a draft with its forms", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    expect(n.status).toBe("draft");
    expect(n.hintEn).toBe("");
    expect(n.hintAr).toBe("");
    expect(n.forms.map((f) => [f.label, f.arabic])).toEqual([["pl.", "كُتُب"]]);
    expect(s.getWord(n.id)).toEqual(n);
  });

  it("refuses a second card for the same headword and part of speech", () => {
    const s = openStore(":memory:");
    s.createWord(kitab);
    expect(() => s.createWord(kitab)).toThrow(/already/);
  });

  it("allows the same headword as another part of speech", () => {
    const s = openStore(":memory:");
    s.createWord(kitab);
    expect(() => s.createWord({ ...kitab, pos: "verb" })).not.toThrow();
  });
});

describe("listing every card", () => {
  it("gives each card whole, with its forms and clips", () => {
    const s = openStore(":memory:");
    const book = s.createWord(kitab);
    const pen = s.createWord({ ...kitab, headword: "قَلَم", english: "pen", forms: [] });
    s.setAudio(book.id, book.forms[0].id, mp3);
    s.setAudioError(pen.id, "word", "Google rejected the credentials (401).");
    const all = s.allWords();
    expect(all.map((n) => n.headword).sort()).toEqual(["قَلَم", "كِتَاب"].sort());
    expect(all.find((n) => n.id === book.id)!.audio[book.forms[0].id].key).not.toBeNull();
    expect(all.find((n) => n.id === pen.id)!.audio.word.error).toMatch(/401/);
    expect(all).toContainEqual(s.getWord(book.id));
    expect(all).toContainEqual(s.getWord(pen.id));
  });

  it("is empty while there is no card", () => {
    expect(openStore(":memory:").allWords()).toEqual([]);
  });
});

describe("editing a card", () => {
  it("keeps the ids of forms that are still listed and drops the rest", () => {
    const s = openStore(":memory:");
    const n = s.createWord({ ...kitab, forms: [{ label: "pl.", arabic: "كُتُب" }, { label: "dual", arabic: "كِتَابَانِ" }] });
    const [pl, dual] = n.forms;
    const edited = s.updateWord(n.id, {
      forms: [{ id: dual.id, label: "dual", arabic: "كِتَابَيْنِ" }, { label: "x", arabic: "كُتْب" }],
    });
    expect(edited.forms.map((f) => f.arabic)).toEqual(["كِتَابَيْنِ", "كُتْب"]);
    expect(edited.forms[0].id).toBe(dual.id);
    expect(edited.forms.some((f) => f.id === pl.id)).toBe(false);
  });

  it("stamps the time of an edit", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const e = s.updateWord(n.id, { headword: "الكِتَاب", example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    expect(e.editedAt >= n.editedAt).toBe(true);
  });

  it("keeps a card that is not approved a draft, whatever it still lacks", () => {
    const s = openStore(":memory:");
    const n = s.createWord({ ...kitab, forms: [] });
    expect(s.updateWord(n.id, { hintEn: "paper", hintAr: "ليس كَتَب" }).status).toBe("draft");
    expect(s.getWord(n.id)!.hintAr).toBe("ليس كَتَب");
    s.updateWord(n.id, { example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    s.setAudio(n.id, "word", mp3);
    expect(s.setAudio(n.id, "example", mp3).status).toBe("draft");
  });
});

describe("approving a card", () => {
  it("approves a valid card", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    const r = s.approve(n.id);
    expect(r).toMatchObject({ ok: true });
    expect(s.getWord(n.id)!.status).toBe("approved");
  });

  it("does not approve a card with a broken example and says why", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.updateWord(n.id, { example: "هٰذَا [كِتَابٌ] [جَمِيلٌ]" });
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/exactly one pair/);
    expect(s.getWord(n.id)!.status).not.toBe("approved");
  });

  it("does not approve a card with no meaning or a non-Arabic headword", () => {
    const s = openStore(":memory:");
    const n = s.createWord({ ...kitab, english: "", headword: "book" });
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });

  it("needs a new approval after the card is edited", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.approve(n.id);
    expect(s.updateWord(n.id, { english: "a book" }).status).not.toBe("approved");
  });
});

describe("tagging a card", () => {
  it("keeps a card's tags, ascending, with the card", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    expect(n.tags).toEqual([]);
    expect(s.setTags(n.id, ["b", "a"]).tags).toEqual(["a", "b"]);
    expect(s.getWord(n.id)!.tags).toEqual(["a", "b"]);
    expect(s.allWords()[0].tags).toEqual(["a", "b"]);
  });

  describe("the time the tags last changed", () => {
    afterEach(() => vi.useRealTimers());

    it("is unset until the tags change, then follows each real change and ignores a repeat", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const s = openStore(":memory:");
      const n = s.createWord(kitab);
      expect(n.tagsEditedAt).toBeNull();
      vi.setSystemTime(new Date("2026-11-02T10:00:00.000Z"));
      expect(s.setTags(n.id, ["b", "a"]).tagsEditedAt).toBe("2026-11-02T10:00:00.000Z");
      vi.setSystemTime(new Date("2026-11-03T10:00:00.000Z"));
      expect(s.setTags(n.id, ["a", "b"]).tagsEditedAt).toBe("2026-11-02T10:00:00.000Z");
      expect(s.setTags(n.id, ["a"]).tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
      expect(s.getWord(n.id)!.tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
      expect(s.allWords()[0].tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
    });

    it("does not change when the card was edited", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const s = openStore(":memory:");
      const n = s.createWord(kitab);
      expect(s.setTags(n.id, ["a"]).editedAt).toBe("2026-11-01T10:00:00.000Z");
    });
  });

  describe("an approved card", () => {
    afterEach(() => vi.useRealTimers());

    it("stays approved and keeps its edited time", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const s = openStore(":memory:");
      const n = withExample(s);
      s.approve(n.id);
      vi.setSystemTime(new Date("2026-11-02T10:00:00.000Z"));
      const tagged = s.setTags(n.id, ["lesson_1"]);
      expect(tagged.status).toBe("approved");
      expect(tagged.editedAt).toBe("2026-11-01T10:00:00.000Z");
    });
  });

  it("refuses an unknown card", () => {
    expect(() => openStore(":memory:").setTags("no-such-card", ["a"])).toThrow("There is no such word.");
  });
});

describe("audio", () => {
  const other = Buffer.from([0xff, 0xfb, 0x90, 0x00, 9, 9, 9, 9]);

  it("keys a clip by its content and flags it outdated when the Arabic changes", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const a = s.setAudio(n.id, "word", mp3);
    expect(a.audio.word.key).toMatch(/^[0-9a-f]{16}$/);
    expect(a.audio.word.outdated).toBe(false);
    const b = s.updateWord(n.id, { headword: "الكِتَاب" });
    expect(b.audio.word.outdated).toBe(true);
    expect(b.audio.word.key).toBe(a.audio.word.key);
  });

  it("replaces a clip with another", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const a = s.setAudio(n.id, "word", mp3);
    const b = s.setAudio(n.id, "word", other);
    expect(b.audio.word.key).not.toBe(a.audio.word.key);
  });

  it("rejects bytes that are not MP3 and keeps the clip it had", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const a = s.setAudio(n.id, "word", mp3);
    expect(() => s.setAudio(n.id, "word", Buffer.from("hello"))).toThrow(/not an MP3/);
    expect(() => s.setAudio(n.id, "word", Buffer.alloc(0))).toThrow(/empty/);
    expect(s.getWord(n.id)!.audio.word.key).toBe(a.audio.word.key);
  });

  it("keeps a failure message with the card and the old clip beside it", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const a = s.setAudio(n.id, "word", mp3);
    const failed = s.setAudioError(n.id, "word", "Google rejected the credentials (401).");
    expect(failed.audio.word.error).toMatch(/401/);
    expect(failed.audio.word.key).toBe(a.audio.word.key);
    expect(s.setAudio(n.id, "word", other).audio.word.error).toBeNull();
  });

  it("gives every form its own clip and refuses slots from other cards", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const m = s.createWord({ ...kitab, headword: "قَلَم" });
    const withForm = s.setAudio(n.id, n.forms[0].id, mp3);
    expect(withForm.audio[n.forms[0].id].key).not.toBeNull();
    expect(() => s.setAudio(m.id, n.forms[0].id, mp3)).toThrow(/clip/);
  });

  describe("removing a clip", () => {
    const approvedWithClips = () => {
      const s = openStore(":memory:");
      const n = s.createWord({ ...kitab, forms: [] });
      s.updateWord(n.id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
      s.setAudio(n.id, "word", mp3);
      s.setAudio(n.id, "example", other);
      s.approve(n.id);
      return { s, id: n.id };
    };

    it("takes the card back from approved and reports the audio as missing again", () => {
      const { s, id } = approvedWithClips();
      const removed = s.removeAudio(id, "word");
      expect(removed.audio.word).toBeUndefined();
      expect(removed.audio.example.key).not.toBeNull();
      expect(removed.status).toBe("draft");
      expect(missingParts(removed)).toEqual(["audio for the word"]);
    });

    it("keeps the audio file, which another card may share", () => {
      const { s, id } = approvedWithClips();
      const sibling = s.createWord({ ...kitab, headword: "قَلَم", forms: [] });
      const key = s.setAudio(sibling.id, "word", mp3).audio.word.key!;
      s.removeAudio(id, "word");
      expect(fs.existsSync(audioPath(s.root, key))).toBe(true);
      expect(s.getWord(sibling.id)!.audio.word.key).toBe(key);
    });

    it("forgets a failure message together with the clip", () => {
      const { s, id } = approvedWithClips();
      s.setAudioError(id, "word", "Google rejected the credentials (401).");
      expect(s.removeAudio(id, "word").audio.word).toBeUndefined();
    });

    it("changes nothing when the slot has no clip", () => {
      const { s, id } = approvedWithClips();
      const empty = s.createWord({ ...kitab, headword: "قَلَم", forms: [] });
      s.updateWord(empty.id, { example: "هٰذَا [قَلَمٌ] جَمِيلٌ", exampleEn: "this is a nice pen" });
      s.approve(empty.id);
      const before = s.getWord(empty.id)!;
      expect(s.removeAudio(empty.id, "word")).toEqual(before);
      expect(s.getWord(id)!.status).toBe("approved");
    });

    it("refuses a slot that belongs to another card", () => {
      const s = openStore(":memory:");
      const n = s.createWord(kitab);
      const m = s.createWord({ ...kitab, headword: "قَلَم" });
      s.setAudio(n.id, n.forms[0].id, mp3);
      expect(() => s.removeAudio(m.id, n.forms[0].id)).toThrow("That clip does not belong to this word.");
      expect(s.getWord(n.id)!.audio[n.forms[0].id].key).not.toBeNull();
    });
  });

  it("keeps a failed example generation visible and clears it on success", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    expect(s.setExampleError(n.id, "Mistral is busy (429).").exampleError).toMatch(/429/);
    const ok = s.applyGeneratedExample(n.id, "هٰذَا [كِتَابٌ]", "this is a book");
    expect(ok.exampleError).toBeNull();
    expect(ok.example).toBe("هٰذَا [كِتَابٌ]");
  });

  it("drops a failed example generation once you write an example yourself", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.setExampleError(n.id, "Mistral's example was not saved. The sentence has words without a vowel mark: كِتَاب.");
    const written = s.updateWord(n.id, { example: "هٰذَا [كِتَابٌ] جَدِيدٌ" });
    expect(written.exampleError).toBeNull();
  });
});

describe("making a word again after it was reset", () => {
  it("gives it the id it had, so that the Anki note it was exported as is the one an export updates", () => {
    const s = openStore(":memory:");
    const first = s.createWord(kitab);
    s.deleteWord(first.id);
    const again = s.createWord(kitab);
    expect(again.id).toBe(first.id);
    expect(again.status).toBe("draft");
    expect(again.tags).toEqual([]);
  });

  it("keeps the id of each word apart, and gives a word that is reset twice the same id each time", () => {
    const s = openStore(":memory:");
    const a = s.createWord(kitab);
    const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen", rank: 121 });
    s.deleteWord(a.id);
    s.deleteWord(b.id);
    const second = s.createWord({ ...kitab, headword: "قَلَم", english: "pen", rank: 121 });
    expect(second.id).toBe(b.id);
    s.deleteWord(second.id);
    expect(s.createWord(kitab).id).toBe(a.id);
    expect(s.createWord({ ...kitab, headword: "قَلَم", english: "pen", rank: 121 }).id).toBe(b.id);
  });

  it("gives a word that was never made a new id, and does not mind a reset of a word that is not there", () => {
    const s = openStore(":memory:");
    s.deleteWord("no-such-word");
    const fresh = s.createWord(kitab);
    expect(fresh.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("deleting a card", () => {
  it("removes the card and leaves the other cards as they were", () => {
    const s = openStore(":memory:");
    const gone = s.createWord(kitab);
    const kept = s.createWord({ ...kitab, headword: "قَلَم", english: "pen", rank: 121 });
    s.setAudio(gone.id, "word", mp3);
    s.setAudio(kept.id, "word", mp3);
    s.deleteWord(gone.id);
    expect(s.getWord(gone.id)).toBeNull();
    expect(s.findWord(kitab.headword, kitab.pos)).toBeNull();
    expect(s.allWords().map((n) => n.id)).toEqual([kept.id]);
    expect(s.getWord(kept.id)!.audio.word.key).not.toBeNull();
  });

  it("leaves no form, clip or tag of the card behind in the workspace", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createWord(kitab);
      s.setAudio(n.id, "word", mp3);
      s.setAudioError(n.id, n.forms[0].id, "Google rejected the credentials (401).");
      s.setTags(n.id, ["a"]);
      s.deleteWord(n.id);
      s.close();
      const db = new Database(path.join(dir, "vocabulary.db"), { readonly: true });
      const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      expect([count("notes"), count("forms"), count("audio"), count("note_tags"), count("tags_edited")]).toEqual([0, 0, 0, 0, 0]);
      db.close();
    });
  });

  it("starts the same word again from nothing, under the id it had", () => {
    const s = openStore(":memory:");
    const first = s.createWord(kitab);
    s.updateWord(first.id, { hintEn: "paper", hintAr: "ليس كَتَب", example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    s.setAudio(first.id, "word", mp3);
    s.deleteWord(first.id);
    const again = s.createWord(kitab);
    expect(again.id).toBe(first.id);
    expect(again).toMatchObject({ hintEn: "", hintAr: "", example: "", exampleEn: "", status: "draft", audio: {} });
  });

  it("does nothing for a card that is already gone", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.deleteWord(n.id);
    expect(() => s.deleteWord(n.id)).not.toThrow();
    expect(() => s.deleteWord("no-such-card")).not.toThrow();
  });
});

describe("audio files that no clip uses", () => {
  const bytes = (n: number) => Buffer.from([0xff, 0xfb, 0x90, 0x00, n, n, n, n]);
  const fileOf = (dir: string, content: Buffer) => audioPath(dir, audioKey(content));

  function inWorkspace(run: (s: Store, dir: string) => void) {
    inTempDir((dir) => {
      const s = openStore(dir);
      run(s, dir);
      s.close();
    });
  }

  it("reports the file a removed clip left behind, deletes it, and then finds nothing", () => {
    inWorkspace((s, dir) => {
      const n = s.createWord(kitab);
      s.setAudio(n.id, "word", bytes(1));
      expect(s.unusedAudio()).toEqual({ files: 0, bytes: 0 });
      s.removeAudio(n.id, "word");
      expect(s.unusedAudio()).toEqual({ files: 1, bytes: 8 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(true);
      expect(s.deleteUnusedAudio()).toEqual({ files: 1, bytes: 8 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(false);
      expect(s.unusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
    });
  });

  it("keeps the file of a clip whose text has changed since it was made", () => {
    inWorkspace((s, dir) => {
      const n = s.createWord(kitab);
      s.setAudio(n.id, "word", bytes(1));
      s.updateWord(n.id, { headword: "كُتُب" });
      expect(s.getWord(n.id)!.audio.word.outdated).toBe(true);
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(true);
    });
  });

  it("finds the file that a replaced clip left behind and keeps the new one", () => {
    inWorkspace((s, dir) => {
      const n = s.createWord(kitab);
      s.setAudio(n.id, "word", bytes(1));
      s.setAudio(n.id, "word", bytes(2));
      expect(s.deleteUnusedAudio()).toEqual({ files: 1, bytes: 8 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(false);
      expect(fs.existsSync(fileOf(dir, bytes(2)))).toBe(true);
      expect(s.getWord(n.id)!.audio.word.key).toBe(audioKey(bytes(2)));
    });
  });

  it("keeps a file that two clips share until neither has it", () => {
    inWorkspace((s, dir) => {
      const a = s.createWord(kitab);
      const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen", rank: 121 });
      s.setAudio(a.id, "word", bytes(1));
      s.setAudio(b.id, "word", bytes(1));
      s.removeAudio(a.id, "word");
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(true);
      s.removeAudio(b.id, "word");
      expect(s.deleteUnusedAudio()).toEqual({ files: 1, bytes: 8 });
    });
  });

  it("finds the files that a removed form and a deleted card left behind", () => {
    inWorkspace((s, dir) => {
      const n = s.createWord(kitab);
      s.setAudio(n.id, n.forms[0].id, bytes(3));
      s.setAudio(n.id, "word", bytes(4));
      s.updateWord(n.id, { forms: [] });
      expect(s.unusedAudio()).toEqual({ files: 1, bytes: 8 });
      s.deleteWord(n.id);
      expect(s.unusedAudio()).toEqual({ files: 2, bytes: 16 });
      expect(s.deleteUnusedAudio()).toEqual({ files: 2, bytes: 16 });
      expect(fs.existsSync(fileOf(dir, bytes(3)))).toBe(false);
      expect(fs.existsSync(fileOf(dir, bytes(4)))).toBe(false);
    });
  });

  it("leaves alone whatever is not an audio file of its own", () => {
    inWorkspace((s, dir) => {
      const stray = ["notes.txt", "ab/notes.txt", "ab/abcdef0123456789.wav", "cd/0123456789abcdef.mp3", "ab/ABCDEF0123456789.mp3", "ab/abcdef01234567.mp3"].map((name) =>
        path.join(dir, "audio", name),
      );
      for (const file of stray) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, "x");
      }
      expect(s.unusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(stray.every((file) => fs.existsSync(file))).toBe(true);
    });
  });

  it("finds nothing, without failing, in a workspace that has no audio folder yet", () => {
    inWorkspace((s, dir) => {
      expect(fs.existsSync(path.join(dir, "audio"))).toBe(false);
      expect(s.unusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
    });
  });
});

describe("suspending a card", () => {
  const tree = (cards: TreeCard[]) => ({ cards, outside: [] });
  const both = (id: string, a: boolean, b: boolean) => [seen(id, { suspended: a }), seen(id, { ord: 1, suspended: b })];

  it("suspends every Anki card of the word with an edit each, and changes nothing else about the card", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.approve(n.id);
    const before = s.getWord(n.id)!;
    const suspended = s.suspend(n.id);
    expect(suspended).toMatchObject({ suspended: true, status: "approved", editedAt: before.editedAt });
    expect(suspended.ankiChanges).toEqual([{ ord: 0, field: "suspended", value: 1, waiting: true }, { ord: 1, field: "suspended", value: 1, waiting: true }]);
    expect(s.pendingAnkiChanges().map((p) => [p.guid, p.ord, p.field, p.value])).toEqual([[n.id, 0, "suspended", 1], [n.id, 1, "suspended", 1]]);
  });

  it("unsuspends the word with an edit each, and it is the status it had before", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.approve(n.id);
    s.suspend(n.id);
    const back = s.unsuspend(n.id);
    expect(back).toMatchObject({ suspended: false, status: "approved" });
    expect(back.ankiChanges.map((e) => [e.ord, e.value, e.waiting])).toEqual([[0, 0, true], [1, 0, true]]);
  });

  it("refuses to approve a suspended card", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.suspend(n.id);
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/suspend/i);
    expect(s.getWord(n.id)!.status).toBe("draft");
  });

  it("keeps a card suspended while it is edited", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.suspend(n.id);
    expect(s.updateWord(n.id, { english: "a book" }).suspended).toBe(true);
    expect(s.setTags(n.id, ["a"]).suspended).toBe(true);
  });

  it("suspends only the cards a word will have: one for a word outside the thousand commonest", () => {
    const s = openStore(":memory:");
    const n = s.createWord({ ...kitab, rank: 2000 });
    expect(s.suspend(n.id).ankiChanges.map((e) => e.ord)).toEqual([0]);
  });

  it("stays suspended when Anki has taken the edits, and after the next sync shows the cards suspended", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.suspend(n.id);
    s.markAnkiApplied(s.pendingAnkiChanges().map((p) => p.id));
    expect(s.getWord(n.id)).toMatchObject({ suspended: true, ankiChanges: [{ waiting: false }, { waiting: false }] });
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getWord(n.id)).toMatchObject({ suspended: true, ankiChanges: [] });
  });

  it("keeps what Mufradat set for a word whose Anki cards are all outside the synced deck, which a sync cannot show, until they are inside it", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const away = { cards: [], outside: [{ guid: n.id, deck: "Other" }] };
    s.replaceAnkiSync("Arabic MSA Core", away);
    s.suspend(n.id);
    s.requestAnkiChange(n.id, 0, "flag", 7);
    s.markAnkiApplied(s.pendingAnkiChanges().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", away);
    expect(s.getWord(n.id)).toMatchObject({ suspended: true, anki: { inDeck: false, elsewhere: ["Other"] } });
    expect(s.getWord(n.id)!.ankiChanges.map((e) => [e.field, e.ord, e.waiting])).toEqual([["flag", 0, false], ["suspended", 0, false], ["suspended", 1, false]]);
    s.unsuspend(n.id);
    s.markAnkiApplied(s.pendingAnkiChanges().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", away);
    expect(s.getWord(n.id)!.suspended).toBe(false);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, false, false)));
    expect(s.getWord(n.id)).toMatchObject({ suspended: false, ankiChanges: [] });
  });

  it("goes by Anki alone once the word has a card inside the synced deck, whatever else it has outside it", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.suspend(n.id);
    s.markAnkiApplied(s.pendingAnkiChanges().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", { cards: both(n.id, false, false), outside: [{ guid: n.id, deck: "Other" }] });
    expect(s.getWord(n.id)).toMatchObject({ suspended: false, ankiChanges: [] });
  });

  it("follows Anki: a word whose cards Anki suspends is suspended, and is free when Anki unsuspends them", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getWord(n.id)).toMatchObject({ suspended: true, status: "draft" });
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, false, false)));
    expect(s.getWord(n.id)!.suspended).toBe(false);
  });

  it("is not suspended when only some of its cards are, and a change made in Mufradat wins over what Anki showed", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, false)));
    expect(s.getWord(n.id)!.suspended).toBe(false);
    expect(s.suspend(n.id).suspended).toBe(true);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    s.unsuspend(n.id);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getWord(n.id)!.suspended).toBe(false);
  });
});

const seen = (guid: string, over: Partial<TreeCard> = {}): TreeCard => ({
  guid, ord: 0, flag: 0, suspended: false, deck: "Arabic MSA Core", modified: 1_700_000_000, leech: false, marked: false, ...over,
});

describe("what the last sync saw in Anki", () => {
  afterEach(() => vi.useRealTimers());

  it("is nothing before a sync, and says so", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    expect(s.ankiSync()).toBeNull();
    expect(s.getWord(n.id)!.anki).toBeNull();
    expect(s.allWords()[0].anki).toBeNull();
  });

  it("keeps a card's state as Anki has it, a card elsewhere in Anki with its decks, and a card Anki does not have as nowhere", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T08:00:00.000Z"));
    const s = openStore(":memory:");
    const a = s.createWord(kitab);
    const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
    const c = s.createWord({ ...kitab, headword: "بَاب", english: "door" });
    const matched = s.replaceAnkiSync("Arabic MSA Core", {
      cards: [
        seen(a.id, { ord: 1, flag: 3, suspended: true, deck: "Arabic MSA Core::Lec 2", leech: true }),
        seen(a.id, { ord: 0, flag: 7, marked: true }),
      ],
      outside: [{ guid: c.id, deck: "Other" }, { guid: c.id, deck: "Archive" }, { guid: c.id, deck: "Other" }, { guid: "a-stranger", deck: "Other" }],
    });
    expect(matched).toBe(1);
    expect(s.ankiSync()).toEqual({ root: "Arabic MSA Core", syncedAt: "2026-11-10T08:00:00.000Z" });
    const expected = {
      inDeck: true, modified: 1_700_000_000, leech: true, marked: false,
      cards: [
        { ord: 0, flag: 7, suspended: false, deck: "Arabic MSA Core" },
        { ord: 1, flag: 3, suspended: true, deck: "Arabic MSA Core::Lec 2" },
      ],
    };
    expect(s.getWord(a.id)!.anki).toEqual(expected);
    expect(s.getWord(b.id)!.anki).toEqual({ inDeck: false, elsewhere: [] });
    expect(s.getWord(c.id)!.anki).toEqual({ inDeck: false, elsewhere: ["Archive", "Other"] });
    expect(Object.fromEntries(s.allWords().map((n) => [n.id, n.anki]))).toEqual({
      [a.id]: expected, [b.id]: { inDeck: false, elsewhere: [] }, [c.id]: { inDeck: false, elsewhere: ["Archive", "Other"] },
    });
  });

  it("is replaced as a whole by the next sync, and ignores what is not a word in Mufradat", () => {
    const s = openStore(":memory:");
    const a = s.createWord(kitab);
    const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
    s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(a.id, { flag: 7 })], outside: [{ guid: b.id, deck: "Other" }] });
    const matched = s.replaceAnkiSync("Another", { cards: [seen(b.id, { flag: 1 }), seen("a-stranger")], outside: [] });
    expect(matched).toBe(1);
    expect(s.ankiSync()!.root).toBe("Another");
    expect(s.getWord(a.id)!.anki).toEqual({ inDeck: false, elsewhere: [] });
    expect(s.getWord(b.id)!.anki).toMatchObject({ inDeck: true, cards: [{ flag: 1 }] });
  });

  it("changes nothing of the card, its approval or its edit times", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.setTags(n.id, ["lesson_1"]);
    s.approve(n.id);
    const before = { ...s.getWord(n.id)!, anki: null };
    s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(n.id, { flag: 7 })], outside: [] });
    expect({ ...s.getWord(n.id)!, anki: null }).toEqual(before);
    expect(s.getWord(n.id)!.status).toBe("approved");
  });

  it("goes with the card when it is deleted", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createWord(kitab);
      const m = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
      s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(n.id, { flag: 7 })], outside: [{ guid: m.id, deck: "Other" }] });
      s.deleteWord(n.id);
      s.deleteWord(m.id);
      s.close();
      const db = new Database(path.join(dir, "vocabulary.db"), { readonly: true });
      const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      expect([count("anki_notes"), count("anki_cards"), count("anki_outside")]).toEqual([0, 0, 0]);
      db.close();
    });
  });
});

describe("the decks the last sync found", () => {
  it("are those of the cards seen in Anki, each once, and none before a sync", () => {
    const s = openStore(":memory:");
    const a = s.createWord(kitab);
    expect(s.ankiDecks()).toEqual([]);
    const seen = (ord: number, deck: string) => ({ guid: a.id, ord, flag: 0, suspended: false, deck, modified: 0, leech: false, marked: false });
    s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(0, "Arabic MSA Core::Lec 3"), seen(1, "Arabic MSA Core::Lec 3")], outside: [] });
    expect(s.ankiDecks()).toEqual(["Arabic MSA Core::Lec 3"]);
    s.replaceAnkiSync("Arabic MSA Core", { cards: [], outside: [] });
    expect(s.ankiDecks()).toEqual([]);
  });
});

describe("changing a card in Anki from here", () => {
  afterEach(() => vi.useRealTimers());
  const tree = (cards: TreeCard[]) => ({ cards, outside: [] });

  it("keeps an edit with the card, one per card and field, the later one replacing the earlier, and an edit taken back gone", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    expect(n.ankiChanges).toEqual([]);
    s.requestAnkiChange(n.id, 0, "flag", 7);
    s.requestAnkiChange(n.id, 1, "flag", 1);
    s.requestAnkiChange(n.id, 0, "suspended", 1);
    s.requestAnkiChange(n.id, -1, "leech", 1);
    const replaced = s.requestAnkiChange(n.id, 0, "flag", 3);
    expect(replaced.ankiChanges).toEqual([
      { ord: -1, field: "leech", value: 1, waiting: true },
      { ord: 0, field: "flag", value: 3, waiting: true },
      { ord: 0, field: "suspended", value: 1, waiting: true },
      { ord: 1, field: "flag", value: 1, waiting: true },
    ]);
    expect(s.allWords()[0].ankiChanges).toEqual(replaced.ankiChanges);
    const back = s.requestAnkiChange(n.id, 0, "flag", null);
    expect(back.ankiChanges.map((e) => [e.ord, e.field])).toEqual([[-1, "leech"], [0, "suspended"], [1, "flag"]]);
    expect(() => s.requestAnkiChange("no-such-card", 0, "flag", 1)).toThrow("There is no such word.");
  });

  it("changes nothing of the card, its approval or its edit times", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.setTags(n.id, ["lesson_1"]);
    s.approve(n.id);
    const before = { ...s.getWord(n.id)!, ankiChanges: [] };
    s.requestAnkiChange(n.id, 0, "flag", 7);
    expect({ ...s.getWord(n.id)!, ankiChanges: [] }).toEqual(before);
    expect(s.getWord(n.id)!.status).toBe("approved");
  });

  it("lists what Anki has yet to take, each with an id of its own that a newer edit of the same thing replaces", () => {
    const s = openStore(":memory:");
    const a = s.createWord(kitab);
    const b = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
    s.requestAnkiChange(a.id, 0, "flag", 7);
    s.requestAnkiChange(b.id, -1, "leech", 1);
    const first = s.pendingAnkiChanges();
    expect(first.map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual(
      expect.arrayContaining([{ guid: a.id, ord: 0, field: "flag", value: 7 }, { guid: b.id, ord: -1, field: "leech", value: 1 }]),
    );
    expect(first).toHaveLength(2);
    expect(new Set(first.map((p) => p.id)).size).toBe(2);
    s.requestAnkiChange(a.id, 0, "flag", 2);
    const second = s.pendingAnkiChanges();
    const flagNow = second.find((p) => p.guid === a.id)!;
    expect(flagNow.value).toBe(2);
    expect(first.map((p) => p.id)).not.toContain(flagNow.id);
  });

  it("is done once Anki has taken it: no longer waiting, still counted until the next sync, and an old id takes nothing", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.requestAnkiChange(n.id, 0, "flag", 7);
    s.requestAnkiChange(n.id, 1, "flag", 1);
    const [old] = s.pendingAnkiChanges().filter((p) => p.ord === 0);
    s.requestAnkiChange(n.id, 0, "flag", 2);
    const [current] = s.pendingAnkiChanges().filter((p) => p.ord === 0);
    expect(s.markAnkiApplied([old.id, "not-an-id"])).toBe(0);
    expect(s.markAnkiApplied([current.id])).toBe(1);
    expect(s.markAnkiApplied([current.id])).toBe(0);
    expect(s.getWord(n.id)!.ankiChanges).toEqual([
      { ord: 0, field: "flag", value: 2, waiting: false },
      { ord: 1, field: "flag", value: 1, waiting: true },
    ]);
    expect(s.pendingAnkiChanges().map((p) => p.ord)).toEqual([1]);
  });

  it("is dropped by a sync once Anki has taken it, and kept while Anki has not", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.requestAnkiChange(n.id, 0, "flag", 7);
    s.requestAnkiChange(n.id, 1, "flag", 1);
    s.markAnkiApplied(s.pendingAnkiChanges().filter((p) => p.ord === 0).map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", tree([seen(n.id, { flag: 7 })]));
    expect(s.getWord(n.id)!.ankiChanges).toEqual([{ ord: 1, field: "flag", value: 1, waiting: true }]);
  });

  it("goes with the card when it is deleted, and comes back with a restored workspace", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createWord(kitab);
      const m = s.createWord({ ...kitab, headword: "قَلَم", english: "pen" });
      s.requestAnkiChange(n.id, 0, "flag", 7);
      s.requestAnkiChange(m.id, 0, "flag", 7);
      s.deleteWord(n.id);
      s.close();
      const db = new Database(path.join(dir, "vocabulary.db"), { readonly: true });
      expect((db.prepare("SELECT COUNT(*) AS n FROM anki_edits").get() as { n: number }).n).toBe(1);
      db.close();
    });
  });
});

describe("the workspace version", () => {
  function stamped(version: number, check: (dir: string) => void) {
    inTempDir((dir) => {
      const first = openStore(dir);
      first.createWord(kitab);
      first.close();
      const raw = new Database(path.join(dir, "vocabulary.db"));
      raw.pragma(`user_version = ${version}`);
      raw.close();
      check(dir);
    });
  }

  it("opens a workspace of this version, with its cards", () => {
    stamped(SCHEMA_VERSION, (dir) => {
      const again = openStore(dir);
      expect(again.allWords()).toHaveLength(1);
      again.close();
    });
  });

  it("refuses a workspace of another schema, newer or older, and says which", () => {
    for (const version of [SCHEMA_VERSION + 1, SCHEMA_VERSION - 1]) {
      stamped(version, (dir) => {
        expect(() => openStore(dir)).toThrow(`This workspace has schema ${version}; this Mufradat needs ${SCHEMA_VERSION}.`);
      });
    }
  });
});

describe("checking the workspace", () => {
  it("reports a healthy workspace as healthy", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.setAudio(n.id, "word", mp3);
    expect(s.check()).toEqual({ words: 1, approved: 0, integrity: "ok", missingAudio: [] });
  });

  it("reports a clip whose file is gone with its card and slot", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.setAudio(n.id, "word", mp3);
    fs.rmSync(audioPath(s.root, audioKey(mp3)));
    expect(s.check().missingAudio).toEqual([
      { noteId: n.id, headword: "كِتَاب", slot: "word", slotName: "word", key: audioKey(mp3) },
    ]);
  });

  it("names a form's clip by the form's label", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    const form = n.forms[0];
    s.setAudio(n.id, form.id, mp3);
    fs.rmSync(audioPath(s.root, audioKey(mp3)));
    expect(s.check().missingAudio.map((m) => [m.slot, m.slotName])).toEqual([[form.id, 'form "pl."']]);
  });

  it("counts the cards and the approved ones", () => {
    const s = openStore(":memory:");
    const n = s.createWord(kitab);
    s.createWord({ ...kitab, headword: "قَلَم", english: "pen", forms: [] });
    s.approve(n.id);
    expect(s.counts()).toEqual({ words: 2, approved: 1 });
  });
});
