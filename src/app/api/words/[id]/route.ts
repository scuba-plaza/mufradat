import { NextResponse } from "next/server";
import { writeChanges } from "@/lib/anki/changes";
import { context, fail, handle, readJson } from "@/lib/server";
import { parseTags } from "@/lib/tags";
import { POS_VALUES, type WordEdit, type POS } from "@/lib/types";
import type { IdContext } from "../../route-helpers";

export const dynamic = "force-dynamic";

const TEXT_FIELDS = ["headword", "english", "gender", "root", "verbForm", "hintEn", "hintAr", "example", "exampleEn"] as const;

/** Changes what Mufradat owns of a word: any of its text, its forms and its tags. What the body leaves out stays; the tags alone leave the approval as it is. */
export const PUT = (req: Request, { params }: IdContext) =>
  handle(async () => {
    const body = await readJson(req);
    const edit: WordEdit = {};
    for (const key of TEXT_FIELDS) if (typeof body[key] === "string") edit[key] = body[key];
    if (typeof body.pos === "string") {
      if (!POS_VALUES.includes(body.pos as POS)) return fail("Unknown part of speech.");
      edit.pos = body.pos as POS;
    }
    if (Array.isArray(body.forms)) {
      edit.forms = body.forms.map((f: { id?: unknown; label?: unknown; arabic?: unknown }) => ({
        id: typeof f.id === "string" ? f.id : undefined,
        label: String(f.label ?? ""),
        arabic: String(f.arabic ?? ""),
      }));
    }
    const tags = "tags" in body ? parseTags(body.tags) : null;
    if (tags && "error" in tags) return fail(tags.error);
    const { store } = context();
    const id = (await params).id;
    let word = store.needWord(id);
    if (!tags || Object.keys(edit).length > 0) word = store.updateWord(id, edit);
    if (tags) word = store.setTags(id, tags.tags);
    return NextResponse.json({ note: word });
  });

export const DELETE = (_req: Request, { params }: IdContext) =>
  handle(async () => {
    const { store } = context();
    store.deleteWord((await params).id);
    writeChanges(store);
    return new Response(null, { status: 204 });
  });
