import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { audioKey, audioPath } from "./audio";
import { missingParts } from "./missing";
import { openStore, type Store } from "./store";
import type { TreeCard } from "./anki-collection";

const mp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]);
const kitab = {
  lemma: "كِتَاب", english: "book", pos: "noun" as const, gender: "m", rank: 120,
  forms: [{ label: "pl.", arabic: "كُتُب" }],
};

const withExample = (s: Store) => {
  const n = s.createNote(kitab);
  return s.updateNote(n.id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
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
    const n = s.createNote(kitab);
    expect(n.status).toBe("draft");
    expect(n.lemmaSource).toBe("wiktionary");
    expect(n.hint).toBe("");
    expect(n.hintAr).toBe("");
    expect(n.forms.map((f) => [f.label, f.arabic])).toEqual([["pl.", "كُتُب"]]);
    expect(s.getNote(n.id)).toEqual(n);
  });

  it("refuses a second card for the same lemma and part of speech", () => {
    const s = openStore(":memory:");
    s.createNote(kitab);
    expect(() => s.createNote(kitab)).toThrow(/already/);
  });

  it("allows the same lemma as another part of speech", () => {
    const s = openStore(":memory:");
    s.createNote(kitab);
    expect(() => s.createNote({ ...kitab, pos: "verb" })).not.toThrow();
  });
});

describe("listing every card", () => {
  it("gives each card whole, with its forms and clips", () => {
    const s = openStore(":memory:");
    const book = s.createNote(kitab);
    const pen = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen", forms: [] });
    s.setAudio(book.id, book.forms[0].id, mp3, "tts");
    s.setAudioError(pen.id, "word", "Google rejected the credentials (401).");
    const all = s.allNotes();
    expect(all.map((n) => n.lemma).sort()).toEqual(["قَلَم", "كِتَاب"].sort());
    expect(all.find((n) => n.id === book.id)!.audio[book.forms[0].id].key).not.toBeNull();
    expect(all.find((n) => n.id === pen.id)!.audio.word.error).toMatch(/401/);
    expect(all).toContainEqual(s.getNote(book.id));
    expect(all).toContainEqual(s.getNote(pen.id));
  });

  it("is empty while there is no card", () => {
    expect(openStore(":memory:").allNotes()).toEqual([]);
  });
});

describe("editing a card", () => {
  it("keeps the ids of forms that are still listed and drops the rest", () => {
    const s = openStore(":memory:");
    const n = s.createNote({ ...kitab, forms: [{ label: "pl.", arabic: "كُتُب" }, { label: "dual", arabic: "كِتَابَانِ" }] });
    const [pl, dual] = n.forms;
    const edited = s.updateNote(n.id, {
      forms: [{ id: dual.id, label: "dual", arabic: "كِتَابَيْنِ" }, { label: "x", arabic: "كُتْب" }],
    });
    expect(edited.forms.map((f) => f.arabic)).toEqual(["كِتَابَيْنِ", "كُتْب"]);
    expect(edited.forms[0].id).toBe(dual.id);
    expect(edited.forms.some((f) => f.id === pl.id)).toBe(false);
  });

  it("marks what the user changed as the user's own", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const e = s.updateNote(n.id, { lemma: "الكِتَاب", example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    expect(e.lemmaSource).toBe("user");
    expect(e.exampleSource).toBe("user");
    expect(e.updatedAt >= n.updatedAt).toBe(true);
  });

  it("keeps a card that is not approved a draft, whatever it still lacks", () => {
    const s = openStore(":memory:");
    const n = s.createNote({ ...kitab, forms: [] });
    expect(s.updateNote(n.id, { hint: "paper", hintAr: "ليس كَتَب" }).status).toBe("draft");
    expect(s.getNote(n.id)!.hintAr).toBe("ليس كَتَب");
    s.updateNote(n.id, { example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    s.setAudio(n.id, "word", mp3, "tts");
    expect(s.setAudio(n.id, "example", mp3, "user").status).toBe("draft");
  });
});

describe("approving a card", () => {
  it("approves a valid card", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    const r = s.approve(n.id);
    expect(r).toMatchObject({ ok: true });
    expect(s.getNote(n.id)!.status).toBe("approved");
  });

  it("does not approve a card with a broken example and says why", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.updateNote(n.id, { example: "هٰذَا [كِتَابٌ] [جَمِيلٌ]" });
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/exactly one pair/);
    expect(s.getNote(n.id)!.status).not.toBe("approved");
  });

  it("does not approve a card with no meaning or a non-Arabic headword", () => {
    const s = openStore(":memory:");
    const n = s.createNote({ ...kitab, english: "", lemma: "book" });
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });

  it("needs a new approval after the card is edited", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.approve(n.id);
    expect(s.updateNote(n.id, { english: "a book" }).status).not.toBe("approved");
  });
});

