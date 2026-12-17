import { NextResponse } from "next/server";
import { writeChanges } from "@/lib/anki-changes";
import { context, handle } from "@/lib/server";
import type { IdContext } from "../../../route-helpers";

export const dynamic = "force-dynamic";

/** Suspends the word: it is skipped by the queue and the export, and its Anki cards are suspended by the add-on. */
export const POST = (_req: Request, { params }: IdContext) =>
  handle(async () => {
    const { store } = context();
    const note = store.suspend((await params).id);
    writeChanges(store);
    return NextResponse.json({ note });
  });

export const DELETE = (_req: Request, { params }: IdContext) =>
  handle(async () => {
    const { store } = context();
    const note = store.unsuspend((await params).id);
    writeChanges(store);
    return NextResponse.json({ note });
  });
