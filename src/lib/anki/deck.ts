/** How Anki compares deck names: ignoring case and Unicode form. */
export const deckKey = (name: string): string => name.normalize("NFC").toLowerCase();

const MAX_LENGTH = 200;

/** Whether a deck is the Anki deck or one of its subdecks. */
export const isInside = (deck: string, root: string): boolean => {
  const key = deckKey(deck);
  const top = deckKey(root);
  return key === top || key.startsWith(`${top}::`);
};

/** A deck name as Anki makes it: Unicode-normalised, with each part between :: trimmed. Null when a part is empty. */
export function deckPath(raw: string): string | null {
  const parts = raw.normalize("NFC").split("::").map((part) => part.trim());
  return parts.some((part) => part === "") ? null : parts.join("::");
}

export type Subdeck = { sub: string | null } | { error: string };

/**
 * Reads the subdeck an export puts new Anki cards in, typed inside the root deck: null for none. Every part is trimmed and the name is
 * Unicode-normalised, so the name written into the package is the one Anki makes.
 */
export function parseSubdeck(raw: string, root: string): Subdeck {
  const typed = raw.trim();
  if (typed === "") return { sub: null };
  const sub = deckPath(typed);
  if (sub === null) return { error: "A subdeck name cannot have an empty part between ::." };
  if (/\p{Cc}/u.test(sub)) return { error: "A subdeck name cannot hold control characters." };
  if ([...sub].length > MAX_LENGTH) return { error: `A subdeck name is at most ${MAX_LENGTH} characters.` };
  if (deckKey(sub) === deckKey(root) || deckKey(sub).startsWith(`${deckKey(root)}::`)) {
    return { error: `Leave ${ankiDeck(root)} out of the subdeck name: it is added for you.` };
  }
  return { sub };
}

/** The part of a file name that says which subdeck an export is for. */
export const subdeckSlug = (sub: string | null): string =>
  (sub ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);

/** The subdecks of the root among the decks Anki has, written without the root, sorted, each once. */
export function subdecksOf(root: string, decks: readonly string[]): string[] {
  const depth = root.split("::").length;
  const inside = `${deckKey(root)}::`;
  const subdecks = decks.filter((deck) => deckKey(deck).startsWith(inside)).map((deck) => deck.split("::").slice(depth).join("::"));
  return [...new Set(subdecks)].sort();
}

/** How a sentence names a deck of Anki: always as an Anki deck and always in quotes, so that a name like Arabic cannot be read as a word of the sentence. */
export const ankiDeck = (name: string): string => `the Anki deck “${name}”`;