describe("tagging a card", () => {
  it("keeps a card's tags, ascending, with the card", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    expect(n.tags).toEqual([]);
    expect(s.setTags(n.id, ["b", "a"]).tags).toEqual(["a", "b"]);
    expect(s.getNote(n.id)!.tags).toEqual(["a", "b"]);
    expect(s.allNotes()[0].tags).toEqual(["a", "b"]);
  });

  describe("the time the tags last changed", () => {
    afterEach(() => vi.useRealTimers());

    it("is unset until the tags change, then follows each real change and ignores a repeat", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const s = openStore(":memory:");
      const n = s.createNote(kitab);
      expect(n.tagsEditedAt).toBeNull();
      vi.setSystemTime(new Date("2026-11-02T10:00:00.000Z"));
      expect(s.setTags(n.id, ["b", "a"]).tagsEditedAt).toBe("2026-11-02T10:00:00.000Z");
      vi.setSystemTime(new Date("2026-11-03T10:00:00.000Z"));
      expect(s.setTags(n.id, ["a", "b"]).tagsEditedAt).toBe("2026-11-02T10:00:00.000Z");
      expect(s.setTags(n.id, ["a"]).tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
      expect(s.getNote(n.id)!.tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
      expect(s.allNotes()[0].tagsEditedAt).toBe("2026-11-03T10:00:00.000Z");
    });

    it("does not change when the card was edited", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-01T10:00:00.000Z"));
      const s = openStore(":memory:");
      const n = s.createNote(kitab);
      expect(s.setTags(n.id, ["a"]).updatedAt).toBe("2026-11-01T10:00:00.000Z");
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
      expect(tagged.updatedAt).toBe("2026-11-01T10:00:00.000Z");
    });
  });

  it("refuses an unknown card", () => {
    expect(() => openStore(":memory:").setTags("no-such-card", ["a"])).toThrow("There is no such card.");
  });
});

