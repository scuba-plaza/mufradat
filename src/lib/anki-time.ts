import type { Note } from "./types";

/** The note's modification time in seconds. Anki's re-import compares it, so a tag change has to move it as well as an edit. */
export function exportMod(n: Pick<Note, "updatedAt" | "tagsEditedAt">): number {
  return Math.floor(Math.max(Date.parse(n.updatedAt), n.tagsEditedAt ? Date.parse(n.tagsEditedAt) : 0) / 1000);
}

/** An export would update the note in Anki: its time is newer than Anki's, which is how Anki decides. */
export const changedHere = (n: Pick<Note, "updatedAt" | "tagsEditedAt" | "anki">): boolean =>
  n.anki?.inDeck === true && exportMod(n) > n.anki.modified;
