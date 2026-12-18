import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { audioFiles, audioKey, audioPath, mp3Problem, slotLabel, slotText, type AudioFile } from "./audio";
import { NotFound, Refused } from "./errors";
import { approvalProblems } from "./validate";
import type { TreeCard } from "./anki/collection";
import { ankiView } from "./anki/view";
import type { AnkiChange, AnkiChangeField, AnkiState, Clip, Form, Word, WordEdit, NewWord, POS, Slot, WorkspaceCheck } from "./types";

export const SCHEMA_VERSION = 9;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS words (
  id TEXT PRIMARY KEY,
  headword TEXT NOT NULL,
  english TEXT NOT NULL,
  pos TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '',
  root TEXT NOT NULL DEFAULT '',
  verb_form TEXT NOT NULL DEFAULT '',
  hint_en TEXT NOT NULL DEFAULT '',
  hint_ar TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  example_en TEXT NOT NULL DEFAULT '',
  example_error TEXT,
  rank INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1)),
  created_at TEXT NOT NULL,
  edited_at TEXT NOT NULL,
  UNIQUE (headword, pos)
);
CREATE INDEX IF NOT EXISTS words_rank ON words(rank);
CREATE INDEX IF NOT EXISTS words_approved ON words(approved);
CREATE INDEX IF NOT EXISTS words_headword ON words(headword);
CREATE TABLE IF NOT EXISTS forms (
  id TEXT PRIMARY KEY,
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  label TEXT NOT NULL,
  arabic TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS forms_word ON forms(word_id);
CREATE TABLE IF NOT EXISTS audio (
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  key TEXT,
  text TEXT NOT NULL DEFAULT '',
  error TEXT,
  PRIMARY KEY (word_id, slot)
);
CREATE TABLE IF NOT EXISTS word_tags (
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (word_id, tag)
);
CREATE TABLE IF NOT EXISTS tags_edited (
  word_id TEXT PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
  edited_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reset_words (
  headword TEXT NOT NULL,
  pos TEXT NOT NULL,
  id TEXT NOT NULL,
  PRIMARY KEY (headword, pos)
);
CREATE TABLE IF NOT EXISTS anki_sync (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  root TEXT NOT NULL,
  synced_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS anki_notes (
  word_id TEXT PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
  modified INTEGER NOT NULL,
  leech INTEGER NOT NULL,
  marked INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS anki_changes (
  id TEXT PRIMARY KEY,
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  field TEXT NOT NULL CHECK (field IN ('flag', 'suspended', 'leech')),
  value INTEGER NOT NULL,
  applied INTEGER NOT NULL DEFAULT 0,
  UNIQUE (word_id, ord, field)
);
CREATE TABLE IF NOT EXISTS anki_cards (
  word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  flag INTEGER NOT NULL,
  suspended INTEGER NOT NULL,
  deck TEXT NOT NULL,
  PRIMARY KEY (word_id, ord)
);
`;

interface StoredWord {
  id: string; headword: string; english: string; pos: POS; gender: string; root: string;
  verb_form: string; hint_en: string; hint_ar: string; example: string; example_en: string; example_error: string | null;
  rank: number; approved: number; created_at: string; edited_at: string;
}

interface AnkiNoteRow { word_id: string; modified: number; leech: number; marked: number }
interface AnkiCardRow { word_id: string; ord: number; flag: number; suspended: number; deck: string }

interface AnkiChangeRow { word_id: string; ord: number; field: AnkiChangeField; value: number; applied: number }

interface ClipRow {
  slot: string; key: string | null; text: string; error: string | null;
}

const EDITED_COLUMNS = [
  ["english", "english"], ["pos", "pos"], ["gender", "gender"], ["root", "root"], ["verbForm", "verb_form"],
  ["hintEn", "hint_en"], ["hintAr", "hint_ar"], ["example", "example"], ["exampleEn", "example_en"],
] as const;

export function openStore(dir: string) {
  const memory = dir === ":memory:";
  const root = memory ? fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-")) : dir;
  fs.mkdirSync(root, { recursive: true });
  const db = new Database(memory ? ":memory:" : path.join(root, "vocabulary.db"));
  const found = db.pragma("user_version", { simple: true }) as number;
  if (found !== 0 && found !== SCHEMA_VERSION) {
    db.close();
    throw new Error(`This workspace has schema ${found}; this Mufradat needs ${SCHEMA_VERSION}.`);
  }
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  if (found === 0) db.pragma(`user_version = ${SCHEMA_VERSION}`);

  const now = () => new Date().toISOString();

  /** Null until a sync has run; after one, a word of which Anki has no Anki card has none. */
  const ankiState = (synced: boolean, held: AnkiNoteRow | undefined, cards: AnkiCardRow[]): AnkiState | null =>
    synced
      ? {
          modified: held?.modified ?? 0, leech: held?.leech === 1, marked: held?.marked === 1,
          cards: cards.map((c) => ({ ord: c.ord, flag: c.flag, suspended: c.suspended === 1, deck: c.deck })),
        }
      : null;

  const ankiChange = (r: AnkiChangeRow): AnkiChange => ({ ord: r.ord, field: r.field, value: r.value, waiting: r.applied === 0 });

  function build(row: StoredWord, forms: Form[], clips: ClipRow[], tags: string[], tagsEditedAt: string | null, seen: AnkiState | null, changes: AnkiChange[]): Word {
    const text = { headword: row.headword, example: row.example, forms };
    const audio: Record<Slot, Clip> = {};
    for (const c of clips) {
      const spoken = slotText(text, c.slot);
      if (spoken === undefined) continue;
      audio[c.slot] = { key: c.key, text: c.text, error: c.error, outdated: c.key !== null && c.text !== spoken };
    }
    return {
      id: row.id, headword: row.headword, english: row.english, pos: row.pos, gender: row.gender,
      root: row.root, verbForm: row.verb_form, hintEn: row.hint_en, hintAr: row.hint_ar, example: row.example,
      exampleEn: row.example_en, exampleError: row.example_error, rank: row.rank,
      approved: row.approved === 1,
      createdAt: row.created_at, editedAt: row.edited_at, tagsEditedAt, forms, audio, tags,
      anki: ankiView({ rank: row.rank, editedAt: row.edited_at, tagsEditedAt, seen, changes }),
    };
  }

  function getWord(id: string): Word | null {
    const row = db.prepare("SELECT * FROM words WHERE id = ?").get(id) as StoredWord | undefined;
    if (!row) return null;
    const forms = db.prepare("SELECT id, label, arabic FROM forms WHERE word_id = ? ORDER BY ord").all(id) as Form[];
    const clips = db.prepare("SELECT slot, key, text, error FROM audio WHERE word_id = ?").all(id) as ClipRow[];
    const tags = (db.prepare("SELECT tag FROM word_tags WHERE word_id = ? ORDER BY tag").all(id) as { tag: string }[]).map((r) => r.tag);
    const edited = db.prepare("SELECT edited_at FROM tags_edited WHERE word_id = ?").get(id) as { edited_at: string } | undefined;
    const anki = ankiState(
      db.prepare("SELECT 1 FROM anki_sync").get() !== undefined,
      db.prepare("SELECT * FROM anki_notes WHERE word_id = ?").get(id) as AnkiNoteRow | undefined,
      db.prepare("SELECT * FROM anki_cards WHERE word_id = ? ORDER BY ord").all(id) as AnkiCardRow[],
    );
    const ankiChanges = (db.prepare("SELECT * FROM anki_changes WHERE word_id = ? ORDER BY ord, field").all(id) as AnkiChangeRow[]).map(ankiChange);
    return build(row, forms, clips, tags, edited?.edited_at ?? null, anki, ankiChanges);
  }

  function allWords(): Word[] {
    const group = <T extends { word_id: string }>(rows: T[]) => {
      const byWord = new Map<string, T[]>();
      for (const r of rows) {
        const list = byWord.get(r.word_id);
        if (list) list.push(r);
        else byWord.set(r.word_id, [r]);
      }
      return byWord;
    };
    const forms = group(db.prepare("SELECT word_id, id, label, arabic FROM forms ORDER BY ord").all() as (Form & { word_id: string })[]);
    const clips = group(db.prepare("SELECT word_id, slot, key, text, error FROM audio").all() as (ClipRow & { word_id: string })[]);
    const tags = group(db.prepare("SELECT word_id, tag FROM word_tags ORDER BY tag").all() as { word_id: string; tag: string }[]);
    const tagsEdited = new Map(
      (db.prepare("SELECT word_id, edited_at FROM tags_edited").all() as { word_id: string; edited_at: string }[]).map((r) => [r.word_id, r.edited_at]),
    );
    const synced = db.prepare("SELECT 1 FROM anki_sync").get() !== undefined;
    const ankiNotes = new Map((db.prepare("SELECT * FROM anki_notes").all() as AnkiNoteRow[]).map((r) => [r.word_id, r]));
    const ankiCards = group(db.prepare("SELECT * FROM anki_cards ORDER BY ord").all() as AnkiCardRow[]);
    const ankiChanges = group(db.prepare("SELECT * FROM anki_changes ORDER BY ord, field").all() as AnkiChangeRow[]);
    return (db.prepare("SELECT * FROM words").all() as StoredWord[]).map((row) =>
      build(
        row,
        (forms.get(row.id) ?? []).map(({ id, label, arabic }) => ({ id, label, arabic })),
        clips.get(row.id) ?? [],
        (tags.get(row.id) ?? []).map((t) => t.tag),
        tagsEdited.get(row.id) ?? null,
        ankiState(synced, ankiNotes.get(row.id), ankiCards.get(row.id) ?? []),
        (ankiChanges.get(row.id) ?? []).map(ankiChange),
      ),
    );
  }

  function createWord(input: NewWord): Word {
    const existing = db
      .prepare("SELECT 1 FROM words WHERE headword = ? AND pos = ?")
      .get(input.headword, input.pos);
    if (existing) throw new Refused(`There is already a word ${input.headword} (${input.pos}).`);
    const kept = db.prepare("SELECT id FROM reset_words WHERE headword = ? AND pos = ?").get(input.headword, input.pos) as { id: string } | undefined;
    const id = kept?.id ?? randomUUID();
    const t = now();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO words (id, headword, english, pos, gender, root, verb_form, rank, approved, created_at, edited_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(id, input.headword, input.english, input.pos, input.gender ?? "", input.root ?? "",
        input.verbForm ?? "", input.rank ?? 0, t, t);
      (input.forms ?? []).forEach((f, i) =>
        db.prepare("INSERT INTO forms (id, word_id, ord, label, arabic) VALUES (?, ?, ?, ?, ?)")
          .run(randomUUID(), id, i, f.label, f.arabic),
      );
      db.prepare("DELETE FROM reset_words WHERE headword = ? AND pos = ?").run(input.headword, input.pos);
    })();
    return getWord(id)!;
  }

  /** Records a change: bumps the timestamp and takes the word back from "approved". */
  function touch(id: string): Word {
    db.prepare("UPDATE words SET approved = 0, edited_at = ? WHERE id = ?").run(now(), id);
    return getWord(id)!;
  }

  function need(id: unknown): Word {
    const n = typeof id === "string" ? getWord(id) : null;
    if (!n) throw new NotFound("There is no such word.");
    return n;
  }

  function updateWord(id: string, edit: WordEdit): Word {
    const before = need(id);
    db.transaction(() => {
      const set = (column: string, value: string | null) =>
        db.prepare(`UPDATE words SET ${column} = ? WHERE id = ?`).run(value, id);
      if (edit.headword !== undefined && edit.headword !== before.headword) set("headword", edit.headword);
      for (const [field, column] of EDITED_COLUMNS) {
        const value = edit[field];
        if (value !== undefined) set(column, value);
      }
      const exampleChanged = edit.example !== undefined && edit.example !== before.example;
      if (exampleChanged) set("example_error", null);
      if (edit.forms) {
        const keep = new Set(edit.forms.map((f) => f.id).filter(Boolean));
        for (const f of before.forms) {
          if (keep.has(f.id)) continue;
          db.prepare("DELETE FROM forms WHERE id = ?").run(f.id);
          db.prepare("DELETE FROM audio WHERE word_id = ? AND slot = ?").run(id, f.id);
        }
        edit.forms.forEach((f, i) => {
          if (f.id && before.forms.some((b) => b.id === f.id)) {
            db.prepare("UPDATE forms SET ord = ?, label = ?, arabic = ? WHERE id = ?").run(i, f.label, f.arabic, f.id);
          } else {
            db.prepare("INSERT INTO forms (id, word_id, ord, label, arabic) VALUES (?, ?, ?, ?, ?)")
              .run(randomUUID(), id, i, f.label, f.arabic);
          }
        });
      }
    })();
    return touch(id);
  }

  /** Replaces the tags. A real change is stamped in tags_edited so the export can tell Anki; edited_at and approval stay. */
  function setTags(id: string, tags: readonly string[]): Word {
    const before = new Set(need(id).tags);
    const after = [...new Set(tags)];
    if (after.length === before.size && after.every((tag) => before.has(tag))) return getWord(id)!;
    const insert = db.prepare("INSERT INTO word_tags (word_id, tag) VALUES (?, ?)");
    db.transaction(() => {
      db.prepare("DELETE FROM word_tags WHERE word_id = ?").run(id);
      for (const tag of after) insert.run(id, tag);
      db.prepare("INSERT INTO tags_edited (word_id, edited_at) VALUES (?, ?) ON CONFLICT (word_id) DO UPDATE SET edited_at = excluded.edited_at").run(id, now());
    })();
    return getWord(id)!;
  }

  function needSlot(n: Word, slot: Slot): string {
    const text = slotText(n, slot);
    if (text === undefined) throw new Refused("That clip does not belong to this word.");
    return text;
  }

  /** Stores a clip for the word, the example or one form. Failures leave the previous clip alone. */
  function setAudio(id: string, slot: Slot, bytes: Uint8Array): Word {
    const text = needSlot(need(id), slot);
    const problem = mp3Problem(bytes);
    if (problem) throw new Refused(problem);
    const key = audioKey(bytes);
    const file = audioPath(root, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
    db.prepare(
      `INSERT INTO audio (word_id, slot, key, text, error) VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT (word_id, slot) DO UPDATE SET key = excluded.key, text = excluded.text, error = NULL`,
    ).run(id, slot, key, text);
    return touch(id);
  }

  function removeAudio(id: string, slot: Slot): Word {
    const n = need(id);
    needSlot(n, slot);
    if (!n.audio[slot]?.key) return n;
    db.prepare("DELETE FROM audio WHERE word_id = ? AND slot = ?").run(id, slot);
    return touch(id);
  }

  /** Remembers why a generation failed, so the word still shows it later. */
  function setAudioError(id: string, slot: Slot, message: string): Word {
    need(id);
    db.prepare(
      `INSERT INTO audio (word_id, slot, error) VALUES (?, ?, ?)
       ON CONFLICT (word_id, slot) DO UPDATE SET error = excluded.error`,
    ).run(id, slot, message);
    return getWord(id)!;
  }

  function setExampleError(id: string, message: string | null): Word {
    need(id);
    db.prepare("UPDATE words SET example_error = ? WHERE id = ?").run(message, id);
    return getWord(id)!;
  }

  /** Stores a validated example from Mistral. */
  function applyGeneratedExample(id: string, example: string, exampleEn: string): Word {
    need(id);
    db.prepare("UPDATE words SET example = ?, example_en = ?, example_error = NULL WHERE id = ?")
      .run(example, exampleEn, id);
    return touch(id);
  }

  function approve(id: string): { ok: true; word: Word } | { ok: false; errors: string[] } {
    const before = need(id);
    if (before.anki.suspended) return { ok: false, errors: ["Unsuspend the word before approving it."] };
    const errors = approvalProblems(before);
    if (errors.length > 0) return { ok: false, errors };
    db.prepare("UPDATE words SET approved = 1, edited_at = ? WHERE id = ?").run(now(), id);
    return { ok: true, word: getWord(id)! };
  }

  /** Suspends or unsuspends the word in Anki, one edit per Anki card, which the add-on applies. Nothing about the word itself changes. */
  function setSuspended(id: string, value: number | null): Word {
    const word = need(id);
    db.transaction(() => {
      for (const { ord } of word.anki.cards) requestAnkiChange(id, ord, "suspended", value);
    })();
    return getWord(id)!;
  }

  const suspend = (id: string): Word => setSuspended(id, 1);
  const unsuspend = (id: string): Word => setSuspended(id, 0);

  /** What the last sync saw: when, and under which root deck. Null before the first. */
  function ankiSync(): { root: string; syncedAt: string } | null {
    const row = db.prepare("SELECT root, synced_at FROM anki_sync").get() as { root: string; synced_at: string } | undefined;
    return row ? { root: row.root, syncedAt: row.synced_at } : null;
  }

  /** Replaces everything seen in Anki by what this sync read. What is not a word in Mufradat is ignored; returns how many words Anki has. */
  function replaceAnkiSync(root: string, cards: TreeCard[]): number {
    const known = new Set((db.prepare("SELECT id FROM words").all() as { id: string }[]).map((r) => r.id));
    const matched = new Set<string>();
    const insertAnkiNote = db.prepare("INSERT INTO anki_notes (word_id, modified, leech, marked) VALUES (?, ?, ?, ?)");
    const insertAnkiCard = db.prepare("INSERT OR REPLACE INTO anki_cards (word_id, ord, flag, suspended, deck) VALUES (?, ?, ?, ?, ?)");
    db.transaction(() => {
      for (const table of ["anki_cards", "anki_notes", "anki_sync"]) db.prepare(`DELETE FROM ${table}`).run();
      db.prepare("INSERT INTO anki_sync (id, root, synced_at) VALUES (1, ?, ?)").run(root, now());
      for (const c of cards) {
        if (!known.has(c.guid)) continue;
        if (!matched.has(c.guid)) {
          insertAnkiNote.run(c.guid, c.modified, c.leech ? 1 : 0, c.marked ? 1 : 0);
          matched.add(c.guid);
        }
        insertAnkiCard.run(c.guid, c.ord, c.flag, c.suspended ? 1 : 0, c.deck);
      }
      // What Anki now shows replaces the changes it has taken.
      db.prepare("DELETE FROM anki_changes WHERE applied = 1").run();
    })();
    return matched.size;
  }

  /** Sets what Anki should have for an Anki card (or, with ord -1, for the word's leech tag), or takes the edit back with null. It is not a change to the word. */
  function requestAnkiChange(id: string, ord: number, field: AnkiChangeField, value: number | null): Word {
    need(id);
    db.transaction(() => {
      db.prepare("DELETE FROM anki_changes WHERE word_id = ? AND ord = ? AND field = ?").run(id, ord, field);
      if (value !== null) {
        db.prepare("INSERT INTO anki_changes (id, word_id, ord, field, value, applied) VALUES (?, ?, ?, ?, ?, 0)")
          .run(randomUUID(), id, ord, field, value);
      }
    })();
    return getWord(id)!;
  }

  /** The edits Anki has yet to take, each under an id that only that edit has; guid is the word's id, which the package carries as the guid of the Anki note. */
  function pendingAnkiChanges(): { id: string; guid: string; ord: number; field: AnkiChangeField; value: number }[] {
    return db.prepare("SELECT id, word_id AS guid, ord, field, value FROM anki_changes WHERE applied = 0 ORDER BY word_id, ord, field").all() as
      { id: string; guid: string; ord: number; field: AnkiChangeField; value: number }[];
  }

  /** Marks the edits with these ids as taken by Anki; returns how many were still waiting. An id of an edit since replaced takes nothing. */
  function markAnkiApplied(ids: readonly string[]): number {
    const take = db.prepare("UPDATE anki_changes SET applied = 1 WHERE id = ? AND applied = 0");
    return db.transaction(() => ids.reduce((sum, id) => sum + take.run(id).changes, 0))();
  }

  /** The decks of the Anki cards the last sync saw in Anki, each once. */
  function ankiDecks(): string[] {
    return (db.prepare("SELECT DISTINCT deck FROM anki_cards ORDER BY deck").all() as { deck: string }[]).map((r) => r.deck);
  }

  /** Takes a word away. Its id is kept, by headword and part of speech, for the word to have again: an export then updates the Anki note it made. */
  function deleteWord(id: string): void {
    db.transaction(() => {
      db.prepare("INSERT OR REPLACE INTO reset_words (headword, pos, id) SELECT headword, pos, id FROM words WHERE id = ?").run(id);
      db.prepare("DELETE FROM words WHERE id = ?").run(id);
    })();
  }

  function audioKeys(): string[] {
    return (db.prepare("SELECT DISTINCT key FROM audio WHERE key IS NOT NULL").all() as { key: string }[]).map((r) => r.key);
  }

  function findUnusedAudio(): AudioFile[] {
    const used = new Set(audioKeys());
    return audioFiles(root).filter((file) => !used.has(file.key));
  }

  const totals = (files: AudioFile[]) => ({ files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0) });

  function unusedAudio(): { files: number; bytes: number } {
    return totals(findUnusedAudio());
  }

  function deleteUnusedAudio(): { files: number; bytes: number } {
    const unused = findUnusedAudio();
    for (const file of unused) fs.rmSync(file.path, { force: true });
    return totals(unused);
  }

  function findWord(headword: string, pos: POS): string | null {
    const row = db.prepare("SELECT id FROM words WHERE headword = ? AND pos = ?").get(headword, pos) as { id: string } | undefined;
    return row?.id ?? null;
  }

  function exportDatabase(dest: string): void {
    db.prepare("VACUUM INTO ?").run(dest);
  }

  function counts(): { words: number; approved: number } {
    return db
      .prepare("SELECT COUNT(*) AS words, COALESCE(SUM(approved), 0) AS approved FROM words")
      .get() as { words: number; approved: number };
  }

  function check(): WorkspaceCheck {
    const rows = db
      .prepare(
        `SELECT a.word_id AS wordId, w.headword AS headword, a.slot AS slot, a.key AS key
         FROM audio a JOIN words w ON w.id = a.word_id WHERE a.key IS NOT NULL`,
      )
      .all() as { wordId: string; headword: string; slot: Slot; key: string }[];
    const missingAudio = rows
      .filter((r) => !fs.existsSync(audioPath(root, r.key)))
      .map((r) => ({ ...r, slotName: slotLabel(getWord(r.wordId)!.forms, r.slot) }));
    return { ...counts(), integrity: db.pragma("integrity_check", { simple: true }) as string, missingAudio };
  }

  return {
    root, needWord: need, findWord, allWords, counts, check, exportDatabase, audioKeys, isOpen: () => db.open, close: () => db.close(), getWord, deleteWord, ankiSync, replaceAnkiSync, requestAnkiChange, pendingAnkiChanges, markAnkiApplied, ankiDecks, unusedAudio, deleteUnusedAudio, createWord, updateWord, setTags, setAudio, removeAudio, setAudioError, setExampleError,
    applyGeneratedExample, approve, suspend, unsuspend, setSuspended,
  };
}

export type Store = ReturnType<typeof openStore>;