describe("audio", () => {
  const other = Buffer.from([0xff, 0xfb, 0x90, 0x00, 9, 9, 9, 9]);

  it("keys a clip by its content and flags it outdated when the Arabic changes", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const a = s.setAudio(n.id, "word", mp3, "tts");
    expect(a.audio.word.key).toMatch(/^[0-9a-f]{16}$/);
    expect(a.audio.word.outdated).toBe(false);
    const b = s.updateNote(n.id, { lemma: "الكِتَاب" });
    expect(b.audio.word.outdated).toBe(true);
    expect(b.audio.word.key).toBe(a.audio.word.key);
  });

  it("replaces a generated clip with an uploaded one", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setAudio(n.id, "word", mp3, "tts");
    const b = s.setAudio(n.id, "word", other, "user");
    expect(b.audio.word.source).toBe("user");
  });

  it("rejects bytes that are not MP3 and keeps the clip it had", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const a = s.setAudio(n.id, "word", mp3, "tts");
    expect(() => s.setAudio(n.id, "word", Buffer.from("hello"), "user")).toThrow(/not an MP3/);
    expect(() => s.setAudio(n.id, "word", Buffer.alloc(0), "user")).toThrow(/empty/);
    expect(s.getNote(n.id)!.audio.word.key).toBe(a.audio.word.key);
  });

  it("keeps a failure message with the card and the old clip beside it", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const a = s.setAudio(n.id, "word", mp3, "tts");
    const failed = s.setAudioError(n.id, "word", "Google rejected the credentials (401).");
    expect(failed.audio.word.error).toMatch(/401/);
    expect(failed.audio.word.key).toBe(a.audio.word.key);
    expect(s.setAudio(n.id, "word", other, "tts").audio.word.error).toBeNull();
  });

  it("gives every form its own clip and refuses slots from other cards", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const m = s.createNote({ ...kitab, lemma: "قَلَم" });
    const withForm = s.setAudio(n.id, n.forms[0].id, mp3, "tts");
    expect(withForm.audio[n.forms[0].id].key).not.toBeNull();
    expect(() => s.setAudio(m.id, n.forms[0].id, mp3, "tts")).toThrow(/slot/);
  });

  describe("removing a clip", () => {
    const approvedWithClips = () => {
      const s = openStore(":memory:");
      const n = s.createNote({ ...kitab, forms: [] });
      s.updateNote(n.id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
      s.setAudio(n.id, "word", mp3, "tts");
      s.setAudio(n.id, "example", other, "tts");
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
      const sibling = s.createNote({ ...kitab, lemma: "قَلَم", forms: [] });
      const key = s.setAudio(sibling.id, "word", mp3, "tts").audio.word.key!;
      s.removeAudio(id, "word");
      expect(fs.existsSync(audioPath(s.root, key))).toBe(true);
      expect(s.getNote(sibling.id)!.audio.word.key).toBe(key);
    });

    it("forgets a failure message together with the clip", () => {
      const { s, id } = approvedWithClips();
      s.setAudioError(id, "word", "Google rejected the credentials (401).");
      expect(s.removeAudio(id, "word").audio.word).toBeUndefined();
    });

    it("changes nothing when the slot has no clip", () => {
      const { s, id } = approvedWithClips();
      const empty = s.createNote({ ...kitab, lemma: "قَلَم", forms: [] });
      s.updateNote(empty.id, { example: "هٰذَا [قَلَمٌ] جَمِيلٌ", exampleEn: "this is a nice pen" });
      s.approve(empty.id);
      const before = s.getNote(empty.id)!;
      expect(s.removeAudio(empty.id, "word")).toEqual(before);
      expect(s.getNote(id)!.status).toBe("approved");
    });

    it("refuses a slot that belongs to another card", () => {
      const s = openStore(":memory:");
      const n = s.createNote(kitab);
      const m = s.createNote({ ...kitab, lemma: "قَلَم" });
      s.setAudio(n.id, n.forms[0].id, mp3, "tts");
      expect(() => s.removeAudio(m.id, n.forms[0].id)).toThrow("That audio slot does not belong to this card.");
      expect(s.getNote(n.id)!.audio[n.forms[0].id].key).not.toBeNull();
    });
  });

  it("keeps a failed example generation visible and clears it on success", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    expect(s.setExampleError(n.id, "Mistral is busy (429).").exampleError).toMatch(/429/);
    const ok = s.applyGeneratedExample(n.id, "هٰذَا [كِتَابٌ]", "this is a book");
    expect(ok.exampleError).toBeNull();
    expect(ok.exampleSource).toBe("mistral");
  });

  it("drops a failed example generation once you write an example yourself", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setExampleError(n.id, "Mistral's example was not saved. The sentence has words without a vowel mark: كِتَاب.");
    const written = s.updateNote(n.id, { example: "هٰذَا [كِتَابٌ] جَدِيدٌ" });
    expect(written.exampleError).toBeNull();
    expect(written.exampleSource).toBe("user");
  });
});

