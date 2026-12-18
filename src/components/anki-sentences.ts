import type { SyncSummary } from "@/lib/anki/sync";
import { ankiDeck, deckKey } from "@/lib/anki/deck";
import { type AnkiView } from "@/lib/types";
import { flagOf } from "@/lib/anki/flags";
import { plural, when } from "./format";

/*
 * The words these sentences use, so that two things are never called by one name:
 * a word is what Mufradat holds, an Anki card is what Anki makes of it (one or two for each word),
 * the deck is always "the Anki deck", and a change is always "in Mufradat", never "here".
 */

/** How a waiting change reaches Anki. */
export const APPLY_TIP = "The add-on in Anki applies it after an import, or from Tools, Apply Mufradat changes.";

const be = (count: number) => (count === 1 ? "is" : "are");

/** A sentence, and what is worth knowing about it but not worth showing: the page puts that behind an info icon. */
export interface Line {
  text: string;
  tip?: string;
}

/** One sentence per thing worth knowing from a sync; a count of nothing says nothing. */
export function syncSentences(s: SyncSummary): Line[] {
  const lines: Line[] = [
    {
      text: `${s.words} ${plural(s.words, "word")} ${be(s.words)} in Anki, as ${s.cards} ${plural(s.cards, "Anki card")}.`,
      tip: "Each word has a Recognition card, and the commonest also a Production card.",
    },
  ];
  if (s.flags.length > 0) {
    const kinds = s.flags.map((f) => `${f.cards} ${flagOf(f.number)?.fix ? f.label : `${f.colour} (free)`}`);
    lines.push({ text: `Flagged Anki cards: ${kinds.join(", ")}.` });
  }
  const counts = [
    s.suspended > 0 && `${s.suspended} ${plural(s.suspended, "word")} suspended`,
    s.leeches > 0 && `${s.leeches} ${plural(s.leeches, "word")} with the leech tag`,
    s.marked > 0 && `${s.marked} ${plural(s.marked, "word")} with the marked tag`,
  ].filter(Boolean);
  if (counts.length > 0) lines.push({ text: `${counts.join(", ")}.` });
  if (s.halfSuspended > 0) lines.push({ text: `${s.halfSuspended} ${plural(s.halfSuspended, "word")} ${s.halfSuspended === 1 ? "has" : "have"} only some of ${s.halfSuspended === 1 ? "its" : "their"} Anki cards suspended.` });
  if (s.waiting > 0) lines.push({ text: `${s.waiting} ${plural(s.waiting, "word")} ${s.waiting === 1 ? "has" : "have"} a change waiting for Anki.`, tip: APPLY_TIP });
  if (s.changed > 0) lines.push({ text: `${s.changed} ${plural(s.changed, "word")} changed in Mufradat since Anki had ${s.changed === 1 ? "it" : "them"}.` });
  if (s.notInAnki > 0) lines.push({ text: `${s.notInAnki} approved ${plural(s.notInAnki, "word")} ${be(s.notInAnki)} not in Anki yet.` });
  if (s.outside.cards > 0) lines.push({ text: `${s.outside.cards} ${plural(s.outside.cards, "Anki card")} of your words ${be(s.outside.cards)} outside ${ankiDeck(s.root)}, in ${s.outside.decks.join(", ")}.` });
  if (s.strangers > 0) lines.push({ text: `${s.strangers} ${plural(s.strangers, "Anki note")} in ${ankiDeck(s.root)} ${be(s.strangers)} not ${s.strangers === 1 ? "a word" : "words"} in Mufradat.` });
  return lines;
}

interface ExportSettings {
  root: string;
  syncedAt: string | null;
}

/** What the export will do with each word, from what the last sync found of Anki; target is the deck the new words go to. */
export function exportSentences(settings: ExportSettings, target: string, count: number, known: number): Line[] {
  if (settings.syncedAt === null) {
    return [{
      text: `Not synced with Anki yet, so every word goes to ${ankiDeck(target)}.`,
      tip: "Anki keeps an Anki card it already has where it is, and an empty deck may appear.",
    }];
  }
  const fresh = count - known;
  const lines: Line[] = [];
  if (fresh > 0) lines.push({ text: `${fresh} ${plural(fresh, "word")} ${be(fresh)} new to Anki and ${fresh === 1 ? "goes" : "go"} to ${ankiDeck(target)}.` });
  if (known > 0) {
    lines.push({
      text: `${known} ${plural(known, "word")} ${be(known)} already in Anki and ${known === 1 ? "stays where it is" : "stay where they are"}.`,
      tip: deckKey(target) !== deckKey(settings.root) ? "An import never moves an Anki card. To move Anki cards into a subdeck, select them in Anki's browser and use Change Deck." : undefined,
    });
  }
  lines.push({ text: `Last synced ${when(settings.syncedAt)}.` });
  return lines;
}

/** Behind the info icon of the subdeck field; the deck is not known until the settings have come. */
export const subdeckTip = (root: string | null): string =>
  `Inside ${root === null ? "the Anki deck" : ankiDeck(root)}. Leave it blank to use that deck itself; write :: for a deeper level.`;

/** Where a word is in Anki, when it is not in the Anki deck that is synced; null when it is. A suspended word is left out of an export. */
export function ankiStatus(anki: Pick<AnkiView, "synced" | "present" | "suspended">, approved: boolean): string | null {
  if (!anki.synced) return "Not synced yet. Choose Sync with Anki in the menu.";
  if (anki.present) return null;
  if (anki.suspended) return approved ? "Not in Anki. Unsuspend it to export it." : "Not in Anki. Approve and unsuspend it to export it.";
  return approved ? "Not in Anki. Export it to add it." : "Not in Anki. Approve it to export it.";
}
