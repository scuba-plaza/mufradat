import { NextResponse } from "next/server";
import { context, handle } from "@/lib/server";

export const dynamic = "force-dynamic";

/** The deck export and sync both use, and when Anki was last read. */
export const GET = () =>
  handle(() => {
    const { cfg, store } = context();
    return NextResponse.json({ root: cfg.deckName, syncedAt: store.ankiSync()?.syncedAt ?? null });
  });