describe("deleting a card", () => {
  it("removes the card and leaves the other cards as they were", () => {
    const s = openStore(":memory:");
    const gone = s.createNote(kitab);
    const kept = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen", rank: 121 });
    s.setAudio(gone.id, "word", mp3, "tts");
    s.setAudio(kept.id, "word", mp3, "tts");
    s.deleteNote(gone.id);
    expect(s.getNote(gone.id)).toBeNull();
    expect(s.findNote(kitab.lemma, kitab.pos)).toBeNull();
    expect(s.allNotes().map((n) => n.id)).toEqual([kept.id]);
    expect(s.getNote(kept.id)!.audio.word.key).not.toBeNull();
  });

  it("leaves no form, clip or tag of the card behind in the workspace", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createNote(kitab);
      s.setAudio(n.id, "word", mp3, "tts");
      s.setAudioError(n.id, n.forms[0].id, "Google rejected the credentials (401).");
      s.setTags(n.id, ["a"]);
      s.deleteNote(n.id);
      s.close();
      const db = new Database(path.join(dir, "vocabulary.db"), { readonly: true });
      const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
      expect([count("notes"), count("forms"), count("audio"), count("note_tags"), count("tags_edited")]).toEqual([0, 0, 0, 0, 0]);
      db.close();
    });
  });

  it("lets the same word be started again from nothing", () => {
    const s = openStore(":memory:");
    const first = s.createNote(kitab);
    s.updateNote(first.id, { hint: "paper", hintAr: "ليس كَتَب", example: "هٰذَا [كِتَابٌ]", exampleEn: "this is a book" });
    s.setAudio(first.id, "word", mp3, "tts");
    s.deleteNote(first.id);
    const again = s.createNote(kitab);
    expect(again.id).not.toBe(first.id);
    expect(again).toMatchObject({ hint: "", hintAr: "", example: "", exampleEn: "", status: "draft", audio: {} });
  });

  it("does nothing for a card that is already gone", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.deleteNote(n.id);
    expect(() => s.deleteNote(n.id)).not.toThrow();
    expect(() => s.deleteNote("no-such-card")).not.toThrow();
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
      const n = s.createNote(kitab);
      s.setAudio(n.id, "word", bytes(1), "tts");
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
      const n = s.createNote(kitab);
      s.setAudio(n.id, "word", bytes(1), "tts");
      s.updateNote(n.id, { lemma: "كُتُب" });
      expect(s.getNote(n.id)!.audio.word.outdated).toBe(true);
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(true);
    });
  });

  it("finds the file that a replaced clip left behind and keeps the new one", () => {
    inWorkspace((s, dir) => {
      const n = s.createNote(kitab);
      s.setAudio(n.id, "word", bytes(1), "tts");
      s.setAudio(n.id, "word", bytes(2), "user");
      expect(s.deleteUnusedAudio()).toEqual({ files: 1, bytes: 8 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(false);
      expect(fs.existsSync(fileOf(dir, bytes(2)))).toBe(true);
      expect(s.getNote(n.id)!.audio.word.key).toBe(audioKey(bytes(2)));
    });
  });

  it("keeps a file that two clips share until neither has it", () => {
    inWorkspace((s, dir) => {
      const a = s.createNote(kitab);
      const b = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen", rank: 121 });
      s.setAudio(a.id, "word", bytes(1), "tts");
      s.setAudio(b.id, "word", bytes(1), "tts");
      s.removeAudio(a.id, "word");
      expect(s.deleteUnusedAudio()).toEqual({ files: 0, bytes: 0 });
      expect(fs.existsSync(fileOf(dir, bytes(1)))).toBe(true);
      s.removeAudio(b.id, "word");
      expect(s.deleteUnusedAudio()).toEqual({ files: 1, bytes: 8 });
    });
  });

  it("finds the files that a removed form and a deleted card left behind", () => {
    inWorkspace((s, dir) => {
      const n = s.createNote(kitab);
      s.setAudio(n.id, n.forms[0].id, bytes(3), "tts");
      s.setAudio(n.id, "word", bytes(4), "tts");
      s.updateNote(n.id, { forms: [] });
      expect(s.unusedAudio()).toEqual({ files: 1, bytes: 8 });
      s.deleteNote(n.id);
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
    const before = s.getNote(n.id)!;
    const suspended = s.suspend(n.id);
    expect(suspended).toMatchObject({ suspended: true, status: "approved", updatedAt: before.updatedAt });
    expect(suspended.ankiEdits).toEqual([{ ord: 0, field: "suspended", value: 1, waiting: true }, { ord: 1, field: "suspended", value: 1, waiting: true }]);
    expect(s.ankiPending().map((p) => [p.guid, p.ord, p.field, p.value])).toEqual([[n.id, 0, "suspended", 1], [n.id, 1, "suspended", 1]]);
  });

  it("unsuspends the word with an edit each, and it is the status it had before", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.approve(n.id);
    s.suspend(n.id);
    const back = s.unsuspend(n.id);
    expect(back).toMatchObject({ suspended: false, status: "approved" });
    expect(back.ankiEdits.map((e) => [e.ord, e.value, e.waiting])).toEqual([[0, 0, true], [1, 0, true]]);
  });

  it("says there is no such card", () => {
    const s = openStore(":memory:");
    expect(() => s.suspend("no-such-card")).toThrow(/no such card/i);
    expect(() => s.unsuspend("no-such-card")).toThrow(/no such card/i);
  });

  it("refuses to approve a suspended card", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.suspend(n.id);
    const r = s.approve(n.id);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/suspend/i);
    expect(s.getNote(n.id)!.status).toBe("draft");
  });

  it("keeps a card suspended while it is edited", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.suspend(n.id);
    expect(s.updateNote(n.id, { english: "a book" }).suspended).toBe(true);
    expect(s.setTags(n.id, ["a"]).suspended).toBe(true);
  });

  it("suspends only the cards a word will have: one for a word outside the thousand commonest", () => {
    const s = openStore(":memory:");
    const n = s.createNote({ ...kitab, rank: 2000 });
    expect(s.suspend(n.id).ankiEdits.map((e) => e.ord)).toEqual([0]);
  });

  it("stays suspended when Anki has taken the edits, and after the next sync shows the cards suspended", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.suspend(n.id);
    s.acknowledgeAnki(s.ankiPending().map((p) => p.id));
    expect(s.getNote(n.id)).toMatchObject({ suspended: true, ankiEdits: [{ waiting: false }, { waiting: false }] });
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getNote(n.id)).toMatchObject({ suspended: true, ankiEdits: [] });
  });

  it("keeps what Mufradat set for a word whose Anki cards are all outside the synced deck, which a sync cannot show, until they are inside it", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const away = { cards: [], outside: [{ guid: n.id, deck: "Other" }] };
    s.replaceAnkiSync("Arabic MSA Core", away);
    s.suspend(n.id);
    s.setAnkiEdit(n.id, 0, "flag", 7);
    s.acknowledgeAnki(s.ankiPending().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", away);
    expect(s.getNote(n.id)).toMatchObject({ suspended: true, anki: { inDeck: false, elsewhere: ["Other"] } });
    expect(s.getNote(n.id)!.ankiEdits.map((e) => [e.field, e.ord, e.waiting])).toEqual([["flag", 0, false], ["suspended", 0, false], ["suspended", 1, false]]);
    s.unsuspend(n.id);
    s.acknowledgeAnki(s.ankiPending().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", away);
    expect(s.getNote(n.id)!.suspended).toBe(false);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, false, false)));
    expect(s.getNote(n.id)).toMatchObject({ suspended: false, ankiEdits: [] });
  });

  it("goes by Anki alone once the word has a card inside the synced deck, whatever else it has outside it", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.suspend(n.id);
    s.acknowledgeAnki(s.ankiPending().map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", { cards: both(n.id, false, false), outside: [{ guid: n.id, deck: "Other" }] });
    expect(s.getNote(n.id)).toMatchObject({ suspended: false, ankiEdits: [] });
  });

  it("follows Anki: a word whose cards Anki suspends is suspended, and is free when Anki unsuspends them", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getNote(n.id)).toMatchObject({ suspended: true, status: "draft" });
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, false, false)));
    expect(s.getNote(n.id)!.suspended).toBe(false);
  });

  it("is not suspended when only some of its cards are, and a change made in Mufradat wins over what Anki showed", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, false)));
    expect(s.getNote(n.id)!.suspended).toBe(false);
    expect(s.suspend(n.id).suspended).toBe(true);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    s.unsuspend(n.id);
    s.replaceAnkiSync("Arabic MSA Core", tree(both(n.id, true, true)));
    expect(s.getNote(n.id)!.suspended).toBe(false);
  });
});

