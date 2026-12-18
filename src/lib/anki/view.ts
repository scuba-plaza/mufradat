import { type AnkiChange, type AnkiChangeField, type AnkiState, type AnkiView, type Word } from "../types";
import { FLAGS, flagTitle, type Flag } from "./flags";

/** The commonest words have a production card as well as a recognition card. */
const PRODUCTION_TOP = 1000;

const CARD_NAMES = ["Recognition", "Production"];

export const cardName = (ord: number): string => CARD_NAMES[ord] ?? `Anki card ${ord + 1}`;

/** The leech tag and the suspension belong to the word, not to one of its Anki cards. */
export const WORD_ORD = -1;

/** Which Anki cards a word has, or will have once it is exported: the recognition card, and the production card for the commonest words. */
export const cardOrds = (n: Pick<Word, "rank">): number[] => (n.rank > 0 && n.rank <= PRODUCTION_TOP ? [0, 1] : [0]);

/** The Anki note's modification time in seconds. Anki's re-import compares it, so a tag change has to move it as well as an edit. */
export function exportMod(n: Pick<Word, "editedAt" | "tagsEditedAt">): number {
  return Math.floor(Math.max(Date.parse(n.editedAt), n.tagsEditedAt ? Date.parse(n.tagsEditedAt) : 0) / 1000);
}

/** What the view of a word's Anki side is made of: the word, what the last sync saw of it in Anki, and the changes made in Mufradat. */
export type AnkiInput = Pick<Word, "rank" | "editedAt" | "tagsEditedAt"> & { seen: AnkiState | null; changes: AnkiChange[] };

/**
 * The one place where what Anki showed of a word and what Mufradat asked of Anki become what the word will have in Anki: a change made
 * in Mufradat wins over what the sync saw, whether or not the add-on has applied it yet. The Anki cards are the ones Anki has when it
 * has the word, and else the ones it will have. A word is suspended when every one of them is.
 */
export function ankiView(n: AnkiInput): AnkiView {
  const seen = n.seen;
  const present = seen !== null && seen.cards.length > 0;
  const changeOf = (field: AnkiChangeField, ord: number) => n.changes.find((c) => c.field === field && c.ord === ord);
  const cards = (present ? seen.cards.map((c) => c.ord) : cardOrds(n)).map((ord) => {
    const has = seen?.cards.find((c) => c.ord === ord);
    const suspension = changeOf("suspended", ord);
    return {
      ord,
      flag: changeOf("flag", ord)?.value ?? has?.flag ?? 0,
      suspended: suspension ? suspension.value === 1 : (has?.suspended ?? false),
      deck: has?.deck ?? null,
    };
  });
  const held = cards.filter((c) => c.suspended).length;
  const leech = changeOf("leech", WORD_ORD);
  return {
    synced: seen !== null,
    present,
    cards,
    leech: leech ? leech.value === 1 : (seen?.leech ?? false),
    marked: seen?.marked ?? false,
    suspended: cards.length > 0 && held === cards.length,
    partlySuspended: held > 0 && held < cards.length,
    edited: present && exportMod(n) > seen.modified,
    waiting: n.changes.filter((c) => c.waiting),
  };
}

/** What Mufradat can ask of Anki: the flag of an Anki card, and the leech tag and the suspension of the word. */
type RequestField = "flag" | "leech" | "suspended";

/** The body of a request to set one flag, the leech tag or the suspension; a null value takes the change back. */
export type AnkiRequest = { field: RequestField; ord?: number; value: number | boolean | null };

export type ParsedAnkiRequest = { field: RequestField; ord: number; value: number | null } | { error: string };

const NO_CARD = "This word has no such Anki card.";

/** Reads the body of a request to set the flag of one Anki card, or the leech tag or the suspension of the word. A null value takes the change back. */
export function parseAnkiRequest(word: { anki: Pick<AnkiView, "cards"> }, body: Record<string, unknown>): ParsedAnkiRequest {
  const { field, ord, value } = body;
  if (field !== "flag" && field !== "leech" && field !== "suspended") return { error: "field must be flag, leech or suspended." };
  if (field !== "flag") {
    if (ord !== undefined) return { error: `${field} belongs to the word, not to one of its Anki cards.` };
  } else if (typeof ord !== "number" || !word.anki.cards.some((c) => c.ord === ord)) {
    return { error: NO_CARD };
  }
  const at = field === "flag" ? (ord as number) : WORD_ORD;
  if (value === null) return { field, ord: at, value: null };
  if (field === "flag") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 7) return { error: "A flag is a whole number from 0 to 7." };
    return { field, ord: at, value };
  }
  if (typeof value !== "boolean") return { error: `${field} must be true or false.` };
  return { field, ord: at, value: value ? 1 : 0 };
}

/** The requests that take back every change still waiting for Anki: a flag by flag, the leech tag, and the suspension of the word. */
export function takeBackWaiting(view: Pick<AnkiView, "waiting">): AnkiRequest[] {
  const { waiting } = view;
  return [
    ...waiting.filter((c) => c.field === "flag").map((c): AnkiRequest => ({ field: "flag", ord: c.ord, value: null })),
    ...(waiting.some((c) => c.field === "leech") ? [{ field: "leech", value: null } as const] : []),
    ...(waiting.some((c) => c.field === "suspended") ? [{ field: "suspended", value: null } as const] : []),
  ];
}

export type Badge =
  | { kind: "flag"; flag: Flag }
  | { kind: "suspended" | "partly-suspended" | "leech" | "marked" | "waiting" };

/**
 * The small symbols on a word: each flag once, then that only some of its Anki cards are suspended, the leech tag and marked. With
 * `status` they also say that the word is suspended altogether and that a change waits for Anki, which the list shows in other ways.
 */
export function badgesOf(anki: AnkiView | null, options: { status?: boolean } = {}): Badge[] {
  if (!anki) return [];
  const badges: Badge[] = FLAGS.filter((f) => anki.cards.some((c) => c.flag === f.number)).map((flag) => ({ kind: "flag", flag }));
  if (options.status && anki.suspended) badges.push({ kind: "suspended" });
  else if (anki.partlySuspended) badges.push({ kind: "partly-suspended" });
  if (anki.leech) badges.push({ kind: "leech" });
  if (anki.marked) badges.push({ kind: "marked" });
  if (options.status && anki.waiting.length > 0) badges.push({ kind: "waiting" });
  return badges;
}

const BADGE_TEXT = {
  suspended: "Suspended",
  "partly-suspended": "Only some Anki cards are suspended",
  leech: "Leech in Anki",
  marked: "Marked in Anki",
  waiting: "A change is waiting for Anki",
};

export const badgeText = (b: Badge): string => (b.kind === "flag" ? flagTitle(b.flag) : BADGE_TEXT[b.kind]);
