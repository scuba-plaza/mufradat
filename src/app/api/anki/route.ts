import { NextResponse } from "next/server";
import { context, handle } from "@/lib/server";
import { subdecksOf } from "@/lib/anki/deck";

export const dynamic = "force-dynamic";

/** The deck export and sync both use, when Anki was last read, and the subdecks of that deck it found Anki cards in. */
export const GET = () =>
  handle(() => {
    const { cfg, store } = context();
    return NextResponse.json({
      root: cfg.deckName,
      syncedAt: store.ankiSync()?.syncedAt ?? null,
      subdecks: subdecksOf(cfg.deckName, store.ankiDecks()),
    });
  });