const seen = (guid: string, over: Partial<TreeCard> = {}): TreeCard => ({
  guid, ord: 0, flag: 0, suspended: false, deck: "Arabic MSA Core", modified: 1_700_000_000, leech: false, marked: false, ...over,
});

describe("what the last sync saw in Anki", () => {
  afterEach(() => vi.useRealTimers());

  it("is nothing before a sync, and says so", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    expect(s.ankiSync()).toBeNull();
    expect(s.getNote(n.id)!.anki).toBeNull();
    expect(s.allNotes()[0].anki).toBeNull();
  });

  it("keeps a card's state as Anki has it, a card elsewhere in Anki with its decks, and a card Anki does not have as nowhere", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T08:00:00.000Z"));
    const s = openStore(":memory:");
    const a = s.createNote(kitab);
    const b = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen" });
    const c = s.createNote({ ...kitab, lemma: "بَاب", english: "door" });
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
    expect(s.getNote(a.id)!.anki).toEqual(expected);
    expect(s.getNote(b.id)!.anki).toEqual({ inDeck: false, elsewhere: [] });
    expect(s.getNote(c.id)!.anki).toEqual({ inDeck: false, elsewhere: ["Archive", "Other"] });
    expect(Object.fromEntries(s.allNotes().map((n) => [n.id, n.anki]))).toEqual({
      [a.id]: expected, [b.id]: { inDeck: false, elsewhere: [] }, [c.id]: { inDeck: false, elsewhere: ["Archive", "Other"] },
    });
  });

  it("is replaced as a whole by the next sync, and ignores what is not a word in Mufradat", () => {
    const s = openStore(":memory:");
    const a = s.createNote(kitab);
    const b = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen" });
    s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(a.id, { flag: 7 })], outside: [{ guid: b.id, deck: "Other" }] });
    const matched = s.replaceAnkiSync("Another", { cards: [seen(b.id, { flag: 1 }), seen("a-stranger")], outside: [] });
    expect(matched).toBe(1);
    expect(s.ankiSync()!.root).toBe("Another");
    expect(s.getNote(a.id)!.anki).toEqual({ inDeck: false, elsewhere: [] });
    expect(s.getNote(b.id)!.anki).toMatchObject({ inDeck: true, cards: [{ flag: 1 }] });
  });

  it("changes nothing of the card, its approval or its edit times", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.setTags(n.id, ["lesson_1"]);
    s.approve(n.id);
    const before = { ...s.getNote(n.id)!, anki: null };
    s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(n.id, { flag: 7 })], outside: [] });
    expect({ ...s.getNote(n.id)!, anki: null }).toEqual(before);
    expect(s.getNote(n.id)!.status).toBe("approved");
  });

  it("goes with the card when it is deleted", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createNote(kitab);
      const m = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen" });
      s.replaceAnkiSync("Arabic MSA Core", { cards: [seen(n.id, { flag: 7 })], outside: [{ guid: m.id, deck: "Other" }] });
      s.deleteNote(n.id);
      s.deleteNote(m.id);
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
    const a = s.createNote(kitab);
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
    const n = s.createNote(kitab);
    expect(n.ankiEdits).toEqual([]);
    s.setAnkiEdit(n.id, 0, "flag", 7);
    s.setAnkiEdit(n.id, 1, "flag", 1);
    s.setAnkiEdit(n.id, 0, "suspended", 1);
    s.setAnkiEdit(n.id, -1, "leech", 1);
    const replaced = s.setAnkiEdit(n.id, 0, "flag", 3);
    expect(replaced.ankiEdits).toEqual([
      { ord: -1, field: "leech", value: 1, waiting: true },
      { ord: 0, field: "flag", value: 3, waiting: true },
      { ord: 0, field: "suspended", value: 1, waiting: true },
      { ord: 1, field: "flag", value: 1, waiting: true },
    ]);
    expect(s.allNotes()[0].ankiEdits).toEqual(replaced.ankiEdits);
    const back = s.setAnkiEdit(n.id, 0, "flag", null);
    expect(back.ankiEdits.map((e) => [e.ord, e.field])).toEqual([[-1, "leech"], [0, "suspended"], [1, "flag"]]);
    expect(() => s.setAnkiEdit("no-such-card", 0, "flag", 1)).toThrow("There is no such card.");
  });

  it("changes nothing of the card, its approval or its edit times", () => {
    const s = openStore(":memory:");
    const n = withExample(s);
    s.setTags(n.id, ["lesson_1"]);
    s.approve(n.id);
    const before = { ...s.getNote(n.id)!, ankiEdits: [] };
    s.setAnkiEdit(n.id, 0, "flag", 7);
    expect({ ...s.getNote(n.id)!, ankiEdits: [] }).toEqual(before);
    expect(s.getNote(n.id)!.status).toBe("approved");
  });

  it("lists what Anki has yet to take, each with an id of its own that a newer edit of the same thing replaces", () => {
    const s = openStore(":memory:");
    const a = s.createNote(kitab);
    const b = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen" });
    s.setAnkiEdit(a.id, 0, "flag", 7);
    s.setAnkiEdit(b.id, -1, "leech", 1);
    const first = s.ankiPending();
    expect(first.map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual(
      expect.arrayContaining([{ guid: a.id, ord: 0, field: "flag", value: 7 }, { guid: b.id, ord: -1, field: "leech", value: 1 }]),
    );
    expect(first).toHaveLength(2);
    expect(new Set(first.map((p) => p.id)).size).toBe(2);
    s.setAnkiEdit(a.id, 0, "flag", 2);
    const second = s.ankiPending();
    const flagNow = second.find((p) => p.guid === a.id)!;
    expect(flagNow.value).toBe(2);
    expect(first.map((p) => p.id)).not.toContain(flagNow.id);
  });

  it("is done once Anki has taken it: no longer waiting, still counted until the next sync, and an old id takes nothing", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setAnkiEdit(n.id, 0, "flag", 7);
    s.setAnkiEdit(n.id, 1, "flag", 1);
    const [old] = s.ankiPending().filter((p) => p.ord === 0);
    s.setAnkiEdit(n.id, 0, "flag", 2);
    const [current] = s.ankiPending().filter((p) => p.ord === 0);
    expect(s.acknowledgeAnki([old.id, "not-an-id"])).toBe(0);
    expect(s.acknowledgeAnki([current.id])).toBe(1);
    expect(s.acknowledgeAnki([current.id])).toBe(0);
    expect(s.getNote(n.id)!.ankiEdits).toEqual([
      { ord: 0, field: "flag", value: 2, waiting: false },
      { ord: 1, field: "flag", value: 1, waiting: true },
    ]);
    expect(s.ankiPending().map((p) => p.ord)).toEqual([1]);
  });

  it("is dropped by a sync once Anki has taken it, and kept while Anki has not", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setAnkiEdit(n.id, 0, "flag", 7);
    s.setAnkiEdit(n.id, 1, "flag", 1);
    s.acknowledgeAnki(s.ankiPending().filter((p) => p.ord === 0).map((p) => p.id));
    s.replaceAnkiSync("Arabic MSA Core", tree([seen(n.id, { flag: 7 })]));
    expect(s.getNote(n.id)!.ankiEdits).toEqual([{ ord: 1, field: "flag", value: 1, waiting: true }]);
  });

  it("goes with the card when it is deleted, and comes back with a restored workspace", () => {
    inTempDir((dir) => {
      const s = openStore(dir);
      const n = s.createNote(kitab);
      const m = s.createNote({ ...kitab, lemma: "قَلَم", english: "pen" });
      s.setAnkiEdit(n.id, 0, "flag", 7);
      s.setAnkiEdit(m.id, 0, "flag", 7);
      s.deleteNote(n.id);
      s.close();
      const db = new Database(path.join(dir, "vocabulary.db"), { readonly: true });
      expect((db.prepare("SELECT COUNT(*) AS n FROM anki_edits").get() as { n: number }).n).toBe(1);
      db.close();
    });
  });
});

