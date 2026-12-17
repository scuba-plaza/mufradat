import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { audioFiles, audioKey, audioPath, mp3Problem, slotLabel, type AudioFile } from "./audio";
import { approvalProblems, plainExample } from "./validate";
import type { Tree } from "./anki-collection";
import { suspensionOrds, wordSuspended } from "./anki-state";
import type { AnkiEdit, AnkiEditField, AnkiState, AudioSource, Clip, Form, Note, NoteEdit, NewNote, POS, Slot, WorkspaceCheck } from "./types";

export const SCHEMA_VERSION = 8;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  lemma TEXT NOT NULL,
  english TEXT NOT NULL,
  pos TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '',
  root TEXT NOT NULL DEFAULT '',
  verb_form TEXT NOT NULL DEFAULT '',
  hint TEXT NOT NULL DEFAULT '',
  hint_ar TEXT NOT NULL DEFAULT '',
  example TEXT NOT NULL DEFAULT '',
  example_en TEXT NOT NULL DEFAULT '',
  example_error TEXT,
  rank INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  lemma_source TEXT NOT NULL DEFAULT 'wiktionary',
  example_source TEXT NOT NULL DEFAULT '',
  UNIQUE (lemma, pos)
);
CREATE INDEX IF NOT EXISTS notes_rank ON notes(rank);
CREATE INDEX IF NOT EXISTS notes_status ON notes(status);
CREATE INDEX IF NOT EXISTS notes_lemma ON notes(lemma);
CREATE TABLE IF NOT EXISTS forms (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  label TEXT NOT NULL,
  arabic TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS forms_note ON forms(note_id);
CREATE TABLE IF NOT EXISTS audio (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  key TEXT,
  source TEXT,
  text TEXT NOT NULL DEFAULT '',
  error TEXT,
  PRIMARY KEY (note_id, slot)
);
CREATE TABLE IF NOT EXISTS note_tags (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (note_id, tag)
);
CREATE TABLE IF NOT EXISTS tags_edited (
  note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  edited_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS anki_sync (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  root TEXT NOT NULL,
  synced_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS anki_notes (
  note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  modified INTEGER NOT NULL,
  leech INTEGER NOT NULL,
  marked INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS anki_edits (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  field TEXT NOT NULL CHECK (field IN ('flag', 'suspended', 'leech')),
  value INTEGER NOT NULL,
  applied INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT NOT NULL,
  UNIQUE (note_id, ord, field)
);
CREATE TABLE IF NOT EXISTS anki_outside (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  deck TEXT NOT NULL,
  PRIMARY KEY (note_id, deck)
);
CREATE TABLE IF NOT EXISTS anki_cards (
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  flag INTEGER NOT NULL,
  suspended INTEGER NOT NULL,
  deck TEXT NOT NULL,
  PRIMARY KEY (note_id, ord)
);
`;

interface NoteRow {
  id: string; lemma: string; english: string; pos: POS; gender: string; root: string;
  verb_form: string; hint: string; hint_ar: string; example: string; example_en: string; example_error: string | null;
  rank: number; status: Note["status"]; created_at: string; updated_at: string;
  lemma_source: Note["lemmaSource"]; example_source: Note["exampleSource"];
}

interface AnkiNoteRow { note_id: string; modified: number; leech: number; marked: number }
interface AnkiCardRow { note_id: string; ord: number; flag: number; suspended: number; deck: string }

interface AnkiEditRow { note_id: string; ord: number; field: AnkiEditField; value: number; applied: number }

interface ClipRow {
  slot: string; key: string | null; source: AudioSource | null; text: string; error: string | null;
}

const EDITED_COLUMNS = [
  ["english", "english"], ["pos", "pos"], ["gender", "gender"], ["root", "root"], ["verbForm", "verb_form"],
  ["hint", "hint"], ["hintAr", "hint_ar"], ["example", "example"], ["exampleEn", "example_en"],
] as const;

/** The Arabic a clip in the slot speaks, or undefined when the slot does not belong to the card. */
function slotText(n: Pick<Note, "lemma" | "example" | "forms">, slot: Slot): string | undefined {
  if (slot === "word") return n.lemma;
  if (slot === "example") return plainExample(n.example);
  return n.forms.find((f) => f.id === slot)?.arabic;
}

export function openStore(dir: string) {
  const memory = dir === ":memory:";
  const root = memory ? fs.mkdtempSync(path.join(os.tmpdir(), "mufradat-")) : dir;
  fs.mkdirSync(root, { recursive: true });
  const db = new Database(memory ? ":memory:" : path.join(root, "vocabulary.db"));
  const found = db.pragma("user_version", { simple: true }) as number;
  if (found > SCHEMA_VERSION) {
    db.close();
    throw new Error("This workspace was written by a newer Mufradat.");
  }
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  const columns = (db.pragma("table_info(notes)") as { name: string }[]).map((c) => c.name);
  if (!columns.includes("hint_ar")) db.exec("ALTER TABLE notes ADD COLUMN hint_ar TEXT NOT NULL DEFAULT ''");
  if (found < SCHEMA_VERSION) db.pragma(`user_version = ${SCHEMA_VERSION}`);

  const now = () => new Date().toISOString();

  /** Null until a sync has run; after one, a card Anki did not have is not in the deck. */
  const ankiState = (synced: boolean, note: AnkiNoteRow | undefined, cards: AnkiCardRow[], elsewhere: string[]): AnkiState | null => {
    if (!synced) return null;
    if (!note) return { inDeck: false, elsewhere };
    return {
      inDeck: true, modified: note.modified, leech: note.leech === 1, marked: note.marked === 1,
      cards: cards.map((c) => ({ ord: c.ord, flag: c.flag, suspended: c.suspended === 1, deck: c.deck })),
    };
  };

  const ankiEdit = (r: AnkiEditRow): AnkiEdit => ({ ord: r.ord, field: r.field, value: r.value, waiting: r.applied === 0 });

  function build(row: NoteRow, forms: Form[], clips: ClipRow[], tags: string[], tagsEditedAt: string | null, anki: AnkiState | null, ankiEdits: AnkiEdit[]): Note {
    const card = { lemma: row.lemma, example: row.example, forms };
    const audio: Record<Slot, Clip> = {};
    for (const c of clips) {
      const text = slotText(card, c.slot);
      if (text === undefined) continue;
      audio[c.slot] = { key: c.key, source: c.source, text: c.text, error: c.error, outdated: c.key !== null && c.text !== text };
    }
    return {
      id: row.id, lemma: row.lemma, english: row.english, pos: row.pos, gender: row.gender,
      root: row.root, verbForm: row.verb_form, hint: row.hint, hintAr: row.hint_ar, example: row.example,
      exampleEn: row.example_en, exampleError: row.example_error, rank: row.rank,
      status: row.status, suspended: wordSuspended({ rank: row.rank, anki, ankiEdits }), lemmaSource: row.lemma_source, exampleSource: row.example_source,
      createdAt: row.created_at, updatedAt: row.updated_at, tagsEditedAt, forms, audio, tags, anki, ankiEdits,
    };
  }

  function getNote(id: string): Note | null {
    const row = db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as NoteRow | undefined;
    if (!row) return null;
    const forms = db.prepare("SELECT id, label, arabic FROM forms WHERE note_id = ? ORDER BY ord").all(id) as Form[];
    const clips = db.prepare("SELECT slot, key, source, text, error FROM audio WHERE note_id = ?").all(id) as ClipRow[];
    const tags = (db.prepare("SELECT tag FROM note_tags WHERE note_id = ? ORDER BY tag").all(id) as { tag: string }[]).map((r) => r.tag);
    const edited = db.prepare("SELECT edited_at FROM tags_edited WHERE note_id = ?").get(id) as { edited_at: string } | undefined;
    const anki = ankiState(
      db.prepare("SELECT 1 FROM anki_sync").get() !== undefined,
      db.prepare("SELECT * FROM anki_notes WHERE note_id = ?").get(id) as AnkiNoteRow | undefined,
      db.prepare("SELECT * FROM anki_cards WHERE note_id = ? ORDER BY ord").all(id) as AnkiCardRow[],
      (db.prepare("SELECT deck FROM anki_outside WHERE note_id = ? ORDER BY deck").all(id) as { deck: string }[]).map((r) => r.deck),
    );
    const ankiEdits = (db.prepare("SELECT * FROM anki_edits WHERE note_id = ? ORDER BY ord, field").all(id) as AnkiEditRow[]).map(ankiEdit);
    return build(row, forms, clips, tags, edited?.edited_at ?? null, anki, ankiEdits);
  }

  function allNotes(): Note[] {
    const group = <T extends { note_id: string }>(rows: T[]) => {
      const byNote = new Map<string, T[]>();
      for (const r of rows) {
        const list = byNote.get(r.note_id);
        if (list) list.push(r);
        else byNote.set(r.note_id, [r]);
      }
      return byNote;
    };
    const forms = group(db.prepare("SELECT note_id, id, label, arabic FROM forms ORDER BY ord").all() as (Form & { note_id: string })[]);
    const clips = group(db.prepare("SELECT note_id, slot, key, source, text, error FROM audio").all() as (ClipRow & { note_id: string })[]);
    const tags = group(db.prepare("SELECT note_id, tag FROM note_tags ORDER BY tag").all() as { note_id: string; tag: string }[]);
    const tagsEdited = new Map(
      (db.prepare("SELECT note_id, edited_at FROM tags_edited").all() as { note_id: string; edited_at: string }[]).map((r) => [r.note_id, r.edited_at]),
    );
    const synced = db.prepare("SELECT 1 FROM anki_sync").get() !== undefined;
    const ankiNotes = new Map((db.prepare("SELECT * FROM anki_notes").all() as AnkiNoteRow[]).map((r) => [r.note_id, r]));
    const ankiCards = group(db.prepare("SELECT * FROM anki_cards ORDER BY ord").all() as AnkiCardRow[]);
    const ankiEdits = group(db.prepare("SELECT * FROM anki_edits ORDER BY ord, field").all() as AnkiEditRow[]);
    const ankiOutside = group(db.prepare("SELECT note_id, deck FROM anki_outside ORDER BY deck").all() as { note_id: string; deck: string }[]);
    return (db.prepare("SELECT * FROM notes").all() as NoteRow[]).map((row) =>
      build(
        row,
        (forms.get(row.id) ?? []).map(({ id, label, arabic }) => ({ id, label, arabic })),
        clips.get(row.id) ?? [],
        (tags.get(row.id) ?? []).map((t) => t.tag),
        tagsEdited.get(row.id) ?? null,
        ankiState(synced, ankiNotes.get(row.id), ankiCards.get(row.id) ?? [], (ankiOutside.get(row.id) ?? []).map((r) => r.deck)),
        (ankiEdits.get(row.id) ?? []).map(ankiEdit),
      ),
    );
  }

  function createNote(input: NewNote): Note {
    const existing = db
      .prepare("SELECT 1 FROM notes WHERE lemma = ? AND pos = ?")
      .get(input.lemma, input.pos);
    if (existing) throw new Error(`There is already a card for ${input.lemma} (${input.pos}).`);
    const id = randomUUID();
    const t = now();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO notes (id, lemma, english, pos, gender, root, verb_form, rank, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
      ).run(id, input.lemma, input.english, input.pos, input.gender ?? "", input.root ?? "",
        input.verbForm ?? "", input.rank ?? 0, t, t);
      (input.forms ?? []).forEach((f, i) =>
        db.prepare("INSERT INTO forms (id, note_id, ord, label, arabic) VALUES (?, ?, ?, ?, ?)")
          .run(randomUUID(), id, i, f.label, f.arabic),
      );
    })();
    return getNote(id)!;
  }

  /** Records a change: bumps the timestamp and takes the card back from "approved". */
  function touch(id: string): Note {
    db.prepare("UPDATE notes SET status = 'draft', updated_at = ? WHERE id = ?").run(now(), id);
    return getNote(id)!;
  }

  function need(id: string): Note {
    const n = getNote(id);
    if (!n) throw new Error("There is no such card.");
    return n;
  }

  function updateNote(id: string, edit: NoteEdit): Note {
    const before = need(id);
    db.transaction(() => {
      const set = (column: string, value: string | null) =>
        db.prepare(`UPDATE notes SET ${column} = ? WHERE id = ?`).run(value, id);
      if (edit.lemma !== undefined && edit.lemma !== before.lemma) {
        set("lemma", edit.lemma);
        set("lemma_source", "user");
      }
      for (const [field, column] of EDITED_COLUMNS) {
        const value = edit[field];
        if (value !== undefined) set(column, value);
      }
      const exampleChanged = edit.example !== undefined && edit.example !== before.example;
      const translationChanged = edit.exampleEn !== undefined && edit.exampleEn !== before.exampleEn;
      if (exampleChanged) set("example_error", null);
      if (exampleChanged || translationChanged) set("example_source", "user");
      if (edit.forms) {
        const keep = new Set(edit.forms.map((f) => f.id).filter(Boolean));
        for (const f of before.forms) {
          if (keep.has(f.id)) continue;
          db.prepare("DELETE FROM forms WHERE id = ?").run(f.id);
          db.prepare("DELETE FROM audio WHERE note_id = ? AND slot = ?").run(id, f.id);
        }
        edit.forms.forEach((f, i) => {
          if (f.id && before.forms.some((b) => b.id === f.id)) {
            db.prepare("UPDATE forms SET ord = ?, label = ?, arabic = ? WHERE id = ?").run(i, f.label, f.arabic, f.id);
          } else {
            db.prepare("INSERT INTO forms (id, note_id, ord, label, arabic) VALUES (?, ?, ?, ?, ?)")
              .run(randomUUID(), id, i, f.label, f.arabic);
          }
        });
      }
    })();
    return touch(id);
  }

  /** Replaces the tags. A real change is stamped in tags_edited so the export can tell Anki; updated_at and approval stay. */
  function setTags(id: string, tags: readonly string[]): Note {
    const before = new Set(need(id).tags);
    const after = [...new Set(tags)];
    if (after.length === before.size && after.every((tag) => before.has(tag))) return getNote(id)!;
    const insert = db.prepare("INSERT INTO note_tags (note_id, tag) VALUES (?, ?)");
    db.transaction(() => {
      db.prepare("DELETE FROM note_tags WHERE note_id = ?").run(id);
      for (const tag of after) insert.run(id, tag);
      db.prepare("INSERT INTO tags_edited (note_id, edited_at) VALUES (?, ?) ON CONFLICT (note_id) DO UPDATE SET edited_at = excluded.edited_at").run(id, now());
    })();
    return getNote(id)!;
  }

  function needSlot(n: Note, slot: Slot): string {
    const text = slotText(n, slot);
    if (text === undefined) throw new Error("That audio slot does not belong to this card.");
    return text;
  }

  /** Stores a clip for the word, the example or one form. Failures leave the previous clip alone. */
  function setAudio(id: string, slot: Slot, bytes: Uint8Array, source: AudioSource): Note {
    const text = needSlot(need(id), slot);
    const problem = mp3Problem(bytes);
    if (problem) throw new Error(problem);
    const key = audioKey(bytes);
    const file = audioPath(root, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
    db.prepare(
      `INSERT INTO audio (note_id, slot, key, source, text, error) VALUES (?, ?, ?, ?, ?, NULL)
       ON CONFLICT (note_id, slot) DO UPDATE SET key = excluded.key, source = excluded.source, text = excluded.text, error = NULL`,
    ).run(id, slot, key, source, text);
    return touch(id);
  }

  function removeAudio(id: string, slot: Slot): Note {
    const n = need(id);
    needSlot(n, slot);
    if (!n.audio[slot]?.key) return n;
    db.prepare("DELETE FROM audio WHERE note_id = ? AND slot = ?").run(id, slot);
    return touch(id);
  }

  /** Remembers why a generation failed, so the card still shows it later. */
  function setAudioError(id: string, slot: Slot, message: string): Note {
    need(id);
    db.prepare(
      `INSERT INTO audio (note_id, slot, error) VALUES (?, ?, ?)
       ON CONFLICT (note_id, slot) DO UPDATE SET error = excluded.error`,
    ).run(id, slot, message);
    return getNote(id)!;
  }

  function setExampleError(id: string, message: string | null): Note {
    need(id);
    db.prepare("UPDATE notes SET example_error = ? WHERE id = ?").run(message, id);
    return getNote(id)!;
  }

  /** Stores a validated example from Mistral. */
  function applyGeneratedExample(id: string, example: string, exampleEn: string): Note {
    need(id);
    db.prepare("UPDATE notes SET example = ?, example_en = ?, example_source = 'mistral', example_error = NULL WHERE id = ?")
      .run(example, exampleEn, id);
    return touch(id);
  }

  function approve(id: string): { ok: true; note: Note } | { ok: false; errors: string[] } {
    const before = need(id);
    if (before.suspended) return { ok: false, errors: ["Unsuspend the card before approving it."] };
    const errors = approvalProblems(before);
    if (errors.length > 0) return { ok: false, errors };
    db.prepare("UPDATE notes SET status = 'approved', updated_at = ? WHERE id = ?").run(now(), id);
    return { ok: true, note: getNote(id)! };
  }

  /** Suspends or unsuspends the word in Anki, one edit per Anki card, which the add-on applies. Nothing about the card itself changes. */
  function setSuspended(id: string, value: 0 | 1): Note {
    const note = need(id);
    db.transaction(() => {
      for (const ord of suspensionOrds(note)) setAnkiEdit(id, ord, "suspended", value);
    })();
    return getNote(id)!;
  }

  const suspend = (id: string): Note => setSuspended(id, 1);
  const unsuspend = (id: string): Note => setSuspended(id, 0);

  /** What the last sync saw: when, and under which root deck. Null before the first. */
  function ankiSync(): { root: string; syncedAt: string } | null {
    const row = db.prepare("SELECT root, synced_at FROM anki_sync").get() as { root: string; synced_at: string } | undefined;
    return row ? { root: row.root, syncedAt: row.synced_at } : null;
  }

  /** Replaces everything seen in Anki by what this sync read. What is not a word in Mufradat is ignored; returns how many notes matched. */
  function replaceAnkiSync(root: string, tree: Tree): number {
    const known = new Set((db.prepare("SELECT id FROM notes").all() as { id: string }[]).map((r) => r.id));
    const matched = new Set<string>();
    const insertNote = db.prepare("INSERT INTO anki_notes (note_id, modified, leech, marked) VALUES (?, ?, ?, ?)");
    const insertOutside = db.prepare("INSERT OR IGNORE INTO anki_outside (note_id, deck) VALUES (?, ?)");
    const insertCard = db.prepare("INSERT OR REPLACE INTO anki_cards (note_id, ord, flag, suspended, deck) VALUES (?, ?, ?, ?, ?)");
    db.transaction(() => {
      for (const table of ["anki_outside", "anki_cards", "anki_notes", "anki_sync"]) db.prepare(`DELETE FROM ${table}`).run();
      db.prepare("INSERT INTO anki_sync (id, root, synced_at) VALUES (1, ?, ?)").run(root, now());
      for (const o of tree.outside) if (known.has(o.guid)) insertOutside.run(o.guid, o.deck);
      for (const c of tree.cards) {
        if (!known.has(c.guid)) continue;
        if (!matched.has(c.guid)) {
          insertNote.run(c.guid, c.modified, c.leech ? 1 : 0, c.marked ? 1 : 0);
          matched.add(c.guid);
        }
        insertCard.run(c.guid, c.ord, c.flag, c.suspended ? 1 : 0, c.deck);
      }
      // What Anki now shows replaces the edits it has taken, except for a word whose cards are all outside the deck: a sync cannot show those.
      db.prepare("DELETE FROM anki_edits WHERE applied = 1 AND (note_id IN (SELECT note_id FROM anki_notes) OR note_id NOT IN (SELECT note_id FROM anki_outside))").run();
    })();
    return matched.size;
  }

  /** Sets what Anki should have for a card (or, with ord -1, for the word's leech tag), or takes the edit back with null. It is not a change to the card. */
  function setAnkiEdit(id: string, ord: number, field: AnkiEditField, value: number | null): Note {
    need(id);
    db.transaction(() => {
      db.prepare("DELETE FROM anki_edits WHERE note_id = ? AND ord = ? AND field = ?").run(id, ord, field);
      if (value !== null) {
        db.prepare("INSERT INTO anki_edits (id, note_id, ord, field, value, applied, edited_at) VALUES (?, ?, ?, ?, ?, 0, ?)")
          .run(randomUUID(), id, ord, field, value, now());
      }
    })();
    return getNote(id)!;
  }

  /** The edits Anki has yet to take, each under an id that only that edit has; guid is the note's id, which the package carries as its guid. */
  function ankiPending(): { id: string; guid: string; ord: number; field: AnkiEditField; value: number }[] {
    return db.prepare("SELECT id, note_id AS guid, ord, field, value FROM anki_edits WHERE applied = 0 ORDER BY note_id, ord, field").all() as
      { id: string; guid: string; ord: number; field: AnkiEditField; value: number }[];
  }

  /** Marks the edits with these ids as taken by Anki; returns how many were still waiting. An id of an edit since replaced takes nothing. */
  function acknowledgeAnki(ids: readonly string[]): number {
    const take = db.prepare("UPDATE anki_edits SET applied = 1 WHERE id = ? AND applied = 0");
    return db.transaction(() => ids.reduce((sum, id) => sum + take.run(id).changes, 0))();
  }

  /** The decks of the cards the last sync saw in Anki, each once. */
  function ankiDecks(): string[] {
    return (db.prepare("SELECT DISTINCT deck FROM anki_cards ORDER BY deck").all() as { deck: string }[]).map((r) => r.deck);
  }

  function deleteNote(id: string): void {
    db.prepare("DELETE FROM notes WHERE id = ?").run(id);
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

  function findNote(lemma: string, pos: POS): string | null {
    const row = db.prepare("SELECT id FROM notes WHERE lemma = ? AND pos = ?").get(lemma, pos) as { id: string } | undefined;
    return row?.id ?? null;
  }

  function exportDatabase(dest: string): void {
    db.prepare("VACUUM INTO ?").run(dest);
  }

  function counts(): { cards: number; approved: number } {
    return db
      .prepare("SELECT COUNT(*) AS cards, COALESCE(SUM(status = 'approved'), 0) AS approved FROM notes")
      .get() as { cards: number; approved: number };
  }

  function check(): WorkspaceCheck {
    const rows = db
      .prepare(
        `SELECT a.note_id AS noteId, n.lemma AS lemma, a.slot AS slot, a.key AS key
         FROM audio a JOIN notes n ON n.id = a.note_id WHERE a.key IS NOT NULL`,
      )
      .all() as { noteId: string; lemma: string; slot: Slot; key: string }[];
    const missingAudio = rows
      .filter((r) => !fs.existsSync(audioPath(root, r.key)))
      .map((r) => ({ ...r, slotName: slotLabel(getNote(r.noteId)!.forms, r.slot) }));
    return { ...counts(), integrity: db.pragma("integrity_check", { simple: true }) as string, missingAudio };
  }

  return {
    root, findNote, allNotes, counts, check, exportDatabase, audioKeys, isOpen: () => db.open, close: () => db.close(), getNote, deleteNote, ankiSync, replaceAnkiSync, setAnkiEdit, ankiPending, acknowledgeAnki, ankiDecks, unusedAudio, deleteUnusedAudio, createNote, updateNote, setTags, setAudio, removeAudio, setAudioError, setExampleError,
    applyGeneratedExample, approve, suspend, unsuspend,
  };
}

export type Store = ReturnType<typeof openStore>;
