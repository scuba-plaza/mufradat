export const POS_VALUES = [
  "noun", "verb", "adj", "adv", "prep", "conj", "particle", "pron", "num", "intj", "phrase", "det",
] as const;
export type POS = (typeof POS_VALUES)[number];

export const POS_LABELS: Record<POS, string> = {
  noun: "noun", verb: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
  conj: "conjunction", particle: "particle", pron: "pronoun", num: "number",
  intj: "interjection", phrase: "phrase", det: "determiner",
};

type Approval = "draft" | "approved";
/** Where a word stands, in the order a word goes through them: the search takes the value, a tab and a badge show the label. */
export const WORD_STATUSES = [
  { value: "not-started", label: "Not started" },
  { value: "in-progress", label: "In progress" },
  { value: "ready", label: "Ready" },
  { value: "approved", label: "Approved" },
  { value: "suspended", label: "Suspended" },
] as const;
export type WordStatus = (typeof WORD_STATUSES)[number]["value"];

/** "word", "example", or a form id. */
export type Slot = string;

export interface Form {
  id: string;
  label: string;
  arabic: string;
}

export interface Clip {
  key: string | null;
  /** The Arabic text the clip was made for; the clip is outdated once the field differs. */
  text: string;
  error: string | null;
  outdated: boolean;
}

export interface Word {
  id: string;
  headword: string;
  english: string;
  pos: POS;
  gender: string;
  root: string;
  verbForm: string;
  hintEn: string;
  hintAr: string;
  example: string;
  exampleEn: string;
  exampleError: string | null;
  rank: number;
  status: Approval;
  /** True when every Anki card of the word is suspended, in Anki or by a change not yet applied there; such a word is skipped by Continue, the arrows and the export. */
  suspended: boolean;
  createdAt: string;
  editedAt: string;
  /** When the tags last really changed. Tags never touch editedAt, so the export reads this one too. */
  tagsEditedAt: string | null;
  forms: Form[];
  audio: Record<Slot, Clip>;
  tags: string[];
  /** What the last sync saw of the card in Anki: null before any sync. */
  anki: AnkiState | null;
  /** Changes made in Mufradat to the word's Anki cards; they win over what the sync saw until Anki has taken them. */
  ankiChanges: AnkiChange[];
}

export type AnkiChangeField = "flag" | "suspended" | "leech";

/** A flag (0 to 7), a suspension (0 or 1) or the leech tag (0 or 1) set in Mufradat for an Anki card; ord is -1 for the leech, which belongs to the word. */
export interface AnkiChange {
  ord: number;
  field: AnkiChangeField;
  value: number;
  /** True until the add-on in Anki has applied it. */
  waiting: boolean;
}

/** One card of a note as Anki has it. */
export interface AnkiCard {
  ord: number;
  /** 0 for none, else Anki's flag number (see FLAGS). */
  flag: number;
  suspended: boolean;
  /** The deck it lives in, `::` between a deck and its subdeck. */
  deck: string;
}

/** inDeck is false when no card is in the root deck; `elsewhere` then lists the other decks that hold one, none meaning the card is not in Anki. */
export type AnkiState =
  | { inDeck: false; elsewhere: string[] }
  | { inDeck: true; modified: number; leech: boolean; marked: boolean; cards: AnkiCard[] };

export interface NewWord {
  headword: string;
  english: string;
  pos: POS;
  gender?: string;
  root?: string;
  verbForm?: string;
  rank?: number;
  forms?: { label: string; arabic: string }[];
}

export interface WordEdit {
  headword?: string;
  english?: string;
  pos?: POS;
  gender?: string;
  root?: string;
  verbForm?: string;
  hintEn?: string;
  hintAr?: string;
  example?: string;
  exampleEn?: string;
  /** Entries with an id keep their audio; entries without one are new. Omitted entries are removed. */
  forms?: { id?: string; label: string; arabic: string }[];
}

export interface WordRow {
  id: string | null;
  rank: number | null;
  headword: string;
  english: string;
  pos: POS;
  gender: string;
  root: string;
  verbForm: string;
  status: WordStatus;
  edited: string | null;
  tags: string[];
  /** What Anki will show once the changes made in Mufradat have reached it. */
  anki: AnkiRow | null;
  /** A change made in Mufradat is waiting for Anki to take it. */
  pending: boolean;
}

/** What a search needs of a card's state in Anki; changed is set when an export would update the note. */
export type AnkiRow =
  | { inDeck: false; elsewhere: string[] }
  | { inDeck: true; leech: boolean; marked: boolean; changed: boolean; cards: AnkiCard[] };

interface MissingAudio {
  noteId: string;
  headword: string;
  slot: Slot;
  slotName: string;
  key: string;
}

export interface WorkspaceCheck {
  words: number;
  approved: number;
  integrity: string;
  missingAudio: MissingAudio[];
}

export const SNAPSHOT_REASONS = ["manual", "daily", "imported"] as const;
export type SnapshotReason = (typeof SNAPSHOT_REASONS)[number];

export interface SnapshotInfo {
  id: string;
  reason: SnapshotReason;
  createdAt: string;
  schema: number;
  words: number;
  approved: number;
  clips: number;
  unavailable: number;
  dbBytes: number;
}

export interface SnapshotUsage {
  automaticBytes: number;
  totalBytes: number;
  budgetBytes: number;
}