describe("the workspace version", () => {
  function reopenedAfter(change: string, version: number, use: (again: Store, id: string) => void) {
    inTempDir((dir) => {
      const first = openStore(dir);
      const card = first.createNote(kitab);
      first.close();
      const raw = new Database(path.join(dir, "vocabulary.db"));
      raw.exec(change);
      raw.pragma(`user_version = ${version}`);
      raw.close();
      const again = openStore(dir);
      use(again, card.id);
      again.close();
    });
  }

  it("refuses a workspace written by a newer version", () => {
    inTempDir((dir) => {
      const raw = new Database(path.join(dir, "vocabulary.db"));
      raw.pragma("user_version = 99");
      raw.close();
      expect(() => openStore(dir)).toThrow("This workspace was written by a newer Mufradat.");
    });
  });

  it("opens a workspace from before the version existed and keeps its cards", () => {
    reopenedAfter("", 0, (again, id) => expect(again.getNote(id)?.lemma).toBe("كِتَاب"));
  });

  it("opens a database made before the Arabic hint and gives its cards an empty one", () => {
    reopenedAfter("ALTER TABLE notes DROP COLUMN hint_ar", 2, (again, id) => {
      expect(again.getNote(id)!.hintAr).toBe("");
      expect(again.updateNote(id, { hintAr: "ليس كَتَب" }).hintAr).toBe("ليس كَتَب");
    });
  });

  it("opens a database made before edits to Anki and gives its cards none", () => {
    reopenedAfter("DROP TABLE anki_edits", 6, (again, id) => {
      expect(again.getNote(id)!.ankiEdits).toEqual([]);
      expect(again.setAnkiEdit(id, 0, "flag", 7).ankiEdits).toHaveLength(1);
    });
  });

  it("opens a database made before the Anki sync and gives its cards nothing seen in Anki", () => {
    reopenedAfter("DROP TABLE anki_outside; DROP TABLE anki_cards; DROP TABLE anki_notes; DROP TABLE anki_sync", 5, (again, id) => {
      expect(again.ankiSync()).toBeNull();
      expect(again.getNote(id)!.anki).toBeNull();
      expect(again.replaceAnkiSync("Arabic MSA Core", { cards: [seen(id)], outside: [] })).toBe(1);
    });
  });

  it("opens a database made before the tag edit time and gives its cards none", () => {
    reopenedAfter("DROP TABLE tags_edited", 4, (again, id) => {
      expect(again.getNote(id)!.tagsEditedAt).toBeNull();
      expect(again.setTags(id, ["a"]).tagsEditedAt).not.toBeNull();
    });
  });

  it("opens a database made before tags and gives its cards no tags", () => {
    reopenedAfter("DROP TABLE note_tags", 1, (again, id) => {
      expect(again.getNote(id)!.tags).toEqual([]);
      expect(again.setTags(id, ["a"]).tags).toEqual(["a"]);
    });
  });
});

