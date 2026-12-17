import { NextResponse } from "next/server";
import { writeChanges } from "@/lib/anki/changes";
import { parseAnkiRequest } from "@/lib/anki/state";
import { context, fail, handle, readJson } from "@/lib/server";
import type { IdContext } from "../../../route-helpers";

export const dynamic = "force-dynamic";

/** Sets what Anki should have for one of the word's Anki cards, or for the word's leech tag or suspension; null takes the change back. The word itself is not changed. */
export const PUT = (req: Request, { params }: IdContext) =>
  handle(async () => {
    const { store } = context();
    const note = store.needWord((await params).id);
    const parsed = parseAnkiRequest(note, await readJson(req));
    if ("error" in parsed) return fail(parsed.error);
    const updated = parsed.field === "suspended" ? store.setSuspended(note.id, parsed.value) : store.requestAnkiChange(note.id, parsed.ord, parsed.field, parsed.value);
    writeChanges(store);
    return NextResponse.json({ note: updated });
  });
