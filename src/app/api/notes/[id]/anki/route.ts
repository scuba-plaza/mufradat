import { NextResponse } from "next/server";
import { writeChanges } from "@/lib/anki-changes";
import { parseAnkiEdit } from "@/lib/anki-state";
import { context, fail, handle, readJson } from "@/lib/server";
import { noSuchCard, noteOf, type IdContext } from "../../../route-helpers";

export const dynamic = "force-dynamic";

/** Sets what Anki should have for one of the word's cards, or for its leech tag; null takes the edit back. The card itself is not changed. */
export const PUT = (req: Request, { params }: IdContext) =>
  handle(async () => {
    const { store } = context();
    const note = noteOf(store, (await params).id);
    if (!note) return noSuchCard();
    const parsed = parseAnkiEdit(note, await readJson(req));
    if ("error" in parsed) return fail(parsed.error);
    const updated = store.setAnkiEdit(note.id, parsed.ord, parsed.field, parsed.value);
    writeChanges(store);
    return NextResponse.json({ note: updated });
  });
