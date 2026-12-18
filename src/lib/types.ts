export const POS_VALUES = [
  "noun", "verb", "adj", "adv", "prep", "conj", "particle", "pron", "num", "intj", "phrase", "det",
] as const;
export type POS = (typeof POS_VALUES)[number];

export const POS_LABELS: Record<POS, string> = {
  noun: "noun", verb: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
  conj: "conjunction", particle: "particle", pron: "pronoun", num: "number",
  intj: "interjection", phrase: "phrase", det: "determiner",
};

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
  /** The person has approved it: an approved word goes into the export, and any change to it takes the approval back. */
  approved: boolean;
  createdAt: string;
  editedAt: string;
  /** When the tags last really changed. Tags never touch editedAt, so the export reads this one too. */
  tagsEditedAt: string | null;
  forms: Form[];
  audio: Record<Slot, Clip>;
  tags: string[];
  /** What Anki has of the word, and what Mufradat has asked of Anki, as one: what the word will have in Anki. */
  anki: AnkiView;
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

/** One Anki card of a word as Anki has it. */
export interface AnkiCard {
  ord: number;
  /** 0 for none, else Anki's flag number (see FLAGS). */
  flag: number;
  suspended: boolean;
  /** The deck it lives in, `::` between a deck and its subdeck. */
  deck: string;
}

/** What the last sync saw of a word in Anki: every Anki card of it, wherever it is, and none when Anki has none. */
export interface AnkiState {
  /** The Anki note's modification time, in seconds. */
  modified: number;
  leech: boolean;
  marked: boolean;
  cards: AnkiCard[];
}

/** One Anki card of a word as it will be in Anki: the flag and the suspension include the changes not yet applied. */
export interface AnkiCardView {
  ord: number;
  flag: number;
  suspended: boolean;
  /** The Anki deck it is in; null while Anki does not have it. */
  deck: string | null;
}

/**
 * What a word will have in Anki, from what the last sync saw and the changes made in Mufradat (`ankiView` in anki/view.ts). The Anki
 * Anki cards are the ones Anki has when it has the word, and else the ones it will have once the word is exported.
 */
export interface AnkiView {
  /** A sync has run: before the first one, nothing is known of Anki. */
  synced: boolean;
  /** Anki has an Anki card of the word. */
  present: boolean;
  cards: AnkiCardView[];
  leech: boolean;
  marked: boolean;
  /** Every one of its Anki cards is suspended: such a word is skipped by Continue, the arrows and the export. */
  suspended: boolean;
  /** Only some of them are: only Anki can do that, and the word does not count as suspended. */
  partlySuspended: boolean;
  /** An export would update the Anki note. */
  edited: boolean;
  /** The changes made in Mufradat that the add-on has not applied. */
  waiting: AnkiChange[];
}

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
  /** What the word will have in Anki; null for a word not started. */
  anki: AnkiView | null;
}

interface MissingAudio {
  wordId: string;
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
