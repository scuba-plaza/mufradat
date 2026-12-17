import type { Word } from "../types";

/** The note's modification time in seconds. Anki's re-import compares it, so a tag change has to move it as well as an edit. */
export function exportMod(n: Pick<Word, "editedAt" | "tagsEditedAt">): number {
  return Math.floor(Math.max(Date.parse(n.editedAt), n.tagsEditedAt ? Date.parse(n.tagsEditedAt) : 0) / 1000);
}

/** An export would update the note in Anki: its time is newer than Anki's, which is how Anki decides. */
export const changedHere = (n: Pick<Word, "editedAt" | "tagsEditedAt" | "anki">): boolean =>
  n.anki !== null && n.anki.cards.length > 0 && exportMod(n) > n.anki.modified;
