export const POS_VALUES = [
  "noun", "verb", "adj", "adv", "prep", "conj", "particle", "pron", "num", "intj", "phrase", "det",
] as const;
export type POS = (typeof POS_VALUES)[number];

export const POS_LABELS: Record<POS, string> = {
  noun: "noun", verb: "verb", adj: "adjective", adv: "adverb", prep: "preposition",
  conj: "conjunction", particle: "particle", pron: "pronoun", num: "number",
  intj: "interjection", phrase: "phrase", det: "determiner",
};

type CardStatus = "draft" | "approved";
export type WordStatus = "todo" | "progress" | "ready" | "approved" | "suspended";
export type AudioSource = "tts" | "user";

/** "word", "example", or a form id. */
export type Slot = string;

export interface Form {
  id: string;
  label: string;
  arabic: string;
}

export interface Clip {
  key: string | null;
  source: AudioSource | null;
  /** The Arabic text the clip was made for; the clip is outdated once the field differs. */
  text: string;
  error: string | null;
  outdated: boolean;
}

export interface Note {
  id: string;
  lemma: string;
  english: string;
  pos: POS;
  gender: string;
  root: string;
  verbForm: string;
  hint: string;
  hintAr: string;
  example: string;
  exampleEn: string;
  exampleError: string | null;
  rank: number;
  status: CardStatus;
  /** True when every Anki card of the word is suspended, in Anki or by a change not yet applied there; such a word is skipped by Continue, the arrows and the export. */
  suspended: boolean;
  lemmaSource: "wiktionary" | "user";
  exampleSource: "mistral" | "user" | "";
  createdAt: string;
  updatedAt: string;
  /** When the tags last really changed. Tags never touch updatedAt, so the export reads this one too. */
  tagsEditedAt: string | null;
  forms: Form[];
  audio: Record<Slot, Clip>;
  tags: string[];
  /** What the last sync saw of the card in Anki: null before any sync. */
  anki: AnkiState | null;
  /** Changes made in Mufradat to the word's Anki cards; they win over what the sync saw until Anki has taken them. */
  ankiEdits: AnkiEdit[];
}

export type AnkiEditField = "flag" | "suspended" | "leech";

/** A flag (0 to 7), a suspension (0 or 1) or the leech tag (0 or 1) set in Mufradat for an Anki card; ord is -1 for the leech, which belongs to the word. */
export interface AnkiEdit {
  ord: number;
  field: AnkiEditField;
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

/** One of Anki's seven flags. Six are reserved in Mufradat for a kind of error each; `fix` is the word the search takes for it. */
export interface Flag {
  number: number;
  colour: string;
  fix: string | null;
  label: string;
  meaning: string;
}

/** In the order they are offered. The colours and numbers are Anki's own. */
export const FLAGS: readonly Flag[] = [
  { number: 7, colour: "purple", fix: "hint", label: "Hint missing", meaning: "a similar card exists and the hint (disambiguation note) is missing" },
  { number: 1, colour: "red", fix: "audio", label: "Audio wrong", meaning: "the audio is missing or wrong" },
  { number: 2, colour: "orange", fix: "arabic", label: "Arabic wrong", meaning: "the vowel marks or the spelling are wrong" },
  { number: 4, colour: "blue", fix: "english", label: "English wrong", meaning: "the English meaning or the example translation is wrong" },
  { number: 3, colour: "green", fix: "example", label: "Example poor", meaning: "the example sentence is unnatural or does not make the word clear" },
  { number: 5, colour: "pink", fix: "forms", label: "Forms/details wrong", meaning: "a plural, masdar, root, gender, verb form or part of speech is wrong" },
  { number: 6, colour: "turquoise", fix: null, label: "Free", meaning: "free for your own use" },
];

export const flagOf = (number: number): Flag | undefined => FLAGS.find((f) => f.number === number);

/** The colour and, for a reserved flag, the error it stands for. */
export const flagTitle = (f: Flag): string => `${f.colour[0].toUpperCase()}${f.colour.slice(1)} flag${f.fix ? `: ${f.label}` : ""}`;

export interface NewNote {
  lemma: string;
  english: string;
  pos: POS;
  gender?: string;
  root?: string;
  verbForm?: string;
  rank?: number;
  forms?: { label: string; arabic: string }[];
}

export interface NoteEdit {
  lemma?: string;
  english?: string;
  pos?: POS;
  gender?: string;
  root?: string;
  verbForm?: string;
  hint?: string;
  hintAr?: string;
  example?: string;
  exampleEn?: string;
  /** Entries with an id keep their audio; entries without one are new. Omitted entries are removed. */
  forms?: { id?: string; label: string; arabic: string }[];
}

export interface WordRow {
  id: string | null;
  rank: number | null;
  lemma: string;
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
  lemma: string;
  slot: Slot;
  slotName: string;
  key: string;
}

export interface WorkspaceCheck {
  cards: number;
  approved: number;
  integrity: string;
  missingAudio: MissingAudio[];
}

export const SNAPSHOT_REASONS = ["manual", "daily", "before-reset", "before-restore", "imported"] as const;
export type SnapshotReason = (typeof SNAPSHOT_REASONS)[number];

export interface SnapshotInfo {
  id: string;
  reason: SnapshotReason;
  createdAt: string;
  schema: number;
  cards: number;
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
