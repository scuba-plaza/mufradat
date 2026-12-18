import { NextResponse } from "next/server";
import { context, handle } from "@/lib/server";
import type { IdContext } from "../../../route-helpers";

/** Approves the word, or answers 422 with what it still needs. */
export const POST = (_req: Request, { params }: IdContext) =>
  handle(async () => {
    const result = context().store.approve((await params).id);
    return result.ok
      ? NextResponse.json({ word: result.word })
      : NextResponse.json({ error: result.errors.join(" "), problems: result.errors }, { status: 422 });
  });
