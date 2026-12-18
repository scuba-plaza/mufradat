import fs from "node:fs";
import { NextResponse } from "next/server";
import { audioPath } from "@/lib/audio";
import { NotFound } from "@/lib/errors";
import { context, handle } from "@/lib/server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; slot: string }> };

export const GET = (_req: Request, { params }: Ctx) =>
  handle(async () => {
    const { id, slot } = await params;
    const { store } = context();
    const key = store.needWord(id).audio[slot]?.key;
    if (!key) throw new NotFound("There is no audio for that field.");
    return new Response(fs.readFileSync(audioPath(store.root, key)), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  });

export const DELETE = (_req: Request, { params }: Ctx) =>
  handle(async () => {
    const { id, slot } = await params;
    return NextResponse.json({ word: context().store.removeAudio(id, slot) });
  });

/** The request body is the MP3 file itself. */
export const PUT = (req: Request, { params }: Ctx) =>
  handle(async () => {
    const { id, slot } = await params;
    const bytes = Buffer.from(await req.arrayBuffer());
    return NextResponse.json({ word: context().store.setAudio(id, slot, bytes) });
  });
