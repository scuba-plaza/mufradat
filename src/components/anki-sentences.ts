import type { SyncSummary } from "@/lib/anki/sync";
import { ankiDeck, deckKey } from "@/lib/anki/deck";
import { type Word } from "@/lib/types";
import { flagOf } from "@/lib/anki/flags";
import { plural, when } from "./format";

/*
 * The words these sentences use, so that two things are never called by one name:
 * a word is an entry in Mufradat, an Anki card is a card in Anki (a word has one or two),
 * the deck is always "the Anki deck", and a change is always "in Mufradat", never "here".
 */

const be = (count: number) => (count === 1 ? "is" : "are");

/** One sentence per thing worth knowing from a sync; a count of nothing says nothing. */
export function syncSentences(s: SyncSummary): string[] {
  const lines = [`${s.notes} ${plural(s.notes, "word")} ${be(s.notes)} in Anki, as ${s.cards} ${plural(s.cards, "Anki card")}: each word has a Recognition card, and the commonest also a Production card.`];
  if (s.flags.length > 0) {
    const kinds = s.flags.map((f) => `${f.cards} ${flagOf(f.number)?.fix ? f.label : `${f.colour} (free)`}`);
    lines.push(`Flagged Anki cards: ${kinds.join(", ")}.`);
  }
  const counts = [
    s.suspended > 0 && `${s.suspended} ${plural(s.suspended, "word")} suspended`,
    s.leeches > 0 && `${s.leeches} ${plural(s.leeches, "word")} with the leech tag`,
    s.marked > 0 && `${s.marked} ${plural(s.marked, "word")} with the marked tag`,
  ].filter(Boolean);
  if (counts.length > 0) lines.push(`${counts.join(", ")}.`);
  if (s.halfSuspended > 0) lines.push(`${s.halfSuspended} ${plural(s.halfSuspended, "word")} ${s.halfSuspended === 1 ? "has" : "have"} only some of ${s.halfSuspended === 1 ? "its" : "their"} Anki cards suspended.`);
  if (s.waiting > 0) lines.push(`${s.waiting} ${plural(s.waiting, "word")} ${s.waiting === 1 ? "has" : "have"} a change waiting for Anki, which the add-on applies.`);
  if (s.changed > 0) lines.push(`${s.changed} ${plural(s.changed, "word")} changed in Mufradat since Anki had ${s.changed === 1 ? "it" : "them"}: export again to update.`);
  if (s.notInAnki > 0) lines.push(`${s.notInAnki} approved ${plural(s.notInAnki, "word")} ${be(s.notInAnki)} not in Anki yet.`);
  if (s.outside.cards > 0) lines.push(`${s.outside.cards} ${plural(s.outside.cards, "Anki card")} of your words ${be(s.outside.cards)} outside ${ankiDeck(s.root)}, in ${s.outside.decks.join(", ")}.`);
  if (s.strangers > 0) lines.push(`${s.strangers} ${plural(s.strangers, "Anki note")} in ${ankiDeck(s.root)} ${be(s.strangers)} not ${s.strangers === 1 ? "a word" : "words"} in Mufradat.`);
  return lines;
}

interface ExportSettings {
  root: string;
  syncedAt: string | null;
}

/** What the export will do with each card, from what the last sync found of Anki; target is the deck the new cards go to. */
export function exportSentences(settings: ExportSettings, target: string, count: number, known: number): string[] {
  if (settings.syncedAt === null) {
    return [`Mufradat has not synced with Anki yet, so every word goes to ${ankiDeck(target)}. Anki keeps an Anki card it already has where it is, and an empty deck may appear.`];
  }
  const fresh = count - known;
  const lines: string[] = [];
  if (fresh > 0) lines.push(`${fresh} ${plural(fresh, "word")} ${be(fresh)} new to Anki and ${fresh === 1 ? "goes" : "go"} to ${ankiDeck(target)}.`);
  if (known > 0) lines.push(`${known} ${plural(known, "word")} ${be(known)} already in Anki and ${known === 1 ? "stays where it is" : "stay where they are"}.`);
  if (known > 0 && deckKey(target) !== deckKey(settings.root)) {
    lines.push("An import never moves an Anki card. To move Anki cards into a subdeck, select them in Anki's browser and use Change Deck.");
  }
  lines.push(`Last synced ${when(settings.syncedAt)}.`);
  return lines;
}

/** Under the subdeck field; the deck is not known until the settings have come. */
export const subdeckHint = (root: string | null): string =>
  `Inside ${root === null ? "the Anki deck" : ankiDeck(root)}. Leave it blank to use that deck itself; write :: for a deeper level.`;

/** Where a word is in Anki, when it is not in the Anki deck that is synced; null when it is. A suspended word is left out of an export. */
export function ankiStatus(anki: Word["anki"], approved: boolean, suspended: boolean): string | null {
  if (anki === null) return "Not synced yet. Choose Sync with Anki in the menu.";
  if (anki.inDeck) return null;
  if (anki.elsewhere.length > 0) return `In Anki, but outside the Anki deck that Mufradat syncs, in ${anki.elsewhere.join(", ")}.`;
  if (suspended) return approved ? "Not in Anki. It is exported once it is no longer suspended." : "Not in Anki. It is exported once it is approved and no longer suspended.";
  return approved ? "Not in Anki. Export it to add it." : "Not in Anki. It is exported once it is approved.";
}