describe("checking the workspace", () => {
  it("reports a healthy workspace as healthy", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setAudio(n.id, "word", mp3, "tts");
    expect(s.check()).toEqual({ cards: 1, approved: 0, integrity: "ok", missingAudio: [] });
  });

  it("reports a clip whose file is gone with its card and slot", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.setAudio(n.id, "word", mp3, "tts");
    fs.rmSync(audioPath(s.root, audioKey(mp3)));
    expect(s.check().missingAudio).toEqual([
      { noteId: n.id, lemma: "كِتَاب", slot: "word", slotName: "word", key: audioKey(mp3) },
    ]);
  });

  it("names a form's clip by the form's label", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    const form = n.forms[0];
    s.setAudio(n.id, form.id, mp3, "tts");
    fs.rmSync(audioPath(s.root, audioKey(mp3)));
    expect(s.check().missingAudio.map((m) => [m.slot, m.slotName])).toEqual([[form.id, 'form "pl."']]);
  });

  it("counts the cards and the approved ones", () => {
    const s = openStore(":memory:");
    const n = s.createNote(kitab);
    s.createNote({ ...kitab, lemma: "قَلَم", english: "pen", forms: [] });
    s.approve(n.id);
    expect(s.counts()).toEqual({ cards: 2, approved: 1 });
  });
});
