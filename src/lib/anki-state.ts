import type { AnkiEdit, AnkiEditField, Note } from "./types";

/** The commonest words have a production card as well as a recognition card. */
export const PRODUCTION_TOP = 1000;

/** The note-wide edit, the leech tag, has no card. */
export const LEECH_ORD = -1;

/** Which cards of the word Anki has: the recognition card, and the production card for the commonest words. */
export const cardOrds = (n: Pick<Note, "rank">): number[] => (n.rank > 0 && n.rank <= PRODUCTION_TOP ? [0, 1] : [0]);

/** Whether the last sync found the card anywhere in Anki. Before the first sync nothing is known, which counts as no. */
export const inAnki = (anki: { inDeck: true } | { inDeck: false; elsewhere: readonly string[] } | null): boolean =>
  anki !== null && (anki.inDeck || anki.elsewhere.length > 0);

type Seen = Pick<Note, "anki" | "ankiEdits">;

const editOf = (n: Seen, field: AnkiEditField, ord: number): AnkiEdit | undefined =>
  n.ankiEdits.find((e) => e.field === field && e.ord === ord);

const observed = (n: Seen, ord: number) => (n.anki?.inDeck ? n.anki.cards.find((c) => c.ord === ord) : undefined);

/** What a card has: what the edits made in Mufradat say, else what Anki showed at the last sync. */
export const effectiveFlag = (n: Seen, ord: number): number => editOf(n, "flag", ord)?.value ?? observed(n, ord)?.flag ?? 0;

export const effectiveSuspended = (n: Seen, ord: number): boolean => {
  const edit = editOf(n, "suspended", ord);
  return edit ? edit.value === 1 : (observed(n, ord)?.suspended ?? false);
};

export const effectiveLeech = (n: Seen): boolean => {
  const edit = editOf(n, "leech", LEECH_ORD);
  return edit ? edit.value === 1 : n.anki?.inDeck === true && n.anki.leech;
};

/** The body of a request to set one flag, one suspension or the leech tag; a null value takes the edit back. */
export type AnkiEditRequest = { field: AnkiEditField; ord?: number; value: number | boolean | null };

export type ParsedEdit = { field: AnkiEditField; ord: number; value: number | null } | { error: string };

const NO_CARD = "This word has no such card in Anki.";

/** Reads the body of a request to set a flag or the suspension of one Anki card, or the leech tag of the word. A null value takes the edit back. */
export function parseAnkiEdit(note: Pick<Note, "rank">, body: Record<string, unknown>): ParsedEdit {
  const { field, ord, value } = body;
  if (field !== "flag" && field !== "suspended" && field !== "leech") return { error: "field must be flag, suspended or leech." };
  if (field === "leech") {
    if (ord !== undefined) return { error: "leech belongs to the word, not to one of its cards." };
  } else if (typeof ord !== "number" || !cardOrds(note).includes(ord)) {
    return { error: NO_CARD };
  }
  const at = field === "leech" ? LEECH_ORD : (ord as number);
  if (value === null) return { field, ord: at, value: null };
  if (field === "flag") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 7) return { error: "A flag is a whole number from 0 to 7." };
    return { field, ord: at, value };
  }
  if (typeof value !== "boolean") return { error: `${field} must be true or false.` };
  return { field, ord: at, value: value ? 1 : 0 };
}
