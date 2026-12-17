import { type AnkiChange, type AnkiChangeField, type Word } from "../types";
import { FLAGS, flagTitle, type Flag } from "./flags";

/** The commonest words have a production card as well as a recognition card. */
export const PRODUCTION_TOP = 1000;

const CARD_NAMES = ["Recognition", "Production"];

export const cardName = (ord: number): string => CARD_NAMES[ord] ?? `Anki card ${ord + 1}`;

/** The note-wide edit, the leech tag, has no card. */
export const LEECH_ORD = -1;

/** Which cards of the word Anki has: the recognition card, and the production card for the commonest words. */
export const cardOrds = (n: Pick<Word, "rank">): number[] => (n.rank > 0 && n.rank <= PRODUCTION_TOP ? [0, 1] : [0]);

/** Whether the last sync found the card anywhere in Anki. Before the first sync nothing is known, which counts as no. */
export const inAnki = (anki: { inDeck: true } | { inDeck: false; elsewhere: readonly string[] } | null): boolean =>
  anki !== null && (anki.inDeck || anki.elsewhere.length > 0);

type Seen = Pick<Word, "anki" | "ankiChanges">;

const changeOf = (n: Seen, field: AnkiChangeField, ord: number): AnkiChange | undefined =>
  n.ankiChanges.find((e) => e.field === field && e.ord === ord);

const observed = (n: Seen, ord: number) => (n.anki?.inDeck ? n.anki.cards.find((c) => c.ord === ord) : undefined);

/** What a card has: what the edits made in Mufradat say, else what Anki showed at the last sync. */
export const effectiveFlag = (n: Seen, ord: number): number => changeOf(n, "flag", ord)?.value ?? observed(n, ord)?.flag ?? 0;

export const effectiveSuspended = (n: Seen, ord: number): boolean => {
  const edit = changeOf(n, "suspended", ord);
  return edit ? edit.value === 1 : (observed(n, ord)?.suspended ?? false);
};

/** The Anki cards a suspension of the word is about: the ones Anki has when it has the word, else the ones it will have. */
export const suspensionOrds = (n: Seen & Pick<Word, "rank">): number[] => (n.anki?.inDeck ? n.anki.cards.map((c) => c.ord) : cardOrds(n));

const suspendedCount = (n: Seen & Pick<Word, "rank">): number => suspensionOrds(n).filter((ord) => effectiveSuspended(n, ord)).length;

/** A word is suspended when every one of its Anki cards is. The one rule behind the queue, the export and the marks. */
export const wordSuspended = (n: Seen & Pick<Word, "rank">): boolean => {
  const all = suspensionOrds(n).length;
  return all > 0 && suspendedCount(n) === all;
};

/** Some but not all of its Anki cards are suspended: only Anki can do that, and the word does not count as suspended. */
export const halfSuspended = (n: Seen & Pick<Word, "rank">): boolean => {
  const some = suspendedCount(n);
  return some > 0 && some < suspensionOrds(n).length;
};

const theAnkiCards = (ords: number[]): string => (ords.length === 1 ? `the ${cardName(ords[0])} card` : `the ${ords.map(cardName).join(" and ")} cards`);

export type AnkiGlance = { flags: Flag[]; half: boolean; text: string };

/**
 * What the card screen shows of Anki without opening anything: each flag the word's cards will have, once, and whether only some of
 * its Anki cards are suspended. A word that is suspended altogether is shown by the Suspended mark of the card screen; null when there is nothing to show.
 */
export function ankiGlance(n: Seen & Pick<Word, "rank">): AnkiGlance | null {
  const ords = cardOrds(n);
  const flagged = FLAGS.map((flag) => ({ flag, on: ords.filter((ord) => effectiveFlag(n, ord) === flag.number) })).filter((f) => f.on.length > 0);
  const half = halfSuspended(n);
  if (flagged.length === 0 && !half) return null;
  const sentences = flagged.map(({ flag, on }) => `${flagTitle(flag)} on ${theAnkiCards(on)}.`);
  if (half) {
    const held = suspensionOrds(n).filter((ord) => effectiveSuspended(n, ord));
    sentences.push(`Only ${theAnkiCards(held)} ${held.length === 1 ? "is" : "are"} suspended.`);
  }
  return { flags: flagged.map((f) => f.flag), half, text: sentences.join(" ") };
}

export const effectiveLeech = (n: Seen): boolean => {
  const edit = changeOf(n, "leech", LEECH_ORD);
  return edit ? edit.value === 1 : n.anki?.inDeck === true && n.anki.leech;
};

/** What Mufradat can ask of Anki: the flag of an Anki card, and the leech tag and the suspension of the word. */
type EditableField = "flag" | "leech" | "suspended";

/** The body of a request to set one flag, the leech tag or the suspension; a null value takes the edit back. */
export type AnkiRequest = { field: EditableField; ord?: number; value: number | boolean | null };

export type ParsedAnkiRequest = { field: EditableField; ord: number; value: number | null } | { error: string };

const NO_CARD = "This word has no such Anki card.";

/** Reads the body of a request to set the flag of one Anki card, or the leech tag or the suspension of the word. A null value takes the edit back. */
export function parseAnkiRequest(note: Pick<Word, "rank">, body: Record<string, unknown>): ParsedAnkiRequest {
  const { field, ord, value } = body;
  if (field !== "flag" && field !== "leech" && field !== "suspended") return { error: "field must be flag, leech or suspended." };
  if (field !== "flag") {
    if (ord !== undefined) return { error: `${field} belongs to the word, not to one of its Anki cards.` };
  } else if (typeof ord !== "number" || !cardOrds(note).includes(ord)) {
    return { error: NO_CARD };
  }
  const at = field === "flag" ? (ord as number) : LEECH_ORD;
  if (value === null) return { field, ord: at, value: null };
  if (field === "flag") {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 7) return { error: "A flag is a whole number from 0 to 7." };
    return { field, ord: at, value };
  }
  if (typeof value !== "boolean") return { error: `${field} must be true or false.` };
  return { field, ord: at, value: value ? 1 : 0 };
}
