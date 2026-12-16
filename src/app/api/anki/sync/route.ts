import { NextResponse } from "next/server";
import { syncAnki } from "@/lib/anki-sync";
import { context, handle } from "@/lib/server";
import { refusal } from "../../route-helpers";

export const dynamic = "force-dynamic";

export const POST = () =>
  handle(() => {
    const { cfg, store } = context();
    try {
      return NextResponse.json(syncAnki(store, cfg));
    } catch (e) {
      return refusal(e, "Anki could not be read.");
    }
  });
