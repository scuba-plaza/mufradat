import { NextResponse } from "next/server";
import { context, handle } from "@/lib/server";
import { restoreSnapshot } from "@/lib/snapshots";
import type { IdContext } from "../../../route-helpers";

export const dynamic = "force-dynamic";

export const POST = (_req: Request, { params }: IdContext) =>
  handle(async () => {
    restoreSnapshot(context().store, (await params).id);
    return NextResponse.json({ ok: true });
  });
