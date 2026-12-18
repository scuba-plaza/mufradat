import { NextResponse } from "next/server";
import { syncAnki } from "@/lib/anki/sync";
import { context, handle } from "@/lib/server";

export const dynamic = "force-dynamic";

export const POST = () =>
  handle(() => {
    const { cfg, store } = context();
    return NextResponse.json(syncAnki(store, cfg));
  });
